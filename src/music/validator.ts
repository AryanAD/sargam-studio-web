import { isSwaraKey } from './swaras';
import type {
  BansuriFingeringMode,
  DifficultyLevel,
  NoteEvent,
  SongCategory,
  SongDocumentV2,
  SongSection,
  TaalId,
} from './types';

const VALID_CATEGORIES = new Set<SongCategory>([
  'alankar',
  'raag',
  'hindi',
  'nepali',
  'my_notes',
]);

const VALID_SOURCE_TYPES = new Set<SongDocumentV2['sourceType']>([
  'demo',
  'upload_browser',
  'upload_backend',
  'youtube_local',
  'custom',
]);

const VALID_TAALS = new Set<TaalId>([
  'off',
  'metronome',
  'keherwa',
  'dadra',
  'teentaal',
  'rupak',
]);

const VALID_DIFFICULTIES = new Set<DifficultyLevel>([
  'beginner',
  'intermediate',
  'pro',
]);

const VALID_FINGERING_MODES = new Set<BansuriFingeringMode>([
  'hindustani_3_closed',
  'beginner_6_closed',
]);

const VALID_ORNAMENTS = new Set<NonNullable<NoteEvent['ornament']>>([
  'kan',
  'meend',
  'gamak',
  'hold',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Invalid SongDocumentV2: ${field} must be a non-empty string`);
  }
  return value;
}

function validateNoteEvent(raw: unknown, sectionIdx: number, noteIdx: number): NoteEvent {
  const ctx = `sections[${sectionIdx}].notes[${noteIdx}]`;
  if (!isRecord(raw)) {
    throw new Error(`Invalid SongDocumentV2: ${ctx} must be an object`);
  }

  assertNonEmptyString(raw.id, `${ctx}.id`);

  if (!isSwaraKey(raw.swaraKey)) {
    throw new Error(
      `Invalid SongDocumentV2: ${ctx}.swaraKey "${String(raw.swaraKey)}" is not a valid SwaraKey`,
    );
  }

  if (
    typeof raw.midi !== 'number' ||
    !Number.isFinite(raw.midi) ||
    raw.midi < 0 ||
    raw.midi > 127
  ) {
    throw new Error(
      `Invalid SongDocumentV2: ${ctx}.midi must be a finite number in [0, 127]`,
    );
  }

  if (typeof raw.freq !== 'number' || !Number.isFinite(raw.freq) || raw.freq <= 0) {
    throw new Error(
      `Invalid SongDocumentV2: ${ctx}.freq must be a finite number > 0`,
    );
  }

  if (typeof raw.beats !== 'number' || !Number.isFinite(raw.beats) || raw.beats <= 0) {
    throw new Error(
      `Invalid SongDocumentV2: ${ctx}.beats must be a finite number > 0`,
    );
  }

  if (
    typeof raw.startBeat !== 'number' ||
    !Number.isFinite(raw.startBeat) ||
    raw.startBeat < 0
  ) {
    throw new Error(
      `Invalid SongDocumentV2: ${ctx}.startBeat must be a finite number >= 0`,
    );
  }

  if (raw.glideFrom !== undefined && !isSwaraKey(raw.glideFrom)) {
    throw new Error(
      `Invalid SongDocumentV2: ${ctx}.glideFrom "${String(raw.glideFrom)}" is not a valid SwaraKey`,
    );
  }

  if (
    raw.ornament !== undefined &&
    (typeof raw.ornament !== 'string' ||
      !VALID_ORNAMENTS.has(raw.ornament as NonNullable<NoteEvent['ornament']>))
  ) {
    throw new Error(
      `Invalid SongDocumentV2: ${ctx}.ornament "${String(raw.ornament)}" is invalid`,
    );
  }

  if (raw.lyric !== undefined && typeof raw.lyric !== 'string') {
    throw new Error(`Invalid SongDocumentV2: ${ctx}.lyric must be a string`);
  }

  return raw as unknown as NoteEvent;
}

function validateSection(raw: unknown, sectionIdx: number): SongSection {
  const ctx = `sections[${sectionIdx}]`;
  if (!isRecord(raw)) {
    throw new Error(`Invalid SongDocumentV2: ${ctx} must be an object`);
  }

  assertNonEmptyString(raw.id, `${ctx}.id`);
  assertNonEmptyString(raw.label, `${ctx}.label`);

  if (typeof raw.description !== 'string') {
    throw new Error(`Invalid SongDocumentV2: ${ctx}.description must be a string`);
  }

  if (raw.tip !== undefined && typeof raw.tip !== 'string') {
    throw new Error(`Invalid SongDocumentV2: ${ctx}.tip must be a string`);
  }

  if (
    raw.startSec !== undefined &&
    (typeof raw.startSec !== 'number' || !Number.isFinite(raw.startSec) || raw.startSec < 0)
  ) {
    throw new Error(`Invalid SongDocumentV2: ${ctx}.startSec must be a finite number >= 0`);
  }

  if (
    raw.endSec !== undefined &&
    (typeof raw.endSec !== 'number' || !Number.isFinite(raw.endSec) || raw.endSec < 0)
  ) {
    throw new Error(`Invalid SongDocumentV2: ${ctx}.endSec must be a finite number >= 0`);
  }

  if (!Array.isArray(raw.notes) || raw.notes.length === 0) {
    throw new Error(
      `Invalid SongDocumentV2: ${ctx}.notes must be a non-empty array`,
    );
  }

  raw.notes.forEach((note, noteIdx) => validateNoteEvent(note, sectionIdx, noteIdx));

  return raw as unknown as SongSection;
}

export function validateSongDocument(doc: unknown): SongDocumentV2 {
  if (!isRecord(doc)) {
    throw new Error('Invalid SongDocumentV2: document must be an object');
  }

  if (doc.schemaVersion !== 2) {
    throw new Error(
      `Invalid SongDocumentV2: schemaVersion must be 2, received ${String(doc.schemaVersion)}`,
    );
  }

  assertNonEmptyString(doc.id, 'id');
  assertNonEmptyString(doc.title, 'title');
  assertNonEmptyString(doc.artist, 'artist');
  assertNonEmptyString(doc.detectedKey, 'detectedKey');
  assertNonEmptyString(doc.createdAt, 'createdAt');

  if (
    typeof doc.sourceType !== 'string' ||
    !VALID_SOURCE_TYPES.has(doc.sourceType as SongDocumentV2['sourceType'])
  ) {
    throw new Error(
      `Invalid SongDocumentV2: sourceType "${String(doc.sourceType)}" is invalid`,
    );
  }

  if (
    typeof doc.bpm !== 'number' ||
    !Number.isFinite(doc.bpm) ||
    doc.bpm < 30 ||
    doc.bpm > 260
  ) {
    throw new Error(
      `Invalid SongDocumentV2: bpm must be a finite number in [30, 260], received ${String(doc.bpm)}`,
    );
  }

  if (
    typeof doc.tonicMidi !== 'number' ||
    !Number.isInteger(doc.tonicMidi) ||
    doc.tonicMidi < 24 ||
    doc.tonicMidi > 96
  ) {
    throw new Error(
      `Invalid SongDocumentV2: tonicMidi must be an integer in [24, 96], received ${String(doc.tonicMidi)}`,
    );
  }

  if (typeof doc.taal !== 'string' || !VALID_TAALS.has(doc.taal as TaalId)) {
    throw new Error(`Invalid SongDocumentV2: taal "${String(doc.taal)}" is invalid`);
  }

  if (
    typeof doc.difficulty !== 'string' ||
    !VALID_DIFFICULTIES.has(doc.difficulty as DifficultyLevel)
  ) {
    throw new Error(
      `Invalid SongDocumentV2: difficulty "${String(doc.difficulty)}" is invalid`,
    );
  }

  if (
    doc.defaultFingeringMode !== undefined &&
    (typeof doc.defaultFingeringMode !== 'string' ||
      !VALID_FINGERING_MODES.has(doc.defaultFingeringMode as BansuriFingeringMode))
  ) {
    throw new Error(
      `Invalid SongDocumentV2: defaultFingeringMode "${String(doc.defaultFingeringMode)}" is invalid`,
    );
  }

  if (doc.ragaHint !== undefined && typeof doc.ragaHint !== 'string') {
    throw new Error('Invalid SongDocumentV2: ragaHint must be a string');
  }

  if (
    doc.category !== undefined &&
    (typeof doc.category !== 'string' ||
      !VALID_CATEGORIES.has(doc.category as SongCategory))
  ) {
    throw new Error(
      `Invalid SongDocumentV2: category "${String(doc.category)}" is invalid`,
    );
  }

  if (doc.rawNotes !== undefined && typeof doc.rawNotes !== 'string') {
    throw new Error('Invalid SongDocumentV2: rawNotes must be a string');
  }

  if (!Array.isArray(doc.sections) || doc.sections.length === 0) {
    throw new Error('Invalid SongDocumentV2: sections must be a non-empty array');
  }

  doc.sections.forEach((section, idx) => validateSection(section, idx));

  return doc as unknown as SongDocumentV2;
}
