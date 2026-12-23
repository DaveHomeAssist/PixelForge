import { describe, it, expect, vi } from "vitest";
import {
  createDefaultDocument, buildProjectPayload, buildDraftPayload, hydrateProject, hydrateDraftPayload,
  captureLayerSnapshot, restoreLayerSnapshot,
} from "../serialization.js";

describe("createDefaultDocument", () => {
  it("creates a doc with two layers (raster bg + vector)", () => {
    const { doc, activeId } = createDefaultDocument(100, 100, "#ffffff");
    expect(doc.order).toHaveLength(2);
    expect(doc.layers[doc.order[0]].type).toBe("raster");
    expect(doc.layers[doc.order[1]].type).toBe("vector");
    expect(activeId).toBe(doc.order[0]);
  });

  it("fills background canvas with provided color", () => {
    const { doc } = createDefaultDocument(2, 2, "#ff0000");
    const bg = doc.layers[doc.order[0]];
    const pixel = bg.canvas.getContext("2d").getImageData(0, 0, 1, 1).data;
    expect(pixel[0]).toBe(255); // R
    expect(pixel[1]).toBe(0);   // G
    expect(pixel[2]).toBe(0);   // B
  });

  it("leaves the background clear for the transparent launcher fill", () => {
    const { doc } = createDefaultDocument(2, 2, "rgba(0, 0, 0, 0)");
    const bg = doc.layers[doc.order[0]];
    const pixel = bg.canvas.getContext("2d").getImageData(0, 0, 1, 1).data;
    expect(pixel[3]).toBe(0);
  });
});

