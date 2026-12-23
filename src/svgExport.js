import { BLENDS } from "./constants.js";
import { buildRegularPoints, getShapeBounds } from "./shapes.js";

// SVG export: visible vector shapes become plain SVG elements, one to one, so a
// laser or plotter app (Laser Live first) gets real lines instead of a traced
// picture. Three choices keep those readers happy:
// - layer offsets are baked into the coordinates, so there are no transforms;
// - layer opacity goes on each paint, which is how the canvas applies it;
// - no background box, because a laser would draw it as an outline.
// Raster and text layers have no line data. They are reported, never dropped
// silently: see `leftOut`.

const num = (value) => String(+value.toFixed(3));

// XML 1.0 has no way to write most control characters, even escaped.
const escapeXml = (value) => String(value)
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;");

const element = (name, attrs) => `<${name} ${Object.entries(attrs)
  .filter(([, value]) => value !== null && value !== undefined)
  .map(([key, value]) => `${key}="${typeof value === "number" ? num(value) : escapeXml(value)}"`)
  .join(" ")}/>`;

const isLine = (shape) => shape.type === "line" || shape.type === "path";

function shapeGeometry(shape, ox, oy) {
  if (isLine(shape)) {
    return ["line", { x1: shape.x1 + ox, y1: shape.y1 + oy, x2: shape.x2 + ox, y2: shape.y2 + oy }];
  }
  const box = getShapeBounds(shape);
  const x = box.left + ox;
  const y = box.top + oy;
  if (shape.type === "rect") {
    // A rectangle dragged flat shows as a line on the canvas. SVG draws nothing
    // for a zero sized rect, so write the line.
    if (!box.width || !box.height) {
      return ["line", { x1: x, y1: y, x2: x + box.width, y2: y + box.height }];
    }
    return ["rect", { x, y, width: box.width, height: box.height }];
  }
  if (shape.type === "ellipse") {
    if (!box.width || !box.height) return null;
    return ["ellipse", { cx: x + box.width / 2, cy: y + box.height / 2, rx: box.width / 2, ry: box.height / 2 }];
  }
  const points = shape.type === "polygon"
    ? buildRegularPoints(shape, shape.sides || 5)
    : shape.type === "star"
      ? buildRegularPoints(shape, shape.points || 5, shape.innerRatio || 0.45)
      : null;
  if (!points) return null;
  return ["polygon", { points: points.map(p => `${num(p.x + ox)},${num(p.y + oy)}`).join(" ") }];
}

function shapeElement(shape, layer) {
  const fill = isLine(shape) ? null : shape.fill;
  if (!fill && !shape.stroke) return null;
  const geometry = shapeGeometry(shape, layer.ox || 0, layer.oy || 0);
  if (!geometry) return null;
  const opacity = layer.opacity ?? 1;
  const alpha = opacity < 1 ? opacity : null;
  const blend = layer.blend !== "source-over" && BLENDS.includes(layer.blend) ? layer.blend : null;
  return element(geometry[0], {
    ...geometry[1],
    fill: fill || "none",
    "fill-opacity": fill ? alpha : null,
    stroke: shape.stroke || "none",
    "stroke-opacity": shape.stroke ? alpha : null,
    "stroke-width": shape.stroke ? shape.strokeWidth || 2 : null,
    style: blend && `mix-blend-mode:${blend}`,
  });
}

// Where a shape sits against the exported area: "inside", "crossing" or "outside".
function placement(shape, layer, region) {
  const box = getShapeBounds(shape);
  const left = box.left + (layer.ox || 0);
  const top = box.top + (layer.oy || 0);
  const right = left + box.width;
  const bottom = top + box.height;
  const pad = shape.stroke ? (shape.strokeWidth || 2) / 2 : 0;
  if (right + pad <= region.x || left - pad >= region.x + region.w
    || bottom + pad <= region.y || top - pad >= region.y + region.h) return "outside";
  const inside = left >= region.x && top >= region.y
    && right <= region.x + region.w && bottom <= region.y + region.h;
  return inside ? "inside" : "crossing";
}

const isFiniteShape = (shape) => Object.values(getShapeBounds(shape)).every(Number.isFinite);

export function buildSvgExport(editorDoc, { docW, docH, region } = {}) {
  const area = region || { x: 0, y: 0, w: docW, h: docH };
  const report = {
    shapeCount: 0,
    outside: 0, // shapes fully outside the exported area, not written
    crossing: 0, // shapes over its edge, written whole
    leftOut: [], // visible layers SVG can't carry: { name, type }
    plain: [], // vector layers that lose an effect, mask or clipping
  };
  const groups = [];
  for (const id of editorDoc.order) {
    const layer = editorDoc.layers[id];
    if (!layer?.visible || layer.opacity === 0) continue;
    if (layer.type !== "vector") {
      report.leftOut.push({ name: layer.name || "Untitled", type: layer.type });
      continue;
    }
    const lines = [];
    for (const shape of layer.shapes || []) {
      if (!isFiniteShape(shape)) continue;
      const markup = shapeElement(shape, layer);
      if (!markup) continue;
      const where = placement(shape, layer, area);
      if (where === "outside") {
        report.outside += 1;
        continue;
      }
      if (where === "crossing") report.crossing += 1;
      lines.push(`    ${markup}`);
    }
    if (!lines.length) continue;
    report.shapeCount += lines.length;
    if (layer.effect || layer.maskEnabled || layer.clipToBelow) report.plain.push(layer.name || "Untitled");
    groups.push(`  <g>\n    <title>${escapeXml(layer.name || "Untitled")}</title>\n${lines.join("\n")}\n  </g>`);
  }
  // The cap and miter limit match the canvas, whose defaults differ from SVG's.
  const svg = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(area.w)}" height="${num(area.h)}" viewBox="${[area.x, area.y, area.w, area.h].map(num).join(" ")}" stroke-linecap="round" stroke-miterlimit="10">`,
    ...groups,
    "</svg>",
    "",
  ].join("\n");
  return { svg, ...report };
}
