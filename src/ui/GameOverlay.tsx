import { useState } from 'react';
import { initialBoss, type BossStatus } from '../game/cisternBoss';
import { APP_VERSION } from '../game/constants';
import type { EncounterCountdown } from '../game/encounter';
import {
  DEATH_SEQUENCE_MS,
  PLAYER_MAX_HEALTH,
  healthBandFor,
  type PlayerLifeState,
} from '../game/playerHealth';
import { MAGAZINE_CAPACITY, type WeaponState } from '../game/shooting';
import { ARENA_TARGETS } from '../game/targets';
import type { Stage } from '../game/store';
import { TRAINING_ZOMBIE_SPAWNS } from '../game/zombie';
import { InvertYSetting } from './Menu';
import { DamageFeedback } from './DamageFeedback';
import { TOUCH_CONTROLS } from './touchControls';

export function HealthModule({
  damageRevision,
  health,
}: {
  damageRevision: number;
  health: number;
}) {
  const healthBand = healthBandFor(health);
  const displayHealth = Math.round(Math.max(0, Math.min(PLAYER_MAX_HEALTH, health)));

  return (
    <div className={`hud-health hud-health--${healthBand}`} data-testid="health-module">
      <span className="hud-health-label">Health</span>
      <strong className="hud-health-value">{displayHealth}</strong>
      <span className="hud-health-track">
        <span className="hud-health-fill" style={{ width: `${displayHealth}%` }} />
      </span>
      {damageRevision > 0 && (
        <i
          key={damageRevision}
          className="hud-health-damage"
          data-testid="health-damage-pulse"
        />
      )}
    </div>
  );
}

export function BossBar({ boss }: { boss: BossStatus }) {
  const { health, windup, released, hit } = boss;
  const dead = health === 0;
  const message = dead
    ? released
      ? 'Gate clear'
      : 'Shoot the yellow switch'
    : windup
      ? 'Dodge!'
      : hit === 'head'
        ? 'Headshot!'
        : released
          ? 'On the loose'
          : 'Yellow switch opens gate';
  return (
    <section aria-label="Boss" className={windup ? 'boss-bar is-winding-up' : 'boss-bar'}>
      <div>
        <strong>The Dredger</strong>
        <span role="status">{message}</span>
      </div>
      <div
        className="boss-track"
        role="meter"
        aria-label="The Dredger"
        aria-valuemin={0}
        aria-valuemax={initialBoss.health}
        aria-valuenow={health}
      >
        <i style={{ width: (health / initialBoss.health) * 100 + '%' }} />
      </div>
    </section>
  );
}

