import * as Tone from 'tone';
import type { InstrumentKind } from '../music/types';
import { BansuriSynth } from './bansuriSynth';

/**
 * Unified interface implemented by all melodic instrument voices in Sargam Studio.
 */
export interface InstrumentVoice {
  triggerNote(
    freq: number,
    durationSec: number,
    time?: number,
    glideFromFreq?: number,
  ): void;
  releaseAll(time?: number): void;
  dispose(): void;
  isLoaded?(): boolean;
  isLoading?(): boolean;
}

export interface InstrumentVoiceOptions {
  onLoadingChange?: (loading: boolean) => void;
}

const LIMITER_THRESHOLD_DB = -2;

export const SALAMANDER_PIANO_BASE_URL =
  'https://tonejs.github.io/audio/salamander/';

const SALAMANDER_PIANO_URLS: Record<string, string> = {
  C3: 'C3.mp3',
  'D#3': 'Ds3.mp3',
  'F#3': 'Fs3.mp3',
  A3: 'A3.mp3',
  C4: 'C4.mp3',
  'D#4': 'Ds4.mp3',
  'F#4': 'Fs4.mp3',
  A4: 'A4.mp3',
  C5: 'C5.mp3',
  'D#5': 'Ds5.mp3',
  'F#5': 'Fs5.mp3',
  A5: 'A5.mp3',
  C6: 'C6.mp3',
};

export const NYLON_GUITAR_BASE_URL =
  'https://gleitz.github.io/midi-js-soundfonts/MusyngKite/acoustic_guitar_nylon-mp3/';

const NYLON_GUITAR_URLS: Record<string, string> = {
  E2: 'E2.mp3',
  G2: 'G2.mp3',
  Bb2: 'Bb2.mp3',
  Db3: 'Db3.mp3',
  E3: 'E3.mp3',
  G3: 'G3.mp3',
  Bb3: 'Bb3.mp3',
  Db4: 'Db4.mp3',
  E4: 'E4.mp3',
  G4: 'G4.mp3',
  Bb4: 'Bb4.mp3',
  Db5: 'Db5.mp3',
  E5: 'E5.mp3',
};

export const RECORDER_BASE_URL =
  'https://gleitz.github.io/midi-js-soundfonts/MusyngKite/recorder-mp3/';

const RECORDER_URLS: Record<string, string> = {
  C4: 'C4.mp3',
  Eb4: 'Eb4.mp3',
  Gb4: 'Gb4.mp3',
  A4: 'A4.mp3',
  C5: 'C5.mp3',
  Eb5: 'Eb5.mp3',
  Gb5: 'Gb5.mp3',
  A5: 'A5.mp3',
  C6: 'C6.mp3',
};

/**
 * Real Salamander Concert Grand Piano (`Tone.Sampler` covering C3–C6).
 * Signal graph:
 *   Salamander Sampler (release 1.2s) -> masterGain -> Reverb (wet 0.14) -> Limiter (-2 dB) -> Destination
 * Keeps a warm clean fallback PolySynth ONLY until samples finish loading or if offline.
 */
export class PianoSynth implements InstrumentVoice {
  private readonly sampler: Tone.Sampler | null;
  private readonly fallback: Tone.PolySynth<Tone.Synth>;
  private readonly fallbackFilter: Tone.Filter;
  private readonly masterGain: Tone.Gain;
  private readonly reverb: Tone.Reverb;
  private readonly limiter: Tone.Limiter;
  private readonly onLoadingChange?: (loading: boolean) => void;

  private sampleLoaded = false;
  private loading = false;
  private disposed = false;

