import {
  useCallback,
  useEffect,
  useRef,
  useSyncExternalStore,
  type ButtonHTMLAttributes,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { TouchInputState } from '../game/input';
import type { WeaponState } from '../game/shooting';

const TAP_MAX_MS = 220;
const TAP_RADIUS_PX = 10;

type ThumbAction = 'trigger' | 'reload';

type Gesture = {
  surface: HTMLButtonElement;
  pointerId: number;
  started: number;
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

  const clear = useCallback(() => {
    const gesture = active.current;
    if (!gesture) return;
    active.current = null;
    delete gesture.surface.dataset.pressed;
    if (action === 'reload') {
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
    input.setMovement(boundedX / radius, boundedY / radius);
  };

  const track = (gesture: Gesture, event: PointerEvent) => {
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    const distance = Math.hypot(dx, dy);
    if (!gesture.dragging && distance <= TAP_RADIUS_PX) return;

    if (action === 'trigger') {
      // Absorb tap jitter once, then preserve even single-pixel corrections.
      const scale = gesture.dragging ? 1 : 1 - TAP_RADIUS_PX / distance;
      input.addLook(dx * scale, dy * scale);
      gesture.x = event.clientX;
      gesture.y = event.clientY;
    }
    gesture.dragging = true;
  };

  const finish = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const gesture = active.current;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    clear();
    if (event.type !== 'pointerup') return;
    track(gesture, event.nativeEvent);
    const elapsed = event.timeStamp - gesture.started;
    if (!gesture.dragging && elapsed >= 0 && elapsed <= TAP_MAX_MS) {
      input.requestAction(action);
    }
  };

  const handlers: ButtonHTMLAttributes<HTMLButtonElement> = {
    onPointerDown(event) {
      if (event.button !== 0 || active.current) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      event.currentTarget.dataset.pressed = 'true';
      active.current = {
        surface: event.currentTarget,
        pointerId: event.pointerId,
        started: event.timeStamp,
        x: event.clientX,
        y: event.clientY,
        dragging: false,
      };
    },
    onPointerMove(event) {
      const gesture = active.current;
      if (!gesture || event.pointerId !== gesture.pointerId) return;
      // A batched move can leave the tap radius and return before the next frame.
      for (const sample of event.nativeEvent.getCoalescedEvents?.() ?? []) {
        track(gesture, sample);
      }
      track(gesture, event.nativeEvent);
      if (action === 'reload' && gesture.dragging) {
        updateMovement(gesture.surface, event.nativeEvent);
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
  input,
  weaponState,
  onPause,
}: {
  input: TouchInputState;
  weaponState: WeaponState;
  onPause: () => void;
}) {
  const connected = useSyncExternalStore(input.subscribeConnection, input.fireConnected);
  const status = fireStatus(connected, weaponState);

  const { handlers: look, clear: clearLook } = useThumbGesture('trigger', input);
  const { handlers: movement, clear: clearMovement } = useThumbGesture('reload', input);

  const clearPointers = useCallback(() => {
    clearLook();
    clearMovement();
    input.clear();
  }, [input, clearLook, clearMovement]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible') clearPointers();
    };
    window.addEventListener('blur', clearPointers);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('blur', clearPointers);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      input.clear();
    };
  }, [clearPointers, input]);

  return (
    <div
      className="mobile-controls"
      role="group"
      aria-label="Touch gameplay controls"
      onContextMenu={(event) => event.preventDefault()}
    >
      <button
        type="button"
        className="mobile-look-zone"
        aria-label="Drag to aim, tap to fire"
        aria-description={status}
        data-status={status}
        data-testid="mobile-look-zone"
        {...look}
      >
        <span className="mobile-pad mobile-aim" aria-hidden>
          <span>Aim</span>
          <span className="mobile-status">{status}</span>
          <span className="mobile-tap">Tap to fire</span>
        </span>
      </button>
      <button
        type="button"
        className="mobile-pad mobile-movement"
        aria-label="Drag to move, tap to reload"
        data-testid="mobile-movement"
        {...movement}
      >
        <span className="mobile-movement-knob" aria-hidden />
        <span>Move</span>
        <span className="mobile-tap">Tap to reload</span>
      </button>
      <ActionButton className="mobile-jump" label="Jump" onActivate={input.requestJump} />
      <ActionButton
        className="mobile-pause"
        label="Pause"
        onActivate={() => {
          clearPointers();
          onPause();
        }}
      />
    </div>
  );
}
