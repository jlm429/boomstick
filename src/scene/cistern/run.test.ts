import type { WebGLRenderer } from 'three';
import { expect, it, vi } from 'vitest';
import type { RoomPlayer } from '../../game/cistern';
import { createTouchInputState, pressKey } from '../../game/input';
import { setupEffectAudio } from '../effectAudio.test-support';
import { loadCistern } from './run';

const roomFrame = vi.fn<(player: RoomPlayer, ambient: number) => void>();

vi.mock('./assets', () => ({
  loadWorld: async () => ({
    attackDuration: 2.733,
    deathDuration: 3.6,
    blockers: [],
    bossBlockers: [],
    animate: vi.fn(),
    reset: vi.fn(),
    fire: () => ({}),
    roomFrame,
    dispose: vi.fn(),
  }),
}));

it('moves on fresh slow-frame input, caps time and drops stale movement after stalls', async () => {
  const input = createTouchInputState();
  const weapon = vi.fn();
  const run = await loadCistern(
    {} as WebGLRenderer,
    new AbortController().signal,
    setupEffectAudio().audio,
    input,
    weapon,
    vi.fn(),
    vi.fn(),
    vi.fn(),
    vi.fn(),
  );
  run.reset(true);
  const now = vi.spyOn(performance, 'now');
  try {
    expect(run.fire()).toBe(true);
    for (let i = 1; i <= 4; i++) {
      now.mockReturnValue(i * 120);
      if (i <= 2) pressKey(run.keys, 'KeyW', true, i * 120 - 10);
      else input.setMovement(1, 0, i * 120 - 10);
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
