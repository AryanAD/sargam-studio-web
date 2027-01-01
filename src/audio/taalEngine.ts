import * as Tone from 'tone';
import type { TaalId } from '../music/types';
import type { TaalSettings } from './types';

type TablaBol =
  | 'sam_click'
  | 'click'
  | 'dha'
  | 'dhi'
  | 'dhin'
  | 'ge'
  | 'na'
  | 'ti'
  | 'tin'
  | 'ta'
  | 'tu'
  | 'ka';

type TablaSampleKey =
  | 'dha'
  | 'dhin'
  | 'ge'
  | 'ke'
  | 'na'
  | 'ta'
  | 'ti'
  | 'tin'
  | 'tun';

export const TAAL_PATTERNS: Record<Exclude<TaalId, 'off'>, readonly TablaBol[]> = {
  metronome: ['sam_click', 'click', 'click', 'click'],
  keherwa: ['dha', 'ge', 'na', 'ti', 'na', 'ka', 'dhi', 'na'],
  dadra: ['dha', 'dhi', 'na', 'dha', 'tu', 'na'],
  teentaal: [
    'dha',
    'dhin',
    'dhin',
    'dha',
    'dha',
    'dhin',
    'dhin',
    'dha',
    'dha',
    'tin',
    'tin',
    'ta',
    'ta',
    'dhin',
    'dhin',
    'dha',
  ],
  rupak: ['tin', 'tin', 'na', 'dhi', 'na', 'dhi', 'na'],
};

const BOL_TO_SAMPLE: Record<
  Exclude<TablaBol, 'sam_click' | 'click'>,
  TablaSampleKey
> = {
  dha: 'dha',
  dhi: 'dhin',
  dhin: 'dhin',
  ge: 'ge',
  na: 'na',
  ta: 'ta',
  ti: 'ti',
  tin: 'tin',
  tu: 'tun',
  ka: 'ke',
};

/**
 * Per-stroke gain normalization (dB) tuned from measured RMS/peak levels of the
 * acoustic Tabla samples: warm bass punch on dha/dhin/ge, crisp ringing treble
 * on na/ta/tin/tun, and controlled dry slaps on ti/ke.
 */
const SAMPLE_GAIN_DB: Record<TablaSampleKey, number> = {
  dha: 1.5,
  dhin: 1.0,
  ge: 2.0,
  na: 0.5,
  ta: 0.5,
  tin: 1.0,
  tun: 0.5,
  ti: -2.5,
  ke: -2.5,
};

const SAM_ACCENT_DB = 1.5;

