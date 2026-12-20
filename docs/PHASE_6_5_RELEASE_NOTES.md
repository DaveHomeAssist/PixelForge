# PixelForge Phase 6.5 Release Notes

Status: Draft (gating table below verified against main on 2026-12-20)

## Summary

Phase 6.5 tracks Tier 2 feature parity behind `uiPrefs.tier2Flags`. Flags default on in local development and off in production/test builds until the release flip.

## Planned User-Facing Areas

- Filters and adjustments
- HSL/HSV color picker and saved palettes
- Advanced raster selections
- Gradient tool
- Expanded vector shapes and multi-select
- Workspace aids: grid, snap, rulers, guides, 1:1 preview
- Pressure brush dynamics

## Release Gate

- `npm run lint`
- `npm test`
- `npm run build`
- `npm run budget`
- Bundle delta no more than +25 kB gzip from the Phase 6 baseline

## Current Gating (verified 2026-12-20)

`DEFAULT_TIER2_FLAGS` in `src/constants.js` turns every flag on in local development and off in production and test builds. No settings UI changes them. Only three flags are read by the app; the other six are declared but unused, so their features ship to production regardless.

| Flag | Read by | Production behavior |
|---|---|---|
| `adjustments` | `src/components/EditorMenu.jsx` | Hidden: Image menu adjustments do not appear |
| `colorStack` | `src/PixelForge.jsx` | Hidden: color stack UI does not appear |
| `serializationV2` | `src/hooks/useDocumentController.js` | Off: guides and view prefs are not read from `.pforge` files |
| `hslPicker` | not read | Ships: HSL/HSV picker tabs are always available |
| `gradient` | not read | Ships: Gradient tool is always available |
| `lasso` | not read | Ships: Lasso tool is always available |
| `multiSelect` | not read | Not gated (feature itself not re-checked) |
| `workspace` | not read | Not gated (grid, rulers and snap prefs exist; UI not re-checked) |
| `pressure` | not read | Ships: pen pressure always applies to brushes |

Open decision: either complete the release flip for the three gated areas or wire the six unused flags, then remove whichever flags no longer gate anything.
