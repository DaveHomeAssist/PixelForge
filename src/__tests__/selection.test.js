import { describe, expect, it } from "vitest";
import {
  contractSelection, coverageAt, cropMask, expandSelection, featherSelection, invertSelection, keepInsideSelection,
  maskOutline, pointInSelection, selectionMissesLayer, selectionOnLayer, strokeTouchesSelection,
} from "../selection.js";

const box = (x, y, w, h) => ({ layerId: "a", rect: { x, y, w, h }, mask: null, floating: null });
const triangle = { layerId: "a", rect: { x: 1, y: 1, w: 3, h: 3 }, mask: { w: 3, h: 3, data: Uint8Array.from([255, 0, 0, 255, 255, 0, 255, 255, 255]) }, floating: null };
const picture = (width, height, rgba) => {
  const image = new ImageData(width, height);
  for (let i = 0; i < width * height; i += 1) image.data.set(rgba, i * 4);
  return image;
};
const pixel = (image, x, y) => Array.from(image.data.slice((y * image.width + x) * 4, (y * image.width + x) * 4 + 4));
const area = (selection, size) => {
  let sum = 0;
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) sum += coverageAt(selection, x, y) / 255;
  return sum;
};

describe("keepInsideSelection", () => {
  it("changes only what the mask covers, for any shape", () => {
    const before = picture(5, 5, [10, 20, 30, 255]);
    const after = keepInsideSelection(before, picture(5, 5, [200, 100, 0, 255]), triangle);
    for (let y = 0; y < 5; y += 1) {
      for (let x = 0; x < 5; x += 1) {
        expect(pixel(after, x, y)).toEqual(coverageAt(triangle, x, y) ? [200, 100, 0, 255] : [10, 20, 30, 255]);
      }
    }
  });

  it("mixes old and new where an edge is feathered, without color from clear pixels", () => {
    const half = { ...box(0, 0, 1, 1), mask: { w: 1, h: 1, data: Uint8Array.from([128]) } };
    expect(pixel(keepInsideSelection(picture(1, 1, [0, 0, 0, 255]), picture(1, 1, [255, 255, 255, 255]), half), 0, 0)).toEqual([128, 128, 128, 255]);
    expect(pixel(keepInsideSelection(picture(1, 1, [0, 255, 0, 0]), picture(1, 1, [200, 40, 40, 255]), half), 0, 0)).toEqual([200, 40, 40, 128]);
  });

  it("works on a piece of the layer", () => {
    const after = keepInsideSelection(picture(2, 1, [0, 0, 0, 255]), picture(2, 1, [9, 9, 9, 255]), box(11, 7, 5, 5), { x: 10, y: 7 });
    expect(pixel(after, 0, 0)[0]).toBe(0);
    expect(pixel(after, 1, 0)[0]).toBe(9);
  });
});

