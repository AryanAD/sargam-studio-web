import type {
  DifficultyLevel,
  NoteEvent,
  SongDocumentV2,
  SongSection,
  SwaraKey,
  TaalId,
} from '../src/music/types.js';
import {
  SWARA_KEYS,
  SWARA_SEMITONES,
  isSwaraKey,
  midiToFreq,
  semitonesToSwaraKey,
  validateSongDocument,
} from './_sargam.js';

export interface GeminiSongOrLinkParams {
  mode: 'song_or_link';
  title: string;
  artist?: string;
  rawInput: string;
  difficulty: DifficultyLevel;
  fluteName?: string;
  sourceUrl?: string;
  sourcePlatform?: 'youtube' | 'spotify' | 'audio_url' | 'mic';
  embedUrl?: string;
  startSec?: number;
  endSec?: number;
}

export interface GeminiAudioParams {
  mode: 'audio';
  audioBase64: string;
  mimeType: string;
  title?: string;
  artist?: string;
  difficulty: DifficultyLevel;
  fluteName?: string;
  startSec?: number;
  endSec?: number;
}

export type GeminiTranscribeParams = GeminiSongOrLinkParams | GeminiAudioParams;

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

const SWARA_ALIAS_MAP: Record<string, SwaraKey> = {
  sa: 'S',
  re: 'R',
  ga: 'G',
  ma: 'm',
  pa: 'P',
  dha: 'D',
  ni: 'N',
  'sa\'': "S'",
  're\'': "R'",
  'ga\'': "G'",
  'ma\'': "m'",
  'pa\'': "P'",
  '.pa': '.P',
  '.dha': '.D',
  '.ni': '.N',
};

const DIFFICULTY_GUIDANCE: Record<DifficultyLevel, string> = {
  beginner:
    'Beginner level: keep the main recognizable melody clean and playable on bansuri, use mostly 0.5–2 beat values, keep octave range comfortable (.P to G\'), avoid rapid ornaments.',
  intermediate:
    'Intermediate level: preserve authentic melodic contour and phrasing with occasional "kan" or "hold" ornaments and natural rhythm.',
  pro:
    'Pro level: include authentic melodic nuances, "meend" with valid "glideFrom" swaras, "kan"/"gamak" ornaments where musically fitting, and expressive phrasing.',
};

function formatMmSs(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

const SCHEMA_PROMPT = `Return ONLY valid JSON matching this exact shape:
{
  "title": "Song Title",
  "artist": "Artist Name",
  "detectedKey": "D Major (Bilawal)",
  "tonicMidi": 62,
  "ragaHint": "Bilawal Thaat / Raga Yaman",
  "bpm": 96,
  "taal": "keherwa",
  "sections": [
    {
      "label": "1. 0:30–0:45 · Opening Phrase",
      "description": "Short 1-line phrase description",
      "tip": "Concise bansuri breath/fingering tip",
      "startSec": 30,
      "endSec": 45,
      "notes": [
        {
          "swaraKey": "S",
          "beats": 1,
          "ornament": "hold",
          "glideFrom": ".N",
          "lyric": "optional syllable"
        }
      ]
    }
  ]
}
Rules:
- Valid swaraKey values ONLY (exact case): ${SWARA_KEYS.join(', ')}
  Lowercase r/g/d/n = komal (flat); lowercase m = shuddha Ma; uppercase M = tivra Ma; leading "." = mandra (lower octave); trailing "'" = taar (upper octave).
- "beats" must be between 0.5 and 4 (e.g. 0.5, 1, 1.5, 2, 3, 4).
- "bpm" must be between 30 and 260.
- "tonicMidi" must be an integer between 24 and 96 (e.g. 60=C4, 62=D4, 64=E4, 65=F4, 67=G4, 69=A4).
- "taal" must be one of: "keherwa", "dadra", "teentaal", "rupak", "metronome", "off".
- Each section MUST contain a real, playable continuous melody (10 to 28 notes per section — NEVER 2–4 random filler notes!).
- Omit "ornament", "glideFrom", and "lyric" when not needed.`;

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
}