describe("buildProjectPayload + hydrateProject round-trip", () => {
  it("round-trips a document through serialize/hydrate", async () => {
    const { doc, activeId } = createDefaultDocument(64, 64);
    const payload = buildProjectPayload(doc, 64, 64, activeId, null);

    expect(payload.v).toBe(3);
    expect(payload.w).toBe(64);
    expect(payload.layers).toHaveLength(2);

    const hydrated = await hydrateProject(payload);
    expect(hydrated.docW).toBe(64);
    expect(hydrated.docH).toBe(64);
    expect(hydrated.doc.order).toHaveLength(2);
    expect(hydrated.doc.layers[hydrated.doc.order[0]].type).toBe("raster");
  });

  it("rejects invalid format", async () => {
    await expect(hydrateProject({})).rejects.toThrow("Bad format");
    await expect(hydrateProject(null)).rejects.toThrow();
  });

  it("rejects out-of-range canvas dimensions", async () => {
    const base = { v: 3, aid: "r1", layers: [{ id: "r1", type: "raster" }] };
    await expect(hydrateProject({ ...base, w: 100000, h: 100 })).rejects.toThrow("Bad format");
    await expect(hydrateProject({ ...base, w: 100, h: -5 })).rejects.toThrow("Bad format");
    await expect(hydrateProject({ ...base, w: "huge", h: 100 })).rejects.toThrow("Bad format");
  });

  it("rejects excessive layer and shape counts", async () => {
    const manyLayers = {
      v: 3, w: 64, h: 64, aid: "r1",
      layers: Array.from({ length: 257 }, (_, i) => ({ id: `r${i}`, type: "raster" })),
    };
    await expect(hydrateProject(manyLayers)).rejects.toThrow("Bad format");

    const manyShapes = {
      v: 3, w: 64, h: 64, aid: "v1",
      layers: [{ id: "v1", type: "vector", shapes: Array.from({ length: 10001 }, (_, i) => ({ id: `s${i}` })) }],
    };
    await expect(hydrateProject(manyShapes)).rejects.toThrow("Bad format");
  });

  it("rejects raster data that is not a data:image URL", async () => {
    const bad = {
      v: 3, w: 64, h: 64, aid: "r1",
      layers: [{ id: "r1", type: "raster", data: "https://evil.example/x.png" }],
    };
    await expect(hydrateProject(bad)).rejects.toThrow("Bad format");
  });

  it("clamps hostile layer offsets and truncates oversized text", async () => {
    const project = {
      v: 3, w: 64, h: 64, aid: "t1",
      layers: [{ id: "t1", type: "text", text: "x".repeat(30000), ox: 1e12, oy: -1e12 }],
    };
    const hydrated = await hydrateProject(project);
    const layer = hydrated.doc.layers.t1;
    expect(layer.text).toHaveLength(20000);
    expect(layer.ox).toBe(65536);
    expect(layer.oy).toBe(-65536);
  });

  it("round-trips a text layer through v3", async () => {
    const { doc, activeId } = createDefaultDocument(200, 200);
    const textLayer = {
      id: "t1",
      name: "Headline",
      type: "text",
      visible: true,
      opacity: 1,
      blend: "source-over",
      locked: false,
      ox: 20,
      oy: 30,
      text: "Hello World",
      fontFamily: "Inter, sans-serif",
      fontSize: 64,
      fontWeight: 700,
      italic: false,
      color: "#112233",
      align: "center",
      maxWidth: null,
    };
    doc.layers[textLayer.id] = textLayer;
    doc.order.push(textLayer.id);

    const payload = buildProjectPayload(doc, 200, 200, activeId, null);
    expect(payload.v).toBe(3);
    const serialized = payload.layers.find(l => l.type === "text");
    expect(serialized.text).toBe("Hello World");
    expect(serialized.fontWeight).toBe(700);

    const hydrated = await hydrateProject(payload);
    const restored = hydrated.doc.layers.t1;
    expect(restored).toBeDefined();
    expect(restored.type).toBe("text");
    expect(restored.text).toBe("Hello World");
    expect(restored.fontSize).toBe(64);
    expect(restored.color).toBe("#112233");
    expect(restored.align).toBe("center");
  });

  it("loads a v2 document without text layers", async () => {
    const legacy = {
      v: 2,
      w: 100, h: 100, aid: "r1",
      layers: [
        { id: "r1", name: "Bg", type: "raster", visible: true, opacity: 1, blend: "source-over", locked: false, ox: 0, oy: 0, data: "data:image/png;base64,AAAA" },
      ],
    };
    const hydrated = await hydrateProject(legacy);
    expect(hydrated.doc.order).toHaveLength(1);
    expect(hydrated.doc.layers.r1.type).toBe("raster");
  });

  const oldFile = (extra) => ({
    w: 100, h: 80, aid: "r1",
    layers: [
      { id: "r1", name: "Bg", type: "raster", visible: true, opacity: 1, blend: "source-over", locked: false, ox: 3, oy: -4, data: "data:image/png;base64,AAAA" },
      { id: "v1", name: "Shapes", type: "vector", visible: false, opacity: 0.5, blend: "multiply", locked: true, shapes: [{ id: "s1", type: "rect", x: 1, y: 2, w: 3, h: 4, fill: "#112233", stroke: null, strokeWidth: 1 }] },
    ],
    ...extra,
  });

  it.each([["no version number", {}], ["version 1", { v: 1 }], ["version 2", { v: 2 }], ["version 3", { v: 3 }]])("opens a file with %s and saves it the same", async (_name, extra) => {
    const first = await hydrateProject(oldFile(extra));
    expect(first.doc.order).toEqual(["r1", "v1"]);
    expect([first.docW, first.docH, first.activeId]).toEqual([100, 80, "r1"]);
    expect(first.guides).toEqual({ x: [], y: [] });
    expect(first.viewPrefs).toEqual({});

    const saved = buildProjectPayload(first.doc, 100, 80, "r1", null);
    expect(saved.v).toBe(3);
    // Nothing extra goes into a file that never had it.
    expect(saved).not.toHaveProperty("guides");
    expect(saved).not.toHaveProperty("viewPrefs");
    const again = await hydrateProject(JSON.parse(JSON.stringify(saved)));
    expect(again.doc.layers.r1).toMatchObject({ name: "Bg", ox: 3, oy: -4 });
    expect(again.doc.layers.v1).toMatchObject({ visible: false, opacity: 0.5, blend: "multiply", locked: true });
    expect(again.doc.layers.v1.shapes).toEqual(first.doc.layers.v1.shapes);
  });

  it("refuses a version it doesn't know", async () => {
    await expect(hydrateProject(oldFile({ v: 4 }))).rejects.toThrow("Bad format");
    await expect(hydrateProject(oldFile({ v: "2" }))).rejects.toThrow("Bad format");
  });

  it("keeps guides and view settings through a save, a draft and a reopen", async () => {
    const extras = { guides: { x: [10, 50.5], y: [-20] }, viewPrefs: { showGrid: true, snapToGrid: false } };
    const opened = await hydrateProject(oldFile({ v: 2, ...extras }));
    const saved = JSON.parse(JSON.stringify(buildProjectPayload(opened.doc, 100, 80, "r1", null)));
    expect(saved).toMatchObject(extras);
    const draft = await buildDraftPayload(opened.doc, 100, 80, "r1", null);
    expect(draft).toMatchObject(extras);
    expect(await hydrateProject(saved)).toMatchObject(extras);
  });

  it("drops guides and view settings that are not usable", async () => {
    const opened = await hydrateProject(oldFile({
      v: 3,
      guides: { x: [1, "2", null, 1e12, 7], y: "all", z: [1] },
      viewPrefs: { showGrid: "yes", showRulers: true, constructor: true, unknown: true },
    }));
    expect(opened.guides).toEqual({ x: [1, 7], y: [] });
    expect(opened.viewPrefs).toEqual({ showRulers: true });
    const flood = await hydrateProject(oldFile({ v: 3, guides: { x: Array.from({ length: 5000 }, (_, i) => i) } }));
    expect(flood.guides.x).toHaveLength(200);
  });
});