describe("shaping a selection", () => {
  it("inverts, and inverting twice gives the same selection back", () => {
    const inverted = invertSelection(triangle, 6, 6);
    for (let y = 0; y < 6; y += 1) for (let x = 0; x < 6; x += 1) expect(coverageAt(inverted, x, y)).toBe(255 - coverageAt(triangle, x, y));
    expect(invertSelection(inverted, 6, 6)).toEqual({ rect: triangle.rect, mask: triangle.mask });
    expect(invertSelection(box(0, 0, 6, 6), 6, 6)).toBeNull();
  });

  it("expands with round corners and stops at the layer edge", () => {
    const grown = expandSelection(box(10, 10, 4, 4), 40, 40, 3);
    expect(grown.rect).toEqual({ x: 7, y: 7, w: 10, h: 10 });
    expect(coverageAt(grown, 7, 11)).toBe(255);
    expect(coverageAt(grown, 7, 7)).toBe(0);
    expect(expandSelection(box(0, 0, 4, 4), 40, 40, 3).rect).toEqual({ x: 0, y: 0, w: 7, h: 7 });
  });

  it("contracts, keeps the layer edge, and says when nothing is left", () => {
    expect(contractSelection(box(10, 10, 9, 9), 40, 40, 3).rect).toEqual({ x: 13, y: 13, w: 3, h: 3 });
    expect(contractSelection(box(0, 0, 40, 40), 40, 40, 3)).toEqual({ rect: { x: 0, y: 0, w: 40, h: 40 }, mask: null });
    expect(contractSelection(box(10, 10, 4, 4), 40, 40, 3)).toBeNull();
  });

  it("feathers into a soft edge around the same middle", () => {
    const soft = featherSelection(box(12, 12, 16, 16), 40, 40, 4);
    expect(coverageAt(soft, 20, 20)).toBe(255);
    const edge = [9, 11, 12, 14].map(x => coverageAt(soft, x, 20));
    expect(edge).toEqual([...edge].sort((a, b) => a - b));
    expect(edge[1]).toBeGreaterThan(0);
    expect(edge[2]).toBeLessThan(255);
    expect(Math.abs(area(soft, 40) - 256)).toBeLessThan(4);
  });

  it("keeps a mask lined up when its rect is cut to the layer", () => {
    const rect = { x: 2, y: 2, w: 2, h: 2 };
    const cut = { rect, mask: cropMask(triangle, rect) };
    for (const [x, y] of [[2, 2], [3, 2], [2, 3], [3, 3]]) expect(coverageAt(cut, x, y)).toBe(coverageAt(triangle, x, y));
  });
});

describe("finding the selection", () => {
  it("limits other raster layers at the same place on the canvas", () => {
    const canvas = { width: 20, height: 20 };
    const layers = { a: { id: "a", ox: 5, oy: 0, canvas }, b: { id: "b", ox: 0, oy: 2, canvas } };
    expect(selectionOnLayer(triangle, layers, layers.a)).toBe(triangle);
    const moved = selectionOnLayer(triangle, layers, layers.b);
    expect(moved.rect).toEqual({ x: 6, y: -1, w: 3, h: 3 });
    expect(selectionMissesLayer(moved, layers.b)).toBe(false);
    expect(selectionMissesLayer(box(20, 0, 4, 4), layers.b)).toBe(true);
    expect(selectionOnLayer(null, layers, layers.b)).toBeNull();
    expect(selectionOnLayer({ ...triangle, layerId: "gone" }, layers, layers.b)).toBeNull();
  });

  it("knows the empty corner of a mask from the selected part, also mid move", () => {
    expect(pointInSelection({ x: 1.5, y: 1.5 }, triangle)).toBe(true);
    expect(pointInSelection({ x: 3.5, y: 1.5 }, triangle)).toBe(false);
    expect(pointInSelection({ x: 11.5, y: 1.5 }, { ...triangle, floating: { ox: 10, oy: 0 } })).toBe(true);
  });

  it("tells whether a stroke reaches it", () => {
    const selection = box(10, 10, 5, 5);
    expect(strokeTouchesSelection(selection, { x: 0, y: 12 }, { x: 30, y: 12 }, 1)).toBe(true);
    expect(strokeTouchesSelection(selection, { x: 0, y: 2 }, { x: 30, y: 2 }, 3)).toBe(false);
    expect(strokeTouchesSelection(selection, { x: 6, y: 6 }, { x: 6, y: 6 }, 5)).toBe(false);
  });

  it("outlines the real shape, holes included", () => {
    expect(maskOutline({ w: 2, h: 2, data: new Uint8Array(4).fill(255) })).toEqual([[[0, 0], [2, 0], [2, 2], [0, 2]]]);
    const ring = maskOutline({ w: 3, h: 3, data: Uint8Array.from([255, 255, 255, 255, 0, 255, 255, 255, 255]) });
    expect(ring).toHaveLength(2);
    expect(maskOutline({ w: 1, h: 1, data: Uint8Array.from([90]) })).toBeNull();
  });
});
