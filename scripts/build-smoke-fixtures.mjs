// Writes the project and image fixtures the browser smoke opens. Run it by hand
// after changing LAYER_EFFECTS or BLENDS, then commit what it writes:
//   node scripts/build-smoke-fixtures.mjs
// quadrants.jpg is the same picture on white, saved once at quality 95. Node
// has no JPEG encoder, so this script does not rebuild it.

import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { BLENDS, LAYER_EFFECTS } from "../src/layerModes.js";

const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");

function chunk(type, body) {
  const out = Buffer.alloc(body.length + 12);
  out.writeUInt32BE(body.length, 0);
  out.write(type, 4, "latin1");
  body.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, body.length + 8)), body.length + 8);
  return out;
}

// `paint(x, y)` returns [r, g, b, a] or null for a clear pixel.
function png(width, height, paint) {
  const rows = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pixel = paint(x, y);
      if (pixel) rows.set(pixel, y * (width * 4 + 1) + 1 + x * 4);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(rows, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
  ]);
}

const dataUrl = (width, height, paint) => `data:image/png;base64,${png(width, height, paint).toString("base64")}`;
const meta = (id, type, extra = {}) => ({
  id, name: id, type, visible: true, opacity: 1, blend: "source-over", locked: false,
  ox: 0, oy: 0, effect: null, maskEnabled: false, clipToBelow: false, ...extra,
});
const project = (size, aid, layers) => ({ v: 3, w: size, h: size, aid, selectedShape: null, layers });
const save = (name, value) => writeFileSync(path.join(outDir, name), `${JSON.stringify(value, null, 1)}\n`);

/* ---- Export parity: one 72 px cell for every blend mode and every effect ---- */

const SIZE = 400;
const cells = [];
const cellAt = (index) => ({ x: 20 + (index % 5) * 72, y: 20 + Math.floor(index / 5) * 72 });
const addCell = (build) => {
  const cell = cellAt(cells.length);
  cells.push(build(cell));
};
// A swatch with a solid half and a half clear half, so alpha is covered too.
const swatch = (id, cell, extra, inset = 12) => ({
  ...meta(id, "raster", extra),
  contentHint: "edited",
  data: dataUrl(SIZE, SIZE, (x, y) => {
    const dx = x - cell.x - inset;
    const dy = y - cell.y - inset;
    const side = 72 - inset * 2;
    if (dx < 0 || dy < 0 || dx >= side || dy >= side) return null;
    return [220 - dx * 2, 60 + dy * 3, 90 + dx, dx < side / 2 ? 255 : 128];
  }),
});

for (const blend of BLENDS) addCell(cell => swatch(`blend ${blend}`, cell, { blend }));
for (const effect of LAYER_EFFECTS) {
  addCell(cell => swatch(`${effect} on pixels`, cell, { effect }, 20));
  addCell(cell => ({
    ...meta(`${effect} on a shape`, "vector", { effect, ox: cell.x, oy: cell.y }),
    shapes: [{ id: `${effect}-shape`, type: "ellipse", x: 18, y: 20, w: 34, h: 28, fill: "#f5a623", stroke: "#7a1f3d", strokeWidth: 3 }],
  }));
  addCell(cell => ({
    ...meta(`${effect} on text`, "text", { effect, ox: cell.x + 14, oy: cell.y + 16 }),
    text: "Ag", fontFamily: "system-arial", fontSize: 32, fontWeight: 700, italic: false, color: "#1f6f4a", align: "left", maxWidth: null,
  }));
}
// Hangs over the bottom edge of the 5% inset, which cuts it at y 380.
addCell(cell => swatch("old mask", { x: cell.x, y: cell.y + 20 }, { maskEnabled: true }, 4));
addCell(cell => swatch("old clipping", cell, { clipToBelow: true, blend: "multiply" }));
addCell(cell => swatch("half opacity", cell, { opacity: 0.5 }));
addCell(cell => ({
  ...meta("shadow and multiply", "vector", { effect: "shadow", blend: "multiply", opacity: 0.8, ox: cell.x, oy: cell.y }),
  shapes: [{ id: "both-shape", type: "star", x: 14, y: 14, w: 40, h: 40, fill: "#5cc8ff", stroke: null, strokeWidth: 1 }],
}));

save("export-parity.pforge", project(SIZE, "background", [
  {
    ...meta("background", "raster"),
    contentHint: "background",
    data: dataUrl(SIZE, SIZE, (x, y) => [70 + Math.floor(x / 4), 190 - Math.floor(y / 4), 120 + Math.floor((x + y) / 8), 255]),
  },
  ...cells,
]));

/* ---- Save and open: every layer type with every field away from its default ---- */

save("round-trip.pforge", project(240, "words", [
  {
    ...meta("paint", "raster", { name: "Paint & \"pixels\"", opacity: 0.75, blend: "overlay", ox: 6, oy: -4, effect: "glow" }),
    contentHint: "edited",
    data: dataUrl(240, 240, (x, y) => ((x - 120) ** 2 + (y - 120) ** 2 < 8100 ? [x, y, 255 - x, 255] : null)),
  },
  {
    ...meta("shapes", "vector", { name: "All six shapes", locked: true, ox: 3, oy: 9, effect: "shadow" }),
    shapes: [
      { id: "s-rect", type: "rect", x: 10, y: 12, w: 50, h: 34, fill: "#ff0055", stroke: "#003355", strokeWidth: 3 },
      { id: "s-ellipse", type: "ellipse", x: 80, y: 10, w: 44, h: 40, fill: null, stroke: "#00aa88", strokeWidth: 5 },
      { id: "s-polygon", type: "polygon", x: 150, y: 10, w: 40, h: 40, sides: 6, fill: "#8844ff", stroke: null, strokeWidth: 2 },
      { id: "s-star", type: "star", x: 20, y: 80, w: 48, h: 48, points: 7, innerRatio: 0.3, fill: "#ffcc00", stroke: "#222222", strokeWidth: 1 },
      { id: "s-line", type: "line", x1: 90, y1: 90, x2: 150, y2: 130, stroke: "#11bb22", strokeWidth: 4 },
      { id: "s-path", type: "path", x1: 160, y1: 80, x2: 200, y2: 140, stroke: "#bb1122", strokeWidth: 6 },
    ],
  },
  {
    ...meta("words", "text", { name: "Words", opacity: 0.9, blend: "multiply", ox: 24.5, oy: 150, effect: "blur" }),
    text: "Two lines,\n<kept> as typed", fontFamily: "system-arial", fontSize: 22, fontWeight: 700, italic: true, color: "#224466", align: "center", maxWidth: 160,
  },
  { ...meta("hidden", "vector", { name: "Hidden, old mask and clipping", visible: false, maskEnabled: true, clipToBelow: true }), shapes: [] },
]));

/* ---- Import: red, green and blue quarters, and one clear quarter ---- */

const QUARTERS = [[208, 32, 48], [32, 160, 80], [40, 80, 208], null];
writeFileSync(path.join(outDir, "quadrants.png"), png(120, 80, (x, y) => {
  const color = QUARTERS[(x < 60 ? 0 : 1) + (y < 40 ? 0 : 2)];
  return color ? [...color, 255] : null;
}));
