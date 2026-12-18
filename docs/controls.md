# Controls

Select **Enter Arena** from the main menu, then select **Enter Arena** again to begin. On desktop,
the prompt explains mouse capture before the run starts. The browser's pointer-lock event is
authoritative: movement and mouse look begin only after capture succeeds. If pointer lock is
released, the game pauses and clears held input. Select **Resume** to capture the pointer again
from that click.

When the browser reports one or more touch points and a coarse primary pointer, the entry prompt
shows touch controls instead. Touch play starts without pointer lock.

- Drag in the right-side aiming area, including the **Aim** pad, to turn the view under the
  fixed crosshair. Lift after a drag or hold to fire once at the final aim point. A quick
  tap anywhere in that area also fires once.
- Drag the **Move** stick to move. Push farther from its center to move faster. Lift to stop
  and reload, or tap anywhere on the stick to reload without moving. You can move again immediately,
  even while reloading. The stick ignores the first 3 CSS pixels of finger drift on contact,
  then tracks distance from the center with a 12% dead zone.
- Start with either thumb. You can move while aiming or firing and aim while reloading. Each surface
  follows one finger until it lifts or loses capture. Jump and Pause have their own buttons.

Aiming skips the first 10 CSS pixels of drift, then follows small corrections in any direction
through release. Swipe faster horizontally for a quicker turn. Drag to either side of the
virtual aim stick and hold at its outer edge to keep turning. Its horizontal reach is capped
at 120 CSS pixels and shortens near either edge of the aiming area.
Ease back to stop the turn and make small corrections. Neither pad has a time limit or
repeats its action while held.
Cancellation, lost capture, focus loss, hiding the tab,
pause and restart discard pending gestures. With either pad focused, use Enter or Space for its tap action.

**Loading** means the controls are still connecting. **Ready** means you can shoot. **Wait**
marks the 320 ms cooldown between shots. **Empty** means you're out of rounds. **Reloading**
lasts until the magazine refills. If you release **Aim** too early, the game won't fire
automatically when it becomes ready.

Open **Pause** with Escape or the touch button. Change **Invert Y** for mouse and touch look
or toggle **Sound**, then **Resume** to continue in place. Invert Y is saved on this device.
Returning to the main menu turns sound back on.

During training, select **Restart** to return to the arena spawn and begin a fresh training
run with full health, a restored weapon, restored lights and targets, and no zombie, or select
**Return to Main Menu** to return to the landing page. After all five zombie corpses are removed,
the game releases the mouse and shows **Training Complete**. Choose **Restart Training** for
a fresh run or **Take the plunge** to enter the Cistern.

On desktop, that click requests mouse capture for both the descent and the room. If the
Cistern fails to load, select **Retry** or **Return to Main Menu**. Once loading finishes,
the descent leads straight into the room. Press Space or tap **Skip** during the descent
to take control early.

The Dredger starts behind the gate. Shoot the yellow switch on the right jamb to open it.
Fire through the bars first for a safer fight. Releasing him early lets him charge, even
if he is already wounded.

Six headshots or twelve body shots bring him down. A blast can open the gate and damage
the Dredger at the same time. Only the best hit on him counts per blast. Watch his
health bar and move sideways or behind cover when **Dodge!** appears. Keep moving after a miss.
He can chase again before his next swing. Each punch deals 35 damage. A thud and a
health loss message confirm when he connects.

Once Level 1 has loaded, **Restart** in the pause menu replays the descent and resets the fight.
Defeat the Dredger and open the gate in either order to finish. At the ending, choose
**Restart Room** or **Replay Intro**. To play training again, return to the main menu
and select **Enter Arena**.

### Desktop

| Input                | Action                                |
| -------------------- | ------------------------------------- |
| Enter Arena / Resume | Capture pointer and enable mouse look |
| `W` `A` `S` `D`      | Move                                  |
| Mouse                | Look                                  |
| Left click           | Fire the shotgun                      |
| `R`                  | Reload the shotgun magazine           |
| `Space`              | Jump in training or skip the intro    |
| `Esc`                | Pause and release pointer lock        |

