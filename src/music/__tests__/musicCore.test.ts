import { describe, expect, it } from 'vitest';
import {
  DEMO_SONGS,
  DEVANAGARI_LABELS,
  ENGLISH_LABELS,
  FLUTE_PROFILES,
  formatSwaraLabel,
  getActiveFluteTonicMidi,
  getBansuriFingering,
  getGuitarPosition,
  getRecorderFingering,
  midiToFreq,
  midiToWestern,
  resolveNoteEvent,
  resolveSectionNotes,
  semitonesToSwaraKey,
  SWARA_KEYS,
  SWARA_SEMITONES,
  validateSongDocument,
} from '../index';
import type { NoteEvent, SongDocumentV2 } from '../types';

describe('swaras utilities', () => {
  it('defines all 25 swaras from .P (-5) to P\' (+19)', () => {
    expect(SWARA_KEYS).toHaveLength(25);
    expect(SWARA_KEYS[0]).toBe('.P');
    expect(SWARA_KEYS[SWARA_KEYS.length - 1]).toBe("P'");
    expect(SWARA_SEMITONES['.P']).toBe(-5);
    expect(SWARA_SEMITONES.S).toBe(0);
    expect(SWARA_SEMITONES.m).toBe(5);
    expect(SWARA_SEMITONES.M).toBe(6);
    expect(SWARA_SEMITONES["P'"]).toBe(19);
  });

  it('converts MIDI to frequency and Western pitch accurately', () => {
    expect(midiToFreq(69)).toBeCloseTo(440, 4);
    expect(midiToFreq(62)).toBeCloseTo(293.6648, 3);
    expect(midiToFreq(72)).toBeCloseTo(523.2511, 3);

    expect(midiToWestern(60)).toBe('C4');
    expect(midiToWestern(62)).toBe('D4');
    expect(midiToWestern(66)).toBe('F#4');
    expect(midiToWestern(69)).toBe('A4');
    expect(midiToWestern(72)).toBe('C5');
    expect(midiToWestern(86)).toBe('D6');
  });

  it('folds semitone offsets into valid SwaraKey values', () => {
    expect(semitonesToSwaraKey(0)).toBe('S');
    expect(semitonesToSwaraKey(-5)).toBe('.P');
    expect(semitonesToSwaraKey(19)).toBe("P'");
    expect(semitonesToSwaraKey(-12)).toBe('S');
    expect(semitonesToSwaraKey(24)).toBe("S'");
    expect(semitonesToSwaraKey(26)).toBe("R'");
  });

  it('formats labels for devanagari, english, and western notations', () => {
    expect(formatSwaraLabel('S', 'devanagari')).toBe('सा');
    expect(formatSwaraLabel('m', 'devanagari')).toBe('म');
    expect(formatSwaraLabel('M', 'devanagari')).toBe('म॑');
    expect(formatSwaraLabel('r', 'devanagari')).toBe('रे॒');
    expect(formatSwaraLabel("S'", 'devanagari')).toBe('सा̇');
    expect(formatSwaraLabel('M', 'english')).toBe('M');
    expect(formatSwaraLabel('M', 'western', 'F#5')).toBe('F#5');
    expect(DEVANAGARI_LABELS['.P']).toBe('.प');
    expect(ENGLISH_LABELS['.P']).toBe('.P');
  });
});

