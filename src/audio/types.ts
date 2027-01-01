import type { ResolvedNote } from '../music/types';

export type PlaybackState = 'idle' | 'playing' | 'paused';

export interface PlaybackCallbacks {
  onNoteStart?: (note: ResolvedNote, index: number) => void;
  onStateChange?: (state: PlaybackState) => void;
  onComplete?: () => void;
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
  stop(): void;
  dispose(): void;
}
