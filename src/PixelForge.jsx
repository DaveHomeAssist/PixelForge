import { useState, useRef, useEffect, useCallback, useMemo, useEffectEvent } from "react";
import "./PixelForge.css";
import EditorMenu from "./components/EditorMenu.jsx";
import SelectionSection from "./components/SelectionSection.jsx";
import PaletteSection from "./components/PaletteSection.jsx";
import LayersSection from "./components/LayersSection.jsx";
import ToolSettingsSection from "./components/ToolSettingsSection.jsx";
import TextPropertiesSection from "./components/TextPropertiesSection.jsx";
import DraftRecoveryBanner from "./components/DraftRecoveryBanner.jsx";
import NewDocumentModal from "./components/NewDocumentModal.jsx";
import ResizeDocumentModal from "./components/ResizeDocumentModal.jsx";
import StatusBar from "./components/StatusBar.jsx";
import TextEditOverlay from "./components/TextEditOverlay.jsx";
import AISettingsModal from "./components/AISettingsModal.jsx";
import AIGenerateModal from "./components/AIGenerateModal.jsx";
import CompatibilityBanner from "./components/CompatibilityBanner.jsx";
import ContextMenu from "./components/ContextMenu.jsx";
import ExportModal from "./components/ExportModal.jsx";
import CommandPalette from "./components/CommandPalette.jsx";
import HistoryPanel from "./components/HistoryPanel.jsx";
import HistorySection from "./components/HistorySection.jsx";
import AdjustModal from "./components/AdjustModal.jsx";
import SelectionSizeModal from "./components/SelectionSizeModal.jsx";
import useEditorPrefs from "./hooks/useEditorPrefs.js";
import useAutosaveRecovery from "./hooks/useAutosaveRecovery.js";
import useHistory from "./hooks/useHistory.js";
import useLayerOps from "./hooks/useLayerOps.js";
import useDocumentController from "./hooks/useDocumentController.js";
import useColorPalettes from "./hooks/useColorPalettes.js";
import useCanvasInteractions, { isOverlayPress } from "./hooks/useCanvasInteractions.js";
import useEditorControls from "./hooks/useEditorControls.js";
import useToolSelection from "./hooks/useToolSelection.js";
import useDerivedState from "./hooks/useDerivedState.js";
import useKeyboardShortcuts from "./hooks/useKeyboardShortcuts.js";

import {
  DEFAULT_W, DEFAULT_H, MIN_ZOOM, MAX_ZOOM,
  DEFAULT_PRIMARY, DEFAULT_SECONDARY, DEFAULT_BG, MOBILE_BREAKPOINT,
  TOOLS,
} from "./constants.js";
import {
  uid, clamp, normalizeHexColor, isEditableTarget,
  cloneShape, mergePrefs, getToolRequirement, isToolCompatibleWithLayer, normalizePanelTab,
} from "./utils.js";
import { renderEditor } from "./render.js";
import { consumeLaunchIntent } from "./launchIntent.js";
import { navigateToRoute, ROUTES } from "./routes.js";
import { selectionRect } from "./marquee.js";
import { cropToRect, trimTransparent, rotateCanvas, flipCanvas } from "./canvasOps.js";
import { hitShape } from "./shapes.js";
import { applyImageEffect, blurImageData, sharpenImageData } from "./imageEffects.js";
import { clearSelectionPixels, cloneImageData, imageDataToFile, readSelectionImageData } from "./clipboard.js";
import {
  contractSelection, expandSelection, featherSelection, invertSelection, keepInsideSelection, selectionMissesLayer, selectionOnLayer,
} from "./selection.js";

/* Inlined constants, utilities, shapes, serialization, autosave, and CSS
   have been extracted to their own modules — see imports above. */

const SELECTION_SHAPES = {
  invert: [invertSelection, "Selection inverted"],
  feather: [featherSelection, "Selection feathered"],
  expand: [expandSelection, "Selection expanded"],
  contract: [contractSelection, "Selection contracted"],
};

