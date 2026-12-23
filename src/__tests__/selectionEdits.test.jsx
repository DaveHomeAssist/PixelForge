import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import useCanvasInteractions from "../hooks/useCanvasInteractions.js";
import { coverageAt, featherSelection } from "../selection.js";

// The test canvas can't draw circles, so the brush here is a square of the same reach.
vi.mock("../brushes.js", async (original) => {
  const stamp = (ctx, x, y, size, color, erase) => {
    if (erase) ctx.clearRect(x - size / 2, y - size / 2, size, size);
    else {
      ctx.fillStyle = color;
      ctx.fillRect(x - size / 2, y - size / 2, size, size);
    }
  };
  return {
    ...(await original()),
    stampBrush: (ctx, preset, x, y, size, color, opacity, erase) => stamp(ctx, x, y, size, color, erase),
    drawBrushSegment: (ctx, preset, x0, y0, x1, y1, size, color, opacity, erase) => {
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
      for (let i = 0; i <= steps; i += 1) stamp(ctx, x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, size, color, erase);
    },
  };
});

const SIZE = 64;

function makeLayer(id = "photo", extra = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: SIZE, height: SIZE });
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.createLinearGradient = () => ({ addColorStop() {} });
  return { id, name: id, type: "raster", visible: true, opacity: 1, blend: "source-over", locked: false, contentHint: "blank", ox: 0, oy: 0, canvas, ...extra };
}

const read = (layer) => layer.canvas.getContext("2d").getImageData(0, 0, SIZE, SIZE);
const press = (x, y) => ({ preventDefault() {}, button: 0, clientX: x, clientY: y });

// A stair shape, so its box has corners that are not selected.
const stairs = () => {
  const data = new Uint8Array(20 * 20);
  for (let y = 0; y < 20; y += 1) for (let x = 0; x <= y; x += 1) data[y * 20 + x] = 255;
  return { layerId: "photo", rect: { x: 20, y: 20, w: 20, h: 20 }, mask: { w: 20, h: 20, data }, floating: null };
};
const shapes = {
  marquee: { layerId: "photo", rect: { x: 20, y: 20, w: 20, h: 20 }, mask: null, floating: null },
  "lasso or wand": stairs(),
};

function setup(tool, selection, { layer = makeLayer(), others = [], ...overrides } = {}) {
  const layers = Object.fromEntries([layer, ...others].map(item => [item.id, item]));
  const args = {
    cvRef: { current: layer.canvas },
    vpRef: { current: document.createElement("div") },
    tsRef: { current: { down: false } },
    spaceRef: { current: false },
    panningRef: { current: false },
    panStateRef: { current: {} },
    docRef: { current: { layers, order: Object.keys(layers) } },
    activeId: layer.id,
    selectedShape: null,
    tool,
    zoom: 1,
    pan: { x: 0, y: 0 },
    brushSize: 8,
    brushOpacity: 1,
    brushPreset: "pencil",
    bucketTolerance: 16,
    color1: "#2a6f97",
    color2: "#16324f",
    getLayer: id => layers[id],
    findShapeRecord: () => null,
    clearSelection: vi.fn(),
    canEditLayer: () => true,
    capturePatchSnapshot: () => ({ mode: "patch", layers: [{ id: layer.id, imageData: read(layer) }] }),
    commitPatchHistory: vi.fn(),
    pushHistory: vi.fn(),
    syncEditor: vi.fn(),
    setSelectedShape: vi.fn(),
    setPan: vi.fn(),
    setZoom: vi.fn(),
    bump: vi.fn(),
    flash: vi.fn(),
    triggerFeedback: vi.fn(),
    selectionMask: selection,
    setSelectionMask: vi.fn(),
    ...overrides,
  };
  const { result } = renderHook(() => useCanvasInteractions(args));
  const before = read(layer);
  const drag = (...points) => {
    act(() => result.current.onDown(press(...points[0])));
    points.slice(1).forEach(point => act(() => result.current.onMove(press(...point))));
    act(() => result.current.onUp());
  };
  const changes = (limit = selection) => {
    const after = read(layer);
    const count = { inside: 0, outside: 0 };
    for (let y = 0; y < SIZE; y += 1) {
      for (let x = 0; x < SIZE; x += 1) {
        const i = (y * SIZE + x) * 4;
        if ([0, 1, 2, 3].every(c => before.data[i + c] === after.data[i + c])) continue;
        count[!limit || coverageAt(limit, x, y) ? "inside" : "outside"] += 1;
      }
    }
    return count;
  };
  const undoSteps = () => args.commitPatchHistory.mock.calls.length + args.pushHistory.mock.calls.length;
  return { args, layer, before, drag, changes, undoSteps };
}

