import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setupEffectAudio } from './scene/effectAudio.test-support';
import { EffectAudio } from './scene/effectAudio';
import { App } from './App';
import { DEATH_SEQUENCE_MS } from './game/playerHealth';
import { useAppStore } from './game/store';

vi.mock('./scene/GameViewport', () => ({
  GameViewport: ({
    active,
    invertY,
    playerLifeState,
    runId,
    onCanvasReady,
    onEncounterStateChange,
    onPlayerDamage,
    onWeaponStateChange,
    touchControls,
  }: {
    active: boolean;
    invertY: boolean;
    playerLifeState: 'alive' | 'dying' | 'dead';
    runId: number;
    onCanvasReady: (canvas: HTMLCanvasElement | null) => void;
    onEncounterStateChange: (state: {
      phase: 'training' | 'countdown' | 'zombie' | 'complete';
      elapsedSeconds?: number;
    }) => void;
    onPlayerDamage: (damage: number) => void;
    onWeaponStateChange: (state: { ammunition: number; isReloading: boolean }) => void;
    touchControls: boolean;
  }) => (
    <>
      <canvas
        data-active={active}
        data-invert-y={invertY}
        data-life-state={playerLifeState}
        data-run-id={runId}
        data-touch-controls={touchControls}
        data-testid="game-viewport"
        ref={onCanvasReady}
      />
      <button data-testid="damage-player" hidden onClick={() => onPlayerDamage(5)} />
      <button
        data-testid="complete-training"
        hidden
        onClick={() => onEncounterStateChange({ phase: 'countdown', elapsedSeconds: 0 })}
      />
      <button
        data-testid="start-zombie"
        hidden
        onClick={() => onEncounterStateChange({ phase: 'zombie' })}
      />
      <button
        data-testid="remove-zombie"
        hidden
        onClick={() => onEncounterStateChange({ phase: 'complete' })}
      />
      <button
        data-testid="empty-weapon"
        hidden
        onClick={() => onWeaponStateChange({ ammunition: 0, isReloading: false })}
      />
    </>
  ),
}));

function setPointerLockElement(element: Element | null) {
  Object.defineProperty(document, 'pointerLockElement', {
    configurable: true,
    value: element,
  });
  fireEvent(document, new Event('pointerlockchange'));
}

