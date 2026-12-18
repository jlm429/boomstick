---
name: testing
description: Choose and run Boomstick tests, diagnose failed CI checks, or verify controls, Level 1 transitions, boss combat, audio and layout with safe headless browser tests.
---

# Testing and validation

## Repository commands

Use [package scripts](../../../package.json) and [CI](../../../.github/workflows/ci.yml) as the source of truth. Run a focused test first, for example `npm test -- src/game/store.test.ts`. For a clean install CI uses `npm ci`. Before opening a pull request follow [Contributing](../../../CONTRIBUTING.md).

## Regression coverage

- Exercise pure rules beside their modules and phase and control-session transitions in `src/game/store.test.ts`. Mock `GameViewport` in `src/App.test.tsx` for UI transitions and overlapping damage cues.
- For gestures pair `src/ui/MobileControls.test.tsx` with `src/scene/Player.test.tsx` for release ordering, stale events and unsafe frames. Check isolated scene ownership and cleanup without requiring WebGL in jsdom.
- For the Cistern, pair [room rules](../../../src/game/cistern.test.ts) and [boss tests](../../../src/game/cisternBoss.test.ts) with [recording tests](../../../src/scene/cistern/recordings.test.ts). Compare standing, backpedaling and sidestepping at multiple frame rates. Measure contact and the first pursuit step separately.
- Keep tests deterministic. Avoid timing-sensitive waits and WebGL snapshots. Identify any behavior that needs a browser.

## Runtime evidence

Select affected checks from [Development](../../../docs/development.md) for `npm run dev` and, when relevant, `npm run preview` after building. Include resize, tab return, remount and input cleanup for lifecycle changes.

- Use a disposable, muted headless profile. Keep personal browsers, desktop focus and native input untouched. Headless mode alone can still capture the mouse. Before any page script runs, install a test-only, non-writable blocking stub for `requestPointerLock` on `Element.prototype` and `HTMLCanvasElement.prototype`. Verify it on a fresh canvas and the game canvas when present before input and after each navigation. Stop if the guard is missing. Simulate desktop lock changes and relative motion in mocks.
- For Level 1, verify real training completion, lazy requests, load failure and retry. Time the shot, landing and room control from the first active intro frame. Test Skip, pause, Restart, defeat retry, both switch and kill orders, and menu cleanup. Keep shortcuts and browser instrumentation outside the game.
- For touch, emulate both coarse primary pointer and touch points. Check the muted 320 × 568 CSS pixel case with an 18px root font and compact landscape with safe areas. Hit-test control edges and labels, inspect reminder overlap, and try both thumbs. Compare equal-distance fast and slow horizontal swipes, small reversals, held turns short of the screen edge, release direction and cancellation.
- Report simulated events separately from physical touch, native selection or callouts, and hands-on desktop capture with touch emulation off. Muted runs cannot verify audible effects. List commands, observed results and skipped checks.

## Human validation gate

If the task, delivery workflow or residual risk explicitly requires human verification, provide reproduction steps, expected results and automated evidence. Wait for explicit confirmation before opening the pull request. After a reported issue, fix it, revalidate and request confirmation again. Agent-run checks cannot establish user confirmation.
