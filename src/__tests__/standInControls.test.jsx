import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

const layerRow = (name) => screen.getByRole("button", { name: new RegExp(`^Select ${name} layer`) });

async function openLayerMenu(name) {
  fireEvent.click(screen.getByRole("tab", { name: /^Layers/ }));
  await act(async () => {
    fireEvent.contextMenu(layerRow(name));
  });
  return document.querySelector(".pf-context-menu").textContent;
}

describe("mask and clipping stand ins stay hidden", () => {
  beforeEach(() => {
    window.localStorage.clear();
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 1000 });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, value: 800 });
    globalThis.ResizeObserver = ResizeObserverMock;
    window.ResizeObserver = ResizeObserverMock;
  });
  afterEach(() => cleanup());

  it("offers neither in the layer menu or the command palette", async () => {
    await act(async () => {
      render(<PixelForge />);
    });
    const menu = await openLayerMenu("Background");
    expect(menu).toContain("Drop Shadow");
    expect(menu).not.toMatch(/mask|clipping/i);
    fireEvent.keyDown(window, { key: "Escape" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cmd" }));
    });
    const labels = screen.getAllByRole("option").map(option => option.textContent);
    expect(labels.length).toBeGreaterThan(10);
    expect(labels.join(" ")).not.toMatch(/mask|clipping/i);
  });

  it("opens an older file that uses them and lets each one be removed", async () => {
    await act(async () => {
      render(<PixelForge />);
    });
    const project = {
      v: 3, w: 64, h: 64, aid: "old",
      layers: [{ id: "old", name: "Old", type: "vector", shapes: [], maskEnabled: true, clipToBelow: true }],
    };
    await act(async () => {
      fireEvent.change(document.querySelector('input[accept*=".pforge"]'), {
        target: { files: [{ name: "old.pforge", text: async () => JSON.stringify(project) }] },
      });
    });
    fireEvent.click(screen.getByRole("tab", { name: /^Layers/ }));
    await waitFor(() => expect(layerRow("Old").textContent).toMatch(/mask.*clip/));
    await openLayerMenu("Old");
    await act(async () => {
      fireEvent.click(screen.getByText("Remove Old Mask"));
    });
    expect(layerRow("Old").textContent).not.toContain("mask");
    expect(await openLayerMenu("Old")).toContain("Remove Old Clipping");
  });
});
