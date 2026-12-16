---
name: browser-debugging
description: Diagnose browser-visible failures such as stale assets, input divergence, blank Canvas, WebGL loss or browser-specific GPU issues.
---

# Browser troubleshooting

For a reported failure, reproduce before editing. Confirm the worktree, branch, commit, server URL and loaded build. Use an isolated test profile as described in [Testing](../testing/SKILL.md). Record the failing browser, build and cache state.

1. Reload with cache disabled. Inspect Network and Console for stale modules, failed assets, MIME errors and runtime exceptions.
2. In development, inspect `window.__BOOMSTICK_DIAGNOSTICS__` for Canvas dimensions, WebGL status, advancing frames, camera, physics readiness, player position, pressed controls and last successful shot direction. For input issues compare the active control session with [Controls](../../../docs/controls.md).
3. For a black Canvas, check overlay coverage and `GameViewport` context loss and restoration events. `ArenaVisuals` remains visible during Rapier startup. Investigate delayed physics separately. With healthy frames and finite transforms, check camera, lighting, fog, materials and asset readiness.
4. For browser-specific failures compare the same build in isolated Chrome and Firefox when available. Chrome can render HTML over a black Canvas with graphics acceleration disabled. Check `chrome://gpu` and `chrome://settings/system` if accessible. Report unavailable GPU evidence. Changing browser-wide settings or restarting the user's browser requires explicit authorization.
