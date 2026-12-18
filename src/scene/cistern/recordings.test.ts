import { expect, it, vi } from 'vitest';
import { setupEffectAudio } from '../effectAudio.test-support';
import { createRecordings } from './recordings';

it('releases a retriggered scream without stopping other clips or losing the new voice', async () => {
  const { context, audio, ready, sources } = setupEffectAudio();
  await ready();
  Object.assign(context, {
    currentTime: 1,
    createStereoPanner: () => ({ pan: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() }),
  });
  const release = vi.fn();
  context.createGain.mockImplementation(() => ({
    gain: {
      value: 0.1,
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
      cancelScheduledValues: vi.fn(),
      setTargetAtTime: release,
    },
    connect: vi.fn(),
    disconnect: vi.fn(),
  }));
  const recordings = createRecordings(audio, new AbortController().signal);
  await vi.waitFor(() => expect(context.decodeAudioData).toHaveBeenCalledTimes(12));
  recordings.play('monster_scream');
  recordings.play('monster_punch');
  recordings.play('monster_scream');
  expect(release).toHaveBeenCalledWith(0, 1, 0.003);
  expect(sources[0].stop).toHaveBeenCalledWith(1.018);
  expect(sources[1].stop).not.toHaveBeenCalled();
  sources[0].onended!();
  recordings.stop();
  expect(sources.map((s) => s.stop.mock.calls.length)).toEqual([1, 1, 1]);
});

it('uses the full third recording for the landing and a different shorter one for the first step', async () => {
  const { context, audio, ready, sources } = setupEffectAudio();
  await ready();
  Object.assign(context, { currentTime: 0 });
  context.createGain.mockImplementation(() => ({
    gain: { value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
    disconnect: vi.fn(),
  }));
  const recordings = createRecordings(audio, new AbortController().signal);
  await vi.waitFor(() => expect(context.decodeAudioData).toHaveBeenCalledTimes(12));
  recordings.landing();
  recordings.splash(0.5);
  recordings.splash(0.6);
  expect(sources).toHaveLength(2);
  expect(sources[0].buffer).not.toBe(sources[1].buffer);
  expect(sources[0].start).toHaveBeenCalledWith(0, 0, 1);
  expect(sources[1].start).toHaveBeenCalledWith(0, 0, 0.68);
});

it('plays the punch at the player on contact and lets a lethal impact finish', async () => {
  const { context, audio, ready, sources } = setupEffectAudio();
  await ready();
  const pan = vi.fn(() => ({ pan: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() }));
  Object.assign(context, { currentTime: 2, createStereoPanner: pan });
  const ramp = vi.fn();
  context.createGain.mockImplementation(() => ({
    gain: {
      value: 0.1,
      setValueAtTime: vi.fn(),
      linearRampToValueAtTime: ramp,
      cancelScheduledValues: vi.fn(),
      setTargetAtTime: vi.fn(),
    },
    connect: vi.fn(),
    disconnect: vi.fn(),
  }));
  const recordings = createRecordings(audio, new AbortController().signal);
  await vi.waitFor(() => expect(context.decodeAudioData).toHaveBeenCalledTimes(12));
  recordings.play('monster_punch', 0.48, 0.9);
  recordings.playerHit();
  expect(sources[1].buffer).toBe(sources[0].buffer);
  expect(sources[0].start).toHaveBeenCalledWith(2, 0, 1);
  expect(sources[1].start).toHaveBeenCalledWith(2, 0.05, 0.48);
  expect(ramp).toHaveBeenCalledWith(0.88, 2.008);
  expect(pan).toHaveBeenCalledOnce();
  recordings.stop(true);
  expect(sources[0].stop).toHaveBeenCalledOnce();
  expect(sources[1].stop).not.toHaveBeenCalled();
  recordings.stop();
  expect(sources[1].stop).toHaveBeenCalledOnce();
  audio.setEnabled(false);
  recordings.playerHit();
  expect(sources).toHaveLength(2);
});
