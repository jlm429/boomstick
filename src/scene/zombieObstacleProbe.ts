import type { RapierContext } from '@react-three/rapier';
import { ZOMBIE_COLLIDER_RADIUS, type PlanarDirection } from '../game/zombie';

const IDENTITY_ROTATION = { x: 0, y: 0, z: 0, w: 1 };

export function createZombieObstacleProbe(
  rapier: RapierContext['rapier'],
  world: RapierContext['world'],
) {
  const ray = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
  // Allow Rapier's contact slop when sweeping parallel to a surface.
  const body = new rapier.Ball(ZOMBIE_COLLIDER_RADIUS - 0.003);
  const fixed = rapier.QueryFilterFlags.ONLY_FIXED;
  const segment = (from: PlanarDirection, to: PlanarDirection) => {
    ray.origin.x = from.x;
    ray.origin.z = from.z;
    ray.dir.x = to.x - from.x;
    ray.dir.z = to.z - from.z;
  };

  return {
    setHeight(y: number) {
      ray.origin.y = y;
    },
    canWalk(from: PlanarDirection, to: PlanarDirection) {
      segment(from, to);
      return (
        world.castShape(ray.origin, IDENTITY_ROTATION, ray.dir, body, 0, 1, false, fixed) ===
        null
      );
    },
    canSee(from: PlanarDirection, to: PlanarDirection) {
      segment(from, to);
      return world.castRay(ray, 1, true, fixed) === null;
    },
  };
}
