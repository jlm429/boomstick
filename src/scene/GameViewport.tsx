import type { BossStatus } from '../game/cisternBoss';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Physics, useRapier } from '@react-three/rapier';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { ACESFilmicToneMapping, SRGBColorSpace, PCFShadowMap, Vector3 } from 'three';
import { ARENA_RENDER_CONFIG } from '../game/arena';
import {
  areAllTrainingZombiesRemoved,
  completeEncounter,
  createEncounterState,
  recordTrainingZombieRemoval,
  trainingTargetsHaveCollision,
  type EncounterState,
} from '../game/encounter';
import type { TouchInputState } from '../game/input';
import type { PlayerDamageHandler, PlayerLifeState } from '../game/playerHealth';
import type { WeaponState } from '../game/shooting';
import type { TrainingZombieId } from '../game/zombie';
import { ArenaColliders, ArenaVisuals } from './Arena';
import { CombatScene, TargetColliders } from './CombatScene';
import type { Stage } from '../game/store';
import { Cistern } from './Cistern';
import { Player } from './Player';
import { canvasDprForTouchControls } from './renderQuality';
import { DEVELOPMENT_DIAGNOSTICS, reportRuntimeDiagnostics } from './runtimeDiagnostics';
import { TrainingZombieEncounter } from './TrainingZombieEncounter';
import { ZombieAssetWarmup } from './Zombie';
import { preloadZombieAssets } from './zombieAssets';

type GameViewportProps = {
  stage: Stage;
  onLevelHit: () => void;
  onBossChange: (state: BossStatus) => void;
  active: boolean;
  invertY: boolean;
  playerLifeState: PlayerLifeState;
  runId: number;
  onCanvasReady: (canvas: HTMLCanvasElement | null) => void;
  onEncounterStateChange: (state: EncounterState) => void;
  onEmptyFire: () => void;
  onPlayerDamage: PlayerDamageHandler;
  onWeaponStateChange: (state: WeaponState) => void;
  touchInput: TouchInputState;
  touchControls: boolean;
};

const diagnosticCameraForward = new Vector3();

function CanvasRegistration({ onCanvasReady }: Pick<GameViewportProps, 'onCanvasReady'>) {
  const { gl } = useThree();

  useEffect(() => {
    onCanvasReady(gl.domElement);
    return () => onCanvasReady(null);
  }, [gl, onCanvasReady]);

  return null;
}

function RenderDiagnostics({ onContextChange }: { onContextChange: (lost: boolean) => void }) {
  const { camera, gl, scene, size } = useThree();
  const frameCount = useRef(0);
  const lastSample = useRef(0);

  useEffect(() => {
    const canvas = gl.domElement;
    const handleContextLost = () => {
      onContextChange(true);
      reportRuntimeDiagnostics({ webglContext: 'lost' });
    };
    const handleContextRestored = () => {
      onContextChange(false);
      reportRuntimeDiagnostics({ webglContext: 'ok' });
    };
    canvas.addEventListener('webglcontextlost', handleContextLost);
    canvas.addEventListener('webglcontextrestored', handleContextRestored);
    if (gl.getContext().isContextLost()) handleContextLost();
    else reportRuntimeDiagnostics({ webglContext: 'ok' });
    return () => {
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      canvas.removeEventListener('webglcontextrestored', handleContextRestored);
    };
  }, [gl, onContextChange]);

  useEffect(() => {
    reportRuntimeDiagnostics({ canvas: [size.width, size.height] });
  }, [size.height, size.width]);

  useFrame(({ clock }, delta) => {
    if (!DEVELOPMENT_DIAGNOSTICS.enabled) return;
    frameCount.current += 1;
    if (clock.elapsedTime - lastSample.current < DEVELOPMENT_DIAGNOSTICS.sampleIntervalSeconds)
      return;
    lastSample.current = clock.elapsedTime;
    camera.getWorldDirection(diagnosticCameraForward);
    reportRuntimeDiagnostics({
      camera: [camera.position.x, camera.position.y, camera.position.z],
      cameraRotation: [camera.rotation.x, camera.rotation.y, camera.rotation.z],
      cameraForward: [
        diagnosticCameraForward.x,
        diagnosticCameraForward.y,
        diagnosticCameraForward.z,
      ],
      canvas: [size.width, size.height],
      drawCalls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      geometries: gl.info.memory.geometries,
      textures: gl.info.memory.textures,
      frame: frameCount.current,
      frameDelta: delta,
      sceneChildren: scene.children.length,
      webglContext: gl.getContext().isContextLost() ? 'lost' : 'ok',
    });
  });

  return null;
}

function PhysicsDiagnostics() {
  const { world } = useRapier();
  const lastSample = useRef(0);

  useEffect(() => {
    reportRuntimeDiagnostics({ physics: 'ready' });
  }, []);

  useFrame(({ clock }) => {
    if (
      !DEVELOPMENT_DIAGNOSTICS.enabled ||
      clock.elapsedTime - lastSample.current < DEVELOPMENT_DIAGNOSTICS.sampleIntervalSeconds
    )
      return;
    lastSample.current = clock.elapsedTime;
    let rigidBodies = 0;
    let colliders = 0;
    world.forEachRigidBody(() => {
      rigidBodies += 1;
    });
    world.forEachCollider(() => {
      colliders += 1;
    });
    reportRuntimeDiagnostics({ rigidBodies, colliders });
  });

  return null;
}

