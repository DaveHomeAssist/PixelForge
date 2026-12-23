import { describe, expect, it } from "vitest";
import { buildSvgExport } from "../svgExport.js";
import { buildRegularPoints } from "../shapes.js";

const STYLE = { fill: "#ff0000", stroke: "#00ff00", strokeWidth: 4 };
const vector = (shapes, extra = {}) => ({
  id: "v", name: "Shapes", type: "vector", visible: true, opacity: 1, blend: "source-over", ox: 0, oy: 0, shapes, ...extra,
});

function exportLayers(layers, options = {}) {
  const doc = { order: layers.map((_, i) => `l${i}`), layers: Object.fromEntries(layers.map((layer, i) => [`l${i}`, layer])) };
  const result = buildSvgExport(doc, { docW: 400, docH: 300, ...options });
  const xml = new DOMParser().parseFromString(result.svg, "image/svg+xml");
  expect(xml.querySelector("parsererror")).toBeNull();
  const attrs = (selector) => {
    const node = xml.querySelector(selector);
    return node && Object.fromEntries([...node.attributes].map(a => [a.name, a.value]));
  };
  return { ...result, xml, attrs };
}

describe("buildSvgExport", () => {
  it("writes every shape type as its own SVG element with its colors", () => {
    const star = { type: "star", x: 100, y: 0, w: 40, h: 40, ...STYLE };
    const { attrs, xml, shapeCount } = exportLayers([vector([
      { type: "rect", x: 10, y: 20, w: 30, h: 40, ...STYLE },
      { type: "ellipse", x: 50, y: 20, w: 30, h: 40, ...STYLE },
      { type: "polygon", x: 0, y: 100, w: 40, h: 40, sides: 6, ...STYLE },
      star,
      { type: "line", x1: 1, y1: 2, x2: 3, y2: 4, stroke: "#0000ff", strokeWidth: 3 },
      { type: "path", x1: 5, y1: 6, x2: 7, y2: 8, stroke: "#ffff00", strokeWidth: 3 },
    ])]);

    expect(shapeCount).toBe(6);
    expect(attrs("rect")).toEqual({ x: "10", y: "20", width: "30", height: "40", fill: "#ff0000", stroke: "#00ff00", "stroke-width": "4" });
    expect(attrs("ellipse")).toMatchObject({ cx: "65", cy: "40", rx: "15", ry: "20" });
    const polygons = [...xml.querySelectorAll("polygon")].map(p => p.getAttribute("points").split(" "));
    expect(polygons.map(p => p.length)).toEqual([6, 10]);
    const [tip] = buildRegularPoints(star, 5, 0.45);
    expect(polygons[1][0]).toBe(`${tip.x},${tip.y}`);
    const lines = [...xml.querySelectorAll("line")];
    expect(lines.map(l => l.getAttribute("stroke"))).toEqual(["#0000ff", "#ffff00"]);
    expect(lines[0].getAttribute("fill")).toBe("none");
  });

  it("bakes layer offsets in and puts layer opacity on each paint", () => {
    const { attrs, svg } = exportLayers([vector(
      [{ type: "rect", x: 10, y: 20, w: 30, h: 40, ...STYLE }],
      { ox: 5, oy: -10, opacity: 0.5, blend: "screen" },
    )]);
    expect(attrs("rect")).toMatchObject({ x: "15", y: "10", "fill-opacity": "0.5", "stroke-opacity": "0.5", style: "mix-blend-mode:screen" });
    expect(svg).not.toContain("transform");
  });

  it("keeps fill only, stroke only and flat rectangles visible, and skips unpainted shapes", () => {
    const { xml, attrs, shapeCount } = exportLayers([vector([
      { type: "ellipse", x: 0, y: 0, w: 10, h: 10, fill: "#ff0000", stroke: null },
      { type: "polygon", x: 0, y: 0, w: 10, h: 10, fill: null, stroke: "#00ff00" },
      { type: "rect", x: 5, y: 5, w: 20, h: 0, fill: null, stroke: "#00ff00" },
      { type: "rect", x: 0, y: 0, w: 10, h: 10, fill: null, stroke: null },
      { type: "rect", x: Number.NaN, y: 0, w: 10, h: 10, ...STYLE },
    ])]);
    expect(shapeCount).toBe(3);
    expect(attrs("ellipse")).toMatchObject({ fill: "#ff0000", stroke: "none" });
    expect(attrs("polygon")).toMatchObject({ fill: "none", stroke: "#00ff00", "stroke-width": "2" });
    expect(attrs("line")).toMatchObject({ x1: "5", y1: "5", x2: "25", y2: "5" });
    expect(xml.querySelector("rect")).toBeNull();
  });

  it("names the visible raster and text layers it leaves out, and ignores hidden ones", () => {
    const shape = { type: "rect", x: 0, y: 0, w: 10, h: 10, ...STYLE };
    const { leftOut, svg, shapeCount } = exportLayers([
      { name: "Background", type: "raster", visible: true, opacity: 1 },
      vector([shape]),
      { name: "Title", type: "text", visible: true, opacity: 1 },
      { name: "Hidden photo", type: "raster", visible: false, opacity: 1 },
      vector([shape], { name: "Hidden shapes", visible: false }),
      vector([shape], { name: "Clear shapes", opacity: 0 }),
    ]);
    expect(leftOut).toEqual([{ name: "Background", type: "raster" }, { name: "Title", type: "text" }]);
    expect(shapeCount).toBe(1);
    expect(svg).not.toMatch(/<image|<text|Hidden|Clear/);
  });

  it("reports layers that lose an effect, mask or clipping", () => {
    const shape = { type: "rect", x: 0, y: 0, w: 10, h: 10, ...STYLE };
    const { plain, svg } = exportLayers([
      vector([shape], { name: "Glow", effect: "glow" }),
      vector([shape], { name: "Masked", maskEnabled: true }),
      vector([shape], { name: "Plain" }),
    ]);
    expect(plain).toEqual(["Glow", "Masked"]);
    // Laser Live skips anything with a clip path, so none is written.
    expect(svg).not.toMatch(/clip-path|mask=|filter/);
  });

  it("crops to a region: drops shapes outside it and keeps crossing ones whole", () => {
    const { attrs, shapeCount, outside, crossing } = exportLayers([vector([
      { type: "rect", x: 110, y: 60, w: 10, h: 10, ...STYLE },
      { type: "ellipse", x: 190, y: 60, w: 40, h: 40, ...STYLE },
      { type: "polygon", x: 300, y: 200, w: 10, h: 10, ...STYLE },
    ])], { region: { x: 100, y: 50, w: 100, h: 80 } });
    expect({ shapeCount, outside, crossing }).toEqual({ shapeCount: 2, outside: 1, crossing: 1 });
    expect(attrs("svg")).toMatchObject({ width: "100", height: "80", viewBox: "100 50 100 80" });
    expect(attrs("ellipse")).toMatchObject({ rx: "20" });
    expect(attrs("polygon")).toBeNull();
  });

  it("escapes layer names and colors", () => {
    const { xml } = exportLayers([vector(
      [{ type: "rect", x: 0, y: 0, w: 10, h: 10, fill: null, stroke: "\"/><script>" }],
      { name: "A & B <\u0007\"x\">" },
    )]);
    expect(xml.querySelector("title").textContent).toBe("A & B <\"x\">");
    expect(xml.querySelector("script")).toBeNull();
  });
});
