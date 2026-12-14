import { ARENA_BLOCKS } from './arena';
import { PLAYER_COLLIDER_RADIUS } from './constants';
import {
  ZOMBIE_COLLIDER_RADIUS,
  selectZombieFacingDirection,
  type PlanarDirection as Point,
  type ZombieBehaviorMode,
} from './zombie';
import {
  pointOnRing,
  ZOMBIE_ATTACK_SLOT_COUNT,
  ZOMBIE_ATTACK_SLOT_RADIUS,
  type ZombieAttackSlotCoordinator,
} from './zombieAttackSlots';

type Probe = {
  canWalk: (from: Point, to: Point) => boolean;
  canSee: (from: Point, to: Point) => boolean;
};

const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.z - a.z);
const playerClearance = ZOMBIE_COLLIDER_RADIUS + PLAYER_COLLIDER_RADIUS + 0.02;
const zombieClearance = 2 * ZOMBIE_COLLIDER_RADIUS + 0.01;
const contactTolerance = 1e-6;
const cornerClearance = ZOMBIE_COLLIDER_RADIUS + 0.12;
const turnSpeed = 7;
const slotApproachDistance = 2.5;
const corners = ARENA_BLOCKS.filter(
  ({ position, halfExtents, id }) =>
    !id.endsWith('wall') &&
    position[1] - halfExtents[1] < 1 &&
    position[1] + halfExtents[1] > 0,
).flatMap(({ position, halfExtents }) =>
  [-1, 1].flatMap((x) =>
    [-1, 1].map((z) => ({
      x: position[0] + x * (halfExtents[0] + cornerClearance),
      z: position[2] + z * (halfExtents[2] + cornerClearance),
    })),
  ),
);

// Distance along a segment until first contact. A touching actor can always retreat.
function freeDistance(from: Point, to: Point, obstacle: Point, radius: number) {
  const length = distance(from, to);
  if (!length) return 0;
  const x = obstacle.x - from.x;
  const z = obstacle.z - from.z;
  const ahead = (x * (to.x - from.x) + z * (to.z - from.z)) / length;
  if (ahead <= contactTolerance || ahead > length + radius) return length;
  const chord = radius * radius - (x * x + z * z - ahead * ahead);
  return chord <= 0 ? length : Math.min(length, Math.max(0, ahead - Math.sqrt(chord)));
}

function canReachSlot(from: Point, point: Point, player: Point, probe: Probe) {
  return (
    freeDistance(from, point, player, playerClearance) === distance(from, point) &&
    probe.canWalk(from, point) &&
    probe.canSee(point, player)
  );
}

function approach(from: Point, player: Point, probe: Probe) {
  const range = distance(from, player);
  if (range === 0) return from;
  const scale = ZOMBIE_ATTACK_SLOT_RADIUS / range;
  const stop = {
    x: player.x + (from.x - player.x) * scale,
    z: player.z + (from.z - player.z) * scale,
  };
  if (probe.canWalk(from, stop) && probe.canSee(stop, player)) return stop;

  // A player flush with a wall can have less clearance than the pursuing capsule.
  let best = Infinity;
  let alternative: Point | null = null;
  for (let i = 0; i < ZOMBIE_ATTACK_SLOT_COUNT; i++) {
    const point = pointOnRing(player, i, ZOMBIE_ATTACK_SLOT_RADIUS);
    const length = distance(from, point);
    if (length < best && canReachSlot(from, point, player, probe)) {
      alternative = point;
      best = length;
    }
  }
  return alternative;
}

// A* over the expanded obstacle corners. Validate each leg against the live fixed colliders.
// Only the first bend is needed because direct pursuit resumes as soon as it clears.
function firstBend(start: Point, player: Point, probe: Probe) {
  const nodes = corners.map((point) => ({
    point,
    cost: Infinity,
    remaining: distance(point, player),
    first: point,
    visited: false,
  }));
  let current = start;
  let cost = 0;
  let first: Point | null = null;
  for (;;) {
    let best = Infinity;
    let next = null;
    for (const node of nodes) {
      if (node.visited) continue;
      const candidate = cost + distance(current, node.point);
      if (candidate < node.cost && probe.canWalk(current, node.point)) {
        node.cost = candidate;
        node.first = first ?? node.point;
      }
      if (node.cost + node.remaining < best) {
        best = node.cost + node.remaining;
        next = node;
      }
    }
    if (!next) return null;
    if (approach(next.point, player, probe)) return next.first;
    next.visited = true;
    current = next.point;
    cost = next.cost;
    first = next.first;
  }
}

