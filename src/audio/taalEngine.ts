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

type TransportLike = ReturnType<typeof Tone.getTransport>;

/**
 * Transport-synced Tabla & Metronome rhythm engine.
 * Locked directly to `Tone.getTransport()` beat ticks so BPM changes stay in sync.
 */
export class TaalEngine {
  private readonly dayan: Tone.MembraneSynth;
  private readonly bayan: Tone.MembraneSynth;
  private readonly slap: Tone.NoiseSynth;
  private readonly slapFilter: Tone.Filter;
  private readonly volume: Tone.Volume;
  private readonly limiter: Tone.Limiter;

  private settings: TaalSettings = {
    taal: 'off',
    volumeDb: -10,
  };

  private repeatEventId: number | null = null;
  private boundTransport: TransportLike | null = null;
  private beatIndex = 0;
  private disposed = false;

  constructor() {
    this.limiter = new Tone.Limiter(-2).toDestination();
    this.volume = new Tone.Volume(this.settings.volumeDb).connect(this.limiter);

    this.dayan = new Tone.MembraneSynth({
      pitchDecay: 0.02,
      octaves: 1.8,
      oscillator: { type: 'sine' },
      envelope: {
        attack: 0.002,
        decay: 0.16,
        sustain: 0.01,
        release: 0.12,
      },
    }).connect(this.volume);

    this.bayan = new Tone.MembraneSynth({
      pitchDecay: 0.055,
      octaves: 2.5,
      oscillator: { type: 'sine' },
      envelope: {
        attack: 0.005,
        decay: 0.28,
        sustain: 0.02,
        release: 0.18,
      },
    }).connect(this.volume);

    this.slapFilter = new Tone.Filter({
      type: 'bandpass',
      frequency: 1850,
      Q: 2.4,
    }).connect(this.volume);

    this.slap = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: {
        attack: 0.001,
        decay: 0.035,
        sustain: 0,
        release: 0.02,
      },
    }).connect(this.slapFilter);
  }

  private triggerBol(bol: TablaBol, time: number, isSam: boolean): void {
    const accent = isSam ? 0.95 : 0.72;
    switch (bol) {
      case 'sam_click':
        this.dayan.triggerAttackRelease('G5', '32n', time, 0.9);
        break;
      case 'click':
        this.dayan.triggerAttackRelease('C5', '32n', time, 0.55);
        break;
      case 'dha':
        this.dayan.triggerAttackRelease('D4', '16n', time, accent);
        this.bayan.triggerAttackRelease('G2', '8n', time, accent);
        break;
      case 'dhi':
      case 'dhin':
        this.dayan.triggerAttackRelease('C4', '16n', time, accent * 0.9);
        this.bayan.triggerAttackRelease('F2', '8n', time, accent * 0.95);
        break;
      case 'ge':
        this.bayan.triggerAttackRelease('G2', '8n', time, 0.8);
        break;
      case 'na':
      case 'ta':
        this.dayan.triggerAttackRelease('D4', '16n', time, 0.75);
        break;
      case 'tin':
      case 'tu':
        this.dayan.triggerAttackRelease('E4', '16n', time, 0.7);
        break;
      case 'ti':
      case 'ka':
        this.slap.triggerAttackRelease('32n', time, 0.6);
        break;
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
    this.dayan.dispose();
    this.bayan.dispose();
    this.slap.dispose();
    this.slapFilter.dispose();
    this.volume.dispose();
    this.limiter.dispose();
  }
}
