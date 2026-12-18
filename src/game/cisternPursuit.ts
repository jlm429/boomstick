import type { Blocker } from './cistern';

export type Point = { x: number; z: number };
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const radius = 0.59;
const reach = 1.72;

// Slab intersection in the room's XZ plane. Expand by the body radius for
// walking and use the original masonry for line of sight.
export function clearPath(a: Point, b: Point, walls: readonly Blocker[], margin = 0) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  for (const [left, right, back, front] of walls) {
    let low = 0,
      high = 1;
    if (!dx) {
      if (a.x < left - margin || a.x > right + margin) continue;
    } else {
      const t = (left - margin - a.x) / dx,
        u = (right + margin - a.x) / dx;
      low = Math.max(low, Math.min(t, u));
      high = Math.min(high, Math.max(t, u));
      if (low > high) continue;
    }
    if (!dz) {
      if (a.z < back - margin || a.z > front + margin) continue;
    } else {
      const t = (back - margin - a.z) / dz,
        u = (front + margin - a.z) / dz;
      low = Math.max(low, Math.min(t, u));
      high = Math.min(high, Math.max(t, u));
    }
    if (low <= high) return false;
  }
  return true;
}

// The basin has no physics world. Cache the visible corners of its fixed
// obstacles and route to striking distance, even for a player against a wall.
export function createPursuit(walls: readonly Blocker[]) {
  const walk = (a: Point, b: Point) => clearPath(a, b, walls, radius);
  const offset = radius + 0.055;
  const corners = walls
    .flatMap(([x1, x2, z1, z2]) =>
      [x1 - offset, x2 + offset].flatMap((x) =>
        [z1 - offset, z2 + offset].map((z) => ({ x, z })),
      ),
    )
    .filter((p) => Math.abs(p.x) < 8.45 && p.z > -10.38 && p.z < 6.45 && walk(p, p));
  const edges = corners.map((a, i) =>
    corners.flatMap((b, j) => (i !== j && walk(a, b) ? [{ j, cost: distance(a, b) }] : [])),
  );
  function approach(from: Point, target: Point) {
    if (!clearPath(from, target, walls)) return;
    const d = distance(from, target);
    if (d <= reach) return from;
    const f = reach / d;
    const stop = {
      x: target.x + (from.x - target.x) * f,
      z: target.z + (from.z - target.z) * f,
    };
    if (walk(from, stop)) return stop;
  }
  function next(from: Point, target: Point) {
    const direct = approach(from, target);
    if (direct) return direct;
    const routes = corners.map((p) => ({
      cost: walk(from, p) ? distance(from, p) : Infinity,
      first: p,
      visited: false,
    }));
    let best = Infinity,
      destination: Point | undefined;
    for (;;) {
      let current = -1,
        min = best;
      for (let i = 0; i < routes.length; i++) {
        const route = routes[i];
        if (!route.visited && route.cost < min) {
          min = route.cost;
          current = i;
        }
      }
      if (current < 0) return destination;
      const route = routes[current];
      route.visited = true;
      const corner = corners[current];
      const goal = approach(corner, target);
      if (goal && route.cost + distance(corner, goal) < best) {
        destination = route.first;
        best = route.cost + distance(corner, goal);
      }
      for (const { j, cost } of edges[current]) {
        if (route.cost + cost < routes[j].cost) {
          routes[j].first = route.first;
          routes[j].cost = route.cost + cost;
        }
      }
    }
  }
  return next;
}
