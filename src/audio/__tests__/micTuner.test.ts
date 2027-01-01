import { afterEach, describe, expect, it, vi } from 'vitest';
import { FLUTE_PROFILES } from '../../music/bansuriFingering';
import { createMicTuner, detectFluteScale } from '../micTuner';
import type { MicPitchReading } from '../types';

function makeReadings(freqs: number[]): MicPitchReading[] {
  return freqs.map((freq) => ({
    freq,
    clarity: 0.96,
    midi: Math.round(69 + 12 * Math.log2(freq / 440)),
    centsOff: 0,
    westernNote: 'C5',
    rms: 0.08,
  }));
}

describe('detectFluteScale', () => {
  it('accurately identifies High D (~1174 Hz / D6)', () => {
    const readings = makeReadings([1173.5, 1174.66, 1175.1, 1174.2, 1174.9]);
    const result = detectFluteScale(readings, FLUTE_PROFILES);

    expect(result).not.toBeNull();
    expect(result?.saMidi).toBe(86);
    expect(result?.westernNote).toBe('D6');
    expect(result?.matchedProfileId).toBe('bansuri_high_d');
    expect(result?.suggestedProfile.id).toBe('bansuri_high_d');
  });

  it('accurately identifies G Soprano (~784 Hz / G5)', () => {
    const readings = makeReadings([783.2, 784.0, 784.5, 783.9, 784.1, 784.3]);
    const result = detectFluteScale(readings, FLUTE_PROFILES);

    expect(result).not.toBeNull();
    expect(result?.saMidi).toBe(79);
    expect(result?.westernNote).toBe('G5');
    expect(result?.matchedProfileId).toBe('bansuri_g_soprano');
    expect(result?.suggestedProfile.id).toBe('bansuri_g_soprano');
  });

  it('accurately identifies C Natural (~523 Hz / C5)', () => {
    const readings = makeReadings([522.8, 523.25, 523.6, 523.1, 523.4]);
    const result = detectFluteScale(readings, FLUTE_PROFILES);

    expect(result).not.toBeNull();
    expect(result?.saMidi).toBe(72);
    expect(result?.westernNote).toBe('C5');
    expect(result?.matchedProfileId).toBe('bansuri_c_natural');
    expect(result?.suggestedProfile.id).toBe('bansuri_c_natural');
  });

  it('accurately identifies G Base (~392 Hz / G4)', () => {
    const readings = makeReadings([391.7, 392.0, 392.4, 391.9, 392.1]);
    const result = detectFluteScale(readings, FLUTE_PROFILES);

    expect(result).not.toBeNull();
    expect(result?.saMidi).toBe(67);
    expect(result?.westernNote).toBe('G4');
    expect(result?.matchedProfileId).toBe('bansuri_g_base');
    expect(result?.suggestedProfile.id).toBe('bansuri_g_base');
  });

  it('creates a custom profile for non-standard pitches (e.g. A5 / ~880 Hz)', () => {
    // A5 = MIDI 81, which is 2 semitones away from G5 (79) and 3 from C6 (84)
    const readings = makeReadings([879.5, 880.0, 880.4, 879.8, 880.2]);
    const result = detectFluteScale(readings, FLUTE_PROFILES);

    expect(result).not.toBeNull();
    expect(result?.saMidi).toBe(81);
    expect(result?.westernNote).toBe('A5');
    expect(result?.matchedProfileId).toBeNull();
    expect(result?.suggestedProfile.isCustom).toBe(true);
    expect(result?.suggestedProfile.saMidi).toBe(81);
  });

  it('creates a custom profile for F#5 when no preset is within ±1 semitone', () => {
    // F#5 = MIDI 78 (~739.99 Hz) against a subset without G5
    const baseProfiles = FLUTE_PROFILES.filter(
      (p) => p.id !== 'bansuri_g_soprano',
    );
    const readings = makeReadings([739.6, 740.0, 740.3, 739.8, 740.1]);
    const result = detectFluteScale(readings, baseProfiles);

    expect(result).not.toBeNull();
    expect(result?.saMidi).toBe(78);
    expect(result?.westernNote).toBe('F#5');
    expect(result?.matchedProfileId).toBeNull();
    expect(result?.suggestedProfile.isCustom).toBe(true);
    expect(result?.suggestedProfile.id).toBe('custom_fsharp5');
  });

  it('returns null when fewer than 5 readings are provided', () => {
    const readings = makeReadings([523.25, 523.3, 523.1, 523.4]);
    expect(detectFluteScale(readings, FLUTE_PROFILES)).toBeNull();
  });

  it('returns null when pitch spread is >= 30 cents (unstable)', () => {
    // 523.25 Hz (C5) to 554.37 Hz (C#5) = 100 cents spread
    const readings = makeReadings([523.25, 530.0, 540.0, 550.0, 554.37]);
    expect(detectFluteScale(readings, FLUTE_PROFILES)).toBeNull();
  });
});

describe('createMicTuner', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('requests raw audio without browser voice processing and cleans up on stop()', async () => {
    const trackStop = vi.fn();
    const fakeStream = {
      getTracks: () => [{ stop: trackStop }],
    } as unknown as MediaStream;

    const getUserMedia = vi.fn(async () => fakeStream);
    Object.defineProperty(globalThis.navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const closeFn = vi.fn(async () => {});
    const connectFn = vi.fn();
    const disconnectFn = vi.fn();

    class FakeAudioContext {
      sampleRate = 44100;
      createMediaStreamSource = vi.fn(() => ({
        connect: connectFn,
        disconnect: disconnectFn,
      }));
      createAnalyser = vi.fn(() => ({
        fftSize: 2048,
        getFloatTimeDomainData: vi.fn((arr: Float32Array) => {
          arr.fill(0);
        }),
      }));
      close = closeFn;
    }

    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 42));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());

    const tuner = createMicTuner();
    expect(tuner.isRunning()).toBe(false);

    await tuner.start(vi.fn());
    expect(tuner.isRunning()).toBe(true);
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });

    tuner.stop();
    expect(tuner.isRunning()).toBe(false);
    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(closeFn).toHaveBeenCalledTimes(1);

    vi.unstubAllGlobals();
  });

  it('stops tracks and does not open AudioContext if stop() is called while getUserMedia is pending', async () => {
    const trackStop = vi.fn();
    const fakeStream = {
      getTracks: () => [{ stop: trackStop }],
    } as unknown as MediaStream;

    let resolveStream!: (stream: MediaStream) => void;
    const getUserMedia = vi.fn(
      () =>
        new Promise<MediaStream>((resolve) => {
          resolveStream = resolve;
        }),
    );

    Object.defineProperty(globalThis.navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia },
    });

    const audioCtxCtor = vi.fn();
    vi.stubGlobal('AudioContext', audioCtxCtor);

    const tuner = createMicTuner();
    const startPromise = tuner.start(vi.fn());

    // User closes modal / stops mic before permission promise resolves
    tuner.stop();
    resolveStream(fakeStream);
    await startPromise;

    expect(tuner.isRunning()).toBe(false);
    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(audioCtxCtor).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });
});
