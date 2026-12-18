import { ground, smoothStep, type Blocker, type RoomPlayer } from './cistern';
import { clearPath, createPursuit, distance, type Point } from './cisternPursuit';

const swingSpeed = 1.6;
const fallSpeed = 1.35;
const gateLiftSeconds = 1.65;
const contact = 1;
const followThroughSeconds = 0.125;
const windupRange = 2.04;
// Allow for the player's body and a short backstep during the forward swing.
const punchReach = 2.5;
const maxHealth = 120;
export type BossHit = 'head' | 'body';
export type BossStatus = {
  health: number;
  released: boolean;
  windup: boolean;
  hit: BossHit | null;
};
export const initialBoss: BossStatus = {
  health: maxHealth,
  released: false,
  windup: false,
  hit: null,
};

export function bossAudio(player: RoomPlayer, boss: Point) {
  const dx = boss.x - player.x,
    dz = boss.z - player.z;
  const d = distance(player, boss);
  const pan = (dx * Math.cos(player.yaw) - dz * Math.sin(player.yaw)) / Math.max(1, d);
  return { pan, volume: 1 - smoothStep(1, 20, d) };
}

export function createGateFight(
  attackDuration: number,
  deathDuration: number,
  walls: readonly Blocker[],
) {
  const position = { x: 0.19, z: -12.49 };
  const route = createPursuit(walls);
  let state = initialBoss;
  let swing = 0,
    fall = 0,
    hitAge = Infinity,
    seenOpen = 0;
  let opened = 0,
    yaw = 0,
    travel = 0,
    runWeight = 0;
  let attack = false,
    escaped = false,
    nextGrowl = 0;
  let previousHit: BossHit | null = null;

  function status(change: Partial<BossStatus>) {
    state = { ...state, ...change };
  }
  function face(goal: Point, dt: number) {
    const angle = Math.atan2(goal.x - position.x, goal.z - position.z) - yaw;
    const delta = Math.atan2(Math.sin(angle), Math.cos(angle));
    yaw += Math.sign(delta) * Math.min(Math.abs(delta), dt * 9);
    return Math.abs(delta) < 0.45;
  }
  return {
    position,
    get status() {
      return state;
    },
    get alive() {
      return state.health > 0;
    },
    release() {
      if (state.released) return false;
      status({ released: true });
      nextGrowl = 2.2;
      return true;
    },
    hit(zone: BossHit) {
      if (!state.health) return false;
      const health = Math.max(0, state.health - (zone === 'head' ? 20 : 10));
      hitAge = 0;
      previousHit = zone;
      status({ health, hit: zone, windup: health > 0 && state.windup });
      return true;
    },
    advance(dt: number, player?: RoomPlayer) {
      hitAge += dt;
      if (state.hit && hitAge > 0.44) status({ hit: null });
      if (state.released) opened += dt;
      const lift = smoothStep(0, gateLiftSeconds, opened);
      const dead = state.health <= 0;
      let punch = false,
        damage = false,
        growl = false,
        running = false;
      nextGrowl -= dt;
      if (dead) fall += dt;
      else if (!player || lift < 1) {
        const before = swing;
        swing = (swing + dt * swingSpeed) % attackDuration;
        // The punch recording peaks 63 ms after it starts.
        const impact = contact - 0.063 * swingSpeed;
        punch = !!player && before < impact && swing >= impact;
        if (dt > 0 && player && nextGrowl <= 0 && distance(position, player) < 9) {
          growl = true;
          nextGrowl = 5;
        }
      } else if (dt > 0) {
        const range = distance(position, player);
        const clear = clearPath(position, player, walls);
        // Turn in place once in reach. Steering toward the doorway at
        // the same time would cancel this turn for a player by the jamb.
        const inReach = clear && range <= windupRange;
        if (!attack && inReach && face(player, dt)) {
          attack = true;
          swing = 0;
          status({ windup: true });
          growl = nextGrowl <= 0;
          if (growl) nextGrowl = 2.9;
        }
        if (attack) {
          // Commit to the direction of the windup. Sidestepping or getting
          // behind cover before contact cancels damage but not the animation.
          const before = swing;
          swing += dt * swingSpeed;
          if (before < contact && swing >= contact) {
            const forward =
              (player.x - position.x) * Math.sin(yaw) + (player.z - position.z) * Math.cos(yaw);
            damage = clear && range <= punchReach && forward > range * 0.7;
            punch = damage;
            status({ windup: false });
          }
          if (swing >= attackDuration) {
            swing = 0;
            attack = false;
          }
        }
        // Free his feet just after contact. Keep the full swing clock running
        // so catching up during recovery cannot start a second punch early.
        if (!inReach && (!attack || swing >= contact + swingSpeed * followThroughSeconds)) {
          if (position.z >= -9.12) escaped = true;
          const goal = escaped ? route(position, player) : { x: 0, z: -9.1 };
          if (goal && distance(position, goal) > 0.001 && face(goal, dt)) {
            const pace = ground(position.x, position.z) < 0 ? 3.65 : 4.85;
            const speed = attack ? pace * 1.35 : pace;
            const d = distance(position, goal);
            const step = Math.min(dt * speed, d, clear ? Math.max(0, range - 1.55) : Infinity);
            position.x += ((goal.x - position.x) * step) / d;
            position.z += ((goal.z - position.z) * step) / d;
            travel += step;
            running = step > 0;
          }
        }
      }
      if (!dead) runWeight = Math.max(0, Math.min(1, runWeight + (running ? 1 : -1) * dt * 8));
      const death = Math.min(fall * fallSpeed, deathDuration);
      const flash = 1 - smoothStep(0, 0.18, hitAge);
      return {
        position,
        yaw,
        travel,
        runWeight,
        death,
        swing,
        lift,
        flash,
        head: previousHit === 'head',
        released: state.released,
        windup: state.windup,
        punch,
        damage,
        growl,
      };
    },
    finished(dt: number, inView: () => boolean) {
      const ready = Math.min(opened - gateLiftSeconds, fall - deathDuration / fallSpeed);
      if (state.health > 0 || !state.released || ready < 0) return false;
      if (ready >= 4) return true;
      if (dt > 0 && inView()) seenOpen += dt;
      return seenOpen >= 1.4;
    },
  };
}

export type GatePose = ReturnType<ReturnType<typeof createGateFight>['advance']>;
