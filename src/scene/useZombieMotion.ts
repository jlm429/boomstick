import { useFrame } from '@react-three/fiber';
import { useBeforePhysicsStep, type RapierRigidBody } from '@react-three/rapier';
import { useRef, type RefObject } from 'react';
import type { Group } from 'three';
import { MAX_FRAME_DELTA } from '../game/constants';

export function useZombieMotion(
  bodyRef: RefObject<RapierRigidBody | null>,
  visualRef: RefObject<Group | null>,
  enabled: () => boolean,
  step: (
    position: ReturnType<RapierRigidBody['translation']>,
    yaw: number,
    delta: number,
  ) => { x: number; z: number; yaw: number },
) {
  const safeFrame = useRef(false);
  useFrame((_, delta) => {
    safeFrame.current = Number.isFinite(delta) && delta > 0 && delta <= MAX_FRAME_DELTA;
  }, -1);

  useBeforePhysicsStep(({ timestep }) => {
    const body = bodyRef.current;
    const visual = visualRef.current;
    if (!body || !enabled()) return;
    const motion =
      safeFrame.current && visual
        ? step(body.translation(), visual.rotation.y, timestep)
        : null;
    if (visual && motion) visual.rotation.y = motion.yaw;
    const velocity = body.linvel();
    body.setLinvel(
      { x: motion?.x ?? 0, y: Number.isFinite(velocity.y) ? velocity.y : 0, z: motion?.z ?? 0 },
      true,
    );
  });
  return safeFrame;
}
