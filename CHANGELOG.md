# Changelog

All notable changes to [PixelForge](https://davehomeassist.github.io/PixelForge/) are documented here, newest first.

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Written on December 23, 2026 from the git history, the two release tags and the pull requests. Every date is the day the change reached `main`.

Two versions were tagged, 1.1.0 and 1.2.0, both in April 2026. Work since then has no version number, so each block carries its date. The names in brackets are the release names in [ROADMAP.md](ROADMAP.md), which are not version numbers.

## [Unreleased]

### Added
- Added a Claude model field to AI Settings; empty uses `claude-sonnet-4-6`, as before. Another model uses its own maximum output ([issue 94](https://github.com/DaveHomeAssist/PixelForge/issues/94))

### Changed
- Named the model and the AI Settings field in the error when Anthropic rejects the model
- Refined prompts with models that do not accept a forced tool call

## [Unversioned] 2026-12-23: Adjustments menu and color picker

[PR 107](https://github.com/DaveHomeAssist/PixelForge/pull/107), [PR 108](https://github.com/DaveHomeAssist/PixelForge/pull/108), [PR 109](https://github.com/DaveHomeAssist/PixelForge/pull/109)

### Added
- Added Brightness, Contrast, Hue, Saturation, Lightness, Threshold, Posterize, Gaussian Blur, Motion Blur, Noise, Invert, Grayscale, Sepia and Sharpen to the Image menu
- Added Hue, Lightness, Motion Blur and Noise to the command palette
- Added a color picker with HEX, RGB, HSL and HSV values, recent colors and named palettes, for the primary and secondary colors, the brush and a shape's fill and stroke

### Changed
- Opened project files that have no version number
- Kept guides and view settings that a project file carries when it is saved again; the editor can't draw guides yet
- Fitted the Image menu on short screens
- Removed the nine preview flags and the preview badge

### Fixed
- Added only the color a drag ends on to the recent colors, not every color it passes
- Updated a shape's size, position and color fields after an undo or redo; they kept the undone values

## [Unversioned] 2026-12-23: Edit Photos in Place (roadmap 1.2)

[PR 106](https://github.com/DaveHomeAssist/PixelForge/pull/106)

### Added
- Added Levels and Curves to the Image menu and the command palette, for all channels or one, with a live preview
- Added Invert, Feather, Expand and Contract Selection to the Edit menu, the canvas menu and the command palette
- Added an outline that follows the real shape of a lasso, wand, inverted or feathered selection

### Changed
- Kept the brush, eraser, bucket and gradient inside the active selection, along with every adjustment and filter
- Showed a message when a stroke or a click lands outside the selection, and left the undo history alone
- Raised the Gaussian Blur limit to 50 pixels and opened its dialog from the command palette

### Fixed
- Made the Gaussian Blur slider change the result; every setting blurred the same before
- Stopped clear pixels from darkening the edges of a blurred picture
- Stopped the bucket from freezing the page when the fill color was close to the color it replaced
- Kept the starter tips away after an undo empties the canvas; they covered it and took the next press
- Lined up a lasso drawn past the edge of a layer with the pixels under it
- Let a new marquee or lasso start in the unselected corner of an odd shaped selection

## [Unversioned] 2026-12-23: Trust the Basics (roadmap 1.1)

[PR 103](https://github.com/DaveHomeAssist/PixelForge/pull/103), [PR 104](https://github.com/DaveHomeAssist/PixelForge/pull/104), [PR 105](https://github.com/DaveHomeAssist/PixelForge/pull/105)

### Added
- Added the app's real version number to the home page

### Changed
- Hid the mask and clipping switches until they do what their names say; older files that use them still open
- Fitted the editor, the home page and every onboarding step on one screen
- Made the arrow keys and Enter work in the command palette

### Fixed
- Matched PNG, JPG and WebP exports to the canvas, with shadows, glows, blurs and blend modes
- Kept moved selection pixels when a project is saved, autosaved or undone in the middle of a move
- Kept shadow, glow and blur effects on raster layers in autosaved drafts
- Made pop up messages and the draft recovery box readable
- Stopped the starter tip buttons from painting a dot on the canvas

## [Unversioned] 2026-12-23: SVG export

[PR 102](https://github.com/DaveHomeAssist/PixelForge/pull/102)

### Added
- Added SVG export of shapes, lines and pen paths as real lines, ready for Laser Live and other vector apps

## [Unversioned] 2026-12-20: Guides match the editor

### Changed
- Updated both user guides to cover all 17 tools

## [Unversioned] 2026-12-14: One description

### Changed
- Described PixelForge as a general image editor everywhere, link previews included

## [Unversioned] 2026-12-06: Audit fixes

### Added
- Added a way back to Home from the editor, with a question first when work is unsaved

### Changed
- Put the desktop editor on one screen with no page scroll
- Shortened the starter tips on small screens and hid them after the first press on the canvas
- Named every slider for screen readers and marked chosen presets with more than color

### Fixed
- Showed the editor menu on tablets, so File, Save, Open and Export can be reached
- Let AI image requests reach the proxy a user sets up
- Kept the guide's contents links on the guide page
- Opened transparent, dark and accent backgrounds as chosen on the home page
- Made the command palette readable

## [Unversioned] 2026-12-04: Simpler home page

### Changed
- Simplified the home page

## [Unversioned] 2026-09-10: Honest home page

### Fixed
- Opened the canvas size picked on the home page instead of always 1200 by 800
- Removed made up recent files from the home page

## [Unversioned] 2026-08-26: Safer files and keys

### Added
- Added a proxy setting for AI images, since Replicate refuses requests straight from a web page

### Security
- Limited AI keys to the current tab, and removed the older copy kept in the browser
- Limited the size and content of opened project files, so a damaged or hostile file fails with a clear message

## [Unversioned] 2026-07-04: Apple Pencil

### Added
- Added Apple Pencil and stylus drawing, with pressure and palm rejection

## [Unversioned] 2026-07-02: Home, onboarding and guide

### Added
- Added a home page, onboarding, a brand page and a user guide inside the app
- Added tabs to the right panel: Tool, Layers, Properties and History
- Added a banner that says why a tool can't work on the active layer and offers a fix

### Changed
- Changed the editor to its current dark look
- Improved keyboard access to layer rows

## [Unversioned] 2026-05-02 to 2026-05-04: Layers and keyboard

### Added
- Added rasterize for vector and text layers, with undo

### Changed
- Zoomed toward the cursor
- Kept keyboard focus inside open dialogs and read messages out to screen readers

## [Unversioned] 2026-04-28: The full toolbar

### Added
- Added Bucket Fill, Gradient, Lasso Select, Magic Wand, Polygon, Star, Pen Path and Hand
- Added the command palette, history panel, right click menus and export dialog
- Added crop, trim, rotate and flip for the whole canvas

### Fixed
- Fixed copy, cut and paste of selected pixels

## [1.2.0] - 2026-04-23

### Added
- Added text layers that stay editable
- Added marquee selection with copy, cut and paste of pixels
- Added AI image generation with a user's own keys
- Added brush presets
- Added project file format 3; files from formats 1 and 2 still open

## [1.1.0] - 2026-04-22

First tagged version, covering the work since the first commit on April 8, 2026.

### Added
- Added the layered editor: move, brush, eraser, rectangle, ellipse, line and eyedropper
- Added the MIT license

### Fixed
- Fixed a crash when drawing a rectangle or ellipse with an outline

[Unreleased]: https://github.com/DaveHomeAssist/PixelForge/compare/v1.2.0...main
[1.2.0]: https://github.com/DaveHomeAssist/PixelForge/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/DaveHomeAssist/PixelForge/releases/tag/v1.1.0
