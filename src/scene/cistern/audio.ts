import { cutIn, shot } from '../../game/cistern';
import type { EffectAudio } from '../effectAudio';
import { WeaponAudio } from '../weaponAudio';

export function createCisternAudio(effects: EffectAudio) {
  const weaponAudio = new WeaponAudio(effects);
  const voices = new Set<AudioScheduledSourceNode>();
  let noise: AudioBuffer | undefined;

  function air(freq: number, to: number, gain: number, length: number) {
    const audio = effects.activeContext;
    if (!audio) return;
    const start = audio.currentTime;
    const g = audio.createGain();
    if (!noise) {
      noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    const src = audio.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const filter = audio.createBiquadFilter();
    src.connect(filter);
    filter.connect(g);
    const control = filter.frequency;
    control.setValueAtTime(freq, start);
    control.exponentialRampToValueAtTime(to, start + length);
    g.connect(audio.destination);
    g.gain.setValueAtTime(0.000062, start);
    g.gain.exponentialRampToValueAtTime(gain * 0.62, start + 0.014);
    g.gain.exponentialRampToValueAtTime(0.000062, start + length);
    voices.add(src);
    src.onended = () => {
      voices.delete(src);
      src.disconnect();
      filter.disconnect();
      g.disconnect();
    };
    src.start(start);
    src.stop(start + length);
  }
  function audioFrame(a: number, b: number) {
    function at(t: number) {
      return a < t && t <= b;
    }
    if (at(cutIn + 0.3)) air(3200, 921, 0.24, 0.14);
    if (at(shot)) weaponAudio.playShotgunBlast();
    if (at(shot + 0.029)) weaponAudio.playImpact('light', 1.6);
    if (at(2.16)) air(550, 1600, 0.27, 2.8);
  }

  return {
    audioFrame,
    weaponAudio,
    stop() {
      weaponAudio.stop();
      for (const voice of voices) voice.stop();
      voices.clear();
    },
  };
}
