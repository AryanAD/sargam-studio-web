import { describe, expect, it } from 'vitest';
import {
  buildSongDocumentFromSargam,
  parseSargamText,
  PRACTICE_LIBRARY,
  songSectionsToRawText,
  validateSongDocument,
} from '../index';

describe('parseSargamText', () => {
  it('parses full lowercase phone-note words as Shuddha swaras (ga pa sa\' ga\' pa\' ni\')', () => {
    const res = parseSargamText("ga pa sa' ga' pa' ni'");
    expect(res.unrecognizedTokens).toEqual([]);
    expect(res.sections).toHaveLength(1);
    expect(res.sections[0].label).toBe('1. Main Melody');
    expect(res.sections[0].notes.map((n) => n.swaraKey)).toEqual([
      'G',
      'P',
      "S'",
      "G'",
      "P'",
      'N',
    ]);
  });

  it('parses single-letter Bhatkhande tokens with komal r g d n and Tivra M', () => {
    const res = parseSargamText("S r R g G m M P d D n N S'");
    expect(res.unrecognizedTokens).toEqual([]);
    expect(res.sections[0].notes.map((n) => n.swaraKey)).toEqual([
      'S',
      'r',
      'R',
      'g',
      'G',
      'm',
      'M',
      'P',
      'd',
      'D',
      'n',
      'N',
      "S'",
    ]);

    // When lowercaseSingleLetterKomal is false, r g d n map to Shuddha R G D N
    const shuddhaRes = parseSargamText('s r g m p d n', {
      lowercaseSingleLetterKomal: false,
    });
    expect(shuddhaRes.sections[0].notes.map((n) => n.swaraKey)).toEqual([
      'S',
      'R',
      'G',
      'm',
      'P',
      'D',
      'N',
    ]);
  });

  it('parses Devanagari swaras, explicit komal/tivra markers, and Mandra/Taar octaves', () => {
    const dev = parseSargamText('सा रे॒ ग म॑ प ध नि सा̇ .प');
    expect(dev.unrecognizedTokens).toEqual([]);
    expect(dev.sections[0].notes.map((n) => n.swaraKey)).toEqual([
      'S',
      'r',
      'G',
      'M',
      'P',
      'D',
      'N',
      "S'",
      '.P',
    ]);

    const explicit = parseSargamText('.Pa .Ni Sa re(k) ga_ Ma# dha(k) ni(k) Sa*');
    expect(explicit.unrecognizedTokens).toEqual([]);
    expect(explicit.sections[0].notes.map((n) => n.swaraKey)).toEqual([
      '.P',
      '.N',
      'S',
      'r',
      'g',
      'M',
      'd',
      'n',
      "S'",
    ]);
  });

  it('parses sustain dashes, standalone holds, explicit :beats, and multi-section headings', () => {
    const res = parseSargamText(`
      [Intro]
      Ga--- Pa - - Sa':2

      [Chorus]
      ga-pa-sa'-ni
    `);
    expect(res.sections).toHaveLength(2);
    expect(res.sections[0].label).toBe('1. Intro');
    expect(res.sections[0].notes.map((n) => [n.swaraKey, n.beats])).toEqual([
      ['G', 3],
      ['P', 3],
      ["S'", 2],
    ]);
    expect(res.sections[0].notes[0].ornament).toBe('hold');

    expect(res.sections[1].label).toBe('2. Chorus');
    expect(res.sections[1].notes.map((n) => n.swaraKey)).toEqual(['G', 'P', "S'", 'N']);
  });

  it('collects unrecognized tokens gently without crashing', () => {
    const res = parseSargamText('Sa Re foo Ga bar Pa');
    expect(res.sections[0].notes.map((n) => n.swaraKey)).toEqual(['S', 'R', 'G', 'P']);
    expect(res.unrecognizedTokens).toEqual(['foo', 'bar']);
  });
});

describe('buildSongDocumentFromSargam & songSectionsToRawText', () => {
  it('builds a schema-valid SongDocumentV2 with preserved rawNotes and category', () => {
    const raw = "[Hook]\nGa Pa Sa' - - Ga Pa Ni";
    const doc = buildSongDocumentFromSargam({
      title: 'The Mountain (My Notes)',
      artist: 'Gorillaz',
      category: 'my_notes',
      rawNotes: raw,
      tonicMidi: 62,
      detectedKey: 'D4 (D Major)',
      bpm: 76,
      taal: 'keherwa',
    });

    expect(() => validateSongDocument(doc)).not.toThrow();
    expect(doc.sourceType).toBe('custom');
    expect(doc.category).toBe('my_notes');
    expect(doc.rawNotes).toBe(raw);
    expect(doc.sections[0].notes).toHaveLength(6);
    expect(songSectionsToRawText(doc)).toBe(raw);
  });
});

describe('PRACTICE_LIBRARY', () => {
  it('validates all 24 curated library entries across Alankars, Raags, Hindi, and Nepali', () => {
    expect(PRACTICE_LIBRARY).toHaveLength(24);

    const ids = new Set<string>();
    const byCat = { alankar: 0, raag: 0, hindi: 0, nepali: 0, my_notes: 0 };

    for (const song of PRACTICE_LIBRARY) {
      expect(() => validateSongDocument(song)).not.toThrow();
      expect(ids.has(song.id)).toBe(false);
      ids.add(song.id);
      expect(song.category).toBeDefined();
      byCat[song.category!] += 1;
    }

    expect(byCat.alankar).toBe(5);
    expect(byCat.raag).toBe(8);
    expect(byCat.hindi).toBe(6);
    expect(byCat.nepali).toBe(5);
    expect(ids.has('nepali-resham-firiri')).toBe(true);
    expect(ids.has('raga-pahadi')).toBe(true);
    expect(ids.has('alankar-1-sargam')).toBe(true);
  });
});
