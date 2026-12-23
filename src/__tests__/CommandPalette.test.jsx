import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CommandPalette from "../components/CommandPalette.jsx";

function setup() {
  const commands = [
    { id: "grid", label: "Show Grid", group: "View", run: vi.fn() },
    { id: "mask", label: "Locked thing", group: "Layer", run: vi.fn(), disabled: true },
    { id: "rulers", label: "Show Rulers", group: "View", run: vi.fn() },
    { id: "blur", label: "Gaussian Blur", group: "Filters", run: vi.fn() },
  ];
  const onClose = vi.fn();
  const view = render(<CommandPalette open commands={commands} onClose={onClose} />);
  const input = screen.getByRole("combobox", { name: "Search commands" });
  const active = () => document.getElementById(input.getAttribute("aria-activedescendant"))?.textContent || null;
  const key = (name) => fireEvent.keyDown(input, { key: name });
  return { commands, onClose, input, active, key, ...view };
}

describe("CommandPalette keyboard", () => {
  afterEach(() => cleanup());

  it("moves the active result with Up and Down, skips disabled ones and wraps", () => {
    const { active, key } = setup();
    expect(active()).toContain("Show Grid");
    key("ArrowDown");
    expect(active()).toContain("Show Rulers");
    expect(screen.getAllByRole("option", { selected: true })).toHaveLength(1);
    key("ArrowDown");
    key("ArrowDown");
    expect(active()).toContain("Show Grid");
    key("ArrowUp");
    expect(active()).toContain("Gaussian Blur");
  });

  it("runs the active result with Enter from the search box, then closes", () => {
    const { commands, onClose, key } = setup();
    key("ArrowDown");
    key("Enter");
    expect(commands[2].run).toHaveBeenCalledTimes(1);
    expect(commands[0].run).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("moves to the first runnable match while typing", () => {
    const { commands, input, active, key } = setup();
    key("ArrowDown");
    fireEvent.change(input, { target: { value: "blur" } });
    expect(active()).toContain("Gaussian Blur");
    key("Enter");
    expect(commands[3].run).toHaveBeenCalledTimes(1);
  });

  it("runs nothing when only disabled results or no results are left", () => {
    const { commands, onClose, input, active, key } = setup();
    fireEvent.change(input, { target: { value: "locked" } });
    expect(active()).toBeNull();
    key("ArrowDown");
    key("Enter");
    fireEvent.change(input, { target: { value: "zzz" } });
    expect(screen.getByRole("status").textContent).toContain("No commands match");
    key("Enter");
    commands.forEach(command => expect(command.run).not.toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
  });
});
