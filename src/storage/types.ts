import type {
  BansuriFingeringMode,
  FluteProfile,
  NotationMode,
  ResolvedNote,
  SongDocumentV2,
  SongSection,
} from '../music/types';

export interface PdfExportOptions {
  song: SongDocumentV2;
  bpm: number;
  fluteProfile: FluteProfile;
  fingeringMode: BansuriFingeringMode;
  notation: NotationMode;
  resolvedSections: ReadonlyArray<{ section: SongSection; notes: readonly ResolvedNote[] }>;
}

export interface PdfExportResult {
  filename: string;
  method: 'share' | 'download' | 'preview';
  byteLength: number;
}
