import {
  AnimationMixer,
  RepeatWrapping,
  SRGBColorSpace,
  InstancedMesh,
  Light,
  LoadingManager,
  LoopOnce,
  Material,
  Mesh,
  Scene,
  SkinnedMesh,
  Texture,
  TextureLoader,
  type Object3D,
  type BufferGeometry,
  type WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { GatePose } from '../../game/cisternBoss';
import { buildWorld } from './world.js';

// All of these objects belong to one visit, including both guns and the GLB.
export function disposeWorld(scene: Object3D) {
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  const geometries = new Set<BufferGeometry>();
  scene.traverse((node) => {
    if (node instanceof Light) node.dispose();
    if (node instanceof InstancedMesh) node.dispose();
    if (node instanceof SkinnedMesh) node.skeleton.dispose();
    // Sprites share Three's built-in quad. Only their material is owned here.
    if ('geometry' in node && !('isSprite' in node))
      geometries.add(node.geometry as BufferGeometry);
    if ('material' in node) {
      const material = (node as Mesh).material;
      for (const item of Array.isArray(material) ? material : [material]) materials.add(item);
    }
  });
  for (const material of materials) {
    for (const value of Object.values(material))
      if (value instanceof Texture) textures.add(value);
    material.dispose();
  }
  for (const texture of textures) {
    texture.dispose();
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap)
      texture.image.close();
  }
  for (const geometry of geometries) geometry.dispose();
  scene.clear();
}

export async function loadWorld(renderer: WebGLRenderer, signal: AbortSignal) {
  const manager = new LoadingManager();
  const abort = () => manager.abort();
  signal.addEventListener('abort', abort, { once: true });
  const scene = new Scene();
  const base = import.meta.env.BASE_URL + 'cistern/';
  const loader = new TextureLoader(manager);
  const models = new GLTFLoader(manager);
  let failed = false;
  async function loadModel(name: string) {
    const gltf = await models.loadAsync(base + name);
    if (failed || signal.aborted) {
      disposeWorld(gltf.scene);
      throw new Error('Level loading cancelled');
    }
    scene.add(gltf.scene);
    return gltf;
  }
  const maps = new Map<string, Texture[]>();
  const loads = [
    'rock_face_03',
    'medieval_blocks_03',
    'cobblestone_floor_001',
    'moss_wood',
    'weathered_peeling_timber',
    'rusty_metal_02',
  ].map(async (name) => {
    const textures = await Promise.all(
      ['color', 'normal', 'arm'].map(async (kind) => {
        const map = await loader.loadAsync(base + name + '_' + kind + '.jpg');
        map.wrapS = map.wrapT = RepeatWrapping;
        map.anisotropy = 4;
        if (kind === 'color') map.colorSpace = SRGBColorSpace;
        return map;
      }),
    );
    maps.set(name, textures);
  });
  try {
    const [{ scene: model }, monster] = await Promise.all([
      loadModel('Rowan.glb'),
      loadModel('gate.glb'),
      ...loads,
    ]);
    signal.throwIfAborted();
    const world = buildWorld(renderer, scene, model, (name) => maps.get(name)!, monster.scene);
    const mixer = new AnimationMixer(monster.scene);
    const action = (name: string) => {
      const clip = monster.animations.find((clip) => clip.name === name);
      if (!clip) throw new Error('Missing gate animation');
      const track = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
      track.paused = true;
      track.clampWhenFinished = true;
      return track;
    };
    const attack = action('Attack');
    const run = action('Run');
    const stride = run.getClip();
    const hips = stride.tracks.find((t) => t.name.endsWith('Hips.position'));
    if (!hips) throw new Error('Missing run motion');
    // Strip the FBX's forward translation, retaining vertical and lateral gait.
    // The same measured stride drives the cycle from actual distance travelled.
    // This rig stores forward motion on the armature's local Y in cm.
    const depth = hips.values.at(-2)! - hips.values[1];
    const strideLength = depth * 0.01 * monster.scene.scale.z;
    for (let i = 0; i < hips.times.length; i++)
      hips.values[i * 3 + 1] -= depth * (hips.times[i] / stride.duration);
    run.setEffectiveWeight(0);
    const death = action('Death');
    const attackDuration = attack.getClip().duration;
    const deathDuration = death.getClip().duration;
    death.setEffectiveWeight(0);
    mixer.update(0);
    return {
      ...world,
      attackDuration,
      deathDuration,
      animate(pose: GatePose) {
        const blend = Math.min(1, pose.death / 0.18);
        attack.time = pose.swing;
        death.time = pose.death;
        run.time = ((pose.travel / strideLength) % 1) * stride.duration;
        run.setEffectiveWeight(pose.runWeight * (1 - blend));
        attack.setEffectiveWeight((1 - pose.runWeight) * (1 - blend));
        death.setEffectiveWeight(blend);
        mixer.update(0);
        world.updateGate(pose);
      },
      dispose: () => {
        mixer.stopAllAction();
        mixer.uncacheRoot(monster.scene);
        disposeWorld(scene);
      },
    };
  } catch (error) {
    failed = true;
    abort();
    disposeWorld(scene);
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
  }
}
