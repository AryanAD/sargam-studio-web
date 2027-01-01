import { isSwaraKey, midiToFreq, SWARA_SEMITONES } from '../music/swaras';
import type {
  NoteEvent,
  SongDocumentV2,
  SongSection,
  SwaraKey,
  TaalId,
} from '../music/types';
import { validateSongDocument } from '../music/validator';
import type { GeminiGenerateOptions } from './types';

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
const STORAGE_KEY = 'sargam_studio_gemini_api_key';
const MAX_INLINE_AUDIO_BYTES = 8 * 1024 * 1024;

const VALID_TAALS = new Set<TaalId>([
  'off',
  'metronome',
  'keherwa',
  'dadra',
  'teentaal',
  'rupak',
]);

const VALID_ORNAMENTS = new Set<NonNullable<NoteEvent['ornament']>>([
  'kan',
  'meend',
  'gamak',
  'hold',
]);

function getStorage(): Storage | null {
  try {
    if (
      typeof window !== 'undefined' &&
      window.localStorage &&
      typeof window.localStorage.getItem === 'function'
    ) {
      return window.localStorage;
    }
    if (
      globalThis.localStorage &&
      typeof globalThis.localStorage.getItem === 'function'
    ) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function getStoredGeminiKey(): string {
  try {
    return getStorage()?.getItem(STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function setStoredGeminiKey(key: string): void {
  try {
    const storage = getStorage();
    if (!storage) return;
    const trimmed = key.trim();
    if (!trimmed) {
      storage.removeItem(STORAGE_KEY);
    } else {
      storage.setItem(STORAGE_KEY, trimmed);
    }
  } catch {
    // Ignore storage quota or restricted-mode errors
  }
}

export function clearStoredGeminiKey(): void {
  try {
    getStorage()?.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function extractJsonObject(rawText: string): unknown {
  let cleaned = rawText.trim();

  // Strip markdown code fences if present
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(cleaned);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('Gemini returned malformed JSON. Please try again.');
  }
}

function normalizeSwaraToken(raw: unknown): SwaraKey | null {
  if (typeof raw !== 'string') return null;
  const token = raw.trim();
  if (isSwaraKey(token)) return token;
  // Normalize common case slips like lowercase 's' -> 'S' or 'p' -> 'P'
  if (token === 's') return 'S';
  if (token === 'p') return 'P';
  if (token === '.p') return '.P';
  if (token === "s'") return "S'";
  if (token === "p'") return "P'";
  return null;
}

function buildPrompt(options: GeminiGenerateOptions): string {
  const linkInfo = options.parsedLink?.normalizedUrl
    ? `Reference URL (${options.parsedLink.kind}): ${options.parsedLink.normalizedUrl}`
    : '';
  const fluteInfo = options.fluteName ? `Target bansuri flute: ${options.fluteName}.` : '';

  return [
    'You are an expert Indian classical & Bollywood Bansuri musicologist.',
    `Generate a playable, accurate relative Sargam transcription for: "${options.input.trim()}".`,
    linkInfo,
    fluteInfo,
    `Difficulty level: ${options.difficulty}.`,
    '',
    'Return ONLY a single strict JSON object matching this exact schema (no markdown, no commentary):',
    '{',
    '  "title": "Song Title",',
    '  "artist": "Artist Name",',
    '  "bpm": 96,',
    '  "tonicMidi": 62,',
    '  "detectedKey": "D Major (Bilawal)",',
    '  "ragaHint": "Bilawal / Yaman",',
    '  "taal": "keherwa",',
    '  "sections": [',
    '    {',
    '      "label": "1. Sthayi (Main Hook)",',
    '      "description": "Signature opening melody",',
    '      "tip": "Concise 1-sentence beginner bansuri breath & fingering tip.",',
    '      "notes": [',
    '        { "swara": "S", "beats": 1, "lyric": "optional" }',
    '      ]',
    '    }',
    '  ]',
    '}',
    '',
    'Rules:',
    '- Valid swara tokens ONLY: ".P", ".d", ".D", ".n", ".N", "S", "r", "R", "g", "G", "m", "M", "P", "d", "D", "n", "N", "S\'", "r\'", "R\'", "g\'", "G\'", "m\'", "M\'", "P\'".',
    '- Lowercase r/g/d/n = Komal, uppercase M = Tivra Ma, leading dot (.P) = Mandra Saptak, trailing apostrophe (S\') = Taar Saptak.',
    '- beats must be positive numbers like 0.5, 1, 1.5, 2, 3, 4.',
    '- tonicMidi must be an integer between 48 and 84 (e.g. 60=C4, 62=D4, 64=E4, 67=G4).',
    '- bpm must be between 55 and 180.',
    '- taal must be one of: "keherwa", "dadra", "teentaal", "rupak", "metronome", "off".',
    '- Include 2 to 4 musical sections with 6 to 16 notes each, plus a practical beginner bansuri breath tip per section.',
  ]
    .filter(Boolean)
    .join('\n');
}

interface RawGeminiNote {
  swara?: unknown;
  swaraKey?: unknown;
  beats?: unknown;
  lyric?: unknown;
  ornament?: unknown;
  glideFrom?: unknown;
}

interface RawGeminiSection {
  label?: unknown;
  description?: unknown;
  tip?: unknown;
  notes?: unknown;
}

interface RawGeminiPayload {
  title?: unknown;
  artist?: unknown;
  bpm?: unknown;
  tonicMidi?: unknown;
  detectedKey?: unknown;
  ragaHint?: unknown;
  taal?: unknown;
  sections?: unknown;
}

export async function generateSargamWithGemini(
  options: GeminiGenerateOptions,
): Promise<SongDocumentV2> {
  const apiKey = options.apiKey.trim();
  if (!apiKey) {
    throw new Error(
      'Gemini API key is required. Paste your Gemini API key in Settings to generate Sargam.',
    );
  }

  const trimmedInput = options.input.trim();
  if (!trimmedInput && !options.audioBlob) {
    throw new Error('Enter a song name, YouTube/Spotify link, or audio clip to generate Sargam.');
  }

  const parts: Array<
    { text: string } | { inline_data: { mime_type: string; data: string } }
  > = [{ text: buildPrompt(options) }];

  if (
    options.audioBlob &&
    options.audioBlob.size > 0 &&
    options.audioBlob.size <= MAX_INLINE_AUDIO_BYTES
  ) {
    const buffer = await options.audioBlob.arrayBuffer();
    parts.push({
      inline_data: {
        mime_type: options.audioBlob.type || 'audio/mpeg',
        data: arrayBufferToBase64(buffer),
      },
    });
  }

  const response = await fetch(GEMINI_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        temperature: 0.3,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!response.ok) {
    let detail = response.statusText || 'Request failed';
    try {
      const errJson = (await response.json()) as { error?: { message?: string } };
      if (errJson?.error?.message) {
        detail = errJson.error.message;
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(`Gemini API error (${response.status}): ${detail}`);
  }

  const json = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };

  const textOutput =
    json.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('\n')
      .trim() ?? '';

  if (!textOutput) {
    throw new Error('Gemini returned an empty response. Please try again.');
  }

  const parsed = extractJsonObject(textOutput) as RawGeminiPayload;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Gemini response was not a valid JSON object.');
  }

  const rawTonic = typeof parsed.tonicMidi === 'number' && Number.isFinite(parsed.tonicMidi)
    ? Math.round(parsed.tonicMidi)
    : 62;
  const tonicMidi = Math.max(24, Math.min(96, rawTonic));

  const rawBpm = typeof parsed.bpm === 'number' && Number.isFinite(parsed.bpm)
    ? Math.round(parsed.bpm)
    : 96;
  const bpm = Math.max(30, Math.min(260, rawBpm));

  const taal: TaalId =
    typeof parsed.taal === 'string' && VALID_TAALS.has(parsed.taal as TaalId)
      ? (parsed.taal as TaalId)
      : 'keherwa';

  const rawSections = Array.isArray(parsed.sections)
    ? (parsed.sections as RawGeminiSection[])
    : [];

  const sections: SongSection[] = [];
  rawSections.forEach((sec, secIdx) => {
    const rawNotes = Array.isArray(sec?.notes) ? (sec.notes as RawGeminiNote[]) : [];
    let cursorBeat = 0;
    const notes: NoteEvent[] = [];

    rawNotes.forEach((rn, noteIdx) => {
      const swaraKey = normalizeSwaraToken(rn?.swara ?? rn?.swaraKey);
      if (!swaraKey) return;

      const relSemitones = SWARA_SEMITONES[swaraKey];
      const midi = Math.max(0, Math.min(127, tonicMidi + relSemitones));
      const freq = Number(midiToFreq(midi).toFixed(2));
      const rawBeats =
        typeof rn.beats === 'number' && Number.isFinite(rn.beats) && rn.beats > 0
          ? rn.beats
          : 1;
      const beats = Number(Math.max(0.25, Math.min(8, rawBeats)).toFixed(2));
      const startBeat = Number(cursorBeat.toFixed(2));
      cursorBeat += beats;

      const event: NoteEvent = {
        id: `gem-s${secIdx + 1}-n${noteIdx + 1}`,
        swaraKey,
        midi,
        freq,
        beats,
        startBeat,
      };

      const glideFrom = normalizeSwaraToken(rn.glideFrom);
      if (glideFrom) {
        event.glideFrom = glideFrom;
      }

      if (
        typeof rn.ornament === 'string' &&
        VALID_ORNAMENTS.has(rn.ornament as NonNullable<NoteEvent['ornament']>)
      ) {
        event.ornament = rn.ornament as NonNullable<NoteEvent['ornament']>;
      }

      if (typeof rn.lyric === 'string' && rn.lyric.trim().length > 0) {
        event.lyric = rn.lyric.trim();
      }

      notes.push(event);
    });

    if (notes.length > 0) {
      const label =
        typeof sec.label === 'string' && sec.label.trim().length > 0
          ? sec.label.trim()
          : `${sections.length + 1}. Section ${sections.length + 1}`;
      const description =
        typeof sec.description === 'string' ? sec.description.trim() : 'AI-generated Sargam phrase';
      const tip =
        typeof sec.tip === 'string' && sec.tip.trim().length > 0 ? sec.tip.trim() : undefined;

      sections.push({
        id: `gem-sec-${sections.length + 1}`,
        label,
        description,
        ...(tip ? { tip } : {}),
        notes,
      });
    }
  });

  if (sections.length === 0) {
    throw new Error('Gemini did not return any playable Sargam notes. Please try a different query.');
  }

  const title =
    typeof parsed.title === 'string' && parsed.title.trim().length > 0
      ? parsed.title.trim()
      : trimmedInput || 'AI Generated Sargam';

  const artist =
    typeof parsed.artist === 'string' && parsed.artist.trim().length > 0
      ? parsed.artist.trim()
      : 'Gemini Sargam Studio';

  const detectedKey =
    typeof parsed.detectedKey === 'string' && parsed.detectedKey.trim().length > 0
      ? parsed.detectedKey.trim()
      : 'D Major (Bilawal)';

  const ragaHint =
    typeof parsed.ragaHint === 'string' && parsed.ragaHint.trim().length > 0
      ? parsed.ragaHint.trim()
      : undefined;

  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);

  const doc: SongDocumentV2 = {
    schemaVersion: 2,
    id: `gemini-${slug || 'song'}-${Date.now().toString(36)}`,
    title,
    artist,
    sourceType: options.audioBlob ? 'upload_browser' : 'custom',
    detectedKey,
    tonicMidi,
    ...(ragaHint ? { ragaHint } : {}),
    bpm,
    taal,
    difficulty: options.difficulty,
    defaultFingeringMode: 'hindustani_3_closed',
    createdAt: new Date().toISOString(),
    sections,
  };

  if (options.parsedLink && options.parsedLink.kind !== 'query') {
    doc.sourcePlatform = options.parsedLink.kind;
    if (options.parsedLink.normalizedUrl) {
      doc.sourceUrl = options.parsedLink.normalizedUrl;
    }
    if (options.parsedLink.embedUrl) {
      doc.embedUrl = options.parsedLink.embedUrl;
    }
  }

  return validateSongDocument(doc);
}
