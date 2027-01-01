import { midiToFreq, SWARA_SEMITONES } from './swaras';
import type { NoteEvent, SongDocumentV2, SwaraKey } from './types';
import { validateSongDocument } from './validator';

export interface NoteSpec {
  swaraKey: SwaraKey;
  beats: number;
  ornament?: NoteEvent['ornament'];
  glideFrom?: SwaraKey;
  lyric?: string;
}

export function buildNotes(
  sectionId: string,
  tonicMidi: number,
  specs: readonly NoteSpec[],
): NoteEvent[] {
  let cursor = 0;
  return specs.map((spec, idx) => {
    const midi = tonicMidi + SWARA_SEMITONES[spec.swaraKey];
    const event: NoteEvent = {
      id: `${sectionId}-n${idx}`,
      swaraKey: spec.swaraKey,
      midi,
      freq: Number(midiToFreq(midi).toFixed(2)),
      beats: spec.beats,
      startBeat: cursor,
      ...(spec.ornament ? { ornament: spec.ornament } : {}),
      ...(spec.glideFrom ? { glideFrom: spec.glideFrom } : {}),
      ...(spec.lyric ? { lyric: spec.lyric } : {}),
    };
    cursor += spec.beats;
    return event;
  });
}

const THE_MOUNTAIN_TONIC = 62; // D4 (6-closed Sa on a G Base Bansuri)

