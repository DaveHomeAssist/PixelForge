import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ExportModal from "../components/ExportModal.jsx";

describe("ExportModal", () => {
  it("submits selected-region 2x PNG options", () => {
    const onExport = vi.fn();
    render(
      <ExportModal
        open
        initialOptions={{ format: "png", scale: 2, filename: "demo" }}
        selectionAvailable
        onClose={vi.fn()}
        onExport={onExport}
      />,
    );

    fireEvent.click(screen.getByLabelText(/Selected Region Only/i));
    fireEvent.click(screen.getAllByText("Export").at(-1));

    expect(onExport).toHaveBeenCalledWith(expect.objectContaining({
      format: "png",
      scale: 2,
      selectedOnly: true,
      filename: "demo",
    }));
  });

  const report = { shapeCount: 2, leftOut: [], plain: [], outside: 0, crossing: 0 };
  const openSvg = (svgReport, props = {}) => {
    const onExport = vi.fn();
    const describeSvg = vi.fn(() => ({ ...report, ...svgReport }));
    render(
      <ExportModal
        open
        initialOptions={{ format: "jpg", scale: "custom", includeBackground: true, filename: "laser" }}
        selectionAvailable
        onClose={vi.fn()}
        onExport={onExport}
        describeSvg={describeSvg}
        {...props}
      />,
    );
    expect(describeSvg).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Format"), { target: { value: "svg" } });
    return { onExport, describeSvg };
  };

  it("names what an SVG leaves out before exporting", () => {
    const { onExport, describeSvg } = openSvg({
      leftOut: [{ name: "Background", type: "raster" }, { name: "Title", type: "text" }],
      plain: ["Glow"],
      outside: 1,
      crossing: 2,
    });
    const note = screen.getByRole("status");
    expect(note.textContent).toContain("2 shapes export as real lines and colors.");
    expect(note.textContent).toContain("Left out: Background (pixels), Title (text).");
    expect(note.textContent).toContain("without effects, masks or clipping: Glow");
    expect(note.textContent).toContain("1 shape sits outside the canvas");
    expect(note.textContent).toContain("2 shapes cross the edge of the canvas");
    for (const label of ["Scale", "Custom Scale", "Quality", "Include Background"]) {
      expect(screen.queryByLabelText(label)).toBeNull();
    }

    fireEvent.click(screen.getByLabelText(/Selected Region Only/i));
    expect(describeSvg).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(onExport).toHaveBeenCalledWith(expect.objectContaining({ format: "svg", selectedOnly: true, filename: "laser", includeBackground: true }));
  });

  it("will not export an SVG with no shapes in it", () => {
    openSvg({ shapeCount: 0, leftOut: [{ name: "Background", type: "raster" }] });
    expect(screen.getByRole("status").textContent).toContain("No visible shapes to export.");
    expect(screen.getByRole("button", { name: "Export" }).disabled).toBe(true);
  });
});
