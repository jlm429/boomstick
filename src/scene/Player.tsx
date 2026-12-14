import { useFrame, useThree } from '@react-three/fiber';
import {
  CapsuleCollider,
  RigidBody,
  useAfterPhysicsStep,
  type RapierRigidBody,
} from '@react-three/rapier';
import { useCallback, useEffect, useRef } from 'react';
import { Euler, Vector3 } from 'three';
import { shouldResetPlayerPosition } from '../game/arena';
import {
  CAMERA_EYE_OFFSET,
  JUMP_VELOCITY,
  MAX_FRAME_DELTA,
  MOVE_SPEED,
  PLAYER_COLLIDER_RADIUS,
  PLAYER_SPAWN,
} from '../game/constants';
import {
  clearPressedKeys,
  clampLookPitch,
  consumeTouchLookOrientation,
  createPressedKeys,
  isGameControl,
  movementInput,
  mouseLookDelta,
  pressKey,
  releaseKey,
  type PressedKeys,
  type TouchInputState,
} from '../game/input';
import { movementVector } from '../game/movement';
import {
  DEATH_SEQUENCE_SECONDS,
  deathVisualAt,
  type PlayerLifeState,
} from '../game/playerHealth';
import { DEVELOPMENT_DIAGNOSTICS, reportRuntimeDiagnostics } from './runtimeDiagnostics';
import { aimOrientationFromClientPoint, applyCameraAim } from './shotDirection';

const UP = new Vector3(0, 1, 0);
const walkDirection = new Vector3();
const cameraDirection = new Vector3();
const tapAimDirection = new Vector3();
const rotation = new Euler(0, 0, 0, 'YXZ');

function resetBody(rigidBody: RapierRigidBody) {
  rigidBody.setTranslation(
    { x: PLAYER_SPAWN[0], y: PLAYER_SPAWN[1], z: PLAYER_SPAWN[2] },
    true,
  );
  rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
  rigidBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
}

