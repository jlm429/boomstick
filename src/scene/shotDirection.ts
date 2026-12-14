import type { Camera, Euler, Object3D } from 'three';
import type { LookOrientation } from '../game/input';

export function applyCameraAim(
  camera: Camera,
  orientation: LookOrientation,
  targetRotation: Euler,
) {
  targetRotation.set(orientation.pitch, orientation.yaw, 0, 'YXZ');
  camera.quaternion.setFromEuler(targetRotation);
  camera.updateMatrixWorld(true);
}

export function alignWeaponWithCamera(weapon: Object3D, camera: Camera) {
  weapon.position.copy(camera.position);
  weapon.quaternion.copy(camera.quaternion);
}
