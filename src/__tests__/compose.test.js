import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { composeDocument, drawLayer, needsOwnSurface, renderDocumentImage } from "../compose.js";
import { renderEditor } from "../render.js";
import { BLENDS, LAYER_EFFECTS } from "../constants.js";
import { buildProjectPayload, hydrateProject } from "../serialization.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

// Records what the context was set to at the moment something was painted.
function recordingContext() {
  const paints = [];
  const stack = [];
  let state = {
    globalAlpha: 1, globalCompositeOperation: "source-over", filter: "none",
    shadowColor: "rgba(0, 0, 0, 0)", shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, clip: null,
  };
  let path = null;
  const ctx = {
    paints,
    canvas: {},
    save: () => stack.push({ ...state }),
    restore: () => { state = stack.pop() || state; },
    beginPath: () => { path = null; },
    rect: (...args) => { path = args; },
    clip: () => { state.clip = path; },
    measureText: () => ({ width: 10 }),
    drawImage: () => paints.push({ kind: "image", ...state }),
    fill: () => paints.push({ kind: "fill", ...state }),
    stroke: () => paints.push({ kind: "stroke", ...state }),
    fillText: () => paints.push({ kind: "text", ...state }),
  };
  for (const name of ["translate", "scale", "setTransform", "moveTo", "lineTo", "closePath", "ellipse", "fillRect", "clearRect", "setLineDash", "strokeRect", "arc"]) ctx[name] = () => {};
  for (const key of Object.keys(state).filter(name => name !== "clip")) {
    Object.defineProperty(ctx, key, { get: () => state[key], set: (value) => { state[key] = value; } });
  }
  return ctx;
}

const shape = { id: "s", type: "rect", x: 1, y: 1, w: 8, h: 8, fill: "#ff0000", stroke: null };
const vector = (extra = {}) => ({ id: "v", type: "vector", visible: true, opacity: 1, blend: "source-over", ox: 0, oy: 0, shapes: [shape], ...extra });
const docOf = (...layers) => ({ order: layers.map(layer => layer.id), layers: Object.fromEntries(layers.map(layer => [layer.id, layer])) });
const paintOf = (layer, options = {}) => {
  const ctx = recordingContext();
  drawLayer(ctx, layer, { docW: 100, docH: 60, ...options });
  return ctx.paints[0];
};

describe("drawLayer", () => {
  it.each(BLENDS)("draws with the %s blend mode", (blend) => {
    expect(paintOf(vector({ blend })).globalCompositeOperation).toBe(blend);
  });

  it("draws every layer effect, sized to the output scale", () => {
    for (const effect of LAYER_EFFECTS) {
      const one = paintOf(vector({ effect }));
      const two = paintOf(vector({ effect }), { scale: 2 });
      if (effect === "blur") {
        expect([one.filter, two.filter]).toEqual(["blur(3px)", "blur(6px)"]);
      } else {
        expect(one.shadowBlur).toBeGreaterThan(0);
        expect(two.shadowBlur).toBe(one.shadowBlur * 2);
        expect(two.shadowOffsetY).toBe(one.shadowOffsetY * 2);
      }
    }
  });

  it("keeps the look of files that carry the old mask and clipping flags", () => {
    expect(paintOf(vector({ maskEnabled: true })).clip).toEqual([5, 3, 90, 54]);
    expect(paintOf(vector({ clipToBelow: true, blend: "multiply" })).globalCompositeOperation).toBe("source-over");
  });
});

