import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import {
  formatHex, hslToRgb, hsvToRgb, parseHex, rgbToHsl, rgbToHsv,
} from "../colorOps.js";

const TABS = ["HEX", "RGB", "HSL", "HSV"];
const PANEL_W = 320;
const SV_KEY_STEP = 0.01;
const SV_KEY_BIG_STEP = 0.1;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, Number(value) || 0));
}

function toHex(value) {
  return formatHex(parseHex(value) || { r: 0, g: 0, b: 0 });
}

function fixedPosition(anchorRect) {
  if (!anchorRect || typeof window === "undefined") return { top: 80, left: 20 };
  if (window.innerWidth <= 640) {
    return {
      left: 12,
      right: 12,
      bottom: 12,
      width: "auto",
      maxHeight: "calc(100dvh - 24px)",
    };
  }
  const top = Math.max(12, Math.min(window.innerHeight - 420, anchorRect.bottom + 8));
  return {
    top,
    maxHeight: `calc(100dvh - ${top + 12}px)`,
    left: Math.max(12, Math.min(window.innerWidth - PANEL_W - 12, anchorRect.left)),
    width: PANEL_W,
  };
}

function numberInput(label, value, min, max, onChange) {
  return (
    <label className="pf-color-picker-field" key={label}>
      <span>{label}</span>
      <input
        className="pf-input"
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={event => onChange(Number(event.target.value))}
        aria-label={label}
      />
    </label>
  );
}

