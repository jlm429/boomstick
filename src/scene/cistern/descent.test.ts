import { Group, PointLight, Scene, Texture, type Vector3, type WebGLRenderer } from 'three';
import { expect, it, vi } from 'vitest';
import { createTouchInputState } from '../../game/input';
import { setupEffectAudio } from '../effectAudio.test-support';
import { loadCistern } from './run';
import { buildWorld } from './world.js';

vi.mock('three-mesh-bvh', () => ({ MeshBVH: vi.fn(), acceleratedRaycast: vi.fn() }));

vi.mock('./rowan.js', () => ({
  makeRig: () => {
    const side = { grip: (position: Vector3) => position, foot: vi.fn() };
    return { spine: vi.fn(), left: side, right: side };
  },
}));

vi.mock('./assets', () => ({
  loadWorld: async (renderer: WebGLRenderer) => {
    const scene = new Scene();
    const maps = () => [new Texture(), new Texture(), new Texture()];
    const world = buildWorld(renderer, scene, new Group(), maps, new Group());
    return {
      ...world,
      attackDuration: 2.733,
      deathDuration: 3.6,
      animate: world.updateGate,
      dispose: () => scene.clear(),
    };
  },
}));

it('lights the descent shot on the ninth 98 ms frame without replaying it', async () => {
  const context = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    fillRect() {},
    createRadialGradient: () => ({ addColorStop() {} }),
  } as unknown as CanvasRenderingContext2D);
  const draws: number[] = [];
  const renderer = {
    clear() {},
    clearDepth() {},
    shadowMap: {},
    render(scene: Scene) {
      const light = scene.children.find(
        (o): o is PointLight => o instanceof PointLight && o.color.getHex() === 0xffad35,
      )!;
      draws.push(light.intensity);
    },
  } as unknown as WebGLRenderer;
  const { audio } = setupEffectAudio();
  const play = vi.spyOn(audio, 'play');
  try {
    const run = await loadCistern(
      renderer,
      new AbortController().signal,
      audio,
      createTouchInputState(),
      vi.fn(),
      vi.fn(),
      vi.fn(),
      vi.fn(),
      vi.fn(),
    );
    run.warmUp();
    expect(draws.at(-1)).toBe(0);
    for (let pass = 1; pass <= 2; pass++) {
      draws.length = 0;
      for (let i = 0; i < 9; i++) run.step(false, 0.098, false);
      expect(draws).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 10]);
      run.step(false, 0, false);
      run.step(false, 0.098, false);
      expect(draws.slice(-2)).toEqual([0, 0]);
      expect(play.mock.calls.filter(([, sound]) => sound === 'shot')).toHaveLength(pass);
      run.reset(false);
    }
    for (let i = 0; i < 8; i++) run.step(false, 0.098, false);
    run.step(false, 0.031, false);
    expect(draws.at(-1)).toBeCloseTo(8);
    run.reset(false);
    for (let i = 0; i < 8; i++) run.step(false, 0.098, false);
    run.step(true, 0.098, false);
    expect(draws.at(-1)).toBe(0);
    run.dispose();
  } finally {
    context.mockRestore();
  }
});