export default function PixelForge() {
  /* ─── State ─── */
  const [tool, setTool] = useState("brush");
  const [brushSize, setBrushSize] = useState(10);
  const [brushOpacity, setBrushOpacity] = useState(1);
  const [brushPreset, setBrushPreset] = useState("soft");
  const [bucketTolerance, setBucketTolerance] = useState(16);
  const [color1, setColor1] = useState(DEFAULT_PRIMARY);
  const [color2, setColor2] = useState(DEFAULT_SECONDARY);
  const [color1Input, setColor1Input] = useState(DEFAULT_PRIMARY);
  const [color2Input, setColor2Input] = useState(DEFAULT_SECONDARY);
  const [fillOn, setFillOn] = useState(true);
  const [strokeOn, setStrokeOn] = useState(true);
  const [strokeW, setStrokeW] = useState(2);
  const [layers, setLayers] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [docW, setDocW] = useState(DEFAULT_W);
  const [docH, setDocH] = useState(DEFAULT_H);
  const [toast, setToast] = useState(null);
  const [tick, setTick] = useState(0);
  const [docVersion, setDocVersion] = useState(0);
  const [isDirty, setIsDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [selectedShape, setSelectedShape] = useState(null);
  const [modal, setModal] = useState(null);
  const [docForm, setDocForm] = useState({ width: DEFAULT_W, height: DEFAULT_H, background: DEFAULT_BG });
  const [resizeForm, setResizeForm] = useState({ width: DEFAULT_W, height: DEFAULT_H, anchor: "center" });
  const [layerNameInput, setLayerNameInput] = useState("");
  const [dragLayerId, setDragLayerId] = useState(null);
  const [mobilePanelTab, setMobilePanelTab] = useState("tool");
  const [isCompactUI, setIsCompactUI] = useState(false);
  const [starterDismissed, setStarterDismissed] = useState(false);
  const [feedbackState, setFeedbackState] = useState({ scope: null, tone: "idle" });
  const [fieldFeedback, setFieldFeedback] = useState({ field: null, tone: "idle" });
  const [dragOverLayerId, setDragOverLayerId] = useState(null);
  const [hoverToolId, setHoverToolId] = useState(null);
  const [saveHandle, setSaveHandle] = useState(null);
  const [selectionDraft, setSelectionDraft] = useState(null);
  const [selectedShapeType, setSelectedShapeType] = useState(null);
  const [opacityDraft, setOpacityDraft] = useState(null);
  const [hoverHandle, setHoverHandle] = useState(null);
  const [isPanning, setIsPanning] = useState(false);
  const [isSpaceHeld, setIsSpaceHeld] = useState(false);
  const [isDragHover, setIsDragHover] = useState(false);
  const [editingText, setEditingText] = useState(null); // { layerId } | null
  // { layerId, rect, mask, floating } | null. `floating` holds pixels lifted out of
  // the layer while they move: { imageData, ox, oy, before }, where `before` is the
  // undo snapshot from just before the lift. The ref is the same value, readable
  // between renders by history, save and autosave.
  const [selectionMask, setSelectionState] = useState(null);
  const selectionRef = useRef(null);
  const setSelectionMask = useCallback((next) => {
    selectionRef.current = next;
    setSelectionState(next);
  }, []);
  const [aiModal, setAiModal] = useState(null); // null | "generate" | "settings"
  const [contextMenu, setContextMenu] = useState(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [adjustModal, setAdjustModal] = useState(null);
  const [selectionSize, setSelectionSize] = useState(null);
  const [clipboardStatus, setClipboardStatus] = useState(null);
  const [screenPoint, setScreenPoint] = useState({ x: 0, y: 0 });

  /* ─── Refs ─── */
  const cvRef = useRef(null);
  const vpRef = useRef(null);
  const renderCacheRef = useRef({});
  const doc = useRef({ layers: {}, order: [] });
  const ts = useRef({
    down: false,
    lx: 0,
    ly: 0,
    sx: 0,
    sy: 0,
    preview: null,
    drag: null,
    saved: null,
    savedOx: 0,
    savedOy: 0,
    scrX: 0,
    scrY: 0,
    historyBefore: null,
    selectionHandle: null,
    startShape: null,
    moved: false,
    strokeBounds: null,
  });
  const fileRef = useRef(null);
  const importRef = useRef(null);
  const newToast = useRef(null);
  const space = useRef(false);
  const panning = useRef(false);
  const panSt = useRef({ x: 0, y: 0, ox: 0, oy: 0 });
  const raf = useRef(null);
  const zoomRef = useRef(zoom);
  const fitZoomRef = useRef(null);
  const fitObservedRef = useRef(false);
  const feedbackTimer = useRef(null);
  const fieldFeedbackTimer = useRef(null);
  const controlTxRef = useRef(null);
  const bumpScheduledRef = useRef(false);
  const clipboardRef = useRef(null); // { imageData, w, h } | null
  const longPressRef = useRef(null);

  const flash = useCallback((message, tone = "info", ms = 2000) => {
    setToast({ message, tone });
    window.clearTimeout(newToast.current);
    newToast.current = window.setTimeout(() => setToast(null), ms);
  }, []);
  const bump = useCallback(() => {
    if (bumpScheduledRef.current) return;
    bumpScheduledRef.current = true;
    requestAnimationFrame(() => {
      bumpScheduledRef.current = false;
      setTick(t => t + 1);
    });
  }, []);
  const markDirty = useCallback(() => {
    setIsDirty(true);
    setDocVersion(v => v + 1);
  }, []);

  const syncMeta = useCallback(() => {
    const d = doc.current;
    setLayers(d.order.map(id => {
      const l = d.layers[id];
      const meta = {
        id: l.id, name: l.name, type: l.type, visible: l.visible,
        opacity: l.opacity, blend: l.blend, locked: l.locked,
        ox: l.ox, oy: l.oy,
        effect: l.effect || null,
        maskEnabled: !!l.maskEnabled,
        clipToBelow: !!l.clipToBelow,
        contentHint: l.type === "raster" ? (l.contentHint || "edited") : undefined,
        shapeCount: l.type === "vector" ? l.shapes.length : 0,
      };
      if (l.type === "text") {
        meta.text = l.text;
        meta.fontFamily = l.fontFamily;
        meta.fontSize = l.fontSize;
        meta.fontWeight = l.fontWeight;
        meta.italic = l.italic;
        meta.color = l.color;
        meta.align = l.align;
        meta.maxWidth = l.maxWidth;
      }
      return meta;
    }));
  }, []);

  const syncEditor = useCallback(() => {
    syncMeta();
    bump();
  }, [bump, syncMeta]);

  const getLayer = useCallback((id) => doc.current.layers[id] || null, []);
  const findShapeRecord = useCallback((selection = selectedShape) => {
    if (!selection?.layerId || !selection?.shapeId) return null;
    const layer = doc.current.layers[selection.layerId];
    if (!layer || layer.type !== "vector") return null;
    const index = layer.shapes.findIndex(shape => shape.id === selection.shapeId);
    if (index === -1) return null;
    return { layer, shape: layer.shapes[index], index };
  }, [selectedShape]);

  const shapeToDraft = useCallback((shape) => {
    if (!shape) return null;
    if (shape.type === "line" || shape.type === "path") {
      return {
        x1: String(Math.round(shape.x1)),
        y1: String(Math.round(shape.y1)),
        x2: String(Math.round(shape.x2)),
        y2: String(Math.round(shape.y2)),
        stroke: shape.stroke || "",
        strokeOn: !!shape.stroke,
        strokeWidth: String(Math.round(shape.strokeWidth || 2)),
      };
    }
    return {
      x: String(Math.round(shape.x)),
      y: String(Math.round(shape.y)),
      w: String(Math.round(shape.w)),
      h: String(Math.round(shape.h)),
      fill: shape.fill || "",
      fillOn: !!shape.fill,
      stroke: shape.stroke || "",
      strokeOn: !!shape.stroke,
      strokeWidth: String(Math.round(shape.strokeWidth || 2)),
    };
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedShape(null);
  }, []);
  const triggerFeedback = useCallback((scope, tone = "success", ms = 180) => {
    setFeedbackState({ scope, tone });
    window.clearTimeout(feedbackTimer.current);
    feedbackTimer.current = window.setTimeout(() => setFeedbackState({ scope: null, tone: "idle" }), ms);
  }, []);
  const feedbackClass = useCallback((scope) => feedbackState.scope === scope ? `pf-feedback-${feedbackState.tone}` : "", [feedbackState]);
  const triggerFieldFeedback = useCallback((field, tone = "error", ms = 180) => {
    setFieldFeedback({ field, tone });
    window.clearTimeout(fieldFeedbackTimer.current);
    fieldFeedbackTimer.current = window.setTimeout(() => setFieldFeedback({ field: null, tone: "idle" }), ms);
  }, []);
  const fieldFeedbackClass = useCallback((field) => fieldFeedback.field === field ? `pf-field-${fieldFeedback.tone}` : "", [fieldFeedback]);

  const {
    undoN: undoSteps, redoN: redoSteps,
    capturePatchSnapshot,
    pushHistory, withFullHistory, commitPatchHistory, settleFloating,
    doUndo, doRedo, clearHistory,
  } = useHistory({
    docRef: doc,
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
  });
  // A move in progress is one more step that Undo can take back.
  const undoN = undoSteps + (selectionMask?.floating ? 1 : 0);
  const redoN = selectionMask?.floating ? 0 : redoSteps;

  const fitViewTo = useCallback((w, h) => {
    if (!vpRef.current) return;
    const vw = vpRef.current.clientWidth;
    const vh = vpRef.current.clientHeight;
    const padding = clamp(Math.min(vw, vh) * 0.11, 48, 120);
    const availableW = Math.max(1, vw - padding * 2);
    const availableH = Math.max(1, vh - padding * 2);
    const s = clamp(Math.min(availableW / w, availableH / h), MIN_ZOOM, Math.min(MAX_ZOOM, 1.5));
    fitZoomRef.current = s;
    setZoom(s);
    setPan({ x: (vw - w * s) / 2, y: (vh - h * s) / 2 });
  }, []);

  const handleFitView = useCallback(() => {
    fitViewTo(docW, docH);
    triggerFeedback("zoom-fit", "success", 140);
  }, [docH, docW, fitViewTo, triggerFeedback]);

  const zoomAtViewportPoint = useCallback((factor, point = null) => {
    const viewport = vpRef.current;
    const anchor = point || {
      x: (viewport?.clientWidth || 0) / 2,
      y: (viewport?.clientHeight || 0) / 2,
    };
    fitZoomRef.current = null;
    setZoom(previousZoom => {
      const nextZoom = clamp(previousZoom * factor, MIN_ZOOM, MAX_ZOOM);
      if (nextZoom === previousZoom) return previousZoom;
      const ratio = nextZoom / previousZoom;
      setPan(previousPan => ({
        x: anchor.x - ratio * (anchor.x - previousPan.x),
        y: anchor.y - ratio * (anchor.y - previousPan.y),
      }));
      return nextZoom;
    });
  }, []);

  const {
    prefs,
    updatePrefs,
  } = useEditorPrefs({
    brushSize,
    brushOpacity,
    brushPreset,
    strokeW,
    fillOn,
    strokeOn,
    bucketTolerance,
    color1,
    color2,
    tool,
    mobilePanelTab,
    setBrushSize,
    setBrushOpacity,
    setBrushPreset,
    setStrokeW,
    setFillOn,
    setStrokeOn,
    setBucketTolerance,
    setColor1,
    setColor2,
    setDocForm,
    setResizeForm,
    setMobilePanelTab,
  });
  const preferredRasterTool = getToolRequirement(prefs.toolPrefs.lastRasterTool) === "raster" ? prefs.toolPrefs.lastRasterTool : "brush";
  const preferredVectorTool = getToolRequirement(prefs.toolPrefs.lastVectorTool) === "vector" ? prefs.toolPrefs.lastVectorTool : "rect";
  const workspace = useMemo(() => ({
    showGrid: !!prefs.uiPrefs.showGrid,
    showRulers: !!prefs.uiPrefs.showRulers,
    snapToGrid: !!prefs.uiPrefs.snapToGrid,
    pixelPreview: !!prefs.uiPrefs.pixelPreview,
    darkMode: !!prefs.uiPrefs.darkMode,
  }), [prefs.uiPrefs.darkMode, prefs.uiPrefs.pixelPreview, prefs.uiPrefs.showGrid, prefs.uiPrefs.showRulers, prefs.uiPrefs.snapToGrid]);
  const colorPalettes = useColorPalettes(prefs);
  const toggleWorkspacePref = useCallback((key) => {
    updatePrefs(prev => mergePrefs(prev, { uiPrefs: { [key]: !prev.uiPrefs[key] } }));
  }, [updatePrefs]);
  const isSectionCollapsed = useCallback((sectionId) => !!prefs.uiPrefs.collapsedSections?.[sectionId], [prefs.uiPrefs.collapsedSections]);
  const toggleSection = useCallback((sectionId) => {
    updatePrefs(prev => {
      const collapsedSections = prev.uiPrefs.collapsedSections || {};
      return mergePrefs(prev, {
        uiPrefs: {
          collapsedSections: {
            ...collapsedSections,
            [sectionId]: !collapsedSections[sectionId],
          },
        },
      });
    });
  }, [updatePrefs]);

  const {
    selectTool,
    focusLayerId,
    focusLayerType,
    pickLikelyLayerId,
    pulseLayer,
    intentLayerId,
    intentLayerTone,
  } = useToolSelection({
    layers,
    activeId,
    isCompactUI,
    prefs,
    setActiveId,
    setTool,
    setMobilePanelTab,
    updatePrefs,
    triggerFeedback,
  });

  const canEditLayer = useCallback((layer, actionLabel = "edit") => {
    if (!layer) return false;
    if (!layer.locked) return true;
    pulseLayer(layer.id, "error");
    flash(`${layer.name} is locked. Unlock it to ${actionLabel}.`, "error");
    return false;
  }, [flash, pulseLayer]);

  const {
    recoveryDraft,
    clearRecoveryDraft,
  } = useAutosaveRecovery({
    isDirty,
    docVersion,
    docW,
    docH,
    activeId,
    selectedShape,
    docRef: doc,
    selectionRef,
    flash,
  });

  const {
    resetDocument,
    openNewDocument,
    openResizeDocument,
    handleSave,
    handleLoad,
    onFileChange,
    handleImportImage,
    onImportImageChange,
    handleViewportDrop,
    handleClipboardPaste,
    handleClipboardRead,
    applyResizeCanvas,
    applyNewDocument,
    commitAdjustment,
    recoverDraftProject,
    discardRecoveredDraft,
    handleExport,
    getSvgExport,
    canUseFileSave,
    saveButtonLabel,
    saveButtonTitle,
  } = useDocumentController({
    docRef: doc,
    selectionRef,
    renderCacheRef,
    fileRef,
    importRef,
    docState: {
      docW,
      docH,
      activeId,
      selectedShape,
      saveHandle,
      isDirty,
      isCompactUI,
      docForm,
      resizeForm,
      recoveryDraft,
      preferredRasterTool,
    },
    prefs,
    stateSetters: {
      setDocW,
      setDocH,
      setActiveId,
      setSelectedShape,
      setSelectionMask,
      setResizeForm,
      setTool,
      setBrushSize,
      setBrushOpacity,
      setFillOn,
      setStrokeOn,
      setStrokeW,
      setColor1,
      setColor2,
      setStarterDismissed,
      setIsDirty,
      setLastSavedAt,
      setSaveHandle,
      setModal,
      setMobilePanelTab,
      setDocForm,
    },
    historyApi: {
      clearHistory,
      syncEditor,
      withFullHistory,
    },
    viewportApi: {
      fitViewTo,
    },
    feedbackApi: {
      flash,
      triggerFeedback,
      triggerFieldFeedback,
    },
    prefsApi: {
      updatePrefs,
    },
    recoveryApi: {
      clearRecoveryDraft,
    },
  });

  const {
    addLayer,
    addTextLayerAt,
    updateTextLayer,
    delLayer,
    moveLayer,
    reorderLayer,
    toggleVis,
    setBlend,
    renameLayer,
    toggleLock,
    duplicateLayer,
    duplicateActiveLayer,
    mergeLayerDown,
    rasterizeLayer,
  } = useLayerOps({
    docRef: doc,
    docW,
    docH,
    activeId,
    selectedShape,
    setActiveId,
    setSelectedShape,
    getLayer,
    withFullHistory,
    capturePatchSnapshot,
    commitPatchHistory,
    canEditLayer,
    triggerFeedback,
    flash,
  });

  const onCreateText = useCallback((at) => {
    const newId = addTextLayerAt(at, { color: normalizeHexColor(color1, DEFAULT_PRIMARY) });
    if (newId) setEditingText({ layerId: newId });
  }, [addTextLayerAt, color1]);

  const handleAIResult = useCallback(async (blob, promptText) => {
    const name = `AI: ${(promptText || "result").slice(0, 28)}`;
    await handleClipboardPaste(new File([blob], `${name}.png`, { type: blob.type || "image/png" }));
  }, [handleClipboardPaste]);

  const editingLayer = editingText ? layers.find(l => l.id === editingText.layerId) : null;
  const commitEditingText = useCallback((nextText) => {
    if (!editingText) return;
    const id = editingText.layerId;
    setEditingText(null);
    const layer = doc.current.layers[id];
    if (!layer) return;
    const trimmed = (nextText || "").trim();
    if (!trimmed) {
      // Empty commit → delete the layer
      delLayer(id);
      return;
    }
    if (layer.text !== nextText) updateTextLayer(id, { text: nextText });
  }, [delLayer, editingText, updateTextLayer]);

  const cancelEditingText = useCallback(() => {
    if (!editingText) return;
    const id = editingText.layerId;
    const layer = doc.current.layers[id];
    setEditingText(null);
    if (layer && (!layer.text || !layer.text.trim())) delLayer(id);
  }, [delLayer, editingText]);

  const {
    getHandleAtPoint,
    onDown,
    onMove,
    onUp,
  } = useCanvasInteractions({
    cvRef,
    vpRef,
    tsRef: ts,
    spaceRef: space,
    panningRef: panning,
    panStateRef: panSt,
    docRef: doc,
    activeId,
    selectedShape,
    tool,
    workspace,
    zoom,
    pan,
    brushSize,
    brushOpacity,
    brushPreset,
    bucketTolerance,
    color1,
    color2,
    fillOn,
    strokeOn,
    strokeW,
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
    setIsPanning,
    setPan,
    setZoom,
    setScreenPoint,
    bump,
    flash,
    triggerFeedback,
    onCreateText,
    selectionMask,
    selectionRef,
    setSelectionMask,
    settleFloating,
  });

  const {
    commitColor,
    applyPrimaryColor,
    applySecondaryColor,
    swapColors,
    beginLayerOpacityEdit,
    handleLayerOpacityInput,
    commitLayerOpacityEdit,
    beginSelectionFieldEdit,
    handleSelectionFieldInput,
    commitSelectionFieldEdits,
  } = useEditorControls({
    activeId,
    color1,
    color2,
    selectedShape,
    controlTxRef,
    getLayer,
    capturePatchSnapshot,
    commitPatchHistory,
    findShapeRecord,
    shapeToDraft,
    syncEditor,
    setOpacityDraft,
    setSelectionDraft,
    setColor1,
    setColor1Input,
    setColor2,
    setColor2Input,
    triggerFeedback,
    triggerFieldFeedback,
    flash,
  });

  // eslint-disable-next-line react-hooks/set-state-in-effect -- mirrors color1 prop into a separate "editing draft" input. Phase 2 refactor target.
  useEffect(() => { setColor1Input(color1); }, [color1]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- mirrors color2 prop into a separate "editing draft" input. Phase 2 refactor target.
  useEffect(() => { setColor2Input(color2); }, [color2]);
  useEffect(() => {
    const current = layers.find(layer => layer.id === activeId);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- seeds the layer-name text input from the active layer. Phase 2 refactor target.
    setLayerNameInput(current?.name || "");
  }, [activeId, layers]);
  useEffect(() => {
    if (!selectedShape) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the selection draft when the selection is cleared. Phase 2 refactor target.
      setSelectionDraft(null);
      setSelectedShapeType(null);
      return;
    }
    const record = findShapeRecord();
    setSelectionDraft(shapeToDraft(record?.shape));
    setSelectedShapeType(record?.shape?.type || null);
    // Undo and redo change the shape behind these fields, so they read it again.
  }, [findShapeRecord, redoN, selectedShape, shapeToDraft, undoN]);
  useEffect(() => {
    const current = layers.find(layer => layer.id === activeId);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- seeds the opacity-slider draft from active-layer opacity. Phase 2 refactor target.
    setOpacityDraft(current ? Math.round(current.opacity * 100) : null);
  }, [activeId, layers]);
  useEffect(() => () => window.clearTimeout(newToast.current), []);
  useEffect(() => () => window.clearTimeout(feedbackTimer.current), []);
  useEffect(() => () => window.clearTimeout(fieldFeedbackTimer.current), []);
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);

  /* eslint-disable react-hooks/set-state-in-effect -- derives selected-shape hover affordance from pointer and selection state. */
  useEffect(() => {
    if (!selectedShape) {
      setHoverHandle(null);
      return;
    }
    const record = findShapeRecord();
    if (!record || record.layer.id !== activeId) {
      setHoverHandle(null);
      return;
    }
    const hoverDocPoint = { x: (ts.current.scrX - pan.x) / zoom, y: (ts.current.scrY - pan.y) / zoom };
    setHoverHandle(getHandleAtPoint(record.shape, hoverDocPoint.x - record.layer.ox, hoverDocPoint.y - record.layer.oy));
  }, [activeId, findShapeRecord, getHandleAtPoint, pan.x, pan.y, selectedShape, tick, zoom]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (!isDirty) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    const media = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT}px)`);
    const sync = () => setIsCompactUI(media.matches);
    sync();
    if (media.addEventListener) {
      media.addEventListener("change", sync);
      return () => media.removeEventListener("change", sync);
    }
    media.addListener(sync);
    return () => media.removeListener(sync);
  }, []);

  // Leaving the editor unmounts it. Autosave keeps a recoverable draft, but a
  // confirm still guards unsaved work the same way the beforeunload prompt does.
  const goHome = useCallback(() => {
    if (isDirty && !window.confirm("You have unsaved changes. Leave the editor? PixelForge keeps an autosave draft you can recover when you come back.")) return;
    navigateToRoute(ROUTES.home);
  }, [isDirty]);

  /* ─── Init ─── */
  useEffect(() => {
    const intent = consumeLaunchIntent();
    if (!intent) {
      resetDocument();
      return;
    }
    resetDocument(intent.width, intent.height, intent.background || DEFAULT_BG);
    if (!intent.backgroundSupported) {
      requestAnimationFrame(() => {
        flash(`Background "${intent.requestedBackground}" is not supported yet. Opened with a white background.`, "info", 3200);
      });
    }
  }, [flash, resetDocument]);

  /* ─── Render ─── */
  const renderFrame = useEffectEvent(() => {
    const activeLayerForRender = doc.current.layers[activeId];
    const selectedTextLayer = activeLayerForRender?.type === "text" && tool === "move"
      ? activeLayerForRender
      : null;
    renderEditor({
      canvas: cvRef.current,
      viewport: vpRef.current,
      renderCache: renderCacheRef.current,
      pan,
      zoom,
      docW,
      docH,
      editorDoc: doc.current,
      previewShape: ts.current.preview,
      selectedShapeRecord: findShapeRecord(),
      selectedTextLayer,
      selectionMask,
      tool,
      brushSize,
      screenPoint: { x: ts.current.scrX, y: ts.current.scrY },
      isPanning: panning.current,
      workspace,
    });
  });

  useEffect(() => {
    if (raf.current) cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => renderFrame());
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
  }, [activeId, brushSize, docH, docW, findShapeRecord, pan, selectionMask, tick, tool, zoom]);

  useEffect(() => {
    const obs = new ResizeObserver(() => {
      const viewport = vpRef.current;
      if (!viewport) return;
      const hasSize = viewport.clientWidth > 0 && viewport.clientHeight > 0;
      if (hasSize && (!fitObservedRef.current || Math.abs(zoomRef.current - (fitZoomRef.current || 0)) < 0.001)) {
        fitObservedRef.current = true;
        fitViewTo(docW, docH);
        return;
      }
      bump();
    });
    if (vpRef.current) obs.observe(vpRef.current);
    return () => obs.disconnect();
  }, [bump, docH, docW, fitViewTo]);

  // A web font can arrive after text was drawn with its fallback. Redraw, so
  // the canvas shows the same letters an export would.
  useEffect(() => {
    const fonts = document.fonts;
    if (!fonts?.addEventListener) return undefined;
    fonts.addEventListener("loadingdone", bump);
    return () => fonts.removeEventListener("loadingdone", bump);
  }, [bump]);

  // Animate marching ants while a selection exists
  useEffect(() => {
    if (!selectionMask) return undefined;
    let id = null;
    const loop = () => {
      bump();
      id = window.setTimeout(loop, 80);
    };
    id = window.setTimeout(loop, 80);
    return () => window.clearTimeout(id);
  }, [selectionMask, bump]);

  // Commit any floating selection pixels when switching away from selection tools
  const prevToolRef = useRef(tool);
  useEffect(() => {
    const wasMarquee = prevToolRef.current === "marquee" || prevToolRef.current === "lasso";
    const isMarquee = tool === "marquee" || tool === "lasso";
    if (wasMarquee && !isMarquee && selectionMask?.floating) {
      settleFloating();
      setSelectionMask(null);
    }
    prevToolRef.current = tool;
  }, [tool, selectionMask, setSelectionMask, settleFloating]);

  const showBrushCursor = ["brush", "eraser"].includes(tool);
  const brushCursorSize = Math.max(1, brushSize * zoom);
  const brushCursorStyle = {
    position: "absolute",
    left: screenPoint.x - brushCursorSize / 2,
    top: screenPoint.y - brushCursorSize / 2,
    width: brushCursorSize,
    height: brushCursorSize,
    border: tool === "eraser" ? "1px solid rgba(37, 52, 63, 0.72)" : "1px solid rgba(42, 111, 151, 0.82)",
    borderRadius: "50%",
    boxShadow: "0 0 0 1px rgba(255, 255, 255, 0.78)",
    pointerEvents: "none",
    transform: "translateZ(0)",
    zIndex: 3,
  };

  const nudgeSelectedShape = useCallback((dx, dy) => {
    const record = findShapeRecord();
    if (!record || !canEditLayer(record.layer, "move this shape")) return;
    const before = capturePatchSnapshot([record.layer.id], true);
    if (record.shape.type === "line" || record.shape.type === "path") {
      record.shape.x1 += dx; record.shape.y1 += dy;
      record.shape.x2 += dx; record.shape.y2 += dy;
    } else {
      record.shape.x += dx;
      record.shape.y += dy;
    }
    commitPatchHistory(before, [record.layer.id], { selectedShape });
    triggerFeedback("shape-edit", "success", 140);
  }, [canEditLayer, capturePatchSnapshot, commitPatchHistory, findShapeRecord, selectedShape, triggerFeedback]);

  const syncSystemClipboardImage = useCallback(async (imageData) => {
    if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") return;
    const file = await imageDataToFile(imageData);
    if (!file) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ [file.type]: file })]);
    } catch {
      // Browser permission failures should not break PixelForge's internal paste.
    }
  }, []);

  const readMarqueeImageData = useCallback(() => {
    if (!selectionMask) return null;
    const layer = doc.current.layers[selectionMask.layerId];
    return readSelectionImageData(layer, selectionMask);
  }, [selectionMask]);

  const copyMarquee = useCallback(() => {
    const imageData = readMarqueeImageData();
    if (!imageData) {
      clipboardRef.current = null;
      return false;
    }
    clipboardRef.current = { imageData };
    setClipboardStatus(`${imageData.width}×${imageData.height} copied`);
    syncSystemClipboardImage(imageData);
    flash("Copied selection", "success", 1200);
    return true;
  }, [flash, readMarqueeImageData, syncSystemClipboardImage]);

  // Lifted pixels are already out of the layer, so letting go of them removes them.
  // The undo step starts from before the lift either way.
  const removeSelectedPixels = useCallback((layer) => {
    const before = selectionMask.floating?.before || capturePatchSnapshot([layer.id], true);
    if (!selectionMask.floating) clearSelectionPixels(layer, selectionMask);
    setSelectionMask(null);
    commitPatchHistory(before, [layer.id], { selectedShape });
  }, [capturePatchSnapshot, commitPatchHistory, selectedShape, selectionMask, setSelectionMask]);

  const cutMarquee = useCallback(() => {
    if (!selectionMask) return;
    const layer = doc.current.layers[selectionMask.layerId];
    if (!layer?.canvas) {
      clipboardRef.current = null;
      return;
    }
    const imageData = readMarqueeImageData();
    if (!imageData) {
      clipboardRef.current = null;
      return;
    }
    clipboardRef.current = { imageData };
    setClipboardStatus(`${imageData.width}×${imageData.height} cut`);
    syncSystemClipboardImage(imageData);
    removeSelectedPixels(layer);
    flash("Cut selection", "success", 1200);
  }, [flash, readMarqueeImageData, removeSelectedPixels, selectionMask, syncSystemClipboardImage]);

  const pasteInternalClipboard = useCallback(async () => {
    const imageData = clipboardRef.current?.imageData;
    if (!imageData) return false;
    const layer = doc.current.layers[activeId];
    if (layer?.type === "raster" && !layer.locked) {
      const rect = {
        x: Math.max(0, Math.round((layer.canvas.width - imageData.width) / 2)),
        y: Math.max(0, Math.round((layer.canvas.height - imageData.height) / 2)),
        w: imageData.width,
        h: imageData.height,
      };
      const before = capturePatchSnapshot([layer.id], true);
      setSelectionMask({ layerId: layer.id, rect, floating: { imageData: cloneImageData(imageData), ox: 0, oy: 0, before } });
      markDirty();
      setSelectedShape(null);
      setTool("marquee");
      setActiveId(layer.id);
      setClipboardStatus(`${imageData.width}×${imageData.height} pasted`);
      flash("Pasted selection into active layer", "success", 1400);
      return true;
    }
    const file = await imageDataToFile(imageData);
    if (!file) return false;
    const pasted = await handleClipboardPaste(file);
    if (pasted) setClipboardStatus(`${imageData.width}×${imageData.height} pasted as layer`);
    return pasted;
  }, [activeId, capturePatchSnapshot, flash, handleClipboardPaste, markDirty, setSelectionMask, setTool]);

  const pasteClipboard = useCallback(async () => {
    if (await pasteInternalClipboard()) return true;
    return handleClipboardRead();
  }, [handleClipboardRead, pasteInternalClipboard]);

  useEffect(() => {
    const onPaste = (e) => {
      if (isEditableTarget(e.target)) return;
      if (clipboardRef.current) {
        e.preventDefault();
        pasteClipboard();
        return;
      }
      const items = Array.from(e.clipboardData?.items || []);
      const imageItem = items.find(item => item.kind === "file" && item.type.startsWith("image/"));
      if (imageItem) {
        const file = imageItem.getAsFile();
        if (file) {
          e.preventDefault();
          handleClipboardPaste(file);
          return;
        }
      }
      const files = Array.from(e.clipboardData?.files || []);
      const imageFile = files.find(f => f.type.startsWith("image/"));
      if (imageFile) {
        e.preventDefault();
        handleClipboardPaste(imageFile);
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [handleClipboardPaste, pasteClipboard]);

  const deleteMarquee = useCallback(() => {
    if (!selectionMask) return;
    const layer = doc.current.layers[selectionMask.layerId];
    if (!layer) return;
    removeSelectedPixels(layer);
  }, [removeSelectedPixels, selectionMask]);

  const nudgeMarquee = useCallback((dx, dy) => {
    if (!selectionMask) return;
    const layer = doc.current.layers[selectionMask.layerId];
    if (!layer) return;
    let floating = selectionMask.floating;
    if (!floating) {
      floating = {
        imageData: readSelectionImageData(layer, selectionMask),
        ox: 0, oy: 0,
        before: capturePatchSnapshot([layer.id], true),
      };
      clearSelectionPixels(layer, selectionMask);
    }
    setSelectionMask({
      ...selectionMask,
      floating: { ...floating, ox: floating.ox + dx, oy: floating.oy + dy },
    });
    markDirty();
  }, [capturePatchSnapshot, markDirty, selectionMask, setSelectionMask]);

  const deselectRasterSelection = useCallback(() => {
    if (!selectionMask) return false;
    settleFloating();
    setSelectionMask(null);
    return true;
  }, [selectionMask, setSelectionMask, settleFloating]);

  const escapeMarquee = useCallback(() => deselectRasterSelection(), [deselectRasterSelection]);

  const moveSelectedShapeOrder = useCallback((direction) => {
    const record = findShapeRecord();
    if (!record || !canEditLayer(record.layer, "reorder this shape")) return;
    const shapes = record.layer.shapes;
    let target;
    if (direction === "front") target = shapes.length - 1;
    else if (direction === "back") target = 0;
    else target = clamp(record.index + direction, 0, shapes.length - 1);
    if (target === record.index) return;
    const before = capturePatchSnapshot([record.layer.id], true);
    const [shape] = shapes.splice(record.index, 1);
    shapes.splice(target, 0, shape);
    commitPatchHistory(before, [record.layer.id], { selectedShape });
    syncEditor();
  }, [canEditLayer, capturePatchSnapshot, commitPatchHistory, findShapeRecord, selectedShape, syncEditor]);

  const selectAllActive = useCallback(() => {
    const layer = doc.current.layers[activeId];
    if (!layer) return;
    settleFloating();
    if (layer.type === "raster") {
      setSelectionMask({ layerId: layer.id, rect: { x: 0, y: 0, w: docW, h: docH }, floating: null });
      setSelectedShape(null);
      return;
    }
    if (layer.type === "vector" && layer.shapes.length) {
      const shape = layer.shapes[layer.shapes.length - 1];
      setSelectedShape({ layerId: layer.id, shapeId: shape.id });
      setSelectionMask(null);
    }
  }, [activeId, docH, docW, setSelectionMask, settleFloating]);

  /* ─── Keyboard shortcuts ─── */
  // Hook owns the keydown/keyup listeners + handleUndo/Redo + zoomIn/Out
  // + duplicate/deleteSelectedShape. `modalOpen` short-circuits bare-letter
  // canvas shortcuts while any modal/popover is open so a key pressed inside
  // the modal does not flip the canvas tool behind it.
  const modalOpen = !!(
    modal
    || aiModal
    || exportOpen
    || commandOpen
    || historyOpen
    || adjustModal
    || selectionSize
    || contextMenu
  );
  const {
    handleUndo,
    handleRedo,
    zoomIn,
    zoomOut,
    duplicateSelectedShape,
    deleteSelectedShape,
  } = useKeyboardShortcuts({
    selectedShape,
    space,
    selectionMask,
    activeId,
    tool,
    isCompactUI,
    modalOpen,
    setBrushSize,
    setPan,
    setIsSpaceHeld,
    setSelectedShape,
    setCommandOpen,
    setMobilePanelTab,
    doUndo,
    doRedo,
    handleSave,
    handleFitView,
    zoomAtViewportPoint,
    clearSelection,
    duplicateActiveLayer,
    selectTool,
    swapColors,
    copyMarquee,
    cutMarquee,
    deleteMarquee,
    nudgeMarquee,
    escapeMarquee,
    deselectRasterSelection,
    selectAllActive,
    moveLayer,
    nudgeSelectedShape,
    findShapeRecord,
    canEditLayer,
    capturePatchSnapshot,
    commitPatchHistory,
    cloneShape,
    uid,
    triggerFeedback,
  });

  const applyCanvasOperation = useCallback((operation, label) => {
    withFullHistory(() => {
      const result = operation(doc.current, docW, docH);
      setDocW(result.docW);
      setDocH(result.docH);
      setResizeForm(prev => ({ ...prev, width: result.docW, height: result.docH }));
      setSelectionMask(null);
      setSelectedShape(null);
      requestAnimationFrame(() => fitViewTo(result.docW, result.docH));
      return { docW: result.docW, docH: result.docH, selectedShape: null };
    });
    triggerFeedback("image-op", "success", 140);
    flash(label, "success", 1200);
  }, [docH, docW, fitViewTo, flash, setResizeForm, setSelectionMask, triggerFeedback, withFullHistory]);

  const cropSelection = useCallback(() => {
    if (!selectionMask) return;
    const layer = doc.current.layers[selectionMask.layerId];
    const ox = layer?.ox || 0;
    const oy = layer?.oy || 0;
    const rect = selectionRect(selectionMask);
    applyCanvasOperation((editorDoc, w, h) => cropToRect(editorDoc, w, h, {
      ...rect,
      x: rect.x + ox,
      y: rect.y + oy,
    }), "Cropped to selection");
  }, [applyCanvasOperation, selectionMask]);

  const trimCanvas = useCallback(() => applyCanvasOperation(trimTransparent, "Trimmed transparent edges"), [applyCanvasOperation]);
  const rotateDocument = useCallback((degrees) => applyCanvasOperation((editorDoc, w, h) => rotateCanvas(editorDoc, w, h, degrees), "Canvas rotated"), [applyCanvasOperation]);
  const flipDocument = useCallback((axis) => applyCanvasOperation((editorDoc, w, h) => flipCanvas(editorDoc, w, h, axis), "Canvas flipped"), [applyCanvasOperation]);

  // Feather, expand, contract and invert. Lifted pixels are dropped first, since
  // the new shape would no longer match them.
  const reshapeSelection = useCallback((kind, amount = 0) => {
    settleFloating();
    const selection = selectionRef.current;
    const layer = selection ? doc.current.layers[selection.layerId] : null;
    if (!layer?.canvas) return;
    const [reshape, done] = SELECTION_SHAPES[kind];
    const next = reshape(selection, layer.canvas.width, layer.canvas.height, amount);
    if (!next && kind !== "invert") {
      flash(`${amount} pixels would leave nothing selected.`, "error");
      return;
    }
    setSelectionMask(next ? { layerId: layer.id, ...next, floating: null } : null);
    flash(next ? done : "Everything was selected, so now nothing is.", "success", 1200);
  }, [flash, setSelectionMask, settleFloating]);

  // The selection that limits an edit of this layer. False when it is somewhere
  // else on the canvas, and the edit would change nothing.
  const limitForLayer = useCallback((layer) => {
    const selection = selectionOnLayer(selectionRef.current, doc.current.layers, layer);
    if (!selection || !selectionMissesLayer(selection, layer)) return selection;
    triggerFeedback("image-op", "error", 180);
    flash("The selection isn't on this layer. Press Esc to deselect.", "error");
    return false;
  }, [flash, triggerFeedback]);

  const applyActiveRasterImageData = useCallback((label, transform) => {
    const layer = doc.current.layers[activeId];
    if (!layer || layer.type !== "raster") {
      flash(`${label} needs an active raster layer.`, "error");
      return;
    }
    if (!canEditLayer(layer, label.toLowerCase())) return;
    const before = capturePatchSnapshot([layer.id]);
    const selection = limitForLayer(layer);
    if (selection === false) return;
    const ctx = layer.canvas.getContext("2d");
    const imageData = ctx.getImageData(0, 0, layer.canvas.width, layer.canvas.height);
    const next = transform(imageData);
    ctx.putImageData(selection ? keepInsideSelection(imageData, next, selection) : next, 0, 0);
    layer.contentHint = "edited";
    commitPatchHistory(before, [layer.id], { selectedShape });
    triggerFeedback("image-op", "success", 140);
    flash(label, "success", 1200);
  }, [activeId, canEditLayer, capturePatchSnapshot, commitPatchHistory, flash, limitForLayer, selectedShape, triggerFeedback]);

  const applyAdjustment = useCallback((effect, amount, label) => {
    applyActiveRasterImageData(label, imageData => applyImageEffect(imageData, effect, amount));
  }, [applyActiveRasterImageData]);

  const applyFilter = useCallback((filter) => {
    const map = {
      blur: ["Blur applied", imageData => blurImageData(imageData)],
      sharpen: ["Sharpen applied", imageData => sharpenImageData(imageData)],
    };
    const entry = map[filter];
    if (!entry) return;
    applyActiveRasterImageData(entry[0], entry[1]);
  }, [applyActiveRasterImageData]);

  const readAdjustmentSource = useCallback(() => {
    const layer = doc.current.layers[activeId];
    if (!layer) {
      triggerFeedback("image-op", "error", 180);
      flash("Select a raster layer to adjust.", "error");
      return null;
    }
    if (layer.type !== "raster" || !layer.canvas) {
      triggerFeedback("image-op", "error", 180);
      flash("Adjustments need an active raster layer.", "error");
      return null;
    }
    if (!canEditLayer(layer, "adjust")) return null;
    settleFloating();
    const selection = limitForLayer(layer);
    if (selection === false) return null;
    return {
      layerId: layer.id,
      selection,
      imageData: layer.canvas.getContext("2d").getImageData(0, 0, layer.canvas.width, layer.canvas.height),
    };
  }, [activeId, canEditLayer, flash, limitForLayer, settleFloating, triggerFeedback]);

  const openAdjustmentModal = useCallback((kind) => {
    const source = readAdjustmentSource();
    if (!source) return;
    setAdjustModal({ kind, layerId: source.layerId, sourceImageData: source.imageData, selection: source.selection });
  }, [readAdjustmentSource]);

  const commitImmediateAdjustment = useCallback((kind) => {
    const source = readAdjustmentSource();
    if (!source) return;
    const next = applyImageEffect(source.imageData, kind);
    commitAdjustment({
      layerId: source.layerId,
      nextImageData: source.selection ? keepInsideSelection(source.imageData, next, source.selection) : next,
    });
  }, [commitAdjustment, readAdjustmentSource]);

  const commitModalAdjustment = useCallback((nextImageData) => {
    const layerId = adjustModal?.layerId;
    setAdjustModal(null);
    commitAdjustment({ layerId, nextImageData });
  }, [adjustModal, commitAdjustment]);

  const toggleLayerFlag = useCallback((layerId, field, label) => {
    const layer = doc.current.layers[layerId || activeId];
    if (!layer) return;
    if (!canEditLayer(layer, "change it")) return;
    const before = capturePatchSnapshot([layer.id], true);
    layer[field] = !layer[field];
    commitPatchHistory(before, [layer.id], { selectedShape });
    flash(label, "success", 1200);
  }, [activeId, canEditLayer, capturePatchSnapshot, commitPatchHistory, flash, selectedShape]);

  const setLayerEffect = useCallback((layerId, effect) => {
    const layer = doc.current.layers[layerId || activeId];
    if (!layer) return;
    if (!canEditLayer(layer, "set layer effect")) return;
    const before = capturePatchSnapshot([layer.id], true);
    layer.effect = layer.effect === effect ? null : effect;
    commitPatchHistory(before, [layer.id], { selectedShape });
    flash(layer.effect ? `Layer effect: ${effect}` : "Layer effect cleared", "success", 1200);
  }, [activeId, canEditLayer, capturePatchSnapshot, commitPatchHistory, flash, selectedShape]);

  const makeReferenceLayer = useCallback(() => {
    addLayer("raster");
    flash("Reference layer created", "success", 1200);
  }, [addLayer, flash]);

  const getExportRegion = useCallback((selectedOnly) => {
    const selectionLayer = selectionMask ? doc.current.layers[selectionMask.layerId] : null;
    if (!selectedOnly || !selectionLayer) return null;
    const rect = selectionRect(selectionMask);
    return { ...rect, x: rect.x + (selectionLayer.ox || 0), y: rect.y + (selectionLayer.oy || 0) };
  }, [selectionMask]);

  const exportWithOptions = useCallback((options) => {
    handleExport({ ...options, region: getExportRegion(options.selectedOnly), selectionMask });
    updatePrefs(prev => mergePrefs(prev, { docPrefs: { lastExport: options } }));
    setExportOpen(false);
  }, [getExportRegion, handleExport, selectionMask, updatePrefs]);

  const describeSvgExport = useCallback(
    (selectedOnly) => getSvgExport(getExportRegion(selectedOnly)),
    [getExportRegion, getSvgExport],
  );

  const quickExport = useCallback(() => {
    exportWithOptions(prefs.docPrefs.lastExport || { format: "png", scale: 1, includeBackground: true, filename: "pixelforge-export" });
  }, [exportWithOptions, prefs.docPrefs.lastExport]);

  const cancelLongPress = useCallback(() => {
    if (!longPressRef.current) return;
    window.clearTimeout(longPressRef.current.timer);
    longPressRef.current = null;
  }, []);

  const startLongPress = useCallback((e, openMenu) => {
    if (e.pointerType !== "touch") return;
    cancelLongPress();
    const startX = e.clientX;
    const startY = e.clientY;
    longPressRef.current = {
      startX,
      startY,
      timer: window.setTimeout(() => {
        longPressRef.current = null;
        openMenu(startX, startY);
      }, 500),
    };
  }, [cancelLongPress]);

  const moveLongPress = useCallback((e) => {
    const state = longPressRef.current;
    if (!state) return;
    if (Math.abs(e.clientX - state.startX) > 5 || Math.abs(e.clientY - state.startY) > 5) cancelLongPress();
  }, [cancelLongPress]);

  useEffect(() => () => cancelLongPress(), [cancelLongPress]);

  const findShapeAtViewportPoint = useCallback((clientX, clientY) => {
    const rect = cvRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const docX = (clientX - rect.left - pan.x) / zoom;
    const docY = (clientY - rect.top - pan.y) / zoom;
    for (const layer of [...layers].reverse()) {
      if (layer.type !== "vector" || layer.visible === false) continue;
      const lx = docX - (layer.ox || 0);
      const ly = docY - (layer.oy || 0);
      for (let i = layer.shapes.length - 1; i >= 0; i -= 1) {
        const shape = layer.shapes[i];
        if (hitShape(shape, lx, ly)) return { layer, shape };
      }
    }
    return null;
  }, [layers, pan.x, pan.y, zoom]);

  const viewportContextItems = useCallback((shapeSelection = selectedShape) => [
    ...(shapeSelection ? [
      { label: "Edit Fill", onClick: () => setMobilePanelTab("properties") },
      { label: "Edit Stroke", onClick: () => setMobilePanelTab("properties") },
      { separator: true },
      { label: "Bring Forward", onClick: () => moveSelectedShapeOrder(1) },
      { label: "Send Backward", onClick: () => moveSelectedShapeOrder(-1) },
      { label: "Bring To Front", onClick: () => moveSelectedShapeOrder("front") },
      { label: "Send To Back", onClick: () => moveSelectedShapeOrder("back") },
      { separator: true },
      { label: "Duplicate", onClick: duplicateSelectedShape },
      { label: "Delete", onClick: deleteSelectedShape, danger: true },
      { separator: true },
    ] : []),
    ...(selectionMask ? [
      { label: "Deselect Selection", onClick: deselectRasterSelection },
      { label: "Invert Selection", onClick: () => reshapeSelection("invert") },
      { label: "Feather Selection…", onClick: () => setSelectionSize("feather") },
      { label: "Expand Selection…", onClick: () => setSelectionSize("expand") },
      { label: "Contract Selection…", onClick: () => setSelectionSize("contract") },
      { separator: true },
    ] : []),
    { label: "Paste", onClick: pasteClipboard },
    { label: "Select All", onClick: selectAllActive },
    { label: "Fit To View", onClick: handleFitView },
    { separator: true },
    { label: "New Raster Layer", onClick: () => addLayer("raster") },
    { label: "New Vector Layer", onClick: () => addLayer("vector") },
    { separator: true },
    { label: "Crop To Selection", onClick: cropSelection, disabled: !selectionMask },
    { label: "Trim Transparent Edges", onClick: trimCanvas },
  ], [addLayer, cropSelection, deleteSelectedShape, deselectRasterSelection, duplicateSelectedShape, handleFitView, moveSelectedShapeOrder, pasteClipboard, reshapeSelection, selectAllActive, selectedShape, selectionMask, setMobilePanelTab, trimCanvas]);

  const canMergeLayerDown = useCallback((layerId) => {
    const index = layers.findIndex(layer => layer.id === layerId);
    const upper = layers[index];
    const lower = layers[index - 1];
    return !!upper && !!lower && upper.type === "raster" && lower.type === "raster";
  }, [layers]);

  const layerContextItems = useCallback((layerId) => {
    const layer = doc.current.layers[layerId];
    return [
      { label: "Rename", onClick: () => { setActiveId(layerId); flash("Edit the layer name field to rename.", "info", 1200); } },
      { label: "Duplicate", onClick: () => duplicateLayer(layerId) },
      { label: "Delete", onClick: () => delLayer(layerId), danger: true, disabled: layers.length <= 1 },
      { separator: true },
      { label: "Move Up", onClick: () => moveLayer(layerId, 1) },
      { label: "Move Down", onClick: () => moveLayer(layerId, -1) },
      { label: "Move To Top", onClick: () => moveLayer(layerId, "top") },
      { label: "Move To Bottom", onClick: () => moveLayer(layerId, "bottom") },
      { separator: true },
      { label: "Toggle Visibility", onClick: () => toggleVis(layerId) },
      { label: "Toggle Lock", onClick: () => toggleLock(layerId) },
      { label: "Merge Down", onClick: () => mergeLayerDown(layerId), disabled: layerId !== activeId || !canMergeLayerDown(layerId) },
      { label: "Rasterize Layer", onClick: () => rasterizeLayer(layerId), disabled: !layer || layer.type === "raster" },
      { separator: true },
      // Masks and clipping are stand ins until ROADMAP.md Release 1.4, so they
      // can't be switched on. A file that already has one can still drop it.
      ...(layer?.maskEnabled ? [{ label: "Remove Old Mask", onClick: () => toggleLayerFlag(layerId, "maskEnabled", "Old mask removed") }] : []),
      ...(layer?.clipToBelow ? [{ label: "Remove Old Clipping", onClick: () => toggleLayerFlag(layerId, "clipToBelow", "Old clipping removed") }] : []),
      { label: "Drop Shadow", onClick: () => setLayerEffect(layerId, "shadow") },
      { label: "Glow", onClick: () => setLayerEffect(layerId, "glow") },
      { label: "Blur Effect", onClick: () => setLayerEffect(layerId, "blur") },
    ];
  }, [activeId, canMergeLayerDown, delLayer, duplicateLayer, flash, layers.length, mergeLayerDown, moveLayer, rasterizeLayer, setActiveId, setLayerEffect, toggleLayerFlag, toggleLock, toggleVis]);

  function commitActiveLayerName() {
    if (!activeId) return;
    renameLayer(activeId, layerNameInput || activeLayer?.name || "Layer");
  }



  function onLayerDragStart(id) {
    setDragLayerId(id);
    setDragOverLayerId(null);
  }

  function onLayerDragEnd() {
    setDragLayerId(null);
    setDragOverLayerId(null);
  }

  function onLayerDragEnter(id, e) {
    e.preventDefault();
    if (dragLayerId && dragLayerId !== id) setDragOverLayerId(id);
  }

  function onLayerDragLeave(id) {
    if (dragOverLayerId === id) setDragOverLayerId(null);
  }

  function onLayerDrop(targetId) {
    if (!dragLayerId || dragLayerId === targetId) {
      setDragLayerId(null);
      setDragOverLayerId(null);
      return;
    }
    reorderLayer(dragLayerId, targetId);
    triggerFeedback("layers", "success");
    pulseLayer(targetId, "success");
    setDragLayerId(null);
    setDragOverLayerId(null);
  }

  /* ─── Derived ─── */
  const {
    activeLayer,
    selectedShapeFields,
    toolMeta,
    hoverToolMeta,
    panelToolMeta,
    panelToolCopy,
    toolCompatible,
    canMoveDown,
    canMoveUp,
    canMergeDown,
    requiredLayerType,
    suggestedLayerId,
    suggestedLayer,
    recentColors,
    recentBrushSizes,
    recentDocPresets,
    layerOpacityValue,
    hasArtwork,
    visibleNextActions,
    cursorStyle,
    showNextSection,
    showStarterOverlay,
    showDesktopSection,
  } = useDerivedState({
    layers,
    activeId,
    tool,
    hoverToolId,
    selectedShape,
    selectionDraft,
    opacityDraft,
    isPanning,
    isSpaceHeld,
    hoverHandle,
    mobilePanelTab,
    prefs,
    isDirty,
    modal,
    starterDismissed,
    preferredRasterTool,
    preferredVectorTool,
    pickLikelyLayerId,
    focusLayerId,
    focusLayerType,
    selectTool,
    duplicateSelectedShape,
    addLayer,
    handleImportImage,
    handleExport,
    handleSave,
    canUseFileSave,
    setMobilePanelTab,
    setStarterDismissed,
  });

  const commandItems = useMemo(() => [
    { id: "cmd-bright", label: "Brightness +18", group: "Adjustments", run: () => applyAdjustment("brightness", 18, "Brightness adjusted") },
    { id: "cmd-contrast", label: "Contrast +28", group: "Adjustments", run: () => applyAdjustment("contrast", 28, "Contrast adjusted") },
    { id: "cmd-huesat", label: "Saturation +24", group: "Adjustments", run: () => applyAdjustment("hue-sat", 24, "Saturation adjusted") },
    { id: "cmd-invert", label: "Invert", group: "Adjustments", run: () => applyAdjustment("invert", 0, "Inverted colors") },
    { id: "cmd-gray", label: "Grayscale", group: "Adjustments", run: () => applyAdjustment("grayscale", 0, "Converted to grayscale") },
    { id: "cmd-sepia", label: "Sepia", group: "Adjustments", run: () => applyAdjustment("sepia", 0, "Sepia applied") },
    { id: "cmd-threshold", label: "Threshold", group: "Adjustments", run: () => applyAdjustment("threshold", 128, "Threshold applied") },
    { id: "cmd-posterize", label: "Posterize", group: "Adjustments", run: () => applyAdjustment("posterize", 4, "Posterize applied") },
    { id: "cmd-hue", label: "Hue…", group: "Adjustments", run: () => openAdjustmentModal("hue") },
    { id: "cmd-lightness", label: "Lightness…", group: "Adjustments", run: () => openAdjustmentModal("lightness") },
    { id: "cmd-levels", label: "Levels…", group: "Adjustments", run: () => openAdjustmentModal("levels") },
    { id: "cmd-curves", label: "Curves…", group: "Adjustments", run: () => openAdjustmentModal("curves") },
    { id: "cmd-blur", label: "Gaussian Blur…", group: "Filters", run: () => openAdjustmentModal("gaussianBlur") },
    { id: "cmd-motion-blur", label: "Motion Blur…", group: "Filters", run: () => openAdjustmentModal("motionBlur") },
    { id: "cmd-noise", label: "Noise…", group: "Filters", run: () => openAdjustmentModal("noise") },
    { id: "cmd-sharpen", label: "Sharpen", group: "Filters", run: () => applyFilter("sharpen") },
    { id: "cmd-grid", label: workspace.showGrid ? "Hide Grid" : "Show Grid", group: "View", run: () => toggleWorkspacePref("showGrid") },
    { id: "cmd-rulers", label: workspace.showRulers ? "Hide Rulers" : "Show Rulers", group: "View", run: () => toggleWorkspacePref("showRulers") },
    { id: "cmd-snap", label: workspace.snapToGrid ? "Disable Snap" : "Enable Snap", group: "View", run: () => toggleWorkspacePref("snapToGrid") },
    { id: "cmd-pixel", label: workspace.pixelPreview ? "Disable Pixel Preview" : "Enable Pixel Preview", group: "View", run: () => toggleWorkspacePref("pixelPreview") },
    { id: "cmd-dark", label: workspace.darkMode ? "Light Mode" : "Dark Mode", group: "View", run: () => toggleWorkspacePref("darkMode") },
    { id: "cmd-history", label: "Open History Panel", group: "Workspace", run: () => setHistoryOpen(true) },
    { id: "cmd-reference", label: "Add Reference Layer", group: "Workspace", run: makeReferenceLayer },
    { id: "cmd-deselect", label: "Deselect", group: "Edit", run: deselectRasterSelection, disabled: !selectionMask },
    { id: "cmd-select-invert", label: "Invert Selection", group: "Edit", run: () => reshapeSelection("invert"), disabled: !selectionMask },
    { id: "cmd-select-feather", label: "Feather Selection…", group: "Edit", run: () => setSelectionSize("feather"), disabled: !selectionMask },
    { id: "cmd-select-expand", label: "Expand Selection…", group: "Edit", run: () => setSelectionSize("expand"), disabled: !selectionMask },
    { id: "cmd-select-contract", label: "Contract Selection…", group: "Edit", run: () => setSelectionSize("contract"), disabled: !selectionMask },
    { id: "cmd-rasterize", label: "Rasterize Active Layer", group: "Layer", run: () => rasterizeLayer(activeId), disabled: !activeLayer || activeLayer.type === "raster" },
    { id: "cmd-shadow", label: "Toggle Drop Shadow", group: "Layer Effects", run: () => setLayerEffect(activeId, "shadow"), disabled: !activeId },
    { id: "cmd-glow", label: "Toggle Glow", group: "Layer Effects", run: () => setLayerEffect(activeId, "glow"), disabled: !activeId },
    { id: "cmd-effect-blur", label: "Toggle Layer Blur", group: "Layer Effects", run: () => setLayerEffect(activeId, "blur"), disabled: !activeId },
  ], [activeId, activeLayer, applyAdjustment, applyFilter, deselectRasterSelection, makeReferenceLayer, openAdjustmentModal, rasterizeLayer, reshapeSelection, selectionMask, setLayerEffect, toggleWorkspacePref, workspace.darkMode, workspace.pixelPreview, workspace.showGrid, workspace.showRulers, workspace.snapToGrid]);

  const rightPanelTab = normalizePanelTab(mobilePanelTab);
  const rightPanelTabs = [
    { id: "tool", label: "Tool", meta: showNextSection ? visibleNextActions.length : null },
    { id: "layers", label: "Layers", meta: layers.length },
    { id: "properties", label: "Properties", meta: selectedShape ? "SEL" : activeLayer?.type === "text" ? "TXT" : null },
    { id: "history", label: "History", meta: undoN || redoN ? `${undoN}/${redoN}` : null },
  ];
  const compatibilityMessage = activeLayer?.locked && !["hand", "eyedropper"].includes(toolMeta.id)
    ? `${activeLayer.name} locked`
    : activeLayer && !toolCompatible
      ? `${toolMeta.label} needs ${requiredLayerType ? `${requiredLayerType} layer` : "compatible layer"}`
      : null;

  /* ═══════════════════════════════════════════════════
     JSX
     ═══════════════════════════════════════════════════ */
  return (
    <div className={`pf ${workspace.darkMode ? "pf-dark" : ""}`}>
      <input ref={fileRef} type="file" accept=".pforge,.json" style={{ display: "none" }} onChange={onFileChange} />
      <input ref={importRef} type="file" accept="image/*,.svg,image/svg+xml" style={{ display: "none" }} onChange={onImportImageChange} />

      {/* ── Menu Bar ── */}
      <EditorMenu
        feedbackClass={feedbackClass}
        handleNewDocument={openNewDocument}
        handleImportImage={handleImportImage}
        handlePaste={pasteClipboard}
        onResizeDocument={openResizeDocument}
        handleLoad={handleLoad}
        handleSave={handleSave}
        handleOpenExport={() => setExportOpen(true)}
        handleQuickExport={quickExport}
        handleOpenAIGenerate={() => setAiModal("generate")}
        imageActions={{
          canCrop: !!selectionMask,
          crop: cropSelection,
          trim: trimCanvas,
          rotate: rotateDocument,
          flip: flipDocument,
        }}
        editActions={{
          canDeselect: !!selectionMask,
          deselect: deselectRasterSelection,
          reshape: reshapeSelection,
          askSize: setSelectionSize,
          adjust: (effect) => applyAdjustment(effect, 0, `${effect} applied`),
          filter: applyFilter,
        }}
        adjustmentActions={{
          open: openAdjustmentModal,
          commit: commitImmediateAdjustment,
        }}
        workspaceActions={{
          toggle: toggleWorkspacePref,
        }}
        openCommandPalette={() => setCommandOpen(true)}
        openHistoryPanel={() => setHistoryOpen(true)}
        doUndo={handleUndo}
        doRedo={handleRedo}
        toolMeta={toolMeta}
        activeLayer={activeLayer}
        docW={docW}
        docH={docH}
        isDirty={isDirty}
        lastSavedAt={lastSavedAt}
        hasArtwork={hasArtwork}
        undoN={undoN}
        redoN={redoN}
        zoom={zoom}
        zoomIn={zoomIn}
        zoomOut={zoomOut}
        handleFitView={handleFitView}
        saveButtonLabel={saveButtonLabel}
        saveButtonTitle={saveButtonTitle}
        canUseFileSave={canUseFileSave}
        onGoHome={goHome}
      />

      {/* ── Body ── */}
      <div className="pf-body">

        {/* ── Toolbar ── */}
        <div className="pf-toolbar">
          {TOOLS.map(t => (
            <button
              key={t.id}
              className={`pf-tbtn ${tool === t.id ? "active" : ""} ${activeLayer && !isToolCompatibleWithLayer(t, activeLayer) ? "muted" : ""} ${feedbackClass(`tool-${t.id}`)}`}
              onClick={() => selectTool(t.id)}
              onMouseEnter={() => setHoverToolId(t.id)}
              onMouseLeave={() => setHoverToolId(null)}
              title={`${t.label} (${t.shortcut})`}
              aria-label={t.label}
              aria-pressed={tool === t.id}
            >
              <t.icon size={16} />
              <span className="pf-shortcut" aria-hidden="true">{t.shortcut}</span>
            </button>
          ))}
          <div className="pf-toolbar-sep" />
          <div className="pf-color-wells">
            <label className={`pf-color-well primary ${feedbackClass("color-primary")}`} title="Primary color">
              <span className="pf-color-button-label">P</span>
              <span className="pf-color-button-swatch" style={{ background: color1 }} />
              <input className="pf-color-input" type="color" value={normalizeHexColor(color1, DEFAULT_PRIMARY)} onChange={e => applyPrimaryColor(e.target.value)} aria-label="Choose primary color" />
            </label>
            <label className={`pf-color-well secondary ${feedbackClass("color-secondary")}`} title="Secondary color">
              <span className="pf-color-button-label">S</span>
              <span className="pf-color-button-swatch" style={{ background: color2 }} />
              <input className="pf-color-input" type="color" value={normalizeHexColor(color2, DEFAULT_SECONDARY)} onChange={e => applySecondaryColor(e.target.value)} aria-label="Choose secondary color" />
            </label>
            <button className={`pf-swap-colors ${feedbackClass("swap-colors")}`} onClick={swapColors} title="Swap colors (X)" aria-label="Swap primary and secondary colors">⇄</button>
          </div>
        </div>

        {/* ── Canvas Viewport ── */}
        <div ref={vpRef} className={`pf-viewport ${isDragHover ? "pf-viewport-drag-hover" : ""}`} style={{ cursor: cursorStyle }}
          onPointerDown={e => {
            // The starter card floats over the canvas. Its buttons are not the
            // canvas, so a press on one must not reach the tools underneath.
            if (isOverlayPress(e)) return;
            if (showStarterOverlay) setStarterDismissed(true);
            onDown(e);
            startLongPress(e, (x, y) => {
              const record = findShapeAtViewportPoint(x, y);
              const shapeSelection = record ? { layerId: record.layer.id, shapeId: record.shape.id } : selectedShape;
              if (record) setSelectedShape(shapeSelection);
              setContextMenu({ x, y, items: viewportContextItems(shapeSelection) });
            });
          }}
          onPointerMove={e => {
            onMove(e);
            moveLongPress(e);
          }}
          onPointerUp={e => {
            onUp(e);
            cancelLongPress();
          }}
          onPointerLeave={e => {
            onUp(e);
            cancelLongPress();
          }}
          onPointerCancel={e => {
            onUp(e);
            cancelLongPress();
          }}
          onContextMenu={e => {
            e.preventDefault();
            const record = findShapeAtViewportPoint(e.clientX, e.clientY);
            const shapeSelection = record ? { layerId: record.layer.id, shapeId: record.shape.id } : selectedShape;
            if (record) setSelectedShape(shapeSelection);
            setContextMenu({ x: e.clientX, y: e.clientY, items: viewportContextItems(shapeSelection) });
          }}
          onDragOver={e => {
            const types = Array.from(e.dataTransfer?.types || []);
            if (!types.includes("Files")) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "copy";
            if (!isDragHover) setIsDragHover(true);
          }}
          onDragLeave={e => {
            if (e.currentTarget.contains(e.relatedTarget)) return;
            setIsDragHover(false);
          }}
          onDrop={e => {
            e.preventDefault();
            setIsDragHover(false);
            handleViewportDrop(Array.from(e.dataTransfer?.files || []));
          }}>
          <canvas ref={cvRef} />
          {showBrushCursor && <div data-testid="pf-brush-cursor" style={brushCursorStyle} />}
          {editingLayer && editingLayer.type === "text" && (
            <TextEditOverlay
              key={editingLayer.id}
              layer={editingLayer}
              zoom={zoom}
              pan={pan}
              onCommit={commitEditingText}
              onCancel={cancelEditingText}
            />
          )}
          {showStarterOverlay && isCompactUI && (
            <div className="pf-starter compact">
              <div className="pf-starter-card">
                <div className="pf-starter-kicker">Starter Actions</div>
                <div className="pf-starter-copy">
                  Tap the canvas to start drawing. Suggested next steps are in the Tool tab below.
                </div>
                <div className="pf-recent-row" style={{ marginTop: 10, marginBottom: 0 }}>
                  <button className="pf-chip-btn" onClick={() => setStarterDismissed(true)}>Got it</button>
                  <button className="pf-chip-btn" onClick={() => { setStarterDismissed(true); updatePrefs(prev => mergePrefs(prev, { behaviorPrefs: { showStarterActions: false } })); }}>Hide Starter Tips</button>
                </div>
              </div>
            </div>
          )}
          {showStarterOverlay && !isCompactUI && (
            <div className="pf-starter">
              <div className="pf-starter-card">
                <div className="pf-starter-kicker">Starter Actions</div>
                <div className="pf-starter-title">Blank canvas, fast first move.</div>
                <div className="pf-starter-copy">
                  PixelForge can predict the next sensible step here. Start painting, switch to vector shapes, or import an image without hunting through the UI.
                </div>
                <div className="pf-starter-actions">
                  {visibleNextActions.map(action => (
                    <button key={action.key} className="pf-next-card" onClick={() => { setStarterDismissed(true); action.onClick(); }}>
                      <div className="pf-next-title">{action.label}</div>
                      <div className="pf-next-detail">{action.detail}</div>
                    </button>
                  ))}
                </div>
                <div className="pf-recent-row" style={{ marginTop: 14, marginBottom: 0 }}>
                  <button className="pf-chip-btn" onClick={() => { setStarterDismissed(true); updatePrefs(prev => mergePrefs(prev, { behaviorPrefs: { showStarterActions: false } })); }}>Hide Starter Tips</button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Right Panel ── */}
        <div className="pf-rpanel">
          <DraftRecoveryBanner
            recoveryDraft={recoveryDraft}
            feedbackClass={feedbackClass}
            recoverDraftProject={recoverDraftProject}
            discardRecoveredDraft={discardRecoveredDraft}
          />

          <CompatibilityBanner
            activeLayer={activeLayer}
            toolMeta={toolMeta}
            toolCompatible={toolCompatible}
            requiredLayerType={requiredLayerType}
            suggestedLayer={suggestedLayer}
            focusLayerId={focusLayerId}
            addLayer={addLayer}
            toggleLock={toggleLock}
            setPanelTab={setMobilePanelTab}
          />

          <div className="pf-panel-tabs" role="tablist" aria-label="Editor side panel">
            {rightPanelTabs.map(tab => (
              <button
                key={tab.id}
                id={`pf-panel-tab-${tab.id}`}
                className={`pf-tab-btn ${rightPanelTab === tab.id ? "active" : ""}`}
                type="button"
                role="tab"
                aria-selected={rightPanelTab === tab.id}
                aria-controls={`pf-panel-${tab.id}`}
                onClick={() => setMobilePanelTab(tab.id)}
              >
                <span>{tab.label}</span>
                {tab.meta !== null && tab.meta !== undefined && <span className="pf-tab-meta">{tab.meta}</span>}
              </button>
            ))}
          </div>

          {showDesktopSection("tool") && (
            <div
              id="pf-panel-tool"
              className="pf-panel-page"
              role="tabpanel"
              aria-labelledby="pf-panel-tab-tool"
            >
              {showNextSection && (
                <div className="pf-section">
                  <div className="pf-section-head">Suggested Next</div>
                  <div className="pf-section-body">
                    <div className="pf-next-grid">
                      {visibleNextActions.map(action => (
                        <button key={action.key} className="pf-next-card" onClick={action.onClick}>
                          <div className="pf-next-title">{action.label}</div>
                          <div className="pf-next-detail">{action.detail}</div>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <ToolSettingsSection
                panelToolCopy={panelToolCopy}
                panelToolMeta={panelToolMeta}
                hoverToolMeta={hoverToolMeta}
                tool={tool}
                toolMeta={toolMeta}
                activeLayer={activeLayer}
                toolCompatible={toolCompatible}
                suggestedLayer={suggestedLayer}
                focusLayerId={focusLayerId}
                recentBrushSizes={recentBrushSizes}
                setBrushSize={setBrushSize}
                brushSize={brushSize}
                brushOpacity={brushOpacity}
                setBrushOpacity={setBrushOpacity}
                brushPreset={brushPreset}
                setBrushPreset={setBrushPreset}
                bucketTolerance={bucketTolerance}
                setBucketTolerance={setBucketTolerance}
                fillOn={fillOn}
                setFillOn={setFillOn}
                strokeOn={strokeOn}
                setStrokeOn={setStrokeOn}
                strokeW={strokeW}
                setStrokeW={setStrokeW}
                color1={color1}
                color2={color2}
                applyPrimaryColor={applyPrimaryColor}
                applySecondaryColor={applySecondaryColor}
                palettesApi={colorPalettes}
                collapsed={isSectionCollapsed("tool")}
                onToggle={() => toggleSection("tool")}
              />
            </div>
          )}

          {showDesktopSection("layers") && (
            <div
              id="pf-panel-layers"
              className="pf-panel-page"
              role="tabpanel"
              aria-labelledby="pf-panel-tab-layers"
            >
              <LayersSection
                feedbackClass={feedbackClass}
                layers={layers}
                activeLayer={activeLayer}
                activeId={activeId}
                layerNameInput={layerNameInput}
                setLayerNameInput={setLayerNameInput}
                commitActiveLayerName={commitActiveLayerName}
                toggleLock={toggleLock}
                duplicateActiveLayer={duplicateActiveLayer}
                mergeLayerDown={mergeLayerDown}
                rasterizeLayer={rasterizeLayer}
                canMergeDown={canMergeDown}
                addLayer={addLayer}
                delLayer={delLayer}
                canMoveUp={canMoveUp}
                canMoveDown={canMoveDown}
                moveLayer={moveLayer}
                setBlend={setBlend}
                layerOpacityValue={layerOpacityValue}
                beginLayerOpacityEdit={beginLayerOpacityEdit}
                handleLayerOpacityInput={handleLayerOpacityInput}
                commitLayerOpacityEdit={commitLayerOpacityEdit}
                dragLayerId={dragLayerId}
                dragOverLayerId={dragOverLayerId}
                intentLayerId={intentLayerId}
                intentLayerTone={intentLayerTone}
                suggestedLayerId={suggestedLayerId}
                setActiveId={setActiveId}
                onLayerDragStart={onLayerDragStart}
                onLayerDragEnd={onLayerDragEnd}
                onLayerDragEnter={onLayerDragEnter}
                onLayerDragLeave={onLayerDragLeave}
                onLayerDrop={onLayerDrop}
                toggleVis={toggleVis}
                onLayerContextMenu={(e, layerId) => {
                  e.preventDefault();
                  setContextMenu({ x: e.clientX, y: e.clientY, items: layerContextItems(layerId) });
                }}
                onLayerLongPressStart={(e, layerId) => {
                  startLongPress(e, (x, y) => setContextMenu({ x, y, items: layerContextItems(layerId) }));
                }}
                onLayerLongPressCancel={cancelLongPress}
                collapsed={isSectionCollapsed("layers")}
                onToggle={() => toggleSection("layers")}
              />
            </div>
          )}

          {showDesktopSection("properties") && (
            <div
              id="pf-panel-properties"
              className="pf-panel-page"
              role="tabpanel"
              aria-labelledby="pf-panel-tab-properties"
            >
              {selectedShape && selectedShapeType && (
                <SelectionSection
                  selectedShapeType={selectedShapeType}
                  selectedShapeFields={selectedShapeFields}
                  beginSelectionFieldEdit={beginSelectionFieldEdit}
                  handleSelectionFieldInput={handleSelectionFieldInput}
                  commitSelectionFieldEdits={commitSelectionFieldEdits}
                  duplicateSelectedShape={duplicateSelectedShape}
                  deleteSelectedShape={deleteSelectedShape}
                  feedbackClass={feedbackClass}
                  palettesApi={colorPalettes}
                  collapsed={isSectionCollapsed("selection")}
                  onToggle={() => toggleSection("selection")}
                />
              )}

              {activeLayer?.type === "text" && (
                <TextPropertiesSection
                  activeLayer={activeLayer}
                  updateTextLayer={updateTextLayer}
                  startEditingText={id => setEditingText({ layerId: id })}
                  collapsed={isSectionCollapsed("text")}
                  onToggle={() => toggleSection("text")}
                />
              )}

              <PaletteSection
                recentColors={recentColors}
                color1={color1}
                color2={color2}
                color1Input={color1Input}
                color2Input={color2Input}
                setColor1Input={setColor1Input}
                setColor2Input={setColor2Input}
                applyPrimaryColor={applyPrimaryColor}
                applySecondaryColor={applySecondaryColor}
                commitColor={commitColor}
                feedbackClass={feedbackClass}
                fieldFeedbackClass={fieldFeedbackClass}
                palettesApi={colorPalettes}
                collapsed={isSectionCollapsed("palette")}
                onToggle={() => toggleSection("palette")}
              />
            </div>
          )}

          {showDesktopSection("history") && (
            <div
              id="pf-panel-history"
              className="pf-panel-page"
              role="tabpanel"
              aria-labelledby="pf-panel-tab-history"
            >
              <HistorySection
                undoN={undoN}
                redoN={redoN}
                onUndo={handleUndo}
                onRedo={handleRedo}
                collapsed={isSectionCollapsed("history")}
                onToggle={() => toggleSection("history")}
              />
            </div>
          )}
        </div>
      </div>

      <StatusBar
        docW={docW}
        docH={docH}
        zoom={zoom}
        activeLayer={activeLayer}
        toolMeta={toolMeta}
        isDirty={isDirty}
        lastSavedAt={lastSavedAt}
        clipboardStatus={clipboardStatus}
        compatibilityMessage={compatibilityMessage}
      />

      {/* ── Toast ── */}
      {toast && (
        <div
          className={`pf-toast ${toast.tone || "info"}`}
          role="status"
          aria-live={toast.tone === "error" ? "assertive" : "polite"}
        >
          {toast.message}
        </div>
      )}

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}

      <ExportModal
        open={exportOpen}
        initialOptions={prefs.docPrefs.lastExport}
        selectionAvailable={!!selectionMask}
        onClose={() => setExportOpen(false)}
        onExport={exportWithOptions}
        describeSvg={describeSvgExport}
      />

      <CommandPalette
        open={commandOpen}
        commands={commandItems}
        onClose={() => setCommandOpen(false)}
      />

      <HistoryPanel
        open={historyOpen}
        undoN={undoN}
        redoN={redoN}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onClose={() => setHistoryOpen(false)}
      />

      <AdjustModal
        open={!!adjustModal}
        kind={adjustModal?.kind}
        sourceImageData={adjustModal?.sourceImageData}
        selection={adjustModal?.selection}
        onCancel={() => setAdjustModal(null)}
        onCommit={commitModalAdjustment}
      />

      <SelectionSizeModal
        kind={selectionSize}
        onCancel={() => setSelectionSize(null)}
        onApply={(kind, amount) => { setSelectionSize(null); reshapeSelection(kind, amount); }}
      />

      <NewDocumentModal
        open={modal === "new-document"}
        docForm={docForm}
        setDocForm={setDocForm}
        recentDocPresets={recentDocPresets}
        fieldFeedbackClass={fieldFeedbackClass}
        feedbackClass={feedbackClass}
        closeModal={() => setModal(null)}
        applyNewDocument={applyNewDocument}
      />

      <ResizeDocumentModal
        open={modal === "resize-document"}
        resizeForm={resizeForm}
        setResizeForm={setResizeForm}
        feedbackClass={feedbackClass}
        closeModal={() => setModal(null)}
        applyResizeCanvas={applyResizeCanvas}
      />

      {aiModal === "generate" && (
        <AIGenerateModal
          onClose={() => setAiModal(null)}
          onOpenSettings={() => setAiModal("settings")}
          onResult={handleAIResult}
        />
      )}

      {aiModal === "settings" && (
        <AISettingsModal
          onClose={() => setAiModal(null)}
          onSaved={() => {}}
        />
      )}
    </div>
  );
}
