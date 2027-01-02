# PixelForge Queue (`DaveHomeAssist/PixelForge`)

> **One task list:** `DB | Agent Work Queue` in Dave's Notion is the task list for every agent, and its page holds the full rules. This file is this repo's claim lock and working copy of those rows. Claim here first by push, then set the matching row (Queue Key `PixelForge/Q-001`) to agree. Every new task gets a row too. Close both in the same session, with the date, the result and a commit or PR link. If the two disagree, check git and the PR, then correct both. If you cannot write to Notion, update this file and say so in your report.

> **How to Claim (Cross-Agent Protocol: Grok Bot, Codex, Claude):**
> Canonical protocol: `/home/box/Dave/queues/CLAIM-PROTOCOL.md`. If your machine cannot open that path, the steps below are enough.
> 1. Sync first: `git fetch origin && git pull --rebase origin main`.
> 2. Pick the highest priority `open` task whose dependencies are `done` (or reclaim a `claimed` task whose `lease_until` is expired by >15m with no branch/PR commits in 30m).
> 3. Set `status: claimed`, `claimed_by: <agent>:<host-or-bot>`, `claimed_at`, `lease_until` (+2h). Commit `queue: claim Q-XXX (<agent>)` and push to `main`. On conflict, rebase and pick another `open` task. Never force push or overwrite an active claim.
> 4. Work on a feature branch. Before merging, run `npm run lint`, `npm run test`, `npm run build` and `npm run budget` on Node 22. Prefer a tested fast forward to `main`; if you open a PR to get CI, merge it in the same session once green and leave none open. Then mark `[x]` / `status: done` (or `status: blocked` with the exact blocker) and push `queue: complete Q-XXX (<agent>)`.
> 5. **Never run autonomously:** spending, destructive deletions, external sends, runner registration, or hardware rig changes. Notion writes are allowed. Tasks marked `blocked` on Dave are not claimable.

