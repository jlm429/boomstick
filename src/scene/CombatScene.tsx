import { CuboidCollider, RigidBody } from '@react-three/rapier';
import { useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import {
  Group,
  Matrix3,
  type Intersection,
  MeshStandardMaterial,
  Object3D,
  PointLight,
  Raycaster,
  Vector3,
} from 'three';
import {
  INITIAL_WEAPON_STATE,
  RELOAD_SECONDS,
  canFireShot,
  canFireWeapon,
  completeReload,
  consumeRound,
  isReloadInput,
  pelletOffsets,
  reloadPoseAt,
  startReload,
  type ReloadPose,
  type WeaponState,
} from '../game/shooting';
import {
  createArenaImpactState,
  hitBreakableLight,
  selectImpactSound,
  type ImpactSound,
  type ShotImpact,
  type ShotImpactBatchHandler,
  type ShotImpactHandler,
} from '../game/impacts';
import {
  advanceEncounterCountdown,
  createEncounterState,
  createTrainingTargetHealth,
  hasEncounterPresentationChanged,
  updateTrainingProgress,
  type EncounterState,
} from '../game/encounter';
import {
  ARENA_TARGETS,
  TARGET_HIT_RADIUS,
  hitTarget,
  isTargetDepleted,
  type TargetDefinition,
} from '../game/targets';
import {
  DEATH_SEQUENCE_SECONDS,
  deathVisualAt,
  type PlayerLifeState,
} from '../game/playerHealth';
import type { TouchInputState } from '../game/input';
import { BreakableLights } from './Arena';
import { DEVELOPMENT_DIAGNOSTICS, reportRuntimeDiagnostics } from './runtimeDiagnostics';
import { alignWeaponWithCamera } from './shotDirection';
import { WeaponAudio } from './weaponAudio';
import { beginZombieRaycastShot } from './zombieAssets';
import { useEffectAudio } from './AudioContext';
import { createShotgunModel, MUZZLE_FLASH_SECONDS } from './shotgunModel';
import { SurfaceFinish } from './SurfaceFinish';
import { ImpactParticles } from './ImpactParticles';
import { ImpactParticlePool, SURFACE_POOL_CAPACITY } from './particlePool';

const cameraDirection = new Vector3();
const cameraRight = new Vector3();
const cameraUp = new Vector3();
const pelletDirection = new Vector3();
const targetLocalHitPoint = new Vector3();
const impactNormal = new Vector3();
const impactNormalMatrix = new Matrix3();
const raycaster = new Raycaster();
const HIT_FLASH_SECONDS = 0.18;
const TARGET_HEALTH_METER_WIDTH = 1.04;
const TARGET_HEALTH_METER_HEIGHT = 0.1;
const TARGET_HEALTH_METER_FRAME_WIDTH = 1.12;
const TARGET_HEALTH_METER_FRAME_HEIGHT = 0.18;
const TARGET_HEALTH_METER_Y_GAP = 0.3;
const TARGET_HEALTH_METER_Z_OFFSET = 0.08;

type LocatedShotImpactHandler = Readonly<
  | { batch: ShotImpactBatchHandler; individual: null }
  | { batch: null; individual: ShotImpactHandler }
>;

function shotImpactHandler(object: Object3D): LocatedShotImpactHandler | null {
  let current: Object3D | null = object;
  while (current) {
    const onShotImpacts = current.userData.onShotImpacts as ShotImpactBatchHandler | undefined;
    if (onShotImpacts) return { batch: onShotImpacts, individual: null };
    const onShotImpact = current.userData.onShotImpact as ShotImpactHandler | undefined;
    if (onShotImpact) return { batch: null, individual: onShotImpact };
    current = current.parent;
  }
  return null;
}

function TargetVisual({
  target,
  onHealthChange,
}: {
  target: TargetDefinition;
  onHealthChange: (targetId: string, health: number) => void;
}) {
  const groupRef = useRef<Group>(null);
  const meterRef = useRef<Group>(null);
  const materialRef = useRef<MeshStandardMaterial>(null);
  const hitAtRef = useRef<number | null>(null);
  const [health, setHealth] = useState(target.maximumHealth);
  const healthRef = useRef(health);
  const depleted = isTargetDepleted(health);
  const healthRatio = health / target.maximumHealth;

  useFrame(({ camera }) => {
    const elapsed =
      hitAtRef.current === null ? Infinity : performance.now() / 1000 - hitAtRef.current;
    const strength = Math.max(0, 1 - elapsed / HIT_FLASH_SECONDS);
    if (materialRef.current) {
      materialRef.current.emissiveIntensity = strength * 2;
    }
    if (meterRef.current) meterRef.current.quaternion.copy(camera.quaternion);
  });

  const onShotImpact: ShotImpactHandler = ({ distance, point }) => {
    if (!groupRef.current) return null;
    targetLocalHitPoint.set(point.x, point.y, point.z);
    groupRef.current.worldToLocal(targetLocalHitPoint);
    const result = hitTarget(
      healthRef.current,
      distance,
      targetLocalHitPoint,
      target.maximumHealth,
    );
    if (!result.reacted) return null;

    healthRef.current = result.health;
    setHealth(result.health);
    onHealthChange(target.id, result.health);
    hitAtRef.current = performance.now() / 1000;
    return 'wall';
  };

  return (
    <group ref={groupRef} position={[...target.position]} userData={{ onShotImpact }}>
      <mesh
        position={[0, -(target.position[1] + target.halfExtents[1]) / 2, 0]}
        castShadow
        raycast={() => null}
      >
        <boxGeometry args={[0.18, target.position[1] - target.halfExtents[1], 0.2]} />
        <meshStandardMaterial color="#575143" roughness={0.95}>
          <SurfaceFinish variant="wood" repeat={1} />
        </meshStandardMaterial>
      </mesh>
      <mesh position={[0, -target.position[1] + 0.055, 0]} castShadow raycast={() => null}>
        <boxGeometry args={[1.14, 0.11, 0.56]} />
        <meshStandardMaterial color="#4e4c42" roughness={0.96} />
      </mesh>
      <mesh castShadow receiveShadow raycast={depleted ? () => null : undefined}>
        <boxGeometry
          args={target.halfExtents.map((value) => value * 2) as [number, number, number]}
        />
        <meshStandardMaterial
          ref={materialRef}
          color={depleted ? '#55544b' : '#e6dbc2'}
          emissive="#e5683b"
          emissiveIntensity={0}
          roughness={0.92}
        >
          <SurfaceFinish variant="wood" tint />
        </meshStandardMaterial>
      </mesh>
      <mesh
        position={[0, 0, target.halfExtents[2] + 0.012]}
        raycast={depleted ? () => null : undefined}
      >
        <circleGeometry args={[TARGET_HIT_RADIUS, 24]} />
        <meshBasicMaterial color={depleted ? '#202321' : '#18252d'} />
      </mesh>
      <mesh
        position={[0, 0, target.halfExtents[2] + 0.02]}
        raycast={depleted ? () => null : undefined}
      >
        <circleGeometry args={[0.23, 24]} />
        <meshBasicMaterial color={depleted ? '#665c3d' : '#eda83a'} />
      </mesh>
      <group
        ref={meterRef}
        position={[
          0,
          target.halfExtents[1] + TARGET_HEALTH_METER_Y_GAP,
          target.halfExtents[2] + TARGET_HEALTH_METER_Z_OFFSET,
        ]}
      >
        <mesh raycast={() => null}>
          <planeGeometry
            args={[TARGET_HEALTH_METER_FRAME_WIDTH, TARGET_HEALTH_METER_FRAME_HEIGHT]}
          />
          <meshBasicMaterial color={depleted ? '#211714' : '#351713'} />
        </mesh>
        <mesh
          position={[-((1 - healthRatio) * TARGET_HEALTH_METER_WIDTH) / 2, 0, 0.006]}
          scale={[healthRatio, 1, 1]}
          raycast={() => null}
        >
          <planeGeometry args={[TARGET_HEALTH_METER_WIDTH, TARGET_HEALTH_METER_HEIGHT]} />
          <meshBasicMaterial color={depleted ? '#3c2922' : '#d7a454'} />
        </mesh>
      </group>
    </group>
  );
}

export function TargetColliders() {
  return (
    <>
      {ARENA_TARGETS.map((target) => (
        <RigidBody
          key={target.id}
          type="fixed"
          colliders={false}
          position={[...target.position]}
        >
          <CuboidCollider args={[...target.halfExtents]} />
        </RigidBody>
      ))}
    </>
  );
}

function TargetVisuals({
  onHealthChange,
}: {
  onHealthChange: (targetId: string, health: number) => void;
}) {
  return (
    <>
      {ARENA_TARGETS.map((target) => (
        <TargetVisual key={target.id} target={target} onHealthChange={onHealthChange} />
      ))}
    </>
  );
}

export function Shotgun({
  active = true,
  lifeState,
  shotIdRef,
  weaponStateRef,
  reloadStartedAtRef,
}: {
  active?: boolean;
  lifeState: PlayerLifeState;
  shotIdRef: MutableRefObject<number>;
  weaponStateRef: MutableRefObject<WeaponState>;
  reloadStartedAtRef: MutableRefObject<number>;
}) {
  const [gun] = useState(createShotgunModel);
  const mesh = useRef<Group>(null);
  const muzzleLight = useRef<PointLight>(null);
  const { camera, gl, scene } = useThree();
  useEffect(() => {
    gl.compile(gun.flash, camera, scene);
    return gun.dispose;
  }, [camera, gl, scene, gun]);
  const recoil = useRef(0);
  const flash = useRef(0);
  const deathElapsedRef = useRef(0);
  const renderedShotId = useRef(0);
  const reloadPoseRef = useRef<ReloadPose>({
    phase: 'complete',
    positionX: 0,
    positionY: 0,
    positionZ: 0,
    rotationX: 0,
    rotationZ: 0,
  });

  useFrame((_, delta) => {
    if (lifeState === 'alive') {
      deathElapsedRef.current = 0;
    } else if (lifeState === 'dying' && Number.isFinite(delta) && delta > 0) {
      deathElapsedRef.current = Math.min(
        DEATH_SEQUENCE_SECONDS,
        deathElapsedRef.current + delta,
      );
    } else if (lifeState === 'dead') {
      deathElapsedRef.current = DEATH_SEQUENCE_SECONDS;
    }
    const newShot = renderedShotId.current !== shotIdRef.current;
    if (newShot) {
      renderedShotId.current = shotIdRef.current;
      recoil.current = 1;
      flash.current = 1;
    }
    recoil.current = Math.max(0, recoil.current - delta * 6);
    if (lifeState !== 'alive') flash.current = 0;
    else if (active && Number.isFinite(delta) && delta > 0) {
      const fade = delta / MUZZLE_FLASH_SECONDS;
      flash.current = newShot && fade >= 1 ? 1 : Math.max(0, flash.current - fade);
    }
    gun.pulse(flash.current, renderedShotId.current);
    if (muzzleLight.current) muzzleLight.current.intensity = flash.current * 8;

    if (!mesh.current) return;
    mesh.current.visible = lifeState !== 'dead';
    const deathVisual = deathVisualAt(deathElapsedRef.current);
    const reloadPose = reloadPoseAt(
      weaponStateRef.current.isReloading
        ? performance.now() / 1000 - reloadStartedAtRef.current
        : RELOAD_SECONDS,
      reloadPoseRef.current,
    );
    alignWeaponWithCamera(mesh.current, camera);
    mesh.current.rotateX(-0.08 + reloadPose.rotationX);
    mesh.current.rotateZ(reloadPose.rotationZ);
    mesh.current.translateX(reloadPose.positionX);
    mesh.current.translateY(
      -0.52 + reloadPose.positionY + recoil.current * 0.06 - deathVisual.cameraDrop * 0.72,
    );
    mesh.current.translateZ(-1.15 + reloadPose.positionZ + recoil.current * 0.16);
  });

  return (
    <primitive ref={mesh} object={gun.model} scale={0.68}>
      <pointLight
        ref={muzzleLight}
        position={[0, 0.16, -2.02]}
        intensity={0}
        distance={4}
        color="#ff9d45"
      />
    </primitive>
  );
}

export function FireInput({
  active,
  fire,
  touchInput,
}: {
  active: boolean;
  fire: (source: 'desktop' | 'touch') => boolean;
  touchInput: TouchInputState;
}) {
  const { gl } = useThree();
  const activeRef = useRef(active);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    const canvas = gl.domElement;
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || !activeRef.current || document.pointerLockElement !== canvas)
        return;
      fire('desktop');
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [fire, gl]);

  useEffect(() => {
    if (active) return touchInput.subscribeAction('fire', () => fire('touch'));
  }, [active, fire, touchInput]);

  return null;
}

