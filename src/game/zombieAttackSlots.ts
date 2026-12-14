export const ZOMBIE_ATTACK_SLOT_COUNT = 6;
export const ZOMBIE_ATTACK_SLOT_RADIUS = 0.79;
export const ZOMBIE_ATTACK_WAITING_RADIUS = 1.4;

export type ZombieAttackSlotPoint = Readonly<{ x: number; z: number }>;

export type ZombieAttackSlotTarget = Readonly<{
  kind: 'attack' | 'waiting';
  index: number;
  position: ZombieAttackSlotPoint;
}>;

export const pointOnRing = (
  playerPosition: ZombieAttackSlotPoint,
  index: number,
  radius: number,
): ZombieAttackSlotPoint => {
  const angle = (index * Math.PI * 2) / ZOMBIE_ATTACK_SLOT_COUNT;
  return {
    x: playerPosition.x + Math.sin(angle) * radius,
    z: playerPosition.z + Math.cos(angle) * radius,
  };
};

const squaredDistance = (from: ZombieAttackSlotPoint, to: ZombieAttackSlotPoint) => {
  const x = to.x - from.x;
  const z = to.z - from.z;
  return x * x + z * z;
};

export class ZombieAttackSlotCoordinator {
  readonly positions = new Map<string, readonly ZombieAttackSlotPoint[]>();
  private readonly owners = {
    attack: new Map<number, string>(),
    waiting: new Map<number, string>(),
  };

  claim(
    zombieId: string,
    zombiePosition: ZombieAttackSlotPoint,
    playerPosition: ZombieAttackSlotPoint,
    access: (point: ZombieAttackSlotPoint) => 'clear' | 'blocked' | 'occupied',
  ): ZombieAttackSlotTarget | null {
    let crowded = false;
    // Always try the inner ring first so a waiting actor can take a new opening.
    for (const kind of ['attack', 'waiting'] as const) {
      const owners = this.owners[kind];
      if (kind === 'waiting' && !crowded) {
        this.releaseFrom(owners, zombieId);
        return null;
      }
      const radius =
        kind === 'attack' ? ZOMBIE_ATTACK_SLOT_RADIUS : ZOMBIE_ATTACK_WAITING_RADIUS;
      let closest: ZombieAttackSlotTarget | null = null;
      let best = Infinity;
      for (let index = 0; index < ZOMBIE_ATTACK_SLOT_COUNT; index++) {
        const owner = owners.get(index);
        const position = pointOnRing(playerPosition, index, radius);
        const distance = squaredDistance(zombiePosition, position);
        if (owner !== zombieId && distance >= best) continue;
        const lane = access(position);
        if (lane === 'blocked') continue;
        if (lane === 'occupied' || (owner !== undefined && owner !== zombieId)) {
          crowded = true;
          continue;
        }
        if (owner === zombieId) return { kind, index, position };
        closest = { kind, index, position };
        best = distance;
      }
      if (closest) {
        this.release(zombieId);
        owners.set(closest.index, zombieId);
        return closest;
      }
      this.releaseFrom(owners, zombieId);
    }
    return null;
  }

  private releaseFrom(owners: Map<number, string>, zombieId: string) {
    for (const [index, owner] of owners) {
      if (owner === zombieId) owners.delete(index);
    }
  }

  release(zombieId: string) {
    this.releaseFrom(this.owners.attack, zombieId);
    this.releaseFrom(this.owners.waiting, zombieId);
  }

  reset() {
    this.positions.clear();
    this.owners.attack.clear();
    this.owners.waiting.clear();
  }

  getAttackSlot(zombieId: string) {
    for (const [index, owner] of this.owners.attack) if (owner === zombieId) return index;
    return null;
  }
}
