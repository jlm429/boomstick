---
name: architecture
description: Change Boomstick App, UI, game rules, phase, stage, health, desktop input, pointer lock, touch gestures, settings, Level 1 transitions, restart, boss combat or HUD feedback.
---

# Architecture and interaction

Trace the initiating event through `App`, the [store](../../../src/game/store.ts) and the affected scene or UI. See [Architecture](../../../docs/architecture.md) for ownership and [Controls](../../../docs/controls.md) for player-visible behavior. Keep transient input and frame values out of React renders and Zustand. Clean up listeners on unmount.

## Control sessions

- Desktop entry and resume request Canvas lock from the user gesture. Only `pointerlockchange` confirms capture. Lock loss pauses play. A coarse primary pointer plus touch points enables explicit touch play without lock.
- At `training-complete`, **Take the plunge** requests control before awaiting any level assets. Track `phase` and `stage` separately. `playing` can include `loading` and `intro`. Enable level weapons and movement only in the active `room`. Loading may finish while paused. A failed load releases control and allows a fresh attempt.
- `runId` remounts `RunScene` in training. In [Cistern](../../../src/scene/Cistern.tsx) it resets the loaded run. Pause **Restart** replays the descent, while defeat retry starts in the room. Clear pending input and voices across resets. Keep the shared audio context until menu return or unmount.

## Touch gestures

- [MobileControls](../../../src/ui/MobileControls.tsx) tracks one pointer per starting surface. Keep the thumbs independent. Move measures from the stick center after initial drift. Lift or tap stops movement before requesting reload. Movement can resume during reload.
- [Touch aim](../../../src/game/touchAim.ts) uses CSS pixels. Consume initial jitter once. Preserve ordered coalesced samples, horizontal speed gain on fast swipes, unaccelerated pitch and single-pixel corrections. Held turning starts near the virtual stick limit, which shortens with available aiming space. The thumb need not reach the physical screen edge. Inward travel brakes before fine aim resumes.
- On Aim release, include the final sample and stop edge turn. `trigger` lets `Player` or `Cistern` apply pending look before synchronous `fire` at the fixed crosshair. Neither hold nor cooldown queues a later shot. Cancellation or lost capture discards that gesture without its action.
- On unsafe frames, apply pending look without integrating a held turn, then use [clearFrameInput](../../../src/game/input.ts) to drop stale frame input while preserving gestures. Full `clear()` also cancels both gestures and edge turn on blur, hiding, pause, death, reset or unmount. Later releases must do nothing.

## Damage feedback

For bites and punches, sample the attacker relative to the camera at impact. Trace `Zombie` or the [level run](../../../src/scene/cistern/run.ts) through `damageDirection` and `applyDamage` to [DamageFeedback](../../../src/ui/DamageFeedback.tsx). Observe each damage revision so simultaneous hits can light different edges in one React update. Preserve directional shading under reduced motion while suppressing dimming. Check transient cues separately from the low-health border. For [the Dredger](../../../src/game/cisternBoss.ts), separate gate swings, windup, contact and recovery. Each landed punch produces one health loss notice and impact sound. Pursuit can resume during recovery without advancing the next attack.
