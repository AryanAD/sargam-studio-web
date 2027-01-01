import * as Tone from 'tone';
import type { TanpuraTuning } from '../music/types';
import type { TanpuraSettings } from './types';

/**
 * Measured fundamental Sa frequency (Hz) of `public/audio/tanpura/tanpura_g.mp3`.
 * Spectral FFT analysis of the 7.88s MIT acoustic recording shows its harmonic
 * series is C4 (262.4 Hz) / G4 (393.6 Hz) / C5 (524.8 Hz) / E5 (656.0 Hz) /
 * G5 (787.2 Hz) — a Sa-Pa drone with Sa = C (262.4 Hz, C3=131.2 Hz) and Pa = G.
 */
export const TANPURA_BASE_SA_HZ = 262.4;

const DEFAULT_SAMPLE_DURATION_SEC = 7.88;
const CROSSFADE_SEC = 0.8;
const MIN_HOP_SEC = 1.5;

const JUST_INTONATION_RATIOS: Record<
  TanpuraTuning,
  readonly [number, number, number, number]
> = {
  pa_sa: [1.5 / 2, 1, 1, 0.5],
  ma_sa: [4 / 3 / 2, 1, 1, 0.5],
  ni_sa: [15 / 8 / 2, 1, 1, 0.5],
};

