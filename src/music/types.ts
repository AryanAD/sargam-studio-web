export type SwaraKey =
  | '.P'
  | '.d'
  | '.D'
  | '.n'
  | '.N'
  | 'S'
  | 'r'
  | 'R'
  | 'g'
  | 'G'
  | 'm'
  | 'M'
  | 'P'
  | 'd'
  | 'D'
  | 'n'
  | 'N'
  | "S'"
  | "r'"
  | "R'"
  | "g'"
  | "G'"
  | "m'"
  | "M'"
  | "P'";

export type NotationMode = 'devanagari' | 'english' | 'western';
export type BansuriFingeringMode = 'hindustani_3_closed' | 'beginner_6_closed';
export type InstrumentKind = 'bansuri' | 'piano' | 'recorder' | 'guitar';
export type DifficultyLevel = 'beginner' | 'intermediate' | 'pro';
export type SongCategory = 'alankar' | 'raag' | 'hindi' | 'nepali' | 'my_notes';
export type TaalId = 'off' | 'metronome' | 'keherwa' | 'dadra' | 'teentaal' | 'rupak';
export type TanpuraTuning = 'pa_sa' | 'ma_sa' | 'ni_sa';

/** 0 = Open, 0.5 = Half-hole (15–25% vent), 1 = Closed */
export type HoleState = 0 | 0.5 | 1;

export type BreathPressure = 'Soft' | 'Steady' | 'Light' | 'Focused' | 'Faster';

export interface BansuriFingering {
  swaraKey: SwaraKey;
  /** Ordered from blowing hole outward: [L1, L2, L3, R1, R2, R3] */
  holes: readonly [HoleState, HoleState, HoleState, HoleState, HoleState, HoleState];
  breath: BreathPressure;
  octave: 'mandra' | 'madhya' | 'taar';
  altHoles?: readonly [HoleState, HoleState, HoleState, HoleState, HoleState, HoleState];
  note?: string;
}

export interface RecorderFingering {
  midi: number;
  thumb: HoleState;
  /** 7 front holes top-to-bottom */
  holes: readonly [HoleState, HoleState, HoleState, HoleState, HoleState, HoleState, HoleState];
  octave: 'low' | 'mid' | 'high';
}

export interface GuitarPosition {
  /** 1 = high E4, 6 = low E2 */
  stringNumber: 1 | 2 | 3 | 4 | 5 | 6;
  stringName: 'e' | 'B' | 'G' | 'D' | 'A' | 'E';
  fret: number;
  midi: number;
}

export interface NoteEvent {
  id: string;
  /** Relative swara anchored to song tonic */
  swaraKey: SwaraKey;
  /** Original absolute MIDI pitch (0..127) */
  midi: number;
  /** Original frequency in Hz (> 0, finite) */
  freq: number;
  /** Duration in beats (> 0, finite, e.g. 0.5, 1, 2, 3.5) */
  beats: number;
  /** Beat offset from start of section (>= 0) */
  startBeat: number;
  /** Optional meend (pitch glide) origin */
  glideFrom?: SwaraKey;
  ornament?: 'kan' | 'meend' | 'gamak' | 'hold';
  /** Optional syllable/phrase cue */
  lyric?: string;
}

export interface SongSection {
  id: string;
  label: string;
  description: string;
  tip?: string;
  startSec?: number;
  endSec?: number;
  notes: NoteEvent[];
}

export interface SongDocumentV2 {
  schemaVersion: 2;
  id: string;
  title: string;
  artist: string;
  sourceType: 'demo' | 'upload_browser' | 'upload_backend' | 'youtube_local' | 'custom';
  category?: SongCategory;
  rawNotes?: string;
  sourceUrl?: string;
  sourcePlatform?: 'youtube' | 'spotify' | 'audio_url' | 'mic';
  embedUrl?: string;
  detectedKey: string;
  /** Song's Sa MIDI note (e.g. 62 for D4) */
  tonicMidi: number;
  ragaHint?: string;
  /** Positive finite BPM (30..260) */
  bpm: number;
  taal: TaalId;
  difficulty: DifficultyLevel;
  defaultFingeringMode?: BansuriFingeringMode;
  createdAt: string;
  sections: SongSection[];
}

export interface FluteProfile {
  id: string;
  name: string;
  /** 3-holes-closed Sa MIDI note (e.g. 67 = G4, 72 = C5, 79 = G5, 86 = D6) */
  saMidi: number;
  lengthInches: string;
  isCustom?: boolean;
}

export interface ResolvedNote {
  event: NoteEvent;
  swaraKey: SwaraKey;
  relSemitones: number;
  playbackMidi: number;
  playbackFreq: number;
  westernNote: string;
  devanagariLabel: string;
  englishLabel: string;
  bansuri: BansuriFingering;
}

export interface InstrumentRendererProps {
  instrument: InstrumentKind;
  swaraKey: SwaraKey;
  playbackMidi: number;
  playbackFreq: number;
  notation: NotationMode;
  fluteProfile: FluteProfile;
  fingeringMode: BansuriFingeringMode;
}