export class ZombiePursuit {
  private bend: Point | null = null;
  private goal: Point | null = null;

  constructor(
    private readonly id: string,
    private readonly slots: ZombieAttackSlotCoordinator,
    private readonly probe: Probe,
  ) {}

  reset() {
    this.slots.release(this.id);
    this.slots.positions.delete(this.id);
    this.goal = this.bend = null;
  }

  private neighborClearance(from: Point, to: Point) {
    let length = Infinity;
    for (const [id, positions] of this.slots.positions) {
      if (id === this.id) continue;
      for (const position of positions)
        length = Math.min(length, freeDistance(from, to, position, zombieClearance));
    }
    return length;
  }

  private lane(from: Point, to: Point, player: Point) {
    return Math.min(
      freeDistance(from, to, player, playerClearance),
      this.neighborClearance(from, to),
    );
  }

  private steer(from: Point, to: Point, stride: number) {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const length = distance(from, to);
    const travel = Math.min(stride, length);
    for (const [id, positions] of this.slots.positions) {
      if (id === this.id) continue;
      for (const position of positions) {
        if (freeDistance(from, to, position, zombieClearance) >= travel) continue;
        const x = position.x - from.x;
        const z = position.z - from.z;
        const scale = travel / length;
        const tangent = ((dz * x - dx * z) * scale) / (x * x + z * z);
        const slide = { x: from.x - z * tangent, z: from.z + x * tangent };
        return this.probe.canWalk(from, slide) ? slide : from;
      }
    }
    return to;
  }

  private destination(from: Point, player: Point, mode: ZombieBehaviorMode, stride: number) {
    if (
      (mode === 'chase' || mode === 'attack') &&
      distance(from, player) <= slotApproachDistance
    ) {
      const slot = this.slots.claim(this.id, from, player, (point) => {
        if (!canReachSlot(from, point, player, this.probe)) return 'blocked';
        return this.neighborClearance(from, point) < distance(from, point)
          ? 'occupied'
          : 'clear';
      });
      if (slot) {
        this.bend = null;
        return slot.position;
      }
    } else this.slots.release(this.id);
    if (mode !== 'chase') return from;
    const direct = approach(from, player, this.probe);
    if (direct) {
      this.bend = null;
      return direct;
    }
    if (
      !this.bend ||
      !this.goal ||
      distance(player, this.goal) > 1.5 ||
      distance(from, this.bend) < 0.08 ||
      !this.probe.canWalk(from, this.bend) ||
      this.lane(from, this.bend, player) < stride
    ) {
      this.bend = firstBend(from, player, this.probe);
      this.goal = { x: player.x, z: player.z };
    }
    return this.bend ?? from;
  }

  step(
    from: Point,
    player: Point,
    mode: ZombieBehaviorMode,
    yaw: number,
    speed: number,
    delta: number,
  ) {
    const stride = speed * delta;
    const destination = this.destination(from, player, mode, stride);
    const to = mode === 'chase' ? this.steer(from, destination, stride) : destination;
    const length = distance(from, to);
    const movement = { x: to.x - from.x, z: to.z - from.z };
    const facing = selectZombieFacingDirection(
      mode,
      { x: player.x - from.x, z: player.z - from.z },
      movement,
    );
    const angle = facing.x || facing.z ? Math.atan2(facing.x, facing.z) : yaw;
    const turn = Math.atan2(Math.sin(angle - yaw), Math.cos(angle - yaw));
    yaw += Math.sign(turn) * Math.min(Math.abs(turn), turnSpeed * delta);
    const velocityScale =
      mode === 'chase' && length > 0
        ? (Math.min(speed, this.lane(from, to, player) / delta) *
            Math.max(0, Math.cos(angle - yaw))) /
          length
        : 0;
    const x = movement.x * velocityScale;
    const z = movement.z * velocityScale;
    this.slots.positions.set(
      this.id,
      x || z ? [{ x: from.x + x * delta, z: from.z + z * delta }, from] : [from],
    );
    return { yaw, x, z };
  }
}
