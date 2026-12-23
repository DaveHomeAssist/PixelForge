import { useCallback, useEffect, useRef } from "react";
import {
  clamp, cloneShape, dist, ensureShape, extractRegion, makeCanvas, rgbHex,
} from "../utils.js";
import { MAX_ZOOM, MIN_ZOOM } from "../constants.js";
import {
  applyLineHandle, applyRectResize, getShapeHandles, hitShape,
} from "../shapes.js";
import { stampBrush, drawBrushSegment, getEffectiveRadius } from "../brushes.js";
import { normalizeRect, clipRectToLayer, commitFloat, selectionRect } from "../marquee.js";
import { floodFill } from "../floodFill.js";
import { findConnectedSelection } from "../imageEffects.js";
import { clearSelectionPixels, makePolygonSelection, readSelectionImageData } from "../clipboard.js";
import {
  coverageAt, cropMask, keepInsideSelection, pointInSelection, selectionMissesLayer, selectionOnLayer, strokeTouchesSelection,
} from "../selection.js";

function hexToRgba(hex) {
  const raw = hex.replace("#", "");
  const full = raw.length === 3 ? raw.split("").map(char => char + char).join("") : raw;
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0,
    255,
  ];
}

// True for presses on a button that floats over the canvas, like the starter tips.
// The rest of that card is see-through to the tools: a stroke can start on it.
export function isOverlayPress(event) {
  return !!event.target?.closest?.(".pf-starter-card button");
}

// Runs one piece of a brush stroke. With a selection, the brush works on a copy
// of the layer that knows no limits, and only what falls inside the selection is
// brought over. Limiting the layer itself would fade a soft edge a little more
// with every piece of the stroke.
function paintStroke(layer, tracker, from, to, radius, draw) {
  if (!tracker.limit) {
    draw(layer.canvas.getContext("2d"));
    return;
  }
  const { selection, sheet } = tracker.limit;
  const sheetCtx = sheet.getContext("2d");
  draw(sheetCtx);
  tracker.limit.touched ||= strokeTouchesSelection(selection, from, to, radius);
  const margin = radius + 2;
  const { rect } = selection;
  const x = Math.max(0, rect.x, Math.floor(Math.min(from.x, to.x) - margin));
  const y = Math.max(0, rect.y, Math.floor(Math.min(from.y, to.y) - margin));
  const w = Math.min(sheet.width, rect.x + rect.w, Math.ceil(Math.max(from.x, to.x) + margin)) - x;
  const h = Math.min(sheet.height, rect.y + rect.h, Math.ceil(Math.max(from.y, to.y) + margin)) - y;
  if (w <= 0 || h <= 0) return;
  const before = extractRegion(tracker.historyBefore.layers[0].imageData, { x, y, w, h });
  layer.canvas.getContext("2d").putImageData(
    keepInsideSelection(before, sheetCtx.getImageData(x, y, w, h), selection, { x, y }), x, y,
  );
}

