# Development

Install Node 22 or newer and run:

```sh
npm install
npm run dev
```

Use `npm test` for the automated suite. Before a pull request, run lint, typecheck, formatting verification, and build as listed in the README. Play through target training and zombie combat to check the transition to Level 1. Verify mouse capture through the descent, pause settings, splashes on landing and wading, silent steps on dry ground, hits through the bars, both orders of the gate switch and boss kill, dodging, defeat, room restart and return to training.

Inspect both `npm run dev` and `npm run preview` in a real browser. Verify the daylight, weathered ground, concrete perimeter, steel gateway, and supported targets before testing
pointer lock, mouse look, movement, firing, reload, target health meters, range and face-accuracy damage scaling, target
depletion, the objective and encounter transition described in [Controls](controls.md),
all five concealed zombie spawns, simultaneous
zombie pursuit with distinct run phases and subtly varied speeds, uneven upper-body sway and head
tilt, intact foot contact cues, exclusive attack positions,
cover approaches, controlled turns before bites, the bite range and line of sight, timed
bite damage and cancellation, windup reaches and impact-timed lunges, synchronized bite audio and
directional shading on impact, stable frame pacing during
clustered bites, player health HUD bands, reduced motion and the low-health border, player death camera and fade, disabled controls and weapon actions during
death, Retry and menu actions, zombie hit and death animations, directional recoil and stronger
blood spray on more damaging shots, clear visual separation from surface dust and sparks without
screen obstruction, zombie collision, completion after
all five corpses are removed, hidden completion HUD, and full encounter restoration from Restart,
Restart Training, and Retry. Also verify pause and menu return. On a coarse touch device, also
verify entry without pointer lock; the simultaneous and rejected touch gesture cases in
[Controls](controls.md); held input clearing on pause, tab return, restart, and menu return; no
overlap between the HUD and controls; a fixed crosshair, proportional stick movement,
relative aim, lift or tap to fire, cooldown and empty feedback, and usable portrait, landscape, and
safe-area layouts. Repeat the desktop pointer-lock, keyboard, and mouse checks with touch
emulation disabled.

Check touch hit areas in a browser at 320 × 568 CSS pixels with an 18px root font. Fire once,
then tap (120, 508) near the right edge of Move. The magazine should refill without a jump.
Fire while moving, then lift the left thumb. Check that movement stops and reload starts
without another tap. Touch near the same edge and drag 5 pixels to resume during reload.
Hold and drag across the Aim labels with and without movement. Check that holding never fires,
lifting fires once at the final crosshair, and a quick tap still works. Retouch immediately
and turn during cooldown. Compare fast and slow swipes. Hold a long drag in each direction,
ease back to make a small correction, then release. An early release should never queue a shot. Synthetic input can verify
that only the aiming surface and its labels cancel `touchstart`. It cannot establish whether
a phone shows a native magnifier, selection or callout. On a physical phone, check for those
separately from page zoom and changes to the rendered game view.
Check the center and inside edges of Move, Jump and Aim with `document.elementFromPoint`.
They should resolve to the movement button, Jump button and right-side look zone respectively.
Empty the magazine during training and tap Aim again. Check that the full reload reminder
stays inside the safe area throughout the pulse and clear of the training objective and count.
Repeat these checks in compact landscape with safe-area insets. For the reload tap, choose
a point just inside the right edge of Move in the landscape layout.

Compare shooting, reload, empty-trigger, impact, and bite effects in Chrome, Firefox, and Safari.
Check the audio recovery behavior in [Controls](controls.md) after both window blur/focus and tab
hide/show during active touch play, including a gesture retry when automatic resume is blocked.
Check that pause, death, restart, and menu return do not replay stale sounds.
Development builds expose quiet live state at `window.__BOOMSTICK_DIAGNOSTICS__`, including Canvas
size, WebGL state, frame count, camera, Rapier readiness, player position, pressed controls, and the
latest successful shot direction, renderer workload, and physics object counts.
Diagnostics are excluded from production builds. The Cistern reports its own camera and has no
Rapier bodies. For automation, follow the [pointer lock precautions](../.agents/skills/testing/SKILL.md)
before loading the game. Reserve native capture for hands-on browser verification.