  constructor(options?: InstrumentVoiceOptions) {
    this.onLoadingChange = options?.onLoadingChange;

    this.limiter = new Tone.Limiter(LIMITER_THRESHOLD_DB).toDestination();
    this.reverb = new Tone.Reverb({
      decay: 1.7,
      wet: 0.14,
    }).connect(this.limiter);
    this.masterGain = new Tone.Gain(0.88).connect(this.reverb);

    this.sampler = this.createSampler();

    this.fallbackFilter = new Tone.Filter({
      type: 'lowpass',
      frequency: 3600,
      Q: 0.7,
    }).connect(this.masterGain);

    this.fallback = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: {
        attack: 0.008,
        decay: 1.1,
        sustain: 0.3,
        release: 0.45,
      },
    }).connect(this.fallbackFilter);
  }

  private createSampler(): Tone.Sampler | null {
    if (typeof Tone.Sampler !== 'function') return null;
    try {
      this.loading = true;
      this.onLoadingChange?.(true);
      return new Tone.Sampler({
        urls: SALAMANDER_PIANO_URLS,
        baseUrl: SALAMANDER_PIANO_BASE_URL,
        release: 1.2,
        onload: () => {
          if (this.disposed) return;
          this.sampleLoaded = true;
          this.loading = false;
          this.onLoadingChange?.(false);
        },
        onerror: () => {
          if (this.disposed) return;
          this.sampleLoaded = false;
          this.loading = false;
          this.onLoadingChange?.(false);
        },
      }).connect(this.masterGain);
    } catch {
      this.loading = false;
      this.onLoadingChange?.(false);
      return null;
    }
  }

  isLoaded(): boolean {
    return (
      !this.disposed &&
      this.sampler !== null &&
      (this.sampleLoaded || Boolean(this.sampler.loaded))
    );
  }

  isLoading(): boolean {
    return this.loading && !this.isLoaded();
  }

  triggerNote(
    freq: number,
    durationSec: number,
    time?: number,
    _glideFromFreq?: number,
  ): void {
    if (this.disposed) return;
    if (!Number.isFinite(freq) || freq <= 0) return;
    if (!Number.isFinite(durationSec) || durationSec <= 0) return;

    const startTime = time ?? Tone.now();
    const safeDuration = Math.max(0.05, durationSec);

    if (this.isLoaded() && this.sampler) {
      this.sampler.triggerAttackRelease(freq, safeDuration, startTime);
      return;
    }

    this.fallback.triggerAttackRelease(freq, safeDuration, startTime);
  }

  releaseAll(time?: number): void {
    if (this.disposed) return;
    const releaseTime = time ?? Tone.now();
    if (this.sampler && typeof this.sampler.releaseAll === 'function') {
      this.sampler.releaseAll(releaseTime);
    }
    if (typeof this.fallback.releaseAll === 'function') {
      this.fallback.releaseAll(releaseTime);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.sampler?.dispose();
    this.fallback.dispose();
    this.fallbackFilter.dispose();
    this.masterGain.dispose();
    this.reverb.dispose();
    this.limiter.dispose();
  }
}

/**
 * Real Wooden Baroque Recorder (`Tone.Sampler` loading verified MusyngKite
 * recorder samples covering C4–C6).
 * Keeps a clean soft sine fallback ONLY until samples load or if offline.
 */
export class RecorderSynth implements InstrumentVoice {
  private readonly sampler: Tone.Sampler | null;
  private readonly fallback: Tone.Synth;
  private readonly masterGain: Tone.Gain;
  private readonly reverb: Tone.Reverb;
  private readonly limiter: Tone.Limiter;
  private readonly onLoadingChange?: (loading: boolean) => void;

  private sampleLoaded = false;
  private loading = false;
  private disposed = false;

  constructor(options?: InstrumentVoiceOptions) {
    this.onLoadingChange = options?.onLoadingChange;

    this.limiter = new Tone.Limiter(LIMITER_THRESHOLD_DB).toDestination();
    this.reverb = new Tone.Reverb({
      decay: 1.2,
      wet: 0.12,
    }).connect(this.limiter);
    this.masterGain = new Tone.Gain(0.85).connect(this.reverb);

    this.sampler = this.createSampler();

    this.fallback = new Tone.Synth({
      oscillator: { type: 'sine' },
      envelope: {
        attack: 0.02,
        decay: 0.08,
        sustain: 0.8,
        release: 0.12,
      },
    }).connect(this.masterGain);
  }

  private createSampler(): Tone.Sampler | null {
    if (typeof Tone.Sampler !== 'function') return null;
    try {
      this.loading = true;
      this.onLoadingChange?.(true);
      return new Tone.Sampler({
        urls: RECORDER_URLS,
        baseUrl: RECORDER_BASE_URL,
        release: 0.2,
        onload: () => {
          if (this.disposed) return;
          this.sampleLoaded = true;
          this.loading = false;
          this.onLoadingChange?.(false);
        },
        onerror: () => {
          if (this.disposed) return;
          this.sampleLoaded = false;
          this.loading = false;
          this.onLoadingChange?.(false);
        },
      }).connect(this.masterGain);
    } catch {
      this.loading = false;
      this.onLoadingChange?.(false);
      return null;
    }
  }

  isLoaded(): boolean {
    return (
      !this.disposed &&
      this.sampler !== null &&
      (this.sampleLoaded || Boolean(this.sampler.loaded))
    );
  }

  isLoading(): boolean {
    return this.loading && !this.isLoaded();
  }

  triggerNote(
    freq: number,
    durationSec: number,
    time?: number,
    _glideFromFreq?: number,
  ): void {
    if (this.disposed) return;
    if (!Number.isFinite(freq) || freq <= 0) return;
    if (!Number.isFinite(durationSec) || durationSec <= 0) return;

    const startTime = time ?? Tone.now();
    const safeDuration = Math.max(0.04, durationSec);

    if (this.isLoaded() && this.sampler) {
      this.sampler.triggerAttackRelease(freq, safeDuration, startTime);
      return;
    }

    this.fallback.triggerAttackRelease(freq, safeDuration, startTime);
  }

