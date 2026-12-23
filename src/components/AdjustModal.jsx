import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { applyImageEffectAsync, MAX_BLUR } from "../imageEffects.js";
import useFocusTrap from "../hooks/useFocusTrap.js";
import { coverageAt, keepInsideSelection } from "../selection.js";
import { DEFAULT_CURVES, DEFAULT_LEVELS, toneHistograms } from "../tone.js";
import { CurvesControls, LevelsControls } from "./ToneControls.jsx";

export const ADJUSTMENT_CONFIGS = {
  brightness: { title: "Brightness", min: -255, max: 255, step: 1, defaultAmount: 0 },
  contrast: { title: "Contrast", min: -100, max: 100, step: 1, defaultAmount: 0 },
  hue: { title: "Hue", min: -180, max: 180, step: 1, defaultAmount: 0 },
  saturation: { title: "Saturation", min: -100, max: 100, step: 1, defaultAmount: 0 },
  lightness: { title: "Lightness", min: -100, max: 100, step: 1, defaultAmount: 0 },
  threshold: { title: "Threshold", min: 0, max: 255, step: 1, defaultAmount: 128 },
  posterize: { title: "Posterize", min: 2, max: 16, step: 1, defaultAmount: 4 },
  gaussianBlur: { title: "Gaussian Blur", min: 0, max: MAX_BLUR, step: 0.5, defaultAmount: 2 },
  motionBlur: { title: "Motion Blur", min: 1, max: 64, step: 1, defaultAmount: 8 },
  noise: { title: "Noise", min: 0, max: 100, step: 1, defaultAmount: 16 },
};

// These have controls of their own in place of one Amount slider.
export const TONE_CONFIGS = {
  levels: { title: "Levels", Controls: LevelsControls, defaultAmount: DEFAULT_LEVELS },
  curves: { title: "Curves", Controls: CurvesControls, defaultAmount: DEFAULT_CURVES },
};

function requestFrame(callback) {
  if (typeof requestAnimationFrame === "function") return requestAnimationFrame(callback);
  return window.setTimeout(callback, 16);
}

function cancelFrame(id) {
  if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(id);
  else window.clearTimeout(id);
}

export default function AdjustModal({
  kind,
  open,
  sourceImageData,
  selection = null,
  onCancel,
  onCommit,
}) {
  const config = TONE_CONFIGS[kind] || ADJUSTMENT_CONFIGS[kind] || ADJUSTMENT_CONFIGS.brightness;
  const [amountState, setAmountState] = useState({ kind: null, sourceImageData: null, amount: 0 });
  const amount = open && amountState.kind === kind && amountState.sourceImageData === sourceImageData
    ? amountState.amount
    : config.defaultAmount;
  const { Controls } = config;
  const histograms = useMemo(() => (open && Controls && sourceImageData
    ? toneHistograms(sourceImageData, selection ? (x, y) => coverageAt(selection, x, y) > 0 : null)
    : null), [Controls, open, selection, sourceImageData]);
  const setAmount = (next) => setAmountState({ kind, sourceImageData, amount: next });
  // The preview and the result both go through here, so they can't differ.
  const runEffect = useCallback((nextAmount, signal) => (
    applyImageEffectAsync(sourceImageData, kind, nextAmount, { signal })
      .then(next => (selection ? keepInsideSelection(sourceImageData, next, selection) : next))
  ), [kind, selection, sourceImageData]);
  const canvasRef = useRef(null);
  const previewRef = useRef(null);
  const frameRef = useRef(null);
  const abortRef = useRef(null);
  const containerRef = useRef(null);
  const [committing, setCommitting] = useState(false);

  useFocusTrap(!!open && !!sourceImageData, containerRef, {
    restore: true,
    autoFocus: true,
    onEscape: onCancel,
  });

  const renderPreview = useCallback((nextAmount) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    previewRef.current = null;
    if (frameRef.current) cancelFrame(frameRef.current);
    frameRef.current = requestFrame(() => {
      frameRef.current = null;
      if (!open || !sourceImageData || controller.signal.aborted) return;
      runEffect(nextAmount, controller.signal)
        .then(nextImageData => {
          if (controller.signal.aborted) return;
          previewRef.current = nextImageData;
          const canvas = canvasRef.current;
          if (!canvas) return;
          if (canvas.width !== sourceImageData.width) canvas.width = sourceImageData.width;
          if (canvas.height !== sourceImageData.height) canvas.height = sourceImageData.height;
          canvas.getContext("2d").putImageData(nextImageData, 0, 0);
        })
        .catch(err => {
          if (err?.name !== "AbortError") previewRef.current = null;
        });
    });
  }, [open, runEffect, sourceImageData]);

  useEffect(() => {
    if (!open || !sourceImageData) return undefined;
    renderPreview(amount);
    return () => {
      abortRef.current?.abort();
      if (frameRef.current) {
        cancelFrame(frameRef.current);
        frameRef.current = null;
      }
    };
  }, [amount, open, renderPreview, sourceImageData]);

  const commit = () => {
    if (!sourceImageData) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setCommitting(true);
    runEffect(amount, controller.signal)
      .then(nextImageData => {
        if (!controller.signal.aborted) {
          setCommitting(false);
          onCommit(nextImageData);
        }
      })
      .catch(err => {
        if (err?.name !== "AbortError") setCommitting(false);
      });
  };

  if (!open || !sourceImageData) return null;

  return (
    <div className="pf-modal-backdrop" onClick={onCancel}>
      <div
        ref={containerRef}
        className="pf-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pf-adjust-title"
        style={{ maxWidth: Controls ? 760 : 480 }}
        onClick={e => e.stopPropagation()}
      >
        <div className="pf-modal-head">
          <div className="pf-modal-title" id="pf-adjust-title">{config.title}</div>
        </div>
        <div className={`pf-modal-body ${Controls ? "pf-tone-layout" : ""}`}>
          <canvas
            ref={canvasRef}
            aria-label={`${config.title} preview`}
            className="pf-adjust-preview"
          />
          {Controls ? <Controls key={kind} value={amount} onChange={setAmount} histograms={histograms} /> : <label className="pf-prop-row" style={{ marginTop: 14 }}>
            <span className="pf-prop-label">Amount</span>
            <span className="pf-prop-val">
              <input
                className="pf-slider"
                type="range"
                min={config.min}
                max={config.max}
                step={config.step}
                value={amount}
                onChange={event => setAmount(Number(event.target.value))}
                aria-label="Amount"
              />
            </span>
            <output aria-label="Amount value">{amount}</output>
          </label>}
        </div>
        <div className="pf-modal-actions">
          <button className="pf-mbtn" type="button" onClick={onCancel}>Cancel</button>
          <button className="pf-mbtn primary" type="button" onClick={commit} disabled={committing}>{committing ? "Working" : "OK"}</button>
        </div>
      </div>
    </div>
  );
}
