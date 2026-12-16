import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useImperativeHandle, type PropsWithChildren, type Ref } from 'react';
import { Euler, PerspectiveCamera, Vector3 } from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { consumeTouchLookOrientation, createTouchInputState } from '../game/input';
import { MOVE_SPEED } from '../game/constants';
import { INITIAL_WEAPON_STATE } from '../game/shooting';
import { MobileControls } from '../ui/MobileControls';
import { Player } from './Player';
import { applyCameraAim } from './shotDirection';

let camera: PerspectiveCamera;
let canvas: HTMLCanvasElement;
let frame: (state: { clock: { elapsedTime: number } }, delta: number) => void;
const body = {
  translation: () => ({ x: 0, y: 1, z: 12 }),
  linvel: () => ({ x: 0, y: 0, z: 0 }),
  setLinvel: vi.fn(),
};

vi.mock('@react-three/fiber', () => ({
  useFrame: (callback: typeof frame) => {
    frame = callback;
  },
  useThree: () => ({ camera, gl: { domElement: canvas } }),
}));

vi.mock('@react-three/rapier', () => ({
  CapsuleCollider: () => null,
  RigidBody: ({ children, ref }: PropsWithChildren<{ ref: Ref<typeof body> }>) => {
    useImperativeHandle(ref, () => body);
    return children;
  },
  useAfterPhysicsStep: vi.fn(),
}));

function createCamera() {
  const nextCamera = new PerspectiveCamera(76, 390 / 844, 0.1, 120);
  nextCamera.position.set(2, 3, 5);
  nextCamera.rotation.order = 'YXZ';
  nextCamera.rotation.set(0, 0, 0);
  nextCamera.updateProjectionMatrix();
  nextCamera.updateMatrixWorld(true);
  return nextCamera;
}

