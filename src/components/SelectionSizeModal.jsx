import { useRef, useState } from "react";
import useFocusTrap from "../hooks/useFocusTrap.js";
import { MAX_SELECTION_STEP } from "../selection.js";

export const SELECTION_SIZES = {
  feather: { title: "Feather Selection", copy: "Soften the edge, so edits fade out across it.", amount: 8 },
  expand: { title: "Expand Selection", copy: "Grow the selection outward on every side.", amount: 4 },
  contract: { title: "Contract Selection", copy: "Pull the selection inward on every side.", amount: 4 },
};

function SelectionSizeForm({ kind, onApply, onCancel }) {
  const { title, copy, amount } = SELECTION_SIZES[kind];
  const [value, setValue] = useState(String(amount));
  const containerRef = useRef(null);
  useFocusTrap(true, containerRef, { restore: true, autoFocus: true, onEscape: onCancel });
  const pixels = Math.round(Number(value));
  const valid = pixels >= 1 && pixels <= MAX_SELECTION_STEP;

  return (
    <div className="pf-modal-backdrop" onClick={onCancel}>
      <form
        ref={containerRef}
        className="pf-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pf-selection-size-title"
        style={{ maxWidth: 360 }}
        onClick={event => event.stopPropagation()}
        onSubmit={event => { event.preventDefault(); if (valid) onApply(kind, pixels); }}
      >
        <div className="pf-modal-head">
          <div className="pf-modal-title" id="pf-selection-size-title">{title}</div>
          <div className="pf-modal-copy">{copy}</div>
        </div>
        <div className="pf-modal-body">
          <label className="pf-tone-row">
            <span className="pf-tone-label">Pixels</span>
            <input
              className="pf-input"
              type="number"
              min={1}
              max={MAX_SELECTION_STEP}
              value={value}
              onChange={event => setValue(event.target.value)}
              aria-label="Pixels"
            />
          </label>
          <div className="pf-field-help">1 to {MAX_SELECTION_STEP} pixels.</div>
        </div>
        <div className="pf-modal-actions">
          <button className="pf-mbtn" type="button" onClick={onCancel}>Cancel</button>
          <button className="pf-mbtn primary" type="submit" disabled={!valid}>Apply</button>
        </div>
      </form>
    </div>
  );
}

export default function SelectionSizeModal({ kind, onApply, onCancel }) {
  return kind ? <SelectionSizeForm key={kind} kind={kind} onApply={onApply} onCancel={onCancel} /> : null;
}
