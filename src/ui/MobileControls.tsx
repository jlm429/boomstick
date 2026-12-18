import {
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { TouchInputState } from '../game/input';
import { AIM_JITTER_PX, EdgeTurn, swipeGain } from '../game/touchAim';
import type { WeaponState } from '../game/shooting';

// Filter small shifts on an off-center tap without requiring a full aim drag to move.
const STICK_JITTER_PX = 3;

type ThumbAction = 'trigger' | 'reload';

type Gesture = {
  surface: HTMLButtonElement;
  pointerId: number;
  started: number;
  edge?: EdgeTurn;
  sampleTime: number;
  lastMove?: PointerEvent;
  x: number;
  y: number;
  dragging: boolean;
};

function fireStatus(connected: boolean, weapon: WeaponState) {
  if (!connected) return 'Loading';
  if (weapon.isReloading) return 'Reloading';
  if (weapon.ammunition === 0) return 'Empty';
  return weapon.isCoolingDown ? 'Wait' : 'Ready';
}

function ActionButton({
  className,
  label,
  onActivate,
}: {
  className: string;
  label: string;
  onActivate: () => void;
}) {
  const activateFromPointer = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    onActivate();
  };

  return (
    <button
      type="button"
      className={`mobile-action ${className}`}
      aria-label={label}
      onClick={(event) => {
        if (event.detail === 0) onActivate();
      }}
      onPointerDown={activateFromPointer}
    >
      {label}
    </button>
  );
}

function useThumbGesture(action: ThumbAction, input: TouchInputState) {
  const active = useRef<Gesture | null>(null);
  const seenEvents = useRef(new WeakSet<PointerEvent>());

  const clear = useCallback(() => {
    const gesture = active.current;
    if (!gesture) return;
    active.current = null;
    delete gesture.surface.dataset.pressed;
    if (action === 'trigger') input.setEdgeTurn(0);
    else {
      gesture.surface.style.removeProperty('--stick-x');
      gesture.surface.style.removeProperty('--stick-y');
      input.setMovement(0, 0);
    }
  }, [action, input]);

  const updateMovement = (surface: HTMLButtonElement, event: PointerEvent) => {
    const bounds = surface.getBoundingClientRect();
    const radius = Math.max(1, Math.min(bounds.width, bounds.height) * 0.34);
    const x = event.clientX - (bounds.left + bounds.width / 2);
    const y = event.clientY - (bounds.top + bounds.height / 2);
    const length = Math.hypot(x, y);
    const scale = length > radius ? radius / length : 1;
    const boundedX = x * scale;
    const boundedY = y * scale;
    surface.style.setProperty('--stick-x', `${boundedX}px`);
    surface.style.setProperty('--stick-y', `${boundedY}px`);
    input.setMovement(boundedX / radius, boundedY / radius, event.timeStamp);
  };

  const track = (gesture: Gesture, event: PointerEvent) => {
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    const distance = Math.hypot(dx, dy);
    const threshold = action === 'trigger' ? AIM_JITTER_PX : STICK_JITTER_PX;
    if (!gesture.dragging && distance <= threshold) return;

    if (gesture.edge) {
      // Absorb tap jitter once, then preserve even single-pixel corrections.
      const scale = gesture.dragging ? 1 : 1 - AIM_JITTER_PX / distance;
      const aim = gesture.edge.move(event.clientX, dx);
      const horizontal = aim.dx * scale;
      const gain = swipeGain(horizontal, event.timeStamp - gesture.sampleTime);
      input.addLook(horizontal * gain, dy * scale);
      input.setEdgeTurn(aim.turn);
      gesture.sampleTime = event.timeStamp;
      gesture.x = event.clientX;
      gesture.y = event.clientY;
    }
    gesture.dragging = true;
  };

  const currentGesture = (event: PointerEvent) => {
    if (seenEvents.current.has(event)) return null;
    seenEvents.current.add(event);
    const gesture = active.current;
    return gesture &&
      event.pointerId === gesture.pointerId &&
      event.timeStamp >= (gesture.lastMove?.timeStamp ?? gesture.started)
      ? gesture
      : null;
  };

  const trackMove = (gesture: Gesture, event: PointerEvent) => {
    const last = gesture.lastMove;
    if (
      last?.timeStamp === event.timeStamp &&
      last.clientX === event.clientX &&
      last.clientY === event.clientY
    ) {
      return;
    }
    gesture.lastMove = event;
    track(gesture, event);
  };

  const finish = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const gesture = currentGesture(event.nativeEvent);
    if (!gesture) return;
    if (event.type === 'pointerup' && gesture.edge) track(gesture, event.nativeEvent);
    clear();
    if (event.type === 'pointerup') input.requestAction(action);
  };

  const handlers: ButtonHTMLAttributes<HTMLButtonElement> = {
    onPointerDown(event) {
      if (seenEvents.current.has(event.nativeEvent)) return;
      seenEvents.current.add(event.nativeEvent);
      if (event.button !== 0 || active.current) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      event.currentTarget.dataset.pressed = 'true';
      const bounds = action === 'trigger' ? event.currentTarget.getBoundingClientRect() : null;
      active.current = {
        edge: bounds ? new EdgeTurn(event.clientX, bounds.left, bounds.right) : undefined,
        sampleTime: event.nativeEvent.timeStamp,
        surface: event.currentTarget,
        pointerId: event.pointerId,
        started: event.nativeEvent.timeStamp,
        x: event.clientX,
        y: event.clientY,
        dragging: false,
      };
    },
    onPointerMove({ nativeEvent }) {
      const gesture = currentGesture(nativeEvent);
      if (!gesture) return;
      const previous = gesture.lastMove;
      // A batched move can cross the jitter threshold and return before the next frame.
      for (const sample of nativeEvent.getCoalescedEvents?.() ?? []) {
        if (sample.timeStamp <= nativeEvent.timeStamp && currentGesture(sample)) {
          trackMove(gesture, sample);
        }
      }
      trackMove(gesture, nativeEvent);
      if (action === 'reload' && gesture.dragging && gesture.lastMove !== previous) {
        updateMovement(gesture.surface, nativeEvent);
      }
    },
    onPointerUp: finish,
    onPointerCancel: finish,
    onLostPointerCapture: finish,
    onKeyDown(event) {
      if (event.key === 'Enter' && event.repeat) event.preventDefault();
    },
    onClick(event) {
      // Only keyboard and assistive clicks bypass the pointer gesture.
      if (
        event.detail === 0 &&
        !('pointerType' in event.nativeEvent && event.nativeEvent.pointerType) &&
        !active.current
      ) {
        input.requestAction(action);
      }
    },
  };
  return { handlers, clear };
}

