import { type ReactNode } from 'react';
import landingPageArtwork from '../../docs/images/new_landing_page.png';
import { TOUCH_CONTROLS } from './touchControls';

export function Frame({ children }: { children: ReactNode }) {
  return (
    <main className="screen-shell">
      <img className="landing-artwork" src={landingPageArtwork} alt="" aria-hidden="true" />
      {children}
    </main>
  );
}

export function MainMenu({
  onPlay,
  onAbout,
  onControls,
}: {
  onPlay: () => void;
  onAbout: () => void;
  onControls: () => void;
}) {
  return (
    <Frame>
      <section className="menu-panel" aria-labelledby="boomstick-title">
        <p className="eyebrow">by Pew Pew Labs</p>
        <h1 id="boomstick-title">BOOMSTICK</h1>
        <nav className="menu-actions" aria-label="Main navigation">
          <button className="button button-primary" onClick={onPlay}>
            Enter Arena
          </button>
          <button className="button" onClick={onAbout}>
            About
          </button>
          <button className="button" onClick={onControls}>
            Controls
          </button>
        </nav>
      </section>
    </Frame>
  );
}

export function InvertYSetting({
  invertY,
  onInvertYChange,
}: {
  invertY: boolean;
  onInvertYChange: (invertY: boolean) => void;
}) {
  return (
    <label className="setting-toggle">
      <input
        type="checkbox"
        checked={invertY}
        onChange={(event) => onInvertYChange(event.target.checked)}
      />
      <span>Invert Y</span>
    </label>
  );
}

export function Controls({
  invertY,
  touchControls,
  onInvertYChange,
  onBack,
}: {
  invertY: boolean;
  touchControls: boolean;
  onInvertYChange: (invertY: boolean) => void;
  onBack: () => void;
}) {
  const controls = touchControls
    ? TOUCH_CONTROLS
    : [
        ['WASD', 'Move'],
        ['Mouse', 'Look'],
        ['Left click', 'Fire'],
        ['R', 'Reload'],
        ['Space', 'Jump'],
        ['Escape', 'Pause'],
      ];

  return (
    <Frame>
      <section className="menu-panel about-panel" aria-labelledby="controls-title">
        <p className="eyebrow">Settings</p>
        <h1 id="controls-title">Controls</h1>
        <dl className="controls-list">
          {controls.map(([input, action]) => (
            <div key={input}>
              <dt>{input}</dt>
              <dd>{action}</dd>
            </div>
          ))}
        </dl>
        <InvertYSetting invertY={invertY} onInvertYChange={onInvertYChange} />
        <p className="setting-copy">
          {touchControls ? 'Reverse vertical drag look.' : 'Reverse vertical mouse look.'} This
          setting is saved in this browser.
        </p>
        <button className="button" onClick={onBack}>
          Back
        </button>
      </section>
    </Frame>
  );
}

export function About({ onBack }: { onBack: () => void }) {
  return (
    <Frame>
      <section
        className="menu-panel about-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-title"
      >
        <h1 id="about-title">About</h1>
        <p>Four targets. Five zombies. One very bad idea at the bottom of a well.</p>
        <p>
          Boomstick is a single-player browser shooter built with React, WebGL and Rapier.
          Finish training to take on the Dredger in the Cistern.
        </p>
        <button className="button" onClick={onBack}>
          Close
        </button>
      </section>
    </Frame>
  );
}
