import { describe, expect, it, vi } from 'vitest';
import { createRoomPlayer, moveInRoom, type Blocker } from './cistern';
import { createGateFight } from './cisternBoss';
import { clearPath } from './cisternPursuit';

const create = (walls: Blocker[] = []) => createGateFight(2.733, 3.6, walls);
const kill = (gate: ReturnType<typeof create>) => {
  for (let i = 0; i < 6; i++) gate.hit('head');
};

describe('the Dredger', () => {
  it('keeps a gated growl available through paused redraws', () => {
    const gate = create();
    const player = createRoomPlayer();
    player.z = -9.2;
    expect(gate.advance(0, player).growl).toBe(false);
    expect(gate.advance(1 / 60, player).growl).toBe(true);
    expect(gate.advance(1 / 60, player).growl).toBe(false);
  });

  it('waits for resume to start a close attack and play its growl', () => {
    const gate = create();
    const player = createRoomPlayer();
    gate.release();
    const tick = () => gate.advance(1 / 60, player);
    let pose = tick();
    for (let i = 0; i < 420 && Math.hypot(pose.position.x, pose.position.z) > 2.04; i++)
      pose = tick();
    expect(pose.windup).toBe(false);
    expect(gate.advance(0, player)).toEqual(pose);
    expect(gate.advance(0, player)).toEqual(pose);
    expect(gate.status.windup).toBe(false);
    expect(tick()).toMatchObject({ windup: true, growl: true });
    expect(tick()).toMatchObject({ windup: true, growl: false });
  });

  it('swings continuously behind bars, never damages through them and pauses mid swing', () => {
    const gate = create(),
      player = createRoomPlayer();
    player.z = -9.2;
    const impacts = [];
    for (let i = 1; i <= 240; i++) {
      const pose = gate.advance(1 / 60, player);
      if (pose.punch) impacts.push(i);
      expect(pose.damage).toBe(false);
      expect(gate.advance(0, player)).toMatchObject({ swing: pose.swing, punch: false });
    }
    expect(impacts).toEqual([34, 137, 239]);
  });
  it('requires the switch even after six headshots, then holds the final pose', () => {
    const gate = create(),
      player = createRoomPlayer();
    kill(gate);
    expect(gate.alive).toBe(false);
    expect(gate.hit('body')).toBe(false);
    expect(gate.advance(10, player)).toMatchObject({
      death: 3.6,
      lift: 0,
      damage: false,
      punch: false,
      growl: false,
    });
    const visible = vi.fn(() => true);
    expect(gate.finished(10, visible)).toBe(false);
    expect(gate.release()).toBe(true);
    expect(gate.release()).toBe(false);
    expect(gate.advance(0.8, player).lift).toBeCloseTo(0.48, 1);
    expect(gate.finished(0.8, visible)).toBe(false);
    expect(gate.advance(1, player)).toMatchObject({ death: 3.6, lift: 1 });
    expect(gate.finished(0, visible)).toBe(false);
    expect(visible).not.toHaveBeenCalled();
    gate.advance(1.5, player);
    expect(gate.finished(1.5, visible)).toBe(true);
    expect(visible).toHaveBeenCalledOnce();
  });
  it('carries damage through release and times out only after both conditions', () => {
    const gate = create(),
      player = createRoomPlayer();
    for (let i = 0; i < 10; i++) gate.hit('body');
    gate.release();
    gate.advance(7, player);
    const visible = vi.fn(() => false);
    expect(gate.finished(7, visible)).toBe(false);
    gate.hit('body');
    expect(gate.status.health).toBe(10);
    gate.hit('body');
    expect(gate.status.health).toBe(0);
    gate.advance(2, player);
    expect(gate.finished(2, visible)).toBe(false);
    expect(visible).not.toHaveBeenCalled();
    gate.advance(4.6, player);
    expect(gate.finished(4.6, visible)).toBe(false);
    gate.advance(0.1, player);
    expect(gate.finished(0.1, visible)).toBe(true);
    expect(visible).toHaveBeenCalledOnce();
    expect(create().status).toMatchObject({ health: 120, released: false, windup: false });
  });
  it.each([30, 60, 120])(
    'catches a short backstep but lets a retreat escape at %i Hz',
    (hz) => {
      for (const [step, lands] of [
        [0.43, true],
        [0.68, false],
      ] as const) {
        const gate = create();
        const player = createRoomPlayer();
        gate.release();
        for (let i = 0; i < 7 * hz && !gate.status.windup; i++) gate.advance(1 / hz, player);
        expect(gate.status.windup).toBe(true);
        const planted = { ...gate.position };
        expect(-planted.z).toBeLessThanOrEqual(2.04);
        player.z += step;
        const blows = Array.from({ length: hz }, (_, frame) => {
          const pose = gate.advance(1 / hz, player);
          if (frame < hz * 0.65) expect(gate.position).toEqual(planted);
          return pose;
        }).filter((p) => p.damage || p.punch);
        expect(gate.position.z).toBeGreaterThan(planted.z);
        expect(gate.status.windup).toBe(false);
        expect(blows).toHaveLength(lands ? 1 : 0);
        if (lands) {
          expect(blows[0]).toMatchObject({ damage: true, punch: true });
        } else {
          for (let i = 0; i < 2 * hz && !gate.status.windup; i++) gate.advance(1 / hz, player);
          expect(gate.status.windup).toBe(true);
        }
      }
    },
  );
  it.each([30, 60, 120])(
    'runs down a retreat after missing without cutting the attack cooldown at %i Hz',
    (hz) => {
      const walls: Blocker[] = [[-2.385, 2.385, 5.61, 7.39]];
      const gate = create(walls);
      const player = createRoomPlayer();
      gate.release();
      for (let i = 0; i < 7 * hz && !gate.status.windup; i++) gate.advance(1 / hz, player);
      expect(gate.status.windup).toBe(true);
      const start = gate.advance(0, player);
      const hits = [];
      let nextWindup = 0;
      for (let frame = 1; frame <= hz * 3; frame++) {
        const elapsed = frame / hz;
        moveInRoom(player, walls, [0, 1], 1 / hz, gate.position);
        const pose = gate.advance(1 / hz, player);
        if (frame === hz) {
          expect(pose.travel - start.travel).toBeGreaterThan(1);
          expect(pose.runWeight).toBe(1);
        }
        if (frame === hz * 1.5) expect(player.z - gate.position.z).toBeLessThan(3.8);
        if (elapsed > 1 && pose.windup && !nextWindup) nextWindup = elapsed;
        if (pose.damage || pose.punch) hits.push(elapsed);
      }
      expect(nextWindup).toBeGreaterThanOrEqual(1.7);
      expect(nextWindup).toBeLessThan(2.1);
      expect(hits).toHaveLength(1);
      expect(hits[0] - nextWindup).toBeCloseTo(0.625, 1);
    },
  );
  it('keeps the swing facing forward when the player dodges within punching distance', () => {
    const gate = create(),
      player = createRoomPlayer();
    gate.release();
    for (let i = 0; i < 420 && !gate.status.windup; i++) gate.advance(1 / 60, player);
    expect(gate.status.windup).toBe(true);
    const start = gate.advance(0, player);
    player.x = 2;
    player.z = gate.position.z + 1;
    for (let i = 0; i < 100; i++) {
      const pose = gate.advance(1 / 60, player);
      if (i < 40) expect(pose.yaw).toBe(start.yaw);
      if (i === 59) expect(pose.travel).toBeGreaterThan(start.travel);
      if (i >= 40) expect(pose.windup).toBe(false);
      expect(pose).toMatchObject({ damage: false, punch: false });
    }
    const followUp = Array.from({ length: 60 }, () => gate.advance(1 / 60, player));
    expect(followUp.filter((pose) => pose.damage)).toHaveLength(1);
  });
  it('signals one landed punch at contact and reserves the boss flash for gunfire', () => {
    const gate = create(),
      player = createRoomPlayer();
    gate.release();
    for (let i = 0; i < 420 && !gate.status.windup; i++) gate.advance(1 / 60, player);
    expect(gate.status.windup).toBe(true);
    expect(gate.advance(0, player)).toMatchObject({ flash: 0, damage: false, punch: false });
    const swing = Array.from({ length: 90 }, () => gate.advance(1 / 60, player));
    expect(swing.filter((p) => p.punch || p.damage)).toEqual([
      expect.objectContaining({ punch: true, damage: true }),
    ]);
    expect(swing.every((p) => p.flash === 0)).toBe(true);
    expect(gate.status.health).toBe(120);
    gate.hit('body');
    expect(gate.advance(0, player)).toMatchObject({ flash: 1, damage: false });
    expect(gate.status.health).toBe(110);
  });
  it('rechecks cover at impact', () => {
    const walls: Blocker[] = [[-1, 1, 0.3, 0.45]];
    const gate = create(walls),
      player = createRoomPlayer();
    gate.release();
    for (let i = 0; i < 420 && !gate.status.windup; i++) gate.advance(1 / 60, player);
    expect(gate.status.windup).toBe(true);
    player.z = 0.46;
    expect(clearPath(gate.position, player, walls)).toBe(false);
    for (let i = 0; i < 42; i++) expect(gate.advance(1 / 60, player).damage).toBe(false);
  });
  it('rounds cover even when the player is within stopping distance on the far side', () => {
    const walls: Blocker[] = [[2.76, 4.14, -2.67, -1.29]];
    const gate = create(walls),
      player = { ...createRoomPlayer(), x: 4.54, z: -1.86 };
    gate.release();
    let hit = false;
    for (let i = 0; i < 360 && !hit; i++) hit = gate.advance(1 / 30, player).damage;
    expect(hit).toBe(true);
  });
  it.each([
    [-1.35, -8.94],
    [0.8, -8.51],
    [-8.5, 6.5],
    [8.5, -10.3],
    [-4.5, -6.84],
    [0, 5.1],
    [0, 0],
  ])('routes around obstacles to (%s, %s)', (x, z) => {
    const walls: Blocker[] = [
      [-1, 1, -4, -3],
      [-4.14, -2.76, -7.53, -6.15],
      [2.76, 4.14, -7.53, -6.15],
      [-3, 3, 1, 2],
    ];
    const gate = create(walls),
      player = { ...createRoomPlayer(), x, z };
    gate.release();
    let hit = false;
    for (let i = 0; i < 900 && !hit; i++) {
      const old = { ...gate.position };
      hit = gate.advance(1 / 60, player).damage;
      expect(clearPath(old, gate.position, walls, 0.57)).toBe(true);
    }
    expect(hit).toBe(true);
  });
});