function getBaseUrl(): string {
  const raw =
    (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

export function getTablaSampleUrls(): Record<TablaSampleKey, string> {
  const prefix = `${getBaseUrl()}audio/tabla/`;
  return {
    dha: `${prefix}dha.mp3`,
    dhin: `${prefix}dhin.mp3`,
    ge: `${prefix}ge.mp3`,
    ke: `${prefix}ke.mp3`,
    na: `${prefix}na.mp3`,
    ta: `${prefix}ta.mp3`,
    ti: `${prefix}ti.mp3`,
    tin: `${prefix}tin.mp3`,
    tun: `${prefix}tun.mp3`,
  };
}

type TransportLike = ReturnType<typeof Tone.getTransport>;

/**
 * Transport-synced Real Acoustic Tabla & Wooden Metronome rhythm engine.
 *
 * - Tabla patterns trigger real MIT-licensed acoustic Tabla stroke recordings
 *   (`public/audio/tabla/*.mp3`) via `Tone.Players`.
 * - Metronome (`4/4`) uses a crisp, natural wooden-click impulse + clean
 *   zero-sweep sine ping (1050 Hz Sam / 780 Hz beat).
 * - Locked directly to `Tone.getTransport()` beat ticks (`scheduleRepeat` at `'4n'`)
 *   so BPM changes stay perfectly synced.
 */
export class TaalEngine {
  private readonly players: Tone.Players | null;
  private readonly clickPing: Tone.Synth;
  private readonly clickImpulse: Tone.NoiseSynth;
  private readonly clickFilter: Tone.Filter;
  private readonly volume: Tone.Volume;
  private readonly limiter: Tone.Limiter;

  private settings: TaalSettings = {
    taal: 'off',
    volumeDb: -10,
  };

  private samplesLoaded = false;
  private repeatEventId: number | null = null;
  private boundTransport: TransportLike | null = null;
  private beatIndex = 0;
  private disposed = false;

  constructor() {
    this.limiter = new Tone.Limiter(-2).toDestination();
    this.volume = new Tone.Volume(this.settings.volumeDb).connect(this.limiter);

    this.players = this.createPlayers();

    // Natural wooden metronome click: short high-Q bandpass impulse + clean
    // zero-pitch-sweep sine ping at 1050 Hz (Sam) / 780 Hz (beat)
    this.clickPing = new Tone.Synth({
      oscillator: { type: 'sine' },
      envelope: {
        attack: 0.001,
        decay: 0.028,
        sustain: 0,
        release: 0.015,
      },
    }).connect(this.volume);

    this.clickFilter = new Tone.Filter({
      type: 'bandpass',
      frequency: 2400,
      Q: 6.0,
    }).connect(this.volume);

    this.clickImpulse = new Tone.NoiseSynth({
      noise: { type: 'white' },
      volume: -10,
      envelope: {
        attack: 0.001,
        decay: 0.014,
        sustain: 0,
        release: 0.01,
      },
    }).connect(this.clickFilter);
  }

  private createPlayers(): Tone.Players | null {
    if (typeof Tone.Players !== 'function') return null;
    try {
      return new Tone.Players({
        urls: getTablaSampleUrls(),
        onload: () => {
          if (!this.disposed) {
            this.samplesLoaded = true;
          }
        },
        onerror: () => {
          if (!this.disposed) {
            this.samplesLoaded = false;
          }
        },
      }).connect(this.volume);
    } catch {
      return null;
    }
  }

  isLoaded(): boolean {
    return (
      !this.disposed &&
      this.players !== null &&
      (this.samplesLoaded || Boolean(this.players.loaded))
    );
  }

  private triggerMetronome(isSam: boolean, time: number): void {
    const pingFreq = isSam ? 1050 : 780;
    const velocity = isSam ? 0.85 : 0.55;
    this.clickPing.triggerAttackRelease(pingFreq, 0.028, time, velocity);
    this.clickImpulse.triggerAttackRelease(0.014, time, velocity * 0.7);
  }

  private triggerBol(bol: TablaBol, time: number, isSam: boolean): void {
    if (bol === 'sam_click' || bol === 'click') {
      this.triggerMetronome(bol === 'sam_click', time);
      return;
    }

    if (!this.players || !this.isLoaded()) return;

    const sampleKey = BOL_TO_SAMPLE[bol];
    if (!sampleKey || !this.players.has(sampleKey)) return;

    try {
      const player = this.players.player(sampleKey);
      const targetDb =
        SAMPLE_GAIN_DB[sampleKey] + (isSam ? SAM_ACCENT_DB : 0);
      if (player.volume && typeof player.volume === 'object') {
        player.volume.value = targetDb;
      }
      player.start(time);
    } catch {
      // Gracefully ignore unloaded buffer or mock timing issues
    }
  }

  configure(settings: TaalSettings): void {
    if (this.disposed) return;

    const safeVolumeDb = Number.isFinite(settings.volumeDb)
      ? Math.min(0, Math.max(-48, settings.volumeDb))
      : this.settings.volumeDb;

    const prevTaal = this.settings.taal;
    this.settings = {
      taal: settings.taal,
      volumeDb: safeVolumeDb,
    };

    if (this.volume.volume && typeof this.volume.volume === 'object') {
      if (typeof this.volume.volume.rampTo === 'function') {
        this.volume.volume.rampTo(safeVolumeDb, 0.08);
      } else {
        this.volume.volume.value = safeVolumeDb;
      }
    }

    if (this.settings.taal === 'off') {
      this.clear();
    } else if (prevTaal !== this.settings.taal) {
      this.beatIndex = 0;
      if (this.boundTransport && this.repeatEventId === null) {
        this.scheduleLoop(this.boundTransport);
      }
    }
  }

  scheduleLoop(transport: TransportLike): void {
    if (this.disposed) return;
    this.clear();
    this.boundTransport = transport;
    this.beatIndex = 0;

    if (this.settings.taal === 'off') return;
    if (typeof transport.scheduleRepeat !== 'function') return;

    this.repeatEventId = transport.scheduleRepeat(
      (time: number) => {
        if (this.disposed || this.settings.taal === 'off') return;
        const pattern = TAAL_PATTERNS[this.settings.taal];
        if (!pattern || pattern.length === 0) return;

        const step = this.beatIndex % pattern.length;
        const bol = pattern[step];
        this.beatIndex = (this.beatIndex + 1) % pattern.length;
        this.triggerBol(bol, time, step === 0);
      },
      '4n',
      0,
    );
  }

  clear(): void {
    if (this.repeatEventId !== null && this.boundTransport) {
      this.boundTransport.clear(this.repeatEventId);
    }
    this.repeatEventId = null;
    this.beatIndex = 0;
  }

  getSettings(): TaalSettings {
    return { ...this.settings };
  }

  dispose(): void {
    if (this.disposed) return;
    this.clear();
    this.boundTransport = null;
    this.disposed = true;
    this.players?.dispose();
    this.clickPing.dispose();
    this.clickImpulse.dispose();
    this.clickFilter.dispose();
    this.volume.dispose();
    this.limiter.dispose();
  }
}
