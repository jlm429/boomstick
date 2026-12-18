import { bossAudio, createGateFight, type BossStatus } from '../../game/cisternBoss';
import { damageDirection, type PlayerDamageHandler } from '../../game/playerHealth';
import type { WebGLRenderer } from 'three';
import { hit, createRoomPlayer, cutIn, endTime, moveInRoom } from '../../game/cistern';
import { MAX_FRAME_DELTA } from '../../game/constants';
import {
  clampLookPitch,
  clearPressedKeys,
  consumeTouchLookOrientation,
  createPressedKeys,
  mouseLookDelta,
  movementInput,
  type TouchInputState,
} from '../../game/input';
import { movementVector } from '../../game/movement';
import {
  INITIAL_WEAPON_STATE,
  RELOAD_SECONDS,
  canFireShot,
  canFireWeapon,
  completeReload,
  consumeRound,
  startReload,
  type WeaponState,
} from '../../game/shooting';
import type { EffectAudio } from '../effectAudio';
import { loadWorld } from './assets';
import { createCisternAudio } from './audio';
import { createRecordings } from './recordings';

const inputStallSeconds = 0.25;

export async function loadCistern(
  renderer: WebGLRenderer,
  signal: AbortSignal,
  effects: EffectAudio,
  input: TouchInputState,
  onWeaponStateChange: (state: WeaponState) => void,
  onEmptyFire: () => void,
  onLevelHit: () => void,
  onBossChange: (state: BossStatus) => void,
  damagePlayer: PlayerDamageHandler,
) {
  const recordings = createRecordings(effects, signal);
  const world = await loadWorld(renderer, signal);
  const audio = createCisternAudio(effects);
  const { weaponAudio } = audio;
  const keys = createPressedKeys();
  let player = createRoomPlayer();
  let gate = createGateFight(world.attackDuration, world.deathDuration, world.bossBlockers);
  let weapon = INITIAL_WEAPON_STATE;
  let elapsed = cutIn;
  let ambient = 0;
  let game = 0;
  let lastFire = -Infinity;
  let reloading = -Infinity;
  let shotId = 0;
  let room = false;

  function update(next: WeaponState) {
    weapon = next;
    onWeaponStateChange(next);
  }

  function clear(dying = false) {
    clearPressedKeys(keys);
    audio.stop();
    recordings.stop(dying);
  }

  function reset(inRoom: boolean) {
    clear();
    room = inRoom;
    world.reset(room);
    gate = createGateFight(world.attackDuration, world.deathDuration, world.bossBlockers);
    world.animate(gate.advance(0));
    onBossChange(gate.status);
    recordings.reset();
    player = createRoomPlayer();
    weapon = INITIAL_WEAPON_STATE;
    elapsed = cutIn;
    game = ambient = shotId = 0;
    lastFire = reloading = -Infinity;
  }

  function look(invertY: boolean, dt = 0) {
    const orientation = consumeTouchLookOrientation(
      input,
      player.yaw,
      player.pitch,
      invertY,
      dt,
    );
    player.yaw = orientation.yaw;
    player.pitch = orientation.pitch;
  }

  function drawRoom() {
    world.roomFrame(player, ambient, game - lastFire, game - reloading, shotId);
  }

  function step(inRoom: boolean, delta: number, invertY: boolean) {
    const dt = Number.isFinite(delta) ? Math.max(0, Math.min(delta, MAX_FRAME_DELTA)) : 0;
    ambient += dt;
    if (!room) {
      world.animate(gate.advance(dt));
      if (!inRoom) {
        const before = elapsed;
        elapsed = Math.min(endTime, elapsed + dt);
        audio.audioFrame(before, elapsed);
        if (before < hit && elapsed >= hit) recordings.landing();
        if (elapsed < endTime) {
          world.frame(elapsed, ambient);
          return;
        }
      }
      // Draw the first playable frame in the same render pass as the handoff.
      audio.stop();
      room = true;
      world.reset(true);
      drawRoom();
      return inRoom ? undefined : 'room';
    }
    look(invertY, delta);
    if (!Number.isFinite(delta) || delta < 0 || delta >= inputStallSeconds) {
      const before = dt === 0 ? Infinity : performance.now() - inputStallSeconds * 1000;
      clearPressedKeys(keys, before);
      input.clearFrameInput(before);
    } else if (delta > MAX_FRAME_DELTA) {
      input.consumeJump();
    }
    game += dt;
    const keyboard = movementVector(movementInput(keys));
    const movement = keyboard[0] || keyboard[1] ? keyboard : input.movement();
    const step = moveInRoom(
      player,
      world.blockers,
      movement,
      dt,
      gate.alive ? gate.position : undefined,
    );
    if (step === 'wet') recordings.splash(game);
    const before = gate.status;
    const pose = gate.advance(dt, player);
    if (before !== gate.status) onBossChange(gate.status);
    world.animate(pose);
    const { volume, pan } = bossAudio(player, gate.position);
    if (pose.growl) recordings.play('monster_crawl', 1.25 * volume, pan);
    if (pose.damage) {
      recordings.playerHit();
      damagePlayer(
        35,
        damageDirection(
          player,
          { x: -Math.sin(player.yaw), z: -Math.cos(player.yaw) },
          gate.position,
        ),
      );
    } else if (pose.punch) {
      recordings.play('monster_punch', 0.48 * volume, pan);
    }
    if (weapon.isCoolingDown && canFireShot(lastFire, game))
      update({ ...weapon, isCoolingDown: false });
    if (weapon.isReloading && game - reloading >= RELOAD_SECONDS)
      update(completeReload(weapon));
    drawRoom();
    if (gate.finished(dt, world.gateInView)) return 'complete';
  }

  return {
    keys,
    reset,
    clear,
    step,
    look,
    resize: world.resize,
    warmUp: world.warmUp,
    camera: world.cam,
    mouse(x: number, y: number, invertY: boolean) {
      const delta = mouseLookDelta(x, y, invertY);
      player.yaw += delta.yaw;
      player.pitch = clampLookPitch(player.pitch + delta.pitch);
    },
    fire() {
      if (!room) return false;
      if (!canFireWeapon(weapon, lastFire, game)) {
        if (!weapon.ammunition && !weapon.isReloading) {
          weaponAudio.playEmptyFire();
          onEmptyFire();
        }
        return false;
      }
      lastFire = game;
      shotId++;
      weaponAudio.playShotgunBlast();
      update({ ...consumeRound(weapon), isCoolingDown: true });
      const contact = world.fire(player, gate.alive);
      const { volume, pan } = bossAudio(player, gate.position);
      if (contact.hitSwitch && gate.release()) {
        onBossChange(gate.status);
        onLevelHit();
        weaponAudio.playImpact('light', contact.distance ?? 1);
        if (gate.alive) recordings.play('monster_scream', 1.14, pan);
      } else if (contact.hitMonster && gate.hit(contact.hitMonster)) {
        onBossChange(gate.status);
        if (!gate.alive) recordings.stopMovement();
        recordings.play('monster_scream', 0.67 + 0.33 * volume, pan);
        onLevelHit();
      } else if (contact.distance !== undefined) {
        weaponAudio.playImpact('wall', contact.distance);
      }
      return true;
    },
    reload() {
      if (!room) return false;
      const next = startReload(weapon);
      if (next === weapon) return false;
      reloading = game;
      update(next);
      weaponAudio.playReload();
      return true;
    },
    dispose() {
      clear();
      world.dispose();
    },
  };
}
