import {
  AnimationClip,
  Group,
  Mesh,
  MeshBasicMaterial,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  VectorKeyframeTrack,
  type WebGLRenderer,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { afterEach, expect, it, vi } from 'vitest';
import { loadWorld } from './assets';
import { buildWorld } from './world.js';

vi.mock('./world.js', () => ({
  buildWorld: vi.fn((_renderer, scene, _model, maps) => {
    scene.add(new Mesh(undefined, new MeshBasicMaterial({ map: maps('rock_face_03')[0] })));
    return {};
  }),
}));

class Bitmap {
  close = vi.fn();
}

function model() {
  const scene = new Group();
  const hips = new Mesh();
  hips.name = 'Hips';
  scene.add(hips);
  const disposed = vi.spyOn(hips.geometry, 'dispose');
  const stride = new VectorKeyframeTrack('Hips.position', [0, 1], [0, 0, 0, 0, 100, 0]);
  const animations = [
    new AnimationClip('Attack', 2, []),
    new AnimationClip('Run', 1, [stride]),
    new AnimationClip('Death', 3, []),
  ];
  return { gltf: { scene, animations } as GLTF, disposed };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each(['abort', 'abort during parse', 'failure'])(
  'releases partial and late assets on %s and allows retry',
  async (reason) => {
    const renderer = {} as WebGLRenderer;
    const controller = new AbortController();
    const rowan = model();
    const monster = model();
    let finishModel!: (value: GLTF) => void;
    const pendingModel = new Promise<GLTF>((resolve) => (finishModel = resolve));
    const models = vi
      .spyOn(GLTFLoader.prototype, 'parseAsync')
      .mockResolvedValueOnce(rowan.gltf)
      .mockReturnValueOnce(reason === 'abort' ? Promise.resolve(monster.gltf) : pendingModel);
    const cancelled = vi.fn();
    let fail!: (error: Error) => void;
    const response = {
      ok: true,
      blob: async () => new Blob(),
      arrayBuffer: async () => new ArrayBuffer(8),
    };
    const fetchAsset = vi
      .fn()
      .mockResolvedValue(response)
      .mockImplementationOnce(
        (_url, { signal }) =>
          new Promise((_, reject) => {
            signal.addEventListener('abort', () => {
              cancelled();
              reject(signal.reason);
            });
          }),
      );
    if (reason === 'failure')
      fetchAsset.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    vi.stubGlobal('fetch', fetchAsset);
    vi.stubGlobal('ImageBitmap', Bitmap);
    const images: Bitmap[] = [];
    let finishDecode!: (image: Bitmap) => void;
    const decode = vi
      .fn()
      .mockImplementationOnce(() => new Promise((resolve) => (finishDecode = resolve)))
      .mockImplementation(async () => {
        const image = new Bitmap();
        images.push(image);
        return image;
      });
    vi.stubGlobal('createImageBitmap', decode);
    const dispose = vi.spyOn(Texture.prototype, 'dispose');
    const loading = loadWorld(renderer, controller.signal);
    await vi.waitFor(() => expect(images).toHaveLength(reason === 'failure' ? 15 : 16));
    expect(models).toHaveBeenCalledTimes(2);
    const parser = models.mock.contexts[1] as GLTFLoader;
    const embedded = parser.manager.abortController.signal;
    if (reason === 'failure') fail(new Error('JPEG failed'));
    else controller.abort();
    await expect(loading).rejects.toThrow(reason === 'failure' ? 'JPEG failed' : /abort/i);
    expect(embedded.aborted).toBe(false);
    for (const [, options] of fetchAsset.mock.calls) expect(options.signal.aborted).toBe(true);
    expect(cancelled).toHaveBeenCalledOnce();
    expect(rowan.disposed).toHaveBeenCalledOnce();
    expect(monster.disposed).toHaveBeenCalledTimes(reason === 'abort' ? 1 : 0);
    expect(dispose).toHaveBeenCalledTimes(images.length);
    for (const image of images) expect(image.close).toHaveBeenCalledOnce();

    models.mockResolvedValueOnce(model().gltf).mockResolvedValueOnce(model().gltf);
    const retry = await loadWorld(renderer, new AbortController().signal);
    const late = new Bitmap();
    finishDecode(late);
    finishModel(monster.gltf);
    await vi.waitFor(() => expect(late.close).toHaveBeenCalledOnce());
    expect(monster.disposed).toHaveBeenCalledOnce();
    const maps = vi.mocked(buildWorld).mock.lastCall![3]('rock_face_03');
    expect(maps.map((map) => map.colorSpace)).toEqual([
      SRGBColorSpace,
      NoColorSpace,
      NoColorSpace,
    ]);
    for (const map of maps) {
      expect(map).toMatchObject({
        wrapS: RepeatWrapping,
        wrapT: RepeatWrapping,
        anisotropy: 4,
      });
      expect((map.image as Bitmap).close).not.toHaveBeenCalled();
    }
    expect(decode).toHaveBeenLastCalledWith(
      expect.any(Blob),
      expect.objectContaining({ imageOrientation: 'flipY' }),
    );
    retry.dispose();
    expect(dispose).toHaveBeenCalledTimes(images.length);
    for (const image of images) expect(image.close).toHaveBeenCalledOnce();
  },
);
