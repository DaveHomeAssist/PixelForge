import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PixelForge from "../PixelForge.jsx";
import LauncherPage from "../pages/LauncherPage.jsx";
import { fireEvent, within } from "@testing-library/react";

vi.mock("../render.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, renderEditor: vi.fn() };
});

class ResizeObserverMock {
  observe() {}
  disconnect() {}
}

describe("named controls", () => {
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 1000 });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 800 });
    if (!globalThis.requestAnimationFrame) {
      globalThis.requestAnimationFrame = callback => window.setTimeout(() => callback(performance.now()), 0);
      globalThis.cancelAnimationFrame = id => window.clearTimeout(id);
    }
    globalThis.ResizeObserver = ResizeObserverMock;
    window.ResizeObserver = ResizeObserverMock;
  });
  afterEach(() => cleanup());

  it("gives every editor slider an accessible name", async () => {
    await act(async () => {
      render(<PixelForge />);
    });
    expect(screen.getAllByRole("slider", { name: "Brush size" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("slider", { name: "Brush opacity" }).length).toBeGreaterThan(0);
    for (const slider of screen.queryAllByRole("slider")) {
      expect(slider.getAttribute("aria-label") || slider.labels?.[0]?.textContent, slider.outerHTML).toBeTruthy();
    }
  });

  it("marks the selected launcher preset with aria-pressed", () => {
    render(<LauncherPage navigate={() => {}} />);
    fireEvent.click(screen.getAllByRole("button", { name: /new project/i })[0]);
    const dialog = screen.getByRole("dialog", { name: "New Project" });
    const hd = within(dialog).getByRole("button", { name: /hd 1080p/i });
    expect(hd.getAttribute("aria-pressed")).toBe("true");
    const story = within(dialog).getByRole("button", { name: /^story/i });
    fireEvent.click(story);
    expect(story.getAttribute("aria-pressed")).toBe("true");
    expect(hd.getAttribute("aria-pressed")).toBe("false");
  });
});
