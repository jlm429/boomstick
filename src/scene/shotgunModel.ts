import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createMuzzleTexture } from './muzzleTexture';
import { createSurfaceTextures } from './surfaceTextures';

export const MUZZLE_FLASH_SECONDS = 0.075;

// Each view owns its geometry, finishes and muzzle mask.
export function createShotgunModel() {
  const finish = {
    metal: createSurfaceTextures('metal', 1, false).data,
    wood: createSurfaceTextures('wood', 1, false).data,
  };
  const mask = createMuzzleTexture();

  function finishMaterial(
    color: number,
    metalness: number,
    roughness: number,
    grain?: keyof typeof finish,
  ) {
    const material = new T.MeshStandardMaterial({ color, metalness, roughness });
    if (grain) {
      material.roughnessMap = material.bumpMap = finish[grain];
      material.bumpScale = 0.002;
    }
    return material;
  }

  const model = new T.Group();
  function part(
    geometry: T.BufferGeometry,
    material: T.Material,
    x: number,
    y: number,
    z: number,
  ) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    model.add(mesh);
    return mesh;
  }
  function box(
    size: T.Vector3Tuple,
    bevel: number,
    material: T.Material,
    ...position: T.Vector3Tuple
  ) {
    return part(
      bevel ? new RoundedBoxGeometry(...size, 1, bevel) : new T.BoxGeometry(...size),
      material,
      ...position,
    );
  }
  box([0.46, 0.28, 0.68], 0.055, finishMaterial(0x6b7476, 0.58, 0.36, 'metal'), 0, -0.05, 0.06);
  box([0.43, 0.22, 0.9], 0.035, finishMaterial(0x4c585d, 0.65, 0.32, 'metal'), 0, 0.08, -0.56);
  box([0.065, 0.025, 0.92], 0, finishMaterial(0x959b92, 0.5, 0.4), 0, 0.21, -0.58);
  box([0.51, 0.28, 0.5], 0.075, finishMaterial(0x985c32, 0.04, 0.66, 'wood'), 0, 0.02, -1.04);
  for (const s of [-1, 1]) {
    const x = 0.12 * s;
    part(
      new T.CylinderGeometry(0.087, 0.095, 1.12, 12, 1, true),
      finishMaterial(0x667378, 0.72, 0.3),
      x,
      0.13,
      -1.42,
    ).rotation.x = Math.PI / 2;
    part(
      new T.RingGeometry(0.055, 0.095, 12),
      finishMaterial(0xa9ad9e, 0.62, 0.35),
      x,
      0.13,
      -1.982,
    ).rotation.y = Math.PI;
    part(
      new T.CircleGeometry(0.055, 12),
      new T.MeshBasicMaterial({ color: 0x101518 }),
      x,
      0.13,
      -1.974,
    ).rotation.y = Math.PI;
    box([0.035, 0.02, 0.28], 0, finishMaterial(0xbe9657, 0.5, 0.45), 0.17 * s, 0.23, -0.88);
  }
  for (const z of [-1.22, -1.1, -0.98, -0.86])
    box([0.38, 0.025, 0.018], 0, finishMaterial(0x553b2b, 0, 0.8), 0, 0.245, z);
  box(
    [0.4, 0.34, 0.72],
    0.09,
    finishMaterial(0x8d552f, 0, 0.72, 'wood'),
    0,
    -0.3,
    0.39,
  ).rotation.x = 0.3;
  box([0.2, 0.43, 0.29], 0.05, finishMaterial(0x5c4131, 0, 0.82), 0, -0.38, -0.14).rotation.x =
    0.42;

  const flash = new T.Group();
  flash.position.set(0, 0.16, -2.02);
  model.add(flash);
  const layers: T.MeshBasicMaterial[] = [];
  for (const [radius, length, sides, color] of [
    [0.18, 0.45, 6, 0xfff1c8],
    [0.29, 0.65, 5, 0xff8d32],
  ]) {
    const mesh = new T.Mesh(
      new T.ConeGeometry(radius, length, sides),
      new T.MeshBasicMaterial({
        color,
        alphaMap: mask,
        blending: T.AdditiveBlending,
        toneMapped: false,
        transparent: true,
        depthWrite: false,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.z = -length / 2;
    mesh.raycast = () => {};
    layers.push(mesh.material);
    flash.add(mesh);
  }
  flash.visible = false;
  function pulse(amount: number, id: number) {
    flash.visible = amount > 0;
    flash.scale.set(0.55 + amount * 0.7, 0.55 + amount * 0.7, 0.45 + amount * 0.55);
    flash.rotation.z = ((id % 4) * Math.PI) / 4;
    layers[0].opacity = amount;
    layers[1].opacity = amount * 0.8;
    return amount;
  }
  function dispose() {
    model.traverse((node) => {
      if (node instanceof T.Mesh) {
        node.geometry.dispose();
        node.material.dispose();
      }
    });
    mask.dispose();
    finish.wood.dispose();
    finish.metal.dispose();
  }
  return { model, flash, pulse, dispose };
}