  releaseAll(time?: number): void {
    if (this.disposed) return;
    const releaseTime = time ?? Tone.now();
    if (this.sampler && typeof this.sampler.releaseAll === 'function') {
      this.sampler.releaseAll(releaseTime);
    }
    this.fallback.triggerRelease(releaseTime);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.sampler?.dispose();
    this.fallback.dispose();
    this.masterGain.dispose();
    this.reverb.dispose();
    this.limiter.dispose();
  }
}

const GUITAR_MIN_FREQ_HZ = 75;
const GUITAR_MAX_FREQ_HZ = 2200;

/**
 * Real Acoustic Nylon Guitar (`Tone.Sampler` loading verified MusyngKite
 * acoustic_guitar_nylon samples covering E2–E5) with subtle acoustic body
 * warmth and room reverb. Zero buzzing Karplus-Strong oscillator!
 */
export class GuitarSynth implements InstrumentVoice {
  private readonly sampler: Tone.Sampler | null;
  private readonly fallback: Tone.Synth;
  private readonly bodyWarmth: Tone.Filter;
  private readonly masterGain: Tone.Gain;
  private readonly reverb: Tone.Reverb;
  private readonly limiter: Tone.Limiter;
  private readonly onLoadingChange?: (loading: boolean) => void;

  private sampleLoaded = false;
  private loading = false;
  private disposed = false;

  constructor(options?: InstrumentVoiceOptions) {
    this.onLoadingChange = options?.onLoadingChange;

    this.limiter = new Tone.Limiter(LIMITER_THRESHOLD_DB).toDestination();
    this.reverb = new Tone.Reverb({
      decay: 1.5,
      wet: 0.15,
    }).connect(this.limiter);
    this.masterGain = new Tone.Gain(0.9).connect(this.reverb);

    this.bodyWarmth = new Tone.Filter({
      type: 'peaking',
      frequency: 210,
      Q: 1.1,
      gain: 2.5,
    }).connect(this.masterGain);

    this.sampler = this.createSampler();

    // Clean warm plucked triangle fallback ONLY while samples load or offline
    this.fallback = new Tone.Synth({
      oscillator: { type: 'triangle' },
      envelope: {
        attack: 0.005,
        decay: 0.85,
        sustain: 0.04,
        release: 0.35,
      },
    }).connect(this.bodyWarmth);
  }

  private createSampler(): Tone.Sampler | null {
    if (typeof Tone.Sampler !== 'function') return null;
    try {
      this.loading = true;
      this.onLoadingChange?.(true);
      return new Tone.Sampler({
        urls: NYLON_GUITAR_URLS,
        baseUrl: NYLON_GUITAR_BASE_URL,
        release: 0.9,
        onload: () => {
          if (this.disposed) return;
          this.sampleLoaded = true;
          this.loading = false;
          this.onLoadingChange?.(false);
        },
        onerror: () => {
          if (this.disposed) return;
          this.sampleLoaded = false;
          this.loading = false;
          this.onLoadingChange?.(false);
        },
      }).connect(this.bodyWarmth);
    } catch {
      this.loading = false;
      this.onLoadingChange?.(false);
      return null;
    }
  }

  isLoaded(): boolean {
    return (
      !this.disposed &&
      this.sampler !== null &&
      (this.sampleLoaded || Boolean(this.sampler.loaded))
    );
  }

  isLoading(): boolean {
    return this.loading && !this.isLoaded();
  }

  triggerNote(
    freq: number,
    durationSec: number,
    time?: number,
    _glideFromFreq?: number,
  ): void {
    if (this.disposed) return;
    if (!Number.isFinite(freq) || freq <= 0) return;
    if (!Number.isFinite(durationSec) || durationSec <= 0) return;

    const startTime = time ?? Tone.now();
    const safeDuration = Math.max(0.05, durationSec);
    const clampedFreq = Math.min(
      GUITAR_MAX_FREQ_HZ,
      Math.max(GUITAR_MIN_FREQ_HZ, freq),
    );

    if (this.isLoaded() && this.sampler) {
      this.sampler.triggerAttackRelease(clampedFreq, safeDuration, startTime);
      return;
    }

    this.fallback.triggerAttackRelease(clampedFreq, safeDuration, startTime);
  }

  releaseAll(time?: number): void {
    if (this.disposed) return;
    const releaseTime = time ?? Tone.now();
    if (this.sampler && typeof this.sampler.releaseAll === 'function') {
      this.sampler.releaseAll(releaseTime);
    }
    this.fallback.triggerRelease(releaseTime);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.sampler?.dispose();
    this.fallback.dispose();
    this.bodyWarmth.dispose();
    this.masterGain.dispose();
    this.reverb.dispose();
    this.limiter.dispose();
  }
}

export function createInstrumentVoice(
  kind: InstrumentKind,
  options?: InstrumentVoiceOptions,
): InstrumentVoice {
  switch (kind) {
    case 'piano':
      return new PianoSynth(options);
    case 'recorder':
      return new RecorderSynth(options);
    case 'guitar':
      return new GuitarSynth(options);
    case 'bansuri':
    default:
      return new BansuriSynth(options);
  }
}