function normalizeSwaraKey(raw: unknown, fallbackMidi?: number, tonicMidi = 62): SwaraKey {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (isSwaraKey(trimmed)) {
      return trimmed;
    }
    const alias = SWARA_ALIAS_MAP[trimmed.toLowerCase()];
    if (alias) {
      return alias;
    }
  }
  if (typeof fallbackMidi === 'number' && Number.isFinite(fallbackMidi)) {
    return semitonesToSwaraKey(Math.round(fallbackMidi) - tonicMidi);
  }
  return 'S';
}

function clampBeats(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
    return 1;
  }
  const clamped = Math.max(0.5, Math.min(4, raw));
  return Math.round(clamped * 4) / 4;
}

function makeSlugId(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `ai-${slug || 'sargam'}-${Date.now().toString(36)}`;
}

function stripJsonFences(text: string): string {
  const trimmed = text.trim();
  const fenceMatch = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

export function normalizeGeminiResponse(
  rawParsed: unknown,
  params: GeminiTranscribeParams,
): SongDocumentV2 {
  const obj =
    rawParsed && typeof rawParsed === 'object' && !Array.isArray(rawParsed)
      ? (rawParsed as Record<string, unknown>)
      : {};

  const fallbackTitle =
    params.mode === 'song_or_link'
      ? params.title || params.rawInput
      : params.title || 'AI Transcribed Audio';
  const fallbackArtist =
    (params.artist?.trim() || '') ||
    (params.mode === 'audio' ? 'AI Audio Transcription' : 'AI Sargam Arrangement');

  const title =
    typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : fallbackTitle;
  const artist =
    typeof obj.artist === 'string' && obj.artist.trim() ? obj.artist.trim() : fallbackArtist;

  const rawTonic = typeof obj.tonicMidi === 'number' && Number.isFinite(obj.tonicMidi)
    ? Math.round(obj.tonicMidi)
    : 62;
  const tonicMidi = Math.max(24, Math.min(96, rawTonic));

  const rawBpm = typeof obj.bpm === 'number' && Number.isFinite(obj.bpm)
    ? Math.round(obj.bpm)
    : 96;
  const bpm = Math.max(30, Math.min(260, rawBpm));

  const detectedKey =
    typeof obj.detectedKey === 'string' && obj.detectedKey.trim()
      ? obj.detectedKey.trim()
      : 'D Major (Bilawal)';

  const ragaHint =
    typeof obj.ragaHint === 'string' && obj.ragaHint.trim()
      ? obj.ragaHint.trim()
      : undefined;

  const taal: TaalId =
    typeof obj.taal === 'string' && VALID_TAALS.has(obj.taal as TaalId)
      ? (obj.taal as TaalId)
      : 'keherwa';

  const rawSections = Array.isArray(obj.sections) ? obj.sections : [];
  const sections: SongSection[] = [];

  for (let sIdx = 0; sIdx < rawSections.length; sIdx++) {
    const rawSec = rawSections[sIdx];
    if (!rawSec || typeof rawSec !== 'object' || Array.isArray(rawSec)) continue;
    const secRec = rawSec as Record<string, unknown>;
    const rawNotes = Array.isArray(secRec.notes) ? secRec.notes : [];

    let cursorBeat = 0;
    const notes: NoteEvent[] = [];

    for (let nIdx = 0; nIdx < rawNotes.length; nIdx++) {
      const rawNote = rawNotes[nIdx];
      if (!rawNote || typeof rawNote !== 'object' || Array.isArray(rawNote)) continue;
      const noteRec = rawNote as Record<string, unknown>;

      const swaraKey = normalizeSwaraKey(
        noteRec.swaraKey ?? noteRec.swara ?? noteRec.note,
        typeof noteRec.midi === 'number' ? noteRec.midi : undefined,
        tonicMidi,
      );
      const midi = Math.max(0, Math.min(127, tonicMidi + SWARA_SEMITONES[swaraKey]));
      const freq = Number(midiToFreq(midi).toFixed(2));
      const beats = clampBeats(noteRec.beats);
      const startBeat = Number(cursorBeat.toFixed(2));
      cursorBeat += beats;

      const event: NoteEvent = {
        id: `ai-n-${sections.length + 1}-${notes.length + 1}`,
        swaraKey,
        midi,
        freq,
        beats,
        startBeat,
      };

      if (typeof noteRec.glideFrom === 'string') {
        const g = noteRec.glideFrom.trim();
        if (isSwaraKey(g)) {
          event.glideFrom = g;
        }
      }

      if (
        typeof noteRec.ornament === 'string' &&
        VALID_ORNAMENTS.has(noteRec.ornament as NonNullable<NoteEvent['ornament']>)
      ) {
        event.ornament = noteRec.ornament as NonNullable<NoteEvent['ornament']>;
      }

      if (typeof noteRec.lyric === 'string' && noteRec.lyric.trim()) {
        event.lyric = noteRec.lyric.trim().slice(0, 32);
      }

      notes.push(event);
    }

    if (notes.length === 0) continue;

    const label =
      typeof secRec.label === 'string' && secRec.label.trim()
        ? secRec.label.trim()
        : `${sections.length + 1}. Section ${sections.length + 1}`;
    const description =
      typeof secRec.description === 'string' && secRec.description.trim()
        ? secRec.description.trim()
        : `${notes.length} notes`;
    const tip =
      typeof secRec.tip === 'string' && secRec.tip.trim()
        ? secRec.tip.trim()
        : undefined;

    const rawStartSec =
      typeof secRec.startSec === 'number' && Number.isFinite(secRec.startSec) && secRec.startSec >= 0
        ? Number(secRec.startSec.toFixed(2))
        : undefined;
    const rawEndSec =
      typeof secRec.endSec === 'number' && Number.isFinite(secRec.endSec) && secRec.endSec >= 0
        ? Number(secRec.endSec.toFixed(2))
        : undefined;

    sections.push({
      id: `ai-sec-${sections.length + 1}`,
      label,
      description,
      ...(tip ? { tip } : {}),
      ...(rawStartSec !== undefined ? { startSec: rawStartSec } : {}),
      ...(rawEndSec !== undefined ? { endSec: rawEndSec } : {}),
      notes,
    });
  }

  if (sections.length === 0) {
    throw new Error('AI response did not contain any playable Sargam sections.');
  }

  const sourceType: SongDocumentV2['sourceType'] =
    params.mode === 'audio'
      ? 'upload_backend'
      : params.sourcePlatform === 'youtube' || params.sourcePlatform === 'spotify'
        ? 'youtube_local'
        : 'custom';

  const doc: SongDocumentV2 = {
    schemaVersion: 2,
    id: makeSlugId(title),
    title,
    artist,
    sourceType,
    detectedKey,
    tonicMidi,
    ...(ragaHint ? { ragaHint } : {}),
    bpm,
    taal,
    difficulty: params.difficulty,
    defaultFingeringMode: 'hindustani_3_closed',
    createdAt: new Date().toISOString(),
    sections,
    ...(params.mode === 'song_or_link' && params.sourceUrl
      ? { sourceUrl: params.sourceUrl }
      : {}),
    ...(params.mode === 'song_or_link' && params.sourcePlatform
      ? { sourcePlatform: params.sourcePlatform }
      : {}),
    ...(params.mode === 'song_or_link' && params.embedUrl
      ? { embedUrl: params.embedUrl }
      : {}),
  };

  return validateSongDocument(doc);
}

interface GeminiCallSuccess {
  ok: true;
  text: string;
}

interface GeminiCallFailure {
  ok: false;
  status: number;
  detail: string;
}

async function invokeGeminiGenerateContent(
  parts: Array<Record<string, unknown>>,
  apiKey: string,
  model: string,
): Promise<GeminiCallSuccess | GeminiCallFailure> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.2,
      },
    }),
  });

  if (!resp.ok) {
    let detail = '';
    try {
      const errBody = (await resp.json()) as { error?: { message?: string } };
      if (typeof errBody?.error?.message === 'string' && errBody.error.message.trim()) {
        detail = ` (${errBody.error.message.trim().slice(0, 160)})`;
      }
    } catch {
      // Ignore non-JSON error body
    }
    return { ok: false, status: resp.status, detail };
  }

  const payload = (await resp.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };

  const text = payload.candidates?.[0]?.content?.parts
    ?.map((p) => (typeof p.text === 'string' ? p.text : ''))
    .join('')
    .trim();

  if (!text) {
    throw new Error('Gemini returned an empty response. Please try again.');
  }

  return { ok: true, text };
}

