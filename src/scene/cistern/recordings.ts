import type { EffectAudio } from '../effectAudio';

const splashes = ['water-1', 'water-2', 'water-3'] as const;
const levels = {
  'water-1': 0.64,
  'water-2': 0.51,
  'water-3': 0.31,
  monster_crawl: 0.072,
  monster_scream: 0.12,
  monster_punch: 0.28,
};
type Clip = keyof typeof levels;

export function createRecordings(effects: EffectAudio, signal: AbortSignal) {
  const buffers = new Map<Clip, AudioBuffer>();
  const voices = new Map<Clip | 'impact', () => void>();
  let previous = -1;
  let lastSplash = -Infinity;
  for (const name of Object.keys(levels) as Clip[]) {
    const url = import.meta.env.BASE_URL + 'cistern/' + name + '.mp3';
    void effects.loadLevelClip(url, signal).then((buffer) => {
      if (buffer && !signal.aborted) buffers.set(name, buffer);
    });
  }

  function play(name: Clip, volume = 1, pan = 0, cue?: 'landing' | 'impact') {
    const context = effects.activeContext;
    const buffer = buffers.get(name);
    if (!context || !buffer || volume <= 0) return;
    const source = context.createBufferSource();
    const gain = context.createGain();
    const now = context.currentTime;
    const wet = name.startsWith('water-');
    // The supplied punch peaks at 63 ms. Skip its quiet lead-in only on
    // player contact. Keep the softer gate swing spatial and full length.
    const impact = cue === 'impact';
    const key = impact ? 'impact' : name;
    const offset = impact ? 0.05 : 0;
    const duration = impact
      ? 0.48
      : wet && !cue
        ? Math.min(0.68, buffer.duration)
        : buffer.duration;
    const peak = impact ? 0.88 : cue === 'landing' ? 1.35 : levels[name] * volume;
    // The recordings have nonzero edges, especially the scream and third splash.
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(peak, now + (name === 'monster_punch' ? 0.008 : 0.028));
    gain.gain.setValueAtTime(peak, now + duration - (wet ? 0.24 : 0.145));
    gain.gain.linearRampToValueAtTime(0, now + duration);
    source.buffer = buffer;
    source.connect(gain);
    const stereo = wet || impact ? null : context.createStereoPanner();
    if (stereo) {
      stereo.pan.value = Math.max(-1, Math.min(1, pan));
      gain.connect(stereo);
      stereo.connect(context.destination);
    } else gain.connect(context.destination);
    const stop = () => {
      const t = context.currentTime;
      const level = gain.gain.value;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(level, t);
      gain.gain.setTargetAtTime(0, t, 0.003);
      source.stop(t + 0.018);
    };
    // Release the old scream during the new attack without cutting off
    // unrelated sounds. A late ended event must not forget its replacement.
    voices.get(key)?.();
    voices.set(key, stop);
    source.onended = () => {
      if (voices.get(key) === stop) voices.delete(key);
      source.disconnect();
      gain.disconnect();
      stereo?.disconnect();
    };
    source.start(now, offset, duration);
  }

  return {
    play,
    landing() {
      previous = 2;
      play('water-3', 1, 0, 'landing');
    },
    playerHit() {
      play('monster_punch', 1, 0, 'impact');
    },
    stopMovement() {
      voices.get('monster_crawl')?.();
      voices.get('monster_punch')?.();
    },
    splash(time: number) {
      if (time - lastSplash < 0.42) return;
      lastSplash = time;
      const index =
        previous < 0
          ? Math.floor(Math.random() * 3)
          : (previous + 1 + Math.floor(Math.random() * 2)) % 3;
      previous = index;
      play(splashes[index]);
    },
    stop(dying = false) {
      for (const [name, stop] of voices) {
        if (dying && name === 'impact') continue;
        stop();
        voices.delete(name);
      }
    },
    reset() {
      lastSplash = -Infinity;
    },
  };
}
