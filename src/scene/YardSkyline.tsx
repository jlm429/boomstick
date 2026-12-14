import { useEffect, useMemo } from 'react';
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARENA_RENDER_CONFIG } from '../game/arena';

// One distant, fogged draw. Bake the sun-facing sides so the skyline needs no
// lights, shadow pass, physics bodies or shot surfaces.
function skylineGeometry() {
  const parts: BufferGeometry[] = [];
  const sun = new Vector3(...ARENA_RENDER_CONFIG.sunPosition).normalize();
  const normal = new Vector3();
  const steel = '#435565';
  const chalk = '#a2afb3';
  const oxide = '#a25438';
  const add = (part: BufferGeometry, tint: string) => {
    const normals = part.getAttribute('normal');
    const colors = new Float32Array(normals.count * 3);
    const color = new Color(tint);
    for (let i = 0; i < normals.count; i++) {
      const light = Math.max(0, normal.fromBufferAttribute(normals, i).dot(sun));
      color
        .set(tint)
        .multiplyScalar(0.54 + light * 0.75)
        .toArray(colors, i * 3);
    }
    part.setAttribute('color', new Float32BufferAttribute(colors, 3));
    parts.push(part);
  };
  const box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color = steel,
    angle = 0,
  ) => add(new BoxGeometry(w, h, d).rotateZ(angle).translate(x, y, z), color);
  const tank = (x: number, z: number, r: number, top: number) => {
    const cylinder = (y: number, h: number, radius: number, tint: string) =>
      add(new CylinderGeometry(radius, radius, h, 16).translate(x, y, z), tint);
    cylinder(top / 2, top, r, chalk);
    cylinder(top - 0.12, 0.25, r + 0.12, steel);
    cylinder(top - 1.2, 0.6, r + 0.03, oxide);
    cylinder(top - 1.65, 0.1, r + 0.03, oxide);
    cylinder(top - 4, 0.16, r + 0.07, steel);
    if (r < 1) {
      cylinder(top - 3, 1.3, r + 0.03, oxide);
    } else {
      cylinder(top + 0.3, 0.6, r * 0.28, steel);
      for (let y = 8; y < top; y += 0.45) box(x, y, z + r + 0.08, 0.56, 0.05, 0.07);
      for (const dx of [-0.28, 0.28]) box(x + dx, top / 2, z + r + 0.08, 0.06, top + 0.9, 0.07);
    }
  };
  const gantry = (x: number, z: number, y: number) => {
    for (const dy of [-0.9, 0.9, 1.55]) box(x, y + dy, z, 20, dy > 1 ? 0.06 : 0.18, 0.6);
    for (let i = 0; i < 10; i++) {
      box(x - 9 + i * 2, y, z, 0.12, 2.7, 0.15, steel, i % 2 ? 0.82 : -0.82);
      box(x - 10 + i * 2, y + 1.2, z, 0.06, 0.7, 0.07);
    }
    for (const dx of [-9, 9]) box(x + dx, y / 2, z, 0.42, y, 0.6);
  };

  tank(-18, -35, 0.95, 21);
  tank(-15, -36, 0.72, 17);
  tank(13, -31, 2.4, 14);
  tank(19, -33, 2.9, 16);
  gantry(21, -28, 11.5);
  gantry(-19, 30, 13);
  tank(-13, 33, 2.8, 16);
  tank(15, 35, 1, 19);
  for (const side of [-1, 1]) {
    box(32 * side, 5, 0, 8, 10, 38, '#778997');
    box(32 * side, 10, 0, 8.5, 0.3, 39);
    box(-21 * side, 5, -31 * side, 24, 10, 7, '#738595');
    for (const z of [-15, -11, 9, 13]) {
      box(31 * side, 11, z, 2.6, 2.2, 3.2);
      for (const y of [10.5, 11, 11.5]) box(29.6 * side, y, z, 0.25, 0.17, 3.2, '#7b8d95');
    }
    tank(36 * side, side * 5, 1.1, 18);
  }
  const geometry = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return geometry;
}

export function YardSkyline() {
  const geometry = useMemo(() => skylineGeometry(), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} raycast={() => null}>
      <meshBasicMaterial vertexColors toneMapped={false} />
    </mesh>
  );
}