export function Player({
  active,
  invertY,
  lifeState,
  touchInput,
}: {
  active: boolean;
  invertY: boolean;
  lifeState: PlayerLifeState;
  touchInput: TouchInputState;
}) {
  const body = useRef<RapierRigidBody>(null);
  const activeRef = useRef(active);
  const invertYRef = useRef(invertY);
  const lifeStateRef = useRef(lifeState);
  const previousLifeState = useRef(lifeState);
  const pressed = useRef<PressedKeys>(createPressedKeys());
  const yaw = useRef(0);
  const pitch = useRef(0);
  const deathElapsed = useRef(0);
  const lastDiagnosticSample = useRef(0);
  const { camera, gl } = useThree();

  const applyPendingTouchLook = useCallback(() => {
    const orientation = consumeTouchLookOrientation(
      touchInput,
      yaw.current,
      pitch.current,
      invertYRef.current,
    );
    yaw.current = orientation.yaw;
    pitch.current = orientation.pitch;
    applyCameraAim(camera, orientation, rotation);
  }, [camera, touchInput]);

  useEffect(() => {
    activeRef.current = active;
    if (!active) {
      clearPressedKeys(pressed.current);
      touchInput.clear();
    }
  }, [active, touchInput]);

  useEffect(() => {
    invertYRef.current = invertY;
  }, [invertY]);

  useEffect(() => {
    lifeStateRef.current = lifeState;
    if (previousLifeState.current !== lifeState) {
      clearPressedKeys(pressed.current);
      touchInput.clear();
      previousLifeState.current = lifeState;
    }
    if (lifeState === 'alive') {
      deathElapsed.current = 0;
    }
  }, [lifeState, touchInput]);

  useEffect(
    () =>
      touchInput.subscribeAction('aim-fire', (coordinates) => {
        if (!coordinates || !activeRef.current || lifeStateRef.current !== 'alive') return;
        applyPendingTouchLook();
        const orientation = aimOrientationFromClientPoint(
          camera,
          gl.domElement.getBoundingClientRect(),
          coordinates,
          yaw.current,
          tapAimDirection,
        );
        yaw.current = orientation.yaw;
        pitch.current = orientation.pitch;
        applyCameraAim(camera, orientation, rotation);
        touchInput.requestAction('fire', coordinates);
      }),
    [applyPendingTouchLook, camera, gl, touchInput],
  );

  useEffect(() => {
    const canvas = gl.domElement;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!activeRef.current || document.pointerLockElement !== canvas) return;
      pressKey(pressed.current, event.code, true);
      if (isGameControl(event.code)) event.preventDefault();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      releaseKey(pressed.current, event.code);
    };
    const clearInput = () => clearPressedKeys(pressed.current);
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') clearInput();
    };
    const onMouseMove = (event: MouseEvent) => {
      if (!activeRef.current || document.pointerLockElement !== canvas) return;
      if (!Number.isFinite(event.movementX) || !Number.isFinite(event.movementY)) return;
      const delta = mouseLookDelta(event.movementX, event.movementY, invertYRef.current);
      yaw.current += delta.yaw;
      pitch.current = clampLookPitch(pitch.current + delta.pitch);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearInput);
    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('mousemove', onMouseMove);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearInput);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('mousemove', onMouseMove);
    };
  }, [gl]);

  useAfterPhysicsStep(() => {
    if (!active || lifeState !== 'alive' || !body.current) return;
    const position = body.current.translation();
    if (shouldResetPlayerPosition(position.x, position.y, position.z)) return;
    camera.position.set(position.x, position.y + CAMERA_EYE_OFFSET, position.z);
  });

  useFrame(({ clock }, delta) => {
    if (activeRef.current && lifeState === 'alive') {
      applyPendingTouchLook();
    }
    if (!Number.isFinite(yaw.current) || !Number.isFinite(pitch.current)) {
      yaw.current = 0;
      pitch.current = 0;
    }
    rotation.set(pitch.current, yaw.current, 0);
    camera.quaternion.setFromEuler(rotation);

    const rigidBody = body.current;
    if (!rigidBody) return;
    const position = rigidBody.translation();
    if (shouldResetPlayerPosition(position.x, position.y, position.z)) {
      resetBody(rigidBody);
      camera.position.set(
        PLAYER_SPAWN[0],
        PLAYER_SPAWN[1] + CAMERA_EYE_OFFSET,
        PLAYER_SPAWN[2],
      );
      clearPressedKeys(pressed.current);
      touchInput.clear();
      return;
    }

    if (lifeState !== 'alive') {
      if (lifeState === 'dying' && Number.isFinite(delta) && delta > 0) {
        deathElapsed.current = Math.min(DEATH_SEQUENCE_SECONDS, deathElapsed.current + delta);
      } else if (lifeState === 'dead') {
        deathElapsed.current = DEATH_SEQUENCE_SECONDS;
      }
      const deathVisual = deathVisualAt(deathElapsed.current);
      camera.position.set(
        position.x,
        position.y + CAMERA_EYE_OFFSET - deathVisual.cameraDrop,
        position.z,
      );
      rotation.set(pitch.current, yaw.current, deathVisual.cameraRoll);
      camera.quaternion.setFromEuler(rotation);
      clearPressedKeys(pressed.current);
      touchInput.clear();
      return;
    }

    camera.position.set(position.x, position.y + CAMERA_EYE_OFFSET, position.z);
    if (
      DEVELOPMENT_DIAGNOSTICS.enabled &&
      clock.elapsedTime - lastDiagnosticSample.current >=
        DEVELOPMENT_DIAGNOSTICS.sampleIntervalSeconds
    ) {
      lastDiagnosticSample.current = clock.elapsedTime;
      reportRuntimeDiagnostics({
        cameraRotation: [pitch.current, yaw.current, 0],
        input: Object.keys(pressed.current),
        player: [position.x, position.y, position.z],
      });
    }

    if (!activeRef.current) return;
    if (!Number.isFinite(delta) || delta > MAX_FRAME_DELTA) {
      clearPressedKeys(pressed.current);
      touchInput.clear();
      const velocity = rigidBody.linvel();
      rigidBody.setLinvel(
        { x: 0, y: Number.isFinite(velocity.y) ? velocity.y : 0, z: 0 },
        true,
      );
      return;
    }

    const keyboardInput = movementVector(movementInput(pressed.current));
    const touchMovement = touchInput.movement();
    const input =
      keyboardInput[0] !== 0 || keyboardInput[1] !== 0 ? keyboardInput : touchMovement;
    camera.getWorldDirection(cameraDirection);
    cameraDirection.y = 0;
    if (
      !Number.isFinite(cameraDirection.x) ||
      !Number.isFinite(cameraDirection.y) ||
      !Number.isFinite(cameraDirection.z)
    )
      return;
    cameraDirection.normalize();
    walkDirection.crossVectors(cameraDirection, UP).multiplyScalar(input[0]);
    walkDirection.addScaledVector(cameraDirection, -input[1]);
    const hasInput = input[0] !== 0 || input[1] !== 0;
    if (hasInput) walkDirection.normalize();

    const velocity = rigidBody.linvel();
    const safeVerticalVelocity = Number.isFinite(velocity.y) ? velocity.y : 0;
    rigidBody.setLinvel(
      {
        x: hasInput ? walkDirection.x * MOVE_SPEED : 0,
        y: safeVerticalVelocity,
        z: hasInput ? walkDirection.z * MOVE_SPEED : 0,
      },
      true,
    );
    if (
      (pressed.current.Space || touchInput.hasJumpRequest()) &&
      Math.abs(safeVerticalVelocity) < 0.12
    ) {
      rigidBody.setLinvel(
        {
          x: hasInput ? walkDirection.x * MOVE_SPEED : 0,
          y: JUMP_VELOCITY,
          z: hasInput ? walkDirection.z * MOVE_SPEED : 0,
        },
        true,
      );
      releaseKey(pressed.current, 'Space');
      touchInput.consumeJump();
    }
  });

  return (
    <RigidBody
      ref={body}
      position={PLAYER_SPAWN}
      enabledRotations={[false, false, false]}
      canSleep={false}
      ccd
      friction={0}
      linearDamping={7}
    >
      <CapsuleCollider args={[0.45, PLAYER_COLLIDER_RADIUS]} />
    </RigidBody>
  );
}