export function GameHud({
  boss,
  inLevel = false,
  hitRevision = 0,
  damageRevision,
  emptyFirePulse,
  encounterCountdown,
  health,
  lifeState,
  playing,
  targetsCleared = null,
  touchControls = false,
  weaponState,
}: {
  damageRevision: number;
  emptyFirePulse: number;
  encounterCountdown: EncounterCountdown;
  health: number;
  lifeState: PlayerLifeState;
  inLevel?: boolean;
  boss?: BossStatus;
  hitRevision?: number;
  playing: boolean;
  targetsCleared?: number | null;
  touchControls?: boolean;
  weaponState: WeaponState;
}) {
  // The room HUD remounts on resume. Only animate new hits.
  const [initialHits] = useState({ damageRevision, hitRevision });
  const playerAlive = lifeState === 'alive';

  return (
    <>
      {boss && playing && playerAlive && <BossBar boss={boss} />}
      {(playing || lifeState === 'dying') && (
        <DamageFeedback health={health} inLevel={inLevel} />
      )}
      <div className={playerAlive ? 'hud' : 'hud is-player-down'} aria-hidden="true">
        {(!touchControls || playing) && (
          <div className="crosshair">
            <i />
            <i />
            {inLevel && hitRevision > initialHits.hitRevision && (
              <b key={hitRevision} className="hit-confirmation" />
            )}
          </div>
        )}
        <span>BOOMSTICK // {inLevel ? 'CISTERN' : `v${APP_VERSION}`}</span>
        <HealthModule
          damageRevision={
            inLevel && damageRevision === initialHits.damageRevision ? 0 : damageRevision
          }
          health={health}
        />
        <span className={weaponState.isReloading ? 'hud-ammo is-reloading' : 'hud-ammo'}>
          {weaponState.ammunition} / {MAGAZINE_CAPACITY}
        </span>
        {weaponState.ammunition === 0 && !weaponState.isReloading && (
          <span key={emptyFirePulse} className="hud-reload-reminder">
            {touchControls ? 'Lift or tap stick to reload' : 'R to Reload'}
          </span>
        )}
        <span className="hud-hint">
          {touchControls
            ? playing
              ? 'Pause control at top right'
              : 'Enter Arena for touch controls'
            : playing
              ? 'Escape to pause'
              : 'Enter Arena for mouse look'}
        </span>
      </div>
      {playing && playerAlive && targetsCleared !== null && (
        <div
          className="training-objective"
          role="status"
          aria-label={touchControls ? 'Shoot all targets to begin zombie practice' : undefined}
        >
          <span>
            {touchControls ? 'Clear targets' : 'Shoot all targets to begin zombie practice'}
          </span>
          <strong>
            {targetsCleared} / {ARENA_TARGETS.length}
            {!touchControls && ' cleared'}
          </strong>
        </div>
      )}
      {encounterCountdown !== null && (
        <div
          key={encounterCountdown}
          className={
            encounterCountdown === 'waiting'
              ? 'encounter-countdown encounter-countdown--waiting'
              : 'encounter-countdown'
          }
          role="status"
          aria-live="assertive"
          aria-label={
            encounterCountdown === 'waiting'
              ? undefined
              : `Zombie encounter begins in ${encounterCountdown}`
          }
        >
          {encounterCountdown === 'waiting'
            ? 'Preparing zombie encounter…'
            : encounterCountdown}
        </div>
      )}
    </>
  );
}

export function DefeatOverlay({
  inRoom = false,
  lifeState,
  onRetry,
  onMainMenu,
}: {
  lifeState: PlayerLifeState;
  inRoom?: boolean;
  onRetry: () => void;
  onMainMenu: () => void;
}) {
  if (lifeState === 'alive') return null;

  if (lifeState === 'dying') {
    return (
      <div
        className="death-layer is-dying"
        data-testid="death-fade"
        style={{ animationDuration: `${DEATH_SEQUENCE_MS}ms` }}
        aria-hidden
      />
    );
  }

  return (
    <div
      className="death-layer is-dead"
      role="dialog"
      aria-modal="true"
      aria-labelledby="defeat-title"
    >
      <section className="defeat-panel">
        <p className="eyebrow">{inRoom ? 'The Dredger wins' : 'Back to boot camp'}</p>
        <h2 id="defeat-title">{inRoom ? 'Fish food.' : 'You Went Down'}</h2>
        <p className="defeat-message">
          {inRoom ? 'Shoot first. Open the gate later.' : 'Stand up. Load in. Try again.'}
        </p>
        <button className="button button-primary" autoFocus onClick={onRetry}>
          {inRoom ? 'Retry Level 1' : 'Retry'}
        </button>
        <button className="button" onClick={onMainMenu}>
          Return to Main Menu
        </button>
      </section>
    </div>
  );
}

