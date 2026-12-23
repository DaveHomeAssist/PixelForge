import { drawShape } from "./shapes.js";
import { drawText } from "./text.js";
import { makeCanvas } from "./utils.js";

// The one place layers are turned into pixels. The editor canvas, the image
// exports and Merge Down all draw through here, so what is on screen is what
// ends up in the file. scripts/pixelforge-file-smoke.run-code.js compares the
// two pixel by pixel in a real browser.

// Canvas shadows and filters ignore the current transform, so their sizes have
// to be multiplied by hand. `scale` is output pixels per document pixel.
function applyEffect(ctx, effect, scale) {
  if (effect === "shadow") {
    ctx.shadowColor = "rgba(17, 24, 39, 0.35)";
    ctx.shadowBlur = 18 * scale;
    ctx.shadowOffsetX = 8 * scale;
    ctx.shadowOffsetY = 10 * scale;
  } else if (effect === "glow") {
    ctx.shadowColor = "rgba(42, 111, 151, 0.5)";
    ctx.shadowBlur = 18 * scale;
  } else if (effect === "blur") {
    ctx.filter = `blur(${3 * scale}px)`;
  }
}

// Clipping has never clipped: it drew the layer in Normal blend over whatever
// was there. Files that carry the flag keep that look until clipping is real.
export function layerComposite(layer) {
  return layer.clipToBelow ? "source-over" : layer.blend || "source-over";
}

export function drawLayer(ctx, layer, { docW, docH, scale = 1 }) {
  ctx.save();
  ctx.globalAlpha = layer.opacity;
  ctx.globalCompositeOperation = layerComposite(layer);
  applyEffect(ctx, layer.effect, scale);
  ctx.translate(layer.ox, layer.oy);
  if (layer.maskEnabled) {
    // Stand in mask, a fixed 5% inset. The control is hidden; older files that
    // use it still look the same on the canvas and in the export.
    const mw = layer.canvas?.width || docW;
    const mh = layer.canvas?.height || docH;
    ctx.beginPath();
    ctx.rect(mw * 0.05, mh * 0.05, mw * 0.9, mh * 0.9);
    ctx.clip();
  }
  if (layer.type === "raster") ctx.drawImage(layer.canvas, 0, 0);
  else if (layer.type === "text") drawText(ctx, layer);
  else layer.shapes.forEach(shape => drawShape(ctx, shape));
  ctx.restore();
}

// Pixels lifted by a selection move sit in the selection, not in a layer,
// until they are dropped. They are on screen, so they belong in the export.
function drawFloatingSelection(ctx, editorDoc, selectionMask) {
  const layer = selectionMask?.floating ? editorDoc.layers[selectionMask.layerId] : null;
  if (!layer) return;
  const { rect, floating } = selectionMask;
  const lifted = makeCanvas(rect.w, rect.h);
  lifted.getContext("2d").putImageData(floating.imageData, 0, 0);
  ctx.save();
  ctx.translate(layer.ox || 0, layer.oy || 0);
  ctx.globalAlpha = layer.opacity ?? 1;
  ctx.drawImage(lifted, rect.x + floating.ox, rect.y + floating.oy);
  ctx.restore();
}

// Draws every visible layer in document space. The caller sets the transform
// and passes its scale. `ctx` must start transparent when `needsOwnSurface` is
// true, or blend modes would mix with the checkerboard or a white page.
export function composeDocument(ctx, editorDoc, { docW, docH, scale = 1, selectionMask = null }) {
  for (const id of editorDoc.order) {
    const layer = editorDoc.layers[id];
    if (layer?.visible) drawLayer(ctx, layer, { docW, docH, scale });
  }
  drawFloatingSelection(ctx, editorDoc, selectionMask);
}

export function needsOwnSurface(editorDoc) {
  return editorDoc.order.some(id => {
    const layer = editorDoc.layers[id];
    return layer?.visible && layerComposite(layer) !== "source-over";
  });
}

// The image export: the composed document on its own canvas, with the page
// color slid underneath at the end so it never takes part in blending.
export function renderDocumentImage(editorDoc, {
  docW, docH, region = null, scale = 1, background = null, selectionMask = null,
}) {
  const area = region || { x: 0, y: 0, w: docW, h: docH };
  const canvas = makeCanvas(Math.max(1, Math.round(area.w * scale)), Math.max(1, Math.round(area.h * scale)));
  const ctx = canvas.getContext("2d");
  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-area.x, -area.y);
  composeDocument(ctx, editorDoc, { docW, docH, scale, selectionMask });
  ctx.restore();
  if (background) {
    ctx.save();
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
  }
  return canvas;
}
