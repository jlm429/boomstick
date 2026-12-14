import rapier from '@dimforge/rapier3d-compat';
import { expect, it } from 'vitest';
import { ZOMBIE_ATTACK_DISTANCE, ZOMBIE_COLLIDER_RADIUS } from '../game/zombie';
import { ZombieAttackSlotCoordinator } from '../game/zombieAttackSlots';
import { createZombieObstacleProbe } from './zombieObstacleProbe';

it('blocks inward movement at cover contact and leaves tangent movement and retreat open', async () => {
  await rapier.init();
  const world = new rapier.World({ x: 0, y: 0, z: 0 });
  try {
    world.createCollider(rapier.ColliderDesc.cuboid(0.5, 1, 2).setTranslation(-0.5, 1, 0));
    world.step();
    const probe = createZombieObstacleProbe(rapier, world);
    probe.setHeight(1);
    const from = { x: ZOMBIE_COLLIDER_RADIUS, z: 0 };
    expect(probe.canWalk(from, { x: from.x - 0.04, z: 0 })).toBe(false);
    expect(probe.canWalk(from, { x: from.x, z: 2 })).toBe(true);
    expect(probe.canWalk(from, { x: from.x + 2, z: 0 })).toBe(true);
    expect(probe.canSee(from, { x: from.x - 0.74, z: 0 })).toBe(false);
    expect(probe.canSee(from, { x: from.x + 0.74, z: 0 })).toBe(true);
  } finally {
    world.free();
  }
});

it('lets an adjacent zombie reach bite range beside a zombie already biting', async () => {
  await rapier.init();
  const world = new rapier.World({ x: 0, y: 0, z: 0 });
  try {
    const slots = new ZombieAttackSlotCoordinator();
    const player = { x: 0, z: 0 };
    const unobstructed = () => 'clear' as const;
    const first = slots.claim('first', { x: 0, z: 2 }, player, unobstructed)!;
    const neighbor = slots.claim('neighbor', { x: 2, z: 2 }, player, unobstructed)!;
    expect(neighbor.index).toBe(first.index + 1);

    world.createCollider(
      rapier.ColliderDesc.capsule(0.6, ZOMBIE_COLLIDER_RADIUS).setTranslation(
        first.position.x,
        1,
        ZOMBIE_ATTACK_DISTANCE,
      ),
    );
    world.step();

    const { x, z } = neighbor.position;
    expect(Math.hypot(x, z)).toBeLessThan(ZOMBIE_ATTACK_DISTANCE);
    expect(
      world.castShape(
        { x: 3 * x, y: 1, z: 3 * z },
        { x: 0, y: 0, z: 0, w: 1 },
        { x: -2 * x, y: 0, z: -2 * z },
        new rapier.Capsule(0.6, ZOMBIE_COLLIDER_RADIUS),
        0,
        1,
        true,
      ),
    ).toBeNull();
  } finally {
    world.free();
  }
});

it('checks the last part of a bite even after a clear approach sweep', async () => {
  await rapier.init();
  const world = new rapier.World({ x: 0, y: 0, z: 0 });
  try {
    world.createCollider(rapier.ColliderDesc.cuboid(0.02, 1, 1).setTranslation(-0.36, 1, 0));
    world.step();
    const probe = createZombieObstacleProbe(rapier, world);
    probe.setHeight(1);
    const stop = { x: -0.79, z: 0 };
    expect(probe.canWalk({ x: -2, z: 0 }, stop)).toBe(true);
    expect(probe.canSee(stop, { x: 0, z: 0 })).toBe(false);
  } finally {
    world.free();
  }
});
