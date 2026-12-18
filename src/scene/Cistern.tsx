import type { BossStatus } from '../game/cisternBoss';
import type { PlayerDamageHandler } from '../game/playerHealth';
import { useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { isGameControl, pressKey, releaseKey, type TouchInputState } from '../game/input';
import type { WeaponState } from '../game/shooting';
import { useAppStore, type Stage } from '../game/store';
import { useEffectAudio } from './AudioContext';
import { FireInput, ReloadInput } from './CombatScene';
import type { loadCistern } from './cistern/run';
import { DEVELOPMENT_DIAGNOSTICS, reportRuntimeDiagnostics } from './runtimeDiagnostics';

type Run = Awaited<ReturnType<typeof loadCistern>>;

export function Cistern({
  stage,
  runId,
  active,
  invertY,
  touchInput,
  onWeaponStateChange,
  onEmptyFire,
  onLevelHit,
  onBossChange,
  onPlayerDamage,
}: {
  stage: Stage;
  runId: number;
  active: boolean;
  invertY: boolean;
  touchInput: TouchInputState;
  onWeaponStateChange: (state: WeaponState) => void;
  onEmptyFire: () => void;
  onLevelHit: () => void;
  onBossChange: (state: BossStatus) => void;
  onPlayerDamage: PlayerDamageHandler;
}) {
  const gl = useThree((state) => state.gl);
  const audio = useEffectAudio();
  const run = useRef<Run | null>(null);
  const warm = useRef(false);
  const redraw = useRef(true);
  const playing = active && stage === 'room';

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      try {
        const { loadCistern } = await import('./cistern/run');
        if (signal.aborted) return;
        const next = await loadCistern(
          gl,
          signal,
          audio,
          touchInput,
          onWeaponStateChange,
          onEmptyFire,
          onLevelHit,
          onBossChange,
          onPlayerDamage,
        );
        if (signal.aborted) next.dispose();
        else run.current = next;
      } catch {
        if (!signal.aborted) useAppStore.getState().failLevel();
      }
    }
    const restore = () => {
      redraw.current = true;
    };
    gl.domElement.addEventListener('webglcontextrestored', restore);
    void load();
    return () => {
      gl.domElement.removeEventListener('webglcontextrestored', restore);
      controller.abort();
      run.current?.dispose();
      run.current = null;
      warm.current = false;
    };
  }, [
    gl,
    audio,
    onWeaponStateChange,
    onEmptyFire,
    onLevelHit,
    onBossChange,
    onPlayerDamage,
    touchInput,
  ]);

  const inRoom = stage === 'room';
  const previousRun = useRef(runId);
  useLayoutEffect(() => {
    if (previousRun.current !== runId) run.current?.reset(inRoom);
    previousRun.current = runId;
    redraw.current = true;
    if (!active) run.current?.clear(useAppStore.getState().lifeState === 'dying');
  }, [active, runId, inRoom]);

  useEffect(() => {
    if (!playing) return;
    const keydown = (event: KeyboardEvent) => {
      if (document.pointerLockElement !== gl.domElement || !isGameControl(event.code)) return;
      event.preventDefault();
      if (run.current) pressKey(run.current.keys, event.code, true);
    };
    const keyup = (event: KeyboardEvent) => {
      if (run.current) releaseKey(run.current.keys, event.code);
    };
    const move = (event: MouseEvent) => {
      if (document.pointerLockElement !== gl.domElement) return;
      if (Number.isFinite(event.movementX) && Number.isFinite(event.movementY))
        run.current?.mouse(event.movementX, event.movementY, invertY);
    };
    const unsubscribe = touchInput.subscribeAction('trigger', () => {
      run.current?.look(invertY);
      touchInput.requestAction('fire');
    });
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    document.addEventListener('mousemove', move);
    return () => {
      unsubscribe();
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      document.removeEventListener('mousemove', move);
    };
  }, [playing, gl, invertY, touchInput]);

  // The world and weapon have separate lighting passes on the same R3F Canvas.
  useFrame(({ size }, delta) => {
    const current = run.current;
    if (!current || gl.getContext().isContextLost()) return;
    try {
      const aspect = size.width / size.height;
      if (current.camera.aspect !== aspect) {
        current.resize(aspect);
        redraw.current = true;
      }
      if (!warm.current) {
        current.warmUp();
        warm.current = true;
        useAppStore.getState().levelReady();
        return;
      }
      if (stage === 'loading' || (!active && !redraw.current)) return;
      // A loading or resume frame can include time spent outside the scene.
      const elapsed = active && !redraw.current ? delta : 0;
      redraw.current = false;
      const transition = current.step(inRoom, elapsed, invertY);
      if (transition === 'room') useAppStore.getState().enterRoom();
      if (transition === 'complete') useAppStore.getState().completeLevel();
      if (DEVELOPMENT_DIAGNOSTICS.enabled) {
        const { position, rotation } = current.camera;
        reportRuntimeDiagnostics({
          physics: 'waiting',
          rigidBodies: 0,
          colliders: 0,
          player: undefined,
          camera: [position.x, position.y, position.z],
          cameraRotation: [rotation.x, rotation.y, rotation.z],
        });
      }
    } catch {
      useAppStore.getState().failLevel();
    }
  }, 1);
  const fire = useCallback(() => run.current?.fire() ?? false, []);
  const reload = useCallback(() => run.current?.reload() ?? false, []);
  return (
    <>
      <FireInput active={playing} fire={fire} touchInput={touchInput} />
      <ReloadInput active={playing} reload={reload} touchInput={touchInput} />
    </>
  );
}
