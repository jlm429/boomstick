import { BoxGeometry, Color, Float32BufferAttribute, type BufferGeometry } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Vector3Tuple } from '../game/arena';

export function industrialBlockGeometry(size: Vector3Tuple, landmark = false) {
  const [w, h, d] = size;
  const parts: BufferGeometry[] = [];
  const add = (geometry: BufferGeometry, color: string, position: Vector3Tuple = [0, 0, 0]) => {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    if (part !== geometry) geometry.dispose();
    part.translate(...position);
    const shade = new Color(color);
    const colors = new Float32Array(part.getAttribute('position').count * 3);
    for (let i = 0; i < colors.length; i += 3) shade.toArray(colors, i);
    part.setAttribute('color', new Float32BufferAttribute(colors, 3));
    parts.push(part);
  };
  const box = (dimensions: Vector3Tuple, position: Vector3Tuple, color: string) =>
    add(new BoxGeometry(...dimensions), color, position);
  // One merged draw per obstacle. Caps and panel relief remain within the original envelope.
  add(
    new RoundedBoxGeometry(w - 0.12, h - 0.12, d - 0.12, 1, 0.1),
    landmark ? '#b74b26' : '#485765',
  );
  for (const y of [-h / 2 + 0.09, h / 2 - 0.09]) {
    add(new RoundedBoxGeometry(w, 0.18, d, 1, 0.065), '#28323a', [0, y, 0]);
  }
  for (const z of [-d / 2 + 0.03, d / 2 - 0.03]) {
    add(
      new RoundedBoxGeometry(w - 0.2, h - 0.48, 0.05, 1, 0.02),
      landmark ? '#ed682e' : '#527382',
      [0, 0, z],
    );
    for (let i = 0; i < 3; i++) {
      box([Math.min(0.6, w * 0.3), 0.022, 0.058], [0, h / 2 - 0.27 - i * 0.07, z], '#263842');
    }
    box([w - 0.28, 0.08, 0.06], [0, -h / 2 + 0.36, z], '#cb622e');
    const count = Math.max(1, Math.floor(w / 1.5));
    for (let i = 1; i < count; i++) {
      box([0.035, h - 0.52, 0.054], [-w / 2 + (w * i) / count, 0, z], '#263842');
    }
    for (const x of [-w / 2 + 0.18, w / 2 - 0.18]) {
      box([0.07, h - 0.5, 0.054], [x, 0, z], '#a29e8b');
    }
  }
  // Sparse edge chips and a small stamped service label, merged into the same draw.
  if (w > 1.3 && h > 1.3) {
    for (const sign of [-1, 1]) {
      const face = sign * (d / 2 - 0.0015);
      for (const x of [-w / 2 + 0.18, w / 2 - 0.18]) {
        box([0.05, 0.045, 0.001], [x, h / 2 - 0.38, face], '#c0b69a');
        box([0.03, 0.085, 0.001], [x, -h / 2 + 0.57, face], '#424844');
      }
      box([0.28, 0.13, 0.002], [w * 0.25, h * 0.07, sign * (d / 2 - 0.003)], '#ac8c51');
      for (let i = 0; i < 3; i++) {
        box([0.025, 0.08, 0.001], [w * 0.25 - 0.07 + i * 0.07, h * 0.07, face], '#393e39');
      }
    }
  }
  for (const x of [-w / 2 + 0.03, w / 2 - 0.03]) {
    box([0.05, h - 0.48, d - 0.2], [x, 0, 0], landmark ? '#ed682e' : '#527382');
    box([0.06, 0.08, d - 0.28], [x, -h / 2 + 0.36, 0], '#cb622e');
    const panels = Math.max(1, Math.floor(d / 1.5));
    for (let i = 1; i < panels; i++) {
      box([0.054, h - 0.52, 0.025], [x, 0, -d / 2 + (d * (i - 0.25)) / panels], '#263842');
    }
  }
  const merged = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}
