import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import StatusBar from "../components/StatusBar.jsx";

function renderStatusBar(overrides = {}) {
  return render(
    <StatusBar
      docW={512}
      docH={512}
      zoom={1}
      activeLayer={{ name: "Layer 1", type: "raster" }}
      toolMeta={{ label: "Brush" }}
      isDirty={false}
      lastSavedAt={null}
      clipboardStatus={null}
      {...overrides}
    />,
  );
}

describe("StatusBar", () => {
  afterEach(() => cleanup());

  it("shows the canvas size and the active layer", () => {
    renderStatusBar();

    expect(screen.getByText(/512 × 512/)).toBeTruthy();
    expect(screen.getByText(/Layer 1/)).toBeTruthy();
    expect(screen.queryByText(/preview/i)).toBeNull();
  });
});
