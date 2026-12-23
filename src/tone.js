// Levels and Curves. Both turn their settings into one lookup table per color
// channel, so a picture of any size costs three lookups per pixel.
export const TONE_CHANNELS = [
  ["rgb", "RGB"],
  ["r", "Red"],
  ["g", "Green"],
  ["b", "Blue"],
];

const CHANNEL_KEYS = TONE_CHANNELS.map(([key]) => key);
const forEveryChannel = (value) => Object.freeze(Object.fromEntries(CHANNEL_KEYS.map(key => [key, value])));

export const DEFAULT_LEVELS_CHANNEL = Object.freeze({ inBlack: 0, gamma: 1, inWhite: 255, outBlack: 0, outWhite: 255 });
export const DEFAULT_CURVE_POINTS = Object.freeze([Object.freeze([0, 0]), Object.freeze([255, 255])]);
export const DEFAULT_LEVELS = forEveryChannel(DEFAULT_LEVELS_CHANNEL);
export const DEFAULT_CURVES = forEveryChannel(DEFAULT_CURVE_POINTS);

export function levelsTable({ inBlack, gamma, inWhite, outBlack, outWhite } = DEFAULT_LEVELS_CHANNEL) {
  const span = Math.max(1, inWhite - inBlack);
  return Uint8ClampedArray.from({ length: 256 }, (_, value) => {
    const level = Math.max(0, Math.min(1, (value - inBlack) / span));
    return outBlack + level ** (1 / Math.max(0.01, gamma)) * (outWhite - outBlack);
  });
}

// A smooth line through every point that never swings past them (monotone cubic).
// Flat before the first point and after the last.
export function curveTable(points = DEFAULT_CURVE_POINTS) {
  const line = [...points].sort((a, b) => a[0] - b[0]);
  const last = line.length - 1;
  const slopes = line.slice(1).map(([x, y], i) => (y - line[i][1]) / Math.max(1e-6, x - line[i][0]));
  const tangents = line.map((_, i) => {
    if (i === 0) return slopes[0] ?? 0;
    if (i === last) return slopes[last - 1];
    return slopes[i - 1] * slopes[i] <= 0 ? 0 : (slopes[i - 1] + slopes[i]) / 2;
  });
  slopes.forEach((slope, i) => {
    if (slope === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
      return;
    }
    const steepness = Math.hypot(tangents[i] / slope, tangents[i + 1] / slope);
    if (steepness <= 3) return;
    tangents[i] *= 3 / steepness;
    tangents[i + 1] *= 3 / steepness;
  });
  return Uint8ClampedArray.from({ length: 256 }, (_, value) => {
    if (value <= line[0][0]) return line[0][1];
    if (value >= line[last][0]) return line[last][1];
    const i = line.findIndex(([x]) => x > value) - 1;
    const [x0, y0] = line[i];
    const [x1, y1] = line[i + 1];
    const width = x1 - x0;
    const t = (value - x0) / width;
    return (1 + 2 * t) * (1 - t) ** 2 * y0
      + t * (1 - t) ** 2 * width * tangents[i]
      + t * t * (3 - 2 * t) * y1
      + t * t * (t - 1) * width * tangents[i + 1];
  });
}

function applyTables(imageData, settings, toTable) {
  const all = toTable(settings?.rgb);
  const tables = ["r", "g", "b"].map(key => toTable(settings?.[key]).map(value => all[value]));
  const next = new ImageData(new Uint8ClampedArray(imageData.data), imageData.width, imageData.height);
  const { data } = next;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = tables[0][data[i]];
    data[i + 1] = tables[1][data[i + 1]];
    data[i + 2] = tables[2][data[i + 2]];
  }
  return next;
}

export const applyLevels = (imageData, settings) => applyTables(imageData, settings, levelsTable);
export const applyCurves = (imageData, settings) => applyTables(imageData, settings, curveTable);

// How many pixels have each brightness, for all four channel choices. `counts`
// decides whether a pixel is included, so a selection shows only its own pixels.
export function toneHistograms({ data, width }, counts = null) {
  const bins = Object.fromEntries(CHANNEL_KEYS.map(key => [key, new Uint32Array(256)]));
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue;
    if (counts && !counts((i / 4) % width, Math.floor(i / 4 / width))) continue;
    ["r", "g", "b"].forEach((key, c) => {
      bins[key][data[i + c]] += 1;
      bins.rgb[data[i + c]] += 1;
    });
  }
  return bins;
}
