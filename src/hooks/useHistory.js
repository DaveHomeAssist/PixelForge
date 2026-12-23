import { useCallback, useRef, useState } from "react";
import { HISTORY_LIMIT } from "../constants.js";
import { captureLayerSnapshot, documentExtras, restoreLayerSnapshot } from "../serialization.js";
import { commitFloat, selectionRect } from "../marquee.js";

export default function useHistory({
  docRef,
  docW,
  docH,
  activeId,
  selectedShape,
  setDocW,
  setDocH,
  setActiveId,
  setSelectedShape,
  setResizeForm,
  syncEditor,
  markDirty,
  selectionRef,
  setSelectionMask,
}) {
  const undoStack = useRef([]);
  const redoStack = useRef([]);
  const [undoN, setUndoN] = useState(0);
  const [redoN, setRedoN] = useState(0);

  const syncUndo = useCallback(() => {
    setUndoN(undoStack.current.length);
    setRedoN(redoStack.current.length);
  }, []);

  const readPatchSnapshot = useCallback((layerIds, includeMeta = false, meta = {}) => {
    const ids = Array.isArray(layerIds) ? layerIds.filter(Boolean) : [];
    return {
      mode: "patch",
      layers: ids.map(id => captureLayerSnapshot(docRef.current.layers[id])).filter(Boolean),
      activeId: includeMeta ? (meta.activeId ?? activeId) : undefined,
      selectedShape: includeMeta ? (meta.selectedShape ?? selectedShape) : undefined,
    };
  }, [activeId, docRef, selectedShape]);

  const pushHistory = useCallback((before, after) => {
    undoStack.current.push({ before, after });
    if (undoStack.current.length > HISTORY_LIMIT) undoStack.current.shift();
    redoStack.current = [];
    syncUndo();
    markDirty();
  }, [markDirty, syncUndo]);

  // Moving a selection lifts its pixels out of the layer until they are dropped.
  // This drops them as one undo step that starts from before the lift. Every
  // snapshot goes through it first, so no other edit can record the gap.
  const settleFloating = useCallback(() => {
    const selection = selectionRef?.current;
    if (!selection?.floating) return false;
    const layer = docRef.current.layers[selection.layerId];
    if (!layer?.canvas) {
      setSelectionMask(null);
      return false;
    }
    setSelectionMask({ ...selection, rect: selectionRect(selection), floating: null });
    commitFloat(layer, selection.rect, selection.floating);
    pushHistory(selection.floating.before, readPatchSnapshot([layer.id], true));
    syncEditor();
    return true;
  }, [docRef, pushHistory, readPatchSnapshot, selectionRef, setSelectionMask, syncEditor]);

  const capturePatchSnapshot = useCallback((...args) => {
    settleFloating();
    return readPatchSnapshot(...args);
  }, [readPatchSnapshot, settleFloating]);

  const captureFullSnapshot = useCallback((meta = {}) => {
    settleFloating();
    const d = docRef.current;
    return {
      mode: "replace",
      docW: meta.docW ?? docW,
      docH: meta.docH ?? docH,
      activeId: meta.activeId ?? activeId,
      selectedShape: meta.selectedShape ?? selectedShape,
      extras: documentExtras(d),
      order: [...d.order],
      layers: d.order.map(id => captureLayerSnapshot(d.layers[id])).filter(Boolean),
    };
  }, [activeId, docH, docRef, docW, selectedShape, settleFloating]);

  const applySnapshot = useCallback((snapshot) => {
    if (!snapshot) return;
    if (snapshot.mode === "replace") {
      const nextDoc = { ...snapshot.extras, layers: {}, order: [...snapshot.order] };
      snapshot.layers.forEach(layerState => {
        nextDoc.layers[layerState.id] = restoreLayerSnapshot(layerState, snapshot.docW, snapshot.docH);
      });
      docRef.current = nextDoc;
      setDocW(snapshot.docW);
      setDocH(snapshot.docH);
      setActiveId(snapshot.activeId && nextDoc.layers[snapshot.activeId] ? snapshot.activeId : nextDoc.order[0] || null);
      setSelectedShape(snapshot.selectedShape || null);
      setResizeForm(prev => ({ ...prev, width: snapshot.docW, height: snapshot.docH }));
      syncEditor();
      return;
    }

    snapshot.layers.forEach(layerState => {
      if (layerState.region && layerState.type === "raster") {
        const existing = docRef.current.layers[layerState.id];
        if (existing?.type === "raster") {
          existing.canvas.getContext("2d").putImageData(
            layerState.imageData, layerState.region.x, layerState.region.y
          );
          existing.name = layerState.name;
          existing.visible = layerState.visible;
          existing.opacity = layerState.opacity;
          existing.blend = layerState.blend;
          existing.locked = layerState.locked;
          existing.contentHint = layerState.contentHint || "edited";
          existing.ox = layerState.ox;
          existing.oy = layerState.oy;
        } else {
          docRef.current.layers[layerState.id] = restoreLayerSnapshot(layerState, docW, docH);
        }
      } else {
        docRef.current.layers[layerState.id] = restoreLayerSnapshot(layerState, docW, docH);
      }
    });
    if (snapshot.activeId !== undefined) setActiveId(snapshot.activeId);
    if (snapshot.selectedShape !== undefined) setSelectedShape(snapshot.selectedShape);
    syncEditor();
  }, [docH, docRef, docW, setActiveId, setDocH, setDocW, setResizeForm, setSelectedShape, syncEditor]);

  const withFullHistory = useCallback((mutate) => {
    const before = captureFullSnapshot();
    const meta = mutate() || {};
    const after = captureFullSnapshot(meta);
    pushHistory(before, after);
    syncEditor();
  }, [captureFullSnapshot, pushHistory, syncEditor]);

  const commitPatchHistory = useCallback((before, layerIds, meta = {}) => {
    const after = capturePatchSnapshot(layerIds, true, meta);
    pushHistory(before, after);
    syncEditor();
  }, [capturePatchSnapshot, pushHistory, syncEditor]);

  const doUndo = useCallback(() => {
    // Undo in the middle of a move takes back the move and keeps the selection.
    const moving = selectionRef?.current;
    const dropped = settleFloating();
    if (!undoStack.current.length) return false;
    const entry = undoStack.current.pop();
    redoStack.current.push(entry);
    applySnapshot(entry.before);
    if (dropped) setSelectionMask({ ...moving, floating: null });
    syncUndo();
    markDirty();
    return true;
  }, [applySnapshot, markDirty, selectionRef, setSelectionMask, settleFloating, syncUndo]);

  const doRedo = useCallback(() => {
    settleFloating();
    if (!redoStack.current.length) return false;
    const entry = redoStack.current.pop();
    undoStack.current.push(entry);
    applySnapshot(entry.after);
    syncUndo();
    markDirty();
    return true;
  }, [applySnapshot, markDirty, settleFloating, syncUndo]);

  const clearHistory = useCallback(() => {
    undoStack.current = [];
    redoStack.current = [];
    syncUndo();
  }, [syncUndo]);

  return {
    undoN,
    redoN,
    capturePatchSnapshot,
    captureFullSnapshot,
    applySnapshot,
    pushHistory,
    withFullHistory,
    commitPatchHistory,
    settleFloating,
    doUndo,
    doRedo,
    clearHistory,
  };
}
