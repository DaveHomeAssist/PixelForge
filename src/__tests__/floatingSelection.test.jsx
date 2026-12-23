import { act, renderHook } from "@testing-library/react";
import { useCallback, useRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import useAutosaveRecovery from "../hooks/useAutosaveRecovery.js";
import useCanvasInteractions from "../hooks/useCanvasInteractions.js";
import useHistory from "../hooks/useHistory.js";
import { clearSelectionPixels, readSelectionImageData } from "../clipboard.js";
import { selectionRect, withFloatingDropped } from "../marquee.js";
import { makeCanvas } from "../utils.js";
import { buildDraftPayload } from "../serialization.js";

vi.mock("../autosave.js", () => ({
  writeAutosave: vi.fn(async () => {}),
  readAutosave: vi.fn(async () => undefined),
  deleteAutosave: vi.fn(async () => {}),
}));

vi.mock("../serialization.js", async (importOriginal) => ({
  ...await importOriginal(),
  buildDraftPayload: vi.fn(async () => ({ layers: [] })),
}));

// A clear 60x20 layer with a red 10x10 square at 0,0.
function makeDoc() {
  const canvas = makeCanvas(60, 20);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ff0000";
  ctx.fillRect(0, 0, 10, 10);
  const layer = {
    id: "photo", name: "Photo", type: "raster", visible: true, opacity: 1, blend: "source-over",
    locked: false, contentHint: "edited", ox: 0, oy: 0, canvas,
  };
  return { layers: { photo: layer }, order: ["photo"] };
}

const SQUARE = { x: 0, y: 0, w: 10, h: 10 };
const alphaAt = (editorDoc, x, y = 5) => editorDoc.layers.photo.canvas.getContext("2d").getImageData(x, y, 1, 1).data[3];

// The editor's wiring in small: the document, the selection and the history.
function useEditor() {
  const docRef = useRef(null);
  if (docRef.current === null) docRef.current = makeDoc();
  const selectionRef = useRef({ layerId: "photo", rect: SQUARE, floating: null });
  const [selection, setSelection] = useState({ layerId: "photo", rect: SQUARE, floating: null });
  const [dirtyCount, setDirtyCount] = useState(0);
  const setSelectionMask = useCallback((next) => { selectionRef.current = next; setSelection(next); }, []);
  const markDirty = useCallback(() => setDirtyCount(n => n + 1), []);
  const noop = useCallback(() => {}, []);
  const history = useHistory({
    docRef, docW: 60, docH: 20, activeId: "photo", selectedShape: null,
    setDocW: noop, setDocH: noop, setActiveId: noop, setSelectedShape: noop, setResizeForm: noop,
    syncEditor: noop, markDirty, selectionRef, setSelectionMask,
  });
  const lift = (ox) => {
    const layer = docRef.current.layers.photo;
    const current = selectionRef.current;
    const before = history.capturePatchSnapshot(["photo"], true);
    const imageData = readSelectionImageData(layer, current);
    clearSelectionPixels(layer, current);
    setSelectionMask({ ...current, floating: { imageData, ox, oy: 0, before } });
  };
  return { ...history, docRef, selection, selectionRef, setSelectionMask, dirtyCount, lift };
}

beforeEach(() => {
  // The test canvas ignores drawImage. This is the plain copy the browser does.
  vi.spyOn(CanvasRenderingContext2D.prototype, "drawImage").mockImplementation(function drawImage(source, dx, dy) {
    const from = source.getContext("2d").getImageData(0, 0, source.width, source.height);
    const to = this.getImageData(dx, dy, source.width, source.height);
    for (let i = 0; i < from.data.length; i += 4) {
      if (from.data[i + 3]) to.data.set(from.data.subarray(i, i + 4), i);
    }
    this.putImageData(to, dx, dy);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("withFloatingDropped", () => {
  it("puts lifted pixels where they are on screen without touching the document", () => {
    const { result } = renderHook(() => useEditor());
    act(() => result.current.lift(30));
    const live = result.current.docRef.current;
    const written = withFloatingDropped(live, result.current.selectionRef.current);
    expect([alphaAt(written, 5), alphaAt(written, 35)]).toEqual([0, 255]);
    expect([alphaAt(live, 5), alphaAt(live, 35)]).toEqual([0, 0]);
    expect(result.current.selection.floating.ox).toBe(30);
  });

  it("returns the document itself when nothing is lifted", () => {
    const editorDoc = makeDoc();
    expect(withFloatingDropped(editorDoc, null)).toBe(editorDoc);
    expect(withFloatingDropped(editorDoc, { layerId: "photo", rect: SQUARE, floating: null })).toBe(editorDoc);
    expect(withFloatingDropped(editorDoc, { layerId: "gone", rect: SQUARE, floating: { ox: 1, oy: 1 } })).toBe(editorDoc);
  });
});

describe("undo around a moved selection", () => {
  it("takes back a move that has not been dropped, and redo brings it back", () => {
    const { result } = renderHook(() => useEditor());
    act(() => result.current.lift(30));
    act(() => { result.current.doUndo(); });
    expect([alphaAt(result.current.docRef.current, 5), alphaAt(result.current.docRef.current, 35)]).toEqual([255, 0]);
    expect(result.current.selection).toMatchObject({ rect: SQUARE, floating: null });
    act(() => { result.current.doRedo(); });
    expect([alphaAt(result.current.docRef.current, 5), alphaAt(result.current.docRef.current, 35)]).toEqual([0, 255]);
  });

  it("restores the original pixels after the move was dropped", () => {
    const { result } = renderHook(() => useEditor());
    act(() => result.current.lift(30));
    act(() => { result.current.settleFloating(); });
    expect(result.current.selection).toMatchObject({ rect: { ...SQUARE, x: 30 }, floating: null });
    expect(result.current.undoN).toBe(1);
    act(() => { result.current.doUndo(); });
    expect([alphaAt(result.current.docRef.current, 5), alphaAt(result.current.docRef.current, 35)]).toEqual([255, 0]);
  });

  it("drops the pixels before another edit, so no undo step holds the gap", () => {
    const { result } = renderHook(() => useEditor());
    act(() => result.current.lift(30));
    act(() => {
      const before = result.current.capturePatchSnapshot(["photo"], true);
      result.current.docRef.current.layers.photo.opacity = 0.5;
      result.current.commitPatchHistory(before, ["photo"]);
    });
    expect(result.current.undoN).toBe(2);
    act(() => { result.current.doUndo(); });
    expect(result.current.docRef.current.layers.photo.opacity).toBe(1);
    expect([alphaAt(result.current.docRef.current, 5), alphaAt(result.current.docRef.current, 35)]).toEqual([0, 255]);
    act(() => { result.current.doUndo(); });
    expect([alphaAt(result.current.docRef.current, 5), alphaAt(result.current.docRef.current, 35)]).toEqual([255, 0]);
  });
});

describe("autosave in the middle of a move", () => {
  it("writes the moved pixels and leaves the move running", async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => {
      const editor = useEditor();
      useAutosaveRecovery({
        isDirty: true, docVersion: editor.dirtyCount, docW: 60, docH: 20, activeId: "photo", selectedShape: null,
        docRef: editor.docRef, selectionRef: editor.selectionRef, flash: vi.fn(),
      });
      return editor;
    });
    act(() => result.current.lift(30));
    await act(async () => { vi.advanceTimersByTime(900); });
    const written = buildDraftPayload.mock.calls.at(-1)[0];
    expect([alphaAt(written, 5), alphaAt(written, 35)]).toEqual([0, 255]);
    expect(result.current.selection.floating.ox).toBe(30);
  });
});

describe("dragging a selection", () => {
  const pointer = (x, y) => ({ preventDefault() {}, button: 0, clientX: x, clientY: y });

  function useDrag() {
    const editor = useEditor();
    const tsRef = useRef({ down: false, scrX: 0, scrY: 0 });
    const cvRef = useRef(null);
    if (cvRef.current === null) cvRef.current = makeCanvas(60, 20);
    const noop = useCallback(() => {}, []);
    const handlers = useCanvasInteractions({
      cvRef, vpRef: useRef(null), tsRef, spaceRef: useRef(false), panningRef: useRef(false), panStateRef: useRef({}),
      docRef: editor.docRef, activeId: "photo", selectedShape: null, tool: "marquee", workspace: {}, zoom: 1,
      pan: { x: 0, y: 0 }, brushSize: 8, brushOpacity: 1, color1: "#000000", color2: "#000000",
      getLayer: id => editor.docRef.current.layers[id], findShapeRecord: () => null, clearSelection: noop,
      canEditLayer: () => true, capturePatchSnapshot: editor.capturePatchSnapshot,
      commitPatchHistory: editor.commitPatchHistory, pushHistory: editor.pushHistory, syncEditor: noop,
      setSelectedShape: noop, setColor1: noop, setPan: noop, setZoom: noop, bump: noop, flash: noop, triggerFeedback: noop,
      selectionMask: editor.selection, selectionRef: editor.selectionRef,
      setSelectionMask: editor.setSelectionMask, settleFloating: editor.settleFloating,
    });
    return { ...editor, ...handlers };
  }

  it("keeps the pixels when two moves arrive before the screen updates", () => {
    const { result } = renderHook(() => useDrag());
    act(() => result.current.onDown(pointer(5, 5)));
    act(() => {
      result.current.onMove(pointer(15, 5));
      result.current.onMove(pointer(35, 5));
    });
    act(() => result.current.onUp());
    expect([alphaAt(result.current.docRef.current, 5), alphaAt(result.current.docRef.current, 35)]).toEqual([0, 255]);
  });

  it("continues from an arrow key move and undoes both as one step", () => {
    const { result } = renderHook(() => useDrag());
    act(() => result.current.lift(20));
    expect(selectionRect(result.current.selection).x).toBe(20);
    act(() => result.current.onDown(pointer(25, 5)));
    act(() => result.current.onMove(pointer(40, 5)));
    act(() => result.current.onUp());
    expect([alphaAt(result.current.docRef.current, 25), alphaAt(result.current.docRef.current, 40)]).toEqual([0, 255]);
    expect(result.current.undoN).toBe(1);
    act(() => { result.current.doUndo(); });
    expect([alphaAt(result.current.docRef.current, 5), alphaAt(result.current.docRef.current, 40)]).toEqual([255, 0]);
  });

  it("drops the old move when a new selection starts, and that can be undone", () => {
    const { result } = renderHook(() => useDrag());
    act(() => result.current.lift(20));
    act(() => result.current.onDown(pointer(45, 15)));
    act(() => result.current.onUp());
    expect([alphaAt(result.current.docRef.current, 5), alphaAt(result.current.docRef.current, 25)]).toEqual([0, 255]);
    act(() => { result.current.doUndo(); });
    expect([alphaAt(result.current.docRef.current, 5), alphaAt(result.current.docRef.current, 25)]).toEqual([255, 0]);
  });
});