describe("buildDraftPayload + hydrateDraftPayload", () => {
  it("serializes raster layers as blobs for IndexedDB drafts", async () => {
    const { doc, activeId } = createDefaultDocument(16, 16, "#ffffff");
    const rasterLayer = doc.layers[doc.order[0]];
    rasterLayer.canvas.getContext("2d").fillRect(0, 0, 4, 4);

    const originalToBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function toBlob(callback) {
      callback(new Blob(["draft"], { type: "image/png" }));
    };

    try {
      const payload = await buildDraftPayload(doc, 16, 16, activeId, { layerId: "a", shapeId: "b" });
      expect(payload.layers[0].blob).toBeInstanceOf(Blob);
      expect(payload.layers[0].data).toBeUndefined();
      expect(payload.selectedShape).toEqual({ layerId: "a", shapeId: "b" });
    } finally {
      HTMLCanvasElement.prototype.toBlob = originalToBlob;
    }
  });

  it("keeps every layer setting a saved file keeps, for every layer type", async () => {
    const { doc, activeId } = createDefaultDocument(8, 8);
    for (const id of doc.order) Object.assign(doc.layers[id], { effect: "shadow", maskEnabled: true, clipToBelow: true, blend: "screen", opacity: 0.3 });
    const draft = await buildDraftPayload(doc, 8, 8, activeId, null);
    const file = buildProjectPayload(doc, 8, 8, activeId, null);
    const settings = (layer) => Object.fromEntries(Object.entries(layer).filter(([key]) => !["blob", "data"].includes(key)));
    expect(draft.layers.map(settings)).toEqual(file.layers.map(settings));
  });

  it("hydrates raster draft blobs back into a project", async () => {
    const originalFileReader = globalThis.FileReader;
    const originalImage = window.Image;
    const originalDrawImage = CanvasRenderingContext2D.prototype.drawImage;

    class MockFileReader {
      readAsDataURL() {
        this.result = "data:image/png;base64,ZmFrZQ==";
        this.onload?.({ target: this });
      }
    }

    class MockImage {
      set src(_value) {
        queueMicrotask(() => this.onload?.());
      }
    }

    globalThis.FileReader = MockFileReader;
    window.Image = MockImage;
    CanvasRenderingContext2D.prototype.drawImage = vi.fn();

    try {
      const hydrated = await hydrateDraftPayload({
        v: 2,
        w: 24,
        h: 24,
        aid: "layer-1",
        selectedShape: null,
        layers: [
          {
            id: "layer-1",
            name: "Background",
            type: "raster",
            visible: true,
            opacity: 1,
            blend: "source-over",
            locked: false,
            ox: 0,
            oy: 0,
            contentHint: "background",
            blob: new Blob(["draft"], { type: "image/png" }),
          },
          {
            id: "layer-2",
            name: "Shapes",
            type: "vector",
            visible: true,
            opacity: 1,
            blend: "source-over",
            locked: false,
            ox: 0,
            oy: 0,
            shapes: [{ id: "shape-1", type: "rect", x: 1, y: 2, w: 3, h: 4 }],
          },
        ],
      });

      expect(hydrated.docW).toBe(24);
      expect(hydrated.docH).toBe(24);
      expect(hydrated.doc.layers["layer-1"].type).toBe("raster");
      expect(hydrated.doc.layers["layer-2"].shapes).toHaveLength(1);
      expect(CanvasRenderingContext2D.prototype.drawImage).toHaveBeenCalled();
    } finally {
      globalThis.FileReader = originalFileReader;
      window.Image = originalImage;
      CanvasRenderingContext2D.prototype.drawImage = originalDrawImage;
    }
  });
});