function throwGeminiHttpError(status: number, detail: string): never {
  if (status === 429) {
    throw new Error(`Gemini API quota reached. Please wait a minute and try again.${detail}`);
  }
  if (status === 401 || status === 403) {
    throw new Error(
      `Gemini API key was rejected by Google AI. Verify GEMINI_API_KEY on Vercel.${detail}`,
    );
  }
  throw new Error(`Gemini API request failed with status ${status}.${detail}`);
}

export async function generateSargamWithGemini(
  params: GeminiTranscribeParams,
  apiKey: string,
  model = getGeminiModel(),
): Promise<SongDocumentV2> {
  const fluteNote = params.fluteName
    ? `Target bansuri scale: ${params.fluteName}.`
    : 'Target instrument: Hindustani Bansuri.';

  const parts: Array<Record<string, unknown>> = [];
  let fallbackTextPrompt: string | null = null;
  let usedMetadataFallback = false;

  if (params.mode === 'song_or_link') {
    const isYouTubeClip = params.sourcePlatform === 'youtube' && Boolean(params.sourceUrl);
    if (isYouTubeClip && params.sourceUrl) {
      const clipStart = Math.max(0, Math.floor(params.startSec ?? 0));
      const clipEnd = Math.max(clipStart + 5, Math.ceil(params.endSec ?? clipStart + 45));
      const clipLen = clipEnd - clipStart;
      const rangeText = `${formatMmSs(clipStart)}–${formatMmSs(clipEnd)}`;

      parts.push({
        fileData: {
          fileUri: params.sourceUrl,
        },
        videoMetadata: {
          startOffset: `${clipStart}s`,
          endOffset: `${clipEnd}s`,
          fps: 0.25,
        },
      });

      const prompt = [
        'You are an expert Hindustani classical & Bansuri musicologist and audio transcriber.',
        `LISTEN DIRECTLY to the audio track in the attached YouTube clip of "${params.title}"${params.artist ? ` by ${params.artist}` : ''} from ${formatMmSs(clipStart)} to ${formatMmSs(clipEnd)} (${clipLen} seconds).`,
        `Transcribe ONLY the actual foreground vocal, flute, or lead instrumental melody heard inside ${rangeText}. Do NOT invent notes from other parts of the song.`,
        `Break this ${clipLen}-second clip into 1 to 3 consecutive timestamped phrase sections (e.g., "1. ${formatMmSs(clipStart)}–..." covering ~10–25 seconds each) with numeric startSec and endSec matching the exact video timestamps.`,
        'Every section MUST contain a complete, continuous, recognizable melodic phrase of 10 to 28 notes matching the real rhythm and pitch contour heard — NEVER output tiny 2–4 note fragments.',
        `Include "(${rangeText})" in the title only if helpful, or keep the clean song title "${params.title}".`,
        fluteNote,
        DIFFICULTY_GUIDANCE[params.difficulty],
        SCHEMA_PROMPT,
      ]
        .filter(Boolean)
        .join('\n\n');

      parts.push({ text: prompt });

      fallbackTextPrompt = [
        'You are an expert Hindustani classical & Bansuri musicologist.',
        `Create a musically accurate Indian Sargam practice chart for the song: "${params.title}"${params.artist ? ` by ${params.artist}` : ''}, focusing specifically on the section around ${rangeText} (${clipLen} seconds).`,
        `Break the arrangement into 1 to 3 consecutive sections labeled with timestamps in ${rangeText} (with numeric startSec/endSec), each containing 10 to 24 continuous playable notes matching the song's authentic melody.`,
        fluteNote,
        DIFFICULTY_GUIDANCE[params.difficulty],
        SCHEMA_PROMPT,
      ]
        .filter(Boolean)
        .join('\n\n');
    } else {
      const prompt = [
        'You are an expert Hindustani classical & Bansuri musicologist.',
        `Create a complete, musically accurate multi-section Indian Sargam practice chart for the song: "${params.title}"${params.artist ? ` by ${params.artist}` : ''}.`,
        params.sourceUrl ? `Reference link: ${params.sourceUrl}` : '',
        'Include 2 to 4 clearly labeled recognizable sections (e.g. Intro, Verse/Sthayi, Chorus/Hook), each with 10 to 24 continuous playable notes.',
        fluteNote,
        DIFFICULTY_GUIDANCE[params.difficulty],
        SCHEMA_PROMPT,
      ]
        .filter(Boolean)
        .join('\n\n');

      parts.push({ text: prompt });
    }
  } else {
    const rangeHint =
      params.startSec !== undefined && params.endSec !== undefined
        ? `This audio clip corresponds to ${formatMmSs(params.startSec)}–${formatMmSs(params.endSec)} of the song. Label sections with these exact timestamps.`
        : '';
    const prompt = [
      'You are an expert Hindustani classical & Bansuri musicologist and audio transcriber.',
      'Listen carefully to the attached audio recording. Identify the main vocal or instrumental melody, determine the tonic (Sa), scale/thaat, and tempo (BPM), and transcribe the melody into 1 to 3 continuous, playable Indian Sargam phrase sections (10 to 28 notes per section).',
      rangeHint,
      params.title ? `Song title hint: "${params.title}"` : '',
      params.artist ? `Artist hint: "${params.artist}"` : '',
      fluteNote,
      DIFFICULTY_GUIDANCE[params.difficulty],
      SCHEMA_PROMPT,
    ]
      .filter(Boolean)
      .join('\n\n');

    parts.push({ text: prompt });
    parts.push({
      inlineData: {
        mimeType: params.mimeType,
        data: params.audioBase64,
      },
    });
  }

  let result = await invokeGeminiGenerateContent(parts, apiKey, model);

  if (!result.ok && fallbackTextPrompt) {
    const { status } = result as GeminiCallFailure;
    if (status === 400 || status === 403 || status === 404) {
      usedMetadataFallback = true;
      result = await invokeGeminiGenerateContent([{ text: fallbackTextPrompt }], apiKey, model);
    }
  }

  if (!result.ok) {
    const { status, detail } = result as GeminiCallFailure;
    throwGeminiHttpError(status, detail);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonFences(result.text));
  } catch {
    throw new Error('Gemini returned malformed JSON. Please try again.');
  }

  const doc = normalizeGeminiResponse(parsed, params);
  if (usedMetadataFallback && doc.sections[0]) {
    const note =
      'Direct YouTube audio was restricted on this track, so notes were arranged from song metadata (try a standard public YouTube video or Upload Audio for direct audio listening).';
    doc.sections[0].tip = doc.sections[0].tip ? `${doc.sections[0].tip} · ${note}` : note;
  }
  return doc;
}
