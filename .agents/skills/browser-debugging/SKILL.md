---
name: browser-debugging
description: Diagnose browser-visible failures such as stale assets, input divergence, Cistern loading, missing cues, blank Canvas, WebGL loss or browser-specific GPU issues.
---

# Browser troubleshooting

For a reported failure, reproduce before editing. Confirm the worktree, branch, commit, server URL and loaded build. Follow the [Testing](../testing/SKILL.md) isolation and pointer lock guard steps before loading the game. Record the failing browser, build and cache state.

1. Reload with cache disabled. Inspect Network and Console for stale modules, failed assets, MIME errors and runtime exceptions.
2. In development, inspect `window.__BOOMSTICK_DIAGNOSTICS__` for Canvas dimensions, WebGL status, advancing frames, camera, physics readiness, player position, pressed controls and last successful shot direction. These player and physics fields describe training. In the Cistern, `physics: 'waiting'` with zero bodies is expected. Check the stage, level camera and rendered HUD. Compare the active control session with [Controls](../../../docs/controls.md).
3. For a black Canvas, check overlay coverage and `GameViewport` context loss and restoration events. `ArenaVisuals` remains visible during Rapier startup. Investigate delayed physics separately. With healthy frames and finite transforms, check camera, lighting, fog, materials and asset readiness.
4. For a stalled descent, distinguish the lazy module and asset requests, warmup draw, paused clock and `enterRoom` transition. For a missing cue, trace its event through decode readiness, the shared audio context and voice start or stop. A successful fetch alone cannot establish playback.
5. For browser-specific failures compare the same build in isolated Chrome and Firefox when available. Chrome can render HTML over a black Canvas with graphics acceleration disabled. Check `chrome://gpu` and `chrome://settings/system` if accessible. Report unavailable GPU evidence. Changing browser-wide settings or restarting the user's browser requires explicit authorization.
