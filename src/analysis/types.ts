import type { DifficultyLevel } from '../music/types';

export interface TranscribeOptions {
  difficulty: DifficultyLevel;
  tonicOverrideMidi?: number | null;
  title?: string;
  artist?: string;
  maxDurationSec?: number;
  onProgress?: (progress: number, stage: string) => void;
}

export interface ParsedSongLink {
  kind: 'youtube' | 'spotify' | 'audio_url' | 'query';
  rawInput: string;
  embedUrl?: string;
  videoOrTrackId?: string;
  normalizedUrl?: string;
}

export interface GeminiGenerateOptions {
  apiKey: string;
  input: string;
  parsedLink?: ParsedSongLink;
  audioBlob?: Blob;
  difficulty: DifficultyLevel;
  fluteName?: string;
}
