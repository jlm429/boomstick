import { act, render } from '@testing-library/react';
import type { PropsWithChildren } from 'react';
import { PerspectiveCamera } from 'three';
import { expect, it, vi } from 'vitest';
import { createTouchInputState } from '../game/input';
import type { EncounterState } from '../game/encounter';
import { canPlayerAct, useAppStore, type Stage } from '../game/store';
import { TRAINING_ZOMBIE_SPAWNS, type TrainingZombieId } from '../game/zombie';
import { GameViewport } from './GameViewport';
import { reportRuntimeDiagnostics } from './runtimeDiagnostics';

let sample: (state: { clock: { elapsedTime: number } }, delta: number) => void;
const gl = {
  domElement: document.createElement('canvas'),
  getContext: () => ({ isContextLost: () => false }),
  info: { render: { calls: 100, triangles: 200 }, memory: { geometries: 30, textures: 20 } },
};
vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children }: PropsWithChildren) => children,
  useThree: () => ({
    camera: new PerspectiveCamera(),
    gl,
    scene: { children: [1, 2] },
    size: { width: 320, height: 568 },
  }),
  useFrame: (callback: typeof sample) => {
    sample = callback;
  },
}));
const physics = vi.fn<(props: PropsWithChildren) => React.ReactNode>(() => null);
vi.mock('@react-three/rapier', () => ({
  Physics: (props: PropsWithChildren) => physics(props),
  useRapier: () => ({}),
}));
vi.mock('./Arena', () => ({ ArenaVisuals: () => null, ArenaColliders: () => null }));
vi.mock('./Zombie', () => ({ ZombieAssetWarmup: () => null }));
vi.mock('./zombieAssets', () => ({ preloadZombieAssets: vi.fn() }));
vi.mock('./Cistern', () => ({ Cistern: () => null }));
let encounter: (state: EncounterState) => void;
let expire: (id: TrainingZombieId) => boolean;
vi.mock('./CombatScene', () => ({
  CombatScene: ({ onEncounterStateChange }: { onEncounterStateChange: typeof encounter }) => {
    encounter = onEncounterStateChange;
    return null;
  },
  TargetColliders: () => null,
}));
vi.mock('./Player', () => ({ Player: () => null }));
vi.mock('./TrainingZombieEncounter', () => ({
  TrainingZombieEncounter: ({ onZombieRemoved }: { onZombieRemoved: typeof expire }) => {
    expire = onZombieRemoved;
    return null;
  },
}));

function createViewport(onEncounterStateChange: (state: EncounterState) => void = vi.fn()) {
  const input = createTouchInputState();
  return (stage: Stage, runId: number, active = true) => (
    <GameViewport
      stage={stage}
      runId={runId}
      active={active}
      invertY={false}
      playerLifeState="alive"
      touchInput={input}
      touchControls
      onCanvasReady={vi.fn()}
      onLevelHit={vi.fn()}
      onBossChange={vi.fn()}
      onEncounterStateChange={onEncounterStateChange}
      onEmptyFire={vi.fn()}
      onPlayerDamage={vi.fn()}
      onWeaponStateChange={vi.fn()}
    />
  );
}

it('retires scene diagnostics on transitions and preserves the paused room camera', () => {
  const viewport = createViewport();
  const view = render(viewport('training', 1));
  sample({ clock: { elapsedTime: 2 } }, 0.02);
  reportRuntimeDiagnostics({
    physics: 'ready',
    rigidBodies: 5,
    colliders: 7,
    player: [1, 2, 3],
    input: ['KeyW'],
    shotDirection: [0, 0, -1],
  });
  const diagnostics = window.__BOOMSTICK_DIAGNOSTICS__!;
  expect(diagnostics).toMatchObject({ drawCalls: 100, triangles: 200, sceneChildren: 2 });
  const cleared = {
    camera: undefined,
    cameraRotation: undefined,
    cameraForward: undefined,
    input: undefined,
    player: undefined,
    shotDirection: null,
    physics: 'waiting',
    rigidBodies: 0,
    colliders: 0,
    drawCalls: undefined,
    triangles: undefined,
    sceneChildren: undefined,
  };
  let elapsedTime = 2;
  for (const stage of ['loading', 'failed', 'loading', 'intro', 'room'] as const) {
    view.rerender(viewport(stage, 2));
    expect(diagnostics).toMatchObject(cleared);
    elapsedTime += 2;
    sample({ clock: { elapsedTime } }, 0.12);
    expect(diagnostics).toMatchObject(cleared);
  }
  reportRuntimeDiagnostics({ camera: [1, -20, 2] });
  view.rerender(viewport('room', 2, false));
  sample({ clock: { elapsedTime: 14 } }, 0.12);
  expect(diagnostics).toMatchObject({ ...cleared, camera: [1, -20, 2], geometries: 30 });
  view.rerender(viewport('room', 3));
  expect(diagnostics).toMatchObject(cleared);
  reportRuntimeDiagnostics({ camera: [0, -20, 0] });
  view.unmount();
  expect(diagnostics).toMatchObject(cleared);
});

it.each(['resume', 'restart', 'exit'])(
  'handles the fifth corpse expiring between pause and Canvas rerender before %s',
  (action) => {
    physics.mockImplementation(({ children }) => children);
    const state = useAppStore.getState;
    state().startGame();
    state().beginTouchPlay();
    const complete = vi.fn(state().completeTraining);
    const viewport = createViewport((next) => {
      if (next.phase === 'complete') complete();
    });
    const scene = () => viewport(state().stage, state().runId, canPlayerAct(state()));
    const view = render(scene());
    vi.useFakeTimers();
    try {
      act(() => encounter({ phase: 'zombie' }));
      for (const { id } of TRAINING_ZOMBIE_SPAWNS.slice(0, 4)) expect(expire(id)).toBe(true);
      expect(complete).not.toHaveBeenCalled();
      const last = TRAINING_ZOMBIE_SPAWNS[4].id;
      const finalFrame = vi.fn(() => expire(last));
      requestAnimationFrame(finalFrame);
      state().pause();
      act(() => {
        vi.advanceTimersToNextFrame();
      });
      expect(finalFrame).toHaveLastReturnedWith(false);
      expect(complete).not.toHaveBeenCalled();
      view.rerender(scene());
      if (action === 'resume') {
        state().beginTouchPlay();
        view.rerender(scene());
        requestAnimationFrame(finalFrame);
        act(() => {
          vi.advanceTimersToNextFrame();
        });
        expect(finalFrame).toHaveLastReturnedWith(true);
        expect(state().phase).toBe('training-complete');
        expect(expire(last)).toBe(false);
        expect(complete).toHaveBeenCalledOnce();
      } else {
        if (action === 'restart') {
          state().restart();
          state().beginTouchPlay();
        } else state().showMainMenu();
        expect(expire(last)).toBe(false);
        expect(complete).not.toHaveBeenCalled();
      }
    } finally {
      vi.useRealTimers();
      view.unmount();
      physics.mockReset();
      useAppStore.setState(useAppStore.getInitialState());
    }
  },
);