const THE_MOUNTAIN_DEMO: SongDocumentV2 = {
  schemaVersion: 2,
  id: 'the-mountain-gorillaz',
  title: 'The Mountain',
  artist: 'Gorillaz (Bansuri Study)',
  sourceType: 'demo',
  category: 'hindi',
  detectedKey: 'D major',
  tonicMidi: THE_MOUNTAIN_TONIC,
  ragaHint: 'Bilawal Thaat / D Major',
  bpm: 72,
  taal: 'keherwa',
  difficulty: 'beginner',
  defaultFingeringMode: 'beginner_6_closed',
  createdAt: '2026-01-01T00:00:00.000Z',
  sections: [
    {
      id: 'p0',
      label: '0. 0:00 Alap',
      description:
        '0:00–1:00 slow floating alap — hold each long note gently and breathe between long bars.',
      tip: 'Use 6-holes-closed = Sa on a G Base bansuri so every note in D major is played with zero half-holes. Keep a warm, soft airstream on low S, R, and G.',
      startSec: 0,
      endSec: 60,
      notes: buildNotes('p0', THE_MOUNTAIN_TONIC, [
        { swaraKey: 'P', beats: 3, ornament: 'hold' },
        { swaraKey: 'm', beats: 1 },
        { swaraKey: 'G', beats: 3, ornament: 'hold' },
        { swaraKey: 'S', beats: 2 },
        { swaraKey: 'R', beats: 1 },
        { swaraKey: 'G', beats: 1.5 },
        { swaraKey: 'm', beats: 1.5 },
        { swaraKey: 'P', beats: 3, ornament: 'hold' },
        { swaraKey: 'm', beats: 1 },
        { swaraKey: 'G', beats: 2 },
        { swaraKey: 'G', beats: 1 },
        { swaraKey: 'm', beats: 1 },
        { swaraKey: 'P', beats: 1 },
        { swaraKey: 'D', beats: 3.5, ornament: 'hold' },
        { swaraKey: 'P', beats: 1 },
        { swaraKey: 'm', beats: 1 },
        { swaraKey: 'G', beats: 2 },
        { swaraKey: 'S', beats: 1.5 },
        { swaraKey: 'R', beats: 1 },
        { swaraKey: 'G', beats: 1.5 },
        { swaraKey: 'P', beats: 1 },
        { swaraKey: 'D', beats: 1 },
        { swaraKey: 'N', beats: 1.5 },
        { swaraKey: "S'", beats: 3.5, ornament: 'hold' },
        { swaraKey: 'N', beats: 1 },
        { swaraKey: 'D', beats: 1.5 },
        { swaraKey: 'P', beats: 2 },
        { swaraKey: 'm', beats: 1 },
        { swaraKey: 'G', beats: 2 },
        { swaraKey: 'R', beats: 1.5 },
        { swaraKey: 'G', beats: 1.5 },
        { swaraKey: 'm', beats: 1 },
        { swaraKey: 'G', beats: 1 },
        { swaraKey: 'R', beats: 1.5 },
        { swaraKey: 'S', beats: 3, ornament: 'hold' },
      ]),
    },
    {
      id: 'p1',
      label: '1. Before Tabla',
      description: 'Slow opening rise right before the tabla drops in.',
      tip: 'Roll fingers cleanly from S → G → m → D, then let the 4-beat D ring steadily before stepping up to open-hole N.',
      startSec: 60,
      endSec: 76,
      notes: buildNotes('p1', THE_MOUNTAIN_TONIC, [
        { swaraKey: 'S', beats: 1 },
        { swaraKey: 'G', beats: 1 },
        { swaraKey: 'm', beats: 1 },
        { swaraKey: 'D', beats: 4, ornament: 'hold' },
        { swaraKey: 'N', beats: 1 },
        { swaraKey: 'D', beats: 1 },
        { swaraKey: 'P', beats: 1 },
        { swaraKey: 'D', beats: 1 },
        { swaraKey: 'N', beats: 2 },
        { swaraKey: 'D', beats: 1 },
        { swaraKey: 'P', beats: 4, ornament: 'hold' },
      ]),
    },
    {
      id: 'p2',
      label: '2. With Tabla',
      description: 'Gentle wave that plays as the tabla rhythm enters.',
      tip: 'Keep the half-beat D–P–D–P oscillation relaxed using only your L2 finger while maintaining steady breath support.',
      startSec: 76,
      endSec: 94,
      notes: buildNotes('p2', THE_MOUNTAIN_TONIC, [
        { swaraKey: 'm', beats: 1 },
        { swaraKey: 'D', beats: 0.5 },
        { swaraKey: 'P', beats: 0.5 },
        { swaraKey: 'D', beats: 0.5 },
        { swaraKey: 'P', beats: 0.5 },
        { swaraKey: 'm', beats: 2.5 },
        { swaraKey: 'G', beats: 0.5 },
        { swaraKey: 'R', beats: 2 },
        { swaraKey: 'R', beats: 0.5 },
        { swaraKey: 'P', beats: 0.5 },
        { swaraKey: 'm', beats: 2 },
        { swaraKey: 'G', beats: 0.5 },
        { swaraKey: 'R', beats: 1.5 },
        { swaraKey: 'R', beats: 0.5 },
        { swaraKey: 'm', beats: 0.5 },
        { swaraKey: 'G', beats: 3.5, ornament: 'hold' },
      ]),
    },
    {
      id: 'p3',
      label: '3. Into Part 2',
      description: 'Bridge straight into Part 2 (ग प सा̇, ग प नि).',
      tip: 'For the leap from P to Taar S\', seal all 6 holes cleanly and focus a faster, narrower airstream.',
      startSec: 94,
      endSec: 108,
      notes: buildNotes('p3', THE_MOUNTAIN_TONIC, [
        { swaraKey: 'G', beats: 1 },
        { swaraKey: 'P', beats: 1 },
        { swaraKey: "S'", beats: 3.5, ornament: 'hold' },
        { swaraKey: 'G', beats: 1 },
        { swaraKey: 'P', beats: 1 },
        { swaraKey: 'N', beats: 2.5 },
        { swaraKey: 'N', beats: 1 },
        { swaraKey: 'D', beats: 1 },
        { swaraKey: 'P', beats: 1 },
        { swaraKey: 'm', beats: 2 },
      ]),
    },
  ],
};

const BHUPALI_TONIC = 67; // G4 (G Base Bansuri 3-closed Sa)

