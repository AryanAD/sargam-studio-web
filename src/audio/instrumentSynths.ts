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
}

const LIMITER_THRESHOLD_DB = -2;

/**
 * Bright-warm harmonic acoustic/electric piano voice.
 *
 * Signal graph:
 *   primary  (PolySynth triangle, attack 8ms, decay 1.1s, sustain 0.35, release 0.45s) ──┐
 *   overtone (PolySynth sine @ 2x freq, -16 dB)                                        ──┼──> toneFilter (LP 4200 Hz) -> masterGain -> Reverb -> Limiter -> Destination
 */
export class PianoSynth implements InstrumentVoice {
  private readonly primary: Tone.PolySynth<Tone.Synth>;
  private readonly overtone: Tone.PolySynth<Tone.Synth>;
  private readonly toneFilter: Tone.Filter;
  private readonly masterGain: Tone.Gain;
  private readonly reverb: Tone.Reverb;
  private readonly limiter: Tone.Limiter;
  private disposed = false;

  constructor() {
    this.limiter = new Tone.Limiter(LIMITER_THRESHOLD_DB).toDestination();
    this.reverb = new Tone.Reverb({
      decay: 1.6,
      wet: 0.16,
    }).connect(this.limiter);
    this.masterGain = new Tone.Gain(0.82).connect(this.reverb);
    this.toneFilter = new Tone.Filter({
      type: 'lowpass',
      frequency: 4200,
      Q: 0.7,
    }).connect(this.masterGain);

    this.primary = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: {
        attack: 0.008,
        decay: 1.1,
        sustain: 0.35,
        release: 0.45,
      },
    }).connect(this.toneFilter);

    this.overtone = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'sine' },
      volume: -16,
      envelope: {
        attack: 0.006,
        decay: 0.55,
        sustain: 0.12,
        release: 0.25,
      },
    }).connect(this.toneFilter);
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
    const velocityCutoff = Math.min(6800, Math.max(1800, freq * 6));

    if (typeof this.toneFilter.frequency?.setValueAtTime === 'function') {
      this.toneFilter.frequency.setValueAtTime(velocityCutoff, startTime);
    }

    this.primary.triggerAttackRelease(freq, safeDuration, startTime);
    this.overtone.triggerAttackRelease(
      Math.min(14000, freq * 2),
      Math.min(safeDuration, 0.85),
      startTime,
    );
  }

  releaseAll(time?: number): void {
    if (this.disposed) return;
    const releaseTime = time ?? Tone.now();
    if (typeof this.primary.releaseAll === 'function') {
      this.primary.releaseAll(releaseTime);
    }
    if (typeof this.overtone.releaseAll === 'function') {
      this.overtone.releaseAll(releaseTime);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.primary.dispose();
    this.overtone.dispose();
    this.toneFilter.dispose();
    this.masterGain.dispose();
    this.reverb.dispose();
    this.limiter.dispose();
  }
}

/**
 * Wooden Baroque recorder voice — crisp articulation, gentle odd-harmonic body,
 * subtle hollow breath attack (-26 dB), minimal vibrato, and no bansuri glide.
 *
 * Signal graph:
 *   body        (FMSynth, harmonicity 2, sine/triangle, attack 25ms) ──┐
 *   oddHarmonic (Synth triangle @ 3x freq, -21 dB)                   ──┼──> masterGain -> Reverb -> Limiter -> Destination
 *   breathNoise (white) -> bandpass -> env (-26 dB)                  ──┘
 */
export class RecorderSynth implements InstrumentVoice {
  private readonly body: Tone.FMSynth;
  private readonly oddHarmonic: Tone.Synth;
  private readonly breathNoise: Tone.Noise;
  private readonly breathFilter: Tone.Filter;
  private readonly breathEnv: Tone.AmplitudeEnvelope;
  private readonly breathVolume: Tone.Volume;
  private readonly masterGain: Tone.Gain;
  private readonly reverb: Tone.Reverb;
  private readonly limiter: Tone.Limiter;
  private disposed = false;

