import type {
  BansuriFingering,
  BansuriFingeringMode,
  FluteProfile,
  SwaraKey,
} from './types';

export const FLUTE_PROFILES: readonly FluteProfile[] = [
  {
    id: 'bansuri_high_d',
    name: 'High D Bansuri (~10–11 in)',
    saMidi: 86,
    lengthInches: '~10–11 in',
  },
  {
    id: 'bansuri_high_c',
    name: 'High C Bansuri (~11.5–12 in)',
    saMidi: 84,
    lengthInches: '~11.5–12 in',
  },
  {
    id: 'bansuri_g_soprano',
    name: 'G Soprano Bansuri (~13–14 in)',
    saMidi: 79,
    lengthInches: '~13–14 in',
  },
  {
    id: 'bansuri_d_medium',
    name: 'D Medium Bansuri (~17 in)',
    saMidi: 74,
    lengthInches: '~17 in',
  },
  {
    id: 'bansuri_c_natural',
    name: 'C Natural Bansuri (~19 in)',
    saMidi: 72,
    lengthInches: '~19 in',
  },
  {
    id: 'bansuri_g_base',
    name: 'G Base Bansuri (~25–26 in)',
    saMidi: 67,
    lengthInches: '~25–26 in',
  },
  {
    id: 'bansuri_e_base',
    name: 'E Base Bansuri (~29–30 in)',
    saMidi: 64,
    lengthInches: '~29–30 in',
  },
  {
    id: 'bansuri_d_base',
    name: 'D Base Bansuri (~33–34 in)',
    saMidi: 62,
    lengthInches: '~33–34 in',
  },
] as const;

const HINDUSTANI_3_CLOSED: Record<SwaraKey, BansuriFingering> = {
  '.P': {
    swaraKey: '.P',
    holes: [1, 1, 1, 1, 1, 1],
    breath: 'Soft',
    octave: 'mandra',
  },
  '.d': {
    swaraKey: '.d',
    holes: [1, 1, 1, 1, 1, 0.5],
    breath: 'Soft',
    octave: 'mandra',
  },
  '.D': {
    swaraKey: '.D',
    holes: [1, 1, 1, 1, 1, 0],
    breath: 'Soft',
    octave: 'mandra',
  },
  '.n': {
    swaraKey: '.n',
    holes: [1, 1, 1, 1, 0.5, 0],
    breath: 'Soft',
    octave: 'mandra',
  },
  '.N': {
    swaraKey: '.N',
    holes: [1, 1, 1, 1, 0, 0],
    breath: 'Soft',
    octave: 'mandra',
  },
  S: {
    swaraKey: 'S',
    holes: [1, 1, 1, 0, 0, 0],
    breath: 'Steady',
    octave: 'madhya',
  },
  r: {
    swaraKey: 'r',
    holes: [1, 1, 0.5, 0, 0, 0],
    breath: 'Steady',
    octave: 'madhya',
  },
  R: {
    swaraKey: 'R',
    holes: [1, 1, 0, 0, 0, 0],
    breath: 'Steady',
    octave: 'madhya',
  },
  g: {
    swaraKey: 'g',
    holes: [1, 0.5, 0, 0, 0, 0],
    breath: 'Steady',
    octave: 'madhya',
  },
  G: {
    swaraKey: 'G',
    holes: [1, 0, 0, 0, 0, 0],
    breath: 'Steady',
    octave: 'madhya',
  },
  m: {
    swaraKey: 'm',
    holes: [0.5, 0, 0, 0, 0, 0],
    breath: 'Light',
    octave: 'madhya',
  },
  M: {
    swaraKey: 'M',
    holes: [0, 0, 0, 0, 0, 0],
    breath: 'Light',
    octave: 'madhya',
  },
  P: {
    swaraKey: 'P',
    holes: [1, 1, 1, 1, 1, 1],
    breath: 'Focused',
    octave: 'madhya',
    altHoles: [0, 1, 1, 1, 1, 1],
    note: 'Alt: lift L1 [0,1,1,1,1,1] for cleaner resonance',
  },
  d: {
    swaraKey: 'd',
    holes: [1, 1, 1, 1, 1, 0.5],
    breath: 'Focused',
    octave: 'madhya',
  },
  D: {
    swaraKey: 'D',
    holes: [1, 1, 1, 1, 1, 0],
    breath: 'Focused',
    octave: 'madhya',
  },
  n: {
    swaraKey: 'n',
    holes: [1, 1, 1, 1, 0.5, 0],
    breath: 'Focused',
    octave: 'madhya',
  },
  N: {
    swaraKey: 'N',
    holes: [1, 1, 1, 1, 0, 0],
    breath: 'Focused',
    octave: 'madhya',
  },
  "S'": {
    swaraKey: "S'",
    holes: [1, 1, 1, 0, 0, 0],
    breath: 'Faster',
    octave: 'taar',
  },
  "r'": {
    swaraKey: "r'",
    holes: [1, 1, 0.5, 0, 0, 0],
    breath: 'Faster',
    octave: 'taar',
  },
  "R'": {
    swaraKey: "R'",
    holes: [1, 1, 0, 0, 0, 0],
    breath: 'Faster',
    octave: 'taar',
  },
  "g'": {
    swaraKey: "g'",
    holes: [1, 0.5, 0, 0, 0, 0],
    breath: 'Faster',
    octave: 'taar',
  },
  "G'": {
    swaraKey: "G'",
    holes: [1, 0, 0, 0, 0, 0],
    breath: 'Faster',
    octave: 'taar',
  },
  "m'": {
    swaraKey: "m'",
    holes: [0.5, 0, 0, 0, 0, 0],
    breath: 'Faster',
    octave: 'taar',
  },
  "M'": {
    swaraKey: "M'",
    holes: [0, 0, 0, 0, 0, 0],
    breath: 'Faster',
    octave: 'taar',
  },
  "P'": {
    swaraKey: "P'",
    holes: [1, 1, 1, 1, 1, 1],
    breath: 'Faster',
    octave: 'taar',
  },
};