const RAGA_BHUPALI_DEMO: SongDocumentV2 = {
  schemaVersion: 2,
  id: 'raga-bhupali',
  title: 'Raga Bhupali — Pentatonic Foundation',
  artist: 'Traditional Hindustani',
  sourceType: 'demo',
  category: 'raag',
  detectedKey: 'G major (Pentatonic)',
  tonicMidi: BHUPALI_TONIC,
  ragaHint: 'Raga Bhupali (Audav-Audav · Kalyan Thaat)',
  bpm: 76,
  taal: 'teentaal',
  difficulty: 'beginner',
  defaultFingeringMode: 'hindustani_3_closed',
  createdAt: '2026-01-01T00:00:00.000Z',
  sections: [
    {
      id: 'bhupali-aaroh-avroh',
      label: '1. Aaroh & Avroh',
      description:
        'Pure 5-note pentatonic scale (S R G P D S\') — omits Ma and Ni, requiring zero half-holes in Standard Hindustani mode.',
      tip: 'Notice the breath shift from G (1 hole closed) into P (all 6 holes closed with focused breath).',
      notes: buildNotes('bhupali-aa', BHUPALI_TONIC, [
        { swaraKey: 'S', beats: 2 },
        { swaraKey: 'R', beats: 2 },
        { swaraKey: 'G', beats: 2 },
        { swaraKey: 'P', beats: 2 },
        { swaraKey: 'D', beats: 2 },
        { swaraKey: "S'", beats: 4, ornament: 'hold' },
        { swaraKey: "S'", beats: 2 },
        { swaraKey: 'D', beats: 2 },
        { swaraKey: 'P', beats: 2 },
        { swaraKey: 'G', beats: 2 },
        { swaraKey: 'R', beats: 2 },
        { swaraKey: 'S', beats: 4, ornament: 'hold' },
      ]),
    },
    {
      id: 'bhupali-pakad',
      label: '2. Pakad (Signature Phrase)',
      description:
        'Classic identifying phrase of Raga Bhupali emphasizing Vadi Ga (ग) and Samvadi Dha (ध).',
      tip: 'Let the glide from P down to G feel smooth, and drop softly into Mandra .D with gentle breath.',
      notes: buildNotes('bhupali-pk', BHUPALI_TONIC, [
        { swaraKey: 'G', beats: 1.5 },
        { swaraKey: 'R', beats: 1.5 },
        { swaraKey: 'S', beats: 2 },
        { swaraKey: '.D', beats: 2 },
        { swaraKey: 'S', beats: 1 },
        { swaraKey: 'R', beats: 1 },
        { swaraKey: 'G', beats: 2 },
        { swaraKey: 'P', beats: 1.5 },
        { swaraKey: 'G', beats: 1.5, glideFrom: 'P', ornament: 'meend' },
        { swaraKey: 'D', beats: 1.5 },
        { swaraKey: 'P', beats: 1.5 },
        { swaraKey: 'G', beats: 2 },
        { swaraKey: 'R', beats: 1 },
        { swaraKey: 'S', beats: 3, ornament: 'hold' },
      ]),
    },
    {
      id: 'bhupali-bandish',
      label: '3. Bandish Phrase',
      description:
        '16-beat Teentaal melodic study combining ascending leaps and graceful pentatonic cadences.',
      tip: 'Count 4 groups of 4 beats with the Teentaal tabla and lean gently on Ga (Vadi) on beat 1.',
      notes: buildNotes('bhupali-bd', BHUPALI_TONIC, [
        { swaraKey: 'G', beats: 1 },
        { swaraKey: 'G', beats: 1 },
        { swaraKey: 'P', beats: 1 },
        { swaraKey: 'D', beats: 1 },
        { swaraKey: "S'", beats: 2 },
        { swaraKey: 'D', beats: 1 },
        { swaraKey: 'P', beats: 1 },
        { swaraKey: 'G', beats: 1 },
        { swaraKey: 'P', beats: 1 },
        { swaraKey: 'G', beats: 1 },
        { swaraKey: 'R', beats: 1 },
        { swaraKey: 'S', beats: 1 },
        { swaraKey: 'R', beats: 1 },
        { swaraKey: 'G', beats: 2, ornament: 'hold' },
      ]),
    },
  ],
};

const YAMAN_TONIC = 72; // C5 (C Natural Bansuri 3-closed Sa)