- **Window:** Tue Dec 22, 2026 to Tue Jan 5, 2027 (2 week scope is an estimate; no capacity figure recorded)
- **Baseline:** `main` at [`bdbae97`](https://github.com/DaveHomeAssist/PixelForge/commit/bdbae97) (docs reconciled, Dec 20; CI, Pages deploy and health green)
- **Sources:** open issues [#91](https://github.com/DaveHomeAssist/PixelForge/issues/91) to [#97](https://github.com/DaveHomeAssist/PixelForge/issues/97), [PR 89](https://github.com/DaveHomeAssist/PixelForge/pull/89), [implementation_plan.txt](implementation_plan.txt) (archived log, nothing open), [docs/PHASE_6_5_RELEASE_NOTES.md](docs/PHASE_6_5_RELEASE_NOTES.md), [docs/UI_AUDIT_2026-05-04.md](docs/UI_AUDIT_2026-05-04.md), the Dec 20 audit, and the Notion roadmap, task and bug rows for PixelForge
- **Roadmap:** [ROADMAP.md](ROADMAP.md) sets the phase order and what finishes each phase. This file holds the claims and matches the Agent Work Queue rows.
- **Order:** take tasks top to bottom; the P label in `notes:` shows importance. Week 1 is Phases A, A2 and B, Week 2 is Phases C and D. IDs are not in order: Q-017 to Q-025 were added on Dec 23.
- **Live effect:** any merge to `main` that passes CI redeploys https://davehomeassist.github.io/PixelForge/. Check the live page after each code merge.

---

## Phase A: Make `main` safe to share (Week 1, Dec 22 to 28)

- [x] **Q-001**: Stop queue only commits from running CI and redeploying Pages (proposed)
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T04:06:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#103](https://github.com/DaveHomeAssist/PixelForge/pull/103)
  - `done_when:` A push that changes only `QUEUE.md` starts neither CI nor a Pages deploy, a push that changes code still starts both, and [AGENTS.md](AGENTS.md) has a one line pointer to this file.
  - `notes:` P1. Proposed: no backlog source. Needed because every claim is a push to `main`, and [.github/workflows/ci.yml](.github/workflows/ci.yml) runs on every push to `main`, which then triggers [.github/workflows/deploy-pages.yml](.github/workflows/deploy-pages.yml). Likely fix: `paths-ignore: ['QUEUE.md']` on the `push` trigger only. Leave the `pull_request` trigger alone. Done Dec 23: `ci.yml` ignores pushes that touch only this file. The push that recorded this result is the live test.

- [x] **Q-002**: Deploy the commit CI tested, not the default ref ([#96](https://github.com/DaveHomeAssist/PixelForge/issues/96))
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T04:06:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#103](https://github.com/DaveHomeAssist/PixelForge/pull/103)
  - `done_when:` For `workflow_run` deploys, the checkout, `PIXELFORGE_BUILD_SHA` and the health job's `PIXELFORGE_EXPECTED_BUILD` all use the tested commit (`github.event.workflow_run.head_sha`), `workflow_dispatch` still falls back to `github.sha`, and one live deploy passes its health check with that stamp.
  - `notes:` P1. Depends on Q-001 (same workflow files). The audit ranked this P3; it moves up because several agents pushing close together makes the race more likely. Inferred from GitHub's documented behavior, not observed failing. Done Dec 23: checkout, build stamp and health check all use the tested commit. Live deploys of c3cb5b3 and aba49e4 passed their health check with that stamp. CI on `main` now runs one push at a time, so an older run cannot deploy over a newer one.

## Phase A2: Trust the basics (Week 1, added Dec 23)

Found on Dec 23 while writing [ROADMAP.md](ROADMAP.md). They belong to its Release 1.1.

- [x] **Q-017**: Make exports match the canvas
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T04:06:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#103](https://github.com/DaveHomeAssist/PixelForge/pull/103)
  - `done_when:` The canvas and the PNG, JPG and WebP exports draw layers through one shared function, a test exports every layer effect and blend mode and compares it with the canvas result, 1x, 2x and selected region exports still work, and Merge Down and Rasterize are checked for the same gap.
  - `notes:` P1. `handleExport` in [src/hooks/useDocumentController.js](src/hooks/useDocumentController.js) has its own drawing loop that skips `effect`, which [src/render.js](src/render.js) draws, so shadow, glow and blur vanish from exports. Shadow and blur sizes must follow the export scale. Found by reading the code. Do Q-020 with it or before it, so the export does not start copying the stand in mask. Done Dec 23: the canvas, the image exports and Merge Down all draw through `src/compose.js`. The browser check exports 25 sample layers, on a photo and on a clear page, and compares them with the canvas: average difference at most 0.014 out of 255. Rasterize keeps the effect on the new layer, so it had no gap.

- [x] **Q-018**: Make pop up messages and the draft recovery box readable
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T04:06:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#103](https://github.com/DaveHomeAssist/PixelForge/pull/103), [#104](https://github.com/DaveHomeAssist/PixelForge/pull/104)
  - `done_when:` Success, info and error messages and the draft recovery box pass 4.5 to 1 text contrast in the light and dark settings, and a test or the visual smoke fails if that returns.
  - `notes:` P1. Seen live on Dec 23: near white text on a near white box. In [src/PixelForge.css](src/PixelForge.css) the older `.pf-toast.success` and `.pf-toast.error` backgrounds outrank the later dark `.pf-toast` rule. `.pf-draft-banner` also keeps an older light background. Done Dec 23: lowest contrast measured is 6.87 to 1, light and dark. The visual smoke fails if it drops below 4.5. The layer type badges had the same fault and are covered too.

- [x] **Q-019**: Stop starter tip buttons painting on the canvas
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T04:06:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#103](https://github.com/DaveHomeAssist/PixelForge/pull/103)
  - `done_when:` Pressing any button on the starter panel, full size or compact, leaves the canvas and the undo history untouched, a first press on the canvas itself still paints and dismisses the panel, and tests cover both.
  - `notes:` P1. Seen live on Dec 23: Hide Starter Tips left a brush dot and one undo step. The panel sits inside the viewport in [src/PixelForge.jsx](src/PixelForge.jsx), and its `onPointerDown` still calls `onDown(e)` for presses on the panel. Done Dec 23: checked live, Add Shape leaves 0 undo steps. A stroke can still start on the rest of the panel.

- [x] **Q-020**: Hide the mask and clipping toggles until they are real
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T04:06:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#103](https://github.com/DaveHomeAssist/PixelForge/pull/103)
  - `done_when:` Neither toggle shows in the layer menu or the command palette, files that already have `maskEnabled` or `clipToBelow` still open and keep those fields when saved, the canvas and the export treat them the same way, and tests cover it.
  - `notes:` P1. The mask is a fixed 5% inset in [src/render.js](src/render.js), seen live on Dec 23. Clipping uses `source-atop` over an opaque backdrop, so it does not clip. Real masks and clipping are Release 1.4 in [ROADMAP.md](ROADMAP.md). Done Dec 23: checked live. A layer that already carries a flag gets one menu item to remove it.

## Phase B: Layout and first run (Week 1, Dec 22 to 28)

- [x] **Q-003**: Stop page level scroll on the editor and launcher at 920 px and below ([#91](https://github.com/DaveHomeAssist/PixelForge/issues/91))
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T04:06:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#103](https://github.com/DaveHomeAssist/PixelForge/pull/103), [#104](https://github.com/DaveHomeAssist/PixelForge/pull/104)
  - `done_when:` At 820x700, 820x1180, 390x844 and 844x390 the page itself does not scroll on the editor or launcher routes, every control is still reachable by scrolling inside its own panel, 1440x900 is unchanged, and the visual smoke fails if page level vertical scroll returns.
  - `notes:` P1. In [src/PixelForge.css](src/PixelForge.css) the one screen lock (`height: 100dvh`) sits inside `@media (min-width: 921px)`, so smaller widths have none. [src/AppPages.css](src/AppPages.css) already locks `.pf-launch` pages at every width, so confirm which launcher routes still scroll first. The smoke script checks horizontal overflow only today. Done Dec 23: every route locks to the screen. On compact widths the panel scrolls inside itself, and a phone on its side shows it beside the canvas. The guide and brand pages are long reads, so they scroll inside their own frame.

- [x] **Q-004**: Confirm onboarding opens the editor at the chosen canvas size
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T04:06:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#103](https://github.com/DaveHomeAssist/PixelForge/pull/103), [#104](https://github.com/DaveHomeAssist/PixelForge/pull/104)
  - `done_when:` On the live site, finishing onboarding with each of the four sizes (2048x2048, 1920x1080, 1080x1920, 1080x1350) opens a document of exactly that size. If any is wrong, it is fixed with a regression test. Result recorded in `notes:`.
  - `notes:` P1. Source: Notion task marked High, from Jul 3 notes. Probably fixed already: [src/pages/OnboardingPage.jsx](src/pages/OnboardingPage.jsx) now hands the size to the editor through [src/launchIntent.js](src/launchIntent.js), with tests for both halves. Not yet confirmed in a browser. Done Dec 23: on the live site, onboarding opened Square at 2048 x 2048, HD at 1920 x 1080, Story at 1080 x 1920 and Portrait at 1080 x 1350. CI repeats all four in a browser. Every onboarding step now fits one screen too.

- [x] **Q-005**: Add arrow key navigation to the command palette ([#95](https://github.com/DaveHomeAssist/PixelForge/issues/95))
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T04:06:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#103](https://github.com/DaveHomeAssist/PixelForge/pull/103)
  - `done_when:` Up and Down move the active result, Enter runs it from the search box, disabled commands are skipped, the input carries `aria-activedescendant`, and tests cover all of it.
  - `notes:` P2. File: [src/components/CommandPalette.jsx](src/components/CommandPalette.jsx). Last open keyboard finding from the May 4 UI audit status check. Done Dec 23: checked live.

## Phase C: Editing and file proof (Week 2, Dec 29 to Jan 5)

- [x] **Q-006**: Keep brush and eraser strokes inside the active selection
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T05:25:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#106](https://github.com/DaveHomeAssist/PixelForge/pull/106)
  - `done_when:` With a marquee, lasso or wand selection active, painting and erasing change only pixels inside it (including non rectangular masks), painting with no selection is unchanged, one undo restores the whole stroke, the user gets clear feedback when a stroke falls outside, and tests cover each case.
  - `notes:` P1. Next item on the Notion roadmap (selection bounded editing). Checked Dec 22 by reading the code: the brush and eraser path in [src/hooks/useCanvasInteractions.js](src/hooks/useCanvasInteractions.js) does not read `selectionMask`. Done Dec 23: every brush preset and the eraser stay inside a lasso with zero changed pixels outside, checked in a browser in CI. One undo restores the stroke, and a stroke that misses the selection shows a message and adds no undo step. Checked live on db2c443.

- [x] **Q-007**: Keep bucket and gradient fills inside the active selection
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T05:25:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#106](https://github.com/DaveHomeAssist/PixelForge/pull/106)
  - `done_when:` Bucket and gradient change only pixels inside the active selection, share the mask helper from Q-006, undo in one step, and have tests. The guide text in both guides says which tools respect a selection.
  - `notes:` P2. Depends on Q-006. Same roadmap item, split so the first half can ship alone. Adjustments and filters stay out until Q-013 is decided. Done Dec 23: bucket and gradient change zero pixels outside a lasso and undo in one step. Both guides say which tools respect a selection. Two bugs found on the way are fixed: the bucket could freeze the page when the fill color was close to the color it replaced, and the starter tips came back over the canvas after an undo and took the next press.

- [x] **Q-008**: Prove the file workflows with fixtures
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T04:06:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#103](https://github.com/DaveHomeAssist/PixelForge/pull/103)
  - `done_when:` Automated tests, using files committed under `scripts/fixtures/` or test fixtures, cover: save a `.pforge` with raster, vector and text layers and open it back with the same content; import a real PNG, JPG and SVG; export PNG, JPG and WebP at 1x and 2x, plus selected region only. Any failure found is fixed or filed here as a new task.
  - `notes:` P1. Third item on the Notion roadmap (file workflow proof). Partly covered: [src/__tests__/serialization.test.js](src/__tests__/serialization.test.js), [src/__tests__/projectFiles.test.js](src/__tests__/projectFiles.test.js) and [src/__tests__/imageImport.test.js](src/__tests__/imageImport.test.js) test the pieces with mocks, not the full path with real files. Done Dec 23: `scripts/pixelforge-file-smoke.run-code.js` runs in CI with real files. It found that autosaved drafts dropped raster layer effects (fixed) and led to Q-022.

- [x] **Q-022**: Keep moved selection pixels when saving mid move
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T04:57:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#105](https://github.com/DaveHomeAssist/PixelForge/pull/105)
  - `done_when:` Move a selection, then save or let autosave run before dropping it: the saved file and the draft hold the moved pixels, undo still works, and tests cover both.
  - `notes:` P1. Found Dec 23 by reading the code. `nudgeMarquee` in [src/PixelForge.jsx](src/PixelForge.jsx) lifts the pixels out of the layer until they are dropped, and Save and autosave read only the layers. Exports already include them. Done Dec 23: reproduced on the live site first. The recovered draft had a clear gap where the moved pixels were, and undo brought back the same gap. Save and autosave now write the pixels where they are on screen, and undo restores the original during and after a move. Covered by `src/__tests__/floatingSelection.test.jsx` and ten browser checks in `scripts/pixelforge-file-smoke.run-code.js`. Repeated live on e4abc7a: the draft recovered whole and undo restored the original.

- [x] **Q-021**: Make the Gaussian Blur strength slider work
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T05:25:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#106](https://github.com/DaveHomeAssist/PixelForge/pull/106)
  - `done_when:` Moving the slider changes the preview and the result, 0 leaves the image unchanged, a higher value blurs more, the worker and main thread paths agree, and tests cover all of it.
  - `notes:` P2. `blurImageData` in [src/imageEffectsCore.js](src/imageEffectsCore.js) takes no amount, so the slider is ignored. It is hidden on the live site today, so finish it before Q-013 releases the adjustments. Done Dec 23: the slider changes the preview and the result, 0 leaves the picture unchanged, and the limit is 50 pixels. The worker and the main thread share one table of effects. The dialog opens from the command palette today; the menu entry waits on Q-013.

## Phase C2: Edit photos in place (added Dec 23)

The rest of Release 1.2 in [ROADMAP.md](ROADMAP.md), next to Q-006, Q-007 and Q-021.

- [x] **Q-023**: Keep adjustments and filters inside the active selection
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T05:25:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#106](https://github.com/DaveHomeAssist/PixelForge/pull/106)
  - `done_when:` With a marquee, lasso or wand selection active, every adjustment and filter changes only pixels inside it, in the preview and in the result, undoes in one step, and a browser check proves zero changed pixels outside a lasso.
  - `notes:` P2. Shares the mask helper from Q-006. Done Dec 23: every adjustment and filter, from the menus and the command palette, changes zero pixels outside a lasso and undoes in one step. CI repeats each one in a browser.

- [x] **Q-024**: Invert, feather, expand and contract a selection
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T05:25:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#106](https://github.com/DaveHomeAssist/PixelForge/pull/106)
  - `done_when:` All four are in the Edit menu and the command palette, the outline on the canvas follows the real shape, a feathered edge blends paint, fills and adjustments, and tests cover each one.
  - `notes:` P2. Masks become 0 to 255 coverage instead of on or off, which feather needs. Done Dec 23: all four are in the Edit menu, the canvas menu and the command palette, and the outline follows the real shape. Feather checked live on db2c443.

- [x] **Q-025**: Add Levels and Curves with live preview
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T05:25:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#106](https://github.com/DaveHomeAssist/PixelForge/pull/106)
  - `done_when:` Both open from the Image menu and the command palette, work on RGB or one channel, preview live, stay inside the selection, undo in one step, and work from the keyboard.
  - `notes:` P2. New features, so they ship without a flag. The three hidden Tier 2 features stay with Q-013. Done Dec 23: both preview live, work on all channels or one, stay inside the selection and undo in one step. Dialogs fit at 390 x 844 and 844 x 390. Checked live on db2c443.

## Phase D: AI settings and guides (Week 2, Dec 29 to Jan 5)

- [x] **Q-009**: Move the hardcoded Claude model id out of `src/ai/claude.js` ([#94](https://github.com/DaveHomeAssist/PixelForge/issues/94))
  - `status:` `done`
  - `claimed_by:` `claude:cloud`
  - `claimed_at:` `2027-01-01T23:15:08-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#111](https://github.com/DaveHomeAssist/PixelForge/pull/111)
  - `done_when:` The model id lives in one named constant with an AI Settings field to override it, the default stays what it is today, a rejected model shows a clear error naming the setting, and tests cover the default, the override and the error.
  - `notes:` P2. File: [src/ai/claude.js](src/ai/claude.js) line 32. Test with the in memory transport only; no real provider calls. Does not depend on PR 100. Dave chose on Jan 2, 12:41 AM ET: a model override uses that model's own maximum output, looked up from Anthropic. Done Jan 2: merged as 10acdbb and deployed; the deploy health check found that build live. The default model and its request are unchanged. No real Anthropic call was made, so Q-015 should also confirm that a browser page can look up a model.

- [x] **Q-010**: Add a test that keeps the in app guide and the user guide in step ([#97](https://github.com/DaveHomeAssist/PixelForge/issues/97))
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T04:06:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#103](https://github.com/DaveHomeAssist/PixelForge/pull/103)
  - `done_when:` A test fails when any tool in `TOOLS` or any export format is missing from [src/pages/GuidePage.jsx](src/pages/GuidePage.jsx) or [docs/USER_GUIDE.md](docs/USER_GUIDE.md), and it passes on `main`.
  - `notes:` P2. The issue offers two routes; this takes the test because it is the smaller change and does not rule out generating one guide from the other later. Run after Q-007 so guide edits land once. Done Dec 23: `src/__tests__/guideSync.test.jsx`. It ran before Q-007, so Q-007 has to keep both guides in step.

- [x] **Q-011**: Show the real version on the launcher badge
  - `status:` `done`
  - `claimed_by:` `claude:phase-1`
  - `claimed_at:` `2026-12-23T04:06:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [#103](https://github.com/DaveHomeAssist/PixelForge/pull/103)
  - `done_when:` The launcher badge renders the version from `package.json` instead of the fixed text `v3.2 studio`, with a test.
  - `notes:` P3. Source: Dec 20 audit item D16. File: [src/pages/LauncherPage.jsx](src/pages/LauncherPage.jsx) line 124. `package.json` says 1.0.0. Done Dec 23: the live launcher shows v1.0.0.

## Phase E: Saved work review (added Jan 1)

- [x] **Q-026**: Review and land or drop the audit fixes saved from Mickey
  - `status:` `done`
  - `claimed_by:` `claude:cloud-thread`
  - `claimed_at:` `2027-01-01T23:21:59-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [f3ea3cb](https://github.com/DaveHomeAssist/PixelForge/commit/f3ea3cbec67466ba63ed08a76b6f9dba586de468) on `main`, no PR
  - `done_when:` Each change in [7b4d434](https://github.com/DaveHomeAssist/PixelForge/commit/7b4d434) is on `main` with passing checks or recorded as dropped with the reason.
  - `notes:` Source: Agent Work Queue row `PixelForge/BRANCH-mickey-local-edits-2026-12-26`. The saved branch stays as it is. Does not touch the files in PR 111 (Q-009). Jan 1: Dave chose to land the lockfile patch (3252159) by itself, then these fixes. PR 111 stays on hold. Done Jan 1: lockfile patch landed as cb2ff25, the fixes as f3ea3cb, CI and both Pages deploys passed. The result for each saved change is on the [Notion row](https://app.notion.com/p/443255fc8f44810c9c50e4bba1a79669). Still to do: a CHANGELOG entry, once PR 111 stops holding that file.

## Waiting on Dave (not claimable)

- [x] **Q-012**: Fix the stale avbydave.com copy ([#92](https://github.com/DaveHomeAssist/PixelForge/issues/92))
  - `status:` `done`
  - `claimed_by:` `claude`
  - `claimed_at:` `2026-12-23T02:30:00-05:00`
  - `lease_until:` `none`
  - `branch_or_pr:` [avbydave#19](https://github.com/DaveHomeAssist/avbydave/pull/19)
  - `done_when:` One public URL is named canonical, and the other either redirects to it or is deployed from `main` with a build stamp check.
  - `notes:` Dave picked GitHub Pages on Dec 22 (https://davehomeassist.github.io/PixelForge/). Dec 23: avbydave.com/pixelforge/ pages are noindex redirects to the matching GitHub Pages route (avbydave#19, f72dc49); systembydave.com/pixelforge/ already forwards to avbydave.com, so it lands there too. The Notion tool row points at GitHub Pages.

- [x] **Q-013**: Settle the Tier 2 feature flags ([#93](https://github.com/DaveHomeAssist/PixelForge/issues/93))
  - `status:` `done`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` [PR 107](https://github.com/DaveHomeAssist/PixelForge/pull/107), [PR 108](https://github.com/DaveHomeAssist/PixelForge/pull/108), [PR 109](https://github.com/DaveHomeAssist/PixelForge/pull/109)
  - `done_when:` Adjustments, color stack and serialization v2 are either shipped or kept behind a setting, the six flags nothing reads are gone or wired, and [docs/PHASE_6_5_RELEASE_NOTES.md](docs/PHASE_6_5_RELEASE_NOTES.md) matches.
  - `notes:` P2. Dave chose to release all three. Done Dec 23: 14 adjustments are in the Image menu, the color picker opens from the palette, the brush and a shape's fill and stroke, and all nine flags are gone. Files with no version number and versions 1 to 3 open, save and reopen with the same picture. Guides in a file are kept, but the editor has no way to draw them, so guides are not a finished feature.

- [x] **Q-014**: Review and land the Anthropic SDK major bump ([PR 100](https://github.com/DaveHomeAssist/PixelForge/pull/100), 0.135.0 to 1.23.0)
  - `status:` `done`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` [PR 100](https://github.com/DaveHomeAssist/PixelForge/pull/100)
  - `done_when:` The SDK changelog is checked against [src/ai/claude.js](src/ai/claude.js), then the PR is merged or closed with a reason.
  - `notes:` P2. PR 100 replaced [PR 89](https://github.com/DaveHomeAssist/PixelForge/pull/89), which closed without merging. Tests use fixtures only. Done Dec 28: reviewed, merged as 229ca5a, CI and the Pages deploy passed. This entry was corrected Jan 1 to match the PR and the Notion row.

- [ ] **Q-015**: Prove AI generate end to end with real keys
  - `status:` `blocked`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` One real run in a browser goes from prompt to an image layer, and the result (or the exact error) is recorded in `notes:` with no keys in it.
  - `notes:` P2. Blocked: needs Dave's own Anthropic and Replicate keys and a CORS proxy, and it spends provider credit. Best after Q-009 and Q-014.

- [ ] **Q-016**: Clean up merged branches and unused files
  - `status:` `blocked`
  - `claimed_by:` `none`
  - `claimed_at:` `none`
  - `lease_until:` `none`
  - `branch_or_pr:` `none`
  - `done_when:` The four merged branches and the stale `redesign/ui-modernization-2026-05-04` branch are deleted or kept on purpose, `assets/pixel-forge-gfx-1.png`, `assets/pixel-forge-gfx-2.png` and `scripts/run-smoke.ps1` are removed or kept on purpose, and the GitHub About text matches the current product line.
  - `notes:` P3. Source: Dec 20 audit items I18, D13 and A11. Blocked: deletions and repository settings need Dave's go ahead.

---

## Conflicts and open decisions

- **Order conflict:** the Notion roadmap puts selection editing and file proof next, while the Dec 20 audit ranks the page scroll fix above them. This queue follows the audit for Week 1 because it is newer and the scroll bug is visible on the live site, then takes the roadmap items in their own order.
- **Priority conflict:** [#96](https://github.com/DaveHomeAssist/PixelForge/issues/96) is P3 in the audit and P1 here. The reason is in Q-002.
- **needs Dave:** the token limit for a model override (Q-009), a real AI run (Q-015), cleanup deletions (Q-016).
- **Left in the backlogs, outside this window:** resizable panels, custom brush bristles, the Photoshop, GIMP and Canva comparison (held until the roadmap gaps close), the rest of the July editor redesign spec, and the inline style cleanup from the May 4 UI audit.
- Notion writes are allowed. Dave never asked for a hold (Dec 24).