export default function ColorPickerPopover({
  open,
  value,
  anchorRect,
  onChange,
  onClose,
  palettesApi,
}) {
  const [tab, setTab] = useState("HEX");
  const [paletteName, setPaletteName] = useState("My palette");
  const hex = toHex(value);
  const rgb = parseHex(hex);
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  // Gray and black have no hue of their own in a hex value. Keep the one that was
  // picked, or the hue slider would jump back to red and do nothing.
  const [own, setOwn] = useState(null);
  const read = rgbToHsv(rgb.r, rgb.g, rgb.b);
  const isGray = read.s === 0 || read.v === 0;
  const hsv = own?.hex === hex ? own.hsv : { ...read, h: isGray && own ? own.hsv.h : read.h };
  const hslHue = hsl.s === 0 ? hsv.h : hsl.h;
  // Half typed hex values stay in the field until they are a whole color.
  const [hexDraft, setHexDraft] = useState(null);
  const [changed, setChanged] = useState(false);
  const panelRef = useRef(null);
  const style = useMemo(() => fixedPosition(anchorRect), [anchorRect]);

  const close = useCallback(() => {
    // A short hex value that was typed but not left yet still counts.
    const typed = hexDraft === null ? null : parseHex(hexDraft);
    const current = toHex(value);
    const last = typed ? formatHex(typed) : current;
    if (last !== current) onChange?.(last);
    if (changed || last !== current) palettesApi?.addRecent?.(last);
    setOwn(null);
    setHexDraft(null);
    setChanged(false);
    onClose?.();
  }, [changed, hexDraft, onChange, onClose, palettesApi, value]);

  useEffect(() => {
    if (!open) return undefined;
    // Both listen on the way down, so the picker finishes its edit before the
    // canvas reacts to the press, and Escape closes only the picker.
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        close();
      } else if ((event.ctrlKey || event.metaKey) && ["z", "y"].includes(event.key.toLowerCase())) {
        close();
      }
    };
    const onPointerDown = (event) => {
      if (!event.target.closest?.("[data-color-picker-popover]")) close();
    };
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [close, open]);

  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    const panel = panelRef.current;
    panel?.focus({ preventScroll: true });
    return () => {
      const now = document.activeElement;
      if (opener?.isConnected && (now === document.body || panel?.contains(now))) opener.focus?.({ preventScroll: true });
    };
  }, [open]);

  const commit = (nextRgb, nextHsv = null) => {
    if (!nextRgb) return;
    const nextHex = formatHex(nextRgb);
    const plain = rgbToHsv(nextRgb.r, nextRgb.g, nextRgb.b);
    setOwn({ hex: nextHex, hsv: nextHsv || { ...plain, h: plain.s === 0 || plain.v === 0 ? hsv.h : plain.h } });
    setChanged(true);
    onChange?.(nextHex);
  };

  const commitHsv = (nextS, nextV, nextH = hsv.h) => {
    const next = { h: nextH, s: clamp(nextS, 0, 1), v: clamp(nextV, 0, 1) };
    commit(hsvToRgb(next.h, next.s, next.v), next);
  };

  const commitHex = (text) => {
    const parsed = parseHex(text);
    if (parsed) commit(parsed);
  };

  const pickSaturationValue = (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    commitHsv((event.clientX - rect.left) / rect.width, 1 - (event.clientY - rect.top) / rect.height);
  };

  const handleSaturationValueKeyDown = (event) => {
    const step = event.shiftKey ? SV_KEY_BIG_STEP : SV_KEY_STEP;
    let nextS = hsv.s;
    let nextV = hsv.v;

    if (event.key === "ArrowLeft") nextS -= step;
    else if (event.key === "ArrowRight") nextS += step;
    else if (event.key === "ArrowDown") nextV -= step;
    else if (event.key === "ArrowUp") nextV += step;
    else if (event.key === "Home") nextS = 0;
    else if (event.key === "End") nextS = 1;
    else if (event.key === "PageDown") nextV -= SV_KEY_BIG_STEP;
    else if (event.key === "PageUp") nextV += SV_KEY_BIG_STEP;
    else return;

    event.preventDefault();
    commitHsv(nextS, nextV);
  };

  const tabFields = {
    RGB: [
      ["Red", rgb.r, 0, 255, next => commit({ ...rgb, r: clamp(next, 0, 255) })],
      ["Green", rgb.g, 0, 255, next => commit({ ...rgb, g: clamp(next, 0, 255) })],
      ["Blue", rgb.b, 0, 255, next => commit({ ...rgb, b: clamp(next, 0, 255) })],
    ],
    HSL: [
      ["HSL hue", Math.round(hslHue), 0, 359, next => (hsl.s === 0 ? commitHsv(hsv.s, hsv.v, clamp(next, 0, 359)) : commit(hslToRgb(next, hsl.s, hsl.l)))],
      ["HSL saturation", Math.round(hsl.s * 100), 0, 100, next => commit(hslToRgb(hslHue, clamp(next, 0, 100) / 100, hsl.l))],
      ["HSL lightness", Math.round(hsl.l * 100), 0, 100, next => commit(hslToRgb(hslHue, hsl.s, clamp(next, 0, 100) / 100))],
    ],
    HSV: [
      ["HSV hue", Math.round(hsv.h), 0, 359, next => commitHsv(hsv.s, hsv.v, clamp(next, 0, 359))],
      ["HSV saturation", Math.round(hsv.s * 100), 0, 100, next => commitHsv(clamp(next, 0, 100) / 100, hsv.v)],
      ["HSV value", Math.round(hsv.v * 100), 0, 100, next => commitHsv(hsv.s, clamp(next, 0, 100) / 100)],
    ],
  };

  if (!open) return null;

  // The side panel blurs what is behind it, which would trap a fixed box inside
  // it. The picker hangs off the editor itself, where the theme still reaches it.
  return createPortal(
    <div
      ref={panelRef}
      tabIndex={-1}
      data-color-picker-popover
      className="pf-color-picker-popover"
      role="dialog"
      aria-label="Color picker"
      style={style}
      onBlur={event => {
        // Tab past the last control leaves the picker, so it closes.
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close();
      }}
      onKeyDown={event => {
        // Letters, arrows and Delete belong to the picker while it has focus.
        if (!event.ctrlKey && !event.metaKey) event.stopPropagation();
      }}
    >
      <div className="pf-color-picker-tabs" role="tablist" aria-label="Color format">
        {TABS.map(name => (
          <button
            key={name}
            className={`pf-chip-btn ${tab === name ? "active" : ""}`}
            type="button"
            role="tab"
            aria-selected={tab === name}
            onClick={() => setTab(name)}
          >
            {name}
          </button>
        ))}
      </div>

      <div className="pf-color-picker-body">
        <div
          className="pf-color-picker-sv"
          aria-label={`Saturation ${Math.round(hsv.s * 100)} percent, value ${Math.round(hsv.v * 100)} percent. Use arrow keys to adjust.`}
          role="application"
          tabIndex={0}
          style={{
            background: `linear-gradient(to top, #000, rgba(0,0,0,0)), linear-gradient(to right, #fff, ${formatHex(hsvToRgb(hsv.h, 1, 1))})`,
          }}
          onKeyDown={handleSaturationValueKeyDown}
          onPointerDown={event => {
            event.currentTarget.setPointerCapture?.(event.pointerId);
            pickSaturationValue(event);
          }}
          onPointerMove={event => {
            if (event.buttons & 1) pickSaturationValue(event);
          }}
        >
          <span className="pf-color-picker-dot" aria-hidden="true" style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%`, background: hex }} />
        </div>
        <label className="pf-color-picker-field">
          <span>Hue</span>
          <input
            className="pf-slider pf-color-picker-hue"
            type="range"
            min={0}
            max={359}
            value={Math.round(hsv.h)}
            aria-label="Hue"
            onChange={event => commitHsv(hsv.s, hsv.v, Number(event.target.value))}
          />
        </label>

        <div className="pf-color-picker-tab-body">
          {tab === "HEX" ? (
            <label className="pf-color-picker-field">
              <span>HEX</span>
              <input
                className="pf-input"
                value={hexDraft ?? hex}
                spellCheck={false}
                aria-label="HEX value"
                onChange={event => {
                  const text = event.target.value;
                  setHexDraft(text);
                  if (text.trim().replace(/^#/, "").length === 6) commitHex(text);
                }}
                onBlur={() => {
                  if (hexDraft !== null) commitHex(hexDraft);
                  setHexDraft(null);
                }}
                onKeyDown={event => { if (event.key === "Enter") event.currentTarget.blur(); }}
              />
            </label>
          ) : (
            <div className="pf-mini-grid">
              {tabFields[tab].map(field => numberInput(...field))}
            </div>
          )}
        </div>

        {((palettesApi?.recents?.length || 0) > 0 || (palettesApi?.palettes?.length || 0) > 0) && (
          <div className="pf-color-picker-palettes">
            {!!palettesApi?.recents?.length && (
              <div className="pf-recent-row">
                {palettesApi.recents.map(color => (
                  <button
                    key={color}
                    className="pf-chip-btn swatch"
                    style={{ color }}
                    type="button"
                    aria-label={`Recent ${color}`}
                    onClick={() => commit(parseHex(color))}
                  />
                ))}
              </div>
            )}
            {palettesApi?.palettes?.map(palette => (
              <div className="pf-color-picker-palette" key={palette.id}>
                <div className="pf-color-picker-palette-head">
                  <span className="pf-field-help">{palette.name}</span>
                  {!palette.builtin && palettesApi.deletePalette && (
                    <button
                      className="pf-chip-btn"
                      type="button"
                      aria-label={`Delete palette ${palette.name}`}
                      title={`Delete palette ${palette.name}`}
                      onClick={() => palettesApi.deletePalette(palette.id)}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>
                <div className="pf-recent-row">
                  {palette.colors.map(color => (
                    <button
                      key={`${palette.id}-${color}`}
                      className="pf-chip-btn swatch"
                      style={{ color }}
                      type="button"
                      aria-label={`${palette.name} ${color}`}
                      onClick={() => commit(parseHex(color))}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="pf-color-picker-save">
          <input
            className="pf-input"
            value={paletteName}
            onChange={event => setPaletteName(event.target.value)}
            aria-label="Palette name"
          />
          <button
            className="pf-chip-btn"
            type="button"
            title="Add this color to the palette with this name"
            onClick={() => palettesApi?.savePalette?.(paletteName, [hex])}
          >
            Save color
          </button>
        </div>
      </div>
    </div>,
    document.querySelector(".pf") || document.body,
  );
}
