import { useRef, useState } from "react";
import { DEFAULT_CURVE_POINTS, DEFAULT_LEVELS_CHANNEL, TONE_CHANNELS, curveTable } from "../tone.js";

const GRAB_DISTANCE = 12;

function ToneSlider({ label, min, max, step = 1, value, onChange }) {
  return (
    <label className="pf-tone-row">
      <span className="pf-tone-label">{label}</span>
      <input
        className="pf-slider"
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={event => onChange(Number(event.target.value))}
        aria-label={label}
      />
      <output aria-label={`${label} value`}>{value}</output>
    </label>
  );
}

function ChannelRow({ channel, setChannel, onReset }) {
  return (
    <div className="pf-tone-head">
      <select className="pf-select" value={channel} onChange={event => setChannel(event.target.value)} aria-label="Channel">
        {TONE_CHANNELS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <button className="pf-mbtn" type="button" onClick={onReset}>Reset</button>
    </div>
  );
}

// Drawn on a 0 to 255 square. The square root keeps small counts visible.
function histogramPath(bins) {
  const top = Math.sqrt(Math.max(1, ...bins));
  return `M0 255${Array.from(bins, (count, value) => `L${value} ${(255 - (Math.sqrt(count) / top) * 245).toFixed(1)}`).join("")}L255 255Z`;
}

export function LevelsControls({ value, onChange, histograms }) {
  const [channel, setChannel] = useState("rgb");
  const levels = value[channel];
  const update = (patch) => onChange({ ...value, [channel]: { ...levels, ...patch } });

  return (
    <div className="pf-tone">
      <ChannelRow channel={channel} setChannel={setChannel} onReset={() => onChange({ ...value, [channel]: DEFAULT_LEVELS_CHANNEL })} />
      <svg className="pf-tone-histogram" viewBox="0 0 255 255" preserveAspectRatio="none" role="img" aria-label="Brightness histogram">
        <path className="pf-tone-bins" d={histogramPath(histograms[channel])} />
        <line className="pf-tone-mark" x1={levels.inBlack} x2={levels.inBlack} y1="0" y2="255" />
        <line className="pf-tone-mark" x1={levels.inWhite} x2={levels.inWhite} y1="0" y2="255" />
      </svg>
      <ToneSlider label="Black point" min={0} max={levels.inWhite - 1} value={levels.inBlack} onChange={inBlack => update({ inBlack })} />
      <ToneSlider label="Midtones" min={0.1} max={5} step={0.05} value={levels.gamma} onChange={gamma => update({ gamma })} />
      <ToneSlider label="White point" min={levels.inBlack + 1} max={255} value={levels.inWhite} onChange={inWhite => update({ inWhite })} />
      <ToneSlider label="Output black" min={0} max={255} value={levels.outBlack} onChange={outBlack => update({ outBlack })} />
      <ToneSlider label="Output white" min={0} max={255} value={levels.outWhite} onChange={outWhite => update({ outWhite })} />
    </div>
  );
}

const clampByte = (value) => Math.max(0, Math.min(255, Math.round(value)));

export function CurvesControls({ value, onChange, histograms }) {
  const [channel, setChannel] = useState("rgb");
  const [selected, setSelected] = useState(0);
  const draggingRef = useRef(false);
  const points = value[channel];
  const active = Math.min(selected, points.length - 1);
  const [pointX, pointY] = points[active];
  // A point stays between its neighbors, so the order never changes.
  const lowest = active === 0 ? 0 : points[active - 1][0] + 1;
  const highest = active === points.length - 1 ? 255 : points[active + 1][0] - 1;
  const table = curveTable(points);

  const setPoints = (next) => onChange({ ...value, [channel]: next });
  const movePoint = (x, y) => {
    const next = [Math.max(lowest, Math.min(highest, Math.round(x))), clampByte(y)];
    if (next[0] === pointX && next[1] === pointY) return;
    setPoints(points.map((point, index) => (index === active ? next : point)));
  };
  const addPoint = (x, y) => {
    if (points.some(point => point[0] === x)) return false;
    const next = [...points, [x, y]].sort((a, b) => a[0] - b[0]);
    setPoints(next);
    setSelected(next.findIndex(point => point[0] === x));
    return true;
  };
  // The new point starts on the line, in the widest gap, so nothing jumps.
  const addInWidestGap = () => {
    const gaps = points.slice(1).map((point, i) => point[0] - points[i][0]);
    const widest = gaps.indexOf(Math.max(...gaps));
    const x = Math.round((points[widest][0] + points[widest + 1][0]) / 2);
    addPoint(x, table[x]);
  };
  const removePoint = () => {
    if (points.length <= 2) return;
    setPoints(points.filter((_, index) => index !== active));
    setSelected(Math.max(0, active - 1));
  };

  const locate = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    return [
      clampByte(((event.clientX - box.left) / (box.width || 1)) * 255),
      clampByte(255 - ((event.clientY - box.top) / (box.height || 1)) * 255),
    ];
  };
  const startDrag = (event) => {
    if (event.button) return;
    const [x, y] = locate(event);
    const distances = points.map(point => Math.hypot(point[0] - x, point[1] - y));
    const nearest = distances.indexOf(Math.min(...distances));
    if (distances[nearest] <= GRAB_DISTANCE) setSelected(nearest);
    else if (!addPoint(x, y)) return;
    draggingRef.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const endDrag = () => { draggingRef.current = false; };
  const onKeyDown = (event) => {
    const step = event.shiftKey ? 10 : 1;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[event.key]) {
      event.preventDefault();
      movePoint(pointX + moves[event.key][0], pointY + moves[event.key][1]);
    } else if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      removePoint();
    }
  };

  return (
    <div className="pf-tone">
      <ChannelRow
        channel={channel}
        setChannel={next => { setChannel(next); setSelected(0); }}
        onReset={() => { setPoints(DEFAULT_CURVE_POINTS); setSelected(0); }}
      />
      <div
        className="pf-tone-curve"
        role="group"
        tabIndex={0}
        aria-label="Curve. Arrow keys move the selected point, Delete removes it."
        onPointerDown={startDrag}
        onPointerMove={event => { if (draggingRef.current) movePoint(...locate(event)); }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
      >
        <svg viewBox="0 0 255 255" aria-hidden="true">
          <path className="pf-tone-bins" d={histogramPath(histograms[channel])} />
          <path className="pf-tone-grid" d="M64 0V255M128 0V255M191 0V255M0 64H255M0 128H255M0 191H255M0 255L255 0" />
          <polyline className="pf-tone-line" points={Array.from(table, (y, x) => `${x},${255 - y}`).join(" ")} />
          {points.map(([x, y], index) => (
            <circle key={index} className={`pf-tone-point ${index === active ? "active" : ""}`} cx={x} cy={255 - y} r={index === active ? 6 : 4.5} />
          ))}
        </svg>
      </div>
      <div className="pf-tone-head">
        <select className="pf-select" value={active} onChange={event => setSelected(Number(event.target.value))} aria-label="Curve point">
          {points.map((point, index) => <option key={index} value={index}>{`Point ${index + 1} of ${points.length}`}</option>)}
        </select>
        <button className="pf-mbtn" type="button" onClick={addInWidestGap} disabled={points.length >= 16}>Add</button>
        <button className="pf-mbtn" type="button" onClick={removePoint} disabled={points.length <= 2}>Remove</button>
      </div>
      <ToneSlider label="Input" min={lowest} max={highest} value={pointX} onChange={x => movePoint(x, pointY)} />
      <ToneSlider label="Output" min={0} max={255} value={pointY} onChange={y => movePoint(pointX, y)} />
    </div>
  );
}