describe('Player input readiness', () => {
  beforeEach(() => {
    camera = createCamera();
    canvas = document.createElement('canvas');
  });

  it('preserves proportional speed in the velocity sent to physics', () => {
    const input = createTouchInputState();
    render(<Player active invertY={false} lifeState="alive" touchInput={input} />);
    for (const [travel, fraction] of [
      [0.05, 0],
      [0.56, 0.5],
      [1, 1],
    ]) {
      input.setMovement(travel, 0);
      frame({ clock: { elapsedTime: 0 } }, 1 / 60);
      expect(body.setLinvel).toHaveBeenLastCalledWith(
        { x: expect.closeTo(fraction * MOVE_SPEED), y: 0, z: expect.closeTo(0) },
        true,
      );
    }
  });

  it('keeps both thumbs through slow frames but cancels them when play stops', () => {
    const input = createTouchInputState();
    const fire = vi.fn();
    const reload = vi.fn();
    input.subscribeAction('fire', fire);
    input.subscribeAction('reload', reload);
    const view = (active: boolean) => (
      <>
        <Player active={active} invertY={false} lifeState="alive" touchInput={input} />
        <MobileControls input={input} weaponState={INITIAL_WEAPON_STATE} onPause={vi.fn()} />
      </>
    );
    const { rerender } = render(view(true));
    const stick = screen.getByTestId('mobile-movement');
    const aim = screen.getByTestId('mobile-look-zone');
    vi.spyOn(stick, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 100));
    const left = { pointerId: 1, button: 0, clientX: 50, clientY: 50 };
    const right = { ...left, pointerId: 2 };
    const step = (delta: number) => frame({ clock: { elapsedTime: 0 } }, delta);

    fireEvent.pointerDown(stick, left);
    fireEvent.pointerMove(stick, { ...left, clientX: 84 });
    const down = createEvent.pointerDown(aim, right);
    fireEvent(aim, down);
    input.requestJump();
    step(0.12);
    expect(body.setLinvel).toHaveBeenLastCalledWith({ x: 0, y: 0, z: 0 }, true);
    expect(input.hasJumpRequest()).toBe(false);
    expect(input.movement()).toEqual([0, 0]);
    const up = createEvent.pointerUp(aim, right);
    Object.defineProperty(up, 'timeStamp', { value: down.timeStamp + 150 });
    fireEvent(aim, up);
    expect(fire).toHaveBeenCalledOnce();

    fireEvent.pointerMove(stick, { ...left, clientX: 16 });
    step(1 / 60);
    expect(body.setLinvel).toHaveBeenLastCalledWith({ x: -MOVE_SPEED, y: 0, z: 0 }, true);
    fireEvent.pointerDown(aim, right);
    fireEvent.pointerMove(aim, { ...right, clientX: 65 });
    step(0.12);
    fireEvent.pointerMove(aim, { ...right, clientX: 66 });
    expect(input.consumeLook()).toEqual([1, 0]);
    fireEvent.pointerUp(aim, { ...right, clientX: 66 });
    expect(fire).toHaveBeenCalledTimes(2);
    fireEvent.pointerUp(stick, left);
    expect(reload).toHaveBeenCalledOnce();

    fireEvent.pointerDown(stick, left);
    fireEvent.pointerDown(aim, right);
    rerender(view(false));
    rerender(view(true));
    fireEvent.pointerUp(stick, left);
    fireEvent.pointerUp(aim, right);
    expect(reload).toHaveBeenCalledOnce();
    expect(fire).toHaveBeenCalledTimes(2);
  });

  it.each([30, 60, 120])(
    'turns at %i fps and fires along the final heading without coasting',
    (fps) => {
      const input = createTouchInputState();
      const fire = vi.fn(() => camera.getWorldDirection(new Vector3()));
      input.subscribeAction('fire', fire);
      render(
        <>
          <Player active invertY={false} lifeState="alive" touchInput={input} />
          <MobileControls input={input} weaponState={INITIAL_WEAPON_STATE} onPause={vi.fn()} />
        </>,
      );
      const aim = screen.getByTestId('mobile-look-zone');
      vi.spyOn(aim, 'getBoundingClientRect').mockReturnValue(new DOMRect(216, 0, 352, 320));
      const point = { pointerId: 1, button: 0, clientX: 504, clientY: 252 };
      const down = createEvent.pointerDown(aim, point);
      const move = createEvent.pointerMove(aim, { ...point, clientX: 564 });
      Object.defineProperty(move, 'timeStamp', { value: down.timeStamp + 40 });
      fireEvent(aim, down);
      fireEvent(aim, move);
      const step = (delta: number) => frame({ clock: { elapsedTime: 0 } }, delta);
      step(0.2);
      expect(camera.rotation.y).toBeCloseTo(-0.9);
      for (let i = 0; i < fps / 2; i++) step(1 / fps);
      expect(camera.rotation.y).toBeCloseTo(-3.06);
      const up = createEvent.pointerUp(aim, { ...point, clientX: 565 });
      Object.defineProperty(up, 'timeStamp', { value: down.timeStamp + 745 });
      fireEvent(aim, up);
      step(1 / fps);
      expect(camera.rotation.y).toBeCloseTo(-3.0672, 5);
      expect(fire).toHaveBeenCalledOnce();
      expect(fire.mock.results[0].value).toEqual(camera.getWorldDirection(new Vector3()));
    },
  );

  it('flushes pending drag once before shooting and keeps repeated releases centered', () => {
    const input = createTouchInputState();
    const fire = vi.fn(() => camera.getWorldDirection(new Vector3()));
    input.subscribeAction('fire', fire);
    input.requestAction('trigger');
    const { rerender } = render(
      <StrictMode>
        <Player active invertY={false} lifeState="alive" touchInput={input} />
      </StrictMode>,
    );
    expect(fire).not.toHaveBeenCalled();
    input.addLook(24, -12);
    const expectedCamera = camera.clone();
    const expectedInput = createTouchInputState();
    expectedInput.addLook(24, -12);
    const dragOrientation = consumeTouchLookOrientation(
      expectedInput,
      expectedCamera.rotation.y,
      expectedCamera.rotation.x,
      false,
    );
    applyCameraAim(expectedCamera, dragOrientation, new Euler());
    input.requestAction('trigger');
    input.requestAction('trigger');
    expect(input.consumeLook()).toEqual([0, 0]);
    const expected = expectedCamera.getWorldDirection(new Vector3());
    expect(fire.mock.results.map(({ value }) => value)).toEqual([expected, expected]);

    rerender(<Player active={false} invertY={false} lifeState="alive" touchInput={input} />);
    input.requestAction('trigger');
    rerender(<Player active invertY={false} lifeState="dying" touchInput={input} />);
    input.requestAction('trigger');
    expect(fire).toHaveBeenCalledTimes(2);
  });
});