### Coarse touch

| Input                | Action                     |
| -------------------- | -------------------------- |
| Enter Arena / Resume | Start or resume touch play |
| Drag the left stick  | Move                       |
| Lift or tap stick    | Reload the magazine        |
| Drag the right side  | Aim                        |
| Lift or tap right    | Shoot at the crosshair     |
| **Jump**             | Jump during training       |
| **Pause**            | Pause and clear input      |

The player starts each run with 100 health. The health module immediately left of ammunition is
green above 60 health, amber from 31 through 60, red from 1 through 30, and disabled at zero. Damage
briefly pulses the module, dims the view and shades the edges red toward the attacker. The top
means ahead and the bottom means behind. The shading is subtler on desktop. Reduced motion
keeps the directional shading without dimming the view.

Below half health, a faint red border grows stronger as health drops, reaching full strength
at 5 health. At zero, the border disappears and movement, look, firing, and reload stop. The final
hit cue fades as the screen goes black. In training, the camera also drops. Select **Retry**
to restart training or **Retry Level 1** to restart the fight without the descent. Both
restore the selected control mode. You can also choose **Return to Main Menu**.

The shotgun starts each run with 10 rounds. Each valid shot consumes one round, and firing is
disabled while the magazine is empty or a reload is in progress. Reloading takes 1.15 seconds
and refills all 10 rounds. The game ignores reload requests while the magazine is full or a
reload is already underway. At zero rounds, the HUD shows **R to Reload** on desktop or
**Lift or tap stick to reload** on touch until reloading begins or ammunition is restored.
Trying to fire while empty pulses the reminder again without adding another message.
A successful shot plays the shotgun blast once. Each attempt to fire while empty plays the
empty-trigger sound once. A valid reload plays its sound once when reloading begins. Rate-limited
shots, shots during reload, and ignored reload attempts are silent.

Effects become available after their audio assets finish loading. Sounds triggered while audio is
loading or suspended are skipped rather than replayed later. Leaving the window or hiding the tab
stops current effects and pauses desktop play and all Level 1 sessions. Select **Resume**
to continue. During touch training, returning to visible, active play attempts to restore
audio automatically. If the browser requires another gesture, a gameplay tap, click, or
key press retries activation.

Shots play an impact sound when their nearest pellet collisions hit arena walls, obstacles, or
targets. Each target's visible meter updates as hits reduce its health. Pellet damage scales smoothly
with distance from the shot origin and accuracy on the target face. A depleted board dims and lets
shots pass through, but still blocks movement. The HUD shows the training objective and how many
targets you have cleared. On touch, look for **Clear targets**. Clearing the last target replaces
the objective and count with a 3, 2, 1 countdown to zombie practice.
If the renderer still needs time after the countdown, the HUD shows **Preparing zombie encounter…**
for up to two more seconds of active play. When the encounter starts, the boards and stands
disappear, leaving their lanes open. Five zombies emerge together from behind arena structures.

Zombies follow you around cover and into corners at subtly varied speeds with staggered run cycles.
They yield to one another and stop running while they wait for an opening. Each attacks when it
faces the player within the 0.80-unit bite range and has a clear line of sight. It resumes pursuit
if you leave bite range or break sight. A valid bite lands after a 240-millisecond windup, deals 5
damage, triggers the directional cue, and begins a 1.25-second cooldown. Leaving range or the
zombie's facing cone, breaking line of sight, or ending active play cancels a pending hit. Each
zombie independently reacts to shotgun hits and stops moving and colliding when killed. Arena
lights hit from at most 18 units away visibly break, stop illuminating the arena, and play their
destruction sound once. Later hits on the same light use the normal surface impact sound until
Restart restores it.

The main menu and pause dialog work without pointer lock. Desktop controls remain available on
fine-pointer browsers, including touch-capable computers whose primary pointer is not coarse.
