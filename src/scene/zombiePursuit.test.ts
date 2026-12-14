import rapier from '@dimforge/rapier3d-compat';
import { beforeAll, expect, it } from 'vitest';
import { ARENA_BLOCKS } from '../game/arena';
import {
  TRAINING_ZOMBIE_SPAWNS,
  ZOMBIE_ATTACK_DISTANCE,
  ZOMBIE_COLLIDER_RADIUS,
  ZOMBIE_MOVE_SPEED,
  isZombieFacingPlayer,
  type PlanarDirection,
  type TrainingZombieSpawn,
} from '../game/zombie';
import { PLAYER_COLLIDER_RADIUS } from '../game/constants';
import { ZombiePursuit } from '../game/zombiePursuit';
import { ZombieAttackSlotCoordinator } from '../game/zombieAttackSlots';
import { createZombieObstacleProbe } from './zombieObstacleProbe';

beforeAll(async () => {
  await rapier.init();
});

const dt = 1 / 60;
const corners = [-23.161, 23.161].flatMap((x) => [-23.161, 23.161].map((z) => ({ x, z })));
const distance = (a: PlanarDirection, b: PlanarDirection) => Math.hypot(a.x - b.x, a.z - b.z);

function simulate(
  goal: PlanarDirection,
  spawns: readonly (TrainingZombieSpawn & { approachFrom?: PlanarDirection })[],
  seconds: number,
  multiplier: number | readonly number[] = 1,
  change?: 'remove-front' | PlanarDirection,
) {
  const world = new rapier.World({ x: 0, y: -20, z: 0 });
  try {
    for (const { position, halfExtents } of ARENA_BLOCKS) {
      world.createCollider(
        rapier.ColliderDesc.cuboid(...halfExtents).setTranslation(...position),
      );
    }
    const bodyAt = (x: number, y: number, z: number, damping: number) =>
      world.createRigidBody(
        rapier.RigidBodyDesc.dynamic()
          .setTranslation(x, y, z)
          .lockRotations()
          .setLinearDamping(damping)
          .setCcdEnabled(true)
          .setCanSleep(false),
      );
    const player = bodyAt(goal.x, 0.79, goal.z, 7);
    world.createCollider(
      rapier.ColliderDesc.capsule(0.45, PLAYER_COLLIDER_RADIUS).setFriction(0),
      player,
    );
    const slots = new ZombieAttackSlotCoordinator();
    const actors = spawns.map(({ position, rotation, id, approachFrom }, index) => {
      const body = bodyAt(...position, 6);
      world.createCollider(
        rapier.ColliderDesc.capsule(0.6, ZOMBIE_COLLIDER_RADIUS)
          .setTranslation(0, 0.98, 0)
          .setFriction(0.8),
        body,
      );
      const probe = createZombieObstacleProbe(rapier, world);
      return {
        id,
        body,
        approachFrom,
        yaw: rotation,
        probe,
        pursuit: new ZombiePursuit(id, slots, probe),
        firstBite: Infinity,
        speed:
          ZOMBIE_MOVE_SPEED * (typeof multiplier === 'number' ? multiplier : multiplier[index]),
        lateralSign: 0,
        reversals: 0,
      };
    });
    let drift = 0;
    let minClearance = Infinity;
    let minSeparation = Infinity;
    const obstacles = ARENA_BLOCKS.filter(({ id }) => id !== 'floor' && id !== 'landmark-top');
    for (let step = 0; step < seconds / dt; step++) {
      if (step === 60 && change) {
        if (change === 'remove-front') {
          const front = actors.shift()!;
          expect(front.firstBite).toBeLessThan(1);
          front.pursuit.reset();
          world.removeRigidBody(front.body);
        } else {
          goal = change;
          player.setTranslation({ ...goal, y: 0.79 }, true);
        }
      }
      world.step();
      const target = player.translation();
      player.setLinvel({ x: 0, y: player.linvel().y, z: 0 }, true);
      drift = Math.max(drift, distance(target, goal));
      slots.positions.clear();
      for (const { id, body } of actors) {
        const position = body.translation();
        for (const [other] of slots.positions.values())
          minSeparation = Math.min(minSeparation, distance(position, other));
        slots.positions.set(id, [position]);
      }
      for (const actor of actors) {
        const { body, probe } = actor;
        const p = body.translation();
        for (const { position, halfExtents } of obstacles) {
          const dx = Math.max(Math.abs(p.x - position[0]) - halfExtents[0], 0);
          const dz = Math.max(Math.abs(p.z - position[2]) - halfExtents[2], 0);
          minClearance = Math.min(minClearance, dx * dx + dz * dz);
        }
        probe.setHeight(p.y + 0.98);
        if (step === 0 && actor.approachFrom) {
          actor.pursuit.step(actor.approachFrom, target, 'chase', actor.yaw, actor.speed, dt);
        }
        const toPlayer = { x: target.x - p.x, z: target.z - p.z };
        const range = distance(target, p);
        const attack = range <= ZOMBIE_ATTACK_DISTANCE && probe.canSee(p, target);
        const v = actor.pursuit.step(
          p,
          target,
          attack ? 'attack' : 'chase',
          actor.yaw,
          actor.speed,
          dt,
        );
        actor.yaw = v.yaw;
        if (Math.abs(v.x) > 0.1) {
          if (actor.lateralSign * v.x < 0) actor.reversals++;
          actor.lateralSign = Math.sign(v.x);
        }
        body.setLinvel({ x: v.x, y: body.linvel().y, z: v.z }, true);
        if (attack && isZombieFacingPlayer(actor.yaw, toPlayer))
          actor.firstBite = Math.min(actor.firstBite, step * dt);
      }
      if (actors.length === 1 && Number.isFinite(actors[0].firstBite)) break;
    }
    expect(Math.sqrt(minClearance)).toBeGreaterThan(ZOMBIE_COLLIDER_RADIUS - 0.01);
    expect(minSeparation).toBeGreaterThanOrEqual(2 * ZOMBIE_COLLIDER_RADIUS);
    return {
      bites: actors.map((a) => a.firstBite),
      ranges: actors.map((a) => distance(a.body.translation(), goal)),
      drift,
      reversals: actors[0].reversals,
    };
  } finally {
    world.free();
  }
}

