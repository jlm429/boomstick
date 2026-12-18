import type { Object3D, PerspectiveCamera, Scene, Texture, WebGLRenderer } from 'three';
import type { Blocker, RoomPlayer } from '../../game/cistern';
import type { GatePose, BossHit } from '../../game/cisternBoss';

export function buildWorld(
  renderer: WebGLRenderer,
  scene: Scene,
  model: Object3D,
  maps: (name: string) => Texture[],
  monster: Object3D,
): {
  blockers: readonly Blocker[];
  bossBlockers: readonly Blocker[];
  cam: PerspectiveCamera;
  frame: (time: number, ambient: number, previous: number) => void;
  roomFrame: (
    player: RoomPlayer,
    ambient: number,
    age: number,
    reloadAge: number,
    shotId: number,
  ) => void;
  updateGate: (pose: GatePose) => void;
  gateInView: () => boolean;
  fire: (
    player: RoomPlayer,
    alive: boolean,
  ) => {
    distance?: number;
    hitMonster: BossHit | null;
    hitSwitch: boolean;
  };
  reset: (room: boolean) => void;
  resize: (aspect: number) => void;
  warmUp: () => void;
};
