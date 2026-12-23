import { useEffect, useRef, useState } from "react";
import {
  Undo2, Redo2, Save, FolderOpen, Download, ZoomIn, ZoomOut, Maximize2, Menu, X, ChevronDown, Home,
} from "lucide-react";
import { ROUTES, routeHref } from "../routes.js";

const ADJUSTMENT_MENU_ITEMS = [
  ["Brightness…", "open", "brightness"],
  ["Contrast…", "open", "contrast"],
  ["Hue…", "open", "hue"],
  ["Saturation…", "open", "saturation"],
  ["Lightness…", "open", "lightness"],
  ["Invert", "commit", "invert"],
  ["Grayscale", "commit", "grayscale"],
  ["Sepia", "commit", "sepia"],
  ["Threshold…", "open", "threshold"],
  ["Posterize…", "open", "posterize"],
  ["Gaussian Blur…", "open", "gaussianBlur"],
  ["Motion Blur…", "open", "motionBlur"],
  ["Sharpen", "commit", "sharpen"],
  ["Noise…", "open", "noise"],
];

export default function EditorMenu({
  feedbackClass,
  handleNewDocument,
  handleImportImage,
  handlePaste,
  onResizeDocument,
  handleLoad,
  handleSave,
  handleOpenExport,
  handleQuickExport,
  handleOpenAIGenerate,
  prefs,
  imageActions,
  editActions,
  adjustmentActions,
  workspaceActions,
  openCommandPalette,
  openHistoryPanel,
  doUndo,
  doRedo,
  toolMeta,
  activeLayer,
  docW,
  docH,
  isDirty,
  lastSavedAt,
  hasArtwork,
  undoN,
  redoN,
  zoom,
  zoomIn,
  zoomOut,
  handleFitView,
  saveButtonLabel,
  saveButtonTitle,
  canUseFileSave,
  onGoHome,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState(null);
  const menuRef = useRef(null);

  useEffect(() => {
    const close = (event) => {
      if (!menuRef.current?.contains(event.target)) setOpenMenu(null);
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpenMenu(null);
    };
    document.addEventListener("pointerdown", close);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  const runMobileAction = (action) => {
    setMobileOpen(false);
    action?.();
  };
  const runMenuAction = (action) => {
    setOpenMenu(null);
    action?.();
  };
  const toggleMenu = (id) => setOpenMenu(current => current === id ? null : id);
  const adjustmentsEnabled = !!prefs?.uiPrefs?.tier2Flags?.adjustments;

  const adjustmentMenuItem = ([label, mode, kind]) => menuItem(
    label,
    () => mode === "open" ? adjustmentActions?.open(kind) : adjustmentActions?.commit(kind),
    { key: kind },
  );

  const goHome = () => {
    setMobileOpen(false);
    setOpenMenu(null);
    onGoHome?.();
  };

  // The brand doubles as the way back to the launcher. It stays a real link so
  // middle click and open in new tab work; a plain click goes through onGoHome
  // so the editor can warn about unsaved work first.
  const brand = (
    <a
      className="pf-menu-brand"
      href={routeHref(ROUTES.home)}
      title="PixelForge home"
      aria-label="PixelForge home"
      onClick={event => {
        if (!onGoHome || event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1) return;
        event.preventDefault();
        goHome();
      }}
    >
      <span className="pf-brand-mark" aria-hidden="true" />
      <span className="pf-brand-name">PixelForge</span>
    </a>
  );

  const menuButton = (menuId, label) => (
    <button
      className={`pf-menu-trigger ${openMenu === menuId ? "active" : ""}`}
      type="button"
      onClick={() => toggleMenu(menuId)}
      aria-haspopup="menu"
      aria-expanded={openMenu === menuId}
    >
      {label}
      <ChevronDown size={12} />
    </button>
  );

  const menuItem = (label, action, options = {}) => (
    <button
      key={options.key}
      className={`pf-menu-item ${options.danger ? "danger" : ""}`}
      type="button"
      role="menuitem"
      onClick={() => runMenuAction(action)}
      disabled={options.disabled}
    >
      <span>{label}</span>
      {options.shortcut && <kbd>{options.shortcut}</kbd>}
    </button>
  );

  return (
    <div className="pf-menu" ref={menuRef}>
      <button className="pf-mobile-menu-btn" type="button" onClick={() => setMobileOpen(true)} aria-label="Open menu">
        <Menu size={16} />
      </button>
      <div className="pf-menu-group">
        {brand}
        <div className="pf-menu-sep" />
        <div className="pf-menu-dropdown">
          {menuButton("file", "File")}
          {openMenu === "file" && (
            <div className="pf-menu-popover" role="menu" aria-label="File menu">
              {onGoHome && menuItem("Home", goHome)}
              {onGoHome && <div className="pf-menu-rule" />}
              {menuItem("New Document", handleNewDocument)}
              {menuItem("Import Image", handleImportImage)}
              {menuItem("Paste Image", handlePaste, { shortcut: "Cmd V" })}
              {menuItem("Open Project", handleLoad)}
              <div className="pf-menu-rule" />
              {menuItem(saveButtonLabel, handleSave)}
              {menuItem("Export", handleOpenExport)}
              {menuItem("Export Last", handleQuickExport)}
              {handleOpenAIGenerate && menuItem("Generate Image", handleOpenAIGenerate)}
            </div>
          )}
        </div>
        <div className="pf-menu-dropdown">
          {menuButton("edit", "Edit")}
          {openMenu === "edit" && (
            <div className="pf-menu-popover" role="menu" aria-label="Edit menu">
              {menuItem("Undo", doUndo, { shortcut: "Cmd Z", disabled: undoN === 0 })}
              {menuItem("Redo", doRedo, { shortcut: "Shift Cmd Z", disabled: redoN === 0 })}
              {menuItem("Deselect", editActions?.deselect, { shortcut: "Esc", disabled: !editActions?.canDeselect })}
              <div className="pf-menu-rule" />
              {menuItem("Invert Selection", () => editActions?.reshape("invert"), { disabled: !editActions?.canDeselect })}
              {menuItem("Feather Selection…", () => editActions?.askSize("feather"), { disabled: !editActions?.canDeselect })}
              {menuItem("Expand Selection…", () => editActions?.askSize("expand"), { disabled: !editActions?.canDeselect })}
              {menuItem("Contract Selection…", () => editActions?.askSize("contract"), { disabled: !editActions?.canDeselect })}
              <div className="pf-menu-rule" />
              {menuItem("Grayscale", () => editActions?.adjust("grayscale"))}
              {menuItem("Sharpen", () => editActions?.filter("sharpen"))}
              {menuItem("Blur", () => editActions?.filter("blur"))}
            </div>
          )}
        </div>
        <div className="pf-menu-dropdown">
          {menuButton("image", "Image")}
          {openMenu === "image" && (
            <div className="pf-menu-popover" role="menu" aria-label="Image menu">
              {menuItem("Resize Canvas", onResizeDocument)}
              {menuItem("Crop Selection", imageActions?.crop, { disabled: !imageActions?.canCrop })}
              {menuItem("Trim Canvas", imageActions?.trim)}
              <div className="pf-menu-rule" />
              {menuItem("Rotate 90", () => imageActions?.rotate(90))}
              {menuItem("Flip Horizontal", () => imageActions?.flip("h"))}
              <div className="pf-menu-rule" />
              {menuItem("Levels…", () => adjustmentActions?.open("levels"))}
              {menuItem("Curves…", () => adjustmentActions?.open("curves"))}
              {adjustmentsEnabled && (
                <>
                  <div className="pf-menu-rule" />
                  {ADJUSTMENT_MENU_ITEMS.map(item => adjustmentMenuItem(item))}
                </>
              )}
            </div>
          )}
        </div>
        <div className="pf-menu-dropdown">
          {menuButton("view", "View")}
          {openMenu === "view" && (
            <div className="pf-menu-popover" role="menu" aria-label="View menu">
              {menuItem("Zoom In", zoomIn, { shortcut: "Cmd +" })}
              {menuItem("Zoom Out", zoomOut, { shortcut: "Cmd -" })}
              {menuItem("Fit View", handleFitView, { shortcut: "Cmd 0" })}
              <div className="pf-menu-rule" />
              {menuItem("Toggle Grid", () => workspaceActions?.toggle("showGrid"))}
              {menuItem("Toggle Rulers", () => workspaceActions?.toggle("showRulers"))}
              {menuItem("Toggle Snap", () => workspaceActions?.toggle("snapToGrid"))}
              {menuItem("Command Palette", openCommandPalette, { shortcut: "Cmd K" })}
              {menuItem("History Panel", openHistoryPanel)}
            </div>
          )}
        </div>
        <button className={`pf-mbtn ${feedbackClass("save")}`} onClick={handleSave} title={saveButtonTitle}>{canUseFileSave ? <Save size={12} /> : <Download size={12} />} {saveButtonLabel}</button>
        <button className={`pf-mbtn ${hasArtwork ? "primary" : ""} ${feedbackClass("export")}`} onClick={handleOpenExport} title="Choose export options"><Download size={12} /> Export</button>
      </div>

      <div className="pf-menu-meta">
        <span className="pf-menu-chip accent">{toolMeta.label}</span>
        {activeLayer && <span className="pf-menu-chip pf-menu-chip-layer" title={activeLayer.name}>{activeLayer.name}</span>}
        <button className="pf-menu-chip pf-menu-chip-button" type="button" onClick={onResizeDocument} title="Resize the current document">{docW} × {docH}</button>
        <span className="pf-menu-chip pf-menu-chip-status">{isDirty ? "Unsaved" : lastSavedAt ? `Saved ${new Date(lastSavedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "Clean"}</span>
      </div>

      <div className="pf-menu-r">
        <button className={`pf-mbtn pf-compact-icon ${feedbackClass("undo")} ${undoN === 0 ? "dis" : ""}`} onClick={doUndo} title="Undo"><Undo2 size={12} /></button>
        <button className={`pf-mbtn pf-compact-icon ${feedbackClass("redo")} ${redoN === 0 ? "dis" : ""}`} onClick={doRedo} title="Redo"><Redo2 size={12} /></button>
        <button className={`pf-mbtn ${feedbackClass("zoom-in")}`} onClick={zoomIn} title="Zoom in"><ZoomIn size={12} /></button>
        <span className="pf-zoom">{(zoom * 100).toFixed(0)}%</span>
        <button className={`pf-mbtn ${feedbackClass("zoom-out")}`} onClick={zoomOut} title="Zoom out"><ZoomOut size={12} /></button>
        <button className={`pf-mbtn ${feedbackClass("zoom-fit")}`} onClick={handleFitView} title="Fit document to view"><Maximize2 size={11} /> Fit</button>
        <button className="pf-mbtn" onClick={openCommandPalette} title="Command palette (Cmd/Ctrl+K)">Cmd</button>
      </div>
      {mobileOpen && (
        <div className="pf-mobile-menu-backdrop" role="dialog" aria-modal="true" aria-label="Editor menu">
          <div className="pf-mobile-menu-sheet">
            <div className="pf-mobile-menu-head">
              {brand}
              <button className="pf-icon-btn" type="button" onClick={() => setMobileOpen(false)} aria-label="Close menu"><X size={16} /></button>
            </div>
            <div className="pf-mobile-menu-grid">
              {onGoHome && <button className="pf-mbtn" onClick={goHome}><Home size={12} /> Home</button>}
              <button className="pf-mbtn" onClick={() => runMobileAction(handleNewDocument)}>New</button>
              <button className={`pf-mbtn ${!hasArtwork ? "primary" : ""}`} onClick={() => runMobileAction(handleImportImage)}>Import</button>
              <button className="pf-mbtn" onClick={() => runMobileAction(handlePaste)}>Paste</button>
              <button className="pf-mbtn" onClick={() => runMobileAction(onResizeDocument)}>Resize</button>
              <button className="pf-mbtn" onClick={() => runMobileAction(handleLoad)}><FolderOpen size={12} /> Open</button>
              <button className="pf-mbtn" onClick={() => runMobileAction(handleSave)}>{canUseFileSave ? <Save size={12} /> : <Download size={12} />} {saveButtonLabel}</button>
              <button className={`pf-mbtn ${hasArtwork ? "primary" : ""}`} onClick={() => runMobileAction(handleOpenExport)}><Download size={12} /> Export</button>
              {editActions?.canDeselect && <button className="pf-mbtn" onClick={() => runMobileAction(editActions.deselect)}>Deselect</button>}
              <button className="pf-mbtn" onClick={() => runMobileAction(handleQuickExport)}>Export Last</button>
              {imageActions && <button className="pf-mbtn" onClick={() => runMobileAction(imageActions.trim)}>Trim</button>}
              {editActions && <button className="pf-mbtn" onClick={() => runMobileAction(() => editActions.adjust("grayscale"))}>Grayscale</button>}
              {adjustmentsEnabled && (
                <>
                  <button className="pf-mbtn" onClick={() => runMobileAction(() => adjustmentActions?.open("brightness"))}>Brightness</button>
                  <button className="pf-mbtn" onClick={() => runMobileAction(() => adjustmentActions?.commit("invert"))}>Invert</button>
                </>
              )}
              {workspaceActions && <button className="pf-mbtn" onClick={() => runMobileAction(() => workspaceActions.toggle("showGrid"))}>Grid</button>}
              <button className="pf-mbtn" onClick={() => runMobileAction(openCommandPalette)}>Commands</button>
              <button className="pf-mbtn" onClick={() => runMobileAction(openHistoryPanel)}>History</button>
              {handleOpenAIGenerate && <button className="pf-mbtn" onClick={() => runMobileAction(handleOpenAIGenerate)}>Generate</button>}
              <button className={`pf-mbtn ${undoN === 0 ? "dis" : ""}`} onClick={() => runMobileAction(doUndo)}><Undo2 size={12} /> Undo</button>
              <button className={`pf-mbtn ${redoN === 0 ? "dis" : ""}`} onClick={() => runMobileAction(doRedo)}><Redo2 size={12} /> Redo</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
