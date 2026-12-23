import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import EditorMenu from "../components/EditorMenu.jsx";

function renderMenu(overrides = {}) {
  const props = {
    feedbackClass: () => "",
    handleNewDocument: vi.fn(),
    handleImportImage: vi.fn(),
    handlePaste: vi.fn(),
    onResizeDocument: vi.fn(),
    handleLoad: vi.fn(),
    handleSave: vi.fn(),
    handleOpenExport: vi.fn(),
    handleQuickExport: vi.fn(),
    handleOpenAIGenerate: vi.fn(),
    imageActions: {
      canCrop: true,
      crop: vi.fn(),
      trim: vi.fn(),
      rotate: vi.fn(),
      flip: vi.fn(),
    },
    editActions: {
      canDeselect: false,
      deselect: vi.fn(),
      adjust: vi.fn(),
      filter: vi.fn(),
    },
    workspaceActions: {
      toggle: vi.fn(),
    },
    openCommandPalette: vi.fn(),
    openHistoryPanel: vi.fn(),
    doUndo: vi.fn(),
    doRedo: vi.fn(),
    toolMeta: { label: "Brush" },
    activeLayer: { name: "Layer 1" },
    docW: 1200,
    docH: 800,
    isDirty: true,
    lastSavedAt: null,
    hasArtwork: true,
    undoN: 1,
    redoN: 1,
    zoom: 1,
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    handleFitView: vi.fn(),
    saveButtonLabel: "Save",
    saveButtonTitle: "Save project",
    canUseFileSave: true,
    ...overrides,
  };

  render(<EditorMenu {...props} />);
  return props;
}

describe("EditorMenu", () => {
  afterEach(() => cleanup());

  it("groups file actions inside a dropdown menu", () => {
    const props = renderMenu();

    expect(screen.queryByRole("menu", { name: "File menu" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /file/i }));

    expect(screen.getByRole("menu", { name: "File menu" })).toBeTruthy();
    fireEvent.click(screen.getByRole("menuitem", { name: /import image/i }));

    expect(props.handleImportImage).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu", { name: "File menu" })).toBeNull();
  });

  it("keeps secondary image and view actions available from menus", () => {
    const props = renderMenu();

    fireEvent.click(screen.getByRole("button", { name: /image/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /rotate 90/i }));
    expect(props.imageActions.rotate).toHaveBeenCalledWith(90);

    fireEvent.click(screen.getByRole("button", { name: /view/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /toggle grid/i }));
    expect(props.workspaceActions.toggle).toHaveBeenCalledWith("showGrid");
  });

  it("exposes deselect when a selection is active", () => {
    const props = renderMenu({
      editActions: {
        canDeselect: true,
        deselect: vi.fn(),
        adjust: vi.fn(),
        filter: vi.fn(),
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /edit/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /deselect/i }));

    expect(props.editActions.deselect).toHaveBeenCalledTimes(1);
  });

  it("disables deselect when no raster marquee is active", () => {
    renderMenu();

    fireEvent.click(screen.getByRole("button", { name: /edit/i }));

    expect(screen.getByRole("menuitem", { name: /deselect/i }).disabled).toBe(true);
  });

  it("links the brand to Home and offers Home in the File menu and mobile sheet", () => {
    const onGoHome = vi.fn();
    renderMenu({ onGoHome });

    const brandLink = screen.getByRole("link", { name: /pixelforge/i });
    expect(brandLink.getAttribute("href")).toBe("#/home");
    fireEvent.click(brandLink);
    expect(onGoHome).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /file/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Home" }));
    expect(onGoHome).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    const sheet = screen.getByRole("dialog", { name: "Editor menu" });
    fireEvent.click(within(sheet).getByRole("button", { name: /home/i }));
    expect(onGoHome).toHaveBeenCalledTimes(3);
  });

  it("shapes a selection from the Edit menu only when there is one", () => {
    renderMenu();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    for (const name of ["Invert Selection", "Feather Selection…", "Expand Selection…", "Contract Selection…"]) {
      expect(screen.getByRole("menuitem", { name }).disabled).toBe(true);
    }
    cleanup();

    const editActions = { canDeselect: true, deselect: vi.fn(), adjust: vi.fn(), filter: vi.fn(), reshape: vi.fn(), askSize: vi.fn() };
    renderMenu({ editActions });
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Invert Selection" }));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Expand Selection…" }));
    expect(editActions.reshape).toHaveBeenCalledWith("invert");
    expect(editActions.askSize).toHaveBeenCalledWith("expand");
  });

  it("offers every adjustment in the Image menu and on the phone menu", () => {
    const adjustmentActions = { open: vi.fn(), commit: vi.fn() };
    renderMenu({ adjustmentActions });
    const image = () => fireEvent.click(screen.getByRole("button", { name: "Image" }));
    const dialogs = { Brightness: "brightness", Contrast: "contrast", Hue: "hue", Saturation: "saturation", Lightness: "lightness", Threshold: "threshold", Posterize: "posterize", "Gaussian Blur": "gaussianBlur", "Motion Blur": "motionBlur", Noise: "noise" };
    for (const name of Object.keys(dialogs)) {
      image();
      fireEvent.click(screen.getByRole("menuitem", { name: `${name}…` }));
    }
    expect(adjustmentActions.open.mock.calls.flat()).toEqual(Object.values(dialogs));
    for (const name of ["Invert", "Grayscale", "Sepia", "Sharpen"]) {
      image();
      fireEvent.click(screen.getByRole("menuitem", { name }));
    }
    expect(adjustmentActions.commit.mock.calls.flat()).toEqual(["invert", "grayscale", "sepia", "sharpen"]);

    fireEvent.click(screen.getByRole("button", { name: "Open menu" }));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Editor menu" })).getByRole("button", { name: "Brightness" }));
    expect(adjustmentActions.open).toHaveBeenLastCalledWith("brightness");
  });

  it("offers Levels and Curves without a preview flag", () => {
    const adjustmentActions = { open: vi.fn(), commit: vi.fn() };
    renderMenu({ adjustmentActions });
    fireEvent.click(screen.getByRole("button", { name: "Image" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Levels…" }));
    fireEvent.click(screen.getByRole("button", { name: "Image" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Curves…" }));
    expect(adjustmentActions.open.mock.calls).toEqual([["levels"], ["curves"]]);
  });
});
