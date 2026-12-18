import { Group, PerspectiveCamera, PointLight, Scene } from 'three';
import { expect, it } from 'vitest';
import { firstPerson } from './firstPerson';

it('lights the muzzle and room once per slow-frame shot, including after reset', () => {
  const gun = firstPerson(new Scene(), new PerspectiveCamera());
  const light = new PointLight();
  const muzzle = gun.model.children.find((child) => child instanceof Group)!;
  const lamp = gun.model.children.find((child) => child instanceof PointLight)!;
  function draw(id: number, age: number, lit: boolean) {
    gun.update(age, 4, id, 0, light);
    expect(muzzle.visible).toBe(lit);
    expect(lamp.intensity > 0).toBe(lit);
    expect(light.intensity).toBe(lamp.intensity);
  }
  draw(0, Infinity, false);
  draw(1, 0.075, true);
  draw(1, 0.15, false);
  draw(2, 0.1, true);
  draw(2, 0.2, false);
  draw(0, 4, false);
  draw(1, 0.1, true);
  draw(1, 0.2, false);
});
