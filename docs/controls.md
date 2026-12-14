# Controls

Select **Enter Arena** from the main menu, then select **Enter Arena** again to begin. On desktop,
the prompt explains mouse capture before the run starts. The browser's pointer-lock event is
authoritative: movement and mouse look begin only after capture succeeds. If pointer lock is
released, the game pauses and clears held input. Select **Resume** to capture the pointer again
from that click.

When the browser reports one or more touch points and a coarse primary pointer, the entry prompt
shows touch controls instead. Touch play starts without pointer lock. Push the left stick farther
to move faster. The inner 12% of its travel ignores drift. Drag on the right to move the view
under the fixed crosshair. Only travel beyond the first two CSS pixels moves the view. A touch
that starts in the aiming area never fires, even if it ends on **Fire**.

Press and release inside the **Fire** circle for one shot at the crosshair. You can hold the
button while using other fingers to move, aim or jump. Holding never repeats. Release outside
the circle to cancel. The game also cancels the press if the browser cancels the touch, loses
pointer capture or loses focus, or if you pause, hide the tab or restart. With **Fire** focused,
press `Enter` or `Space` once per shot.

**Loading** means the controls are still connecting. **Ready** means you can shoot. **Wait**
marks the 320 ms cooldown between shots. **Empty** calls for **Reload**, and **Reloading**
lasts until the magazine refills. If you release too early, the game won't fire automatically
when it becomes ready.

From the pause dialog, select **Restart** to return to the arena spawn and begin a fresh training
run with full health, a restored weapon, restored lights and targets, and no zombie, or select
**Return to Main Menu** to return to the landing page. After all five zombie corpses are removed,
the game pauses and shows **Training Complete**. Select **Restart Training** to reset the full
encounter and resume the selected control mode for a fresh run.

### Desktop

| Input                | Action                                |
| -------------------- | ------------------------------------- |
| Enter Arena / Resume | Capture pointer and enable mouse look |
| `W` `A` `S` `D`      | Move                                  |
| Mouse                | Look                                  |
| Left click           | Fire the shotgun                      |
| `R`                  | Reload the shotgun magazine           |
| `Space`              | Jump                                  |
| `Esc`                | Pause and release pointer lock        |

### Coarse touch

| Input                | Action                     |
| -------------------- | -------------------------- |
| Enter Arena / Resume | Start or resume touch play |
| Left movement stick  | Move                       |
| **Fire**             | Shoot at the crosshair     |
| Drag the right side  | Aim                        |
| **Reload**           | Reload the magazine        |
| **Jump**             | Jump                       |
| **Pause**            | Pause and clear input      |

The player starts each run with 100 health. The health module immediately left of ammunition is
green above 60 health, amber from 31 through 60, red from 1 through 30, and disabled at zero. Damage
briefly pulses the module. While the player is alive at 1 through 5 health, a red edge vignette warns
of critical health. At zero health, movement, look, firing, and reload stop during a roughly
one-second camera drop and fade. The defeat screen then offers **Retry**, which restores a fresh run
and resumes the selected control mode, or **Return to Main Menu**.

The shotgun starts each run with 10 rounds. Each valid shot consumes one round, and firing is
disabled while the magazine is empty or a reload is in progress. Press `R` or tap **Reload** with a
partially empty magazine to begin a fixed 1.15-second reload that refills all 10 rounds. At zero
rounds, the HUD shows **R to Reload** on desktop or **Tap Reload** on touch until reloading begins or
ammunition is restored; firing while empty pulses the reminder again without adding another message.
A successful shot plays the shotgun blast once. Each attempt to fire while empty plays the
empty-trigger sound once. A valid reload plays its sound once when reloading begins. Rate-limited
shots, shots during reload, and ignored reload attempts are silent.

Effects become available after their audio assets finish loading. Sounds triggered while audio is
loading or suspended are skipped rather than replayed later. Leaving the window or hiding the tab
stops current effects. Returning to visible, active play attempts to restore audio; if the browser
requires another gesture, a gameplay tap, click, or key press retries activation.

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
damage, produces a brief subtle red burst, and begins a 1.25-second cooldown. Leaving range or the
zombie's facing cone, breaking line of sight, or ending active play cancels a pending hit. Each
zombie independently reacts to shotgun hits and stops moving and colliding when killed. Arena
lights hit from at most 18 units away visibly break, stop illuminating the arena, and play their
destruction sound once. Later hits on the same light use the normal surface impact sound until
Restart restores it.

The main menu and pause dialog work without pointer lock. Desktop controls remain available on
fine-pointer browsers, including touch-capable computers whose primary pointer is not coarse.