it.each(corners)(
  'reaches the flush corner $x, $z from every spawn at all three speeds',
  (goal) => {
    for (const spawn of TRAINING_ZOMBIE_SPAWNS)
      for (const speed of [0.95, 1, 1.05])
        expect(simulate(goal, [spawn], 24, speed).bites[0], spawn.id).toBeLessThan(24);
  },
);

it('rounds the wide west face without reversing across it', () => {
  for (const speed of [0.95, 1, 1.05]) {
    const result = simulate({ x: -8, z: 7.25 }, [TRAINING_ZOMBIE_SPAWNS[0]], 8, speed);
    expect(result.bites[0]).toBeLessThan(8);
    // One change of direction is necessary to come back around the end.
    expect(result.reversals).toBe(1);
  }
});

it.each([-1, 1])(
  'routes a grounded zombie around both west cover corners on side %i',
  (side) => {
    for (const end of [-1, 1]) {
      for (const [x, z, playerX, playerZ] of [
        [3.57, 1.51, 3.57, 0.1],
        [3.6, 1.35, 2.55, 1.78],
        [3.6, 1.15, 2.55, 1.78],
      ]) {
        const goal = { x: -8 + side * playerX, z: 5 + end * playerZ };
        const spawn = {
          ...TRAINING_ZOMBIE_SPAWNS[0],
          position: [-8 + side * x, 0, 5 + end * z] as const,
          rotation: Math.atan2(side * (playerX - x), end * (playerZ - z)),
        };
        const result = simulate(goal, [spawn], 4);
        expect(result.bites[0], JSON.stringify({ goal, start: spawn.position })).toBeLessThan(
          4,
        );
        expect(result.drift).toBeLessThan(0.05);
      }
    }
  },
);

it.each([
  { x: 0, z: 4 },
  { x: 0, z: -4 },
  { x: 4, z: 0 },
  { x: -4, z: 0 },
  { x: 3, z: 3 },
])('lets both grounded neighbors converge on the player at $x, $z', (goal) => {
  const rotation = Math.atan2(goal.x, goal.z);
  for (const offset of [0.383, 0.38501]) {
    const pair = [-offset, offset].map((x, index) => ({
      ...TRAINING_ZOMBIE_SPAWNS[index],
      position: [x * Math.cos(rotation), 0, -x * Math.sin(rotation)] as const,
      rotation,
    }));
    const result = simulate(goal, pair, 4);
    expect(Math.max(...result.bites), `offset ${offset}`).toBeLessThan(4);
    expect(result.drift).toBeLessThan(0.05);
  }
});