const BEGINNER_6_CLOSED: Record<SwaraKey, BansuriFingering> = {
  // Mandra notes fall below physical 6-closed Sa; fold cleanly up one octave
  '.P': {
    swaraKey: 'P',
    holes: [1, 1, 0, 0, 0, 0],
    breath: 'Steady',
    octave: 'madhya',
    note: 'Folded up 1 octave (below 6-closed Sa)',
  },
  '.d': {
    swaraKey: 'd',
    holes: [1, 0.5, 0, 0, 0, 0],
    breath: 'Steady',
    octave: 'madhya',
    note: 'Folded up 1 octave (below 6-closed Sa)',
  },
  '.D': {
    swaraKey: 'D',
    holes: [1, 0, 0, 0, 0, 0],
    breath: 'Steady',
    octave: 'madhya',
    note: 'Folded up 1 octave (below 6-closed Sa)',
  },
  '.n': {
    swaraKey: 'n',
    holes: [0.5, 0, 0, 0, 0, 0],
    breath: 'Light',
    octave: 'madhya',
    note: 'Folded up 1 octave (below 6-closed Sa)',
  },
  '.N': {
    swaraKey: 'N',
    holes: [0, 0, 0, 0, 0, 0],
    breath: 'Light',
    octave: 'madhya',
    note: 'Folded up 1 octave (below 6-closed Sa)',
  },
  S: {
    swaraKey: 'S',
    holes: [1, 1, 1, 1, 1, 1],
    breath: 'Soft',
    octave: 'madhya',
  },
  r: {
    swaraKey: 'r',
    holes: [1, 1, 1, 1, 1, 0.5],
    breath: 'Soft',
    octave: 'madhya',
  },
  R: {
    swaraKey: 'R',
    holes: [1, 1, 1, 1, 1, 0],
    breath: 'Soft',
    octave: 'madhya',
  },
  g: {
    swaraKey: 'g',
    holes: [1, 1, 1, 1, 0.5, 0],
    breath: 'Soft',
    octave: 'madhya',
  },
  G: {
    swaraKey: 'G',
    holes: [1, 1, 1, 1, 0, 0],
    breath: 'Soft',
    octave: 'madhya',
  },
  m: {
    swaraKey: 'm',
    holes: [1, 1, 1, 0, 0, 0],
    breath: 'Steady',
    octave: 'madhya',
  },
  M: {
    swaraKey: 'M',
    holes: [1, 1, 0.5, 0, 0, 0],
    breath: 'Steady',
    octave: 'madhya',
  },
  P: {
    swaraKey: 'P',
    holes: [1, 1, 0, 0, 0, 0],
    breath: 'Steady',
    octave: 'madhya',
  },
  d: {
    swaraKey: 'd',
    holes: [1, 0.5, 0, 0, 0, 0],
    breath: 'Steady',
    octave: 'madhya',
  },
  D: {
    swaraKey: 'D',
    holes: [1, 0, 0, 0, 0, 0],
    breath: 'Steady',
    octave: 'madhya',
  },
  n: {
    swaraKey: 'n',
    holes: [0.5, 0, 0, 0, 0, 0],
    breath: 'Light',
    octave: 'madhya',
  },
  N: {
    swaraKey: 'N',
    holes: [0, 0, 0, 0, 0, 0],
    breath: 'Light',
    octave: 'madhya',
  },
  "S'": {
    swaraKey: "S'",
    holes: [1, 1, 1, 1, 1, 1],
    breath: 'Faster',
    octave: 'taar',
    note: 'Overblown',
  },
  "r'": {
    swaraKey: "r'",
    holes: [1, 1, 1, 1, 1, 0.5],
    breath: 'Faster',
    octave: 'taar',
  },
  "R'": {
    swaraKey: "R'",
    holes: [1, 1, 1, 1, 1, 0],
    breath: 'Faster',
    octave: 'taar',
  },
  "g'": {
    swaraKey: "g'",
    holes: [1, 1, 1, 1, 0.5, 0],
    breath: 'Faster',
    octave: 'taar',
  },
  "G'": {
    swaraKey: "G'",
    holes: [1, 1, 1, 1, 0, 0],
    breath: 'Faster',
    octave: 'taar',
  },
  "m'": {
    swaraKey: "m'",
    holes: [1, 1, 1, 0, 0, 0],
    breath: 'Faster',
    octave: 'taar',
  },
  "M'": {
    swaraKey: "M'",
    holes: [1, 1, 0.5, 0, 0, 0],
    breath: 'Faster',
    octave: 'taar',
  },
  "P'": {
    swaraKey: "P'",
    holes: [1, 1, 0, 0, 0, 0],
    breath: 'Faster',
    octave: 'taar',
  },
};

export function getBansuriFingering(
  swaraKey: SwaraKey,
  mode: BansuriFingeringMode,
): BansuriFingering {
  if (mode === 'beginner_6_closed') {
    return BEGINNER_6_CLOSED[swaraKey];
  }
  return HINDUSTANI_3_CLOSED[swaraKey];
}
