import type {
  FluteProfile,
  InstrumentKind,
  ResolvedNote,
  TaalId,
  TanpuraTuning,
} from '../music/types';

export type PlaybackState = 'idle' | 'playing' | 'paused';

export interface PlaybackCallbacks {
  onNoteStart?: (note: ResolvedNote, index: number) => void;
  onStateChange?: (state: PlaybackState) => void;
  onComplete?: () => void;
}

export interface TanpuraSettings {
  enabled: boolean;
  tuning: TanpuraTuning;
  tonicFreq: number;
  volumeDb: number;
}

export interface TaalSettings {
  taal: TaalId;
  volumeDb: number;
}

export interface BansuriPlayerAPI {
  ensureStarted(): Promise<void>;
  playSingleNote(freq: number, durationSec: number, glideFromFreq?: number): Promise<void>;
  playSection(
    notes: readonly ResolvedNote[],
    bpm: number,
    callbacks?: PlaybackCallbacks,
  ): Promise<void>;
  setBpm(bpm: number): void;
  setInstrument(instrument: InstrumentKind): void;
  getInstrument(): InstrumentKind;
  setTanpura(options: TanpuraSettings): void;
  setTaal(options: TaalSettings): void;
  getSamplesLoading?(): boolean;
  onSamplesLoadingChange?(listener: (loading: boolean) => void): () => void;
  stop(): void;
  dispose(): void;
}

export type StudioPlayerAPI = BansuriPlayerAPI;

export interface MicPitchReading {
  freq: number;
  clarity: number;
  midi: number;
  centsOff: number;
  westernNote: string;
  rms: number;
}

export interface FluteDetectionResult {
  freq: number;
  saMidi: number;
  westernNote: string;
  matchedProfileId: string | null;
  suggestedProfile: FluteProfile;
}

export interface MicTunerAPI {
  start(
    onReading: (reading: MicPitchReading) => void,
    onError?: (error: Error) => void,
  ): Promise<void>;
  stop(): void;
  isRunning(): boolean;
}
