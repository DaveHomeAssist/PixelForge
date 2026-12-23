# PixelForge Phase 6.5 Release Notes

Status: Released on 2026-12-23. The preview flags are gone

## Summary

Phase 6.5 tracked Tier 2 feature parity behind `uiPrefs.tier2Flags`. All nine flags were removed on 2026-12-23, so everything below that is built is on for everyone.

## Planned User-Facing Areas

- Filters and adjustments
- HSL/HSV color picker and saved palettes
- Advanced raster selections
- Gradient tool
- Expanded vector shapes and multi-select
- Workspace aids: grid, snap, rulers, 1:1 preview (guides are not built)
- Pressure brush dynamics

## Release Gate

- `npm run lint`
- `npm test`
- `npm run build`
- `npm run budget`
- Bundle delta no more than +25 kB gzip from the Phase 6 baseline

## What the flags held back

| Flag | What happened on release |
|---|---|
| `adjustments` | 14 items, Brightness to Noise, are in the Image menu for everyone |
| `colorStack`, `hslPicker` | The color picker opens from the Palette, the Brush settings and a shape's Fill and Stroke |
| `serializationV2` | Files with no version number open. Guides and view settings that a `.pforge` file carries are checked, kept and written back |
| `gradient`, `lasso`, `multiSelect`, `workspace`, `pressure` | Nothing read these flags, so removing them changes nothing |

The editor has no way to draw, show or snap to guides. `serializationV2` only covered reading them from a file, and no version of PixelForge writes them on its own.

A stored `uiPrefs.tier2Flags` from an earlier visit is dropped when preferences load.
