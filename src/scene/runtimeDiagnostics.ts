import { Vector3, type Camera } from 'three';
import type { AppPhase } from '../game/store';

export const DEVELOPMENT_DIAGNOSTICS = {
  enabled: import.meta.env.DEV,
  sampleIntervalSeconds: 1,
} as const;

export type RuntimeDiagnostics = {
  phase?: AppPhase;
  pointerLock?: boolean;
  canvas?: readonly [number, number];
  camera?: readonly [number, number, number];
  cameraRotation?: readonly [number, number, number];
  cameraForward?: readonly [number, number, number];
  frame?: number;
  frameDelta?: number;
  sceneChildren?: number;
  drawCalls?: number;
  triangles?: number;
  geometries?: number;
  textures?: number;
  shotDirection?: readonly [number, number, number] | null;
  webglContext?: 'ok' | 'lost';
  physics?: 'waiting' | 'ready';
  rigidBodies?: number;
  colliders?: number;
  player?: readonly [number, number, number];
  input?: readonly string[];
};

declare global {
  interface Window {
    __BOOMSTICK_DIAGNOSTICS__?: RuntimeDiagnostics;
  }
}

const forward = new Vector3();

export function cameraDiagnostics(camera: Camera): RuntimeDiagnostics {
  const { position, rotation } = camera;
  camera.getWorldDirection(forward);
  return {
    camera: [position.x, position.y, position.z],
    cameraRotation: [rotation.x, rotation.y, rotation.z],
    cameraForward: [forward.x, forward.y, forward.z],
  };
}

const diagnostics: RuntimeDiagnostics = { physics: 'waiting' };

export function reportRuntimeDiagnostics(patch: RuntimeDiagnostics) {
  if (!DEVELOPMENT_DIAGNOSTICS.enabled) return;
  Object.assign(diagnostics, patch);
  window.__BOOMSTICK_DIAGNOSTICS__ = diagnostics;
}