describe('bansuriFingering & FLUTE_PROFILES', () => {
  it('exposes all 8 standard Hindustani flute profiles with accurate saMidi', () => {
    expect(FLUTE_PROFILES).toHaveLength(8);
    const byId = new Map(FLUTE_PROFILES.map((p) => [p.id, p]));
    expect(byId.get('bansuri_high_d')?.saMidi).toBe(86);
    expect(byId.get('bansuri_high_c')?.saMidi).toBe(84);
    expect(byId.get('bansuri_g_soprano')?.saMidi).toBe(79);
    expect(byId.get('bansuri_d_medium')?.saMidi).toBe(74);
    expect(byId.get('bansuri_c_natural')?.saMidi).toBe(72);
    expect(byId.get('bansuri_g_base')?.saMidi).toBe(67);
    expect(byId.get('bansuri_e_base')?.saMidi).toBe(64);
    expect(byId.get('bansuri_d_base')?.saMidi).toBe(62);
  });

  it('matches exact half-hole fingerings for Shuddha Ma (m) and Tivra Ma (M) in both modes', () => {
    // Shuddha Ma: [0.5,0,0,0,0,0] in 3-closed vs [1,1,1,0,0,0] in 6-closed
    const m3 = getBansuriFingering('m', 'hindustani_3_closed');
    expect(m3.holes).toEqual([0.5, 0, 0, 0, 0, 0]);
    expect(m3.breath).toBe('Light');

    const m6 = getBansuriFingering('m', 'beginner_6_closed');
    expect(m6.holes).toEqual([1, 1, 1, 0, 0, 0]);
    expect(m6.breath).toBe('Steady');

    // Tivra Ma: all 6 open [0,0,0,0,0,0] in 3-closed vs [1,1,0.5,0,0,0] in 6-closed
    expect(getBansuriFingering('M', 'hindustani_3_closed').holes).toEqual([
      0, 0, 0, 0, 0, 0,
    ]);
    expect(getBansuriFingering('M', 'beginner_6_closed').holes).toEqual([
      1, 1, 0.5, 0, 0, 0,
    ]);
  });

  it('matches exact komal swaras (r, g, d, n) in both fingering modes', () => {
    // Standard Hindustani (3-closed = Sa)
    expect(getBansuriFingering('r', 'hindustani_3_closed').holes).toEqual([
      1, 1, 0.5, 0, 0, 0,
    ]);
    expect(getBansuriFingering('g', 'hindustani_3_closed').holes).toEqual([
      1, 0.5, 0, 0, 0, 0,
    ]);
    expect(getBansuriFingering('d', 'hindustani_3_closed').holes).toEqual([
      1, 1, 1, 1, 1, 0.5,
    ]);
    expect(getBansuriFingering('n', 'hindustani_3_closed').holes).toEqual([
      1, 1, 1, 1, 0.5, 0,
    ]);

    // Beginner (6-closed = Sa)
    expect(getBansuriFingering('r', 'beginner_6_closed').holes).toEqual([
      1, 1, 1, 1, 1, 0.5,
    ]);
    expect(getBansuriFingering('g', 'beginner_6_closed').holes).toEqual([
      1, 1, 1, 1, 0.5, 0,
    ]);
    expect(getBansuriFingering('d', 'beginner_6_closed').holes).toEqual([
      1, 0.5, 0, 0, 0, 0,
    ]);
    expect(getBansuriFingering('n', 'beginner_6_closed').holes).toEqual([
      0.5, 0, 0, 0, 0, 0,
    ]);
  });

  it('provides valid 6-hole arrays for all 25 swaras in both modes', () => {
    for (const key of SWARA_KEYS) {
      for (const mode of ['hindustani_3_closed', 'beginner_6_closed'] as const) {
        const fingering = getBansuriFingering(key, mode);
        expect(fingering.holes).toHaveLength(6);
        for (const h of fingering.holes) {
          expect([0, 0.5, 1]).toContain(h);
        }
      }
    }
  });
});

