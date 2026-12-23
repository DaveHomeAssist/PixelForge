import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_PREFS, DEFAULT_PRIMARY, DEFAULT_SECONDARY, DEFAULT_W, DEFAULT_H, DEFAULT_BG,
  PREFS_KEY, RECENT_COLORS_LIMIT, RECENT_SIZES_LIMIT,
} from "../constants.js";
import { mergePrefs, normalizePanelTab, pushRecentValue } from "../utils.js";
import { BRUSH_PRESETS } from "../brushes.js";

const VALID_PRESET_IDS = new Set(BRUSH_PRESETS.map(p => p.id));

const COLOR_SETTLE_MS = 300;

function loadPrefs() {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return { prefs: DEFAULT_PREFS, loadedFromStorage: false };
    const stored = JSON.parse(raw);
    // Left over from the preview flags, which are gone. Nothing reads them.
    delete stored?.uiPrefs?.tier2Flags;
    return { prefs: mergePrefs(DEFAULT_PREFS, stored), loadedFromStorage: true };
  } catch {
    window.localStorage.removeItem(PREFS_KEY);
    return { prefs: DEFAULT_PREFS, loadedFromStorage: false };
  }
}

function persistPrefs(prefs) {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage failures; local preferences are optional.
  }
}

export default function useEditorPrefs({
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
  setBucketTolerance = () => {},
  setColor1,
  setColor2,
  setDocForm,
  setResizeForm,
  setMobilePanelTab,
}) {
  const [{ prefs, loadedFromStorage }, setPrefsState] = useState(loadPrefs);
  const hydratedRef = useRef(false);
  const latestPrefsRef = useRef(prefs);
  const loadedFromStorageRef = useRef(loadedFromStorage);
  const setPrefs = useCallback((updater) => {
    setPrefsState((state) => {
      const nextPrefs = typeof updater === "function" ? updater(state.prefs) : updater;
      return { ...state, prefs: nextPrefs };
    });
  }, []);

  const updatePrefs = useCallback((updater) => {
    setPrefs(prev => {
      const next = updater(prev);
      latestPrefsRef.current = next;
      return next;
    });
  }, [setPrefs]);

  // Hydrate editor state from stored prefs on mount
  useEffect(() => {
    const p = latestPrefsRef.current;
    setBrushSize(p.toolPrefs.brushSize || 10);
    setBrushOpacity(p.toolPrefs.brushOpacity ?? 1);
    if (setBrushPreset) {
      const storedPreset = p.toolPrefs.brushPreset;
      setBrushPreset(VALID_PRESET_IDS.has(storedPreset) ? storedPreset : "soft");
    }
    setStrokeW(p.toolPrefs.strokeWidth || 2);
    setFillOn(p.toolPrefs.fillOn ?? true);
    setStrokeOn(p.toolPrefs.strokeOn ?? true);
    setBucketTolerance(p.toolPrefs.bucketTolerance ?? 16);
    setColor1(p.toolPrefs.recentColors?.[0] || DEFAULT_PRIMARY);
    setColor2(p.toolPrefs.recentColors?.[1] || DEFAULT_SECONDARY);
    setDocForm(p.docPrefs.lastNewDoc || { width: DEFAULT_W, height: DEFAULT_H, background: DEFAULT_BG });
    setResizeForm(prev => ({
      ...prev,
      anchor: p.docPrefs.lastResizeAnchor || "center",
    }));
    setMobilePanelTab(normalizePanelTab(p.uiPrefs.mobileTab));
    hydratedRef.current = true;
  }, [
    setBrushOpacity,
    setBrushPreset,
    setBrushSize,
    setColor1,
    setColor2,
    setDocForm,
    setFillOn,
    setMobilePanelTab,
    setResizeForm,
    setStrokeOn,
    setBucketTolerance,
    setStrokeW,
  ]);

  // Persist prefs state to localStorage whenever it changes
  useEffect(() => {
    if (!hydratedRef.current) return;
    persistPrefs(prefs);
  }, [prefs]);

  // Sync editor values back to prefs — derived computation, not setState in effect.
  // Uses a ref to track previous values and only calls updatePrefs when needed.
  // On the first run after hydration, seed prevSyncRef from the *loaded* prefs
  // rather than the incoming props so that the parent's pre-hydration values
  // don't immediately clobber what we just loaded from storage.
  const prevSyncRef = useRef(null);
  useEffect(() => {
    if (!hydratedRef.current) return;
    if (prevSyncRef.current === null) {
      // If prefs came from storage, seed from loaded values and skip this run
      // so the parent has a chance to reconcile its state via the setters we
      // just invoked. If no stored prefs, treat incoming props as truth and
      // persist them immediately.
      if (loadedFromStorageRef.current) {
        const loaded = latestPrefsRef.current;
        const loadedBrushSize = loaded.toolPrefs.brushSize ?? brushSize;
        prevSyncRef.current = {
          brushSize: loadedBrushSize,
          brushOpacity: loaded.toolPrefs.brushOpacity ?? brushOpacity,
          strokeW: loaded.toolPrefs.strokeWidth ?? strokeW,
          fillOn: loaded.toolPrefs.fillOn ?? fillOn,
          strokeOn: loaded.toolPrefs.strokeOn ?? strokeOn,
          bucketTolerance: loaded.toolPrefs.bucketTolerance ?? bucketTolerance,
          tool,
          mobilePanelTab: normalizePanelTab(loaded.uiPrefs.mobileTab ?? mobilePanelTab),
          brushSizeTool: loadedBrushSize,
        };
        return;
      }
      prevSyncRef.current = {};
    }
    const prev = prevSyncRef.current;
    const changed =
      prev.brushSize !== brushSize ||
      prev.brushOpacity !== brushOpacity ||
      prev.brushPreset !== brushPreset ||
      prev.strokeW !== strokeW ||
      prev.fillOn !== fillOn ||
      prev.strokeOn !== strokeOn ||
      prev.bucketTolerance !== bucketTolerance ||
      prev.tool !== tool ||
      prev.brushSizeTool !== (["brush", "eraser"].includes(tool) ? brushSize : prev.brushSizeTool) ||
      prev.mobilePanelTab !== mobilePanelTab;

    if (!changed) return;

    prevSyncRef.current = { brushSize, brushOpacity, brushPreset, strokeW, fillOn, strokeOn, bucketTolerance, tool, mobilePanelTab, brushSizeTool: brushSize };

    updatePrefs(current => {
      let next = current;
      // Tool prefs
      if (
        current.toolPrefs.brushSize !== brushSize ||
        current.toolPrefs.brushOpacity !== brushOpacity ||
        current.toolPrefs.brushPreset !== brushPreset ||
        current.toolPrefs.strokeWidth !== strokeW ||
        current.toolPrefs.fillOn !== fillOn ||
        current.toolPrefs.strokeOn !== strokeOn ||
        current.toolPrefs.bucketTolerance !== bucketTolerance
      ) {
        next = mergePrefs(next, {
          toolPrefs: { brushSize, brushOpacity, brushPreset, strokeWidth: strokeW, fillOn, strokeOn, bucketTolerance },
        });
      }
      // Recent brush sizes (only when brush/eraser active)
      if (["brush", "eraser"].includes(tool)) {
        const nextRecentSizes = pushRecentValue(current.toolPrefs.recentBrushSizes, brushSize, RECENT_SIZES_LIMIT);
        if (JSON.stringify(current.toolPrefs.recentBrushSizes) !== JSON.stringify(nextRecentSizes)) {
          next = mergePrefs(next, { toolPrefs: { recentBrushSizes: nextRecentSizes } });
        }
      }
      // Mobile tab
      const nextPanelTab = normalizePanelTab(mobilePanelTab);
      if (current.uiPrefs.mobileTab !== nextPanelTab) {
        next = mergePrefs(next, { uiPrefs: { mobileTab: nextPanelTab } });
      }
      return next;
    });
  }, [brushOpacity, brushPreset, brushSize, bucketTolerance, fillOn, mobilePanelTab, strokeOn, strokeW, tool, updatePrefs]);

  // Colors wait until they stop changing, so dragging in a picker adds the color
  // it ends on and not every one on the way. The first two are the wells on the
  // next visit: primary first, then secondary.
  const seenColorsRef = useRef(null);
  useEffect(() => {
    if (!hydratedRef.current) return undefined;
    const colors = `${color1} ${color2}`;
    if (seenColorsRef.current === null && loadedFromStorageRef.current) {
      const [first, second] = latestPrefsRef.current.toolPrefs.recentColors || [];
      seenColorsRef.current = `${first ?? color1} ${second ?? color2}`;
      return undefined;
    }
    if (seenColorsRef.current === colors) return undefined;
    const timer = setTimeout(() => {
      seenColorsRef.current = colors;
      updatePrefs(current => mergePrefs(current, {
        toolPrefs: {
          recentColors: pushRecentValue(
            pushRecentValue(current.toolPrefs.recentColors, color2, RECENT_COLORS_LIMIT),
            color1,
            RECENT_COLORS_LIMIT,
          ),
        },
      }));
    }, COLOR_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [color1, color2, updatePrefs]);

  return {
    prefs,
    updatePrefs,
  };
}
