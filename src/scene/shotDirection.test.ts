import { Group, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { alignWeaponWithCamera } from './shotDirection';

describe('alignWeaponWithCamera', () => {
  it('aligns the visible weapon presentation with the camera aim', () => {
    const camera = new PerspectiveCamera(76, 390 / 844, 0.1, 120);
    camera.position.set(2, 3, 5);
    camera.rotation.set(-0.18, 0.42, 0, 'YXZ');
    const weapon = new Group();

    alignWeaponWithCamera(weapon, camera);
    weapon.updateMatrixWorld(true);
    const cameraForward = camera.getWorldDirection(new Vector3());
    const weaponForward = new Vector3(0, 0, -1).applyQuaternion(weapon.quaternion);

    expect(weapon.position.equals(camera.position)).toBe(true);
    expect(weapon.quaternion.equals(camera.quaternion)).toBe(true);
    expect(weaponForward.distanceTo(cameraForward)).toBeLessThan(1e-10);
  });
});