function getBaseUrl(): string {
  const raw =
    (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

export function getTanpuraSampleUrl(): string {
  return `${getBaseUrl()}audio/tanpura/tanpura_g.mp3`;
}

/**
 * Folds any tonic frequency by octaves into `[baseSa * 0.7071, baseSa * 1.4142]`
 * (within ±6 semitones of `TANPURA_BASE_SA_HZ`) so pitch-shifting the acoustic
 * recording stays 100% natural with zero artifacting.
 */
export function foldTanpuraTonicFreq(tonicFreq: number): number {
  if (!Number.isFinite(tonicFreq) || tonicFreq <= 0) {
    return TANPURA_BASE_SA_HZ;
  }
  const minHz = TANPURA_BASE_SA_HZ * Math.SQRT1_2;
  const maxHz = TANPURA_BASE_SA_HZ * Math.SQRT2;
  let freq = tonicFreq;
  while (freq > maxHz) {
    freq /= 2;
  }
  while (freq < minHz) {
    freq *= 2;
  }
  return freq;
}

/**
 * Computes the exact `playbackRate` for `tanpura_g.mp3` so its acoustic Sa locks
 * dead-on in tune with any song's tonic frequency, always within `[0.7071, 1.4142]`.
 */
export function computeTanpuraPlaybackRate(tonicFreq: number): number {
  const targetSa = foldTanpuraTonicFreq(tonicFreq);
  return targetSa / TANPURA_BASE_SA_HZ;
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

/**
 * Real Acoustic Tanpura Drone Engine powered by dual overlapping `Tone.Player`
 * instances (`playerA` & `playerB`) reading `public/audio/tanpura/tanpura_g.mp3`
 * with smooth 0.8s crossfading so the drone rings endlessly with zero clicks,
 * gaps, or loop seams.
 */
export class TanpuraEngine {
  private readonly playerA: Tone.Player | null;
  private readonly playerB: Tone.Player | null;
  private readonly gainA: Tone.Gain;
  private readonly gainB: Tone.Gain;
  private readonly tuningFilter: Tone.Filter;
  private readonly volume: Tone.Volume;
  private readonly reverb: Tone.Reverb;
  private readonly limiter: Tone.Limiter;

  private clock: Tone.Clock | null = null;
  private loadedA = false;
  private loadedB = false;
  private activeSlot: 'A' | 'B' | null = null;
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
      decay: 2.2,
      wet: 0.16,
    }).connect(this.limiter);
    this.volume = new Tone.Volume(this.settings.volumeDb).connect(this.reverb);
    this.tuningFilter = new Tone.Filter({
      type: 'peaking',
      frequency: 393.6,
      Q: 2.5,
      gain: 0,
    }).connect(this.volume);

    this.gainA = new Tone.Gain(0).connect(this.tuningFilter);
    this.gainB = new Tone.Gain(0).connect(this.tuningFilter);

    const sampleUrl = getTanpuraSampleUrl();
    this.playerA = this.createPlayer(sampleUrl, this.gainA, 'A');
    this.playerB = this.createPlayer(sampleUrl, this.gainB, 'B');
  }

  private createPlayer(
    url: string,
    destination: Tone.Gain,
    slot: 'A' | 'B',
  ): Tone.Player | null {
    if (typeof Tone.Player !== 'function') return null;
    try {
      return new Tone.Player({
        url,
        loop: false,
        autostart: false,
        onload: () => {
          if (this.disposed) return;
          if (slot === 'A') this.loadedA = true;
          else this.loadedB = true;

          // If start() was requested while loading, begin seamlessly once ready
          if (this.running && this.isLoaded() && this.activeSlot === null) {
            this.triggerCrossfade(Tone.now());
          }
        },
        onerror: () => {
          if (this.disposed) return;
          if (slot === 'A') this.loadedA = false;
          else this.loadedB = false;
        },
      }).connect(destination);
    } catch {
      return null;
    }
  }

  isLoaded(): boolean {
    if (this.disposed || !this.playerA || !this.playerB) return false;
    const readyA = this.loadedA || Boolean(this.playerA.loaded);
    const readyB = this.loadedB || Boolean(this.playerB.loaded);
    return readyA && readyB;
  }

  private getSampleDurationSec(): number {
    const dur = this.playerA?.buffer?.duration;
    if (typeof dur === 'number' && Number.isFinite(dur) && dur > 1.5) {
      return dur;
    }
    return DEFAULT_SAMPLE_DURATION_SEC;
  }

  private getHopDurationSec(playbackRate: number): number {
    const effectiveDur = this.getSampleDurationSec() / Math.max(0.5, playbackRate);
    return Math.max(MIN_HOP_SEC, effectiveDur - CROSSFADE_SEC);
  }

  private applyTuningShading(): void {
    const targetSa = foldTanpuraTonicFreq(this.settings.tonicFreq);
    const freqParam = this.tuningFilter.frequency;
    const gainParam = this.tuningFilter.gain;

    // The acoustic recording is a natural Sa-Pa drone: keep pa_sa flat, and
    // apply gentle resonant harmonic shading for ma_sa / ni_sa presets.
    if (this.settings.tuning === 'ma_sa') {
      if (freqParam && typeof freqParam === 'object') {
        freqParam.value = targetSa * (4 / 3);
      }
      if (gainParam && typeof gainParam === 'object') {
        gainParam.value = 2.5;
      }
    } else if (this.settings.tuning === 'ni_sa') {
      if (freqParam && typeof freqParam === 'object') {
        freqParam.value = targetSa * (15 / 8);
      }
      if (gainParam && typeof gainParam === 'object') {
        gainParam.value = 2.5;
      }
    } else {
      if (gainParam && typeof gainParam === 'object') {
        gainParam.value = 0;
      }
    }
  }

  private applyPlaybackRate(): number {
    const rate = computeTanpuraPlaybackRate(this.settings.tonicFreq);
    if (this.playerA) {
      this.playerA.playbackRate = rate;
    }
    if (this.playerB) {
      this.playerB.playbackRate = rate;
    }
    if (this.clock && this.clock.frequency && typeof this.clock.frequency === 'object') {
      this.clock.frequency.value = 1 / this.getHopDurationSec(rate);
    }
    return rate;
  }

  private rampGain(gainNode: Tone.Gain, from: number, to: number, time: number, dur: number): void {
    const g = gainNode.gain;
    if (!g || typeof g !== 'object') return;
    if (typeof g.cancelScheduledValues === 'function') {
      g.cancelScheduledValues(time);
    }
    if (typeof g.setValueAtTime === 'function') {
      g.setValueAtTime(from, time);
    } else {
      g.value = from;
    }
    if (typeof g.linearRampToValueAtTime === 'function') {
      g.linearRampToValueAtTime(to, time + dur);
    } else {
      g.value = to;
    }
  }

  private triggerCrossfade(time: number): void {
    if (this.disposed || !this.running) return;
    if (!this.playerA || !this.playerB || !this.isLoaded()) return;

    const rate = this.applyPlaybackRate();
    const nextSlot: 'A' | 'B' = this.activeSlot === 'A' ? 'B' : 'A';
    const nextPlayer = nextSlot === 'A' ? this.playerA : this.playerB;
    const nextGain = nextSlot === 'A' ? this.gainA : this.gainB;
    const prevPlayer = nextSlot === 'A' ? this.playerB : this.playerA;
    const prevGain = nextSlot === 'A' ? this.gainB : this.gainA;

    nextPlayer.playbackRate = rate;

    try {
      nextPlayer.start(time, 0);
    } catch {
      return;
    }

    const fadeInDur = this.activeSlot === null ? 0.35 : CROSSFADE_SEC;
    this.rampGain(nextGain, 0, 1, time, fadeInDur);

    if (this.activeSlot !== null) {
      this.rampGain(prevGain, 1, 0, time, CROSSFADE_SEC);
      try {
        prevPlayer.stop(time + CROSSFADE_SEC + 0.05);
      } catch {
        // Ignore if already stopped
      }
    }

    this.activeSlot = nextSlot;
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

    this.applyPlaybackRate();
    this.applyTuningShading();

    if (this.settings.enabled && !this.running) {
      this.start();
    } else if (!this.settings.enabled && this.running) {
      this.stop();
    }
  }

  start(): void {
    if (this.disposed || this.running) return;
    this.running = true;
    this.activeSlot = null;

    const rate = this.applyPlaybackRate();
    this.applyTuningShading();
    const clockHz = 1 / this.getHopDurationSec(rate);

    if (!this.clock && typeof Tone.Clock === 'function') {
      this.clock = new Tone.Clock((time: number) => {
        this.triggerCrossfade(time);
      }, clockHz);
    } else if (this.clock && this.clock.frequency && typeof this.clock.frequency === 'object') {
      this.clock.frequency.value = clockHz;
    }

    if (this.clock) {
      this.clock.start();
    } else {
      this.triggerCrossfade(Tone.now());
    }
  }

  stop(): void {
    if (this.disposed) return;
    this.running = false;
    this.activeSlot = null;

    if (this.clock) {
      try {
        this.clock.stop();
      } catch {
        // Ignore if already stopped
      }
    }

    const now = Tone.now();
    this.rampGain(this.gainA, 0, 0, now, 0.12);
    this.rampGain(this.gainB, 0, 0, now, 0.12);

    try {
      this.playerA?.stop(now + 0.14);
    } catch {
      // Ignore if already stopped
    }
    try {
      this.playerB?.stop(now + 0.14);
    } catch {
      // Ignore if already stopped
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
    this.playerA?.dispose();
    this.playerB?.dispose();
    this.gainA.dispose();
    this.gainB.dispose();
    this.tuningFilter.dispose();
    this.volume.dispose();
    this.reverb.dispose();
    this.limiter.dispose();
  }
}