  constructor() {
    this.limiter = new Tone.Limiter(LIMITER_THRESHOLD_DB).toDestination();
    this.reverb = new Tone.Reverb({
      decay: 1.2,
      wet: 0.12,
    }).connect(this.limiter);
    this.masterGain = new Tone.Gain(0.8).connect(this.reverb);

    this.body = new Tone.FMSynth({
      harmonicity: 2,
      modulationIndex: 1.35,
      oscillator: { type: 'sine' },
      modulation: { type: 'triangle' },
      envelope: {
        attack: 0.025,
        decay: 0.08,
        sustain: 0.84,
        release: 0.1,
      },
      modulationEnvelope: {
        attack: 0.015,
        decay: 0.12,
        sustain: 0.22,
        release: 0.08,
      },
    }).connect(this.masterGain);

    this.oddHarmonic = new Tone.Synth({
      oscillator: { type: 'triangle' },
      volume: -21,
      envelope: {
        attack: 0.022,
        decay: 0.07,
        sustain: 0.55,
        release: 0.09,
      },
    }).connect(this.masterGain);

    this.breathNoise = new Tone.Noise('white');
    this.breathFilter = new Tone.Filter({
      type: 'bandpass',
      frequency: 1800,
      Q: 6.0,
    });
    this.breathEnv = new Tone.AmplitudeEnvelope({
      attack: 0.008,
      decay: 0.035,
      sustain: 0.01,
      release: 0.04,
    });
    this.breathVolume = new Tone.Volume(-26);

    this.breathNoise.connect(this.breathFilter);
    this.breathFilter.connect(this.breathEnv);
    this.breathEnv.connect(this.breathVolume);
    this.breathVolume.connect(this.masterGain);
    this.breathNoise.start();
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

    this.body.triggerAttackRelease(freq, safeDuration, startTime);
    this.oddHarmonic.triggerAttackRelease(
      Math.min(14000, freq * 3),
      safeDuration,
      startTime,
    );

    const hollowCenterHz = Math.min(12000, Math.max(500, freq * 2.4));
    if (typeof this.breathFilter.frequency?.setValueAtTime === 'function') {
      this.breathFilter.frequency.setValueAtTime(hollowCenterHz, startTime);
    }
    this.breathEnv.triggerAttackRelease(
      Math.min(safeDuration, 0.06),
      startTime,
    );
  }

  releaseAll(time?: number): void {
    if (this.disposed) return;
    const releaseTime = time ?? Tone.now();
    this.body.triggerRelease(releaseTime);
    this.oddHarmonic.triggerRelease(releaseTime);
    this.breathEnv.triggerRelease(releaseTime);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.breathNoise.stop();
    } catch {
      // Ignore if already stopped
    }
    this.body.dispose();
    this.oddHarmonic.dispose();
    this.breathNoise.dispose();
    this.breathFilter.dispose();
    this.breathEnv.dispose();
    this.breathVolume.dispose();
    this.masterGain.dispose();
    this.reverb.dispose();
    this.limiter.dispose();
  }
}

const GUITAR_MIN_FREQ_HZ = 75;
const GUITAR_MAX_FREQ_HZ = 2200;

/**
 * Acoustic nylon/steel plucked guitar voice built on Karplus-Strong waveguide
 * (`Tone.PluckSynth`) with warm body resonance (220 Hz) and string presence (2400 Hz).
 * Falls back gracefully to a plucked `Tone.Synth` if `PluckSynth` is unavailable.
 */
export class GuitarSynth implements InstrumentVoice {
  private readonly pluck: Tone.PluckSynth | Tone.Synth;
  private readonly bodyFilter: Tone.Filter;
  private readonly presenceFilter: Tone.Filter;
  private readonly masterGain: Tone.Gain;
  private readonly reverb: Tone.Reverb;
  private readonly limiter: Tone.Limiter;
  private disposed = false;

  constructor() {
    this.limiter = new Tone.Limiter(LIMITER_THRESHOLD_DB).toDestination();
    this.reverb = new Tone.Reverb({
      decay: 1.5,
      wet: 0.16,
    }).connect(this.limiter);
    this.masterGain = new Tone.Gain(0.88).connect(this.reverb);

    this.presenceFilter = new Tone.Filter({
      type: 'peaking',
      frequency: 2400,
      Q: 1.4,
      gain: 3.0,
    }).connect(this.masterGain);

    this.bodyFilter = new Tone.Filter({
      type: 'peaking',
      frequency: 220,
      Q: 1.2,
      gain: 4.5,
    }).connect(this.presenceFilter);

    this.pluck = this.createPluckNode().connect(this.bodyFilter);
  }

  private createPluckNode(): Tone.PluckSynth | Tone.Synth {
    try {
      if (typeof Tone.PluckSynth === 'function') {
        return new Tone.PluckSynth({
          attackNoise: 1.1,
          dampening: 3600,
          resonance: 0.94,
        });
      }
    } catch {
      // Fallback below for environments without Karplus-Strong support
    }
    return new Tone.Synth({
      oscillator: { type: 'triangle' },
      envelope: {
        attack: 0.004,
        decay: 0.75,
        sustain: 0.04,
        release: 0.3,
      },
    });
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

    if (typeof this.pluck.triggerAttackRelease === 'function') {
      this.pluck.triggerAttackRelease(clampedFreq, safeDuration, startTime);
    } else {
      this.pluck.triggerAttack(clampedFreq, startTime);
    }
  }

  releaseAll(time?: number): void {
    if (this.disposed) return;
    const releaseTime = time ?? Tone.now();
    if (typeof this.pluck.triggerRelease === 'function') {
      this.pluck.triggerRelease(releaseTime);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.pluck.dispose();
    this.bodyFilter.dispose();
    this.presenceFilter.dispose();
    this.masterGain.dispose();
    this.reverb.dispose();
    this.limiter.dispose();
  }
}

export function createInstrumentVoice(kind: InstrumentKind): InstrumentVoice {
  switch (kind) {
    case 'piano':
      return new PianoSynth();
    case 'recorder':
      return new RecorderSynth();
    case 'guitar':
      return new GuitarSynth();
    case 'bansuri':
    default:
      return new BansuriSynth();
  }
}
