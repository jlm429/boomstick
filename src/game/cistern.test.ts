import { describe, expect, it } from 'vitest';
import { createRoomPlayer, cutIn, endTime, ground, hit, moveInRoom, shot } from './cistern';

describe('the Cistern', () => {
  it('keeps the short take on the authored clock', () => {
    expect(shot - cutIn).toBeCloseTo(0.8);
    expect(hit - cutIn).toBeCloseTo(4.03);
    expect(endTime - cutIn).toBeCloseTo(5.06);
  });

  it('separates wet and dry footsteps by distance and never steps while still', () => {
    const player = createRoomPlayer();
    const wet = [];
    for (let frame = 0; frame < 60; frame++) {
      const step = moveInRoom(player, [], [0, -1], 1 / 60);
      if (step) wet.push(step);
    }
    expect(wet).toEqual(['wet', 'wet']);
    expect(moveInRoom(player, [], [0, 0], 0.1)).toBeNull();
    expect(player.travel).toBeGreaterThan(3.06);
    expect(ground(player.x, player.z)).toBeLessThan(0);
    let steps = 0;
    for (let frame = 0; frame < 60; frame++) {
      if (moveInRoom(player, [], [0, -1], 1 / 60) === 'dry') steps++;
    }
    expect(steps).toBeGreaterThan(0);
    expect(ground(player.x, player.z)).toBeGreaterThan(0);
  });

  it('stops at the gate even on long movement steps', () => {
    const player = createRoomPlayer();
    player.x = 1.25;
    for (let i = 0; i < 40; i++) {
      moveInRoom(player, [[-2.675, 2.675, -11.5, -9.54]], [0, -1], 0.1);
    }
    expect(player.z).toBeCloseTo(-9.2);
  });
});
