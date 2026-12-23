import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import SelectionSection from "../components/SelectionSection.jsx";

describe("SelectionSection recolor controls", () => {
  it("updates fill live and commits once when the picker closes", () => {
    const begin = vi.fn();
    const input = vi.fn();
    const commit = vi.fn();
    render(
      <SelectionSection
        selectedShapeType="rect"
        selectedShapeFields={{ x: "1", y: "2", w: "3", h: "4", fill: "#112233", fillOn: true, stroke: "#445566", strokeOn: true, strokeWidth: "2" }}
        beginSelectionFieldEdit={begin}
        handleSelectionFieldInput={input}
        commitSelectionFieldEdits={commit}
        duplicateSelectedShape={vi.fn()}
        deleteSelectedShape={vi.fn()}
        feedbackClass={() => ""}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Fill color picker" }));
    const hex = screen.getByLabelText("HEX value");
    fireEvent.change(hex, { target: { value: "#abcdef" } });
    expect(begin).toHaveBeenCalled();
    expect(input).toHaveBeenCalledWith("fill", "#abcdef");
    expect(commit).not.toHaveBeenCalled();

    fireEvent.pointerDown(document.body);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
