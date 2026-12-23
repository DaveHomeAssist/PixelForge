import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ColorPickerPopover from "../components/ColorPickerPopover.jsx";
import { formatHex, hsvToRgb, parseHex, rgbToHsv } from "../colorOps.js";

function renderPicker(overrides = {}) {
  const props = {
    open: true,
    value: "#336699",
    anchorRect: { left: 12, right: 44, top: 12, bottom: 44 },
    onChange: vi.fn(),
    onClose: vi.fn(),
    palettesApi: {
      recents: ["#112233"],
      palettes: [{ id: "p1", name: "Saved", colors: ["#445566"] }],
      addRecent: vi.fn(),
      savePalette: vi.fn(),
    },
    ...overrides,
  };
  render(<ColorPickerPopover {...props} />);
  return props;
}

// Holds the color the way the editor does, so what is typed or dragged comes back.
function Live({ start, seen, palettesApi, onClose = () => {} }) {
  const [value, setValue] = useState(start);
  return (
    <ColorPickerPopover
      open
      value={value}
      anchorRect={{ left: 12, right: 44, top: 12, bottom: 44 }}
      onChange={color => { seen.push(color); setValue(color); }}
      onClose={onClose}
      palettesApi={palettesApi}
    />
  );
}

describe("ColorPickerPopover", () => {
  afterEach(() => cleanup());

  it("renders all four tabs", () => {
    renderPicker();

    expect(screen.getByRole("tab", { name: "HEX" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "RGB" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "HSL" })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "HSV" })).toBeTruthy();
  });

  it("keeps HEX, RGB, HSL, and HSV values in sync", () => {
    const props = renderPicker();

    fireEvent.click(screen.getByRole("tab", { name: "RGB" }));
    expect(screen.getByLabelText("Red").value).toBe("51");
    fireEvent.change(screen.getByLabelText("Red"), { target: { value: "255" } });
    expect(props.onChange).toHaveBeenLastCalledWith("#ff6699");

    cleanup();
    renderPicker({ value: "#ff6699", onChange: props.onChange });
    fireEvent.click(screen.getByRole("tab", { name: "HSV" }));
    expect(screen.getByLabelText("HSV value").value).toBe("100");
    fireEvent.change(screen.getByLabelText("HSV hue"), { target: { value: "120" } });
    expect(props.onChange).toHaveBeenLastCalledWith("#66ff66");

    cleanup();
    renderPicker({ value: "#0000ff", onChange: props.onChange });
    fireEvent.click(screen.getByRole("tab", { name: "HSL" }));
    expect(screen.getByLabelText("HSL hue").value).toBe("240");
    fireEvent.click(screen.getByRole("tab", { name: "HEX" }));
    expect(screen.getByLabelText("HEX value").value).toBe("#0000ff");
  });

  it("dismisses on Escape and outside click", () => {
    const props = renderPicker();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(props.onClose).toHaveBeenCalledTimes(1);

    fireEvent.pointerDown(document.body);
    expect(props.onClose).toHaveBeenCalledTimes(2);
  });

  it("adjusts saturation and value from the keyboard", () => {
    const props = renderPicker();
    const sv = screen.getByRole("application", { name: /saturation 67 percent, value 60 percent/i });
    const hsv = rgbToHsv(...Object.values(parseHex("#336699")));

    fireEvent.keyDown(sv, { key: "ArrowRight" });
    expect(props.onChange).toHaveBeenLastCalledWith(formatHex(hsvToRgb(hsv.h, hsv.s + 0.01, hsv.v)));

    fireEvent.keyDown(sv, { key: "ArrowUp", shiftKey: true });
    expect(props.onChange).toHaveBeenLastCalledWith(formatHex(hsvToRgb(hsv.h, hsv.s, hsv.v + 0.1)));

    fireEvent.keyDown(sv, { key: "Home" });
    expect(props.onChange).toHaveBeenLastCalledWith(formatHex(hsvToRgb(hsv.h, 0, hsv.v)));

    expect(screen.queryByRole("slider", { name: /saturation/i })).toBeNull();
  });

  it("does not hijack arrow keys while editing color inputs", () => {
    renderPicker();
    const hexInput = screen.getByLabelText("HEX value");

    expect(fireEvent.keyDown(hexInput, { key: "ArrowLeft" })).toBe(true);
    expect(fireEvent.keyDown(hexInput, { key: "ArrowRight" })).toBe(true);
  });

  it("keeps the picked hue on white, gray and black", () => {
    const seen = [];
    render(<Live start="#ffffff" seen={seen} />);
    const hue = screen.getByRole("slider", { name: "Hue" });
    fireEvent.change(hue, { target: { value: "240" } });
    expect(hue.value).toBe("240");
    expect(seen.at(-1)).toBe("#ffffff");

    fireEvent.keyDown(screen.getByRole("application"), { key: "End" });
    expect(seen.at(-1)).toBe("#0000ff");
    expect(hue.value).toBe("240");
  });

  it("lets a hex value be typed one character at a time", () => {
    const seen = [];
    render(<Live start="#ffffff" seen={seen} />);
    const field = screen.getByLabelText("HEX value");
    for (const value of ["#1", "#12", "#123", "#1234", "#12345"]) {
      fireEvent.change(field, { target: { value } });
      expect(field.value).toBe(value);
    }
    expect(seen).toEqual([]);
    fireEvent.change(field, { target: { value: "#123456" } });
    expect(seen).toEqual(["#123456"]);
    fireEvent.change(field, { target: { value: "#abc" } });
    fireEvent.blur(field);
    expect(seen.at(-1)).toBe("#aabbcc");
    fireEvent.change(field, { target: { value: "nope" } });
    fireEvent.blur(field);
    expect(field.value).toBe("#aabbcc");
  });

  it("follows a drag across the color field", () => {
    const seen = [];
    render(<Live start="#ff0000" seen={seen} />);
    const pad = screen.getByRole("application");
    // A fired event has no real pointer behind it to capture.
    pad.setPointerCapture = vi.fn();
    pad.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 });
    fireEvent.pointerDown(pad, { clientX: 100, clientY: 50, buttons: 1 });
    fireEvent.pointerMove(pad, { clientX: 0, clientY: 0, buttons: 1 });
    fireEvent.pointerMove(pad, { clientX: 100, clientY: 100, buttons: 0 });
    expect(seen).toEqual(["#800000", "#ffffff"]);
  });

  it("adds one recent color when it closes, and none when nothing changed", () => {
    const palettesApi = { recents: [], palettes: [], addRecent: vi.fn(), savePalette: vi.fn(), deletePalette: vi.fn() };
    render(<Live start="#ff0000" seen={[]} palettesApi={palettesApi} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(palettesApi.addRecent).not.toHaveBeenCalled();
    for (const value of ["10", "20", "120"]) fireEvent.change(screen.getByRole("slider", { name: "Hue" }), { target: { value } });
    expect(palettesApi.addRecent).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    expect(palettesApi.addRecent.mock.calls).toEqual([["#00ff00"]]);
  });

  it("keeps its keys away from the canvas and gives focus back", () => {
    const shortcuts = vi.fn();
    window.addEventListener("keydown", shortcuts);
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const { unmount } = render(<Live start="#ff0000" seen={[]} />);
    const dialog = screen.getByRole("dialog");
    expect(document.activeElement).toBe(dialog);
    for (const key of ["Delete", "b", "ArrowLeft", "Escape"]) fireEvent.keyDown(dialog, { key });
    expect(shortcuts).not.toHaveBeenCalled();
    fireEvent.keyDown(dialog, { key: "z", ctrlKey: true });
    expect(shortcuts).toHaveBeenCalledTimes(1);
    unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
    window.removeEventListener("keydown", shortcuts);
  });

  it("deletes a saved palette", () => {
    const palettesApi = { recents: [], palettes: [{ id: "p1", name: "Show", colors: ["#445566"] }], deletePalette: vi.fn() };
    renderPicker({ palettesApi });
    fireEvent.click(screen.getByRole("button", { name: "Delete palette Show" }));
    expect(palettesApi.deletePalette).toHaveBeenCalledWith("p1");
  });
});
