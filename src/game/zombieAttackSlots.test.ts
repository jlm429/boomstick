import { describe, expect, it } from 'vitest';
import { ZOMBIE_ATTACK_DISTANCE } from './zombie';
import {
  ZOMBIE_ATTACK_SLOT_COUNT,
  ZOMBIE_ATTACK_SLOT_RADIUS,
  ZOMBIE_ATTACK_WAITING_RADIUS,
  ZombieAttackSlotCoordinator,
} from './zombieAttackSlots';

const player = { x: 10, z: -4 };
const unobstructed = () => 'clear' as const;

describe('zombie attack slots', () => {
  it('replaces the shared player-center path with nearest distinct ring targets', () => {
    const zombies = [
      { id: 'north', position: { x: 10, z: 4 } },
      { id: 'farther-north', position: { x: 10, z: 6 } },
    ];
    const coordinator = new ZombieAttackSlotCoordinator();
    const targets = zombies.map(({ id, position }) =>
      coordinator.claim(id, position, player, unobstructed)!,
    );

    expect(targets.map(({ index }) => index)).toEqual([0, 1]);
    expect(new Set(targets.map(({ index }) => index))).toHaveProperty('size', 2);
    expect(targets.every(({ kind }) => kind === 'attack')).toBe(true);
  });

  it('preserves valid assignments while the player and zombies move', () => {
    const coordinator = new ZombieAttackSlotCoordinator();
    const first = coordinator.claim('stable', { x: 10, z: 4 }, player, unobstructed)!;
    const movedPlayer = { x: 12, z: -6 };
    const second = coordinator.claim('stable', { x: 2, z: -6 }, movedPlayer, unobstructed)!;

    expect(second.index).toBe(first.index);
    expect(second.position.x - first.position.x).toBe(2);
    expect(second.position.z - first.position.z).toBe(-2);
  });

  it('keeps attack ownership exclusive and promotes overflow after release', () => {
    const coordinator = new ZombieAttackSlotCoordinator();
    const targets = Array.from({ length: ZOMBIE_ATTACK_SLOT_COUNT + 1 }, (_, index) =>
      coordinator.claim(
        `zombie-${index}`,
        { x: 0, z: 8 + index },
        { x: 0, z: 0 },
        unobstructed,
      )!,
    );

    expect(
      new Set(targets.slice(0, ZOMBIE_ATTACK_SLOT_COUNT).map(({ index }) => index)),
    ).toHaveProperty('size', ZOMBIE_ATTACK_SLOT_COUNT);
    expect(targets.at(-1)?.kind).toBe('waiting');
    expect(Math.hypot(targets.at(-1)!.position.x, targets.at(-1)!.position.z)).toBeCloseTo(
      ZOMBIE_ATTACK_WAITING_RADIUS,
    );

    const releasedSlot = coordinator.getAttackSlot('zombie-3');
    coordinator.release('zombie-3');
    const promoted = coordinator.claim(
      `zombie-${ZOMBIE_ATTACK_SLOT_COUNT}`,
      { x: 0, z: 10 },
      { x: 0, z: 0 },
      unobstructed,
    );

    expect(promoted).toMatchObject({ kind: 'attack', index: releasedSlot });
  });

  it('keeps attack targets strictly inside attack range', () => {
    expect(ZOMBIE_ATTACK_SLOT_RADIUS).toBe(0.79);
    expect(ZOMBIE_ATTACK_SLOT_RADIUS).toBeLessThan(ZOMBIE_ATTACK_DISTANCE);
  });

  it('clears all ownership on reset', () => {
    const coordinator = new ZombieAttackSlotCoordinator();
    const first = coordinator.claim('first', { x: 0, z: 8 }, { x: 0, z: 0 }, unobstructed)!;
    coordinator.claim('second', { x: 8, z: 0 }, { x: 0, z: 0 }, unobstructed);

    coordinator.reset();
    expect(coordinator.getAttackSlot('first')).toBeNull();
    expect(coordinator.getAttackSlot('second')).toBeNull();
    expect(
      coordinator.claim('replacement', { x: 0, z: 8 }, { x: 0, z: 0 }, unobstructed)!.index,
    ).toBe(first.index);
  });
});

it('releases a blocked reservation, waits and then claims the newly open lane', () => {
  const slots = new ZombieAttackSlotCoordinator();
  const position = { x: 10, z: -2 };
  expect(slots.claim('first', position, player, unobstructed)?.index).toBe(0);
  const waiting = slots.claim('first', position, player, (p) =>
    p.z > player.z + 1 ? 'clear' : 'occupied',
  );
  expect(waiting?.kind).toBe('waiting');
  expect(slots.getAttackSlot('first')).toBeNull();
  expect(slots.claim('second', position, player, unobstructed)?.index).toBe(0);
  expect(slots.claim('first', position, player, () => 'blocked')).toBeNull();
  slots.release('second');
  expect(slots.claim('first', position, player, unobstructed)).toMatchObject({
    kind: 'attack',
    index: 0,
  });
});

it('releases a waiting slot when cover cuts off the occupied attack lane', () => {
  const slots = new ZombieAttackSlotCoordinator();
  const position = { x: 10, z: -2 };
  expect(slots.claim('front', position, player, unobstructed)?.index).toBe(0);
  const congested = (point: typeof player): 'clear' | 'blocked' =>
    point.x === player.x && point.z > player.z ? 'clear' : 'blocked';
  expect(slots.claim('first', position, player, congested)).toMatchObject({
    kind: 'waiting',
    index: 0,
  });
  expect(
    slots.claim('first', position, player, (point) =>
      point.z > player.z + 1 ? 'clear' : 'blocked',
    ),
  ).toBeNull();
  expect(slots.claim('next', position, player, congested)).toMatchObject({
    kind: 'waiting',
    index: 0,
  });
});