describe('transposition', () => {
  const gBase = FLUTE_PROFILES.find((p) => p.id === 'bansuri_g_base')!;
  const cNatural = FLUTE_PROFILES.find((p) => p.id === 'bansuri_c_natural')!;

  it('computes active flute tonic MIDI for 3-closed vs 6-closed modes', () => {
    expect(getActiveFluteTonicMidi(gBase, 'hindustani_3_closed')).toBe(67); // G4
    expect(getActiveFluteTonicMidi(gBase, 'beginner_6_closed')).toBe(62); // D4
    expect(getActiveFluteTonicMidi(cNatural, 'hindustani_3_closed')).toBe(72); // C5
    expect(getActiveFluteTonicMidi(cNatural, 'beginner_6_closed')).toBe(67); // G4
  });

  it('auto-transposes relative sargam cleanly onto the user flute and preserves original key when off', () => {
    // D major song (tonic 62 = D4), note P = A4 (69, +7 semitones)
    const note: NoteEvent = {
      id: 'n0',
      swaraKey: 'P',
      midi: 69,
      freq: 440,
      beats: 2,
      startBeat: 0,
    };

    // On C Natural bansuri in 6-closed mode (active tonic = G4 = 67), P (+7) => D5 (74)
    const transposed = resolveNoteEvent(note, 62, cNatural, 'beginner_6_closed', true);
    expect(transposed.swaraKey).toBe('P');
    expect(transposed.relSemitones).toBe(7);
    expect(transposed.playbackMidi).toBe(74);
    expect(transposed.westernNote).toBe('D5');
    expect(transposed.playbackFreq).toBeCloseTo(midiToFreq(74), 4);
    expect(transposed.bansuri.holes).toEqual([1, 1, 0, 0, 0, 0]);

    // With autoTranspose off, playback stays at A4 (69 / 440 Hz)
    const original = resolveNoteEvent(note, 62, cNatural, 'beginner_6_closed', false);
    expect(original.playbackMidi).toBe(69);
    expect(original.playbackFreq).toBe(440);
    expect(original.westernNote).toBe('A4');
  });

  it('folds out-of-range notes into playable flute bounds', () => {
    const veryLowNote: NoteEvent = {
      id: 'low',
      swaraKey: 'S',
      midi: 48, // -14 semitones below D4 (62) -> folds to -2 (.n) in 3-closed, +10 (n) in 6-closed
      freq: midiToFreq(48),
      beats: 1,
      startBeat: 0,
    };

    const in3Closed = resolveNoteEvent(veryLowNote, 62, gBase, 'hindustani_3_closed', true);
    expect(in3Closed.relSemitones).toBe(-2);
    expect(in3Closed.swaraKey).toBe('.n');

    const in6Closed = resolveNoteEvent(veryLowNote, 62, gBase, 'beginner_6_closed', true);
    expect(in6Closed.relSemitones).toBe(10);
    expect(in6Closed.swaraKey).toBe('n');
  });

  it('resolves full sections consistently', () => {
    const mountain = DEMO_SONGS.find((s) => s.id === 'the-mountain-gorillaz')!;
    const resolved = resolveSectionNotes(
      mountain.sections[0],
      mountain.tonicMidi,
      gBase,
      'beginner_6_closed',
      true,
    );
    expect(resolved).toHaveLength(mountain.sections[0].notes.length);
    // First note of Alap is P = A4 (69) on G Base in 6-closed mode
    expect(resolved[0].swaraKey).toBe('P');
    expect(resolved[0].playbackMidi).toBe(69);
    expect(resolved[0].westernNote).toBe('A4');
  });
});

describe('instruments (recorder & guitar)', () => {
  it('maps Baroque recorder fingerings across C5-D7 and folds lower/higher pitches', () => {
    const c5 = getRecorderFingering(72);
    expect(c5.midi).toBe(72);
    expect(c5.thumb).toBe(1);
    expect(c5.holes).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(c5.octave).toBe('low');

    // Baroque forked F5
    const f5 = getRecorderFingering(77);
    expect(f5.holes).toEqual([1, 1, 1, 1, 0, 1, 1]);

    // Low pitch D4 (62) folds up to D5 (74)
    const d4Folded = getRecorderFingering(62);
    expect(d4Folded.midi).toBe(74);
    expect(d4Folded.holes).toEqual([1, 1, 1, 1, 1, 1, 0]);

    // High pitch E6 (88) uses pinched thumb (0.5)
    const e6 = getRecorderFingering(88);
    expect(e6.thumb).toBe(0.5);
    expect(e6.octave).toBe('mid');

    // D7 (98) stays at upper bound
    const d7 = getRecorderFingering(98);
    expect(d7.midi).toBe(98);
    expect(d7.octave).toBe('high');
  });

  it('picks lowest comfortable guitar fret 0-12 in standard tuning E2-E4', () => {
    expect(getGuitarPosition(40)).toEqual({
      stringNumber: 6,
      stringName: 'E',
      fret: 0,
      midi: 40,
    });
    expect(getGuitarPosition(64)).toEqual({
      stringNumber: 1,
      stringName: 'e',
      fret: 0,
      midi: 64,
    });
    expect(getGuitarPosition(62)).toEqual({
      stringNumber: 2,
      stringName: 'B',
      fret: 3,
      midi: 62,
    });
    expect(getGuitarPosition(69)).toEqual({
      stringNumber: 1,
      stringName: 'e',
      fret: 5,
      midi: 69,
    });
    // High pitch C6 (84) folds down into playable 0-12 fret range (C5 = 72, string 1 fret 8)
    const folded = getGuitarPosition(84);
    expect(folded.fret).toBeGreaterThanOrEqual(0);
    expect(folded.fret).toBeLessThanOrEqual(12);
    expect(folded.midi).toBe(72);
    expect(folded.stringNumber).toBe(1);
    expect(folded.fret).toBe(8);
  });
});

