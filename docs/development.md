# Development

Install Node 22 or newer and run:

```sh
npm install
npm run dev
```

Use `npm test` for the automated suite. Before a pull request, run lint, typecheck, formatting verification, and build as listed in the README. The prototype is intentionally limited to one local arena with target training and zombie combat.

Inspect both `npm run dev` and `npm run preview` in a real browser. Verify the daylight, weathered ground, concrete perimeter, steel gateway, and supported targets before testing
pointer lock, mouse look, movement, firing, reload, target health meters, range and face-accuracy damage scaling, target
depletion, the objective and encounter transition described in [Controls](controls.md),
all five concealed zombie spawns, simultaneous
zombie pursuit with distinct run phases and subtly varied speeds, uneven upper-body sway and head
tilt, intact foot contact cues, exclusive attack positions,
cover approaches, controlled turns before bites, the bite range and line of sight, timed
bite damage and cancellation, windup reaches and impact-timed lunges, synchronized bite audio and
impact bursts, stable frame pacing during
clustered bites, player health HUD bands and damage feedback, the reduced-motion-safe
critical-health vignette, player death camera and fade, disabled controls and weapon actions during
death, Retry and menu actions, zombie hit and death animations, directional recoil and stronger
blood spray on more damaging shots, clear visual separation from surface dust and sparks without
screen obstruction, zombie collision, completion after
all five corpses are removed, hidden completion HUD, and full encounter restoration from Restart,
Restart Training, and Retry. Also verify pause and menu return. On a coarse touch device, also
verify entry without pointer lock; the simultaneous and rejected touch gesture cases in
[Controls](controls.md); held input clearing on pause, tab return, restart, and menu return; no
overlap between the HUD and controls; a fixed crosshair, proportional movement, drag-only aim,
and centered Fire releases with cooldown, empty and reload feedback; and usable portrait, landscape, and safe-area layouts. Repeat
the desktop pointer-lock, keyboard, and mouse checks with touch emulation disabled.
Compare shooting, reload, empty-trigger, impact, and bite effects in Chrome, Firefox, and Safari.
Check the audio recovery behavior in [Controls](controls.md) after both window blur/focus and tab
hide/show during active touch play, including a gesture retry when automatic resume is blocked.
Check that pause, death, restart, and menu return do not replay stale sounds.
Development builds expose quiet live state at `window.__BOOMSTICK_DIAGNOSTICS__`, including Canvas
size, WebGL state, frame count, camera, Rapier readiness, player position, pressed controls, and the
latest successful shot direction, renderer workload, and physics object counts.
Diagnostics are excluded from production builds. Automated or headless
pointer-lock simulation is useful for state coverage, but it does not replace hands-on browser
verification.
