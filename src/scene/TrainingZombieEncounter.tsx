import { useEffect } from 'react';
import type { PlayerDamageHandler } from '../game/playerHealth';
import { TRAINING_ZOMBIE_SPAWNS, type TrainingZombieId } from '../game/zombie';
import { useZombiePack, type ZombiePack } from './useZombieMotion';
import { Zombie } from './Zombie';

export function TrainingZombieEncounter({
  active,
  playerAlive,
  onPlayerDamage,
  onZombieRemoved,
}: {
  active: boolean;
  playerAlive: boolean;
  onPlayerDamage: PlayerDamageHandler;
  onZombieRemoved: (zombieId: TrainingZombieId) => boolean;
}) {
  const pack = useZombiePack();
  useEffect(() => () => pack.slots.reset(), [pack]);

  return (
    <TrainingZombieActors
      active={active}
      pack={pack}
      playerAlive={playerAlive}
      onPlayerDamage={onPlayerDamage}
      onZombieRemoved={onZombieRemoved}
    />
  );
}

export function TrainingZombieActors({
  active,
  pack,
  playerAlive,
  onPlayerDamage,
  onZombieRemoved,
}: {
  active: boolean;
  pack: ZombiePack;
  playerAlive: boolean;
  onPlayerDamage: PlayerDamageHandler;
  onZombieRemoved: (zombieId: TrainingZombieId) => boolean;
}) {
  return (
    <>
      {TRAINING_ZOMBIE_SPAWNS.map((spawn) => (
        <Zombie
          key={spawn.id}
          active={active}
          pack={pack}
          playerAlive={playerAlive}
          spawn={spawn}
          onPlayerDamage={onPlayerDamage}
          onRemoved={() => onZombieRemoved(spawn.id)}
        />
      ))}
    </>
  );
}
