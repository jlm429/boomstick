import { PLAYER_COLLIDER_RADIUS } from './constants';

// Rowan-Well-2 uses the clock of the original, longer take.
export const cutIn = 1.14;
export const shot = 1.94;
export const hit = 5.17;
export const endTime = 6.2;

export type Blocker = readonly [number, number, number, number];

export function smoothStep(start: number, end: number, value: number) {
  const t = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

// Shared by the paving mesh, eye height, movement and footfalls.
export function ground(x: number, z: number) {
  const radius = Math.hypot(x, z) + 0.123 * Math.sin(2 * x + z) + 0.165 * Math.cos(z * 2);
  return -0.31 + 0.505 * smoothStep(2.46, 4.41, radius);
}

export function createRoomPlayer() {
  return { x: 0, z: 0, yaw: 0, pitch: 0, walk: 0, travel: 0, lastStep: 0 };
}

export type RoomPlayer = ReturnType<typeof createRoomPlayer>;

export function moveInRoom(
  player: RoomPlayer,
  blockers: readonly Blocker[],
  input: readonly [number, number],
  dt: number,
  boss?: { x: number; z: number },
) {
  const { x: oldX, z: oldZ, yaw } = player;
  const [x, z] = input;
  const speed = 3.24 + 4.76 * smoothStep(-0.2, 0.19, ground(oldX, oldZ));
  const dx = (x * Math.cos(yaw) + z * Math.sin(yaw)) * speed * dt;
  const dz = (z * Math.cos(yaw) - x * Math.sin(yaw)) * speed * dt;
  const steps = Math.ceil(Math.hypot(dx, dz) / 0.084);
  for (let j = 0; j < steps; j++) {
    const startX = player.x,
      startZ = player.z;
    player.x += dx / steps;
    player.z += dz / steps;
    for (let k = 0; k < 2; k++) {
      for (const [x1, x2, z1, z2] of blockers) {
        const vx = player.x - Math.max(x1, Math.min(player.x, x2));
        const vz = player.z - Math.max(z1, Math.min(player.z, z2));
        const d = Math.hypot(vx, vz);
        if (d > 0 && d < PLAYER_COLLIDER_RADIUS) {
          player.x += vx * (PLAYER_COLLIDER_RADIUS / d - 1);
          player.z += vz * (PLAYER_COLLIDER_RADIUS / d - 1);
        }
      }
      player.x = Math.max(-8.66, Math.min(8.66, player.x));
      player.z = Math.max(-10.66, Math.min(6.66, player.z));
    }
    if (
      boss &&
      Math.hypot(player.x - boss.x, player.z - boss.z) < 1.12 &&
      Math.hypot(player.x - boss.x, player.z - boss.z) <
        Math.hypot(startX - boss.x, startZ - boss.z)
    ) {
      player.x = startX;
      player.z = startZ;
    }
  }
  const distance = Math.hypot(player.x - oldX, player.z - oldZ);
  player.travel += distance;
  player.walk += ((distance > 0.0001 ? 1 : 0) - player.walk) * Math.min(1, dt * 10);
  if (player.travel - player.lastStep <= 1.53) return null;
  player.lastStep = player.travel;
  return ground(player.x, player.z) < 0 ? 'wet' : 'dry';
}
