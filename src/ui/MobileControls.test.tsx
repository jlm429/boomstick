import { fireEvent, render, screen } from '@testing-library/react';
import { Profiler } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTouchInputState } from '../game/input';
import { INITIAL_WEAPON_STATE } from '../game/shooting';
import { MobileControls } from './MobileControls';

function mockBounds(element: HTMLElement) {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
    bottom: 100,
    height: 100,
    left: 0,
    right: 100,
    top: 0,
    width: 100,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
}

describe('MobileControls', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function setup() {
    const input = createTouchInputState();
    const trigger = vi.fn();
    input.subscribeAction('trigger', trigger);
    input.subscribeAction('fire', vi.fn());
    const props = { input, weaponState: INITIAL_WEAPON_STATE, onPause: vi.fn() };
    const view = render(<MobileControls {...props} />);
    const stick = screen.getByTestId('mobile-movement');
    const look = screen.getByTestId('mobile-look-zone');
    const fire = screen.getByRole('button', { name: 'Fire' });
    mockBounds(stick);
    mockBounds(fire);
    return { ...view, props, input, trigger, stick, look, fire };
  }

  const contact = { button: 0, clientX: 50, clientY: 50, pointerId: 1 };

  it('uses only relative motion beyond initial slack, including the final release', () => {
    const { input, trigger, look } = setup();
    fireEvent.pointerDown(look, contact);
    fireEvent.pointerUp(look, contact);
    fireEvent.pointerDown(look, contact);
    fireEvent.pointerMove(look, { ...contact, clientX: 52 });
    expect(input.consumeLook()).toEqual([0, 0]);
    fireEvent.pointerMove(look, { ...contact, clientX: 53 });
    expect(input.consumeLook()).toEqual([1, 0]);
    fireEvent.pointerDown(look, { ...contact, pointerId: 2 });
    fireEvent.pointerUp(look, { ...contact, pointerId: 2, clientY: 80 });
    fireEvent.pointerUp(look, { ...contact, clientX: 250 });
    expect(input.consumeLook()).toEqual([197, 0]);
    expect(trigger).not.toHaveBeenCalled();
  });

  it('only fires on an owned release inside the circle, allowing drift and long holds', () => {
    vi.useFakeTimers();
    const { fire, trigger, input } = setup();
    fireEvent.pointerDown(fire, contact);
    expect(fire).toHaveAttribute('data-pressed', 'true');
    fireEvent.pointerDown(fire, { ...contact, pointerId: 2 });
    fireEvent.pointerUp(fire, { ...contact, pointerId: 2 });
    fireEvent.pointerMove(fire, { ...contact, clientX: 85 });
    vi.advanceTimersByTime(500);
    expect(trigger).not.toHaveBeenCalled();
    fireEvent.pointerUp(fire, { ...contact, clientX: 85 });
    expect(trigger).toHaveBeenCalledOnce();
    fireEvent.pointerUp(fire, contact);
    fireEvent.click(fire, { detail: 1 });
    expect(fire).toHaveAttribute('data-pressed', 'false');
    expect(trigger).toHaveBeenCalledOnce();
    expect(input.consumeLook()).toEqual([0, 0]);
  });

  it.each(['Enter', 'NumpadEnter'])('cancels only repeated %s activation on Fire', (code) => {
    const { fire, trigger } = setup();
    const enter = { key: 'Enter', code };
    expect(fireEvent.keyDown(fire, enter)).toBe(true);
    expect(trigger).not.toHaveBeenCalled();
    fireEvent.click(fire, { detail: 0 });
    expect(trigger).toHaveBeenCalledOnce();
    expect(fireEvent.keyDown(fire, { ...enter, repeat: true })).toBe(false);
    expect(trigger).toHaveBeenCalledOnce();
  });

  it('preserves assistive activation and normal Space behavior on Fire', () => {
    const { fire, trigger } = setup();
    fireEvent.click(fire, { detail: 0 });
    expect(trigger).toHaveBeenCalledOnce();

    const space = { key: ' ', code: 'Space' };
    expect(fireEvent.keyDown(fire, space)).toBe(true);
    expect(fireEvent.keyDown(fire, { ...space, repeat: true })).toBe(true);
    expect(fireEvent.keyUp(fire, space)).toBe(true);
    expect(trigger).toHaveBeenCalledOnce();
    fireEvent.click(fire, { detail: 0 });
    expect(trigger).toHaveBeenCalledTimes(2);
  });

  it('rejects slides in, releases outside, cancellation, lost capture, blur and pause', () => {
    const { fire, trigger, look } = setup();
    fireEvent.pointerDown(look, contact);
    fireEvent.pointerUp(fire, contact);
    fireEvent.pointerDown(fire, contact);
    fireEvent.pointerUp(fire, { ...contact, clientX: 98, clientY: 98 });
    for (const cancel of [
      fireEvent.pointerCancel,
      fireEvent.lostPointerCapture,
      () => fireEvent(window, new Event('blur')),
      () =>
        fireEvent.pointerDown(screen.getByRole('button', { name: 'Pause' }), {
          ...contact,
          pointerId: 2,
        }),
    ]) {
      fireEvent.pointerDown(fire, contact);
      cancel(fire, contact);
      fireEvent.pointerUp(fire, contact);
      expect(fire).toHaveAttribute('data-pressed', 'false');
    }
    expect(trigger).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    'keeps concurrent stick, drag and Fire independent (stick first %s)',
    (stickFirst) => {
      const { fire, trigger, look, stick, input } = setup();
      const startStick = () =>
        fireEvent.pointerDown(stick, { ...contact, pointerId: 2, clientY: 16 });
      if (stickFirst) startStick();
      fireEvent.pointerDown(fire, contact);
      if (!stickFirst) startStick();
      fireEvent.pointerDown(look, { ...contact, pointerId: 3 });
      fireEvent.pointerMove(look, { ...contact, pointerId: 3, clientX: 74 });
      fireEvent.pointerUp(fire, contact);
      expect(trigger).toHaveBeenCalledOnce();
      expect(input.consumeLook()).toEqual([22, 0]);
      expect(input.movement()[1]).toBeCloseTo(-1);
      fireEvent.lostPointerCapture(stick, { pointerId: 2 });
      expect(input.movement()).toEqual([0, 0]);
    },
  );

  it.each([true, false])(
    'keeps Reload independent of a moving look pointer (reload first %s)',
    (reloadFirst) => {
      const { input, trigger, look, stick } = setup();
      const reload = vi.fn();
      input.subscribeAction('reload', reload);
      const button = screen.getByRole('button', { name: 'Reload' });
      const startReload = () => fireEvent.pointerDown(button, { ...contact, pointerId: 2 });
      fireEvent.pointerDown(stick, { ...contact, pointerId: 3, clientX: 84 });
      if (reloadFirst) startReload();
      fireEvent.pointerDown(look, contact);
      if (!reloadFirst) startReload();
      fireEvent.pointerMove(look, { ...contact, clientY: 65 });
      fireEvent.pointerUp(button, { ...contact, pointerId: 2 });
      fireEvent.pointerUp(look, { ...contact, clientY: 75 });
      expect(input.consumeLook()).toEqual([0, 23]);
      expect(input.movement()[0]).toBeCloseTo(1);
      expect(reload).toHaveBeenCalledOnce();
      expect(trigger).not.toHaveBeenCalled();
    },
  );

  it('shows readiness, cooldown, reload and empty without changing the target', () => {
    const { fire, props, rerender } = setup();
    expect(fire).toHaveAccessibleDescription('Ready');
    rerender(
      <MobileControls
        {...props}
        weaponState={{ ammunition: 9, isReloading: false, isCoolingDown: true }}
      />,
    );
    expect(fire).toHaveAccessibleDescription('Wait');
    rerender(<MobileControls {...props} weaponState={{ ammunition: 0, isReloading: false }} />);
    expect(fire).toHaveAccessibleDescription('Empty');
    rerender(<MobileControls {...props} weaponState={{ ammunition: 0, isReloading: true }} />);
    expect(fire).toHaveAccessibleDescription('Reloading');
  });

  it('moves the joystick knob without a React update', () => {
    const input = createTouchInputState();
    const onRender = vi.fn();
    const { container } = render(
      <Profiler id="mobile-controls" onRender={onRender}>
        <MobileControls weaponState={INITIAL_WEAPON_STATE} input={input} onPause={vi.fn()} />
      </Profiler>,
    );
    const movement = screen.getByTestId('mobile-movement');
    const knob = container.querySelector<HTMLElement>('.mobile-movement-knob')!;
    mockBounds(movement);
    expect(onRender).toHaveBeenCalledOnce();

    fireEvent.pointerDown(movement, {
      button: 0,
      clientX: 84,
      clientY: 50,
      pointerId: 1,
    });

    expect(onRender).toHaveBeenCalledOnce();
    expect(knob).toHaveStyle('--stick-x: 34px; --stick-y: 0px');

    fireEvent.pointerUp(movement, {
      button: 0,
      clientX: 84,
      clientY: 50,
      pointerId: 1,
    });
    expect(onRender).toHaveBeenCalledOnce();
    expect(knob).toHaveStyle('--stick-x: 0px; --stick-y: 0px');
  });

  it('keeps movement and action controls from becoming look or tap input', () => {
    const input = createTouchInputState();
    const onPause = vi.fn();
    const fire = vi.fn();
    const reload = vi.fn();
    input.subscribeAction('trigger', fire);
    input.subscribeAction('reload', reload);
    render(
      <MobileControls weaponState={INITIAL_WEAPON_STATE} input={input} onPause={onPause} />,
    );
    const movement = screen.getByTestId('mobile-movement');
    mockBounds(movement);

    fireEvent.pointerDown(movement, {
      button: 0,
      clientX: 84,
      clientY: 50,
      pointerId: 1,
    });
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Reload' }), {
      button: 0,
      pointerId: 2,
    });
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Jump' }), {
      button: 0,
      pointerId: 3,
    });
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Pause' }), {
      button: 0,
      pointerId: 4,
    });

    expect(screen.getByRole('button', { name: 'Fire' })).toHaveAccessibleDescription('Loading');
    expect(fire).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledOnce();
    expect(input.hasJumpRequest()).toBe(false);
    expect(input.consumeLook()).toEqual([0, 0]);
    expect(onPause).toHaveBeenCalledOnce();
  });

  it('clears held and queued input on unmount', () => {
    const input = createTouchInputState();
    const { unmount } = render(
      <MobileControls weaponState={INITIAL_WEAPON_STATE} input={input} onPause={vi.fn()} />,
    );
    const movement = screen.getByTestId('mobile-movement');
    mockBounds(movement);
    fireEvent.pointerDown(movement, { button: 0, clientX: 84, clientY: 50, pointerId: 1 });
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Jump' }), {
      button: 0,
      pointerId: 2,
    });
    expect(input.movement()[0]).toBeCloseTo(1);
    expect(input.hasJumpRequest()).toBe(true);

    unmount();

    expect(input.movement()).toEqual([0, 0]);
    expect(input.hasJumpRequest()).toBe(false);
  });
});
