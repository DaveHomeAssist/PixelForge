import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PixelForge from "../PixelForge.jsx";

vi.mock("../render.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, renderEditor: vi.fn() };
});

class ResizeObserverMock {
  observe() {}
  disconnect() {}
}

function mockCompact(matches) {
  window.matchMedia = vi.fn().mockImplementation(query => ({
    matches,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }));
}

describe("starter card", () => {
  const originalMatchMedia = window.matchMedia;
  beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 1000 });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 800 });
    if (!globalThis.requestAnimationFrame) {
      globalThis.requestAnimationFrame = callback => window.setTimeout(() => callback(performance.now()), 0);
      globalThis.cancelAnimationFrame = id => window.clearTimeout(id);
    }
    globalThis.ResizeObserver = ResizeObserverMock;
    window.ResizeObserver = ResizeObserverMock;
  });
  afterEach(() => {
    cleanup();
    window.matchMedia = originalMatchMedia;
  });

  it("goes away on the first press on the canvas", async () => {
    mockCompact(false);
    await act(async () => {
      render(<PixelForge />);
    });
    expect(screen.getByText("Starter Actions")).toBeTruthy();
    await act(async () => {
      fireEvent.pointerDown(document.querySelector(".pf-viewport canvas"), { pointerId: 1, button: 0, clientX: 20, clientY: 20 });
    });
    expect(screen.queryByText("Starter Actions")).toBeNull();
  });

  it("shows a short strip without repeating the panel actions on compact widths", async () => {
    mockCompact(true);
    await act(async () => {
      render(<PixelForge />);
    });
    const card = document.querySelector(".pf-starter.compact .pf-starter-card");
    expect(card).toBeTruthy();
    expect(card.querySelector(".pf-next-card")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(document.querySelector(".pf-starter")).toBeNull();
  });

  const undoSteps = () => document.querySelector("#pf-panel-tab-history .pf-tab-meta")?.textContent || null;
  const press = async (target) => {
    await act(async () => {
      fireEvent.pointerDown(target, { pointerId: 1, button: 0, clientX: 40, clientY: 40 });
      fireEvent.pointerUp(target, { pointerId: 1, button: 0, clientX: 40, clientY: 40 });
      fireEvent.click(target);
    });
  };

  it.each([
    [false, "Start Painting"], [false, "Add Shape"], [false, "Hide Starter Tips"],
    [true, "Got it"], [true, "Hide Starter Tips"],
  ])("paints nothing when a card button is pressed (compact %s, %s)", async (compact, label) => {
    mockCompact(compact);
    await act(async () => {
      render(<PixelForge />);
    });
    const card = document.querySelector(".pf-starter-card");
    const button = [...card.querySelectorAll("button")].find(item => item.textContent.startsWith(label));
    await press(button);
    expect(document.querySelector(".pf-starter")).toBeNull();
    expect(undoSteps()).toBeNull();
  });

  it.each([".pf-viewport canvas", ".pf-starter-copy"])("still paints when a stroke starts on %s", async (selector) => {
    mockCompact(false);
    await act(async () => {
      render(<PixelForge />);
    });
    await press(document.querySelector(selector));
    expect(document.querySelector(".pf-starter")).toBeNull();
    expect(undoSteps()).toBe("1/0");
  });

  it("stays away when undo empties the canvas again", async () => {
    mockCompact(false);
    await act(async () => {
      render(<PixelForge />);
    });
    await press(document.querySelector(".pf-viewport canvas"));
    expect(undoSteps()).toBe("1/0");
    await act(async () => { fireEvent.click(screen.getByTitle("Undo")); });
    expect(undoSteps()).toBe("0/1");
    expect(document.querySelector(".pf-starter")).toBeNull();
  });

  it("lets a finger tap reach the card's buttons", async () => {
    mockCompact(true);
    await act(async () => {
      render(<PixelForge />);
    });
    const touches = [{ identifier: 1, clientX: 40, clientY: 40 }];
    const tap = (target) => {
      const event = new Event("touchstart", { bubbles: true, cancelable: true });
      Object.defineProperty(event, "touches", { value: touches });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    // A cancelled touch never becomes a click.
    expect(tap(screen.getByRole("button", { name: "Got it" }))).toBe(false);
    expect(tap(document.querySelector(".pf-viewport canvas"))).toBe(true);
  });
});