export function MobileControls({
  canJump = true,
  input,
  weaponState,
  onPause,
}: {
  input: TouchInputState;
  weaponState: WeaponState;
  canJump?: boolean;
  onPause: () => void;
}) {
  const connected = useSyncExternalStore(input.subscribeConnection, input.fireConnected);
  const status = fireStatus(connected, weaponState);
  const aim = useRef<HTMLButtonElement>(null);

  const { handlers: look, clear: clearLook } = useThumbGesture('trigger', input);
  const { handlers: movement, clear: clearMovement } = useThumbGesture('reload', input);

  useEffect(() => {
    // Cancel native long presses at touchstart. React's touch listeners are passive.
    const surface = aim.current;
    if (!surface) return;
    const preventLongPress = (event: TouchEvent) => {
      if (event.cancelable) event.preventDefault();
    };
    surface.addEventListener('touchstart', preventLongPress, { passive: false });
    return () => surface.removeEventListener('touchstart', preventLongPress);
  }, []);

  useEffect(() => {
    const unsubscribe = input.subscribeClear(() => {
      clearLook();
      clearMovement();
    });
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') input.clear();
    };
    window.addEventListener('blur', input.clear);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('blur', input.clear);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      unsubscribe();
      input.clear();
    };
  }, [input, clearLook, clearMovement]);

  return (
    <div
      className="mobile-controls"
      role="group"
      aria-label="Touch gameplay controls"
      onContextMenu={(event) => event.preventDefault()}
    >
      <button
        ref={aim}
        type="button"
        className="mobile-look-zone"
        aria-label="Drag to aim, release or tap to fire"
        aria-description={status}
        data-status={status}
        data-testid="mobile-look-zone"
        {...look}
      >
        <span className="mobile-pad mobile-aim" aria-hidden>
          <span>Aim</span>
          <span className="mobile-status">{status}</span>
          <span className="mobile-tap">Lift to fire</span>
        </span>
      </button>
      <button
        type="button"
        className="mobile-pad mobile-movement"
        aria-label="Drag to move, release or tap to reload"
        data-testid="mobile-movement"
        {...movement}
      >
        <span className="mobile-movement-knob" aria-hidden />
        <span>Move</span>
        <span className="mobile-tap">Lift to reload</span>
      </button>
      {canJump && (
        <ActionButton className="mobile-jump" label="Jump" onActivate={input.requestJump} />
      )}
      <ActionButton
        className="mobile-pause"
        label="Pause"
        onActivate={() => {
          input.clear();
          onPause();
        }}
      />
    </div>
  );
}
