import rapier from '@dimforge/rapier3d-compat';
import type { WorldStepCallback } from '@react-three/rapier';
import { renderHook } from '@testing-library/react';
import { Group } from 'three';
import { expect, it, vi } from 'vitest';
import { PLAYER_COLLIDER_RADIUS } from '../game/constants';
import {
  ZOMBIE_ATTACK_DISTANCE,
  ZOMBIE_COLLIDER_RADIUS,
  ZOMBIE_MOVE_SPEED,
} from '../game/zombie';
import { ZombieAttackSlotCoordinator } from '../game/zombieAttackSlots';
import { ZombiePursuit } from '../game/zombiePursuit';
import { useZombieMotion } from './useZombieMotion';
import { createZombieObstacleProbe } from './zombieObstacleProbe';

let frame: (state: unknown, delta: number) => void;
let beforeStep: WorldStepCallback;
vi.mock('@react-three/fiber', () => ({
  useFrame: (callback: typeof frame) => {
    frame = callback;
  },
}));
vi.mock('@react-three/rapier', () => ({
  useBeforePhysicsStep: (callback: WorldStepCallback) => {
    beforeStep = callback;
  },
}));

it('keeps clearance through a 100 ms physics catch-up after a normal frame', async () => {
  await rapier.init();
  const world = new rapier.World({ x: 0, y: -20, z: 0 });
  try {
    world.createCollider(rapier.ColliderDesc.cuboid(5, 0.5, 5).setTranslation(0, -0.5, 0));
    const player = world.createRigidBody(
      rapier.RigidBodyDesc.dynamic()
        .setTranslation(0, 0.79, 0.9)
        .lockRotations()
        .setLinearDamping(7),
    );
    world.createCollider(
      rapier.ColliderDesc.capsule(0.45, PLAYER_COLLIDER_RADIUS).setFriction(0),
      player,
    );
    const zombie = world.createRigidBody(
      rapier.RigidBodyDesc.dynamic().lockRotations().setLinearDamping(6).setCcdEnabled(true),
    );
    world.createCollider(
      rapier.ColliderDesc.capsule(0.6, ZOMBIE_COLLIDER_RADIUS)
        .setTranslation(0, 0.98, 0)
        .setFriction(0.8),
      zombie,
    );
    const probe = createZombieObstacleProbe(rapier, world);
    probe.setHeight(0.98);
    const pursuit = new ZombiePursuit('chaser', new ZombieAttackSlotCoordinator(), probe);
    const visual = new Group();
    renderHook(() =>
      useZombieMotion(
        { current: zombie },
        { current: visual },
        () => true,
        (position, yaw, dt) =>
          pursuit.step(
            position,
            player.translation(),
            'chase',
            yaw,
            ZOMBIE_MOVE_SPEED * 1.05,
            dt,
          ),
      ),
    );

    frame(null, 1 / 60);
    beforeStep(world);
    world.step();
    expect(zombie.translation().z).toBeGreaterThan(0.04);
    frame(null, 0.1);
    for (let i = 0; i < 6; i++) {
      beforeStep(world);
      world.step();
      expect(player.translation().z - zombie.translation().z).toBeGreaterThanOrEqual(0.74);
      expect(player.translation().z).toBeCloseTo(0.9, 4);
    }
    expect(player.translation().z - zombie.translation().z).toBeLessThanOrEqual(
      ZOMBIE_ATTACK_DISTANCE,
    );
  } finally {
    world.free();
  }
});
