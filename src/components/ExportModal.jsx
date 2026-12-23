import { useRef, useState } from "react";
import { EXPORT_FORMATS } from "../constants.js";
import useFocusTrap from "../hooks/useFocusTrap.js";

const PRESET_SCALES = [0.5, 1, 2, 3];
const LAYER_KIND = { raster: "pixels", text: "text" };

function countShapes(count, verb, pluralVerb) {
  return count === 1 ? `1 shape ${verb}` : `${count} shapes ${pluralVerb}`;
}

function SvgExportNote({ report, selectedOnly }) {
  const { shapeCount, leftOut, plain, outside, crossing } = report;
  const area = selectedOnly ? "selected region" : "canvas";
  return (
    <div className="pf-export-note" role="status">
      <p>
        <strong>
          {shapeCount
            ? `${countShapes(shapeCount, "exports", "export")} as real lines and colors.`
            : "No visible shapes to export."}
        </strong>
      </p>
      {leftOut.length > 0 && (
        <p>
          Left out: {leftOut.map(layer => `${layer.name} (${LAYER_KIND[layer.type] || layer.type})`).join(", ")}.
          {" "}SVG carries shapes only, because pixels and text have no line data here. Use PNG for those.
        </p>
      )}
      {plain.length > 0 && <p>Exported without effects, masks or clipping: {plain.join(", ")}.</p>}
      {outside > 0 && <p>{countShapes(outside, "sits", "sit")} outside the {area} and won&apos;t export.</p>}
      {crossing > 0 && <p>{countShapes(crossing, "crosses", "cross")} the edge of the {area} and will export whole.</p>}
      {shapeCount > 0 && <p>A laser draws each outline in its stroke color, so dark strokes come out dim.</p>}
    </div>
  );
}

export default function ExportModal({
  open,
  initialOptions,
  selectionAvailable,
  onClose,
  onExport,
  describeSvg,
}) {
  const [format, setFormat] = useState(initialOptions?.format || "png");
  const [quality, setQuality] = useState(initialOptions?.quality ?? 0.92);
  // A remembered custom scale has no row in the list, so show it as Custom.
  const [scale, setScale] = useState(() => (
    PRESET_SCALES.includes(Number(initialOptions?.scale || 1)) ? initialOptions?.scale || 1 : "custom"
  ));
  const [customScale, setCustomScale] = useState(initialOptions?.scale || 1);
  const [includeBackground, setIncludeBackground] = useState(initialOptions?.includeBackground ?? true);
  const [selectedOnly, setSelectedOnly] = useState(!!initialOptions?.selectedOnly && selectionAvailable);
  const [filename, setFilename] = useState(initialOptions?.filename || "pixelforge-export");

  const containerRef = useRef(null);
  useFocusTrap(open, containerRef, { restore: true, autoFocus: true, onEscape: onClose });

  if (!open) return null;
  const isSvg = format === "svg";
  const regionOnly = selectedOnly && selectionAvailable;
  const svgReport = isSvg ? describeSvg(regionOnly) : null;
  const resolvedScale = scale === "custom" ? Number(customScale) || 1 : Number(scale);
  const submit = () => {
    onExport({
      format,
      quality,
      scale: resolvedScale,
      includeBackground,
      selectedOnly: regionOnly,
      filename: filename.trim() || "pixelforge-export",
    });
  };

  return (
    <div className="pf-modal-backdrop" onClick={onClose}>
      <div
        ref={containerRef}
        className="pf-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pf-export-title"
        style={{ maxWidth: 480 }}
        onClick={e => e.stopPropagation()}
      >
        <div className="pf-modal-head">
          <div className="pf-modal-title" id="pf-export-title">Export</div>
          <button className="pf-icon-btn" type="button" onClick={onClose} aria-label="Close export options">×</button>
        </div>
        <div className="pf-modal-body">
          <div className="pf-export-grid">
            <label>
              <span>Format</span>
              <select className="pf-select" value={format} onChange={e => setFormat(e.target.value)}>
                {EXPORT_FORMATS.map(item => (
                  <option key={item.id} value={item.id}>{item.note ? `${item.label} (${item.note})` : item.label}</option>
                ))}
              </select>
            </label>
            {!isSvg && <label>
              <span>Scale</span>
              <select className="pf-select" value={scale} onChange={e => setScale(e.target.value)}>
                {PRESET_SCALES.map(value => <option key={value} value={value}>{value}x</option>)}
                <option value="custom">Custom</option>
              </select>
            </label>}
            {!isSvg && scale === "custom" && (
              <label>
                <span>Custom Scale</span>
                <input className="pf-input" type="number" min="0.1" max="8" step="0.1" value={customScale} onChange={e => setCustomScale(e.target.value)} />
              </label>
            )}
            {!isSvg && format !== "png" && (
              <label>
                <span>Quality</span>
                <input className="pf-slider" type="range" min="0.2" max="1" step="0.01" value={quality} onChange={e => setQuality(+e.target.value)} />
              </label>
            )}
            <label>
              <span>Filename</span>
              <input className="pf-input" value={filename} onChange={e => setFilename(e.target.value)} />
            </label>
          </div>
          <div className="pf-inline-actions" style={{ marginTop: 14 }}>
            {!isSvg && <label className="pf-checkbox-row"><input type="checkbox" checked={includeBackground} onChange={e => setIncludeBackground(e.target.checked)} /><span>Include Background</span></label>}
            <label className={`pf-checkbox-row ${!selectionAvailable ? "muted" : ""}`}><input type="checkbox" checked={selectedOnly} disabled={!selectionAvailable} onChange={e => setSelectedOnly(e.target.checked)} /><span>Selected Region Only</span></label>
          </div>
          {isSvg && <SvgExportNote report={svgReport} selectedOnly={regionOnly} />}
        </div>
        <div className="pf-modal-actions">
          <button type="button" className="pf-chip-btn" onClick={onClose}>Cancel</button>
          <button type="button" className="pf-chip-btn active" disabled={isSvg && !svgReport.shapeCount} onClick={submit}>Export</button>
        </div>
      </div>
    </div>
  );
}
