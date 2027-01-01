import * as Tone from 'tone';

const DEFAULT_PORTAMENTO_SEC = 0.045;
const HARMONIC_VOLUME_DB = -18;
const BREATH_VOLUME_DB = -22;
const VIBRATO_RATE_HZ = 5.2;
const VIBRATO_DEPTH_CENTS = 6;
const REVERB_DECAY_SEC = 1.8;
const REVERB_WET = 0.16;
const LIMITER_THRESHOLD_DB = -2;

/**
 * Breathy Bansuri lead synthesizer built on Tone.js.
 *
 * Signal graph:
 *   fundamental (sine MonoSynth, portamento 45ms)  ──┐
 *   harmonic    (triangle MonoSynth, -18 dB, 2x)   ──┼──> masterGain ──> Reverb (1.8s, 16%) ──> Limiter (-2 dB) ──> Destination
 *   breathNoise (pink) -> bandpass -> env (-22 dB) ──┘
 *   vibrato LFO (5.2 Hz, ±6 cents) -> fundamental.detune & harmonic.detune
 */
export class BansuriSynth {
  private readonly fundamental: Tone.MonoSynth;
  private readonly harmonic: Tone.MonoSynth;
  private readonly vibrato: Tone.LFO;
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
      decay: REVERB_DECAY_SEC,
      wet: REVERB_WET,
    }).connect(this.limiter);
    this.masterGain = new Tone.Gain(0.85).connect(this.reverb);

    this.fundamental = new Tone.MonoSynth({
      oscillator: { type: 'sine' },
      portamento: DEFAULT_PORTAMENTO_SEC,
      filter: {
        type: 'lowpass',
        frequency: 2400,
        Q: 0.8,
      },
      filterEnvelope: {
        attack: 0.055,
        decay: 0.2,
        sustain: 0.85,
        release: 0.18,
        baseFrequency: 1200,
        octaves: 1.2,
      },
      envelope: {
        attack: 0.055,
        decay: 0.12,
        sustain: 0.85,
        release: 0.18,
      },
    }).connect(this.masterGain);

    this.harmonic = new Tone.MonoSynth({
      oscillator: { type: 'triangle' },
      portamento: DEFAULT_PORTAMENTO_SEC,
      volume: HARMONIC_VOLUME_DB,
      filter: {
        type: 'lowpass',
        frequency: 3200,
        Q: 0.7,
      },
      filterEnvelope: {
        attack: 0.06,
        decay: 0.18,
        sustain: 0.75,
        release: 0.16,
        baseFrequency: 1600,
        octaves: 1.0,
      },
      envelope: {
        attack: 0.06,
        decay: 0.15,
        sustain: 0.75,
        release: 0.16,
      },
    }).connect(this.masterGain);

    this.vibrato = new Tone.LFO({
      frequency: VIBRATO_RATE_HZ,
      min: -VIBRATO_DEPTH_CENTS,
      max: VIBRATO_DEPTH_CENTS,
    });
    this.vibrato.connect(this.fundamental.detune);
    this.vibrato.connect(this.harmonic.detune);
    this.vibrato.start();

    this.breathNoise = new Tone.Noise('pink');
    this.breathFilter = new Tone.Filter({
      type: 'bandpass',
      frequency: 1200,
      Q: 4.5,
    });
    this.breathEnv = new Tone.AmplitudeEnvelope({
      attack: 0.02,
      decay: 0.09,
      sustain: 0.04,
      release: 0.1,
    });
    this.breathVolume = new Tone.Volume(BREATH_VOLUME_DB);

    this.breathNoise.connect(this.breathFilter);
    this.breathFilter.connect(this.breathEnv);
    this.breathEnv.connect(this.breathVolume);
    this.breathVolume.connect(this.masterGain);
    this.breathNoise.start();
  }

  /**
   * Triggers a bamboo flute tone at the exact requested frequency (Hz).
   * Optional `glideFromFreq` produces a smooth *meend* pitch glide into `freq`.
   */
  triggerNote(
    freq: number,
    durationSec: number,
    time?: number,
    glideFromFreq?: number,
  ): void {
    if (this.disposed) return;
    if (!Number.isFinite(freq) || freq <= 0) return;
    if (!Number.isFinite(durationSec) || durationSec <= 0) return;

    const startTime = time ?? Tone.now();
    const safeDuration = Math.max(0.04, durationSec);
    const hasGlide =
      glideFromFreq !== undefined &&
      Number.isFinite(glideFromFreq) &&
      glideFromFreq > 0 &&
      Math.abs(glideFromFreq - freq) > 0.01;

    if (hasGlide) {
      const glideDuration = Math.min(0.09, safeDuration * 0.35);
      this.fundamental.triggerAttackRelease(glideFromFreq, safeDuration, startTime);
      this.fundamental.frequency.exponentialRampToValueAtTime(
        freq,
        startTime + glideDuration,
      );

      this.harmonic.triggerAttackRelease(glideFromFreq * 2, safeDuration, startTime);
      this.harmonic.frequency.exponentialRampToValueAtTime(
        freq * 2,
        startTime + glideDuration,
      );
    } else {
      this.fundamental.triggerAttackRelease(freq, safeDuration, startTime);
      this.harmonic.triggerAttackRelease(freq * 2, safeDuration, startTime);
    }

    const breathCenterHz = Math.min(12000, Math.max(300, freq * 2.2));
    this.breathFilter.frequency.setValueAtTime(breathCenterHz, startTime);
    this.breathEnv.triggerAttackRelease(Math.min(safeDuration, 0.25), startTime);
  }

  /** Releases all active envelopes cleanly without abrupt clicks. */
  releaseAll(time?: number): void {
    if (this.disposed) return;
    const releaseTime = time ?? Tone.now();
    this.fundamental.triggerRelease(releaseTime);
    this.harmonic.triggerRelease(releaseTime);
    this.breathEnv.triggerRelease(releaseTime);
  }

  /** Permanently disposes all underlying Web Audio / Tone.js nodes. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    try {
      this.vibrato.stop();
    } catch {
      // Ignore if already stopped
    }
    try {
      this.breathNoise.stop();
    } catch {
      // Ignore if already stopped
    }

    this.fundamental.dispose();
    this.harmonic.dispose();
    this.vibrato.dispose();
    this.breathNoise.dispose();
    this.breathFilter.dispose();
    this.breathEnv.dispose();
    this.breathVolume.dispose();
    this.masterGain.dispose();
    this.reverb.dispose();
    this.limiter.dispose();
  }
}
