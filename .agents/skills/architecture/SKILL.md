---
name: architecture
description: Change Boomstick App, UI, game rules, phase or life state, desktop and touch input, settings, restart or HUD feedback.
---

# Architecture and interaction

Trace the initiating event through `App`, the [store](../../../src/game/store.ts) and the affected scene or UI. See [Architecture](../../../docs/architecture.md) for ownership and [Controls](../../../docs/controls.md) for player-visible behavior. Keep transient input and frame values out of React renders and Zustand. Clean up listeners on unmount.

## Control sessions

- Desktop entry and resume request Canvas lock from the user gesture. Only `pointerlockchange` confirms capture. Lock loss pauses play. A coarse primary pointer plus touch points enables explicit touch play without lock.
- Restart and Retry reset store state, remount `RunScene` via `runId` and re-enter through the selected control path. App-owned input and audio outlive that remount. Clear pending input and stop old voices while retaining the audio context until menu return or unmount.

## Touch gestures

- [MobileControls](../../../src/ui/MobileControls.tsx) tracks one pointer per starting surface. Keep the thumbs independent. Move measures from the stick center after initial drift. Lift or tap stops movement before requesting reload. Movement can resume during reload.
- [Touch aim](../../../src/game/touchAim.ts) uses CSS pixels. Consume initial jitter once. Preserve ordered coalesced samples, horizontal speed gain on fast swipes, unaccelerated pitch and single-pixel corrections. Held turning starts near the virtual stick limit, which shortens with available aiming space. The thumb need not reach the physical screen edge. Inward travel brakes before fine aim resumes.
- On Aim release, include the final sample and stop edge turn. `trigger` lets `Player` apply pending look before synchronous `fire` at the fixed crosshair. Neither hold nor cooldown queues a later shot. Cancellation or lost capture discards that gesture without its action.
- On unsafe frames, apply pending look without integrating a held turn, then use [clearFrameInput](../../../src/game/input.ts) to drop stale frame input while preserving gestures. Full `clear()` also cancels both gestures and edge turn on blur, hiding, pause, death, reset or unmount. Later releases must do nothing.

## Damage feedback

For an accepted bite, sample the attacker relative to the camera at impact. Trace `Zombie` through `damageDirection` and `applyDamage` to [DamageFeedback](../../../src/ui/DamageFeedback.tsx). Observe each damage revision so simultaneous hits can light different edges in one React update. Preserve directional shading under reduced motion while suppressing dimming. Check transient cues separately from the low-health border.