function setTouchControls(enabled: boolean) {
  Object.defineProperty(navigator, 'maxTouchPoints', {
    configurable: true,
    value: enabled ? 5 : 0,
  });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn((query: string) => ({
      matches: enabled && query === '(pointer: coarse)',
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

describe('App navigation', () => {
  const requestPointerLock = vi.fn<() => Promise<void>>(() => Promise.resolve());
  let browserAudio: ReturnType<typeof setupEffectAudio>;

  beforeEach(() => {
    browserAudio = setupEffectAudio();
    vi.stubGlobal(
      'AudioContext',
      vi.fn(function () {
        return browserAudio.context;
      }),
    );
    vi.stubGlobal('fetch', browserAudio.fetchAsset);
    useAppStore.setState({
      phase: 'main-menu',
      stage: 'training',
      controlMode: null,
      hasPointerLock: false,
      pointerLockError: null,
      runId: 0,
      health: 100,
      lifeState: 'alive',
      damageRevision: 0,
    });
    Object.defineProperty(HTMLCanvasElement.prototype, 'requestPointerLock', {
      configurable: true,
      value: requestPointerLock,
    });
    Object.defineProperty(document, 'exitPointerLock', {
      configurable: true,
      value: vi.fn(() => setPointerLockElement(null)),
    });
    Object.defineProperty(document, 'pointerLockElement', {
      configurable: true,
      value: null,
    });
    requestPointerLock.mockClear();
    setTouchControls(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const backgroundAndReturn = (path: 'focus' | 'visibility') => {
    if (path === 'focus') {
      fireEvent(window, new Event('blur'));
      return () => fireEvent(window, new Event('focus'));
    }
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    visibility.mockReturnValue('hidden');
    fireEvent(document, new Event('visibilitychange'));
    return () => {
      visibility.mockReturnValue('visible');
      fireEvent(document, new Event('visibilitychange'));
    };
  };

  it.each(['focus', 'visibility'] as const)(
    'recovers active touch audio after %s return without replaying stale bites',
    async (path) => {
      setTouchControls(true);
      const enabled = vi.spyOn(EffectAudio.prototype, 'setEnabled');
      render(<App />);
      fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
      fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
      await vi.waitFor(() =>
        expect(browserAudio.context.decodeAudioData).toHaveBeenCalledTimes(6),
      );
      const audio = enabled.mock.contexts[0];
      if (!(audio instanceof EffectAudio)) throw new Error('Expected an EffectAudio owner');
      const owner = new Map();
      audio.play(owner, 'bite');
      expect(browserAudio.sources).toHaveLength(1);
      const foreground = backgroundAndReturn(path);
      expect(browserAudio.context.state).toBe('suspended');
      if (path === 'visibility') {
        fireEvent(window, new Event('focus'));
        expect(browserAudio.context.state).toBe('suspended');
      }
      expect(browserAudio.sources[0].stop).toHaveBeenCalledOnce();
      audio.play(owner, 'bite');
      foreground();
      expect(browserAudio.context.state).toBe('running');
      expect(useAppStore.getState().phase).toBe('playing');
      expect(browserAudio.sources).toHaveLength(1);
      audio.play(owner, 'bite');
      expect(browserAudio.sources).toHaveLength(2);
      expect(AudioContext).toHaveBeenCalledOnce();

      const retryForeground = backgroundAndReturn(path);
      browserAudio.context.resume.mockRejectedValueOnce(new Error('Gesture required'));
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      retryForeground();
      await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
      expect(browserAudio.context.state).toBe('suspended');
      audio.play(owner, 'bite');
      fireEvent.pointerDown(window);
      expect(browserAudio.context.state).toBe('running');
      expect(browserAudio.sources).toHaveLength(2);
      audio.play(owner, 'bite');
      expect(browserAudio.sources).toHaveLength(3);
      expect(AudioContext).toHaveBeenCalledOnce();
    },
  );

  it.each(['focus', 'visibility'] as const)(
    'does not create audio on %s return before a gesture',
    (path) => {
      setTouchControls(true);
      useAppStore.setState({ phase: 'playing', controlMode: 'touch' });
      render(<App />);
      backgroundAndReturn(path)();
      expect(AudioContext).not.toHaveBeenCalled();
    },
  );

  it.each(['focus', 'visibility'] as const)(
    'does not resume inactive sessions on %s return',
    (path) => {
      setTouchControls(true);
      render(<App />);
      fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
      fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
      for (const phase of [
        'paused',
        'arena-entry',
        'dying',
        'defeated',
        'training-complete',
        'about',
        'controls',
        'main-menu',
      ] as const) {
        const foreground = backgroundAndReturn(path);
        act(() => useAppStore.setState({ phase }));
        const resumes = browserAudio.context.resume.mock.calls.length;
        foreground();
        expect(browserAudio.context.resume).toHaveBeenCalledTimes(resumes);
        expect(AudioContext).toHaveBeenCalledOnce();
      }
    },
  );

  it('activates audio from entry/resume gestures, clears pause/restart voices, and closes on menu/unmount', () => {
    setTouchControls(true);
    const activate = vi.spyOn(EffectAudio.prototype, 'activate');
    const stop = vi.spyOn(EffectAudio.prototype, 'stopAll');
    const close = vi.spyOn(EffectAudio.prototype, 'close');
    const suspend = vi.spyOn(EffectAudio.prototype, 'suspend');
    const { unmount } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    expect(activate).toHaveBeenCalledTimes(2);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Pause' }), { button: 0 });
    const pausedStops = stop.mock.calls.length;
    expect(useAppStore.getState().phase).toBe('paused');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(activate).toHaveBeenCalledTimes(4);
    fireEvent(window, new Event('blur'));
    expect(suspend).toHaveBeenCalledOnce();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Pause' }), { button: 0 });
    const previousRunId = useAppStore.getState().runId;
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));
    expect(stop.mock.calls.length).toBeGreaterThan(pausedStops);
    expect(useAppStore.getState().runId).toBe(previousRunId + 1);
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Pause' }), { button: 0 });
    fireEvent.click(screen.getByRole('button', { name: 'Return to Main Menu' }));
    const menuCloses = close.mock.calls.length;
    expect(menuCloses).toBeGreaterThan(1);
    unmount();
    expect(close).toHaveBeenCalledTimes(menuCloses + 1);
  });

  it('navigates menu to About and back', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'About' }));
    expect(screen.getByRole('dialog', { name: 'About' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('heading', { name: 'BOOMSTICK' })).toBeInTheDocument();
  });

  it('updates and persists the vertical mouse-look setting before entering the arena', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Controls' }));
    expect(screen.getByText('R')).toBeInTheDocument();
    expect(screen.getByText('Reload')).toBeInTheDocument();
    const checkbox = screen.getByRole('checkbox', { name: 'Invert Y' });
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    expect(localStorage.getItem('boomstick.invert-y')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    expect(screen.getByTestId('game-viewport')).toHaveAttribute('data-invert-y', 'true');
  });

  it('moves from menu to the complete arena entry step', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    expect(screen.getByText('Click to capture the mouse and begin.')).toBeInTheDocument();
    expect(screen.getByText('WASD')).toBeInTheDocument();
    expect(screen.getByText('Mouse')).toBeInTheDocument();
    expect(screen.getByText('Space')).toBeInTheDocument();
    expect(screen.getByText('Escape')).toBeInTheDocument();
    expect(screen.getByText('R')).toBeInTheDocument();
    expect(screen.getByTestId('game-viewport')).toHaveAttribute('data-active', 'false');
    expect(screen.getByTestId('game-viewport')).toHaveAttribute('data-touch-controls', 'false');
  });

  it('enters desktop play through both visible buttons and the authoritative pointer-lock event', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Enter Arena' }));

    expect(useAppStore.getState()).toMatchObject({
      phase: 'arena-entry',
      controlMode: null,
      hasPointerLock: false,
    });
    const canvas = screen.getByTestId('game-viewport');
    await user.click(screen.getByRole('button', { name: 'Enter Arena' }));

    expect(requestPointerLock).toHaveBeenCalledOnce();
    expect(canvas).toHaveAttribute('data-active', 'false');
    expect(
      screen.queryByRole('group', { name: 'Touch gameplay controls' }),
    ).not.toBeInTheDocument();

    act(() => setPointerLockElement(canvas));

    expect(canvas).toHaveAttribute('data-active', 'true');
    expect(useAppStore.getState()).toMatchObject({
      phase: 'playing',
      controlMode: 'desktop',
      hasPointerLock: true,
    });
  });

  it('uses explicit touch play without pointer lock and cleans up pause and restart', () => {
    setTouchControls(true);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    const canvas = screen.getByTestId('game-viewport');
    const gameShell = canvas.closest('main');
    expect(
      screen.getByText('Drag on the right to aim. Lift or tap to fire at the crosshair.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Lift or tap right')).toBeInTheDocument();
    expect(screen.getByText('Lift or tap stick')).toBeInTheDocument();
    expect(gameShell).toHaveClass('has-touch-controls');
    expect(gameShell).not.toHaveClass('touch-gameplay-active');

    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));

    expect(requestPointerLock).not.toHaveBeenCalled();
    expect(canvas).toHaveAttribute('data-active', 'true');
    expect(canvas).toHaveAttribute('data-touch-controls', 'true');
    expect(gameShell).toHaveClass('touch-gameplay-active');
    expect(screen.getByRole('group', { name: 'Touch gameplay controls' })).toBeInTheDocument();
    expect(useAppStore.getState()).toMatchObject({
      phase: 'playing',
      controlMode: 'touch',
      hasPointerLock: false,
    });

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Pause' }), {
      button: 0,
      pointerId: 1,
    });
    expect(screen.getByRole('dialog', { name: 'Catch your breath.' })).toBeInTheDocument();
    expect(canvas).toHaveAttribute('data-active', 'false');
    expect(gameShell).not.toHaveClass('touch-gameplay-active');
    expect(
      screen.queryByRole('group', { name: 'Touch gameplay controls' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));
    expect(canvas).toHaveAttribute('data-run-id', '2');
    expect(canvas).toHaveAttribute('data-active', 'true');
    expect(gameShell).toHaveClass('touch-gameplay-active');
    expect(screen.getByRole('group', { name: 'Touch gameplay controls' })).toBeInTheDocument();
    expect(requestPointerLock).not.toHaveBeenCalled();
  });

  it('keeps one mobile HUD and control layer across combat, cancellation, pause, resize, and restart', () => {
    setTouchControls(true);
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    const canvas = screen.getByTestId('game-viewport');
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    const look = screen.getByTestId('mobile-look-zone');

    fireEvent.click(screen.getByTestId('complete-training'));
    fireEvent.click(screen.getByTestId('start-zombie'));
    fireEvent.click(screen.getByTestId('damage-player'));
    fireEvent.click(screen.getByTestId('empty-weapon'));
    expect(screen.getByText('Lift or tap stick to reload')).toBeInTheDocument();
    fireEvent.pointerDown(look, { button: 0, clientX: 240, clientY: 120, pointerId: 7 });
    fireEvent.pointerCancel(look, { clientX: 240, clientY: 120, pointerId: 7 });
    fireEvent(window, new Event('resize'));

    expect(screen.getByTestId('health-module')).toHaveTextContent('95');
    expect(screen.getByText('0 / 10')).toBeInTheDocument();
    expect(container.querySelectorAll('.hud')).toHaveLength(1);
    expect(container.querySelectorAll('.mobile-controls')).toHaveLength(1);
    expect(container.querySelectorAll('canvas')).toHaveLength(1);

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Pause' }), {
      button: 0,
      pointerId: 8,
    });
    expect(container.querySelectorAll('.hud')).toHaveLength(1);
    expect(container.querySelectorAll('.mobile-controls')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(container.querySelectorAll('.hud')).toHaveLength(1);
    expect(container.querySelectorAll('.mobile-controls')).toHaveLength(1);

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Pause' }), {
      button: 0,
      pointerId: 9,
    });
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));

    expect(canvas).toHaveAttribute('data-run-id', '2');
    expect(screen.getByTestId('health-module')).toHaveTextContent('100');
    expect(screen.getByText('10 / 10')).toBeInTheDocument();
    expect(container.querySelectorAll('.hud')).toHaveLength(1);
    expect(container.querySelectorAll('.mobile-controls')).toHaveLength(1);
    expect(container.querySelectorAll('canvas')).toHaveLength(1);
  });

  it('pauses on pointer-lock loss and resumes only after an explicit click and new lock', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    const canvas = screen.getByTestId('game-viewport');
    act(() => setPointerLockElement(canvas));
    act(() => setPointerLockElement(null));
    expect(screen.getByRole('dialog', { name: 'Catch your breath.' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    expect(requestPointerLock).toHaveBeenCalledOnce();
    expect(screen.getByRole('dialog', { name: 'Catch your breath.' })).toBeInTheDocument();
    expect(canvas).toHaveAttribute('data-active', 'false');
    act(() => setPointerLockElement(canvas));
    expect(canvas).toHaveAttribute('data-active', 'true');
  });

  it('uses Escape to release lock and pause through the authoritative lock event', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    const canvas = screen.getByTestId('game-viewport');
    act(() => setPointerLockElement(canvas));
    fireEvent.keyDown(window, { code: 'Escape' });
    expect(document.exitPointerLock).toHaveBeenCalledOnce();
    expect(screen.getByRole('dialog', { name: 'Catch your breath.' })).toBeInTheDocument();
  });

  it('restarts at a new spawn run and requests lock from the restart click', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    const canvas = screen.getByTestId('game-viewport');
    act(() => setPointerLockElement(canvas));
    act(() => setPointerLockElement(null));
    expect(canvas).toHaveAttribute('data-run-id', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));
    expect(canvas).toHaveAttribute('data-run-id', '2');
    expect(requestPointerLock).toHaveBeenCalledOnce();
  });

  it('clears the countdown and remounts a fresh encounter on Restart', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    const canvas = screen.getByTestId('game-viewport');
    act(() => setPointerLockElement(canvas));
    fireEvent.click(screen.getByTestId('complete-training'));
    expect(
      screen.getByRole('status', { name: 'Zombie encounter begins in 3' }),
    ).toBeInTheDocument();

    act(() => setPointerLockElement(null));
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(canvas).toHaveAttribute('data-run-id', '2');
  });

  it('shows completion only after zombie removal, pauses play, and hides the HUD', () => {
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    const canvas = screen.getByTestId('game-viewport');
    act(() => setPointerLockElement(canvas));

    fireEvent.click(screen.getByTestId('start-zombie'));
    expect(screen.queryByRole('dialog', { name: 'Training Complete' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('remove-zombie'));
    expect(screen.getByRole('dialog', { name: 'Training Complete' })).toBeInTheDocument();
    expect(screen.queryByText('You have completed training.')).not.toBeInTheDocument();
    expect(screen.getByText('Still got shells?')).toBeInTheDocument();
    expect(canvas).toHaveAttribute('data-active', 'false');
    expect(container.querySelector('.hud')).not.toBeInTheDocument();
    expect(document.exitPointerLock).toHaveBeenCalledOnce();
    expect(useAppStore.getState()).toMatchObject({
      phase: 'training-complete',
      hasPointerLock: false,
    });
  });

  it('keeps the Canvas through Begin, pause, invert, skip, and keyboard restart', async () => {
    const user = userEvent.setup();
    render(<App />);
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    click('Enter Arena');
    const canvas = screen.getByTestId('game-viewport');
    setPointerLockElement(canvas);
    fireEvent.click(screen.getByTestId('empty-weapon'));
    fireEvent.click(screen.getByTestId('damage-player'));
    fireEvent.keyDown(window, { code: 'Escape' });
    const invert = screen.getByRole('checkbox', { name: 'Invert Y' });
    fireEvent.click(invert);
    const setting = String((invert as HTMLInputElement).checked);
    expect(localStorage.getItem('boomstick.invert-y')).toBe(setting);
    click('Resume');
    setPointerLockElement(canvas);
    expect(canvas).toHaveAttribute('data-invert-y', setting);
    expect(screen.getByText('0 / 10')).toBeVisible();
    fireEvent.click(screen.getByTestId('remove-zombie'));
    click('Take the plunge');
    expect(requestPointerLock).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId('game-viewport')).toBe(canvas);
    expect(useAppStore.getState()).toMatchObject({
      stage: 'loading',
      hasPointerLock: false,
      health: 100,
    });
    expect(screen.queryByRole('button', { name: 'Enter Arena' })).toBeNull();
    setPointerLockElement(canvas);
    act(() => useAppStore.getState().levelReady());
    expect(screen.getByText(/Space to skip/)).toBeVisible();
    expect(screen.queryByText('10 / 10')).toBeNull();
    fireEvent(window, new Event('blur'));
    expect(document.pointerLockElement).toBeNull();
    fireEvent.keyDown(window, { code: 'Space' });
    expect(useAppStore.getState().stage).toBe('intro');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Invert Y' }));
    click('Resume');
    setPointerLockElement(canvas);
    fireEvent.keyDown(window, { code: 'Space' });
    expect(canvas).toHaveAttribute('data-invert-y', String(setting !== 'true'));
    expect(screen.getByText('10 / 10')).toBeVisible();
    expect(useAppStore.getState()).toMatchObject({
      stage: 'room',
      runId: 2,
      hasPointerLock: true,
    });
    setPointerLockElement(null);
    expect(screen.queryByRole('button', { name: /replay intro|restart room/i })).toBeNull();
    expect(screen.getByRole('button', { name: 'Resume' })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: 'Restart' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(requestPointerLock).toHaveBeenCalledTimes(4);
    setPointerLockElement(canvas);
    expect(useAppStore.getState()).toMatchObject({
      stage: 'intro',
      runId: 3,
      hasPointerLock: true,
    });
    setPointerLockElement(null);
    click('Return to Main Menu');
    click('Enter Arena');
    expect(useAppStore.getState().stage).toBe('training');
  });

  it('allows a denied capture and then a failed load to be retried from explicit clicks', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    const canvas = screen.getByTestId('game-viewport');
    setPointerLockElement(canvas);
    fireEvent.click(screen.getByTestId('remove-zombie'));
    requestPointerLock.mockImplementationOnce(() => {
      throw new Error('denied');
    });
    fireEvent.click(screen.getByRole('button', { name: 'Take the plunge' }));
    expect(screen.getByText(/not granted/)).toBeVisible();
    setPointerLockElement(canvas);
    expect(document.pointerLockElement).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    setPointerLockElement(canvas);
    act(() => useAppStore.getState().failLevel());
    expect(document.pointerLockElement).toBeNull();
    expect(screen.getByRole('alertdialog')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(requestPointerLock).toHaveBeenCalledTimes(3);
    setPointerLockElement(canvas);
    expect(useAppStore.getState()).toMatchObject({ stage: 'loading', hasPointerLock: true });
  });

  it('lets touch players pause, resume and leave a pending level load', () => {
    setTouchControls(true);
    render(<App />);
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    click('Enter Arena');
    click('Enter Arena');
    fireEvent.click(screen.getByTestId('remove-zombie'));
    click('Take the plunge');
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull();
    click('Pause');
    expect(useAppStore.getState()).toMatchObject({ phase: 'paused', stage: 'loading' });
    click('Resume');
    act(() => useAppStore.getState().failLevel());
    click('Retry');
    click('Pause');
    click('Return to Main Menu');
    expect(screen.queryByTestId('game-viewport')).toBeNull();
    act(() => useAppStore.getState().levelReady());
    expect(useAppStore.getState()).toMatchObject({ phase: 'main-menu', stage: 'training' });
    expect(requestPointerLock).not.toHaveBeenCalled();
  });

  it('uses the touch session throughout the descent and room without acquiring lock', () => {
    setTouchControls(true);
    render(<App />);
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    click('Enter Arena');
    click('Enter Arena');
    fireEvent.click(screen.getByTestId('remove-zombie'));
    click('Take the plunge');
    act(() => useAppStore.getState().levelReady());
    click('Pause');
    click('Resume');
    click('Skip');
    expect(screen.queryByRole('button', { name: 'Jump' })).toBeNull();
    expect(screen.getByTestId('mobile-look-zone')).toBeVisible();
    act(() => useAppStore.getState().applyDamage(35));
    fireEvent.click(screen.getByTestId('empty-weapon'));
    click('Pause');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sound' }));
    click('Restart');
    expect(useAppStore.getState()).toMatchObject({ stage: 'intro', health: 100, runId: 3 });
    click('Pause');
    expect(screen.getByRole('checkbox', { name: 'Sound' })).not.toBeChecked();
    expect(screen.queryByRole('button', { name: /restart intro|replay intro/i })).toBeNull();
    click('Restart');
    expect(useAppStore.getState()).toMatchObject({ stage: 'intro', runId: 4 });
    click('Skip');
    expect(screen.getByText('10 / 10')).toBeVisible();
    expect(screen.queryByText('−35 Health')).toBeNull();
    expect(useAppStore.getState()).toMatchObject({
      stage: 'room',
      controlMode: 'touch',
      hasPointerLock: false,
    });
    expect(requestPointerLock).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    'ends the room and resets the room or replays the descent (touch %s)',
    (touch) => {
      setTouchControls(touch);
      render(<App />);
      const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
      click('Enter Arena');
      const canvas = screen.getByTestId('game-viewport');
      const activate = (name: string) => {
        click(name);
        if (!touch) setPointerLockElement(canvas);
      };
      activate('Enter Arena');
      fireEvent.click(screen.getByTestId('remove-zombie'));
      activate('Take the plunge');
      act(() => useAppStore.getState().levelReady());
      act(() => useAppStore.getState().completeLevel());
      expect(useAppStore.getState().phase).toBe('playing');
      act(() => useAppStore.getState().enterRoom());
      fireEvent.keyDown(window, { code: 'Escape' });
      act(() => useAppStore.getState().completeLevel());
      expect(useAppStore.getState().phase).toBe('paused');
      activate('Resume');
      fireEvent.click(screen.getByTestId('empty-weapon'));
      act(() => useAppStore.getState().completeLevel());
      expect(document.pointerLockElement).toBeNull();
      expect(screen.getByRole('dialog', { name: 'Consider him sunk.' })).toBeVisible();
      expect(screen.queryByText('0 / 10')).toBeNull();
      expect(useAppStore.getState()).toMatchObject({
        phase: 'level-complete',
        controlMode: null,
        hasPointerLock: false,
      });
      activate('Restart Room');
      expect(screen.getByText('10 / 10')).toBeVisible();
      expect(useAppStore.getState()).toMatchObject({
        phase: 'playing',
        stage: 'room',
        runId: 3,
      });
      act(() => useAppStore.getState().completeLevel());
      activate('Replay Intro');
      expect(useAppStore.getState()).toMatchObject({
        phase: 'playing',
        stage: 'intro',
        runId: 4,
      });
      act(() => useAppStore.getState().enterRoom());
      act(() => useAppStore.getState().completeLevel());
      click('Return to Main Menu');
      expect(useAppStore.getState()).toMatchObject({ phase: 'main-menu', stage: 'training' });
      if (touch) expect(requestPointerLock).not.toHaveBeenCalled();
    },
  );

  it('retries the boss from the room after lethal damage and clears controls during defeat', () => {
    vi.useFakeTimers();
    setTouchControls(true);
    render(<App />);
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    click('Enter Arena');
    click('Enter Arena');
    fireEvent.click(screen.getByTestId('remove-zombie'));
    click('Take the plunge');
    act(() => useAppStore.getState().levelReady());
    click('Skip');
    expect(screen.getByRole('meter', { name: 'The Dredger' })).toHaveAttribute(
      'aria-valuenow',
      '120',
    );
    fireEvent.click(screen.getByTestId('empty-weapon'));
    const hit = () => act(() => useAppStore.getState().applyDamage(35));
    hit();
    expect(
      screen.getByRole('status', { name: 'You lost 35 health. 65 remaining.' }),
    ).toHaveTextContent('−35 Health');
    expect(screen.getByRole('meter', { name: 'The Dredger' })).toHaveAttribute(
      'aria-valuenow',
      '120',
    );
    click('Pause');
    click('Resume');
    expect(screen.queryByText('−35 Health')).toBeNull();
    expect(screen.queryByTestId('health-damage-pulse')).toBeNull();
    hit();
    expect(screen.getByText('−35 Health')).toBeVisible();
    act(() => vi.advanceTimersByTime(900));
    expect(screen.queryByText('−35 Health')).toBeNull();
    hit();
    expect(screen.getByText('−30 Health')).toBeVisible();
    expect(screen.getByTestId('death-fade')).toBeInTheDocument();
    expect(screen.queryByTestId('mobile-look-zone')).toBeNull();
    act(() => vi.advanceTimersByTime(DEATH_SEQUENCE_MS));
    expect(screen.getByRole('dialog', { name: 'Fish food.' })).toBeVisible();
    click('Retry Level 1');
    expect(useAppStore.getState()).toMatchObject({
      stage: 'room',
      phase: 'playing',
      lifeState: 'alive',
      health: 100,
      runId: 3,
    });
    expect(screen.getByText('10 / 10')).toBeVisible();
    expect(screen.getByRole('meter', { name: 'The Dredger' })).toHaveAttribute(
      'aria-valuenow',
      '120',
    );
    expect(requestPointerLock).not.toHaveBeenCalled();
  });

  it('restarts the completed encounter from a fully fresh training run', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    const canvas = screen.getByTestId('game-viewport');
    act(() => setPointerLockElement(canvas));
    fireEvent.click(screen.getByTestId('complete-training'));
    fireEvent.click(screen.getByTestId('empty-weapon'));
    fireEvent.click(screen.getByTestId('start-zombie'));
    fireEvent.click(screen.getByTestId('remove-zombie'));

    fireEvent.click(screen.getByRole('button', { name: 'Restart Training' }));

    expect(screen.queryByRole('dialog', { name: 'Training Complete' })).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('10 / 10')).toBeInTheDocument();
    expect(canvas).toHaveAttribute('data-run-id', '2');
    expect(canvas).toHaveAttribute('data-active', 'false');
    expect(requestPointerLock).toHaveBeenCalledOnce();

    act(() => setPointerLockElement(canvas));
    expect(canvas).toHaveAttribute('data-active', 'true');
    expect(useAppStore.getState().phase).toBe('playing');
  });

  it('returns to the main menu without stale play state', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    const canvas = screen.getByTestId('game-viewport');
    act(() => setPointerLockElement(canvas));
    act(() => setPointerLockElement(null));
    fireEvent.click(screen.getByRole('button', { name: 'Return to Main Menu' }));
    expect(screen.getByRole('heading', { name: 'BOOMSTICK' })).toBeInTheDocument();
    expect(useAppStore.getState()).toMatchObject({
      phase: 'main-menu',
      hasPointerLock: false,
    });
  });

  it('blends only accepted hits and clears transient directions on pause and restart', () => {
    vi.useFakeTimers();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    const canvas = screen.getByTestId('game-viewport');
    act(() => setPointerLockElement(canvas));
    const layer = (side: string) => document.querySelector(`[data-hit="${side}"]`);
    const hit = useAppStore.getState().applyDamage;
    const right = { front: 0, right: 1 };
    act(() => hit(0, right));
    expect(layer('dim')).not.toHaveAttribute('style');
    act(() => {
      hit(5, right);
      hit(5, { front: -1, right: 0 });
    });
    expect(layer('right')).toHaveStyle({ opacity: 1 });
    expect(layer('rear')).toHaveStyle({ opacity: 1 });
    expect(layer('front')).not.toHaveAttribute('style');
    act(() => {
      vi.advanceTimersByTime(100);
    });
    act(() => hit(5, right));
    act(() => {
      vi.advanceTimersByTime(80);
    });
    expect(layer('rear')).not.toHaveAttribute('style');
    expect(layer('right')).toHaveStyle({ opacity: 1 });
    act(() => setPointerLockElement(null));
    expect(layer('dim')).toBeNull();
    act(() => setPointerLockElement(canvas));
    expect(layer('dim')).not.toHaveAttribute('style');
    act(() => hit(60, right));
    expect(document.querySelector('.health-border')).toHaveStyle({ opacity: 0.5 });
    act(() => hit(15, right));
    expect(document.querySelector('.health-border')).toHaveStyle({ opacity: 0.8 });
    act(() => setPointerLockElement(null));
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));
    expect(useAppStore.getState().damageDirection).toBeUndefined();
    act(() => setPointerLockElement(canvas));
    expect(layer('right')).not.toHaveAttribute('style');
    expect(document.querySelector('.health-border')).toHaveStyle({ opacity: 0 });
  });

  it('lets a stronger side cue keep fading through a nearly frontal hit', () => {
    vi.useFakeTimers();
    const { container } = render(
      <>
        <style>{'[data-hit] { opacity: 0 }'}</style>
        <App />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    act(() => setPointerLockElement(screen.getByTestId('game-viewport')));
    const hit = useAppStore.getState().applyDamage;
    const right = container.querySelector('[data-hit="right"]');
    act(() => hit(5, { front: 0.475, right: 0.88 }));
    expect(right).toHaveStyle({ opacity: 0.88 });
    act(() => vi.advanceTimersByTime(170));
    expect(right).not.toHaveAttribute('style');
    const fade = container.querySelector('style')!;
    fade.textContent = '[data-hit="right"] { opacity: 0.82 }';
    act(() => hit(5, { front: 1, right: 0.02 }));
    expect(right).toHaveStyle({ opacity: 0.82 });
    expect(container.querySelector('[data-hit="front"]')).toHaveStyle({ opacity: 1 });
    act(() => hit(5, { front: 0, right: 1 }));
    expect(right).toHaveStyle({ opacity: 1 });
  });

  it('shows critical health only at five or lower and clears it on restart', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    const canvas = screen.getByTestId('game-viewport');
    act(() => setPointerLockElement(canvas));

    act(() => useAppStore.getState().applyDamage(94));
    expect(screen.queryByTestId('critical-health-effect')).not.toBeInTheDocument();
    act(() => useAppStore.getState().applyDamage(1));
    expect(screen.getByTestId('critical-health-effect')).toBeInTheDocument();

    act(() => setPointerLockElement(null));
    fireEvent.click(screen.getByRole('button', { name: 'Restart' }));
    expect(screen.queryByTestId('critical-health-effect')).not.toBeInTheDocument();
    expect(screen.getByTestId('health-module')).toHaveTextContent('100');
    expect(useAppStore.getState()).toMatchObject({ health: 100, lifeState: 'alive' });
  });

  it('disables gameplay during death, reaches defeat, and retries cleanly', () => {
    vi.useFakeTimers();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Enter Arena' }));
    const canvas = screen.getByTestId('game-viewport');
    act(() => setPointerLockElement(canvas));

    const hit = useAppStore.getState().applyDamage;
    act(() => hit(90));
    act(() => {
      hit(5, { front: 1, right: 0 });
      hit(5, { front: 0, right: -1 });
    });
    expect(canvas).toHaveAttribute('data-active', 'false');
    expect(canvas).toHaveAttribute('data-life-state', 'dying');
    expect(screen.getByTestId('death-fade')).toBeInTheDocument();
    expect(screen.queryByTestId('critical-health-effect')).not.toBeInTheDocument();

    expect(document.querySelector('.health-border')).not.toBeVisible();
    const cues = ['dim', 'front', 'left'].map((side) =>
      document.querySelector(`[data-hit="${side}"]`),
    );
    for (const cue of cues) expect(cue).toHaveStyle({ opacity: 1 });
    act(() => vi.advanceTimersByTime(150));
    for (const cue of cues) expect(cue).not.toHaveAttribute('style');
    act(() => vi.advanceTimersByTime(DEATH_SEQUENCE_MS - 150));
    expect(document.querySelector('[data-hit]')).toBeNull();
    expect(screen.getByRole('dialog', { name: 'You Went Down' })).toBeInTheDocument();
    expect(canvas).toHaveAttribute('data-life-state', 'dead');

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(screen.queryByRole('dialog', { name: 'You Went Down' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('death-fade')).not.toBeInTheDocument();
    expect(screen.queryByTestId('health-damage-pulse')).not.toBeInTheDocument();
    expect(canvas).toHaveAttribute('data-life-state', 'alive');
    expect(canvas).toHaveAttribute('data-run-id', '2');
    expect(useAppStore.getState()).toMatchObject({
      health: 100,
      lifeState: 'alive',
      damageRevision: 0,
      phase: 'arena-entry',
    });
  });

  it('preserves the landing identity and concise controls', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'BOOMSTICK' })).toBeInTheDocument();
    expect(screen.getByText('by Pew Pew Labs')).toBeInTheDocument();
    expect(
      screen.queryByText('Built for modern browsers. Inspired by the classics.'),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'About' })).not.toBeInTheDocument();
  });
});
