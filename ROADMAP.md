# PixelForge Product Roadmap

Last updated: 2026-12-23
Baseline commit: [`c0894ef`](https://github.com/DaveHomeAssist/PixelForge/commit/c0894ef) (`main`)
Live site: https://davehomeassist.github.io/PixelForge/
Work queue: [QUEUE.md](QUEUE.md)

This file sets the order of the phases and what proves each one finished. [QUEUE.md](QUEUE.md) holds the tasks agents claim, and it wins on task status. Phases carry no dates. Release numbers show order. They are not version numbers: the repo has two older tags, `v1.1.0` and `v1.2.0`, from April 2026. [CHANGELOG.md](CHANGELOG.md) lists what shipped and when.

| Marker | Meaning |
| --- | --- |
| 🎬 | Ready to begin |
| 🔵 | Planned or queued |
| 🟣 | Waiting on a decision |
| 🟤 | Deliberately deferred |
| 🌐 | Live, with evidence |

## Vision

PixelForge is a **general image editor in the browser**: paint, edit images, add shapes and text, and export, with nothing to install. The editor has to be trustworthy before it gets broader, so gaps that make it less useful come before Photoshop parity.

### Facts
- Runs fully in the browser; projects save to a local `.pforge` file
- Raster, vector and text layers on one canvas
- Exports PNG, JPG, WebP, and SVG for shapes
- One public address: https://davehomeassist.github.io/PixelForge/

## Release 1.1: Trust the Basics
status: 🌐
goal: What the canvas shows is what the export contains, every message is readable, and a new file starts clean.

Shipped Dec 23 in [PR 103](https://github.com/DaveHomeAssist/PixelForge/pull/103) `c3cb5b3`, with the onboarding layout in the change after it. The browser checks named below run in CI on every pull request and every code push to `main`.

### Fix what misleads
- [🌐] **Export matches the canvas**: draw both with one shared function, so shadow, glow, blur and blend modes reach PNG, JPG and WebP. Q-017
- [🌐] **Readable messages**: give pop up messages and the draft recovery box readable contrast. Q-018
- [🌐] **Clean first click**: stop starter tip buttons painting a dot on the canvas. Q-019
- [🌐] **Hide stand in controls**: remove the mask and clipping toggles until Release 1.4 makes them real. Q-020

### Layout and first run
- [🌐] **No page scroll** on the editor and launcher at 920 px and below. Q-003
- [🌐] **Onboarding canvas size** confirmed in a browser. Q-004
- [🌐] **Arrow keys** in the command palette. Q-005

### Delivery and proof
- [🌐] **Safe shared main**: queue edits do not redeploy, and each deploy ships the commit CI tested. Q-001, Q-002
- [🌐] **File workflows proven** with real files from save to export. Q-008
- [🌐] **Guides and version stay true** through a sync test and a real version badge. Q-010, Q-011

### Exit gate
- [🌐] A test exports every layer effect and blend mode, and every one matches the canvas pixels
- [🌐] Messages and the draft recovery box pass 4.5 to 1 contrast in every theme: lowest measured 6.87
- [🌐] The page does not scroll at 820x700, 820x1180, 390x844 and 844x390, and every control is still in reach
- [🌐] A `.pforge` file with raster, vector and text layers saves and opens with 100% of its content: every field and every pixel compared

## Release 1.2: Edit Photos in Place
status: 🌐
goal: Change part of a photo without touching the rest, with the adjustments a photo needs.

Shipped Dec 23 in [PR 106](https://github.com/DaveHomeAssist/PixelForge/pull/106), except the hidden adjustments menu, which waits on Dave.

### Stay inside the selection
- [🌐] **Brush, eraser, bucket and gradient** change only selected pixels. Q-006, Q-007
- [🌐] **Adjustments and filters** respect the selection too. Q-023
- [🌐] **Shape the selection**: invert, feather, expand and contract. Q-024

### Adjust
- [🌐] **Working blur strength**: 0 leaves the picture alone, and more blurs more. Q-021
- [🟣] **Release the hidden adjustments**: Dave decides; the blur fix it waited for is in. Q-013
- [🌐] **Levels and Curves** with live preview. Q-025

### Exit gate
- [🌐] With a lasso selection active, zero pixels outside it change for every paint, fill, adjustment and filter: compared pixel by pixel in CI
- [🌐] Levels and Curves preview live and undo in 1 step
- [🟣] Zero finished features sit behind a flag that has no switch: open until Q-013 is decided

## Release 1.3: Vector and Laser Live
status: 🎬
goal: Draw in PixelForge and hand Laser Live a file that carries every line.

Laser control stays in [Laser Live](https://github.com/DaveHomeAssist/lasercube-control). PixelForge hands over a file and nothing more.

### Shipped [log]
- [🌐] **SVG export** of shapes and lines, read by Laser Live's own importer. [PR 102](https://github.com/DaveHomeAssist/PixelForge/pull/102) `c0894ef`

### File format first
- [🔵] **Next `.pforge` version**: agree it once, so curved paths and the masks in Release 1.4 share one upgrade

### Draw and exchange
- [🔵] **Real pen tool** with curves and editable points; today it stores two point lines
- [🔵] **Text to outlines**, for fonts PixelForge ships itself
- [🔵] **Open an SVG as editable shapes**; today it becomes a picture
- [🔵] **Select several shapes**, then align and distribute them

### Exit gate
- [🔵] A drawing with curves and text loads in Laser Live with every line in place
- [🔵] An SVG exported from PixelForge opens again with every shape editable
- [🔵] 1 exported file runs on the real laser; so far only the importer has been tested

## Release 1.4: Layers That Hold
status: 🔵
goal: Make edits reversible, and keep them the same after saving, reopening and exporting.

### Layers
- [🔵] **Painted masks**, saved with the file
- [🔵] **True clipping** to the layer below
- [🔵] **Adjustable effects**: shadow, glow, blur and stroke with settings
- [🔵] **Adjustment layers** that can be changed later
- [🔵] **Layer groups**

### Exit gate
- [🔵] Every older `.pforge` file opens and looks the same
- [🔵] A painted mask matches on every surface: canvas, reopened file and export

## Pillars

1. **Same everywhere**: the canvas, the saved file and the export agree.
2. **No stand ins**: a control does what its name says, or it stays hidden.
3. **Files are the handoff**: other apps receive a file, and each app keeps its own job.
4. **Older files keep opening**: every format change carries an upgrade path.

## Side lane: AI generate

This blocks no release. It runs in this order: a model setting (Q-009), the SDK update (Q-014), then one real run from prompt to image layer (Q-015). It is finished when that run is recorded.

## Undecided: video

No video work is committed. Earlier planning put a video timeline out of scope.

| Option | What it gives | What it costs |
| --- | --- | --- |
| Leave video to Laser Live | Laser clips, which its Video studio already trims | No finished videos from PixelForge |
| Trim one clip and add overlays | Finished clips with PixelForge layers on top | A project format with time in it; undo and autosave assume one still image |
| Join clips on a timeline | A small video editor | Close to a second app: timeline, audio sync, matched frame rates |

Recommended: revisit after Release 1.2. If video goes ahead, the time based project format comes first.

## Stand ins to replace

| Stand in | Replaced in |
| --- | --- |
| Mask is a fixed 5% inset, and clipping does not clip | Hidden since 1.1, real in 1.4 |
| Hidden adjustments still run from the command palette, so the flag hides only the menu | Q-013 |
| Six feature flags that nothing reads | Q-013 |
| Model name fixed in the code | Side lane |

## Out of scope

- **Not planned**: PSD files, CMYK and Lab color, 16 and 32 bit color, Camera Raw, 3D, plugins, cloud sync.
- **Later, not ordered**: clone and heal brushes, resizable panels, custom brush bristles, a comparison with Photoshop, GIMP and Canva, and the rest of the July 2026 editor redesign.
