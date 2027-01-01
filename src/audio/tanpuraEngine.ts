import * as Tone from 'tone';
import type { TanpuraTuning } from '../music/types';
import type { TanpuraSettings } from './types';

const JUST_INTONATION_RATIOS: Record<
  TanpuraTuning,
  readonly [number, number, number, number]
> = {
  pa_sa: [1.5 / 2, 1, 1, 0.5],
  ma_sa: [4 / 3 / 2, 1, 1, 0.5],
  ni_sa: [15 / 8 / 2, 1, 1, 0.5],
};

const PLUCK_INTERVAL_SEC = 1.1;
const PLUCK_RATE_HZ = 1 / PLUCK_INTERVAL_SEC;
const JAWARI_SWEEP_START_HZ = 2600;
const JAWARI_SWEEP_END_HZ = 650;
const JAWARI_SWEEP_SEC = 3.2;
const STRING_DECAY_SEC = 3.4;

/**
 * Folds high tonic frequencies down by octaves so the Tanpura drone sits
 * comfortably in its warm bass-mid register (~130–400 Hz, with bass Sa ~130–294 Hz).
 */
export function foldTanpuraTonicFreq(tonicFreq: number): number {
  if (!Number.isFinite(tonicFreq) || tonicFreq <= 0) return 220;
  let freq = tonicFreq;
  while (freq > 400) {
    freq /= 2;
  }
  while (freq < 130) {
    freq *= 2;
  }
  return freq;
}

export function getTanpuraStringFrequencies(
  tonicFreq: number,
  tuning: TanpuraTuning,
): readonly [number, number, number, number] {
  const base = foldTanpuraTonicFreq(tonicFreq);
  const ratios = JUST_INTONATION_RATIOS[tuning] ?? JUST_INTONATION_RATIOS.pa_sa;
  return [
    base * ratios[0],
    base * ratios[1],
    base * ratios[2],
    base * ratios[3],
  ];
}

interface StringVoice {
  synth: Tone.Synth;
  jawariFilter: Tone.Filter;
}

/**
 * Authentic 4-string Indian Tanpura drone engine with shimmering *jawari*
 * formant sweeps and Web Audio lookahead clock scheduling (zero raw setTimeout).
 */
export class TanpuraEngine {
  private readonly voices: StringVoice[] = [];
  private readonly lowpass: Tone.Filter;
  private readonly volume: Tone.Volume;
  private readonly reverb: Tone.Reverb;
  private readonly limiter: Tone.Limiter;
  private clock: Tone.Clock | null = null;
  private stringIndex = 0;
  private running = false;
  private disposed = false;

  private settings: TanpuraSettings = {
    enabled: false,
    tuning: 'pa_sa',
    tonicFreq: 261.63,
    volumeDb: -16,
  };

  constructor() {
    this.limiter = new Tone.Limiter(-2).toDestination();
    this.reverb = new Tone.Reverb({
      decay: 2.8,
      wet: 0.34,
    }).connect(this.limiter);
    this.volume = new Tone.Volume(this.settings.volumeDb).connect(this.reverb);
    this.lowpass = new Tone.Filter({
      type: 'lowpass',
      frequency: 2400,
      Q: 0.7,
    }).connect(this.volume);

    for (let i = 0; i < 4; i += 1) {
      const jawariFilter = new Tone.Filter({
        type: 'bandpass',
        frequency: JAWARI_SWEEP_START_HZ,
        Q: 2.0,
      }).connect(this.lowpass);

      const synth = new Tone.Synth({
        oscillator: { type: 'sawtooth' },
        envelope: {
          attack: 0.06,
          decay: STRING_DECAY_SEC,
          sustain: 0.05,
          release: 1.2,
        },
      }).connect(jawariFilter);

      this.voices.push({ synth, jawariFilter });
    }
  }

  private pluckNextString(time: number): void {
    if (this.disposed || !this.running) return;
    const freqs = getTanpuraStringFrequencies(
      this.settings.tonicFreq,
      this.settings.tuning,
    );
    const idx = this.stringIndex % 4;
    this.stringIndex = (this.stringIndex + 1) % 4;

    const voice = this.voices[idx];
    const freq = freqs[idx];
    if (!voice || !Number.isFinite(freq) || freq <= 0) return;

    const filterFreq = voice.jawariFilter.frequency;
    if (typeof filterFreq?.setValueAtTime === 'function') {
      filterFreq.setValueAtTime(JAWARI_SWEEP_START_HZ, time);
    }
    if (typeof filterFreq?.exponentialRampToValueAtTime === 'function') {
      filterFreq.exponentialRampToValueAtTime(
        JAWARI_SWEEP_END_HZ,
        time + JAWARI_SWEEP_SEC,
      );
    }

    voice.synth.triggerAttackRelease(freq, STRING_DECAY_SEC, time);
  }

  configure(settings: TanpuraSettings): void {
    if (this.disposed) return;

    const safeVolumeDb = Number.isFinite(settings.volumeDb)
      ? Math.min(0, Math.max(-48, settings.volumeDb))
      : this.settings.volumeDb;
    const safeTonic =
      Number.isFinite(settings.tonicFreq) && settings.tonicFreq > 0
        ? settings.tonicFreq
        : this.settings.tonicFreq;

    this.settings = {
      enabled: Boolean(settings.enabled),
      tuning: settings.tuning,
      tonicFreq: safeTonic,
      volumeDb: safeVolumeDb,
    };

    if (this.volume.volume && typeof this.volume.volume === 'object') {
      if (typeof this.volume.volume.rampTo === 'function') {
        this.volume.volume.rampTo(safeVolumeDb, 0.08);
      } else {
        this.volume.volume.value = safeVolumeDb;
      }
    }

    if (this.settings.enabled && !this.running) {
      this.start();
    } else if (!this.settings.enabled && this.running) {
      this.stop();
    }
  }

  start(): void {
    if (this.disposed || this.running) return;
    this.running = true;
    this.stringIndex = 0;

    if (!this.clock && typeof Tone.Clock === 'function') {
      this.clock = new Tone.Clock((time: number) => {
        this.pluckNextString(time);
      }, PLUCK_RATE_HZ);
    }

    if (this.clock) {
      this.clock.start();
    } else {
      // Fallback for minimal test environments without Tone.Clock
      this.pluckNextString(Tone.now());
    }
  }

  stop(): void {
    if (this.disposed) return;
    this.running = false;
    if (this.clock) {
      try {
        this.clock.stop();
      } catch {
        // Ignore if already stopped
      }
    }
    const now = Tone.now();
    for (const voice of this.voices) {
      if (typeof voice.synth.triggerRelease === 'function') {
        voice.synth.triggerRelease(now);
      }
    }
  }

  isRunning(): boolean {
    return this.running;
  }

  dispose(): void {
    if (this.disposed) return;
    this.stop();
    this.disposed = true;
    this.clock?.dispose();
    this.clock = null;
    for (const voice of this.voices) {
      voice.synth.dispose();
      voice.jawariFilter.dispose();
    }
    this.lowpass.dispose();
    this.volume.dispose();
    this.reverb.dispose();
    this.limiter.dispose();
  }
}
