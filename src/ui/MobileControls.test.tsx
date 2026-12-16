import { createEvent, fireEvent, render, screen } from '@testing-library/react';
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

function at(event: Event, timeStamp: number) {
  return Object.defineProperty(event, 'timeStamp', { value: timeStamp });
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
    const reload = vi.fn();
    input.subscribeAction('reload', reload);
    const props = { input, weaponState: INITIAL_WEAPON_STATE, onPause: vi.fn() };
    const view = render(<MobileControls {...props} />);
    const stick = screen.getByRole('button', {
      name: /drag to move, release or tap to reload/i,
    });
    const look = screen.getByRole('button', { name: /drag to aim, release or tap to fire/i });
    mockBounds(stick);
    vi.spyOn(look, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 320, 568));
    return { ...view, props, input, trigger, reload, stick, look };
  }

  const contact = { button: 0, clientX: 50, clientY: 50, pointerId: 1, pointerType: 'touch' };
  const second = { ...contact, pointerId: 2 };

  it('fires once on release after a quick tap or long hold without turning through jitter', () => {
    const { input, trigger, reload, look } = setup();
    const edge = { ...contact, clientX: 92 };
    for (const [ms, dx, dy] of [
      [60, 9, 0],
      [220, 6, 8],
      [700, 0, 0],
    ] as const) {
      trigger.mockClear();
      const down = at(createEvent.pointerDown(look, edge), 100);
      const move = at(
        createEvent.pointerMove(look, { ...edge, clientX: 98, clientY: 58 }),
        120,
      );
      const up = at(
        createEvent.pointerUp(look, { ...edge, clientX: 92 + dx, clientY: 50 + dy }),
        down.timeStamp + ms,
      );
      fireEvent(look, down);
      expect(look).toHaveAttribute('data-pressed', 'true');
      fireEvent(look, move);
      expect(input.movement()).toEqual([0, 0]);
      expect(input.consumeLook()).toEqual([0, 0]);
      expect(trigger).not.toHaveBeenCalled();
      fireEvent(look, up);
      fireEvent(look, up);
      fireEvent.click(look, { detail: 1 });
      fireEvent(look, new PointerEvent('click', { bubbles: true, pointerType: 'touch' }));
      expect(look).not.toHaveAttribute('data-pressed');
      expect(trigger).toHaveBeenCalledTimes(1);
      expect(input.consumeLook()).toEqual([0, 0]);
    }
    expect(reload).not.toHaveBeenCalled();
  });

  it('stops before requesting reload once and resumes near the edge during reload', () => {
    const { input, reload, stick, props, rerender } = setup();
    reload.mockImplementation(() => expect(input.movement()).toEqual([0, 0]));
    const edge = { ...contact, clientX: 86 };
    fireEvent.pointerDown(stick, contact);
    fireEvent.pointerMove(stick, { ...contact, clientX: 56 });
    expect(input.movement()[0]).toBeCloseTo(0.064);
    fireEvent.pointerMove(stick, edge);
    expect(input.movement()).toEqual([1, 0]);
    expect(reload).not.toHaveBeenCalled();
    const up = createEvent.pointerUp(stick, edge);
    Object.defineProperty(up, 'timeStamp', { value: up.timeStamp + 800 });
    fireEvent(stick, up);
    fireEvent(stick, up);
    fireEvent.click(stick, { detail: 1 });
    expect(reload).toHaveBeenCalledOnce();

    rerender(<MobileControls {...props} weaponState={{ ammunition: 9, isReloading: true }} />);
    fireEvent.pointerDown(stick, edge);
    fireEvent.pointerMove(stick, { ...edge, clientX: 91 });
    expect(input.movement()).toEqual([1, 0]);
    fireEvent.pointerMove(stick, { ...edge, clientX: 16 });
    expect(input.movement()).toEqual([-1, 0]);
    fireEvent.pointerCancel(stick, edge);
    expect(input.movement()).toEqual([0, 0]);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('ignores stale events after the stick pointer ID is reused', () => {
    const { input, stick, reload } = setup();
    fireEvent.pointerDown(stick, contact);
    fireEvent.pointerCancel(stick, contact);
    fireEvent.pointerDown(stick, contact);
    const move = createEvent.pointerMove(stick, { ...contact, clientX: 84 });
    const up = createEvent.pointerUp(stick, contact);
    for (const event of [move, up]) {
      Object.defineProperty(event, 'timeStamp', { value: 0 });
      fireEvent(stick, event);
    }
    expect(input.movement()).toEqual([0, 0]);
    expect(reload).not.toHaveBeenCalled();
    fireEvent.pointerUp(stick, contact);
    expect(reload).toHaveBeenCalledOnce();
  });

  it.each(['look', 'stick'] as const)(
    'ignores a replayed release when %s immediately reuses the pointer ID',
    (side) => {
      const view = setup();
      const surface = view[side];
      const action = side === 'look' ? view.trigger : view.reload;
      const up = at(createEvent.pointerUp(surface, contact), 140);
      fireEvent(surface, at(createEvent.pointerDown(surface, contact), 100));
      fireEvent(surface, up);
      fireEvent(surface, at(createEvent.pointerDown(surface, contact), 140));
      fireEvent(surface, up);
      expect(surface).toHaveAttribute('data-pressed', 'true');
      expect(action).toHaveBeenCalledOnce();
      fireEvent(surface, at(createEvent.pointerUp(surface, contact), 140));
      expect(action).toHaveBeenCalledTimes(2);
    },
  );

  it('ignores replayed presses and moves across an input reset', () => {
    const { input, stick } = setup();
    const down = at(createEvent.pointerDown(stick, contact), 140);
    const move = at(createEvent.pointerMove(stick, { ...contact, clientX: 84 }), 140);
    fireEvent(stick, down);
    fireEvent(stick, move);
    expect(input.movement()).toEqual([1, 0]);
    input.clear();
    fireEvent(stick, down);
    expect(stick).not.toHaveAttribute('data-pressed');
    fireEvent(stick, at(createEvent.pointerDown(stick, contact), 140));
    fireEvent(stick, move);
    expect(input.movement()).toEqual([0, 0]);
    fireEvent(stick, at(createEvent.pointerMove(stick, { ...contact, clientX: 84 }), 140));
    expect(input.movement()).toEqual([1, 0]);
  });

  it('ignores replays after a reversal and a slow frame', () => {
    const { input, stick, reload } = setup();
    const right = { ...contact, clientX: 84 };
    const left = { ...contact, clientX: 16 };
    fireEvent(stick, at(createEvent.pointerDown(stick, contact), 100));
    const first = at(createEvent.pointerMove(stick, right), 120);
    fireEvent(stick, first);
    expect(input.movement()).toEqual([1, 0]);
    const reversal = at(createEvent.pointerMove(stick, left), 140);
    fireEvent(stick, reversal);
    fireEvent(stick, first);
    fireEvent(stick, at(createEvent.pointerUp(stick, right), 130));
    expect(input.movement()).toEqual([-1, 0]);
    expect(reload).not.toHaveBeenCalled();

    input.clearFrameInput();
    fireEvent(stick, reversal);
    fireEvent(stick, at(createEvent.pointerMove(stick, left), 140));
    expect(input.movement()).toEqual([0, 0]);
    fireEvent(stick, at(createEvent.pointerMove(stick, right), 140));
    fireEvent(stick, reversal);
    expect(input.movement()).toEqual([1, 0]);
    fireEvent(stick, at(createEvent.pointerUp(stick, right), 140));
    expect(input.movement()).toEqual([0, 0]);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('keeps an aim drag through a slow frame and ignores a stale release', () => {
    const { input, look, trigger } = setup();
    const moved = { ...contact, clientX: 80 };
    fireEvent(look, at(createEvent.pointerDown(look, contact), 100));
    fireEvent(look, at(createEvent.pointerMove(look, moved), 180));
    expect(input.consumeLook()[0]).toBeCloseTo(20);
    input.clearFrameInput();
    fireEvent(look, at(createEvent.pointerUp(look, contact), 130));
    expect(trigger).not.toHaveBeenCalled();
    fireEvent(look, at(createEvent.pointerUp(look, { ...moved, clientX: 85 }), 800));
    expect(input.consumeLook()).toEqual([5, 0]);
    expect(trigger).toHaveBeenCalledOnce();
  });

  it('uses horizontal sample speed, preserving pitch and batched reversals', () => {
    const { input, look } = setup();
    const point = (clientX: number) => ({ ...contact, clientX, clientY: 70 });
    const move = (x: number, t: number) => at(createEvent.pointerMove(look, point(x)), t);
    const drag = (ms: number, batched: boolean) => {
      fireEvent(look, at(createEvent.pointerDown(look, contact), 100));
      const first = move(50, 150);
      const second = move(90, 150 + ms);
      const end = move(88, 180 + ms);
      if (batched) {
        Object.defineProperty(end, 'getCoalescedEvents', { value: () => [first, second] });
      } else {
        fireEvent(look, first);
        fireEvent(look, second);
      }
      fireEvent(look, end);
      fireEvent(look, at(createEvent.pointerCancel(look, contact), 200 + ms));
      return input.consumeLook();
    };
    expect(drag(120, false)).toEqual([38, 10]);
    expect(drag(50, true)[0]).toBeCloseTo(68);
    expect(drag(25, false)).toEqual([98, 10]);
    expect(drag(25, true)).toEqual([98, 10]);
  });

  it.each([-1, 1])('extends turns toward %i and brakes before fine corrections', (sign) => {
    const { input, look, trigger } = setup();
    const point = (travel: number) => ({ ...contact, clientX: 256 + sign * travel });
    const move = (travel: number, t: number) =>
      fireEvent(look, at(createEvent.pointerMove(look, point(travel)), t));
    const edge = sign === 1 ? 60 : 125;
    fireEvent(look, at(createEvent.pointerDown(look, point(0)), 100));
    move(edge, 180);
    input.consumeLook();
    expect(input.consumeLook(0.5)).toEqual([0, 0]);
    input.clearFrameInput();
    expect(input.consumeLook(1 / 30)[0]).toBeCloseTo(sign * 20);
    expect(input.consumeLook(1 / 60)[0]).toBeCloseTo(sign * 10);
    move(edge - 10, 240);
    expect(input.consumeLook(1 / 60)[0]).toBeCloseTo(sign * 5);
    move(edge - 21, 260);
    expect(input.consumeLook(1 / 60)[0]).toBe(-sign);
    move(edge - 18, 300);
    expect(input.consumeLook(1 / 60)[0]).toBe(sign * 3);
    expect(input.consumeLook(1 / 60)[0]).toBe(0);
    fireEvent(look, at(createEvent.pointerUp(look, point(edge - 18)), 310));
    expect(trigger).toHaveBeenCalledOnce();
  });

  it.each([-1, 1])(
    'resumes turning toward %i after braking or starting near the rim',
    (sign) => {
      const { input, look, trigger } = setup();
      const point = (inset: number) => ({
        ...contact,
        clientX: sign === 1 ? 320 - inset : inset,
      });
      const move = (inset: number) => {
        fireEvent.pointerMove(look, point(inset));
        input.consumeLook();
        return sign * input.consumeLook(1 / 60)[0];
      };
      for (const start of [64, 20]) {
        fireEvent.pointerDown(look, point(start));
        fireEvent.pointerMove(look, point(start - 10));
        expect(input.consumeLook(1 / 60)).toEqual([0, 0]);
        expect(move(4)).toBeGreaterThan(0);
        expect(move(24)).toBeCloseTo(0);
        const rate = move(4);
        expect(rate).toBeGreaterThan(0);
        for (const splitBrake of [false, true, false]) {
          if (splitBrake) move(22);
          expect(move(24)).toBeCloseTo(0);
          expect(move(21)).toBeCloseTo(0);
          expect(move(4)).toBeCloseTo(rate);
        }
        fireEvent.pointerUp(look, point(4));
        expect(input.consumeLook(1 / 60)).toEqual([0, 0]);
      }
      expect(trigger).toHaveBeenCalledTimes(2);
    },
  );

  it.each([-1, 1])('keeps diagonal corrections precise near edge %i', (sign) => {
    const { input, look, trigger } = setup();
    const start = { ...contact, clientX: sign === 1 ? 300 : 20 };
    for (const vertical of [-1, 1]) {
      const diagonal = {
        ...start,
        clientX: start.clientX + sign * 8,
        clientY: start.clientY + vertical * 8,
      };
      fireEvent.pointerDown(look, start);
      fireEvent.pointerMove(look, diagonal);
      const [x, y] = input.consumeLook();
      expect(sign * x).toBeCloseTo(8 - 10 / Math.SQRT2);
      expect(vertical * y).toBeCloseTo(8 - 10 / Math.SQRT2);
      expect(input.consumeLook(1 / 60)).toEqual([0, 0]);
      fireEvent.pointerUp(look, diagonal);
    }
    expect(trigger).toHaveBeenCalledTimes(2);
  });

  it('never drifts after retouch, small corrections or capture loss near the rim', () => {
    const { input, look, trigger } = setup();
    const edge = { ...contact, clientX: 318 };
    fireEvent.pointerDown(look, { ...contact, clientX: 256 });
    fireEvent.pointerMove(look, edge);
    input.consumeLook();
    expect(input.consumeLook(0.05)[0]).toBeGreaterThan(0);
    fireEvent.lostPointerCapture(look, edge);
    fireEvent.pointerUp(look, edge);
    expect(input.consumeLook(0.05)).toEqual([0, 0]);
    expect(trigger).not.toHaveBeenCalled();
    fireEvent.pointerDown(look, { ...contact, clientX: 310 });
    fireEvent.pointerMove(look, edge);
    input.consumeLook();
    expect(input.consumeLook(0.05)).toEqual([0, 0]);
  });

  it('ignores stale batched aim excursions and finishes a current tap', () => {
    const { input, look, trigger } = setup();
    fireEvent(look, at(createEvent.pointerDown(look, contact), 100));
    fireEvent(look, at(createEvent.pointerMove(look, contact), 140));
    const excursion = at(createEvent.pointerMove(look, { ...contact, clientY: 80 }), 120);
    const move = at(createEvent.pointerMove(look, { ...contact, clientY: 51 }), 150);
    Object.defineProperty(move, 'getCoalescedEvents', { value: () => [excursion] });
    fireEvent(look, move);
    fireEvent(look, at(createEvent.pointerCancel(look, contact), 145));
    fireEvent(look, at(createEvent.lostPointerCapture(look, contact), 145));
    fireEvent(look, at(createEvent.pointerUp(look, contact), 150));
    expect(input.consumeLook()).toEqual([0, 0]);
    expect(trigger).toHaveBeenCalledOnce();
  });

  it('reloads on a stationary edge release without nudging the player', () => {
    const { input, reload, stick } = setup();
    const edge = { ...contact, clientX: 92 };
    fireEvent.pointerDown(stick, edge);
    fireEvent.pointerMove(stick, { ...edge, clientX: 95 });
    expect(input.movement()).toEqual([0, 0]);
    expect(reload).not.toHaveBeenCalled();
    fireEvent.pointerUp(stick, edge);
    fireEvent(stick, new PointerEvent('click', { bubbles: true, pointerType: 'touch' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('cancels native long-press defaults only on the aim surface and its labels', () => {
    const { look, stick, unmount } = setup();
    expect(fireEvent.touchStart(look)).toBe(false);
    expect(fireEvent.touchStart(screen.getByText('Aim'))).toBe(false);
    expect(fireEvent.touchStart(stick)).toBe(true);
    expect(fireEvent.touchStart(document.body)).toBe(true);
    unmount();
    expect(fireEvent.touchStart(look)).toBe(true);
  });

  it('absorbs initial slack once and delivers fine corrections and final motion before firing on lift', () => {
    const { input, trigger, look } = setup();
    fireEvent.pointerDown(look, contact);
    fireEvent.pointerMove(look, { ...contact, clientX: 61 });
    expect(input.consumeLook()[0]).toBeCloseTo(1);
    fireEvent.pointerMove(look, { ...contact, clientX: 60 });
    expect(input.consumeLook()).toEqual([-1, 0]);
    const end = { ...contact, clientX: 264 };
    trigger.mockImplementationOnce(() => expect(input.consumeLook()).toEqual([204, 0]));
    const up = createEvent.pointerUp(look, end);
    fireEvent(look, at(up, up.timeStamp + 600));
    expect(trigger).toHaveBeenCalledOnce();
    fireEvent.pointerDown(look, end);
    fireEvent.pointerUp(look, { ...end, clientX: 255 });
    expect(trigger).toHaveBeenCalledTimes(2);
    expect(input.consumeLook()).toEqual([0, 0]);
  });

  it.each(['look', 'stick'] as const)(
    'handles out-and-back drags on %s, including batched movement',
    (side) => {
      const { input, trigger, reload, ...view } = setup();
      const surface = view[side];
      trigger.mockImplementation(() => expect(input.consumeLook()).toEqual([0, -10]));
      fireEvent.pointerDown(surface, contact);
      fireEvent.pointerMove(surface, { ...contact, clientY: 61 });
      fireEvent.pointerMove(surface, contact);
      fireEvent.pointerUp(surface, contact);

      fireEvent(surface, at(createEvent.pointerDown(surface, contact), 100));
      fireEvent(surface, at(createEvent.pointerMove(surface, contact), 120));
      const excursion = at(createEvent.pointerMove(surface, { ...contact, clientY: 61 }), 120);
      const move = at(createEvent.pointerMove(surface, contact), 120);
      Object.defineProperty(move, 'getCoalescedEvents', { value: () => [excursion] });
      fireEvent(surface, move);
      fireEvent(surface, at(createEvent.pointerUp(surface, contact), 140));
      expect(trigger).toHaveBeenCalledTimes(side === 'look' ? 2 : 0);
      expect(reload).toHaveBeenCalledTimes(side === 'stick' ? 2 : 0);
    },
  );

  it('keeps keyboard and assistive activation on the two shared surfaces', () => {
    const { look, stick, trigger, reload } = setup();
    expect(screen.getAllByRole('button')).toHaveLength(4);
    for (const surface of [look, stick]) {
      for (const code of ['Enter', 'NumpadEnter']) {
        const enter = { key: 'Enter', code };
        expect(fireEvent.keyDown(surface, enter)).toBe(true);
        fireEvent.click(surface, { detail: 0 });
        expect(fireEvent.keyDown(surface, { ...enter, repeat: true })).toBe(false);
      }
      const space = { key: ' ', code: 'Space' };
      expect(fireEvent.keyDown(surface, space)).toBe(true);
      expect(fireEvent.keyDown(surface, { ...space, repeat: true })).toBe(true);
      expect(fireEvent.keyUp(surface, space)).toBe(true);
      fireEvent.click(surface, { detail: 0 });
    }
    expect(trigger).toHaveBeenCalledTimes(3);
    expect(reload).toHaveBeenCalledTimes(3);
  });

  it('ignores other pointers, slides in, secondary buttons and duplicate releases', () => {
    const { look, stick, input, trigger, reload } = setup();
    for (const surface of [look, stick]) {
      fireEvent.pointerDown(surface, { ...contact, button: 2 });
      fireEvent.pointerUp(surface, contact);
      fireEvent.pointerDown(surface, contact);
      fireEvent.pointerDown(surface, second);
      fireEvent.pointerMove(surface, { ...second, clientX: 120 });
      fireEvent.pointerUp(surface, second);
      fireEvent.click(surface, { detail: 0 });
      expect(input.consumeLook()).toEqual([0, 0]);
      expect(input.movement()).toEqual([0, 0]);
      fireEvent.pointerUp(surface, contact);
      fireEvent.pointerUp(surface, contact);
    }
    expect(trigger).toHaveBeenCalledOnce();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('discards held gestures on cancellation, lost capture, blur, hiding, reset and pause', () => {
    const { look, stick, input, trigger, reload, props } = setup();
    for (const cancel of [
      () => {
        fireEvent.pointerCancel(look, contact);
        fireEvent.pointerCancel(stick, second);
      },
      () => {
        fireEvent.lostPointerCapture(look, contact);
        fireEvent.lostPointerCapture(stick, second);
      },
      () => input.clear(),
      () => fireEvent(window, new Event('blur')),
      () => {
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValueOnce('hidden');
        fireEvent(document, new Event('visibilitychange'));
      },
      () =>
        fireEvent.pointerDown(screen.getByRole('button', { name: 'Pause' }), {
          ...contact,
          pointerId: 3,
        }),
    ]) {
      fireEvent.pointerDown(look, contact);
      fireEvent.pointerDown(stick, second);
      fireEvent.pointerMove(stick, { ...second, clientX: 84 });
      fireEvent.pointerMove(look, { ...contact, clientX: 85 });
      cancel();
      fireEvent.pointerMove(stick, { ...second, clientX: 84 });
      expect(input.movement()).toEqual([0, 0]);
      fireEvent.pointerUp(look, contact);
      fireEvent.pointerUp(stick, second);
      expect(look).not.toHaveAttribute('data-pressed');
      expect(stick).not.toHaveAttribute('data-pressed');
    }
    expect(props.onPause).toHaveBeenCalledOnce();
    expect(trigger).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
  });

  it.each([true, false])(
    'moves while firing and aims while reloading (stick first %s)',
    (stickFirst) => {
      const { look, stick, input, trigger, reload } = setup();
      const begin = () => {
        if (stickFirst) fireEvent.pointerDown(stick, second);
        fireEvent.pointerDown(look, contact);
        if (!stickFirst) fireEvent.pointerDown(stick, second);
      };
      begin();
      fireEvent.pointerMove(stick, { ...second, clientY: 16 });
      fireEvent.pointerUp(look, contact);
      expect(trigger).toHaveBeenCalledOnce();
      expect(input.movement()[1]).toBeCloseTo(-1);
      fireEvent.pointerMove(stick, { ...second, clientY: 44 });
      expect(input.movement()[1]).toBeCloseTo(-0.064);
      fireEvent.lostPointerCapture(stick, second);
      expect(input.movement()).toEqual([0, 0]);
      expect(reload).not.toHaveBeenCalled();

      begin();
      fireEvent.pointerMove(look, { ...contact, clientY: 65 });
      fireEvent.pointerUp(stick, second);
      fireEvent.pointerUp(look, { ...contact, clientY: 75 });
      expect(input.consumeLook()).toEqual([0, 15]);
      expect(reload).toHaveBeenCalledOnce();
      expect(trigger).toHaveBeenCalledTimes(2);
    },
  );

  it('shows readiness, cooldown, reload and empty without changing the target', () => {
    const { look, props, rerender } = setup();
    expect(look).toHaveAccessibleDescription('Ready');
    rerender(
      <MobileControls
        {...props}
        weaponState={{ ammunition: 9, isReloading: false, isCoolingDown: true }}
      />,
    );
    expect(look).toHaveAccessibleDescription('Wait');
    rerender(<MobileControls {...props} weaponState={{ ammunition: 0, isReloading: false }} />);
    expect(look).toHaveAccessibleDescription('Empty');
    rerender(<MobileControls {...props} weaponState={{ ammunition: 0, isReloading: true }} />);
    expect(look).toHaveAccessibleDescription('Reloading');
  });

  it('moves the joystick knob without a React update', () => {
    const input = createTouchInputState();
    const onRender = vi.fn();
    render(
      <Profiler id="mobile-controls" onRender={onRender}>
        <MobileControls weaponState={INITIAL_WEAPON_STATE} input={input} onPause={vi.fn()} />
      </Profiler>,
    );
    const movement = screen.getByTestId('mobile-movement');
    mockBounds(movement);
    expect(onRender).toHaveBeenCalledOnce();

    fireEvent.pointerDown(movement, contact);
    fireEvent.pointerMove(movement, { ...contact, clientX: 84 });
    expect(onRender).toHaveBeenCalledOnce();
    expect(movement).toHaveStyle('--stick-x: 34px; --stick-y: 0px');

    fireEvent.pointerUp(movement, {
      button: 0,
      clientX: 84,
      clientY: 50,
      pointerId: 1,
    });
    expect(onRender).toHaveBeenCalledOnce();
    expect(movement.style.getPropertyValue('--stick-x')).toBe('');
    expect(movement.style.getPropertyValue('--stick-y')).toBe('');
  });

  it('keeps Jump and Pause independent and clears held and pending input on unmount', () => {
    const input = createTouchInputState();
    const onPause = vi.fn();
    const action = vi.fn();
    input.subscribeAction('trigger', action);
    input.subscribeAction('reload', action);
    const { unmount } = render(
      <MobileControls weaponState={INITIAL_WEAPON_STATE} input={input} onPause={onPause} />,
    );
    const movement = screen.getByTestId('mobile-movement');
    const look = screen.getByTestId('mobile-look-zone');
    expect(look).toHaveAccessibleDescription('Loading');
    mockBounds(movement);
    const jump = screen.getByRole('button', { name: 'Jump' });
    fireEvent.pointerDown(jump, second);
    fireEvent.pointerUp(look, second);
    expect(input.hasJumpRequest()).toBe(true);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Pause' }), contact);
    expect(input.hasJumpRequest()).toBe(false);
    expect(onPause).toHaveBeenCalledOnce();
    expect(input.consumeLook()).toEqual([0, 0]);
    fireEvent.pointerDown(movement, contact);
    fireEvent.pointerMove(movement, { ...contact, clientX: 84 });
    fireEvent.pointerDown(look, second);
    fireEvent.pointerDown(jump, { ...contact, pointerId: 3 });
    expect(input.movement()[0]).toBeCloseTo(1);
    expect(input.hasJumpRequest()).toBe(true);
    unmount();
    expect(action).not.toHaveBeenCalled();
    expect(input.movement()).toEqual([0, 0]);
    expect(input.hasJumpRequest()).toBe(false);
  });
});