describe("captureLayerSnapshot + restoreLayerSnapshot", () => {
  it("round-trips a raster layer", () => {
    const { doc } = createDefaultDocument(32, 32);
    const layer = doc.layers[doc.order[0]];
    const snap = captureLayerSnapshot(layer);

    expect(snap.type).toBe("raster");
    expect(snap.imageData).toBeInstanceOf(ImageData);

    const restored = restoreLayerSnapshot(snap, 32, 32);
    expect(restored.type).toBe("raster");
    expect(restored.canvas.width).toBe(32);
  });

  it("round-trips a vector layer", () => {
    const { doc } = createDefaultDocument(32, 32);
    const layer = doc.layers[doc.order[1]];
    layer.shapes = [{ id: "s1", type: "rect", x: 0, y: 0, w: 10, h: 10 }];

    const snap = captureLayerSnapshot(layer);
    expect(snap.type).toBe("vector");
    expect(snap.shapes).toHaveLength(1);

    const restored = restoreLayerSnapshot(snap, 32, 32);
    expect(restored.shapes).toHaveLength(1);
    expect(restored.shapes[0].id).toBe("s1");
  });

  it("round-trips a text layer", () => {
    const layer = {
      id: "t1",
      name: "Title",
      type: "text",
      visible: true,
      opacity: 0.8,
      blend: "multiply",
      locked: true,
      ox: 10,
      oy: 20,
      text: "Ship it",
      fontFamily: "Inter, sans-serif",
      fontSize: 72,
      fontWeight: 600,
      italic: true,
      color: "#ff00aa",
      align: "right",
      maxWidth: 400,
    };

    const snap = captureLayerSnapshot(layer);
    expect(snap.type).toBe("text");
    expect(snap.text).toBe("Ship it");
    expect(snap.italic).toBe(true);
    expect(snap.locked).toBe(true);

    const restored = restoreLayerSnapshot(snap, 200, 200);
    expect(restored.type).toBe("text");
    expect(restored.text).toBe("Ship it");
    expect(restored.fontWeight).toBe(600);
    expect(restored.color).toBe("#ff00aa");
    expect(restored.align).toBe("right");
    expect(restored.maxWidth).toBe(400);
    expect(restored.locked).toBe(true);
  });

  it("returns null for null layer", () => {
    expect(captureLayerSnapshot(null)).toBeNull();
  });
});
