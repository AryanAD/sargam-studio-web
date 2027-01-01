import type { NotationMode, SwaraKey } from './types';

export const SWARA_KEYS: readonly SwaraKey[] = [
  '.P',
  '.d',
  '.D',
  '.n',
  '.N',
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
  "r'",
  "R'",
  "g'",
  "G'",
  "m'",
  "M'",
  "P'",
] as const;

export const SWARA_SEMITONES: Record<SwaraKey, number> = {
  '.P': -5,
  '.d': -4,
  '.D': -3,
  '.n': -2,
  '.N': -1,
  S: 0,
  r: 1,
  R: 2,
  g: 3,
  G: 4,
  m: 5,
  M: 6,
  P: 7,
  d: 8,
  D: 9,
  n: 10,
  N: 11,
  "S'": 12,
  "r'": 13,
  "R'": 14,
  "g'": 15,
  "G'": 16,
  "m'": 17,
  "M'": 18,
  "P'": 19,
};

export const DEVANAGARI_LABELS: Record<SwaraKey, string> = {
  '.P': '.प',
  '.d': '.ध॒',
  '.D': '.ध',
  '.n': '.नि॒',
  '.N': '.नि',
  S: 'सा',
  r: 'रे॒',
  R: 'रे',
  g: 'ग॒',
  G: 'ग',
  m: 'म',
  M: 'म॑',
  P: 'प',
  d: 'ध॒',
  D: 'ध',
  n: 'नि॒',
  N: 'नि',
  "S'": 'सा̇',
  "r'": 'रे॒̇',
  "R'": 'रे̇',
  "g'": 'ग॒̇',
  "G'": 'ग̇',
  "m'": 'म̇',
  "M'": 'म̇॑',
  "P'": 'प̇',
};

export const ENGLISH_LABELS: Record<SwaraKey, string> = {
  '.P': '.P',
  '.d': '.d',
  '.D': '.D',
  '.n': '.n',
  '.N': '.N',
  S: 'S',
  r: 'r',
  R: 'R',
  g: 'g',
  G: 'G',
  m: 'm',
  M: 'M',
  P: 'P',
  d: 'd',
  D: 'D',
  n: 'n',
  N: 'N',
  "S'": "S'",
  "r'": "r'",
  "R'": "R'",
  "g'": "g'",
  "G'": "G'",
  "m'": "m'",
  "M'": "M'",
  "P'": "P'",
};

const SEMITONE_TO_SWARA = new Map<number, SwaraKey>(
  SWARA_KEYS.map((key) => [SWARA_SEMITONES[key], key]),
);

const SWARA_KEY_SET = new Set<string>(SWARA_KEYS);

const WESTERN_PITCH_CLASSES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

export function isSwaraKey(value: unknown): value is SwaraKey {
  return typeof value === 'string' && SWARA_KEY_SET.has(value);
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function midiToWestern(midi: number): string {
  const rounded = Math.round(midi);
  const pitchClass = ((rounded % 12) + 12) % 12;
  const octave = Math.floor(rounded / 12) - 1;
  return `${WESTERN_PITCH_CLASSES[pitchClass]}${octave}`;
}

export function semitonesToSwaraKey(relSemitones: number): SwaraKey {
  let semitones = Math.round(relSemitones);
  while (semitones < -5) {
    semitones += 12;
  }
  while (semitones > 19) {
    semitones -= 12;
  }
  return SEMITONE_TO_SWARA.get(semitones) ?? 'S';
}

export function formatSwaraLabel(
  swaraKey: SwaraKey,
  notation: NotationMode,
  westernNote?: string,
): string {
  if (notation === 'devanagari') {
    return DEVANAGARI_LABELS[swaraKey];
  }
  if (notation === 'western') {
    return westernNote ?? ENGLISH_LABELS[swaraKey];
  }
  return ENGLISH_LABELS[swaraKey];
}