it('lets both grounded zombies round a shared turn at west cover', () => {
  const pair = [
    {
      ...TRAINING_ZOMBIE_SPAWNS[0],
      approachFrom: { x: -6, z: 2 },
      position: [-4.675, 0, 3.175],
    },
    {
      ...TRAINING_ZOMBIE_SPAWNS[1],
      approachFrom: { x: -7, z: 2 },
      position: [-3.925, 0, 3.025],
    },
  ] as const;
  const result = simulate({ x: -7.5, z: 7.25 }, pair, 8);
  expect(Math.max(...result.ranges)).toBeLessThan(2);
  expect(Math.min(...result.bites)).toBeLessThan(8);
  expect(result.drift).toBeLessThan(0.05);
});

it('does not drive a stationary player across the yard', () => {
  for (const speeds of [
    1,
    [1.0321, 1.0268, 1.0101, 1.0378, 0.994],
    [0.95, 1.05, 1.05, 0.95, 1],
  ]) {
    const result = simulate({ x: 0, z: 12 }, TRAINING_ZOMBIE_SPAWNS, 17, speeds);
    expect(result.drift).toBeLessThan(0.05);
    expect(Math.min(...result.bites)).toBeLessThan(8);
  }
});

it.each([
  ...corners,
  ...corners.map(({ x, z }) => ({ x: Math.sign(x) * 23.1, z: Math.sign(z) * 23.1 })),
  { x: 0, z: 23.161 },
  { x: 0, z: -23.161 },
  { x: -23.161, z: 0 },
  { x: 23.161, z: 0 },
])('gets a pack into a valid bite at $x, $z without shoving', (goal) => {
  const result = simulate(goal, TRAINING_ZOMBIE_SPAWNS, 24);
  expect(Math.min(...result.bites)).toBeLessThan(24);
  expect(result.drift).toBeLessThan(0.05);
});

it.each(ARENA_BLOCKS.filter((b) => /cover|pillar|landmark-left|landmark-right/.test(b.id)))(
  'reaches both sides and ends of $id from each spawn',
  ({ position, halfExtents }) => {
    for (const sign of [-1, 1]) {
      for (const [dx, dz] of [
        [halfExtents[0] + PLAYER_COLLIDER_RADIUS, 0],
        [0, halfExtents[2] + PLAYER_COLLIDER_RADIUS],
      ]) {
        const goal = { x: position[0] + sign * dx, z: position[2] + sign * dz };
        for (const spawn of TRAINING_ZOMBIE_SPAWNS) {
          expect(
            simulate(goal, [spawn], 24).bites[0],
            JSON.stringify({ goal, id: spawn.id }),
          ).toBeLessThan(24);
        }
      }
    }
  },
);

it('promotes the queued actor when the only corner approach opens', () => {
  const pair = [
    { ...TRAINING_ZOMBIE_SPAWNS[0], position: [-22.477, 0.03, 22.766] },
    { ...TRAINING_ZOMBIE_SPAWNS[1], position: [-21.7, 0.03, 22.3] },
  ] as const;
  const goal = { x: -23.161, z: 23.161 };
  const held = simulate(goal, pair, 3);
  expect(held.bites[1]).toBe(Infinity);
  expect(held.drift).toBeLessThan(0.05);
  const opened = simulate(goal, pair, 3, 1, 'remove-front');
  expect(opened.bites[0]).toBeGreaterThanOrEqual(1);
  expect(opened.bites[0]).toBeLessThan(2.5);
});

it('leaves the old detour when the player changes sides', () => {
  const goal = { x: -8, z: 7.25 };
  for (const x of [-13, -3]) {
    const moved = { x, z: 2 };
    const solo = simulate(goal, [TRAINING_ZOMBIE_SPAWNS[0]], 6, 1, moved);
    expect(solo.bites[0]).toBeLessThan(5);
    const pack = simulate(goal, TRAINING_ZOMBIE_SPAWNS, 9, 1, moved);
    expect(Math.min(...pack.bites)).toBeLessThan(5);
    expect(pack.drift).toBeLessThan(0.05);
  }
});
