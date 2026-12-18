---
name: physics
description: Change arena Rapier bodies, collision, spawn, reset or fixed steps, or Cistern movement, blockers and boss pursuit.
---

# Arena physics and Cistern collision

Use [docs/architecture.md](../../../docs/architecture.md) for current physics composition and entity ownership. See `GameViewport` for the arena's Rapier settings.

## Arena body and reset authority

The Rapier body is authoritative for arena player position. Camera position follows that body at `CAMERA_EYE_OFFSET`. Do not create a competing React or Three.js transform source. `src/game/arena.ts` and `src/game/constants.ts` own level, spawn, speed, jump, and escape-reset rules, while `src/game/movement.ts` normalizes keyboard diagonals. Preserve proportional touch input from `src/game/input.ts`.

Arena and active training-target bodies are fixed. Each live zombie owns a dynamic body and its matching collider. Death removes collision and transitions that body out of live simulation. Keep entity visual, animation, attack-slot, and gameplay state coordinated with the body without treating them as competing transform authorities.

`runId` keys `RunScene`, so restart and retry remount player, target, and zombie bodies together with the rest of the run-owned simulation. Unmount and death must not leave active input, stale bodies, attack ownership, or timers behind.

## Cistern movement

The Cistern uses no Rapier world. Trace [room movement](../../../src/game/cistern.ts) and [pursuit](../../../src/game/cisternPursuit.ts) against the blockers in [world.js](../../../src/scene/cistern/world.js). The threshold bounds the player. The released boss can pass between the jambs. Keep body clearance on each route segment separate from line of sight at contact. Test the doorway, pillar corners and moving away during a swing.

## Arena rules

- Preserve the configured fixed timestep and paused-outside-play policy unless the task specifically changes simulation timing. Do not hide localized defects by broadly changing gravity, damping, mass, CCD, collision layout, or timestep.
- Preserve the player input and frame safety rules in [Architecture](../../../docs/architecture.md) and reset non-finite or escaped bodies.
- Do not mutate a body before it exists. Keep body and collider ownership inside the mounted Rapier scene.
- When changing arena blocks, keep visual geometry and matching collider geometry aligned. Confirm scale and coordinate-space assumptions explicitly.

## Verification

For movement, collision, timing, spawn, or physical reset changes, define the gameplay invariant and test pure rules or focused scene behavior where possible. Use [Testing](../testing/SKILL.md) to select only the applicable player, target, zombie, boss, restart, death, and frame-rate runtime checks.
