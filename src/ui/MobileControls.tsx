import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { GameplayAction, TouchInputState } from '../game/input';
import type { WeaponState } from '../game/shooting';

const LOOK_DEAD_ZONE_PX = 2;

type LookGesture = {
  pointerId: number;
  startX: number;
  startY: number;
  appliedX: number;
  appliedY: number;
};

function fireStatus(connected: boolean, weapon: WeaponState) {
  if (!connected) return 'Loading';
  if (weapon.isReloading) return 'Reloading';
  if (weapon.ammunition === 0) return 'Empty';
  return weapon.isCoolingDown ? 'Wait' : 'Ready';
}

function insideFire(event: ReactPointerEvent<HTMLButtonElement>) {
  const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
  return (
    width > 0 &&
    height > 0 &&
    Math.hypot(event.clientX - left - width / 2, event.clientY - top - height / 2) <=
      Math.min(width, height) / 2
  );
}

function ActionButton({
  action,
  className,
  label,
  onActivate,
}: {
  action?: GameplayAction;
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
      data-action={action}
      onClick={(event) => {
        if (event.detail === 0) onActivate();
      }}
      onPointerDown={activateFromPointer}
    >
      {label}
    </button>
  );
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
  const movementPointer = useRef<number | null>(null);
  const movementKnob = useRef<HTMLSpanElement | null>(null);
  const firePointer = useRef<number | null>(null);
  const [pressed, setPressed] = useState(false);
  const connected = useSyncExternalStore(input.subscribeConnection, input.fireConnected);
  const status = fireStatus(connected, weaponState);
  const lookGesture = useRef<LookGesture | null>(null);

  const positionMovementKnob = (x: number, y: number) => {
    movementKnob.current?.style.setProperty('--stick-x', `${x}px`);
    movementKnob.current?.style.setProperty('--stick-y', `${y}px`);
  };

  const clearPointers = useCallback(() => {
    movementPointer.current = null;
    firePointer.current = null;
    setPressed(false);
    lookGesture.current = null;
    movementKnob.current?.style.setProperty('--stick-x', '0px');
    movementKnob.current?.style.setProperty('--stick-y', '0px');
    input.clear();
  }, [input]);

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

  const updateMovement = (event: ReactPointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const radius = Math.max(1, Math.min(bounds.width, bounds.height) * 0.34);
    const x = event.clientX - (bounds.left + bounds.width / 2);
    const y = event.clientY - (bounds.top + bounds.height / 2);
    const length = Math.hypot(x, y);
    const scale = length > radius ? radius / length : 1;
    const boundedX = x * scale;
    const boundedY = y * scale;
    positionMovementKnob(boundedX, boundedY);
    input.setMovement(boundedX / radius, boundedY / radius);
  };

  const startMovement = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || movementPointer.current !== null) return;
    event.preventDefault();
    event.stopPropagation();
    movementPointer.current = event.pointerId;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    updateMovement(event);
  };

  const moveMovement = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (movementPointer.current !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    updateMovement(event);
  };

  const endMovement = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (movementPointer.current !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    movementPointer.current = null;
    positionMovementKnob(0, 0);
    input.setMovement(0, 0);
  };

  const startLook = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    if (lookGesture.current) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    lookGesture.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      appliedX: 0,
      appliedY: 0,
    };
  };

  const updateLook = (event: ReactPointerEvent<HTMLDivElement>) => {
    const gesture = lookGesture.current;
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    event.preventDefault();
    const dx = event.clientX - gesture.startX;
    const dy = event.clientY - gesture.startY;
    const length = Math.hypot(dx, dy);
    // Subtract the initial slack so crossing the threshold never adds a jump.
    const scale = length > LOOK_DEAD_ZONE_PX ? 1 - LOOK_DEAD_ZONE_PX / length : 0;
    const x = dx * scale;
    const y = dy * scale;
    input.addLook(x - gesture.appliedX, y - gesture.appliedY);
    gesture.appliedX = x;
    gesture.appliedY = y;
  };

  const endLook = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (lookGesture.current?.pointerId !== event.pointerId) return;
    if (event.type === 'pointerup') updateLook(event);
    lookGesture.current = null;
  };

  const startFire = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.button !== 0 || firePointer.current !== null || !insideFire(event)) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    firePointer.current = event.pointerId;
    setPressed(true);
  };

  const endFire = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (firePointer.current !== event.pointerId) return;
    firePointer.current = null;
    setPressed(false);
    if (event.type === 'pointerup' && insideFire(event)) input.requestAction('trigger');
  };

  return (
    <div
      className="mobile-controls"
      role="group"
      aria-label="Touch gameplay controls"
      onContextMenu={(event) => event.preventDefault()}
    >
      <div
        className="mobile-look-zone"
        role="group"
        aria-label="Drag to aim"
        data-testid="mobile-look-zone"
        onLostPointerCapture={endLook}
        onPointerCancel={endLook}
        onPointerDown={startLook}
        onPointerMove={updateLook}
        onPointerUp={endLook}
      />
      <div
        className="mobile-movement"
        role="group"
        aria-label="Movement stick"
        data-testid="mobile-movement"
        onLostPointerCapture={(event) => {
          endMovement(event);
        }}
        onPointerCancel={endMovement}
        onPointerDown={startMovement}
        onPointerMove={moveMovement}
        onPointerUp={endMovement}
      >
        <span className="mobile-movement-ring" aria-hidden />
        <span ref={movementKnob} className="mobile-movement-knob" aria-hidden />
      </div>
      <div className="mobile-actions" role="group" aria-label="Weapon and movement actions">
        <button
          type="button"
          className="mobile-action mobile-fire"
          aria-label="Fire"
          aria-description={status}
          data-status={status}
          data-pressed={pressed}
          onPointerDown={startFire}
          onPointerMove={(event) => {
            if (firePointer.current === event.pointerId) setPressed(insideFire(event));
          }}
          onPointerUp={endFire}
          onPointerCancel={endFire}
          onLostPointerCapture={endFire}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && event.repeat) event.preventDefault();
          }}
          onClick={(event) => {
            // Keyboard and assistive activation have no associated pointer press.
            if (
              event.detail === 0 &&
              !('pointerType' in event.nativeEvent && event.nativeEvent.pointerType) &&
              firePointer.current === null
            )
              input.requestAction('trigger');
          }}
        >
          Fire
          <span>{status}</span>
        </button>
        <ActionButton
          action="reload"
          className="mobile-reload"
          label="Reload"
          onActivate={() => input.requestAction('reload')}
        />
        <ActionButton className="mobile-jump" label="Jump" onActivate={input.requestJump} />
      </div>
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
