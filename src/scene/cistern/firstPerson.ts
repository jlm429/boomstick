import * as T from 'three';
import { ARENA_RENDER_CONFIG } from '../../game/arena';
import { reloadPoseAt } from '../../game/shooting';
import { createShotgunModel, MUZZLE_FLASH_SECONDS } from '../shotgunModel';

// Match the training view's 76 degree lens and lighting on the gun layer only.
// Neither the sky light nor the arena exposure changes the Cistern.
export function firstPerson(scene: T.Scene, camera: T.PerspectiveCamera) {
  const { model, flash, pulse } = createShotgunModel();
  camera.add(model);
  model.scale.setScalar(0.68);
  model.traverse((o) => o.layers.set(1));
  const { ambientLight, sunPosition, toneMappingExposure } = ARENA_RENDER_CONFIG;
  const ambient = new T.AmbientLight(ambientLight.color, ambientLight.intensity);
  const sky = new T.HemisphereLight(0xc5e2ff, 0x716454, 1.55);
  const sun = new T.DirectionalLight(0xffdfb6, 2.85);
  sun.position.set(...sunPosition);
  for (const light of [ambient, sky, sun]) {
    light.layers.set(1);
    scene.add(light);
  }
  const lamp = new T.PointLight(0xff9d45, 0, 4);
  // Never change the number of dungeon lights during the handoff. That
  // would compile new world and skin shaders while the splash is on screen.
  lamp.layers.set(1);
  lamp.position.copy(flash.position);
  model.add(lamp);
  const pose = reloadPoseAt(0);
  let renderedShotId = 0;
  return {
    model,
    update(
      age: number,
      reloadAge: number,
      shotId: number,
      lower: number,
      worldFlash: T.PointLight,
    ) {
      const recoil = Math.max(0, 1 - age * 6);
      reloadPoseAt(reloadAge, pose);
      model.position.set(0, 0, 0);
      model.rotation.set(-0.08 + pose.rotationX - 0.25 * lower, 0, pose.rotationZ);
      model.translateX(pose.positionX);
      model.translateY(-0.52 + pose.positionY + recoil * 0.06 - 0.87 * lower);
      model.translateZ(-1.15 + pose.positionZ + recoil * 0.16);
      const flashAge = shotId > renderedShotId ? 0 : age;
      renderedShotId = shotId;
      lamp.intensity = pulse(Math.max(0, 1 - flashAge / MUZZLE_FLASH_SECONDS), shotId) * 8;
      if (model.visible) {
        worldFlash.intensity = lamp.intensity;
        if (lamp.intensity > 0) flash.getWorldPosition(worldFlash.position);
      }
    },
    draw(renderer: T.WebGLRenderer) {
      if (!model.visible) return;
      const { background, fog } = scene;
      const exposure = renderer.toneMappingExposure;
      scene.background = null;
      scene.fog = null;
      renderer.toneMappingExposure = toneMappingExposure;
      renderer.clearDepth();
      camera.layers.set(1);
      const updateShadows = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      try {
        renderer.render(scene, camera);
      } finally {
        renderer.shadowMap.autoUpdate = updateShadows;
        camera.layers.set(0);
        renderer.toneMappingExposure = exposure;
        scene.background = background;
        scene.fog = fog;
      }
    },
  };
}
