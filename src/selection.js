import { gaussianBlurPlane } from "./gaussian.js";

// A selection is { layerId, rect, mask, floating }. `rect` is in the layer's own
// pixels. `mask` holds how far each pixel inside `rect` is selected: 0 is not at
// all, 255 is fully, and a feathered edge has values between. No mask means the
// whole rect is selected.
export const COVERED = 255;
export const MAX_SELECTION_STEP = 100;

export function coverageAt({ rect, mask }, x, y) {
  const column = x - rect.x;
  const row = y - rect.y;
  if (column < 0 || row < 0 || column >= rect.w || row >= rect.h) return 0;
  return mask ? mask.data[row * mask.w + column] : COVERED;
}

export function pointInSelection(point, selection) {
  const { floating } = selection;
  return coverageAt(selection, Math.floor(point.x) - (floating?.ox || 0), Math.floor(point.y) - (floating?.oy || 0)) > 0;
}

// Keeps a mask in step with a rect that was cut to fit its layer.
export function cropMask({ rect, mask }, next) {
  if (!mask || (rect.x === next.x && rect.y === next.y && rect.w === next.w && rect.h === next.h)) return mask;
  const data = new Uint8Array(next.w * next.h);
  for (let y = 0; y < next.h; y += 1) {
    for (let x = 0; x < next.w; x += 1) data[y * next.w + x] = coverageAt({ rect, mask }, next.x + x, next.y + y);
  }
  return { w: next.w, h: next.h, data };
}

// The selection as another layer sees it. The outline stays on the canvas when
// the active layer changes, so it limits edits on every raster layer under it.
export function selectionOnLayer(selection, layers, layer) {
  const home = selection ? layers[selection.layerId] : null;
  if (!home || !layer?.canvas) return null;
  if (home.id === layer.id) return selection;
  return {
    ...selection,
    layerId: layer.id,
    rect: {
      ...selection.rect,
      x: selection.rect.x + Math.round((home.ox || 0) - (layer.ox || 0)),
      y: selection.rect.y + Math.round((home.oy || 0) - (layer.oy || 0)),
    },
  };
}

export function selectionMissesLayer({ rect }, { canvas }) {
  return rect.x >= canvas.width || rect.y >= canvas.height || rect.x + rect.w <= 0 || rect.y + rect.h <= 0;
}

// Every edit that has to stay inside a selection ends here. `after` keeps its
// pixels where the selection covers them and gets `before` back everywhere else.
// `origin` is where the two pictures sit on the layer. Changes `after` in place.
export function keepInsideSelection(before, after, selection, origin = { x: 0, y: 0 }) {
  const { width, height, data: next } = after;
  const { data: old } = before;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const cover = coverageAt(selection, origin.x + x, origin.y + y);
      if (cover === COVERED) continue;
      const i = (y * width + x) * 4;
      if (cover === 0) {
        next[i] = old[i];
        next[i + 1] = old[i + 1];
        next[i + 2] = old[i + 2];
        next[i + 3] = old[i + 3];
        continue;
      }
      // Mix by alpha, or a clear pixel would bleed its hidden color into the edge.
      const share = cover / COVERED;
      const oldWeight = old[i + 3] * (1 - share);
      const newWeight = next[i + 3] * share;
      const alpha = oldWeight + newWeight;
      for (let c = 0; c < 3; c += 1) {
        next[i + c] = alpha > 0 ? (old[i + c] * oldWeight + next[i + c] * newWeight) / alpha : 0;
      }
      next[i + 3] = alpha;
    }
  }
  return after;
}

// True when a round brush going from one point to the other covers a selected pixel.
export function strokeTouchesSelection(selection, from, to, radius) {
  const { rect } = selection;
  const reach = radius + 0.5;
  const left = Math.max(rect.x, Math.floor(Math.min(from.x, to.x) - reach));
  const top = Math.max(rect.y, Math.floor(Math.min(from.y, to.y) - reach));
  const right = Math.min(rect.x + rect.w - 1, Math.ceil(Math.max(from.x, to.x) + reach));
  const bottom = Math.min(rect.y + rect.h - 1, Math.ceil(Math.max(from.y, to.y) + reach));
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = dx * dx + dy * dy;
  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      if (!coverageAt(selection, x, y)) continue;
      const px = x + 0.5 - from.x;
      const py = y + 0.5 - from.y;
      const along = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0;
      if (Math.hypot(px - along * dx, py - along * dy) <= reach) return true;
    }
  }
  return false;
}

/* ---- Shape the selection ----
   Each one returns { rect, mask }, or null when nothing is left selected. */

function readArea(selection, grow, width, height) {
  const { rect } = selection;
  const x = Math.max(0, rect.x - grow);
  const y = Math.max(0, rect.y - grow);
  const w = Math.max(0, Math.min(width, rect.x + rect.w + grow) - x);
  const h = Math.max(0, Math.min(height, rect.y + rect.h + grow) - y);
  const data = new Uint8Array(w * h);
  for (let row = 0; row < h; row += 1) {
    for (let column = 0; column < w; column += 1) data[row * w + column] = coverageAt(selection, x + column, y + row);
  }
  return { x, y, w, h, data };
}

