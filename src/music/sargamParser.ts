import { isSwaraKey, midiToFreq, SWARA_SEMITONES } from './swaras';
import type {
  BansuriFingeringMode,
  NoteEvent,
  SongCategory,
  SongDocumentV2,
  SongSection,
  SwaraKey,
  TaalId,
} from './types';
import { validateSongDocument } from './validator';

export interface ParsedSargamNote {
  swaraKey: SwaraKey;
  beats: number;
  ornament?: NoteEvent['ornament'];
}

export interface ParsedSargamSection {
  label: string;
  notes: ParsedSargamNote[];
}

export interface ParseSargamOptions {
  /** When true (default), lowercase single letters r, g, d, n map to Komal swaras. */
  lowercaseSingleLetterKomal?: boolean;
}

export interface ParseSargamResult {
  sections: ParsedSargamSection[];
  totalNotes: number;
  unrecognizedTokens: string[];
}

export interface BuildSongFromSargamInput {
  id?: string;
  title: string;
  artist?: string;
  category?: SongCategory;
  rawNotes: string;
  tonicMidi: number;
  detectedKey: string;
  bpm: number;
  taal: TaalId;
  ragaHint?: string;
  fingeringMode?: BansuriFingeringMode;
  lowercaseSingleLetterKomal?: boolean;
}

type BaseSwara = 'S' | 'r' | 'R' | 'g' | 'G' | 'm' | 'M' | 'P' | 'd' | 'D' | 'n' | 'N';

const MANDRA_SWARAS = new Set<BaseSwara>(['P', 'd', 'D', 'n', 'N']);
const TAAR_SWARAS = new Set<BaseSwara>(['S', 'r', 'R', 'g', 'G', 'm', 'M', 'P']);

const DEVANAGARI_BASE_MAP: Record<string, BaseSwara> = {
  'सा': 'S',
  'स': 'S',
  'रे॒': 'r',
  'रे': 'R',
  'रि': 'R',
  'ग॒': 'g',
  'ग': 'G',
  'म': 'm',
  'म॑': 'M',
  'म#': 'M',
  'प': 'P',
  'ध॒': 'd',
  'ध': 'D',
  'नि॒': 'n',
  'नी॒': 'n',
  'नि': 'N',
  'नी': 'N',
};

const FULL_WORD_SHUDDHA: Record<string, BaseSwara> = {
  sa: 'S',
  re: 'R',
  ri: 'R',
  ga: 'G',
  ma: 'm',
  pa: 'P',
  dha: 'D',
  da: 'D',
  ni: 'N',
};

const KOMAL_VARIANT: Partial<Record<BaseSwara, BaseSwara>> = {
  R: 'r',
  r: 'r',
  G: 'g',
  g: 'g',
  D: 'd',
  d: 'd',
  N: 'n',
  n: 'n',
};

function applyOctave(base: BaseSwara, octave: 'mandra' | 'madhya' | 'taar'): SwaraKey {
  if (octave === 'mandra') {
    if (MANDRA_SWARAS.has(base)) {
      return `.${base}` as SwaraKey;
    }
    return base;
  }
  if (octave === 'taar') {
    if (TAAR_SWARAS.has(base)) {
      return `${base}'` as SwaraKey;
    }
    return base;
  }
  return base;
}

function clampBeats(beats: number): number {
  const clamped = Math.max(0.5, Math.min(4, beats));
  return Math.round(clamped * 4) / 4;
}