export function ReloadInput({
  active,
  reload,
  touchInput,
}: {
  active: boolean;
  reload: () => boolean;
  touchInput: TouchInputState;
}) {
  const { gl } = useThree();
  const activeRef = useRef(active);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !isReloadInput(event.code, event.repeat) ||
        !activeRef.current ||
        document.pointerLockElement !== gl.domElement
      )
        return;
      if (reload()) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [gl, reload]);

  useEffect(
    () =>
      touchInput.subscribeAction('reload', () => {
        if (activeRef.current) reload();
      }),
    [reload, touchInput],
  );

  return null;
}

export function CombatScene({
  showTargets,
  zombieRendererReady,
  active,
  playerLifeState,
  onEncounterStateChange,
  onEmptyFire,
  onWeaponStateChange,
  touchInput,
}: {
  showTargets: boolean;
  zombieRendererReady: boolean;
  active: boolean;
  playerLifeState: PlayerLifeState;
  onEncounterStateChange: (state: EncounterState) => void;
  onEmptyFire: () => void;
  onWeaponStateChange: (state: WeaponState) => void;
  touchInput: TouchInputState;
}) {
  const { camera, scene } = useThree();
  const shotIdRef = useRef(0);
  const lastShotAt = useRef(-Infinity);
  const weaponStateRef = useRef<WeaponState>(INITIAL_WEAPON_STATE);
  const reloadStartedAtRef = useRef(-Infinity);
  const effectAudio = useEffectAudio();
  const [weaponAudio] = useState(() => new WeaponAudio(effectAudio));
  const [surfacePool] = useState(() => new ImpactParticlePool(SURFACE_POOL_CAPACITY));
  const [impactState, setImpactState] = useState(createArenaImpactState);
  const impactStateRef = useRef(impactState);
  const encounterStateRef = useRef(createEncounterState());
  const trainingTargetHealthRef = useRef(createTrainingTargetHealth());
  const intersectionsRef = useRef<Intersection[]>([]);
  const impactBatchMapRef = useRef(new Map<ShotImpactBatchHandler, ShotImpact[]>());
  const impactBatchPoolRef = useRef<ShotImpact[][]>([]);
  const resolvedImpactsRef = useRef<
    {
      batch: ShotImpactBatchHandler | null;
      distance: number;
      order: number;
      sound: ImpactSound;
      collision: Intersection;
    }[]
  >([]);

  const updateWeaponState = useCallback(
    (state: WeaponState) => {
      weaponStateRef.current = state;
      onWeaponStateChange(state);
    },
    [onWeaponStateChange],
  );

  useEffect(() => {
    onWeaponStateChange(weaponStateRef.current);
    if (DEVELOPMENT_DIAGNOSTICS.enabled) {
      reportRuntimeDiagnostics({ shotDirection: null });
    }
  }, [onWeaponStateChange]);

  useEffect(() => () => weaponAudio.stop(), [weaponAudio]);

  useEffect(() => {
    if (playerLifeState === 'alive' || !weaponStateRef.current.isReloading) return;
    reloadStartedAtRef.current = -Infinity;
    updateWeaponState({ ...weaponStateRef.current, isReloading: false });
    weaponAudio.stop();
  }, [playerLifeState, updateWeaponState, weaponAudio]);

  const hitLight = useCallback((lightId: string, distance: number) => {
    const impact = hitBreakableLight(impactStateRef.current, lightId, distance);
    if (impact.state !== impactStateRef.current) {
      impactStateRef.current = impact.state;
      setImpactState(impact.state);
    }
    return impact.sound;
  }, []);

  const updateEncounterState = useCallback(
    (nextState: EncounterState) => {
      const previousState = encounterStateRef.current;
      encounterStateRef.current = nextState;
      if (hasEncounterPresentationChanged(previousState, nextState)) {
        onEncounterStateChange(nextState);
      }
    },
    [onEncounterStateChange],
  );

  const updateTargetHealth = useCallback(
    (targetId: string, health: number) => {
      trainingTargetHealthRef.current = {
        ...trainingTargetHealthRef.current,
        [targetId]: health,
      };
      updateEncounterState(
        updateTrainingProgress(encounterStateRef.current, trainingTargetHealthRef.current),
      );
    },
    [updateEncounterState],
  );

  useFrame((_, delta) => {
    if (
      weaponStateRef.current.isCoolingDown &&
      canFireShot(lastShotAt.current, performance.now() / 1000)
    ) {
      updateWeaponState({ ...weaponStateRef.current, isCoolingDown: false });
    }
    if (
      weaponStateRef.current.isReloading &&
      performance.now() / 1000 - reloadStartedAtRef.current >= RELOAD_SECONDS
    ) {
      updateWeaponState(completeReload(weaponStateRef.current));
    }
    if (active) {
      updateEncounterState(
        advanceEncounterCountdown(encounterStateRef.current, delta, zombieRendererReady),
      );
    }
  });

  const fire = useCallback(
    (source: 'desktop' | 'touch') => {
      const now = performance.now() / 1000;
      if (!canFireWeapon(weaponStateRef.current, lastShotAt.current, now)) {
        if (weaponStateRef.current.ammunition === 0 && !weaponStateRef.current.isReloading) {
          weaponAudio.playEmptyFire();
          onEmptyFire();
        }
        return false;
      }
      lastShotAt.current = now;
      shotIdRef.current += 1;
      weaponAudio.playShotgunBlast();
      updateWeaponState({
        ...consumeRound(weaponStateRef.current),
        isCoolingDown: source === 'touch',
      });
      camera.getWorldDirection(cameraDirection);
      if (DEVELOPMENT_DIAGNOSTICS.enabled) {
        reportRuntimeDiagnostics({
          shotDirection: [cameraDirection.x, cameraDirection.y, cameraDirection.z],
        });
      }
      cameraRight.crossVectors(cameraDirection, camera.up).normalize();
      cameraUp.crossVectors(cameraRight, cameraDirection).normalize();
      beginZombieRaycastShot(raycaster);
      const impactBatches = impactBatchMapRef.current;
      const impactBatchPool = impactBatchPoolRef.current;
      const resolvedImpacts = resolvedImpactsRef.current;
      impactBatches.clear();
      resolvedImpacts.length = 0;
      let batchCount = 0;
      let collisionOrder = 0;
      for (const [horizontal, vertical] of pelletOffsets()) {
        pelletDirection
          .copy(cameraDirection)
          .addScaledVector(cameraRight, horizontal)
          .addScaledVector(cameraUp, vertical)
          .normalize();
        raycaster.set(camera.position, pelletDirection);
        const intersections = intersectionsRef.current;
        intersections.length = 0;
        const collision = raycaster.intersectObjects(scene.children, true, intersections)[0];
        if (!collision) continue;
        const handler = shotImpactHandler(collision.object);
        if (!handler) continue;
        const distance = camera.position.distanceTo(collision.point);
        const order = collisionOrder;
        collisionOrder += 1;
        if (handler.batch) {
          let batch = impactBatches.get(handler.batch);
          if (!batch) {
            batch = impactBatchPool[batchCount] ?? [];
            batch.length = 0;
            impactBatchPool[batchCount] = batch;
            batchCount += 1;
            impactBatches.set(handler.batch, batch);
          }
          batch.push({ distance, point: collision.point });
          if (batch.length === 1) {
            resolvedImpacts.push({
              batch: handler.batch,
              distance,
              order,
              sound: 'wall',
              collision,
            });
          }
          continue;
        }
        const sound = handler.individual({ distance, point: collision.point });
        if (!sound) continue;
        resolvedImpacts.push({ batch: null, distance, order, sound, collision });
      }
      for (const [handler, impacts] of impactBatches) {
        const sound = handler(impacts);
        const resolved = resolvedImpacts.find(({ batch }) => batch === handler);
        if (!sound && resolved) resolvedImpacts.splice(resolvedImpacts.indexOf(resolved), 1);
        else if (sound && resolved) resolved.sound = sound;
        impacts.length = 0;
      }
      impactBatches.clear();
      resolvedImpacts.sort((left, right) => left.order - right.order);
      let impact: (typeof resolvedImpacts)[number] | null = null;
      for (const resolved of resolvedImpacts) {
        const selectedSound = selectImpactSound(impact?.sound ?? null, resolved.sound);
        if (!impact || selectedSound !== impact.sound) {
          impact = resolved;
        }
      }
      intersectionsRef.current.length = 0;
      if (impact) {
        weaponAudio.playImpact(impact.sound, impact.distance);
        if (!impact.batch) {
          const { collision } = impact;
          if (collision.face) {
            impactNormal
              .copy(collision.face.normal)
              .applyNormalMatrix(
                impactNormalMatrix.getNormalMatrix(collision.object.matrixWorld),
              );
          } else impactNormal.copy(cameraDirection).negate();
          surfacePool.emit(
            impact.sound === 'light' ? 'light' : 'surface',
            collision.point,
            impactNormal,
          );
        }
      }
      resolvedImpacts.length = 0;
      return true;
    },
    [camera, onEmptyFire, scene, surfacePool, updateWeaponState, weaponAudio],
  );

  const reload = useCallback(() => {
    const nextState = startReload(weaponStateRef.current);
    if (nextState === weaponStateRef.current) return false;
    reloadStartedAtRef.current = performance.now() / 1000;
    updateWeaponState(nextState);
    weaponAudio.playReload();
    return true;
  }, [updateWeaponState, weaponAudio]);

  return (
    <>
      <BreakableLights brokenLightIds={impactState.brokenLightIds} onLightHit={hitLight} />
      {showTargets && <TargetVisuals onHealthChange={updateTargetHealth} />}
      <ImpactParticles pool={surfacePool} active={active} clear={playerLifeState !== 'alive'} />
      <Shotgun
        active={active}
        lifeState={playerLifeState}
        shotIdRef={shotIdRef}
        weaponStateRef={weaponStateRef}
        reloadStartedAtRef={reloadStartedAtRef}
      />
      <FireInput active={active} fire={fire} touchInput={touchInput} />
      <ReloadInput active={active} reload={reload} touchInput={touchInput} />
    </>
  );
}