export function EntryPrompt({
  error,
  touchControls,
  onEnter,
}: {
  error: string | null;
  touchControls: boolean;
  onEnter: () => void;
}) {
  const controls = touchControls
    ? TOUCH_CONTROLS
    : [
        ['WASD', 'Move'],
        ['Mouse', 'Look'],
        ['Space', 'Jump'],
        ['Escape', 'Pause'],
        ['R', 'Reload'],
      ];

  return (
    <section className="entry-prompt" aria-labelledby="entry-title">
      <p id="entry-title">Lock and load.</p>
      <span className="entry-instruction">
        {touchControls
          ? 'Drag on the right to aim. Lift or tap to fire at the crosshair.'
          : 'Click to capture the mouse and begin.'}
      </span>
      <button className="button button-primary" onClick={onEnter}>
        Enter Arena
      </button>
      <dl className="entry-controls" aria-label="Arena controls">
        {controls.map(([input, action]) => (
          <div key={input}>
            <dt>{input}</dt>
            <dd>{action}</dd>
          </div>
        ))}
      </dl>
      {error && <span className="entry-error">{error}</span>}
    </section>
  );
}

export function PauseMenu({
  stage,
  invertY,
  onInvertYChange,
  sound,
  onSoundChange,
  error,
  onResume,
  onRestart,
  onMainMenu,
}: {
  error: string | null;
  stage: Stage;
  invertY: boolean;
  onInvertYChange: (value: boolean) => void;
  sound: boolean;
  onSoundChange: (value: boolean) => void;
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
}) {
  return (
    <div className="pause-layer" role="dialog" aria-modal="true" aria-labelledby="pause-title">
      <section className="pause-panel">
        <p className="eyebrow">Intermission</p>
        <h2 id="pause-title">Catch your breath.</h2>
        <div className="pause-settings" role="group" aria-label="Controls">
          <InvertYSetting invertY={invertY} onInvertYChange={onInvertYChange} />
          <label className="setting-toggle">
            <input
              type="checkbox"
              checked={sound}
              onChange={(event) => onSoundChange(event.target.checked)}
            />
            <span>Sound</span>
          </label>
        </div>
        <button className="button button-primary" autoFocus onClick={onResume}>
          Resume
        </button>
        {stage !== 'loading' && (
          <button className="button" onClick={onRestart}>
            Restart
          </button>
        )}
        <button className="button" onClick={onMainMenu}>
          Return to Main Menu
        </button>
        {error && <p className="pause-error">{error}</p>}
      </section>
    </div>
  );
}

export function TrainingComplete({
  onBegin,
  onRestart,
}: {
  onBegin: () => void;
  onRestart: () => void;
}) {
  return (
    <div
      className="completion-layer"
      role="dialog"
      aria-modal="true"
      aria-labelledby="completion-title"
      aria-describedby="completion-question"
    >
      <section className="completion-panel">
        <p id="completion-title" className="eyebrow">
          Training Complete
        </p>
        <p className="completion-counts">
          {ARENA_TARGETS.length} targets cleared · {TRAINING_ZOMBIE_SPAWNS.length} zombies down
        </p>
        <h2 id="completion-question">Still got shells?</h2>
        <p className="level-name">Level 1 · The Cistern</p>
        <button className="button button-primary" autoFocus onClick={onBegin}>
          Take the plunge
        </button>
        <button className="button" onClick={onRestart}>
          Restart Training
        </button>
      </section>
    </div>
  );
}

export function LevelComplete({
  onRestart,
  onReplay,
  onMainMenu,
}: {
  onRestart: () => void;
  onReplay: () => void;
  onMainMenu: () => void;
}) {
  return (
    <div
      className="completion-layer"
      role="dialog"
      aria-modal="true"
      aria-labelledby="victory-title"
    >
      <section className="completion-panel">
        <p className="eyebrow">Level 1 · The Cistern</p>
        <h2 id="victory-title">Consider him sunk.</h2>
        <p className="level-name">More coming soon</p>
        <button className="button button-primary" autoFocus onClick={onRestart}>
          Restart Room
        </button>
        <button className="button" onClick={onReplay}>
          Replay Intro
        </button>
        <button className="button" onClick={onMainMenu}>
          Return to Main Menu
        </button>
      </section>
    </div>
  );
}