const across = [[2, 30], [30, 30], [62, 38]];

describe("edits stay inside the selection", () => {
  beforeEach(() => vi.clearAllMocks());

  for (const [shape, selection] of Object.entries(shapes)) {
    for (const tool of ["brush", "eraser", "gradient"]) {
      it(`${tool} with a ${shape} selection`, () => {
        const { drag, changes, undoSteps } = setup(tool, selection);
        drag(...across);
        expect(changes().outside).toBe(0);
        expect(changes().inside).toBeGreaterThan(20);
        expect(undoSteps()).toBe(1);
      });
    }

    it(`bucket with a ${shape} selection`, () => {
      const { drag, changes, undoSteps, args } = setup("bucket", selection);
      drag([24, 34]);
      const size = selection.mask ? selection.mask.data.filter(Boolean).length : 400;
      expect(changes()).toEqual({ inside: size, outside: 0 });
      expect(undoSteps()).toBe(1);
      expect(args.flash).not.toHaveBeenCalled();
    });
  }

  it("paints as before when nothing is selected", () => {
    const { drag, changes, undoSteps } = setup("brush", null);
    drag(...across);
    expect(changes().inside).toBeGreaterThan(400);
    expect(undoSteps()).toBe(1);
  });

  it("keeps the stroke's own before picture for undo", () => {
    const { drag, args } = setup("brush", shapes.marquee, { brushSize: 4 });
    drag([18, 30], [44, 30]);
    const [before] = args.pushHistory.mock.calls[0];
    expect(before.layers[0].imageData.data.every(value => value === 255)).toBe(true);
  });

  it("does not fade a feathered edge as the stroke goes on", () => {
    const soft = { ...shapes.marquee, ...featherSelection(shapes.marquee, SIZE, SIZE, 6) };
    const short = setup("brush", soft, { brushSize: 60 });
    short.drag([30, 30]);
    const long = setup("brush", soft, { brushSize: 60 });
    long.drag([30, 30], [31, 30], [30, 30], [31, 30], [30, 30]);
    expect(read(long.layer).data).toEqual(read(short.layer).data);
    const edge = read(long.layer).data[(30 * SIZE + 20) * 4];
    expect(edge).toBeGreaterThan(0x2a);
    expect(edge).toBeLessThan(255);
  });

  it("limits another raster layer at the same place on the canvas", () => {
    const layer = makeLayer("top", { ox: 10, oy: 0 });
    const { drag, changes } = setup("brush", shapes.marquee, { layer, others: [makeLayer("photo")] });
    drag(...across);
    const shifted = { ...shapes.marquee, rect: { x: 10, y: 20, w: 20, h: 20 } };
    expect(changes(shifted).outside).toBe(0);
    expect(changes(shifted).inside).toBeGreaterThan(20);
  });

  it.each([
    ["brush", [[4, 4], [60, 4]], /^Nothing painted/],
    ["eraser", [[4, 4], [60, 4]], /^Nothing erased/],
    // Inside the box of the selection, but in the corner it leaves out.
    ["bucket", [[38, 21]], /^Click inside the selection/],
  ])("%s outside the selection says so and adds no undo step", (tool, points, message) => {
    const { drag, changes, undoSteps, args, layer } = setup(tool, shapes["lasso or wand"], { brushSize: 4 });
    drag(...points);
    expect(changes()).toEqual({ inside: 0, outside: 0 });
    expect(undoSteps()).toBe(0);
    expect(args.flash).toHaveBeenCalledTimes(1);
    expect(args.flash.mock.calls[0][0]).toMatch(message);
    expect(layer.contentHint).toBe("blank");
  });

  it("starts a new lasso from the unselected corner of the old one", () => {
    const { drag, args } = setup("lasso", shapes["lasso or wand"]);
    drag([38, 21], [50, 21], [50, 33]);
    const next = args.setSelectionMask.mock.calls.at(-1)[0];
    expect(next.rect).toEqual({ x: 38, y: 21, w: 12, h: 12 });
  });

  it("keeps a lasso drawn past the layer edge lined up", () => {
    const { drag, args } = setup("lasso", null);
    drag([-10, 10], [10, 10], [10, 30], [-10, 30]);
    const next = args.setSelectionMask.mock.calls.at(-1)[0];
    expect(next.rect).toEqual({ x: 0, y: 10, w: 10, h: 20 });
    expect(next.mask.w).toBe(10);
    expect(next.mask.data.every(value => value === 255)).toBe(true);
  });
});