function fitSelection({ x, y, w, h, data }) {
  let left = w, top = h, right = -1, bottom = -1;
  for (let row = 0; row < h; row += 1) {
    for (let column = 0; column < w; column += 1) {
      if (!data[row * w + column]) continue;
      if (column < left) left = column;
      if (column > right) right = column;
      if (row < top) top = row;
      bottom = row;
    }
  }
  if (right < 0) return null;
  const rect = { x: x + left, y: y + top, w: right - left + 1, h: bottom - top + 1 };
  const mask = cropMask({ rect: { x, y, w, h }, mask: { w, h, data } }, rect);
  return { rect, mask: mask.data.every(value => value === COVERED) ? null : mask };
}

export function invertSelection(selection, width, height) {
  const area = readArea(selection, Math.max(width, height) + Math.max(Math.abs(selection.rect.x), Math.abs(selection.rect.y)), width, height);
  return fitSelection({ ...area, data: area.data.map(value => COVERED - value) });
}

// The edge fades over about `amount` pixels on each side of where it was.
export function featherSelection(selection, width, height, amount) {
  const area = readArea(selection, Math.ceil(amount * 1.5), width, height);
  return fitSelection({ ...area, data: Uint8Array.from(gaussianBlurPlane(area.data, area.w, area.h, amount / 2), Math.round) });
}

// Highest value within `reach` pixels along a row, in one pass per row.
function widenRows({ w, h, data }, reach, out) {
  const queue = new Int32Array(w);
  for (let y = 0; y < h; y += 1) {
    const start = y * w;
    let head = 0;
    let tail = 0;
    let next = 0;
    for (let x = 0; x < w; x += 1) {
      for (; next < w && next <= x + reach; next += 1) {
        while (tail > head && data[start + queue[tail - 1]] <= data[start + next]) tail -= 1;
        queue[tail] = next;
        tail += 1;
      }
      while (queue[head] < x - reach) head += 1;
      out[start + x] = data[start + queue[head]];
    }
  }
}

// Grows by a disc, so corners come out round.
function growArea(area, amount) {
  const { w, h } = area;
  const data = new Uint8Array(area.data);
  const rows = new Uint8Array(w * h);
  let lastReach = -1;
  for (let dy = 0; dy <= amount; dy += 1) {
    const reach = Math.floor(Math.sqrt(amount * amount - dy * dy));
    if (reach !== lastReach) widenRows(area, reach, rows);
    lastReach = reach;
    for (let y = 0; y < h; y += 1) {
      const up = y - dy;
      const down = y + dy;
      for (let x = 0; x < w; x += 1) {
        const i = y * w + x;
        if (up >= 0 && rows[up * w + x] > data[i]) data[i] = rows[up * w + x];
        if (down < h && rows[down * w + x] > data[i]) data[i] = rows[down * w + x];
      }
    }
  }
  return { ...area, data };
}

export function expandSelection(selection, width, height, amount) {
  return fitSelection(growArea(readArea(selection, amount, width, height), amount));
}

// Contracting is growing what is outside. The edge of the layer doesn't count as outside.
export function contractSelection(selection, width, height, amount) {
  const area = readArea(selection, 1, width, height);
  const grown = growArea({ ...area, data: area.data.map(value => COVERED - value) }, amount);
  return fitSelection({ ...grown, data: grown.data.map(value => COVERED - value) });
}

/* ---- Outline ---- */

const OUTLINE_LIMIT = 20000;

// Closed loops around every pixel that is at least half selected, as lists of
// [x, y] corners inside the mask. Null when there is no such pixel, or so many
// edges that drawing them would slow the canvas down.
export function maskOutline({ w, h, data }) {
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && data[y * w + x] >= 128;
  const stride = w + 1;
  const edges = new Map();
  let count = 0;
  const add = (x0, y0, x1, y1) => {
    const key = y0 * stride + x0;
    const end = y1 * stride + x1;
    if (edges.has(key)) edges.get(key).push(end);
    else edges.set(key, [end]);
    count += 1;
  };
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      if (!inside(x, y)) continue;
      if (!inside(x, y - 1)) add(x, y, x + 1, y);
      if (!inside(x + 1, y)) add(x + 1, y, x + 1, y + 1);
      if (!inside(x, y + 1)) add(x + 1, y + 1, x, y + 1);
      if (!inside(x - 1, y)) add(x, y + 1, x, y);
      if (count > OUTLINE_LIMIT) return null;
    }
  }
  if (!count) return null;
  const loops = [];
  for (const start of edges.keys()) {
    while (edges.get(start).length) {
      const loop = [];
      let at = start;
      let direction = 0;
      do {
        const next = edges.get(at).pop();
        if (next - at !== direction) loop.push([at % stride, Math.floor(at / stride)]);
        direction = next - at;
        at = next;
      } while (at !== start);
      loops.push(loop);
    }
  }
  return loops;
}
