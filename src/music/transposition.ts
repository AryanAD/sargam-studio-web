import { getBansuriFingering } from './bansuriFingering';
import {
  DEVANAGARI_LABELS,
  ENGLISH_LABELS,
  midiToFreq,
  midiToWestern,
  semitonesToSwaraKey,
} from './swaras';
import type {
  BansuriFingeringMode,
  FluteProfile,
  NoteEvent,
  ResolvedNote,
  SongSection,
} from './types';

export function getActiveFluteTonicMidi(
  fluteProfile: FluteProfile,
  mode: BansuriFingeringMode,
): number {
  return mode === 'beginner_6_closed'
    ? fluteProfile.saMidi - 5
    : fluteProfile.saMidi;
}

function foldRelativeSemitones(
  relSemitones: number,
  mode: BansuriFingeringMode,
): number {
  const minRel = mode === 'beginner_6_closed' ? 0 : -5;
  const maxRel = 19;
  let rel = Math.round(relSemitones);
  while (rel < minRel) {
    rel += 12;
  }
  while (rel > maxRel) {
    rel -= 12;
  }
  return rel;
}

export function resolveNoteEvent(
  event: NoteEvent,
  songTonicMidi: number,
  fluteProfile: FluteProfile,
  mode: BansuriFingeringMode,
  autoTranspose: boolean,
): ResolvedNote {
  const relSemitones = foldRelativeSemitones(event.midi - songTonicMidi, mode);
  const swaraKey = semitonesToSwaraKey(relSemitones);
  const activeFluteTonicMidi = getActiveFluteTonicMidi(fluteProfile, mode);

  const playbackMidi = autoTranspose
    ? activeFluteTonicMidi + relSemitones
    : event.midi;
  const playbackFreq = autoTranspose ? midiToFreq(playbackMidi) : event.freq;

  return {
    event,
    swaraKey,
    relSemitones,
    playbackMidi,
    playbackFreq,
    westernNote: midiToWestern(playbackMidi),
    devanagariLabel: DEVANAGARI_LABELS[swaraKey],
    englishLabel: ENGLISH_LABELS[swaraKey],
    bansuri: getBansuriFingering(swaraKey, mode),
  };
}

export function resolveSectionNotes(
  section: SongSection,
  songTonicMidi: number,
  fluteProfile: FluteProfile,
  mode: BansuriFingeringMode,
  autoTranspose: boolean,
): ResolvedNote[] {
  return section.notes.map((event) =>
    resolveNoteEvent(event, songTonicMidi, fluteProfile, mode, autoTranspose),
  );
}
