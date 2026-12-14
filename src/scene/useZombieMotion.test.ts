import rapier from '@dimforge/rapier3d-compat';
import type { WorldStepCallback } from '@react-three/rapier';
import { renderHook } from '@testing-library/react';
import { Group } from 'three';
import { beforeEach, expect, it, vi } from 'vitest';
import { ARENA_BLOCKS } from '../game/arena';
import { PLAYER_COLLIDER_RADIUS } from '../game/constants';
import {
  ZOMBIE_ATTACK_DISTANCE,
  ZOMBIE_COLLIDER_RADIUS,
  ZOMBIE_MOVE_SPEED,
} from '../game/zombie';
import { ZombiePursuit } from '../game/zombiePursuit';
import { useZombieMotion, useZombiePack } from './useZombieMotion';
import { createZombieObstacleProbe } from './zombieObstacleProbe';

const frames: ((state: unknown, delta: number) => void)[] = [];
const frame = (delta: number) => frames.forEach((callback) => callback(null, delta));
beforeEach(() => {
  frames.length = 0;
});
let beforeStep: WorldStepCallback;
vi.mock('@react-three/fiber', () => ({
  useFrame: (callback: (typeof frames)[number]) => {
    frames.push(callback);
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
    const pack = renderHook(useZombiePack).result.current;
    const pursuit = new ZombiePursuit('chaser', pack.slots, probe);
    const visual = new Group();
    renderHook(() =>
      useZombieMotion(
        pack,
        'chaser',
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

    frame(1 / 60);
    beforeStep(world);
    world.step();
    expect(zombie.translation().z).toBeGreaterThan(0.04);
    frame(0.1);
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

it.each([false, true])(
  'reserves west bend strides on resume and catch-up (reverse %s)',
  async (reverse) => {
    await rapier.init();
    const world = new rapier.World({ x: 0, y: -20, z: 0 });
    try {
      for (const { position, halfExtents } of ARENA_BLOCKS)
        world.createCollider(
          rapier.ColliderDesc.cuboid(...halfExtents).setTranslation(...position),
        );
      const pack = renderHook(useZombiePack).result.current;
      const goal = { x: -7.5, z: 7.25 };
      let active = true;
      const starts = [
        { id: 'west', x: -4.945, z: 3.1 },
        { id: 'north', x: -4.51, z: 2.417 },
      ];
      if (reverse) starts.reverse();
      const actors = starts.map(({ id, x, z }) => {
        const body = world.createRigidBody(
          rapier.RigidBodyDesc.dynamic()
            .setTranslation(x, 0, z)
            .lockRotations()
            .setLinearDamping(6)
            .setCcdEnabled(true),
        );
        world.createCollider(
          rapier.ColliderDesc.capsule(0.6, ZOMBIE_COLLIDER_RADIUS)
            .setTranslation(0, 0.98, 0)
            .setFriction(0.8),
          body,
        );
        const visual = new Group();
        visual.rotation.y = Math.atan2(-4.3 - x, 3.1 - z);
        const probe = createZombieObstacleProbe(rapier, world);
        probe.setHeight(0.98);
        const pursuit = new ZombiePursuit(id, pack.slots, probe);
        renderHook(() =>
          useZombieMotion(
            pack,
            id,
            { current: body },
            { current: visual },
            () => active,
            (position, yaw, dt) =>
              pursuit.step(position, goal, 'chase', yaw, ZOMBIE_MOVE_SPEED, dt),
          ),
        );
        return { body, pursuit };
      });
      world.step();
      const separation = (dt: number) => {
        const [a, b] = actors.map(({ body }) => {
          const p = body.translation();
          const v = body.linvel();
          return { x: p.x + v.x * dt, z: p.z + v.z * dt };
        });
        return Math.hypot(a.x - b.x, a.z - b.z);
      };
      frame(1 / 60);
      beforeStep(world);
      expect(separation(world.timestep)).toBeGreaterThanOrEqual(2 * ZOMBIE_COLLIDER_RADIUS);
      world.step();
      active = false;
      for (const { body, pursuit } of actors) {
        pursuit.reset();
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
      beforeStep(world);
      for (const { body } of actors) expect(body.linvel()).toMatchObject({ x: 0, z: 0 });
      const paused = actors.map(({ body }) => body.translation());
      active = true;
      frame(0.1);
      for (let i = 0; i < 6; i++) {
        beforeStep(world);
        expect(separation(world.timestep)).toBeGreaterThanOrEqual(2 * ZOMBIE_COLLIDER_RADIUS);
        world.step();
        expect(separation(0)).toBeGreaterThanOrEqual(2 * ZOMBIE_COLLIDER_RADIUS);
      }
      for (const [i, { body }] of actors.entries()) {
        const { x, z } = body.translation();
        expect(Math.hypot(x - paused[i].x, z - paused[i].z)).toBeGreaterThan(0.01);
      }
      frame(0.2);
      beforeStep(world);
      world.step();
      for (const { body, pursuit } of actors) {
        expect(Math.hypot(body.linvel().x, body.linvel().z)).toBeLessThan(0.001);
        pursuit.reset();
      }
      frame(1 / 60);
      beforeStep(world);
      expect(separation(world.timestep)).toBeGreaterThanOrEqual(2 * ZOMBIE_COLLIDER_RADIUS);
    } finally {
      world.free();
    }
  },
);
