# SongDocument v2 Data Contract & Pluggable Instrument Schemas

Decouple audio analysis, persistence, and UI rendering strictly through the validated **`SongDocumentV2`** JSON contract.

---

## 1. TypeScript Schema (`SongDocumentV2`)

```ts
export type SwaraKey =
  | '.P' | '.d' | '.D' | '.n' | '.N'
  | 'S' | 'r' | 'R' | 'g' | 'G' | 'm' | 'M' | 'P' | 'd' | 'D' | 'n' | 'N'
  | "S'" | "r'" | "R'" | "g'" | "G'" | "m'" | "M'" | "P'";

export type NotationMode = 'devanagari' | 'english' | 'western';
export type BansuriFingeringMode = 'hindustani_3_closed' | 'beginner_6_closed';
export type InstrumentKind = 'bansuri' | 'piano' | 'recorder' | 'guitar';
export type DifficultyLevel = 'beginner' | 'intermediate' | 'pro';
export type TaalId = 'off' | 'metronome' | 'keherwa' | 'dadra' | 'teentaal' | 'rupak';
export type TanpuraTuning = 'pa_sa' | 'ma_sa' | 'ni_sa';

export interface NoteEvent {
  id: string;
  swaraKey: SwaraKey;          // Relative swara anchored to song tonic
  midi: number;                // Original absolute MIDI pitch (0..127)
  freq: number;                // Original frequency in Hz (> 0, finite)
  beats: number;               // Duration in beats (> 0, finite, e.g. 0.5, 1, 2, 3.5)
  startBeat: number;           // Beat offset from start of section (>= 0)
  glideFrom?: SwaraKey;        // Optional meend (pitch glide) origin
  ornament?: 'kan' | 'meend' | 'gamak' | 'hold';
  lyric?: string;              // Optional syllable/phrase cue
}

export interface SongSection {
  id: string;                  // e.g. "p0", "p1"
  label: string;               // e.g. "0. 0:00 Alap"
  description: string;         // Short musical/practice description
  tip?: string;                // Optional flute breath/phrasing tip
  startSec?: number;           // Timestamp in original audio (for Play-Along sync)
  endSec?: number;
  notes: NoteEvent[];
}

export interface SongDocumentV2 {
  schemaVersion: 2;
  id: string;
  title: string;
  artist: string;
  sourceType: 'demo' | 'upload_browser' | 'upload_backend' | 'youtube_local' | 'custom';
  detectedKey: string;         // e.g. "D major"
  tonicMidi: number;           // Song's Sa MIDI note (e.g. 62 for D4)
  ragaHint?: string;           // e.g. "Bilawal / D Major"
  bpm: number;                 // Positive finite BPM (40..220)
  taal: TaalId;
  difficulty: DifficultyLevel;
  defaultFingeringMode?: BansuriFingeringMode;
  createdAt: string;           // ISO timestamp
  sections: SongSection[];
}
```

---

## 2. Pluggable `InstrumentProfile` Interface

All visualizers consume the same active note `{ swaraKey, playbackMidi, playbackFreq }` via a unified plugin interface:

```ts
export interface FluteProfile {
  id: string;                  // e.g. "bansuri_g_base", "bansuri_c_natural", "bansuri_high_d"
  name: string;                // e.g. "G Base Bansuri (~25 in)"
  saMidi: number;              // 3-holes-closed Sa MIDI note (e.g. 67 = G4, 72 = C5, 79 = G5, 86 = D6)
  lengthInches: string;        // Human-readable physical reference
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
```

- **Bansuri (`bansuri`):** 6-hole horizontal SVG with `0 / 0.5 / 1` hole states + breath-pressure pill (`Soft`, `Steady`, `Light`, `Focused`, `Faster`).
- **Piano (`piano`):** 2.5-octave interactive SVG keyboard highlighting `playbackMidi` + labeling the tonic `Sa` key.
- **Recorder (`recorder`):** 8-hole (thumb + 7 front holes) Baroque vertical SVG fingering chart mapped from `playbackMidi` (transposed into C5–D7 recorder range).
- **Guitar (`guitar`):** 6-string, 12-fret interactive SVG fretboard highlighting the lowest comfortable fret position for `playbackMidi` + tab readout (`String / Fret`).

---

## 3. Runtime Validation Invariants

Before rendering or saving any `SongDocumentV2` (from built-in demos, browser ML, backend API, or JSON import):
1. `schemaVersion === 2` (or migrate v1 `sections[].notes[]` cleanly).
2. `Array.isArray(doc.sections) && doc.sections.length > 0`.
3. `Number.isFinite(doc.bpm) && doc.bpm >= 30 && doc.bpm <= 260`.
4. `Number.isInteger(doc.tonicMidi) && doc.tonicMidi >= 24 && doc.tonicMidi <= 96`.
5. For every note in every section:
   - `Number.isFinite(note.freq) && note.freq > 0`
   - `Number.isFinite(note.beats) && note.beats > 0`
   - `Number.isFinite(note.midi) && note.midi >= 0 && note.midi <= 127`
   - `swaraKey` is a valid member of `SwaraKey`.
6. Sanitize all displayed strings (`title`, `artist`, `label`, `description`, `tip`, `lyric`) via React text rendering — never use `dangerouslySetInnerHTML`.
