import { MAX_FRAME_DELTA } from './constants';
import type { MovementInput } from './movement';

export type PressedKeys = Record<string, number>;
export type GameplayAction = 'trigger' | 'fire' | 'reload';
type GameplayActionListener = () => void;
export type LookOrientation = Readonly<{ yaw: number; pitch: number }>;

export type TouchControlCapabilities = Readonly<{
  maxTouchPoints: number;
  coarsePrimaryPointer: boolean;
}>;

export type TouchInputState = Readonly<{
  setMovement: (x: number, z: number, timeStamp?: number) => void;
  movement: () => readonly [x: number, z: number];
  addLook: (x: number, y: number) => void;
  setEdgeTurn: (turn: number) => void;
  consumeLook: (deltaSeconds?: number) => readonly [x: number, y: number];
  requestJump: () => void;
  hasJumpRequest: () => boolean;
  consumeJump: () => boolean;
  fireConnected: () => boolean;
  subscribeConnection: (listener: () => void) => () => void;
  requestAction: (action: GameplayAction) => void;
  subscribeAction: (action: GameplayAction, listener: GameplayActionListener) => () => void;
  subscribeClear: (listener: () => void) => () => void;
  clearFrameInput: (before?: number) => void;
  clear: () => void;
}>;

export const GAME_CONTROL_CODES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space'] as const;
const STICK_DEAD_ZONE = 0.12;
const BASE_TOUCH_LOOK_SENSITIVITY = 0.004;
export const MOBILE_LOOK_SENSITIVITY_MULTIPLIER = 1.8;
export const TOUCH_LOOK_SENSITIVITY =
  BASE_TOUCH_LOOK_SENSITIVITY * MOBILE_LOOK_SENSITIVITY_MULTIPLIER;
const EDGE_TURN_PX_PER_SECOND = 600;
const MOUSE_LOOK_SENSITIVITY = 0.0022;
export const MAX_LOOK_PITCH_RADIANS = 1.35;

export const supportsTouchControls = ({
  maxTouchPoints,
  coarsePrimaryPointer,
}: TouchControlCapabilities) =>
  Number.isFinite(maxTouchPoints) && maxTouchPoints > 0 && coarsePrimaryPointer;

export const createPressedKeys = (): PressedKeys => ({});

export function createTouchInputState(): TouchInputState {
  let movementTime = 0;
  let movementX = 0;
  let movementZ = 0;
  let edgeTurn = 0;
  let lookX = 0;
  let lookY = 0;
  let jumpRequested = false;
  const listeners: Record<GameplayAction, Set<GameplayActionListener>> = {
    trigger: new Set(),
    fire: new Set(),
    reload: new Set(),
  };
  const connectionListeners = new Set<() => void>();
  const clearListeners = new Set<() => void>();
  const notifyConnection = () => {
    for (const listener of connectionListeners) listener();
  };
  const clearFrameInput = (before = Infinity) => {
    if (movementTime < before) {
      movementX = 0;
      movementZ = 0;
    }
    lookX = 0;
    lookY = 0;
    jumpRequested = false;
  };

  return {
    setMovement: (x, z, timeStamp = performance.now()) => {
      movementTime = timeStamp;
      const length = Math.hypot(x, z);
      if (!Number.isFinite(length) || length <= STICK_DEAD_ZONE) {
        movementX = 0;
        movementZ = 0;
        return;
      }
      const scale = (Math.min(length, 1) - STICK_DEAD_ZONE) / (1 - STICK_DEAD_ZONE) / length;
      movementX = x * scale;
      movementZ = z * scale;
    },
    movement: () => [movementX, movementZ],
    addLook: (x, y) => {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      lookX += x;
      lookY += y;
    },
    setEdgeTurn: (turn) => {
      edgeTurn = Number.isFinite(turn) ? Math.max(-1, Math.min(1, turn)) : 0;
    },
    consumeLook: (deltaSeconds = 0) => {
      const elapsed = deltaSeconds > 0 && deltaSeconds <= MAX_FRAME_DELTA ? deltaSeconds : 0;
      const delta = [lookX + edgeTurn * EDGE_TURN_PX_PER_SECOND * elapsed, lookY] as const;
      lookX = 0;
      lookY = 0;
      return delta;
    },
    requestJump: () => {
      jumpRequested = true;
    },
    hasJumpRequest: () => jumpRequested,
    consumeJump: () => {
      const requested = jumpRequested;
      jumpRequested = false;
      return requested;
    },
    fireConnected: () => listeners.trigger.size > 0 && listeners.fire.size > 0,
    subscribeConnection: (listener) => {
      connectionListeners.add(listener);
      return () => connectionListeners.delete(listener);
    },
    requestAction: (action) => {
      for (const listener of listeners[action]) listener();
    },
    subscribeAction: (action, listener) => {
      listeners[action].add(listener);
      notifyConnection();
      return () => {
        listeners[action].delete(listener);
        notifyConnection();
      };
    },
    subscribeClear: (listener) => {
      clearListeners.add(listener);
      return () => clearListeners.delete(listener);
    },
    clearFrameInput,
    clear: () => {
      edgeTurn = 0;
      clearFrameInput();
      for (const listener of clearListeners) listener();
    },
  };
}

export const pressKey = (
  pressed: PressedKeys,
  code: string,
  enabled: boolean,
  timeStamp = performance.now(),
) => {
  if (enabled && GAME_CONTROL_CODES.includes(code as (typeof GAME_CONTROL_CODES)[number])) {
    pressed[code] = timeStamp;
  }
};

export const releaseKey = (pressed: PressedKeys, code: string) => {
  delete pressed[code];
};

export const clearPressedKeys = (pressed: PressedKeys, before = Infinity) => {
  for (const code of Object.keys(pressed)) if (pressed[code] < before) delete pressed[code];
};

export const movementInput = (pressed: PressedKeys): MovementInput => ({
  forward: pressed.KeyW !== undefined,
  backward: pressed.KeyS !== undefined,
  left: pressed.KeyA !== undefined,
  right: pressed.KeyD !== undefined,
});

export const isGameControl = (code: string) =>
  GAME_CONTROL_CODES.includes(code as (typeof GAME_CONTROL_CODES)[number]);

export const mouseLookDelta = (movementX: number, movementY: number, invertY: boolean) => ({
  yaw: -movementX * MOUSE_LOOK_SENSITIVITY,
  pitch: (invertY ? 1 : -1) * movementY * MOUSE_LOOK_SENSITIVITY,
});

export const touchLookDelta = (movementX: number, movementY: number, invertY: boolean) => ({
  yaw: -movementX * TOUCH_LOOK_SENSITIVITY,
  pitch: (invertY ? 1 : -1) * movementY * TOUCH_LOOK_SENSITIVITY,
});

export function consumeTouchLookOrientation(
  input: TouchInputState,
  currentYaw: number,
  currentPitch: number,
  invertY: boolean,
  deltaSeconds = 0,
): LookOrientation {
  const [movementX, movementY] = input.consumeLook(deltaSeconds);
  const delta = touchLookDelta(movementX, movementY, invertY);
  return {
    yaw: currentYaw + delta.yaw,
    pitch: clampLookPitch(currentPitch + delta.pitch),
  };
}

export const clampLookPitch = (pitch: number) =>
  Math.max(-MAX_LOOK_PITCH_RADIANS, Math.min(MAX_LOOK_PITCH_RADIANS, pitch));