describe("the canvas and the export share one drawing path", () => {
  it("paints the same layers with the same settings", () => {
    const doc = docOf(
      vector({ id: "a", effect: "shadow", opacity: 0.4 }),
      vector({ id: "b", effect: "glow" }),
      vector({ id: "c", effect: "blur", maskEnabled: true }),
      vector({ id: "hidden", visible: false, effect: "glow" }),
    );
    const screenCtx = recordingContext();
    const canvas = { style: {}, getContext: () => screenCtx };
    const blank = document.createElement("canvas");
    renderEditor({
      canvas,
      viewport: { clientWidth: 100, clientHeight: 60 },
      renderCache: { viewport: { canvas: blank, width: 100, height: 60 }, checker: { canvas: blank, width: 100, height: 60 } },
      pan: { x: 0, y: 0 }, zoom: 1, docW: 100, docH: 60, editorDoc: doc, tool: "hand",
      brushSize: 1, screenPoint: { x: 0, y: 0 }, isPanning: false,
    });
    const exportCtx = recordingContext();
    composeDocument(exportCtx, doc, { docW: 100, docH: 60, scale: 1 });
    expect(exportCtx.paints).toHaveLength(3);
    expect(screenCtx.paints.filter(paint => paint.kind === "fill")).toEqual(exportCtx.paints);
  });

  it("keeps the canvas from one frame to the next unless its size changes", () => {
    const resized = [];
    const canvas = { style: {}, getContext: () => recordingContext() };
    for (const side of ["width", "height"]) {
      let value = 0;
      Object.defineProperty(canvas, side, { get: () => value, set: (next) => { value = next; resized.push(side); } });
    }
    const blank = document.createElement("canvas");
    const frame = (width) => renderEditor({
      canvas,
      viewport: { clientWidth: width, clientHeight: 60 },
      renderCache: { viewport: { canvas: blank, width, height: 60 }, checker: { canvas: blank, width: 100, height: 60 } },
      pan: { x: 0, y: 0 }, zoom: 1, docW: 100, docH: 60, editorDoc: docOf(vector()), tool: "hand",
      brushSize: 1, screenPoint: { x: 0, y: 0 }, isPanning: false,
    });
    frame(100);
    frame(100);
    expect(resized).toEqual(["width", "height"]);
    frame(120);
    expect(resized).toEqual(["width", "height", "width"]);
  });

  it("keeps blend modes away from the checkerboard and the white page", () => {
    expect(needsOwnSurface(docOf(vector()))).toBe(false);
    expect(needsOwnSurface(docOf(vector({ blend: "screen" })))).toBe(true);
    expect(needsOwnSurface(docOf(vector({ blend: "screen", visible: false })))).toBe(false);
  });

  it("puts lifted selection pixels in the picture", () => {
    const layer = { ...vector({ id: "r", type: "raster", opacity: 0.5 }), canvas: document.createElement("canvas") };
    const ctx = recordingContext();
    const selectionMask = { layerId: "r", rect: { x: 2, y: 2, w: 1, h: 1 }, floating: { imageData: new ImageData(1, 1), ox: 4, oy: 0 } };
    composeDocument(ctx, docOf(layer), { docW: 10, docH: 10, selectionMask });
    expect(ctx.paints).toHaveLength(2);
    expect(ctx.paints[1]).toMatchObject({ kind: "image", globalAlpha: 0.5, globalCompositeOperation: "source-over" });
  });

  it("sizes the export to the region and the scale", () => {
    const canvas = renderDocumentImage(docOf(vector()), { docW: 100, docH: 60, region: { x: 10, y: 10, w: 21, h: 11 }, scale: 2, background: "#ffffff" });
    expect([canvas.width, canvas.height]).toEqual([42, 22]);
    const whole = renderDocumentImage(docOf(vector()), { docW: 100, docH: 60 });
    expect([whole.width, whole.height]).toEqual([100, 60]);
  });
});

describe("browser smoke fixtures", () => {
  const read = (name) => JSON.parse(readFileSync(resolve(root, "scripts/fixtures", name), "utf8"));

  it("tests every blend mode, and every effect on every layer type", () => {
    const { layers } = read("export-parity.pforge");
    for (const blend of BLENDS) expect(layers.some(layer => layer.blend === blend && layer.name === `blend ${blend}`), blend).toBe(true);
    for (const effect of LAYER_EFFECTS) {
      for (const type of ["raster", "vector", "text"]) {
        expect(layers.some(layer => layer.effect === effect && layer.type === type), `${effect} on ${type}`).toBe(true);
      }
    }
  });

  it("opens a file with the old mask and clipping flags and keeps them on save", async () => {
    const project = await hydrateProject(read("round-trip.pforge"));
    const saved = buildProjectPayload(project.doc, project.docW, project.docH, project.activeId, null);
    expect(saved.layers.map(layer => layer.type)).toEqual(["raster", "vector", "text", "vector"]);
    expect(saved.layers.at(-1)).toMatchObject({ maskEnabled: true, clipToBelow: true, visible: false });
  });
});

