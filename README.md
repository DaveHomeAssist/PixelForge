# PixelForge

**Live demo:** https://davehomeassist.github.io/PixelForge/

PixelForge is a layered image editor in your browser: paint, edit images, add shapes and text, and export PNG, JPG or WebP. Nothing to install. It saves to a local `.pforge` project file and autosaves to IndexedDB for crash recovery.

## Features

- **Raster tools:** Brush (Soft, Pencil, Spray, Marker presets), Eraser, Bucket Fill, Gradient
- **Selection tools:** Marquee, Lasso, Magic Wand (raster layers), with invert, feather, expand and contract. Paint, fills and adjustments stay inside the selection
- **Adjustments:** Levels and Curves with live preview, plus 14 more adjustments and filters, from Brightness to Noise, in the Image menu
- **Color picker:** HEX, RGB, HSL and HSV values, recent colors and named palettes
- **Vector tools:** Rectangle, Ellipse, Polygon, Star, Line, Pen Path
- **Universal tools:** Move, Hand, Text, Eyedropper
- Raster, vector and text layers with visibility, lock, opacity and 12 blend modes
- Image menu: resize canvas, crop to selection, trim, rotate 90, flip
- Undo/redo (80-entry history) and a command palette (`Cmd/Ctrl+K`)
- Import by drag and drop, clipboard paste or **File → Import Image**
- Export PNG, JPG or WebP with scale, quality, background and selected-region options
- Export shapes, lines and pen paths as SVG, with real lines and colors for Laser Live and other vector apps
- Project save/load as `.pforge` via the File System Access API (browser download fallback)
- IndexedDB autosave with draft recovery
- Keyboard shortcuts for every tool
- Mobile/compact UI for small viewports
- Apple Pencil / stylus input with pressure-sensitive brushes and palm rejection
- Optional AI generate: bring your own Anthropic and Replicate keys (see Security notes)

## Documentation

- Product roadmap: [ROADMAP.md](./ROADMAP.md), with claimable tasks in [QUEUE.md](./QUEUE.md)
- Changelog and version history: [CHANGELOG.md](./CHANGELOG.md)
- In-app guide: [#/guide](https://davehomeassist.github.io/PixelForge/#/guide) (source: `src/pages/GuidePage.jsx`)
- Long-form guide: [docs/USER_GUIDE.md](./docs/USER_GUIDE.md)
- Feature flag status: [docs/PHASE_6_5_RELEASE_NOTES.md](./docs/PHASE_6_5_RELEASE_NOTES.md)
- May 2026 UI audit with current status: [docs/UI_AUDIT_2026-05-04.md](./docs/UI_AUDIT_2026-05-04.md)

## Browser support

- **Chrome / Edge / Opera** — full features including `.pforge` save (File System Access API)
- **Firefox** — all features except direct file save; falls back to downloading
- **Safari** — same as Firefox

## Development

Requires Node 22+ and npm 10+.

```bash
npm install
npm run dev
```

Use Node 22, 23, or 24. The repo pins `22` in `.nvmrc` and `.node-version`, and install / build scripts now fail fast on unsupported runtimes instead of surfacing tool-specific crashes.

Build:
```bash
npm run build
```

Full local CI check (lint + test + build):
```bash
npm run ci
```

Browser visual smoke (builds, serves the preview, and drives headless Chrome across desktop, tablet, and phone viewports):
```bash
npm run smoke:visual
```

CI on `main` runs lint, tests, build, the bundle budget, and the browser visual smoke. Deployment to GitHub Pages is handled by `.github/workflows/deploy-pages.yml` after CI succeeds on `main`, with a manual dispatch fallback; a post-deploy health check then verifies the published page carries the build stamp for the deployed commit (`<meta name="pixelforge-build">`, injected at build time) and that its hashed script/stylesheet assets load (`npm run check:deploy` runs the same check locally; pass `--expect-build <sha>` to enforce the stamp).

## Security notes

AI provider keys are stored in browser `sessionStorage`, scoped to the current tab and cleared when it closes. They are not written into `.pforge` project files or autosave drafts. GitHub Pages serves every project on an account from a single origin, so origin-wide `localStorage` is deliberately avoided for keys (any sibling deployment could read it); a legacy `localStorage` copy is migrated into session storage and removed on first use. Any JavaScript running on the origin during the session can still read the keys, so use keys with narrow permissions and rotate them if the browser profile or deployed origin is compromised.

Replicate's API does not send CORS headers, so live image generation from the browser requires a user-supplied CORS proxy (set in AI Settings) that forwards requests to `api.replicate.com`. Run the proxy yourself — the provider key transits it.

Google Fonts are loaded from Google-hosted CSS. Subresource integrity is not applied because Google rotates that stylesheet; self-host fonts if this moves into a stricter production environment.

## Repository hygiene

Avoid keeping the working tree in an iCloud-synced Desktop folder. iCloud can create duplicate `* 2.*` files in build outputs or dependency folders, which makes diffs and CI failures harder to reason about. A local path such as `~/Code/pixel-forge` is safer for day-to-day development.

## History

The git log and closed pull requests are the change record. [implementation_plan.txt](./implementation_plan.txt) is the archived April to October 2026 stabilization log.

## License

[MIT](./LICENSE)