function RunScene({
  zombieRendererReady,
  active,
  invertY,
  playerLifeState,
  onEncounterStateChange,
  onEmptyFire,
  onPlayerDamage,
  onWeaponStateChange,
  touchInput,
}: Pick<
  GameViewportProps,
  | 'active'
  | 'invertY'
  | 'playerLifeState'
  | 'onEncounterStateChange'
  | 'onEmptyFire'
  | 'onPlayerDamage'
  | 'onWeaponStateChange'
  | 'touchInput'
> & { zombieRendererReady: boolean }) {
  const [encounterState, setEncounterState] = useState(createEncounterState);
  const showTargets = trainingTargetsHaveCollision(encounterState);
  const removedZombieIdsRef = useRef<ReadonlySet<TrainingZombieId>>(new Set());
  const updateEncounterState = useCallback(
    (state: EncounterState) => {
      setEncounterState(state);
      onEncounterStateChange(state);
    },
    [onEncounterStateChange],
  );
  const removeTrainingZombie = useCallback(
    (zombieId: TrainingZombieId) => {
      removedZombieIdsRef.current = recordTrainingZombieRemoval(
        removedZombieIdsRef.current,
        zombieId,
      );
      if (areAllTrainingZombiesRemoved(removedZombieIdsRef.current)) {
        updateEncounterState(completeEncounter({ phase: 'zombie' }));
      }
    },
    [updateEncounterState],
  );

  return (
    <>
      <CombatScene
        showTargets={showTargets}
        zombieRendererReady={zombieRendererReady}
        active={active}
        playerLifeState={playerLifeState}
        onEncounterStateChange={updateEncounterState}
        onEmptyFire={onEmptyFire}
        onWeaponStateChange={onWeaponStateChange}
        touchInput={touchInput}
      />
      <Suspense fallback={null}>
        <Physics gravity={[0, -20, 0]} maxCcdSubsteps={2} paused={!active} timeStep={1 / 60}>
          <PhysicsDiagnostics />
          <ArenaColliders />
          {showTargets && <TargetColliders />}
          <Player
            active={active}
            invertY={invertY}
            lifeState={playerLifeState}
            touchInput={touchInput}
          />
          {encounterState.phase === 'zombie' && (
            <Suspense fallback={null}>
              <TrainingZombieEncounter
                active={active}
                playerAlive={playerLifeState === 'alive'}
                onPlayerDamage={onPlayerDamage}
                onZombieRemoved={removeTrainingZombie}
              />
            </Suspense>
          )}
        </Physics>
      </Suspense>
    </>
  );
}

export function GameViewport({
  stage,
  onLevelHit,
  onBossChange,
  active,
  invertY,
  playerLifeState,
  runId,
  onCanvasReady,
  onEncounterStateChange,
  onEmptyFire,
  onPlayerDamage,
  onWeaponStateChange,
  touchInput,
  touchControls,
}: GameViewportProps) {
  const [renderer, setRenderer] = useState({
    generation: 0,
    lost: false,
    ready: false,
  });
  const updateRendererContext = useCallback((lost: boolean) => {
    setRenderer(({ generation }) => ({
      generation: generation + 1,
      lost,
      ready: false,
    }));
  }, []);
  const generation = renderer.generation;
  const markZombieRendererReady = useCallback(() => {
    setRenderer((current) =>
      current.generation === generation && !current.lost
        ? { ...current, ready: true }
        : current,
    );
  }, [generation]);
  useEffect(() => {
    preloadZombieAssets();
  }, []);

  return (
    <Canvas
      aria-label={
        stage !== 'training'
          ? 'Boomstick Level 1. The Cistern.'
          : touchControls
            ? 'Boomstick arena. Drag on the right to aim. Lift or tap to fire.'
            : 'Boomstick arena. Use Enter Arena to enable mouse look.'
      }
      className="game-viewport"
      camera={{ fov: 76, near: 0.1, far: 120, position: [0, 2.1, 12] }}
      dpr={canvasDprForTouchControls(touchControls)}
      shadows={{ type: PCFShadowMap }}
      gl={{
        alpha: false,
        antialias: true,
        depth: true,
        powerPreference: 'default',
        stencil: false,
      }}
      onCreated={({ gl }) => {
        gl.autoClear = true;
        gl.outputColorSpace = SRGBColorSpace;
        gl.toneMapping = ACESFilmicToneMapping;
        gl.toneMappingExposure = ARENA_RENDER_CONFIG.toneMappingExposure;
        gl.setClearColor(ARENA_RENDER_CONFIG.background, 1);
      }}
    >
      <CanvasRegistration onCanvasReady={onCanvasReady} />
      <RenderDiagnostics onContextChange={updateRendererContext} />
      {stage === 'training' ? (
        <>
          <ArenaVisuals />
          <RunScene
            zombieRendererReady={renderer.ready}
            key={runId}
            active={active}
            invertY={invertY}
            playerLifeState={playerLifeState}
            onEncounterStateChange={onEncounterStateChange}
            onEmptyFire={onEmptyFire}
            onPlayerDamage={onPlayerDamage}
            onWeaponStateChange={onWeaponStateChange}
            touchInput={touchInput}
          />
          <Suspense fallback={null}>
            {!renderer.lost && (
              <ZombieAssetWarmup key={generation} onReady={markZombieRendererReady} />
            )}
          </Suspense>
        </>
      ) : (
        stage !== 'failed' && (
          <Cistern
            stage={stage}
            runId={runId}
            active={active}
            invertY={invertY}
            touchInput={touchInput}
            onWeaponStateChange={onWeaponStateChange}
            onEmptyFire={onEmptyFire}
            onLevelHit={onLevelHit}
            onPlayerDamage={onPlayerDamage}
            onBossChange={onBossChange}
          />
        )
      )}
    </Canvas>
  );
}
