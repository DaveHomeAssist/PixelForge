import { beforeEach, describe, expect, it, vi } from "vitest";
import { trimTransparent } from "../canvasOps.js";
import { drawLayer } from "../compose.js";
import { makeCanvas } from "../utils.js";

// The canvas in these tests draws rectangles only. The browser file smoke trims
// real shapes, text and shadows; this covers which layers are looked at, and how.
vi.mock("../compose.js", () => ({ drawLayer: vi.fn((ctx, layer) => ctx.fillRect(...layer.ink)) }));

const layer = (id, type, extra = {}) => ({ id, type, visible: true, opacity: 1, blend: "source-over", ox: 0, oy: 0, ...extra });
const dot = (extra) => {
  const canvas = makeCanvas(20, 20);
  canvas.getContext("2d").fillRect(8, 8, 2, 2);
  return layer("dot", "raster", { canvas, ...extra });
};
const docOf = (...layers) => ({ order: layers.map(item => item.id), layers: Object.fromEntries(layers.map(item => [item.id, item])) });
const box = (extra) => layer("box", "vector", { shapes: [], ink: [2, 3, 4, 4], ...extra });

describe("trimTransparent", () => {
  beforeEach(() => vi.clearAllMocks());

  it("keeps shapes and text that reach past the pixels", () => {
    expect(trimTransparent(docOf(dot(), box()), 20, 20)).toEqual({ docW: 8, docH: 7 });
    expect(trimTransparent(docOf(dot(), layer("words", "text", { ink: [1, 15, 5, 3] })), 20, 20)).toEqual({ docW: 9, docH: 10 });
  });

  it("draws a layer with an effect, so its shadow counts", () => {
    expect(trimTransparent(docOf(dot({ effect: "shadow", ink: [8, 8, 6, 7] })), 20, 20)).toEqual({ docW: 6, docH: 7 });
  });

  it("counts a faint layer and skips a hidden one", () => {
    trimTransparent(docOf(dot(), box({ opacity: 0, blend: "multiply" })), 20, 20);
    expect(drawLayer.mock.calls[0][1]).toMatchObject({ opacity: 1, blend: "source-over" });
    expect(trimTransparent(docOf(dot(), box({ visible: false })), 20, 20)).toEqual({ docW: 2, docH: 2 });
  });

  it("leaves an empty canvas at its size", () => {
    expect(trimTransparent(docOf(layer("empty", "raster", { canvas: makeCanvas(20, 20) })), 20, 20)).toEqual({ docW: 20, docH: 20 });
  });
});
