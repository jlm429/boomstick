# Controls

Select **Enter Arena** from the main menu, then select **Enter Arena** again to begin. On desktop,
the prompt explains mouse capture before the run starts. The browser's pointer-lock event is
authoritative: movement and mouse look begin only after capture succeeds. If pointer lock is
released, the game pauses and clears held input. Select **Resume** to capture the pointer again
from that click.

When the browser reports one or more touch points and a coarse primary pointer, the entry prompt
shows touch controls instead. Touch play starts without pointer lock. Drag the left stick to move
and use the right-side gameplay area to aim or fire. Releasing a primary pointer there in less than
250 milliseconds after moving less than 10 pixels immediately turns the authoritative player camera
and visible weapon toward the release position, then fires once along the new camera-forward
direction. Reaching 10 pixels commits the gesture to camera look and never fires. Cancelled
gestures, lost pointer capture, added look pointers, and UI controls do not themselves produce a
shot. Movement and UI touches remain independent from an owned look tap, so movement, aiming,
shooting, and reloading can overlap in either touch order. The center crosshair is hidden for touch
controls because a tap updates the camera aim. Jump, Reload, and Pause use dedicated labeled
controls. Touch pointers and queued input clear when play pauses, the tab is hidden, the run resets,
or the scene unmounts.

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
| Tap the right side   | Fire the shotgun           |
| Drag the right side  | Look                       |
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
A successful shot plays the shotgun blast once, and each trigger press while empty plays the
empty-trigger sound once. A valid reload plays its sound once when reloading begins; rate-limited
shots, shots during reload, and ignored reload attempts are silent.

Effects become available after their audio assets finish loading. Sounds triggered while audio is
loading or suspended are skipped rather than replayed later. Leaving the window or hiding the tab
stops current effects. Returning to visible, active play attempts to restore audio; if the browser
requires another gesture, a gameplay tap, click, or key press retries activation.

Shots play an impact sound when their nearest pellet collisions hit arena walls, obstacles, or
targets. Each target's visible meter updates as hits reduce its health. Pellet damage scales smoothly
with distance from the shot origin and accuracy on the target face. A depleted target remains visible,
dims, and no longer reacts to hits. The HUD prompts you to shoot all targets to begin zombie
practice and shows how many you have cleared. Clearing the last target starts a 3, 2, 1 countdown.
If the renderer still needs time after the countdown, the HUD shows **Preparing zombie encounter…**
for up to two more seconds of active play. When the encounter starts, the boards and stands clear away with their colliders.
Five zombies appear together from behind existing arena structures.
The zombies pursue at subtly varied, lifetime-stable speeds with staggered run cycles. They route around cover,
yield to nearby zombies and take available attack positions. Each attacks when it faces the player
within the 0.80-unit bite range and has a clear line of sight. It resumes pursuit if the player
moves out of reach or behind cover. A valid bite lands after a 240-millisecond windup, deals 5
damage, produces a brief subtle red burst, and begins a 1.25-second cooldown. Leaving range or the
zombie's facing cone, breaking line of sight, or ending active play cancels a pending hit. Each
zombie independently reacts to shotgun hits and stops moving and colliding when killed. Arena
lights hit from at most 18 units away visibly break, stop illuminating the arena, and play their
destruction sound once. Later hits on the same light use the normal surface impact sound until
Restart restores it.

The main menu and pause dialog work without pointer lock. Desktop controls remain available on
fine-pointer browsers, including touch-capable computers whose primary pointer is not coarse.
