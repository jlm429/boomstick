---
name: rendering
description: Change R3F Canvas, Three.js visuals, camera, raycasting, animation, Cistern loading, cutscene timing, audio cues, frame loop or resource disposal.
---

# React Three Fiber and Three.js rendering skill

Use [docs/architecture.md](../../../docs/architecture.md) for current scene and component ownership. Check `GameViewport` and the active scene for renderer settings.

Keep `ArenaVisuals` outside `Physics`. Physics startup must not remove the sky, lights, floor, walls, landmark, or other visible level. Preserve the Canvas lifecycle unless the task deliberately changes it.

## Frame and resource rules

- Keep `useFrame` bounded and use refs or module-level reusable Three.js objects for transient vectors, Euler angles, and diagnostics. Do not drive per-frame transforms through React state or allocate scene objects each frame.
- React owns component lifecycle. Do not manually duplicate Canvas or scene lifecycle outside R3F.
- Make ownership and disposal explicit for manually created Three.js resources. Do not dispose loader-cached or shared resources while another component can use them.
- Treat loader-cached FBX data as shared source assets. Clone mutable models and own animation mixers and actions per entity so one zombie cannot alter another.
- Stop and release entity-owned mixers, actions, timers, audio, and transient effects on death, run reset, or unmount as applicable. Do not hoist run-owned resources across the keyed `RunScene` boundary without a deliberate lifecycle design.
- Preserve camera, resize, DPR, renderer, lighting, and color-space behavior unless the requested visual result requires a deliberate change.
- Keep development diagnostics and scene helpers development-only through `runtimeDiagnostics.ts`.

## Cistern playback

- [Cistern](../../../src/scene/Cistern.tsx) imports the [run](../../../src/scene/cistern/run.ts) on entry. Keep its priority 1 frame callback on the shared Canvas. It draws the world and separately lit weapon, warms up before starting the clock and draws the first room frame during the handoff.
- Use [the original timeline](../../../src/game/cistern.ts) relative to `cutIn`. Cross each cue once, freeze on pause and handle Skip without replaying skipped audio. [Cinematic audio](../../../src/scene/cistern/audio.ts) and [recordings](../../../src/scene/cistern/recordings.ts) use the shared `EffectAudio` context. Clear old voices on reset.
- Keep [assets](../../../src/scene/cistern/assets.ts) lazy and relative to `import.meta.env.BASE_URL`. Maintain [credits](../../../public/cistern/NOTICE.txt). On failure or exit, abort pending work and release owned models, textures, skeletons and mixers, including late arrivals. Drive the boss run cycle from actual travel.

## Rendering changes

Define the expected visible result first. Trace an arena geometry change from `src/game/arena.ts` through both `ArenaVisuals` and `ArenaColliders`, and read [Physics](../physics/SKILL.md). Read [Architecture](../architecture/SKILL.md) when a rendering change also affects pointer lock, input, phase, or reset behavior.

Run focused automated tests first, then use [Testing](../testing/SKILL.md) to select proportional real-browser checks for the affected rendering behavior. Unit tests do not replace real-browser visual verification, and WebGL image snapshots are not part of this project's test strategy.
