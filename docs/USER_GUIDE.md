# PixelForge — User Guide

PixelForge is a layered image editor in your browser: paint, edit images, add shapes and text, and export PNG, JPG or WebP. Nothing to install.

Raster, vector and text layers share one canvas. Save a `.pforge` project file to keep working later, or export a flattened image or an SVG of your shapes.

The same guide, in short form, lives inside the app at **User Guide** (`#/guide`).

---

## Contents

- [Getting started](#getting-started)
- [The interface](#the-interface)
- [Tools](#tools)
- [Layers](#layers)
- [Working with images](#working-with-images)
- [Text](#text)
- [Selection](#selection)
- [AI generate](#ai-generate)
- [Saving and autosave](#saving-and-autosave)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Tips](#tips)
- [Browser support](#browser-support)
- [Troubleshooting](#troubleshooting)

---

## Getting started

1. Open PixelForge in your browser.
2. Choose **File → New Document** to set canvas size and background, or accept the default 1200 × 800 canvas. The Home page also offers canvas presets (Square, Portrait, Landscape, Story).
3. Pick a tool from the left toolbar and start drawing.
4. Save anytime with **Save** (Chrome/Edge) or **Download** (Firefox/Safari). PixelForge also autosaves a draft — if your browser crashes, you'll be offered recovery next time.

If you're coming back to an unsaved project, PixelForge detects the autosaved draft and shows a recovery banner at the top right.

---

## The interface

```
┌─────────────────────────────────────────────────────────┐
│ [File Edit Image View]  [Export] [Undo Redo Zoom Fit]   │
├──────┬──────────────────────────────────┬──────────────┤
│ Tool │                                  │ Right panel: │
│ bar  │        Canvas viewport           │ - Suggested  │
│      │                                  │ - Tool       │
│ [B]  │                                  │ - Selection  │
│ [E]  │                                  │ - Colors     │
│ ...  │                                  │ - Layers     │
└──────┴──────────────────────────────────┴──────────────┘
```

- **Top menu** — File, Edit, Image and View menus, Export, undo/redo, zoom controls and the command palette (`Cmd/Ctrl+K`). AI generate is **File → Generate Image**. On compact screens the menus move into the ☰ sheet.
- **Left toolbar** — tools plus primary/secondary color wells
- **Canvas viewport** — the active document; pan with Space + drag, zoom with mouse wheel
- **Right panel** — context-sensitive sections for the active tool, selection, colors, and layers
- **Status bar** (bottom) — document size, zoom, active layer, save state

On small screens the right panel collapses to a tab strip (Tool / Layers / Properties / History).

---

## Tools

| Icon | Tool | Shortcut | What it does |
|---|---|---|---|
| ◱ | **Move** | `V` | Drag whole layers or selected vector shapes |
| ✋ | **Hand** | `H` | Pan the canvas |
| ⬚ | **Marquee Select** | `M` | Select a rectangle of pixels on a raster layer |
| ➰ | **Lasso Select** | `A` | Select a freehand region on a raster layer |
| ✨ | **Magic Wand** | `W` | Select pixels of similar color on a raster layer |
| ✎ | **Brush** | `B` | Paint with color, size, opacity, and a preset style |
| ✕ | **Eraser** | `E` | Erase pixels from a raster layer |
| ▧ | **Bucket Fill** | `G` | Fill a region of similar color on a raster layer |
| ◐ | **Gradient** | `N` | Paint a color gradient on a raster layer |
| ▢ | **Rectangle** | `R` | Draw a rectangle on a vector layer |
| ○ | **Ellipse** | `O` | Draw an ellipse or circle |
| ⬠ | **Polygon** | `P` | Draw a regular polygon on a vector layer |
| ☆ | **Star** | `S` | Draw a star on a vector layer |
| ─ | **Line** | `L` | Draw a straight line |
| ✒ | **Pen Path** | `K` | Draw a vector path point by point |
| **T** | **Text** | `T` | Click to place an editable text layer |
| ◉ | **Eyedropper** | `I` | Sample a color from the canvas into the primary well |

Each tool shows help and options in the right-panel **Tool** section when active.

### Brush presets

The Brush has four built-in styles:

- **Soft** — smooth round brush with opacity buildup (the default)
- **Pencil** — hard-edged, pixel-exact, ignores opacity for solid lines
- **Spray** — airbrush dots distributed across the brush radius
- **Marker** — layered ellipse passes with `multiply` blending for ink-like strokes

Pick a preset from the row at the top of the Tool panel when Brush is active. Your choice sticks between sessions.

### Color wells

Two color wells (Primary **P** and Secondary **S**) live next to the toolbar.

- Click a well to open your browser's own color picker
- `X` swaps primary and secondary
- In the **Palette** section of the **Properties** tab, use recent colors or 24 starter swatches, or type a hex value

### Color picker

Click a color box to open it: beside the hex values in **Palette**, in the Brush settings, or next to **Fill** and **Stroke** of a selected shape.

- Drag in the color field, or use the arrow keys (`Shift` moves by 10), and set **Hue** below it
- Type exact values as **HEX**, **RGB**, **HSL** or **HSV**
- Name a palette and press **Save color** to keep a color. The same name adds the next color to it, and the **×** beside a palette deletes it. Palettes stay in this browser
- `Esc` or a click outside closes the picker. A shape's new color is one undo step

---

## Layers

PixelForge supports **three layer types**:

- **Raster** — a pixel canvas, painted with brush/eraser or filled with an image
- **Vector** — an ordered list of shapes (rectangle, ellipse, polygon, star, line, pen path)
- **Text** — an editable string with font, size, weight, italic, color, and alignment

Each layer has **visibility**, **opacity** (0–100%), a **blend mode** (12 options from `source-over` through `difference`), and a **lock**. Layers stack bottom-to-top; higher entries in the Layers panel render on top.

### Layer actions (right panel → Layers section)

- **+ Raster / + Vector / + Text** — add a new empty layer
- **Duplicate** — copy the active layer with offset
- **Merge Down** — flatten the active layer onto the raster below it (only between adjacent raster layers)
- **Rasterize** — convert the active vector or text layer into a raster layer in place; raster layers are already pixels, so the action is disabled for them
- **↑ / ↓** — reorder
- **Drag** any layer row to reorder by drop
- **Rename** — edit the name at the top of the Layers section
- **Lock** — prevent accidental edits
- **Hide** — toggle visibility without deleting
- **Effects** — right-click a layer (or press and hold on touch) for **Drop Shadow**, **Glow** and **Blur Effect**; choose the same one again to turn it off

---

## Working with images

### Three ways to import

1. **Drag-and-drop** — drag an image file onto the canvas viewport. Drop multiple images at once to create one layer per file.
2. **Clipboard paste** — press `Ctrl+V` (`Cmd+V` on Mac) with an image in your clipboard (e.g., a screenshot from Snipping Tool or macOS Screenshot). PixelForge adds it as a new layer named "Pasted Image".
3. **File menu** — **File → Import Image** opens a file picker.

All three paths scale the image to fit the document, center it, and add it as a raster layer above the active one. Each import is one undo step.

### Adjust colors

**Image → Levels…** and **Image → Curves…** change the active raster layer, or only the selected part of it. The dialog previews every change before you press **OK**, and one undo takes it back.

- **Levels:** set the black point, white point and midtones against the histogram, and limit the output range.
- **Curves:** drag on the graph to add and move points. Arrow keys move the selected point, `Shift` moves it by 10, and `Delete` removes it. The sliders under the graph do the same.
- **Channel:** pick RGB for all colors together, or Red, Green or Blue alone. **Reset** clears the channel you are on.

The **Image** menu also has Brightness, Contrast, Hue, Saturation, Lightness, Threshold, Posterize, Gaussian Blur, Motion Blur and Noise, each with a preview and an amount, and Invert, Grayscale, Sepia and Sharpen, which apply at once. **Gaussian Blur…** goes from 0 to 50 pixels. The command palette (`Cmd/Ctrl+K`) runs them too, with quick amounts such as Brightness +18.

### Export

**Export** (top bar, or **File → Export**) opens the export dialog. PNG, JPG and WebP flatten all visible layers and match the canvas: layer opacity, blend modes and effects (shadow, glow, blur) all come through at every scale. SVG writes shapes as real lines (see [Export SVG](#export-svg-for-laser-live)). Options:

- **Format:** PNG, JPG, WebP or SVG
- **Scale:** (not SVG) 0.5x, 1x, 2x, 3x, or a custom multiplier from 0.1x to 8x
- **Quality:** for JPG and WebP
- **Filename**
- **Include Background:** (not SVG) turn off for a transparent PNG
- **Selected Region Only:** export just the active selection (available when a selection exists)

**Export Last** repeats your last export settings in one click.

To export only some layers, hide the others first.

#### Export SVG for Laser Live

Pick **SVG (shapes only)** as the format, then import the file in Laser Live. Rectangles, ellipses, polygons, stars, lines and pen paths arrive as real lines in their own colors, with nothing traced. The file also opens in any other vector app.

| In your document | In the SVG |
| --- | --- |
| Vector shapes, lines, pen paths | Exported with fill, stroke, width, layer opacity and blend mode |
| Painted pixels, imported images | Left out: pixels have no line data. Export a PNG instead |
| Text | Left out: PixelForge can't turn letters into outlines. Type it as a text clip in Laser Live, or export a PNG |
| Layer effects | The shapes export without them |
| Hidden layers | Left out |
| Shapes outside the canvas or selected region | Left out. Shapes that cross the edge export whole |
| White background | Never written: a laser would draw it as a box |

The dialog names every visible layer it will leave out before you export, and **Export** stays off when there are no shapes.

A laser draws outlines, not fills. Laser Live uses the stroke color, or the fill color when a shape has no stroke. Dark colors come out dim and black doesn't show, so pick bright strokes. By default Laser Live centers the drawing and scales it to fill the frame, so empty space around it isn't kept.

---

## Text

1. Pick the Text tool (`T`) and click anywhere on the canvas.
2. A text overlay opens with default "Text" selected — type to replace it.
3. Press **Enter** to commit (or click outside). Press **Shift+Enter** for a line break.
4. Press **Esc** to cancel; if the text is empty, the layer is deleted.

With a text layer selected, the right-panel **Text** section lets you change:

- **Font** — 8 options: 4 system fonts (Sans, Serif, Mono, Arial) + 4 Google Fonts (Inter, Playfair, JetBrains Mono, Roboto)
- **Size** — 1px to 512px
- **Weight** — Regular / Bold
- **Italic** — toggle
- **Color** — any hex color
- **Align** — left / center / right

Click **Edit Text** (or switch to Move tool and double-click the text — coming soon) to reopen the editor.

Move a text layer with the Move tool. Text layers save/load through the `.pforge` file and survive undo/redo.

---

## Selection

Three tools select pixels on the active raster layer: **Marquee** (`M`, rectangle), **Lasso** (`A`, freehand) and **Magic Wand** (`W`, similar color). The steps below use the marquee; the keyboard operations work for any selection.

1. Pick the Marquee tool (`M`).
2. Drag a rectangle over part of a raster layer. The marching-ants border confirms selection.
3. With Marquee or Lasso picked, drag inside the selection to **move** the pixels. They lift and float until you release or press Esc.

### Edits stay inside the selection

While something is selected, these change only the selected pixels:

| Respects the selection | Works on the whole layer or canvas |
|---|---|
| Brush, Eraser, Bucket Fill, Gradient | Move, shapes, text, layer opacity, blend modes and layer effects |
| Levels, Curves, Gaussian Blur and every other adjustment and filter | Crop, trim, rotate and flip |

- The selection limits every raster layer under it, not only the layer you drew it on.
- A stroke that misses the selection changes nothing, and PixelForge says so.
- Press `Esc` to deselect and edit anywhere again.

### Shape the selection

Find these in the **Edit** menu, by right clicking the canvas, or in the command palette:

- **Invert Selection** swaps what is selected and what isn't
- **Feather Selection…** softens the edge, so edits fade out across it
- **Expand Selection…** and **Contract Selection…** move the edge out or in by 1 to 100 pixels

Shaping a selection isn't an undo step. The moving outline shows where a pixel is at least half selected.

**Keyboard ops** (while a selection is active):

| Keys | Action |
|---|---|
| `Ctrl+C` / `Cmd+C` | Copy pixels to internal clipboard |
| `Ctrl+X` / `Cmd+X` | Cut (copy + clear region) |
| `Ctrl+V` / `Cmd+V` | Paste as a new raster layer |
| `Delete` / `Backspace` | Clear pixels in the selection |
| `Esc` | Commit any move, then deselect |
| `Ctrl+Shift+A` / `Cmd+Shift+A` | Deselect without changing the active layer or tool |
| `←↑↓→` | Nudge selection 1 pixel (hold **Shift** for 10) |

Switching to any other tool commits a floating selection automatically — no "accidentally lost my move" moment.

Notes:
- You draw a selection on the **active raster layer**. Vector and text layers are ignored.
- The clipboard is internal to PixelForge; it doesn't write to your OS clipboard.
- Pasting anywhere in PixelForge with an image in your system clipboard still imports that image (drag-drop style).
- PixelForge does not support multi-select layer operations; rasterize applies to one active layer at a time.

---

## AI generate

PixelForge can generate images from a text prompt directly into a new layer. You bring your own API keys — nothing is uploaded or hosted by PixelForge.

### First-time setup

1. Choose **File → Generate Image** (or **Generate** in the ☰ sheet on compact screens).
2. Click **Settings** (opens the AI Settings modal).
3. Paste your **Anthropic API key** (used to refine the prompt).
4. Leave **Claude model** empty to use the default, `claude-sonnet-4-6`, or type any Claude model ID your key can use. Another model can cost more or less per prompt, and PixelForge lets it use its own maximum output.
5. Paste your **Replicate API key** (used to render the image).
6. Paste the URL of a **CORS proxy** you run yourself that forwards requests to `api.replicate.com`. Replicate's API does not send CORS headers, so the browser cannot call it directly; without a proxy every generation fails at the request step.
7. Click **Save**. Keys and the other AI settings are stored in this tab's session storage only and are cleared when the tab closes.

Get keys from:
- **Anthropic:** https://console.anthropic.com/ → API Keys
- **Replicate:** https://replicate.com/account/api-tokens

Your keys never enter `.pforge` save files or autosaved drafts. The Anthropic key goes only to `api.anthropic.com`. The Replicate key transits the CORS proxy you configured, so only use a proxy you control.

### Generating

1. Choose **File → Generate Image**.
2. Type a short prompt. "Foggy mountain at dawn, watercolor" works fine — Claude refines it into a detailed prompt before sending.
3. Pick an aspect ratio (1:1, 3:2, 2:3, 16:9).
4. Click **Generate**. Allow 10–60 seconds depending on the model and server load.
5. The result lands as a new raster layer named `AI: {prompt}`.

**Cancel** stops in-flight requests. **Settings** reopens the keys modal without losing your prompt.

### Clearing keys

Open AI Settings and click **Clear keys**. This wipes the namespace; all future generations will need keys re-entered, and **Claude model** goes back to the default.

### Costs

Each generation makes two calls:
1. One Claude API call (prompt refinement, prompt-cached after the first call — very cheap). With your own **Claude model** it also looks up that model first, and sends the call a second time if the model does not accept a forced tool call
2. One Replicate prediction (pricing depends on model; SDXL is ~$0.001–0.01 per image)

PixelForge does not track or limit your usage. Monitor your provider dashboards.

---

## Saving and autosave

### Project files

**Save** (`Ctrl+S` / `Cmd+S`) writes a `.pforge` file.

- **Chrome / Edge / Opera** — saves directly to the same file on subsequent saves (File System Access API)
- **Firefox / Safari** — downloads a new copy each time (browser limitation)

`.pforge` is a JSON file with embedded PNG data. It round-trips all layers (raster pixels, vector shapes, text) without loss. Files from older versions of PixelForge (v1 and v2) still open.

### Autosave

PixelForge continuously autosaves a draft to your browser's IndexedDB. If you close the tab with unsaved changes, reopening within 30 days shows a recovery banner. Click **Recover** to restore.

Discarding the recovered draft, or saving/reloading a fresh project, clears the autosave slot.

**The autosave never includes AI API keys.**

---

## Keyboard shortcuts

### Tools
| Key | Tool |
|---|---|
| `V` | Move |
| `H` | Hand |
| `M` | Marquee Select |
| `A` | Lasso Select |
| `W` | Magic Wand |
| `B` | Brush |
| `E` | Eraser |
| `G` | Bucket Fill |
| `N` | Gradient |
| `R` | Rectangle |
| `O` | Ellipse |
| `P` | Polygon |
| `S` | Star |
| `L` | Line |
| `K` | Pen Path |
| `T` | Text |
| `I` | Eyedropper |

### Editing
| Keys | Action |
|---|---|
| `Ctrl/Cmd + Z` | Undo (up to 80 steps) |
| `Ctrl/Cmd + Shift + Z` / `Ctrl/Cmd + Y` | Redo |
| `Ctrl/Cmd + D` | Duplicate selected shape, or duplicate active layer if no shape is selected |
| `Ctrl/Cmd + S` | Save |
| `Ctrl/Cmd + K` | Command palette: type to search, `↑` `↓` to choose, `Enter` to run |
| `Ctrl/Cmd + C` / `X` / `V` | Copy / cut / paste (marquee selection or clipboard image) |
| `Delete` / `Backspace` | Delete selected shape or clear marquee |
| `Esc` | Deselect / commit floating marquee / cancel text edit |
| `X` | Swap primary/secondary colors |
| `[` / `]` | Decrease / increase brush size |
| `←↑↓→` | Nudge marquee selection 1 px (+Shift = 10 px) |

### Viewport
| Keys | Action |
|---|---|
| `Space + drag` | Pan viewport |
| Mouse wheel | Zoom to cursor |
| `Ctrl/Cmd + =` / `Ctrl/Cmd + -` | Zoom in / out |
| `Ctrl/Cmd + 0` | Fit document to view |

### Text edit (when overlay is open)
| Keys | Action |
|---|---|
| `Enter` | Commit |
| `Shift + Enter` | New line |
| `Esc` | Cancel |

---

## Tips

- **Hold `Space` while using any tool** to temporarily pan. Your tool comes back on release.
- **Switch between raster and vector work quickly** — PixelForge highlights the "likely" layer in the Layers panel based on your current tool. Click that highlight or let the app auto-switch.
- **Use Suggested Next** on a blank canvas — the Tool tab offers **Start Painting**, **Add Shape** and **Import Image** as one-click starts.
- **Blend modes** live in the Layers section under each layer's row. `Multiply` darkens, `Screen` lightens, `Overlay` adds contrast — same as Photoshop.
- **Lock the background layer** before detailed work to avoid accidental edits.
- **Fit the canvas to view** with the **Fit** button in the top-right menu or pick it from zoom controls.
- **Drag-drop beats Import** for quick reference images — just drop the file onto the canvas.
- **Undo is generous** (80 steps) — experiment freely.

---

## Browser support

| Browser | Notes |
|---|---|
| **Chrome / Edge / Opera** | Full support including direct `.pforge` file save |
| **Firefox** | All features; save falls back to download |
| **Safari** | All features; save falls back to download |

PixelForge requires a modern browser with Canvas 2D, IndexedDB, and File System Access API support (the last one is optional — fallback works everywhere).

**Known issues:**
- On iOS Safari, complex brush strokes on large canvases may stutter
- Google Fonts (Inter, Playfair, JetBrains Mono, Roboto) require an internet connection to load on first use

---

## Troubleshooting

**"I lost my work after closing the tab."**
Reopen PixelForge. If your browser's IndexedDB is intact, you'll see a Recover banner at the top right. Click Recover.

**"My saved file won't open."**
PixelForge loads `.pforge` files (JSON). If you renamed or truncated the file, open it in a text editor to verify it starts with `{"v":`. Files from versions 1–3 are supported.

**"The canvas is blank after drawing."**
Check that the active layer is **visible** (eye icon not crossed out) and has **opacity > 0** in the Layers panel. Blend modes like `multiply` on a fully-transparent canvas can also produce no visible output.

**"The Brush tool flashes red and says 'Select a raster layer'."**
The Brush works only on raster layers. Add one via **+ Raster** in the Layers section, or let PixelForge auto-switch by clicking the highlighted layer.

**"AI Generate says 'Set your API keys'."**
Open **File → Generate Image → Settings** and paste both keys. Keys are stored in this tab's session storage, so a new tab or a restarted browser needs them again.

**"AI generation says it could not reach Replicate."**
Replicate blocks direct browser calls. Set the CORS proxy URL in AI Settings to a proxy you run that forwards to `api.replicate.com`.

**"Anthropic rejected the model."**
The Claude model named in the message is unknown, retired, not open to your key, or can't do this request. Open **AI Settings** and change **Claude model**, or empty the field to use the default.

**"AI generation failed."**
- Check your key validity on the provider dashboard
- Check your provider balance/quota
- Check your browser console for CORS or network errors
- Try a simpler prompt or smaller aspect ratio

**"The .pforge file saved but didn't update next time I saved."**
Firefox and Safari don't support direct file-save; each save downloads a new copy. Use Chrome/Edge/Opera for edit-and-save workflow against a single file.

**"Text layer looks like a default system font, not the Google Font I picked."**
Give Google Fonts a moment to load on first open. If the connection is slow, the fallback system font renders briefly.

---

## Where to learn more

- **Live app:** https://davehomeassist.github.io/PixelForge/
- **Source:** https://github.com/DaveHomeAssist/PixelForge
- **License:** MIT
