# Boomstick

> A modern browser-based first-person shooter built with React Three Fiber, Rapier, and TypeScript.

<p align="center">
  <a href="https://jlm429.github.io/boomstick/">
    <img src="docs/images/new_landing_page.png" alt="Boomstick" width="900">
  </a>
</p>

<p align="center">
  <a href="https://jlm429.github.io/boomstick/"><strong>🎮 Play Boomstick</strong></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/React-19-61DAFB?logo=react" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript" />
  <img src="https://img.shields.io/badge/React%20Three%20Fiber-3D-orange" />
  <img src="https://img.shields.io/badge/Rapier-Physics-success" />
</p>

---

## Overview

Boomstick is an original single-player FPS prototype that explores what modern browser games can look and feel like.

Built with React, React Three Fiber, and Rapier Physics, the project combines responsive first-person movement, lightweight combat, and a modern web application architecture into a fast-loading browser experience.

Boomstick is an exploration of AI-assisted software engineering.

---

## Play Online

**https://jlm429.github.io/boomstick/**

No installation required. Open the link and enter the arena.

---

## Features

- Modern browser-based first-person shooter
- React Three Fiber rendering
- Rapier physics
- Responsive WASD movement and mouse look
- Responsive mobile-browser movement, look, fire, jump, reload, and pause controls
- Doom-inspired shotgun combat
- Hitscan weapon with recoil and reload mechanics
- Target training followed by a five-zombie encounter
- Level 1 opens with a five-second descent into the Cistern and a boss fight against the Dredger
- Shotgun, reload, empty-trigger, and impact sound effects
- Breakable dynamic lighting and atmospheric arena
- Shambling zombies with aggressive reaches, directional hit reactions, and damage-scaled blood spray
- Worn arena and weapon surfaces and brief muzzle and spark effects
- Pause menu, HUD, and accessibility features
- GitHub Actions validation and GitHub Pages deployment

---

## Built With

- React 19
- TypeScript
- Vite
- Three.js
- React Three Fiber
- Rapier Physics
- Zustand
- Vitest
- ESLint
- Prettier

---

## Getting Started

Clone the repository:

```bash
git clone https://github.com/jlm429/boomstick.git
cd boomstick
```

Install dependencies:

```bash
npm install
```

Run the development server:

```bash
npm run dev
```

Build for production:

```bash
npm run build
```

---

## Quality Checks

```bash
npm test
npm run lint
npm run typecheck
npm run format:check
npm run build
```

---

## Project Documentation

Additional documentation can be found in the `docs` directory.

- Architecture
- [Controls and objectives](docs/controls.md)
- Development Guide
- Deployment Guide

---

## Roadmap

After training, choose **Take the plunge** to enter the first room of Level 1. See [Controls and objectives](docs/controls.md) for the boss fight.

Planned improvements include:

- Additional arenas
- Additional enemies and behaviors
- Improved combat effects
- Expanded sound and music
- Enhanced weapon animations
- Expanded gameplay systems

---

## License

The source code uses the MIT License. See [Cistern media credits](public/cistern/NOTICE.txt) for third-party assets and [texture sources](public/cistern/sources.json) for the CC0 maps.
