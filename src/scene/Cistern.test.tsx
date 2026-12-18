import { render } from '@testing-library/react';
import { PerspectiveCamera } from 'three';
import { expect, it, vi } from 'vitest';
import { cutIn } from '../game/cistern';
import type { GatePose } from '../game/cisternBoss';
import { createTouchInputState } from '../game/input';
import { canPlayerAct, useAppStore } from '../game/store';
import { Cistern } from './Cistern';
import { setupEffectAudio } from './effectAudio.test-support';

const gl = {
  domElement: document.createElement('canvas'),
  getContext: () => ({ isContextLost: () => false }),
};
const { audio } = setupEffectAudio();
const frame = vi.fn<(time: number) => void>();
const roomFrame = vi.fn();
const animate = vi.fn<(pose: GatePose) => void>();
let draw: (state: { size: { width: number; height: number } }, dt: number) => void;
let shoot: () => boolean;

vi.mock('@react-three/fiber', () => ({
  useThree: () => gl,
  useFrame: (callback: typeof draw) => {
    draw = callback;
  },
}));
vi.mock('./AudioContext', () => ({ useEffectAudio: () => audio }));
vi.mock('./CombatScene', () => ({
  FireInput: ({ fire }: { fire: typeof shoot }) => {
    shoot = fire;
    return null;
  },
  ReloadInput: () => null,
}));
vi.mock('./cistern/assets', () => ({
  loadWorld: async () => ({
    cam: new PerspectiveCamera(),
    warmUp: vi.fn(),
    reset: vi.fn(),
    dispose: vi.fn(),
    attackDuration: 2.733,
    deathDuration: 3.6,
    blockers: [],
    bossBlockers: [],
    fire: () => ({ hitSwitch: true }),
    frame,
    roomFrame,
    animate,
  }),
}));

it('defers the descent handoff and punch when pause precedes the Canvas render', async () => {
  const state = useAppStore.getState;
  state().startGame();
  state().beginTouchPlay();
  state().completeTraining();
  state().beginLevelOne();
  state().beginTouchPlay();
  const props = {
    invertY: false,
    touchInput: createTouchInputState(),
    onWeaponStateChange: vi.fn(),
    onEmptyFire: vi.fn(),
    onLevelHit: vi.fn(),
    onBossChange: vi.fn(),
    onPlayerDamage: state().applyDamage,
  };
  const scene = () => (
    <Cistern
      {...props}
      stage={state().stage}
      runId={state().runId}
      active={canPlayerAct(state())}
    />
  );
  const view = render(scene());
  const tick = () => draw({ size: { width: 320, height: 320 } }, 0.1);
  const redraw = () => {
    view.rerender(scene());
    tick();
  };
  await vi.waitFor(() => {
    tick();
    expect(state().stage).toBe('intro');
  });
  redraw();
  expect(frame.mock.lastCall![0]).toBe(cutIn);
  for (let i = 0; i < 50; i++) tick();
  state().pause();
  tick();
  redraw();
  expect(frame.mock.lastCall![0]).toBeCloseTo(cutIn + 5);
  state().beginTouchPlay();
  redraw();
  expect(roomFrame).not.toHaveBeenCalled();
  tick();
  expect(state().stage).toBe('room');
  tick();
  expect(roomFrame).toHaveBeenCalledOnce();
  redraw();
  expect(shoot()).toBe(true);
  for (let i = 0; i < 70 && !state().damageRevision; i++) {
    const pose = animate.mock.lastCall![0];
    if (pose.windup && pose.swing >= 0.84) break;
    tick();
  }
  const before = animate.mock.lastCall![0];
  expect(before.windup).toBe(true);
  state().pauseTouchPlay();
  tick();
  redraw();
  state().beginTouchPlay();
  redraw();
  expect(animate.mock.lastCall![0]).toEqual(before);
  expect(state().damageRevision).toBe(0);
  tick();
  expect(state().damageRevision).toBe(1);
  state().restart();
  state().beginTouchPlay();
  roomFrame.mockClear();
  tick();
  expect(roomFrame).not.toHaveBeenCalled();
  redraw();
  expect(roomFrame.mock.lastCall![1]).toBe(0);
  view.unmount();
  useAppStore.setState(useAppStore.getInitialState());
});