describe('DEMO_SONGS & validateSongDocument', () => {
  it('validates all 3 built-in demo songs cleanly', () => {
    expect(DEMO_SONGS).toHaveLength(3);
    expect(DEMO_SONGS.map((s) => s.id)).toEqual([
      'the-mountain-gorillaz',
      'raga-bhupali',
      'raga-yaman',
    ]);
    for (const song of DEMO_SONGS) {
      expect(() => validateSongDocument(song)).not.toThrow();
    }
  });

  it('matches exact section structure and note counts for The Mountain', () => {
    const mountain = DEMO_SONGS[0];
    expect(mountain.tonicMidi).toBe(62);
    expect(mountain.bpm).toBe(72);
    expect(mountain.defaultFingeringMode).toBe('beginner_6_closed');
    expect(mountain.sections.map((s) => s.label)).toEqual([
      '0. 0:00 Alap',
      '1. Before Tabla',
      '2. With Tabla',
      '3. Into Part 2',
    ]);
    expect(mountain.sections.map((s) => s.notes.length)).toEqual([35, 11, 16, 10]);
  });

  it('ensures Raga Bhupali is strictly pentatonic and Raga Yaman uses Tivra Ma (M)', () => {
    const bhupali = DEMO_SONGS[1];
    expect(bhupali.tonicMidi).toBe(67);
    expect(bhupali.defaultFingeringMode).toBe('hindustani_3_closed');
    const bhupaliKeys = new Set(
      bhupali.sections.flatMap((sec) => sec.notes.map((n) => n.swaraKey)),
    );
    expect(bhupaliKeys.has('m')).toBe(false);
    expect(bhupaliKeys.has('M')).toBe(false);
    expect(bhupaliKeys.has('N')).toBe(false);

    const yaman = DEMO_SONGS[2];
    expect(yaman.tonicMidi).toBe(72);
    expect(yaman.defaultFingeringMode).toBe('hindustani_3_closed');
    const yamanKeys = new Set(
      yaman.sections.flatMap((sec) => sec.notes.map((n) => n.swaraKey)),
    );
    expect(yamanKeys.has('M')).toBe(true);
    expect(yamanKeys.has('m')).toBe(false);
  });

  it('rejects invalid SongDocumentV2 payloads', () => {
    const cloneValid = (): Record<string, unknown> =>
      JSON.parse(JSON.stringify(DEMO_SONGS[0])) as Record<string, unknown>;

    // Wrong schemaVersion
    expect(() =>
      validateSongDocument({ ...cloneValid(), schemaVersion: 1 }),
    ).toThrow(/schemaVersion/);

    // Empty sections
    expect(() =>
      validateSongDocument({ ...cloneValid(), sections: [] }),
    ).toThrow(/sections/);

    // Out-of-range / NaN BPM
    expect(() => validateSongDocument({ ...cloneValid(), bpm: 20 })).toThrow(/bpm/);
    expect(() => validateSongDocument({ ...cloneValid(), bpm: 300 })).toThrow(/bpm/);
    expect(() => validateSongDocument({ ...cloneValid(), bpm: Number.NaN })).toThrow(/bpm/);

    // Non-integer / out-of-range tonicMidi
    expect(() =>
      validateSongDocument({ ...cloneValid(), tonicMidi: 62.5 }),
    ).toThrow(/tonicMidi/);
    expect(() =>
      validateSongDocument({ ...cloneValid(), tonicMidi: 10 }),
    ).toThrow(/tonicMidi/);
    expect(() =>
      validateSongDocument({ ...cloneValid(), tonicMidi: 100 }),
    ).toThrow(/tonicMidi/);

    // Invalid note freq
    const badFreq = cloneValid() as unknown as SongDocumentV2;
    badFreq.sections[0].notes[0].freq = 0;
    expect(() => validateSongDocument(badFreq)).toThrow(/freq/);

    // Invalid note beats
    const badBeats = cloneValid() as unknown as SongDocumentV2;
    badBeats.sections[0].notes[0].beats = -1;
    expect(() => validateSongDocument(badBeats)).toThrow(/beats/);

    // Out-of-range MIDI
    const badMidi = cloneValid() as unknown as SongDocumentV2;
    badMidi.sections[0].notes[0].midi = 128;
    expect(() => validateSongDocument(badMidi)).toThrow(/midi/);

    // Invalid swaraKey
    const badSwara = cloneValid() as unknown as {
      sections: Array<{ notes: Array<{ swaraKey: string }> }>;
    };
    badSwara.sections[0].notes[0].swaraKey = 'INVALID';
    expect(() => validateSongDocument(badSwara)).toThrow(/swaraKey/);
  });
});
