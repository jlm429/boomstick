import { useFrame } from '@react-three/fiber';
import { useBeforePhysicsStep, type RapierRigidBody } from '@react-three/rapier';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Group } from 'three';
import { MAX_FRAME_DELTA } from '../game/constants';
import { ZombieAttackSlotCoordinator } from '../game/zombieAttackSlots';

type Position = ReturnType<RapierRigidBody['translation']>;
type Actor = {
  readPosition: () => Position | null;
  move: (position: Position, delta: number) => void;
};

export function createZombiePack() {
  return { slots: new ZombieAttackSlotCoordinator(), actors: new Map<string, Actor>() };
}

export type ZombiePack = ReturnType<typeof createZombiePack>;

export function useZombiePack() {
  const [pack] = useState(createZombiePack);
  useBeforePhysicsStep(({ timestep }) => {
    const { actors, slots } = pack;
    const live = [];
    slots.positions.clear();
    for (const [id, actor] of actors) {
      const position = actor.readPosition();
      if (!position) continue;
      slots.positions.set(id, [position]);
      live.push({ actor, position });
    }
    for (const { actor, position } of live) actor.move(position, timestep);
  });
  return pack;
}

export function useZombieMotion(
  pack: ZombiePack,
  id: string,
  bodyRef: RefObject<RapierRigidBody | null>,
  visualRef: RefObject<Group | null>,
  enabled: () => boolean,
  step: (
    position: Position,
    yaw: number,
    delta: number,
  ) => { x: number; z: number; yaw: number },
) {
  const safeFrame = useRef(false);
  useFrame((_, delta) => {
    safeFrame.current = Number.isFinite(delta) && delta > 0 && delta <= MAX_FRAME_DELTA;
  }, -1);

  useLayoutEffect(() => {
    pack.actors.set(id, {
      readPosition: () => (enabled() && bodyRef.current ? bodyRef.current.translation() : null),
      move(position, delta) {
        const body = bodyRef.current;
        const visual = visualRef.current;
        if (!body) return;
        const motion =
          safeFrame.current && visual ? step(position, visual.rotation.y, delta) : null;
        if (visual && motion) visual.rotation.y = motion.yaw;
        const velocity = body.linvel();
        body.setLinvel(
          {
            x: motion?.x ?? 0,
            y: Number.isFinite(velocity.y) ? velocity.y : 0,
            z: motion?.z ?? 0,
          },
          true,
        );
      },
    });
  });
  useLayoutEffect(
    () => () => {
      pack.actors.delete(id);
    },
    [pack, id],
  );
  return safeFrame;
}
