import type { WebGLRenderer } from 'three';
import { expect, it, vi } from 'vitest';
import type { RoomPlayer } from '../../game/cistern';
import { createTouchInputState, pressKey, releaseKey } from '../../game/input';
import { setupEffectAudio } from '../effectAudio.test-support';
import { loadCistern } from './run';

const roomFrame = vi.fn<(player: RoomPlayer, ambient: number) => void>();
const fire = vi.fn((): { hitSwitch?: boolean; hitMonster?: 'head' | 'body' } => ({}));

vi.mock('./assets', () => ({
  loadWorld: async () => ({
    attackDuration: 2.733,
    deathDuration: 3.6,
    blockers: [],
    bossBlockers: [],
    animate: vi.fn(),
    reset: vi.fn(),
    fire,
    roomFrame,
    dispose: vi.fn(),
  }),
}));

async function startRoom() {
  const input = createTouchInputState();
  const weapon = vi.fn();
  const hit = vi.fn();
  const boss = vi.fn();
  const run = await loadCistern(
    {} as WebGLRenderer,
    new AbortController().signal,
    setupEffectAudio().audio,
    input,
    weapon,
    vi.fn(),
    hit,
    boss,
    vi.fn(),
  );
  run.reset(true);
  boss.mockClear();
  return { run, input, weapon, hit, boss };
}

it.each(['head', 'body'] as const)(
  'confirms a switch and %s hit once per blast',
  async (zone) => {
    const { run, hit, boss } = await startRoom();
    try {
      for (let shot = 1; shot <= 2; shot++) {
        fire.mockReturnValueOnce({ hitSwitch: true, hitMonster: zone });
        expect(run.fire()).toBe(true);
        expect(hit).toHaveBeenCalledTimes(shot);
        expect(boss).toHaveBeenCalledTimes(shot);
        expect(boss).toHaveBeenLastCalledWith(
          expect.objectContaining({
            released: true,
            hit: zone,
            health: 120 - shot * (zone === 'head' ? 20 : 10),
          }),
        );
        for (let i = 0; i < 4; i++) run.step(true, 0.1, false);
      }
    } finally {
      run.dispose();
    }
  },
);

it.each([10, 60, 110])(
  'honors movement %i ms into successive 120 ms frames',
  async (offset) => {
    const { run, input } = await startRoom();
    const now = vi.spyOn(performance, 'now');
    let time = 0;
    const step = (x: number, z: number) => {
      time += 120;
      now.mockReturnValue(time);
      run.step(true, 0.12, false);
      const [player] = roomFrame.mock.lastCall!;
      expect(player.x).toBeCloseTo(x * 0.324);
      expect(player.z).toBeCloseTo(z * 0.324);
    };
    try {
      pressKey(run.keys, 'KeyW', true, time + offset);
      step(0, -1);
      step(0, -2);
      releaseKey(run.keys, 'KeyW');
      pressKey(run.keys, 'KeyS', true, time + offset);
      step(0, -1);
      releaseKey(run.keys, 'KeyS');
      step(0, -1);
      input.setMovement(1, 0, time + offset);
      step(1, -1);
      step(2, -1);
      input.setMovement(-1, 0, time + offset);
      step(1, -1);
      input.setMovement(0, 0, time + offset);
      step(1, -1);
      pressKey(run.keys, 'KeyD', true, time + offset);
      run.clear();
      step(1, -1);
      pressKey(run.keys, 'KeyA', true, time + offset);
      run.reset(true);
      step(0, 0);
    } finally {
      now.mockRestore();
      run.dispose();
    }
  },
);

it('caps time and drops stale movement after stalls', async () => {
  const { run, input, weapon } = await startRoom();
  const now = vi.spyOn(performance, 'now');
  try {
    expect(run.fire()).toBe(true);
    for (let i = 1; i <= 4; i++) {
      now.mockReturnValue(i * 120);
      if (i <= 2) pressKey(run.keys, 'KeyW', true, i * 120 - 10);
      else {
        releaseKey(run.keys, 'KeyW');
        input.setMovement(1, 0, i * 120 - 10);
      }
      run.step(true, 0.12, false);
      const [player, elapsed] = roomFrame.mock.lastCall!;
      expect(elapsed).toBeCloseTo(i * 0.1);
      expect(player.z).toBeCloseTo(-0.324 * Math.min(i, 2));
      expect(player.x).toBeCloseTo(0.324 * Math.max(i - 2, 0));
    }
    expect(weapon).toHaveBeenLastCalledWith(expect.objectContaining({ isCoolingDown: false }));
    expect(run.reload()).toBe(true);
    pressKey(run.keys, 'KeyA', true);
    input.setEdgeTurn(1);
    input.addLook(2, 0);
    now.mockReturnValue(1480);
    run.step(true, 1, false);
    const [player, elapsed] = roomFrame.mock.lastCall!;
    expect(elapsed).toBeCloseTo(0.5);
    expect(player.x).toBeCloseTo(0.648);
    expect(player.z).toBeCloseTo(-0.648);
    expect(player.yaw).toBeCloseTo(-0.0144);
    expect(run.keys).toEqual({});
    expect(input.movement()).toEqual([0, 0]);
    for (let i = 0; i < 11; i++) run.step(true, 0.12, false);
    expect(weapon).toHaveBeenLastCalledWith(expect.objectContaining({ isReloading: false }));
  } finally {
    now.mockRestore();
    run.dispose();
  }
});
