import { initialBoss } from './game/cisternBoss';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createEncounterState,
  encounterCountdownValue,
  type EncounterState,
} from './game/encounter';
import { createTouchInputState } from './game/input';
import { DEATH_SEQUENCE_MS } from './game/playerHealth';
import { readInvertYSetting, writeInvertYSetting } from './game/settings';
import { INITIAL_WEAPON_STATE, type WeaponState } from './game/shooting';
import { canPlayerAct, useAppStore } from './game/store';
import { EffectAudioContext } from './scene/AudioContext';
import { EffectAudio } from './scene/effectAudio';
import { GameViewport } from './scene/GameViewport';
import { reportRuntimeDiagnostics } from './scene/runtimeDiagnostics';
import {
  DefeatOverlay,
  EntryPrompt,
  GameHud,
  PauseMenu,
  TrainingComplete,
  LevelComplete,
} from './ui/GameOverlay';
import { About, Controls, MainMenu } from './ui/Menu';
import { MobileControls } from './ui/MobileControls';
import { useTouchControls } from './ui/useTouchControls';

export function App() {
  const [effectAudio] = useState(() => new EffectAudio());
  const arenaCanvas = useRef<HTMLCanvasElement | null>(null);
  const pendingLock = useRef(false);
  const [invertY, setInvertY] = useState(readInvertYSetting);
  const [weaponState, setWeaponState] = useState<WeaponState>(INITIAL_WEAPON_STATE);
  const [boss, setBoss] = useState(initialBoss);
  const [hitRevision, setHitRevision] = useState(0);
  const onLevelHit = useCallback(() => setHitRevision((n) => n + 1), []);
  const [emptyFirePulse, setEmptyFirePulse] = useState(0);
  const [encounterState, setEncounterState] = useState<EncounterState>(createEncounterState);
  const [touchInput] = useState(createTouchInputState);
  const touchControls = useTouchControls();
  const {
    phase,
    stage,
    controlMode,
    hasPointerLock,
    pointerLockError,
    runId,
    health,
    lifeState,
    damageRevision,
    startGame,
    showAbout,
    showControls,
    showMainMenu,
    preparePointerLockRequest,
    beginTouchPlay,
    pauseTouchPlay,
    completeTraining,
    beginLevelOne,
    enterRoom,
    pause,
    applyDamage,
    finishDying,
    restart,
    handlePointerLockChange,
    handlePointerLockError,
  } = useAppStore();
  const [sound, setSound] = useState(true);
  const inLevel = stage !== 'training';
  const inRoom = stage === 'room';
  const gameplayActive = canPlayerAct({ phase, controlMode, hasPointerLock, lifeState });

  useEffect(() => {
    effectAudio.setEnabled(gameplayActive && sound);
    if (phase === 'main-menu') effectAudio.close();
  }, [effectAudio, gameplayActive, phase, sound]);

  const pauseSession = useCallback(() => {
    pendingLock.current = false;
    pause();
    touchInput.clear();
    if (document.pointerLockElement === arenaCanvas.current) document.exitPointerLock?.();
  }, [pause, touchInput]);

  useEffect(() => {
    const suspend = () => {
      effectAudio.suspend();
      const current = useAppStore.getState();
      if (current.stage !== 'training' || current.controlMode === 'desktop') pauseSession();
    };
    const resume = () => {
      if (document.visibilityState === 'visible' && canPlayerAct(useAppStore.getState())) {
        effectAudio.resumeActive();
      }
    };
    const visibility = () => {
      if (document.visibilityState !== 'visible') suspend();
      else resume();
    };
    window.addEventListener('blur', suspend);
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('blur', suspend);
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', visibility);
      effectAudio.close();
    };
  }, [effectAudio, pauseSession]);

  useEffect(() => {
    if (!gameplayActive) return;
    const activate = () => {
      if (document.visibilityState === 'visible') effectAudio.activate();
    };
    window.addEventListener('pointerdown', activate, true);
    window.addEventListener('keydown', activate, true);
    return () => {
      window.removeEventListener('pointerdown', activate, true);
      window.removeEventListener('keydown', activate, true);
    };
  }, [effectAudio, gameplayActive]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const state = useAppStore.getState();
      if (event.repeat || state.phase !== 'playing') return;
      if (event.code === 'Escape') {
        event.preventDefault();
        pauseSession();
      } else if (event.code === 'Space' && state.stage === 'intro') {
        event.preventDefault();
        enterRoom();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enterRoom, pauseSession]);

  const lockFailed = useCallback(() => {
    pendingLock.current = false;
    handlePointerLockError();
  }, [handlePointerLockError]);

  useEffect(() => {
    const syncPointerLock = () => {
      const locked =
        !!arenaCanvas.current && document.pointerLockElement === arenaCanvas.current;
      const state = useAppStore.getState();
      if (
        locked &&
        (state.controlMode === 'touch' ||
          state.phase === 'training-complete' ||
          state.phase === 'level-complete' ||
          state.stage === 'failed' ||
          (state.stage !== 'training' && !state.hasPointerLock && !pendingLock.current))
      ) {
        document.exitPointerLock?.();
        return;
      }
      if (locked) pendingLock.current = false;
      handlePointerLockChange(locked);
    };
    document.addEventListener('pointerlockchange', syncPointerLock);
    document.addEventListener('pointerlockerror', lockFailed);
    return () => {
      document.removeEventListener('pointerlockchange', syncPointerLock);
      document.removeEventListener('pointerlockerror', lockFailed);
    };
  }, [handlePointerLockChange, lockFailed]);

  useEffect(() => {
    reportRuntimeDiagnostics({ phase, pointerLock: hasPointerLock });
  }, [hasPointerLock, phase]);

  useEffect(() => {
    if (!gameplayActive) touchInput.clear();
  }, [gameplayActive, touchInput]);

  useEffect(() => {
    if (controlMode === 'touch' && !touchControls) pauseTouchPlay();
  }, [controlMode, pauseTouchPlay, touchControls]);

  useEffect(() => () => touchInput.clear(), [touchInput]);

  useEffect(() => {
    if (lifeState === 'alive' && stage !== 'failed' && phase !== 'level-complete') return;
    pendingLock.current = false;
    if (document.pointerLockElement === arenaCanvas.current) document.exitPointerLock?.();
    if (lifeState !== 'dying') return;
    const deathSequenceTimer = window.setTimeout(finishDying, DEATH_SEQUENCE_MS);
    return () => window.clearTimeout(deathSequenceTimer);
  }, [finishDying, lifeState, stage, phase]);

  const setArenaCanvas = useCallback((canvas: HTMLCanvasElement | null) => {
    arenaCanvas.current = canvas;
  }, []);

  const reinforceReloadReminder = useCallback(() => {
    setEmptyFirePulse((pulse) => pulse + 1);
  }, []);

  const updateEncounterState = useCallback(
    (state: EncounterState) => {
      setEncounterState(state);
      if (state.phase !== 'complete') return;
      completeTraining();
      if (document.pointerLockElement === arenaCanvas.current) document.exitPointerLock?.();
    },
    [completeTraining],
  );

  const requestArenaLock = useCallback(() => {
    pendingLock.current = true;
    preparePointerLockRequest();
    const canvas = arenaCanvas.current;
    if (!canvas?.requestPointerLock) {
      lockFailed();
      return;
    }
    try {
      const lockRequest = canvas.requestPointerLock();
      if (lockRequest) void lockRequest.catch(lockFailed);
    } catch {
      lockFailed();
    }
  }, [lockFailed, preparePointerLockRequest]);

  const enterOrResumeArena = useCallback(() => {
    effectAudio.activate();
    touchInput.clear();
    if (touchControls) {
      beginTouchPlay();
      return;
    }
    requestArenaLock();
  }, [beginTouchPlay, effectAudio, requestArenaLock, touchControls, touchInput]);

  const resetAndResume = (action: 'restart' | 'begin' | 'replay') => {
    effectAudio.stopAll();
    setEncounterState(createEncounterState());
    setWeaponState(INITIAL_WEAPON_STATE);
    setEmptyFirePulse(0);
    setHitRevision(0);
    setBoss(initialBoss);
    if (action === 'begin') beginLevelOne();
    else restart(action === 'replay');
    enterOrResumeArena();
  };

  const restartAndResume = () => resetAndResume('restart');

  const startTraining = useCallback(() => {
    effectAudio.activate();
    setEncounterState(createEncounterState());
    setWeaponState(INITIAL_WEAPON_STATE);
    setEmptyFirePulse(0);
    startGame();
  }, [effectAudio, startGame]);

  const returnToMainMenu = () => {
    pendingLock.current = false;
    document.exitPointerLock?.();
    touchInput.clear();
    setEncounterState(createEncounterState());
    setWeaponState(INITIAL_WEAPON_STATE);
    setEmptyFirePulse(0);
    setSound(true);
    showMainMenu();
  };

  const updateInvertY = (value: boolean) => {
    writeInvertYSetting(value);
    setInvertY(value);
  };

  if (phase === 'about') return <About onBack={showMainMenu} />;
  if (phase === 'controls') {
    return (
      <Controls
        invertY={invertY}
        touchControls={touchControls}
        onInvertYChange={updateInvertY}
        onBack={showMainMenu}
      />
    );
  }
  if (phase === 'main-menu') {
    return <MainMenu onPlay={startTraining} onAbout={showAbout} onControls={showControls} />;
  }

  const gameShellClassName = [
    'game-shell',
    touchControls && 'has-touch-controls',
    touchControls && gameplayActive && 'touch-gameplay-active',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <main className={gameShellClassName}>
      <EffectAudioContext.Provider value={effectAudio}>
        <GameViewport
          onLevelHit={onLevelHit}
          onBossChange={setBoss}
          stage={stage}
          active={gameplayActive}
          invertY={invertY}
          playerLifeState={lifeState}
          runId={runId}
          onCanvasReady={setArenaCanvas}
          onEncounterStateChange={updateEncounterState}
          onEmptyFire={reinforceReloadReminder}
          onPlayerDamage={applyDamage}
          onWeaponStateChange={setWeaponState}
          touchInput={touchInput}
          touchControls={touchControls}
        />
      </EffectAudioContext.Provider>
      {(!inLevel || (inRoom && (gameplayActive || lifeState === 'dying'))) &&
        phase !== 'training-complete' &&
        phase !== 'defeated' && (
          <GameHud
            hitRevision={hitRevision}
            boss={inRoom ? boss : undefined}
            inLevel={inLevel}
            damageRevision={damageRevision}
            emptyFirePulse={emptyFirePulse}
            encounterCountdown={encounterCountdownValue(encounterState)}
            health={health}
            lifeState={lifeState}
            playing={gameplayActive}
            targetsCleared={
              !inLevel && encounterState.phase === 'training'
                ? encounterState.targetsCleared
                : null
            }
            touchControls={touchControls}
            weaponState={weaponState}
          />
        )}
      {stage === 'loading' && phase !== 'paused' && (
        <div className="level-loading" role="status">
          <span>Level 1 · The Cistern</span>Mind the drop…
        </div>
      )}
      {gameplayActive && (stage === 'intro' || (stage === 'loading' && touchControls)) && (
        <div className="intro-controls">
          {touchControls ? (
            <>
              {stage === 'intro' && (
                <button className="button" onClick={enterRoom}>
                  Skip
                </button>
              )}
              <button className="button" onClick={pauseSession}>
                Pause
              </button>
            </>
          ) : (
            <span>Space to skip · Esc to pause</span>
          )}
        </div>
      )}
      {stage === 'failed' && (
        <div
          className="pause-layer"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="load-error"
        >
          <section className="pause-panel">
            <p className="eyebrow">Level 1</p>
            <h2 id="load-error">Couldn’t load the Cistern.</h2>
            <button className="button button-primary" autoFocus onClick={restartAndResume}>
              Retry
            </button>
            <button className="button" onClick={returnToMainMenu}>
              Return to Main Menu
            </button>
          </section>
        </div>
      )}
      {(!inLevel || inRoom) && touchControls && controlMode === 'touch' && gameplayActive && (
        <MobileControls
          canJump={!inLevel}
          weaponState={weaponState}
          input={touchInput}
          onPause={pauseTouchPlay}
        />
      )}
      {phase === 'arena-entry' && !inLevel && (
        <EntryPrompt
          error={pointerLockError}
          touchControls={touchControls}
          onEnter={enterOrResumeArena}
        />
      )}
      {phase === 'paused' && stage !== 'failed' && (
        <PauseMenu
          stage={stage}
          invertY={invertY}
          onInvertYChange={updateInvertY}
          sound={sound}
          onSoundChange={setSound}
          error={pointerLockError}
          onResume={enterOrResumeArena}
          onRestart={() => resetAndResume(inLevel ? 'replay' : 'restart')}
          onMainMenu={returnToMainMenu}
        />
      )}
      {phase === 'training-complete' && (
        <TrainingComplete
          onBegin={() => resetAndResume('begin')}
          onRestart={restartAndResume}
        />
      )}
      {phase === 'level-complete' && (
        <LevelComplete
          onRestart={restartAndResume}
          onReplay={() => resetAndResume('replay')}
          onMainMenu={returnToMainMenu}
        />
      )}
      <DefeatOverlay
        inRoom={inRoom}
        lifeState={lifeState}
        onRetry={restartAndResume}
        onMainMenu={returnToMainMenu}
      />
    </main>
  );
}
