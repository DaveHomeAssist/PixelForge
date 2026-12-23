import { describe, expect, it } from "vitest";
import { applyImageEffect } from "../imageEffects.js";
import {
  DEFAULT_CURVES, DEFAULT_LEVELS, DEFAULT_LEVELS_CHANNEL, curveTable, levelsTable, toneHistograms,
} from "../tone.js";

const ramp = () => {
  const image = new ImageData(256, 1);
  for (let i = 0; i < 256; i += 1) image.data.set([i, i, i, i], i * 4);
  return image;
};
const channel = (image, c) => Array.from({ length: image.width }, (_, i) => image.data[i * 4 + c]);
const identity = Array.from({ length: 256 }, (_, i) => i);

describe("levels and curves", () => {
  it("change nothing until something is set", () => {
    expect(applyImageEffect(ramp(), "levels", DEFAULT_LEVELS).data).toEqual(ramp().data);
    expect(applyImageEffect(ramp(), "curves", DEFAULT_CURVES).data).toEqual(ramp().data);
  });

  it("levels stretch the range, bend the middle and limit the output", () => {
    const stretched = levelsTable({ ...DEFAULT_LEVELS_CHANNEL, inBlack: 50, inWhite: 200 });
    expect([stretched[50], stretched[125], stretched[200]]).toEqual([0, 128, 255]);
    expect(levelsTable({ ...DEFAULT_LEVELS_CHANNEL, gamma: 2 })[64]).toBeGreaterThan(100);
    const limited = levelsTable({ ...DEFAULT_LEVELS_CHANNEL, outBlack: 20, outWhite: 230 });
    expect([limited[0], limited[255]]).toEqual([20, 230]);
  });

  it("curves pass through every point and never swing past them", () => {
    const table = curveTable([[0, 0], [64, 40], [70, 200], [192, 210], [255, 255]]);
    expect([table[0], table[64], table[70], table[192], table[255]]).toEqual([0, 40, 200, 210, 255]);
    for (let i = 1; i < 256; i += 1) expect(table[i]).toBeGreaterThanOrEqual(table[i - 1]);
    const flat = curveTable([[40, 10], [200, 240]]);
    expect([flat[0], flat[255]]).toEqual([10, 240]);
  });

  it("change one color channel alone, and leave alpha be", () => {
    const next = applyImageEffect(ramp(), "levels", { ...DEFAULT_LEVELS, r: { ...DEFAULT_LEVELS_CHANNEL, outBlack: 255 } });
    expect(new Set(channel(next, 0))).toEqual(new Set([255]));
    expect(channel(next, 1)).toEqual(identity);
    expect(channel(next, 3)).toEqual(identity);
  });

  it("count only visible pixels, and only the selected ones", () => {
    const image = new ImageData(Uint8ClampedArray.from([10, 20, 30, 255, 10, 0, 0, 255, 99, 99, 99, 0]), 3, 1);
    expect(toneHistograms(image).r[10]).toBe(2);
    expect(toneHistograms(image).r[99]).toBe(0);
    expect(toneHistograms(image, x => x === 0).r[10]).toBe(1);
  });
});