export default function useCanvasInteractions({
  cvRef,
  vpRef,
  tsRef,
  spaceRef,
  panningRef,
  panStateRef,
  docRef,
  activeId,
  selectedShape,
  tool,
  workspace = {},
  zoom,
  pan,
  brushSize,
  brushOpacity,
  brushPreset,
  bucketTolerance,
  color1,
  fillOn,
  strokeOn,
  strokeW,
  color2,
  getLayer,
  findShapeRecord,
  clearSelection,
  canEditLayer,
  capturePatchSnapshot,
  commitPatchHistory,
  pushHistory,
  syncEditor,
  setSelectedShape,
  setColor1,
  setIsPanning = () => {},
  setPan,
  setZoom,
  setScreenPoint = () => {},
  bump,
  flash,
  triggerFeedback,
  onCreateText,
  selectionMask,
  selectionRef,
  setSelectionMask,
  settleFloating = () => false,
}) {
  const touchStateRef = useRef(null);

  const screenToDoc = useCallback((screenX, screenY) => {
    const rect = cvRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };

    const point = {
      x: (screenX - rect.left - pan.x) / zoom,
      y: (screenY - rect.top - pan.y) / zoom,
    };
    if (!workspace.snapToGrid) return point;

    const gridSize = 16;
    return {
      x: Math.round(point.x / gridSize) * gridSize,
      y: Math.round(point.y / gridSize) * gridSize,
    };
  }, [cvRef, pan.x, pan.y, workspace.snapToGrid, zoom]);

  const getHandleAtPoint = useCallback((shape, pointX, pointY) => {
    const radius = Math.max(6, 10 / zoom);
    return getShapeHandles(shape).find(handle => dist(handle.x, handle.y, pointX, pointY) <= radius)?.id || null;
  }, [zoom]);

  const updateScreenPoint = useCallback((event) => {
    const rect = cvRef.current?.getBoundingClientRect();
    if (!rect) return;
    const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    tsRef.current.scrX = point.x;
    tsRef.current.scrY = point.y;
    setScreenPoint(point);
  }, [cvRef, setScreenPoint, tsRef]);

  // The selection that limits edits on this layer. Read it after taking a
  // snapshot, which drops lifted pixels and can move the selection.
  const limitFor = useCallback(
    (layer) => selectionOnLayer(selectionRef ? selectionRef.current : selectionMask, docRef.current.layers, layer),
    [docRef, selectionMask, selectionRef],
  );

  const reportOutside = useCallback((toolId, message) => {
    triggerFeedback(`tool-${toolId}`, "error");
    flash(`${message} Press Esc to deselect.`, "error");
  }, [flash, triggerFeedback]);

  const commitRasterStroke = useCallback((layerId) => {
    const tracker = tsRef.current;
    if (!tracker.historyBefore?.layers?.[0]?.imageData || !tracker.strokeBounds) {
      commitPatchHistory(tracker.historyBefore, [layerId]);
      return;
    }

    const layer = getLayer(layerId);
    if (!layer?.canvas) {
      commitPatchHistory(tracker.historyBefore, [layerId]);
      return;
    }

    const { strokeBounds } = tracker;
    const canvasWidth = layer.canvas.width;
    const canvasHeight = layer.canvas.height;
    const margin = 2;
    const regionX = Math.max(0, Math.floor(strokeBounds.minX) - margin);
    const regionY = Math.max(0, Math.floor(strokeBounds.minY) - margin);
    const regionX2 = Math.min(canvasWidth, Math.ceil(strokeBounds.maxX) + margin + 1);
    const regionY2 = Math.min(canvasHeight, Math.ceil(strokeBounds.maxY) + margin + 1);
    const regionW = regionX2 - regionX;
    const regionH = regionY2 - regionY;

    if (regionW <= 0 || regionH <= 0 || regionW * regionH > canvasWidth * canvasHeight * 0.5) {
      commitPatchHistory(tracker.historyBefore, [layerId]);
      return;
    }

    const region = { x: regionX, y: regionY, w: regionW, h: regionH };
    const beforeFull = tracker.historyBefore.layers[0].imageData;
    const beforeRegion = extractRegion(beforeFull, region);
    const afterRegion = layer.canvas.getContext("2d").getImageData(regionX, regionY, regionW, regionH);
    const meta = {
      id: layer.id,
      name: layer.name,
      type: "raster",
      visible: layer.visible,
      opacity: layer.opacity,
      blend: layer.blend,
      locked: !!layer.locked,
      contentHint: layer.contentHint || "edited",
      ox: layer.ox,
      oy: layer.oy,
    };
    const before = { mode: "patch", layers: [{ ...meta, region, imageData: beforeRegion }] };
    const after = { mode: "patch", layers: [{ ...meta, region, imageData: afterRegion }], activeId, selectedShape };
    pushHistory(before, after);
    syncEditor();
  }, [activeId, commitPatchHistory, getLayer, pushHistory, selectedShape, syncEditor, tsRef]);

  const onDown = useCallback((event) => {
    event.preventDefault();
    updateScreenPoint(event);

    if (event.button === 1 || (event.button === 0 && (spaceRef.current || tool === "hand"))) {
      panningRef.current = true;
      setIsPanning(true);
      panStateRef.current = { x: event.clientX, y: event.clientY, ox: pan.x, oy: pan.y };
      return;
    }
    if (event.button !== 0) return;

    const point = screenToDoc(event.clientX, event.clientY);
    const tracker = tsRef.current;
    tracker.down = true;
    tracker.penDown = event.pointerType === "pen";
    tracker.sx = point.x;
    tracker.sy = point.y;
    tracker.lx = point.x;
    tracker.ly = point.y;
    tracker.preview = null;
    tracker.drag = null;
    tracker.historyBefore = null;
    tracker.selectionHandle = null;
    tracker.startShape = null;
    tracker.moved = false;
    tracker.strokeBounds = null;
    tracker.pressure = null;
    tracker.limit = null;

    const layer = docRef.current.layers[activeId];
    if (!layer) return;

    if (tool === "brush" || tool === "eraser") {
      if (!canEditLayer(layer, tool)) {
        tracker.down = false;
        return;
      }
      if (layer.type !== "raster") {
        triggerFeedback(`tool-${tool}`, "error");
        flash("Select a raster layer for " + tool, "error");
        tracker.down = false;
        return;
      }
      tracker.historyBefore = capturePatchSnapshot([layer.id]);
      const selection = limitFor(layer);
      if (selection) {
        const sheet = makeCanvas(layer.canvas.width, layer.canvas.height);
        sheet.getContext("2d").putImageData(tracker.historyBefore.layers[0].imageData, 0, 0);
        tracker.limit = { selection, sheet, touched: false, contentHint: layer.contentHint };
      }
      layer.contentHint = "edited";
      const startX = point.x - layer.ox;
      const startY = point.y - layer.oy;
      const effRadius = getEffectiveRadius(brushPreset, brushSize);
      tracker.strokeBounds = {
        minX: startX - effRadius,
        minY: startY - effRadius,
        maxX: startX + effRadius,
        maxY: startY + effRadius,
      };
      tracker.pressure = event.pointerType === "pen" ? event.pressure : null;
      const start = { x: startX, y: startY };
      paintStroke(layer, tracker, start, start, effRadius, ctx => {
        stampBrush(ctx, brushPreset, startX, startY, brushSize, color1, brushOpacity, tool === "eraser", tracker.pressure);
      });
      bump();
      return;
    }

    if (tool === "bucket") {
      tracker.down = false;
      if (!canEditLayer(layer, "bucket fill this layer")) return;
      if (layer.type !== "raster") {
        triggerFeedback("tool-bucket", "error");
        flash("Bucket fill works on raster layers", "error");
        return;
      }
      const localX = Math.floor(point.x - layer.ox);
      const localY = Math.floor(point.y - layer.oy);
      if (localX < 0 || localY < 0 || localX >= layer.canvas.width || localY >= layer.canvas.height) return;
      const before = capturePatchSnapshot([layer.id]);
      const selection = limitFor(layer);
      if (selection && !coverageAt(selection, localX, localY)) {
        reportOutside("bucket", "Click inside the selection to fill it.");
        return;
      }
      const ctx = layer.canvas.getContext("2d");
      const imageData = ctx.getImageData(0, 0, layer.canvas.width, layer.canvas.height);
      const allows = selection ? (x, y) => coverageAt(selection, x, y) > 0 : undefined;
      const filled = floodFill(imageData, localX, localY, hexToRgba(color1), bucketTolerance, allows);
      ctx.putImageData(selection ? keepInsideSelection(imageData, filled, selection) : filled, 0, 0);
      layer.contentHint = "edited";
      commitPatchHistory(before, [layer.id]);
      triggerFeedback("tool-bucket", "success", 140);
      bump();
      return;
    }

    if (tool === "magic") {
      tracker.down = false;
      if (layer.type !== "raster") {
        triggerFeedback("tool-magic", "error");
        flash("Magic wand works on raster layers", "error");
        return;
      }
      const localX = Math.floor(point.x - layer.ox);
      const localY = Math.floor(point.y - layer.oy);
      if (localX < 0 || localY < 0 || localX >= layer.canvas.width || localY >= layer.canvas.height) return;
      settleFloating();
      const imageData = layer.canvas.getContext("2d").getImageData(0, 0, layer.canvas.width, layer.canvas.height);
      const selection = findConnectedSelection(imageData, localX, localY, bucketTolerance);
      if (selection?.rect?.w > 0 && selection.rect.h > 0) {
        setSelectionMask({ layerId: layer.id, rect: selection.rect, mask: selection.mask, floating: null });
        setSelectedShape(null);
        triggerFeedback("tool-magic", "success", 140);
      }
      return;
    }

    if (tool === "move") {
      if (layer.type === "vector") {
        const selectedRecord = findShapeRecord();
        if (selectedRecord?.layer.id === layer.id) {
          const handle = getHandleAtPoint(selectedRecord.shape, point.x - layer.ox, point.y - layer.oy);
          if (handle) {
            if (!canEditLayer(layer, "transform shapes")) {
              tracker.down = false;
              return;
            }
            tracker.selectionHandle = handle;
            tracker.drag = { shapeId: selectedRecord.shape.id };
            tracker.startShape = cloneShape(selectedRecord.shape);
            tracker.historyBefore = capturePatchSnapshot([layer.id], true);
            return;
          }
        }

        for (let index = layer.shapes.length - 1; index >= 0; index -= 1) {
          if (!hitShape(layer.shapes[index], point.x - layer.ox, point.y - layer.oy)) continue;
          const shape = layer.shapes[index];
          const nextSelection = { layerId: layer.id, shapeId: shape.id };
          setSelectedShape(nextSelection);
          if (layer.locked) {
            tracker.down = false;
            return;
          }
          tracker.drag = { shapeId: shape.id };
          tracker.startShape = cloneShape(shape);
          tracker.historyBefore = capturePatchSnapshot([layer.id], true, { selectedShape: nextSelection });
          break;
        }

        if (!tracker.drag && !tracker.selectionHandle) clearSelection();
      }

      if (!tracker.drag && !tracker.selectionHandle) {
        if (!canEditLayer(layer, "move this layer")) {
          tracker.down = false;
          return;
        }
        tracker.savedOx = layer.ox;
        tracker.savedOy = layer.oy;
        tracker.historyBefore = capturePatchSnapshot([layer.id], true);
      }
      return;
    }

    if (tool === "gradient") {
      if (!canEditLayer(layer, "draw gradients")) {
        tracker.down = false;
        return;
      }
      if (layer.type !== "raster") {
        triggerFeedback("tool-gradient", "error");
        flash("Select a raster layer for gradients", "error");
        tracker.down = false;
        return;
      }
      tracker.historyBefore = capturePatchSnapshot([layer.id]);
      return;
    }

    if (["rect", "ellipse", "line", "polygon", "star", "pen"].includes(tool)) {
      if (!canEditLayer(layer, "draw shapes")) {
        tracker.down = false;
        return;
      }
      if (layer.type !== "vector") {
        triggerFeedback(`tool-${tool}`, "error");
        flash("Select a vector layer for shapes", "error");
        tracker.down = false;
        return;
      }
      clearSelection();
      tracker.historyBefore = capturePatchSnapshot([layer.id], true, { selectedShape: null });
      return;
    }

    if (tool === "marquee" || tool === "lasso") {
      if (!canEditLayer(layer, "select pixels")) { tracker.down = false; return; }
      if (layer.type !== "raster") {
        triggerFeedback("tool-marquee", "error");
        flash("Select a raster layer to marquee", "error");
        tracker.down = false;
        return;
      }
      // Click inside an existing mask on the same layer → begin a move
      const localPoint = { x: point.x - layer.ox, y: point.y - layer.oy };
      if (selectionMask?.layerId === layer.id && pointInSelection(localPoint, selectionMask)) {
        // Pixels already lifted by an arrow key or a paste keep their offset and
        // their undo point. Taking a new snapshot here would drop them first.
        const { floating } = selectionMask;
        tracker.historyBefore = floating?.before || capturePatchSnapshot([layer.id], true);
        tracker.drag = { mode: "marquee-move", ox: floating?.ox || 0, oy: floating?.oy || 0, startLocal: localPoint };
        return;
      }
      // Fresh marquee: drop any lifted pixels, then clear the old selection
      if (selectionMask) {
        settleFloating();
        setSelectionMask(null);
      }
      tracker.historyBefore = capturePatchSnapshot([layer.id], true);
      tracker.preview = { type: tool === "lasso" ? "lasso" : "marquee", x: localPoint.x, y: localPoint.y, w: 0, h: 0, layerId: layer.id, points: [[localPoint.x, localPoint.y]] };
      return;
    }

    if (tool === "text") {
      tracker.down = false;
      if (onCreateText) onCreateText({ x: point.x, y: point.y });
      return;
    }

    if (tool === "eyedropper") {
      tracker.down = false;
      const canvas = cvRef.current;
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const canvasRect = canvas.getBoundingClientRect();
      const pixelX = (event.clientX - canvasRect.left) * dpr;
      const pixelY = (event.clientY - canvasRect.top) * dpr;
      const data = canvas.getContext("2d").getImageData(pixelX, pixelY, 1, 1).data;
      if (data[3] <= 0) return;
      const hex = rgbHex(data[0], data[1], data[2]);
      setColor1(hex);
      triggerFeedback("color-primary", "success", 140);
      flash("Picked " + hex, "success", 1200);
    }
  }, [
    activeId,
    brushOpacity,
    brushPreset,
    brushSize,
    bucketTolerance,
    bump,
    canEditLayer,
    capturePatchSnapshot,
    clearSelection,
    color1,
    commitPatchHistory,
    cvRef,
    docRef,
    findShapeRecord,
    flash,
    getHandleAtPoint,
    limitFor,
    onCreateText,
    pan.x,
    pan.y,
    panStateRef,
    panningRef,
    reportOutside,
    screenToDoc,
    selectionMask,
    setColor1,
    setIsPanning,
    setSelectedShape,
    setSelectionMask,
    settleFloating,
    spaceRef,
    tool,
    triggerFeedback,
    tsRef,
    updateScreenPoint,
  ]);

  const onMove = useCallback((event) => {
    updateScreenPoint(event);

    if (panningRef.current) {
      setPan({
        x: panStateRef.current.ox + event.clientX - panStateRef.current.x,
        y: panStateRef.current.oy + event.clientY - panStateRef.current.y,
      });
      return;
    }

    if (!tsRef.current.down) {
      if (["brush", "eraser"].includes(tool)) bump();
      return;
    }

    const point = screenToDoc(event.clientX, event.clientY);
    const tracker = tsRef.current;
    const layer = docRef.current.layers[activeId];
    if (!layer) return;

    if (tool === "brush" || tool === "eraser") {
      if (layer.type === "raster") {
        const x0 = tracker.lx - layer.ox;
        const y0 = tracker.ly - layer.oy;
        const x1 = point.x - layer.ox;
        const y1 = point.y - layer.oy;
        const pressure = event.pointerType === "pen" ? event.pressure : null;
        const effRadius = getEffectiveRadius(brushPreset, brushSize);
        paintStroke(layer, tracker, { x: x0, y: y0 }, { x: x1, y: y1 }, effRadius, ctx => {
          drawBrushSegment(ctx, brushPreset, x0, y0, x1, y1, brushSize, color1, brushOpacity, tool === "eraser", tracker.pressure, pressure);
        });
        tracker.pressure = pressure;
        if (tracker.strokeBounds) {
          tracker.strokeBounds.minX = Math.min(tracker.strokeBounds.minX, x0 - effRadius, x1 - effRadius);
          tracker.strokeBounds.minY = Math.min(tracker.strokeBounds.minY, y0 - effRadius, y1 - effRadius);
          tracker.strokeBounds.maxX = Math.max(tracker.strokeBounds.maxX, x0 + effRadius, x1 + effRadius);
          tracker.strokeBounds.maxY = Math.max(tracker.strokeBounds.maxY, y0 + effRadius, y1 + effRadius);
        }
        tracker.moved = true;
        bump();
      }
    } else if (tool === "move") {
      const dx = point.x - tracker.sx;
      const dy = point.y - tracker.sy;
      if (dx || dy) tracker.moved = true;
      if (layer.type === "vector" && tracker.drag?.shapeId) {
        const record = findShapeRecord({ layerId: layer.id, shapeId: tracker.drag.shapeId });
        if (!record || !tracker.startShape) return;
        if (tracker.selectionHandle) {
          if (record.shape.type === "line" || record.shape.type === "path") applyLineHandle(record.shape, tracker.selectionHandle, tracker.startShape, dx, dy);
          else applyRectResize(record.shape, tracker.selectionHandle, tracker.startShape, dx, dy);
        } else if (record.shape.type === "line" || record.shape.type === "path") {
          record.shape.x1 = tracker.startShape.x1 + dx;
          record.shape.y1 = tracker.startShape.y1 + dy;
          record.shape.x2 = tracker.startShape.x2 + dx;
          record.shape.y2 = tracker.startShape.y2 + dy;
        } else {
          record.shape.x = tracker.startShape.x + dx;
          record.shape.y = tracker.startShape.y + dy;
        }
      } else {
        layer.ox = tracker.savedOx + dx;
        layer.oy = tracker.savedOy + dy;
      }
      bump();
    } else if (["rect", "ellipse", "polygon", "star"].includes(tool)) {
      tracker.preview = {
        type: tool,
        x: Math.min(tracker.sx, point.x) - layer.ox,
        y: Math.min(tracker.sy, point.y) - layer.oy,
        w: Math.abs(point.x - tracker.sx),
        h: Math.abs(point.y - tracker.sy),
        fill: fillOn ? color1 : null,
        stroke: strokeOn ? color2 : null,
        strokeWidth: strokeW,
      };
      tracker.moved = true;
      bump();
    } else if (tool === "line" || tool === "pen") {
      tracker.preview = {
        type: tool === "pen" ? "path" : "line",
        x1: tracker.sx - layer.ox,
        y1: tracker.sy - layer.oy,
        x2: point.x - layer.ox,
        y2: point.y - layer.oy,
        stroke: color1,
        strokeWidth: strokeW,
      };
      tracker.moved = true;
      bump();
    } else if (tool === "gradient") {
      tracker.moved = true;
      bump();
    } else if (tool === "marquee" || tool === "lasso") {
      if (tracker.drag?.mode === "marquee-move" && selectionMask) {
        const localPoint = { x: point.x - layer.ox, y: point.y - layer.oy };
        const dx = localPoint.x - tracker.drag.startLocal.x;
        const dy = localPoint.y - tracker.drag.startLocal.y;
        // Moves can arrive faster than React renders. Reading the live selection
        // keeps a second move from lifting the gap the first one left.
        const mask = selectionRef?.current || selectionMask;
        let { floating } = mask;
        if (!floating) {
          // First move: lift the pixels
          floating = { imageData: readSelectionImageData(layer, mask), before: tracker.historyBefore };
          clearSelectionPixels(layer, mask);
        }
        const { ox, oy } = tracker.drag;
        setSelectionMask({ ...mask, floating: { ...floating, ox: ox + Math.round(dx), oy: oy + Math.round(dy) } });
        tracker.moved = true;
        bump();
      } else if (tracker.preview?.type === "marquee") {
        const localPoint = { x: point.x - layer.ox, y: point.y - layer.oy };
        tracker.preview.w = localPoint.x - tracker.preview.x;
        tracker.preview.h = localPoint.y - tracker.preview.y;
        tracker.moved = true;
        bump();
      } else if (tracker.preview?.type === "lasso") {
        const localPoint = { x: point.x - layer.ox, y: point.y - layer.oy };
        tracker.preview.points.push([localPoint.x, localPoint.y]);
        const xs = tracker.preview.points.map(p => p[0]);
        const ys = tracker.preview.points.map(p => p[1]);
        tracker.preview.x = Math.min(...xs);
        tracker.preview.y = Math.min(...ys);
        tracker.preview.w = Math.max(...xs) - tracker.preview.x;
        tracker.preview.h = Math.max(...ys) - tracker.preview.y;
        tracker.moved = true;
        bump();
      }
    }

    tracker.lx = point.x;
    tracker.ly = point.y;
  }, [
    activeId,
    brushOpacity,
    brushPreset,
    brushSize,
    bump,
    color1,
    color2,
    docRef,
    fillOn,
    findShapeRecord,
    panStateRef,
    panningRef,
    screenToDoc,
    selectionMask,
    selectionRef,
    setPan,
    setSelectionMask,
    strokeOn,
    strokeW,
    tool,
    tsRef,
    updateScreenPoint,
  ]);

  const onUp = useCallback(() => {
    if (panningRef.current) {
      panningRef.current = false;
      setIsPanning(false);
      return;
    }
    const tracker = tsRef.current;
    if (!tracker.down) return;
    tracker.down = false;
    const layer = docRef.current.layers[activeId];

    if ((tool === "brush" || tool === "eraser") && layer?.type === "raster" && tracker.historyBefore) {
      if (tracker.limit && !tracker.limit.touched) {
        layer.contentHint = tracker.limit.contentHint;
        reportOutside(tool, tool === "eraser" ? "Nothing erased: that was outside the selection." : "Nothing painted: that was outside the selection.");
      } else {
        commitRasterStroke(layer.id);
      }
    } else if ((tool === "marquee" || tool === "lasso") && layer?.type === "raster") {
      if (tracker.drag?.mode === "marquee-move" && selectionMask) {
        // Commit the float back to the canvas at the new position
        const moved = selectionRef?.current || selectionMask;
        if (moved.floating) {
          commitFloat(layer, moved.rect, moved.floating);
          setSelectionMask({ layerId: layer.id, rect: selectionRect(moved), mask: moved.mask || null, floating: null });
          commitPatchHistory(tracker.historyBefore, [layer.id], { selectedShape });
        }
      } else if (tracker.preview?.type === "marquee" || tracker.preview?.type === "lasso") {
        const selection = tracker.preview.type === "lasso" ? makePolygonSelection(tracker.preview.points) : null;
        const rect = clipRectToLayer(normalizeRect(selection?.rect || tracker.preview), layer);
        if (rect.w < 2 || rect.h < 2) {
          setSelectionMask(null);
        } else {
          setSelectionMask({ layerId: layer.id, rect, mask: selection ? cropMask(selection, rect) : null, floating: null });
        }
      }
    } else if (tool === "gradient" && layer?.type === "raster" && tracker.historyBefore && tracker.moved) {
      const ctx = layer.canvas.getContext("2d");
      const selection = limitFor(layer);
      const startX = tracker.sx - layer.ox;
      const startY = tracker.sy - layer.oy;
      const endX = tracker.lx - layer.ox;
      const endY = tracker.ly - layer.oy;
      const gradient = ctx.createLinearGradient(startX, startY, endX, endY);
      gradient.addColorStop(0, color1);
      gradient.addColorStop(1, color2);
      ctx.save();
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, layer.canvas.width, layer.canvas.height);
      ctx.restore();
      if (selection) {
        const drawn = ctx.getImageData(0, 0, layer.canvas.width, layer.canvas.height);
        ctx.putImageData(keepInsideSelection(tracker.historyBefore.layers[0].imageData, drawn, selection), 0, 0);
      }
      if (selection && selectionMissesLayer(selection, layer)) {
        reportOutside("gradient", "The selection isn't on this layer.");
      } else {
        layer.contentHint = "edited";
        commitPatchHistory(tracker.historyBefore, [layer.id], { selectedShape });
        triggerFeedback("tool-gradient", "success", 140);
      }
    } else if (["rect", "ellipse", "line", "polygon", "star", "pen"].includes(tool) && layer?.type === "vector" && tracker.preview) {
      const shape = ensureShape({ ...tracker.preview });
      layer.shapes.push(shape);
      const nextSelection = { layerId: layer.id, shapeId: shape.id };
      setSelectedShape(nextSelection);
      commitPatchHistory(tracker.historyBefore, [layer.id], { selectedShape: nextSelection });
      tracker.preview = null;
    } else if (tool === "move" && layer && tracker.historyBefore && tracker.moved) {
      commitPatchHistory(
        tracker.historyBefore,
        [layer.id],
        { selectedShape: tracker.drag?.shapeId ? { layerId: layer.id, shapeId: tracker.drag.shapeId } : selectedShape },
      );
    }

    tracker.drag = null;
    tracker.selectionHandle = null;
    tracker.startShape = null;
    tracker.historyBefore = null;
    tracker.moved = false;
    tracker.strokeBounds = null;
    tracker.limit = null;
    tracker.penDown = false;
    bump();
  }, [
    activeId,
    bump,
    color1,
    color2,
    commitPatchHistory,
    commitRasterStroke,
    docRef,
    limitFor,
    panningRef,
    reportOutside,
    selectedShape,
    selectionMask,
    selectionRef,
    setIsPanning,
    setSelectedShape,
    setSelectionMask,
    tool,
    triggerFeedback,
    tsRef,
  ]);

  useEffect(() => {
    const viewport = vpRef.current;
    if (!viewport) return undefined;

    const handler = (event) => {
      event.preventDefault();
      const rect = cvRef.current?.getBoundingClientRect();
      if (!rect) return;
      const mouseX = event.clientX - rect.left;
      const mouseY = event.clientY - rect.top;
      const factor = clamp(Math.exp(-event.deltaY * 0.0012), 0.82, 1.22);
      setZoom(previousZoom => {
        const nextZoom = clamp(previousZoom * factor, MIN_ZOOM, MAX_ZOOM);
        const ratio = nextZoom / previousZoom;
        setPan(previousPan => ({
          x: mouseX - ratio * (mouseX - previousPan.x),
          y: mouseY - ratio * (mouseY - previousPan.y),
        }));
        return nextZoom;
      });
    };

    viewport.addEventListener("wheel", handler, { passive: false });
    return () => viewport.removeEventListener("wheel", handler);
  }, [cvRef, setPan, setZoom, vpRef]);

  useEffect(() => {
    const viewport = vpRef.current;
    if (!viewport) return undefined;

    const midpoint = (touches) => ({
      x: (touches[0].clientX + touches[1].clientX) / 2,
      y: (touches[0].clientY + touches[1].clientY) / 2,
    });
    const touchDistance = (touches) => dist(touches[0].clientX, touches[0].clientY, touches[1].clientX, touches[1].clientY);

    const isStylus = (touch) => touch?.touchType === "stylus";

    const start = (event) => {
      // Cancelling the touch would also cancel the tap on the card's buttons.
      if (isOverlayPress(event)) return;
      // Apple Pencil (and other styluses) also drive the pointer-event path with
      // pointerType "pen", where they draw. Ignore their touch-event mirror here
      // so a Pencil stroke isn't hijacked into a pan.
      if (Array.from(event.touches).some(isStylus)) return;
      // Reject stray finger/palm touches only while a *pen* stroke is active —
      // that's palm rejection. On touch browsers onPointerDown runs before this
      // listener, so an ordinary finger already set tsRef.current.down via a
      // brush/move/shape tool; guarding on `down` alone would wrongly skip
      // one-finger pan and two-finger pinch for those fingers.
      if (tsRef.current.down && tsRef.current.penDown) return;
      if (event.touches.length === 1) {
        event.preventDefault();
        const touch = event.touches[0];
        touchStateRef.current = {
          mode: "pan",
          x: touch.clientX,
          y: touch.clientY,
          pan,
        };
        panningRef.current = true;
        setIsPanning(true);
        return;
      }
      if (event.touches.length === 2) {
        event.preventDefault();
        const center = midpoint(event.touches);
        touchStateRef.current = {
          mode: "pinch",
          distance: touchDistance(event.touches),
          center,
          zoom,
          pan,
        };
        panningRef.current = true;
        setIsPanning(true);
      }
    };

    const move = (event) => {
      const state = touchStateRef.current;
      if (!state) return;
      event.preventDefault();

      if (state.mode === "pan" && event.touches.length === 1) {
        const touch = event.touches[0];
        setPan({
          x: state.pan.x + touch.clientX - state.x,
          y: state.pan.y + touch.clientY - state.y,
        });
        return;
      }

      if (state.mode === "pinch" && event.touches.length === 2) {
        const rect = cvRef.current?.getBoundingClientRect();
        if (!rect) return;
        const center = midpoint(event.touches);
        const previousZoom = state.zoom;
        const nextZoom = clamp(previousZoom * (touchDistance(event.touches) / Math.max(1, state.distance)), MIN_ZOOM, MAX_ZOOM);
        const ratio = nextZoom / previousZoom;
        const mouseX = center.x - rect.left;
        const mouseY = center.y - rect.top;
        setZoom(nextZoom);
        setPan({
          x: mouseX - ratio * (mouseX - state.pan.x) + center.x - state.center.x,
          y: mouseY - ratio * (mouseY - state.pan.y) + center.y - state.center.y,
        });
      }
    };

    const end = (event) => {
      if (event.touches.length > 0) return;
      touchStateRef.current = null;
      if (panningRef.current) {
        panningRef.current = false;
        setIsPanning(false);
      }
    };

    viewport.addEventListener("touchstart", start, { passive: false });
    viewport.addEventListener("touchmove", move, { passive: false });
    viewport.addEventListener("touchend", end, { passive: false });
    viewport.addEventListener("touchcancel", end, { passive: false });
    return () => {
      viewport.removeEventListener("touchstart", start);
      viewport.removeEventListener("touchmove", move);
      viewport.removeEventListener("touchend", end);
      viewport.removeEventListener("touchcancel", end);
    };
  }, [cvRef, pan, panningRef, setIsPanning, setPan, setZoom, tsRef, vpRef, zoom]);

  return {
    getHandleAtPoint,
    onDown,
    onMove,
    onUp,
  };
}
