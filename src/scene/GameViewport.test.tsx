import { act, render } from '@testing-library/react';
import { useLayoutEffect, type PropsWithChildren, type Ref } from 'react';
import { Group, PerspectiveCamera } from 'three';
import { expect, it, vi } from 'vitest';
import { createTouchInputState } from '../game/input';
import type { EncounterState } from '../game/encounter';
import { canPlayerAct, useAppStore, type Stage } from '../game/store';
import * as zombie from '../game/zombie';
import { GameViewport } from './GameViewport';
import { reportRuntimeDiagnostics } from './runtimeDiagnostics';

type Frame = (state: { clock: { elapsedTime: number } }, delta: number) => void;
const frames = new Set<Frame>();
const sample: Frame = (state, delta) => {
  for (const frame of frames) frame(state, delta);
};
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
  useFrame(callback: Frame) {
    useLayoutEffect(() => {
      frames.add(callback);
      return () => {
        frames.delete(callback);
      };
    }, [callback]);
  },
}));
const physics = vi.fn<(props: PropsWithChildren) => React.ReactNode>(() => null);
vi.mock('@react-three/rapier', () => ({
  Physics: (props: PropsWithChildren) => physics(props),
  useRapier: () => ({}),
  useBeforePhysicsStep: vi.fn(),
  RigidBody: ({ ref }: { ref: Ref<HTMLDivElement> }) => <div ref={ref} data-testid="corpse" />,
}));
vi.mock('./Arena', () => ({ ArenaVisuals: () => null, ArenaColliders: () => null }));
vi.mock('./Zombie', async (original) => ({
  ...(await original<typeof import('./Zombie')>()),
  ZombieAssetWarmup: () => null,
}));
vi.mock('@react-three/drei', () => ({ useFBX: vi.fn() }));
vi.mock('./zombieAssets', () => ({
  ZOMBIE_ASSET_URLS: {},
  preloadZombieAssets: vi.fn(),
  createZombieModelInstance: () => new Group(),
  prepareZombieAnimationClips: () => [],
  disposeZombieModelInstance: vi.fn(),
}));
vi.mock('./AudioContext', () => ({ useEffectAudio: () => ({ stop: vi.fn() }) }));
vi.mock('./zombieObstacleProbe', () => ({ createZombieObstacleProbe: () => ({}) }));
vi.mock('./ZombieFootContact', () => ({ ZombieFootContact: () => null }));
vi.mock('./ImpactParticles', () => ({ ImpactParticles: () => null }));
vi.mock('./Cistern', () => ({ Cistern: () => null }));
let encounter: (state: EncounterState) => void;
vi.mock('./CombatScene', () => ({
  CombatScene: ({ onEncounterStateChange }: { onEncounterStateChange: typeof encounter }) => {
    encounter = onEncounterStateChange;
    return null;
  },
  TargetColliders: () => null,
}));
vi.mock('./Player', () => ({ Player: () => null }));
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
    const tick = () => act(() => sample({ clock: { elapsedTime: 0 } }, 0.1));
    const corpses = () => view.queryAllByTestId('corpse');
    vi.spyOn(zombie, 'createZombieState').mockReturnValue({ health: 0, dead: true });
    vi.spyOn(zombie, 'createZombieBehaviorState')
      .mockReturnValueOnce({ mode: 'dead', elapsed: zombie.ZOMBIE_CORPSE_SECONDS - 0.15 })
      .mockReturnValue({ mode: 'dead', elapsed: zombie.ZOMBIE_CORPSE_SECONDS - 0.05 });
    try {
      act(() => encounter({ phase: 'zombie' }));
      expect(corpses()).toHaveLength(5);
      tick();
      expect(corpses()).toHaveLength(1);
      const last = corpses()[0];
      state().pause();
      tick();
      expect(corpses()).toEqual([last]);
      expect(complete).not.toHaveBeenCalled();
      if (action === 'resume') {
        view.rerender(scene());
        tick();
        expect(corpses()).toEqual([last]);
        state().beginTouchPlay();
        view.rerender(scene());
      } else if (action === 'restart') {
        state().restart();
        state().beginTouchPlay();
        tick();
        view.rerender(scene());
      } else {
        state().showMainMenu();
        tick();
        view.unmount();
      }
      tick();
      tick();
      expect(corpses()).toHaveLength(0);
      expect(complete).toHaveBeenCalledTimes(action === 'resume' ? 1 : 0);
      if (action === 'resume') expect(state().phase).toBe('training-complete');
    } finally {
      view.unmount();
      vi.restoreAllMocks();
      physics.mockReset();
      useAppStore.setState(useAppStore.getInitialState());
    }
  },
);