const RAGA_YAMAN_DEMO: SongDocumentV2 = {
  schemaVersion: 2,
  id: 'raga-yaman',
  title: 'Raga Yaman — Evening Kalyan Study',
  artist: 'Traditional Hindustani',
  sourceType: 'demo',
  category: 'raag',
  detectedKey: 'C Lydian (Kalyan Thaat)',
  tonicMidi: YAMAN_TONIC,
  ragaHint: 'Raga Yaman (Kalyan Thaat · Tivra Ma)',
  bpm: 72,
  taal: 'teentaal',
  difficulty: 'intermediate',
  defaultFingeringMode: 'hindustani_3_closed',
  createdAt: '2026-01-01T00:00:00.000Z',
  sections: [
    {
      id: 'yaman-aaroh-avroh',
      label: '1. Aaroh & Avroh',
      description:
        'Traditional Yaman ascent starting from Mandra Ni (.N R G M D N S\') featuring Tivra Ma (म॑) with all 6 holes open!',
      tip: 'In Standard Hindustani mode, Tivra Ma (M) is played with all 6 holes completely open — balance the bansuri with your thumbs and right pinky.',
      notes: buildNotes('yaman-aa', YAMAN_TONIC, [
        { swaraKey: '.N', beats: 2 },
        { swaraKey: 'R', beats: 2 },
        { swaraKey: 'G', beats: 2 },
        { swaraKey: 'M', beats: 2 },
        { swaraKey: 'D', beats: 2 },
        { swaraKey: 'N', beats: 2 },
        { swaraKey: "S'", beats: 4, ornament: 'hold' },
        { swaraKey: "S'", beats: 2 },
        { swaraKey: 'N', beats: 2 },
        { swaraKey: 'D', beats: 2 },
        { swaraKey: 'P', beats: 2 },
        { swaraKey: 'M', beats: 2 },
        { swaraKey: 'G', beats: 2 },
        { swaraKey: 'R', beats: 2 },
        { swaraKey: 'S', beats: 4, ornament: 'hold' },
      ]),
    },
    {
      id: 'yaman-pakad',
      label: '2. Pakad (Signature Phrase)',
      description:
        'Evening Yaman Pakad highlighting Vadi Ga (ग), Samvadi Ni (नि), and luminous Tivra Ma (म॑).',
      tip: 'Pause slightly on Ga and Ni; keep Tivra Ma light and effortless before resolving into Pa.',
      notes: buildNotes('yaman-pk', YAMAN_TONIC, [
        { swaraKey: '.N', beats: 1.5 },
        { swaraKey: 'R', beats: 1.5 },
        { swaraKey: 'G', beats: 2 },
        { swaraKey: 'M', beats: 1.5 },
        { swaraKey: 'P', beats: 2.5, ornament: 'hold' },
        { swaraKey: 'R', beats: 1 },
        { swaraKey: 'G', beats: 2 },
        { swaraKey: 'R', beats: 1 },
        { swaraKey: '.N', beats: 1.5 },
        { swaraKey: 'R', beats: 1.5 },
        { swaraKey: 'S', beats: 4, ornament: 'hold' },
      ]),
    },
    {
      id: 'yaman-vistar',
      label: '3. Evening Vistar',
      description:
        'Lyrical upper-tetrachord expansion (G M D N S\') descending gracefully through P M G R S.',
      tip: 'Sustain M → D smoothly and keep your upper-octave S\' clear without overblowing.',
      notes: buildNotes('yaman-vs', YAMAN_TONIC, [
        { swaraKey: 'G', beats: 1.5 },
        { swaraKey: 'M', beats: 1.5 },
        { swaraKey: 'D', beats: 2 },
        { swaraKey: 'N', beats: 2 },
        { swaraKey: "S'", beats: 3, ornament: 'hold' },
        { swaraKey: 'N', beats: 1 },
        { swaraKey: 'D', beats: 1.5 },
        { swaraKey: 'P', beats: 1.5 },
        { swaraKey: 'M', beats: 1 },
        { swaraKey: 'G', beats: 2, glideFrom: 'M', ornament: 'meend' },
        { swaraKey: 'R', beats: 1 },
        { swaraKey: 'S', beats: 4, ornament: 'hold' },
      ]),
    },
  ],
};

export const DEMO_SONGS: readonly SongDocumentV2[] = [
  validateSongDocument(THE_MOUNTAIN_DEMO),
  validateSongDocument(RAGA_BHUPALI_DEMO),
  validateSongDocument(RAGA_YAMAN_DEMO),
] as const;
