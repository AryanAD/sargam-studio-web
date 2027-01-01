import type { GuitarPosition, HoleState, RecorderFingering } from './types';

interface RecorderEntry {
  thumb: HoleState;
  holes: readonly [
    HoleState,
    HoleState,
    HoleState,
    HoleState,
    HoleState,
    HoleState,
    HoleState,
  ];
}

/**
 * Baroque soprano recorder fingering chart (C5 = MIDI 72 through D7 = MIDI 98).
 * Holes ordered top-to-bottom: [L1, L2, L3, R1, R2, R3, R4].
 */
const BAROQUE_RECORDER_CHART: Record<number, RecorderEntry> = {
  72: { thumb: 1, holes: [1, 1, 1, 1, 1, 1, 1] }, // C5
  73: { thumb: 1, holes: [1, 1, 1, 1, 1, 1, 0.5] }, // C#5
  74: { thumb: 1, holes: [1, 1, 1, 1, 1, 1, 0] }, // D5
  75: { thumb: 1, holes: [1, 1, 1, 1, 1, 0.5, 0] }, // D#5
  76: { thumb: 1, holes: [1, 1, 1, 1, 1, 0, 0] }, // E5
  77: { thumb: 1, holes: [1, 1, 1, 1, 0, 1, 1] }, // F5 (Baroque forked)
  78: { thumb: 1, holes: [1, 1, 1, 0, 1, 1, 0] }, // F#5
  79: { thumb: 1, holes: [1, 1, 1, 0, 0, 0, 0] }, // G5
  80: { thumb: 1, holes: [1, 1, 0, 1, 1, 0.5, 0] }, // G#5
  81: { thumb: 1, holes: [1, 1, 0, 0, 0, 0, 0] }, // A5
  82: { thumb: 1, holes: [1, 0, 1, 1, 0, 0, 0] }, // A#5
  83: { thumb: 1, holes: [1, 0, 0, 0, 0, 0, 0] }, // B5
  84: { thumb: 1, holes: [0, 1, 0, 0, 0, 0, 0] }, // C6
  85: { thumb: 0, holes: [1, 1, 0, 0, 0, 0, 0] }, // C#6
  86: { thumb: 0, holes: [0, 1, 0, 0, 0, 0, 0] }, // D6
  87: { thumb: 0, holes: [0, 1, 1, 1, 1, 1, 0] }, // D#6
  88: { thumb: 0.5, holes: [1, 1, 1, 1, 1, 0, 0] }, // E6
  89: { thumb: 0.5, holes: [1, 1, 1, 1, 0, 1, 0] }, // F6
  90: { thumb: 0.5, holes: [1, 1, 1, 0, 1, 0, 0] }, // F#6
  91: { thumb: 0.5, holes: [1, 1, 1, 0, 0, 0, 0] }, // G6
  92: { thumb: 0.5, holes: [1, 1, 0, 1, 0, 0, 0] }, // G#6
  93: { thumb: 0.5, holes: [1, 1, 0, 0, 0, 0, 0] }, // A6
  94: { thumb: 0.5, holes: [1, 1, 0, 1, 1, 1, 0] }, // A#6
  95: { thumb: 0.5, holes: [1, 1, 0, 1, 1, 0, 0] }, // B6
  96: { thumb: 0.5, holes: [1, 0, 0, 1, 1, 0, 0] }, // C7
  97: { thumb: 0.5, holes: [1, 0, 1, 1, 0, 1, 0.5] }, // C#7
  98: { thumb: 0.5, holes: [1, 0, 1, 1, 0, 1, 0] }, // D7
};

const RECORDER_MIN_MIDI = 72; // C5
const RECORDER_MAX_MIDI = 98; // D7

export function getRecorderFingering(midi: number): RecorderFingering {
  let target = Math.round(midi);
  while (target < RECORDER_MIN_MIDI) {
    target += 12;
  }
  while (target > RECORDER_MAX_MIDI) {
    target -= 12;
  }

  const entry = BAROQUE_RECORDER_CHART[target] ?? BAROQUE_RECORDER_CHART[72];
  const octave: RecorderFingering['octave'] =
    target < 84 ? 'low' : target < 96 ? 'mid' : 'high';

  return {
    midi: target,
    thumb: entry.thumb,
    holes: entry.holes,
    octave,
  };
}

interface GuitarStringSpec {
  stringNumber: 1 | 2 | 3 | 4 | 5 | 6;
  stringName: 'e' | 'B' | 'G' | 'D' | 'A' | 'E';
  openMidi: number;
}

const GUITAR_STRINGS: readonly GuitarStringSpec[] = [
  { stringNumber: 1, stringName: 'e', openMidi: 64 }, // E4
  { stringNumber: 2, stringName: 'B', openMidi: 59 }, // B3
  { stringNumber: 3, stringName: 'G', openMidi: 55 }, // G3
  { stringNumber: 4, stringName: 'D', openMidi: 50 }, // D3
  { stringNumber: 5, stringName: 'A', openMidi: 45 }, // A2
  { stringNumber: 6, stringName: 'E', openMidi: 40 }, // E2
] as const;

const GUITAR_MIN_MIDI = 40; // E2 (string 6, fret 0)
const GUITAR_MAX_MIDI = 76; // E5 (string 1, fret 12)
const GUITAR_MAX_FRET = 12;

export function getGuitarPosition(midi: number): GuitarPosition {
  let target = Math.round(midi);
  while (target < GUITAR_MIN_MIDI) {
    target += 12;
  }
  while (target > GUITAR_MAX_MIDI) {
    target -= 12;
  }

  let best: GuitarPosition | null = null;
  for (const str of GUITAR_STRINGS) {
    const fret = target - str.openMidi;
    if (fret >= 0 && fret <= GUITAR_MAX_FRET) {
      if (best === null || fret < best.fret) {
        best = {
          stringNumber: str.stringNumber,
          stringName: str.stringName,
          fret,
          midi: target,
        };
      }
    }
  }

  return (
    best ?? {
      stringNumber: 6,
      stringName: 'E',
      fret: 0,
      midi: GUITAR_MIN_MIDI,
    }
  );
}