function parseSingleToken(
  rawToken: string,
  lowercaseSingleLetterKomal: boolean,
): ParsedSargamNote | 'hold' | null {
  let token = rawToken.trim();
  if (!token) return null;

  // Standalone hold markers (-, --, ---, .)
  if (/^[-–—]+$/.test(token)) {
    return 'hold';
  }
  if (token === '.' || token === '·') {
    return 'hold';
  }

  let beats = 1;

  // Explicit duration suffix: :2, :1.5, (2), (1.5)
  const colonDur = /:(\d+(?:\.\d+)?)$/.exec(token);
  if (colonDur) {
    beats = clampBeats(Number(colonDur[1]));
    token = token.slice(0, colonDur.index);
  } else {
    const parenDur = /\((\d+(?:\.\d+)?)\)$/.exec(token);
    if (parenDur) {
      beats = clampBeats(Number(parenDur[1]));
      token = token.slice(0, parenDur.index);
    }
  }

  // Trailing dashes for sustain: Ga- (1.5), Ga-- (2), Ga--- (3), Ga---- (4)
  const dashMatch = /(-+)$/.exec(token);
  if (dashMatch && dashMatch.index > 0) {
    const count = dashMatch[1].length;
    beats = clampBeats(count === 1 ? 1.5 : 1 + count * 0.5);
    if (count >= 3) {
      beats = clampBeats(Math.min(4, count));
    }
    token = token.slice(0, dashMatch.index);
  }

  let octave: 'mandra' | 'madhya' | 'taar' = 'madhya';

  // Leading Mandra markers: .Pa, .P, *Pa, ,Pa
  if (/^[.,]/.test(token)) {
    octave = 'mandra';
    token = token.slice(1);
  }

  // Trailing Mandra comma: Pa, P, Ni,
  if (token.endsWith(',')) {
    octave = 'mandra';
    token = token.slice(0, -1);
  }

  // Check Devanagari combining dot inside the token (e.g. सा̇)
  if (token.includes('\u0307')) {
    octave = 'taar';
    token = token.replace(/\u0307/g, '');
  }

  // Trailing Taar markers: ', ’, *, ^, ˙, 2
  const taarSuffix = /['’*^˙2]+$/.exec(token);
  if (taarSuffix) {
    octave = 'taar';
    token = token.slice(0, taarSuffix.index);
  }

  // Check explicit Komal / Tivra modifiers
  let forceKomal = false;
  let forceTivra = false;

  if (/\(k\)$/i.test(token)) {
    forceKomal = true;
    token = token.slice(0, -3);
  } else if (/\(t\)$/i.test(token)) {
    forceTivra = true;
    token = token.slice(0, -3);
  } else if (token.endsWith('_') || token.endsWith('b')) {
    // Only treat trailing 'b' as flat if preceded by a swara name/letter (not empty)
    if (token.length >= 2) {
      forceKomal = true;
      token = token.slice(0, -1);
    }
  } else if (token.endsWith('#') || token.endsWith('+')) {
    if (token.length >= 2) {
      forceTivra = true;
      token = token.slice(0, -1);
    }
  }

  // Re-check trailing Taar marker if modifier came after apostrophe (e.g. Sa'# or Re_(k)')
  const taarAgain = /['’*^˙2]+$/.exec(token);
  if (taarAgain) {
    octave = 'taar';
    token = token.slice(0, taarAgain.index);
  }

  token = token.trim();
  if (!token) return null;

  let base: BaseSwara | null = null;

  // 1. Direct Devanagari lookup
  if (token in DEVANAGARI_BASE_MAP) {
    base = DEVANAGARI_BASE_MAP[token];
  } else if (token.length === 1) {
    // 2. Single-letter Bhatkhande token
    if (token === 'S' || token === 's') {
      base = 'S';
    } else if (token === 'P' || token === 'p') {
      base = 'P';
    } else if (token === 'm') {
      base = 'm';
    } else if (token === 'M') {
      base = 'M';
    } else if (token === 'R' || token === 'G' || token === 'D' || token === 'N') {
      base = token;
    } else if (token === 'r' || token === 'g' || token === 'd' || token === 'n') {
      base = lowercaseSingleLetterKomal
        ? token
        : (token.toUpperCase() as BaseSwara);
    }
  } else {
    // 3. Full Latin swara name (Sa, Re, Ga, Ma, Pa, Dha, Ni — case-insensitive Shuddha by default)
    const lower = token.toLowerCase();
    if (lower in FULL_WORD_SHUDDHA) {
      base = FULL_WORD_SHUDDHA[lower];
    }
  }

  if (!base) return null;

  if (forceKomal && KOMAL_VARIANT[base]) {
    base = KOMAL_VARIANT[base]!;
  }
  if (forceTivra && (base === 'm' || base === 'M')) {
    base = 'M';
  }

  const swaraKey = applyOctave(base, octave);
  if (!isSwaraKey(swaraKey)) return null;

  return {
    swaraKey,
    beats,
    ...(beats >= 2.5 ? { ornament: 'hold' as const } : {}),
  };
}

function extractHeadingLabel(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  // [Chorus], [Intro], [Part 1]
  const bracketMatch = /^\[([^\]]+)\]$/.exec(trimmed);
  if (bracketMatch) {
    return bracketMatch[1].trim();
  }

  // Heading ending with ":" (e.g., "Intro:", "1. Sthayi:", "Part 2:")
  if (trimmed.endsWith(':') && trimmed.length <= 60) {
    const label = trimmed.slice(0, -1).trim();
    if (label.length > 0) return label;
  }

  return null;
}

function tokenizeLine(line: string): string[] {
  // Remove inline comments (only treat # as a comment at start-of-line or after whitespace so Ma# works)
  const withoutComments = line.replace(/(?:\/\/|(?:^|\s)#).*$/, '').trim();
  if (!withoutComments) return [];

  // Split on whitespace, pipes, slashes, and commas (preserving trailing comma on a note only if no space? Wait: "Sa, Re, Ga" has commas as separators; "Pa," at end or before space could be separator or mandra. Treat ", " as separator!)
  const rough = withoutComments
    .replace(/[|/]+/g, ' ')
    .replace(/,\s+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const tokens: string[] = [];
  for (const chunk of rough) {
    // Handle hyphen-joined sequences like "ga-pa-sa-ga-pa-ni" while keeping trailing holds like "ga---"
    if (/[^-]-[^-]/.test(chunk)) {
      const parts = chunk.split(/(-+)/).filter(Boolean);
      for (const part of parts) {
        if (/^-+$/.test(part)) {
          // Single hyphen between notes is a separator; 2+ hyphens between notes is a hold
          if (part.length >= 2) {
            tokens.push(part);
          }
        } else {
          tokens.push(part);
        }
      }
    } else {
      tokens.push(chunk);
    }
  }

  return tokens;
}

export function parseSargamText(
  rawText: string,
  options?: ParseSargamOptions,
): ParseSargamResult {
  const lowercaseSingleLetterKomal = options?.lowercaseSingleLetterKomal ?? true;
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');

  const sections: ParsedSargamSection[] = [];
  const unrecognizedSet = new Set<string>();

  let currentLabel: string | null = null;
  let currentNotes: ParsedSargamNote[] = [];

  const flushSection = () => {
    if (currentNotes.length === 0) return;
    const label = currentLabel || `Part ${sections.length + 1}`;
    sections.push({ label, notes: currentNotes });
    currentLabel = null;
    currentNotes = [];
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    // Blank line ends the current note block so multi-paragraph notes become clean sections
    if (!trimmed) {
      flushSection();
      continue;
    }

    // Pure comment line
    if (trimmed.startsWith('//') || trimmed.startsWith('#')) {
      continue;
    }

    const heading = extractHeadingLabel(trimmed);
    if (heading) {
      flushSection();
      currentLabel = heading;
      continue;
    }

    // Support "Heading: Ga Pa Sa' ..." on a single line
    const inlineHeading = /^([A-Za-z0-9.\s()-]{2,36}):\s+(.+)$/.exec(trimmed);
    let contentLine = trimmed;
    if (inlineHeading) {
      flushSection();
      currentLabel = inlineHeading[1].trim();
      contentLine = inlineHeading[2];
    }

    const tokens = tokenizeLine(contentLine);
    for (const tok of tokens) {
      const parsed = parseSingleToken(tok, lowercaseSingleLetterKomal);
      if (parsed === 'hold') {
        const prev = currentNotes[currentNotes.length - 1];
        if (prev) {
          const extra = tok.length >= 2 ? tok.length * 0.5 : 1;
          prev.beats = clampBeats(prev.beats + extra);
          if (prev.beats >= 2.5) {
            prev.ornament = 'hold';
          }
        }
      } else if (parsed) {
        currentNotes.push(parsed);
      } else {
        // Ignore pure punctuation like "(" or ")" or ";"
        if (!/^[()[\]{};:,.!?]+$/.test(tok)) {
          unrecognizedSet.add(tok);
        }
      }
    }
  }

  flushSection();

  // If there is only a single unnamed section, give it a friendly label
  if (sections.length === 1 && sections[0].label === 'Part 1') {
    sections[0].label = '1. Main Melody';
  } else {
    sections.forEach((sec, idx) => {
      if (!/^\d+\./.test(sec.label)) {
        sec.label = `${idx + 1}. ${sec.label}`;
      }
    });
  }

  const totalNotes = sections.reduce((sum, sec) => sum + sec.notes.length, 0);

  return {
    sections,
    totalNotes,
    unrecognizedTokens: Array.from(unrecognizedSet),
  };
}

function makeSlugId(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `notes-${slug || 'sargam'}-${Date.now().toString(36)}`;
}

export function buildSongDocumentFromSargam(
  input: BuildSongFromSargamInput,
): SongDocumentV2 {
  const title = input.title.trim();
  if (!title) {
    throw new Error('Please enter a title for your Sargam notes.');
  }

  const parsed = parseSargamText(input.rawNotes, {
    lowercaseSingleLetterKomal: input.lowercaseSingleLetterKomal,
  });

  if (parsed.sections.length === 0 || parsed.totalNotes === 0) {
    throw new Error(
      'No valid Sargam notes found. Try notes like "Sa Re Ga Ma Pa" or "G P S\' G\' P\' N\'".',
    );
  }

  const tonicMidi = Math.max(24, Math.min(96, Math.round(input.tonicMidi)));
  const bpm = Math.max(30, Math.min(260, Math.round(input.bpm)));

  const sections: SongSection[] = parsed.sections.map((sec, sIdx) => {
    let cursorBeat = 0;
    const notes: NoteEvent[] = sec.notes.map((n, nIdx) => {
      const midi = Math.max(0, Math.min(127, tonicMidi + SWARA_SEMITONES[n.swaraKey]));
      const event: NoteEvent = {
        id: `note-s${sIdx + 1}-n${nIdx + 1}`,
        swaraKey: n.swaraKey,
        midi,
        freq: Number(midiToFreq(midi).toFixed(2)),
        beats: n.beats,
        startBeat: Number(cursorBeat.toFixed(2)),
        ...(n.ornament ? { ornament: n.ornament } : {}),
      };
      cursorBeat += n.beats;
      return event;
    });

    return {
      id: `sec-${sIdx + 1}`,
      label: sec.label,
      description: `${notes.length} notes · Custom Sargam`,
      notes,
    };
  });

  const doc: SongDocumentV2 = {
    schemaVersion: 2,
    id: input.id?.trim() || makeSlugId(title),
    title,
    artist: input.artist?.trim() || 'My Notes',
    sourceType: 'custom',
    category: input.category ?? 'my_notes',
    rawNotes: input.rawNotes,
    detectedKey: input.detectedKey.trim() || 'G Major',
    tonicMidi,
    ...(input.ragaHint?.trim() ? { ragaHint: input.ragaHint.trim() } : {}),
    bpm,
    taal: input.taal,
    difficulty: 'beginner',
    defaultFingeringMode: input.fingeringMode ?? 'hindustani_3_closed',
    createdAt: new Date().toISOString(),
    sections,
  };

  return validateSongDocument(doc);
}

export function songSectionsToRawText(song: SongDocumentV2): string {
  if (typeof song.rawNotes === 'string' && song.rawNotes.trim().length > 0) {
    return song.rawNotes;
  }
  return song.sections
    .map((sec) => {
      const cleanLabel = sec.label.replace(/^\d+\.\s*/, '');
      const line = sec.notes
        .map((n) => (n.beats >= 2 ? `${n.swaraKey}:${n.beats}` : n.swaraKey))
        .join(' ');
      return `[${cleanLabel}]\n${line}`;
    })
    .join('\n\n');
}
