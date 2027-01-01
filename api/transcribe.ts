import type { DifficultyLevel } from '../src/music/types.js';
import { applyCors, checkRateLimit, type ApiRequest, type ApiResponse } from './_cors.js';
import { generateSargamWithGemini } from './_gemini.js';
import { resolveSongMetadata } from './_oembed.js';

const MAX_BODY_BYTES = Math.floor(4.2 * 1024 * 1024); // 4.2 MB
const MAX_CLIP_DURATION_SEC = 180;
const VALID_DIFFICULTIES = new Set<DifficultyLevel>(['beginner', 'intermediate', 'pro']);

function parseClipRange(
  rawStart: unknown,
  rawEnd: unknown,
): { startSec?: number; endSec?: number; error?: string } {
  if (rawStart === undefined && rawEnd === undefined) {
    return {};
  }
  const startSec = typeof rawStart === 'number' ? rawStart : Number(rawStart);
  const endSec = typeof rawEnd === 'number' ? rawEnd : Number(rawEnd);
  if (!Number.isFinite(startSec) || !Number.isFinite(endSec)) {
    return { error: 'Timestamp range startSec and endSec must be valid numbers.' };
  }
  if (startSec < 0) {
    return { error: 'Timestamp startSec must be >= 0.' };
  }
  if (endSec <= startSec + 2) {
    return { error: 'Selected section must be at least 3 seconds long.' };
  }
  if (endSec - startSec > MAX_CLIP_DURATION_SEC) {
    return {
      error: `Selected section cannot exceed ${MAX_CLIP_DURATION_SEC} seconds (3 minutes).`,
    };
  }
  return {
    startSec: Math.floor(startSec),
    endSec: Math.ceil(endSec),
  };
}

function appendYouTubeClipParams(
  embedUrl: string | undefined,
  startSec: number | undefined,
  endSec: number | undefined,
): string | undefined {
  if (!embedUrl || startSec === undefined || endSec === undefined) {
    return embedUrl;
  }
  const sep = embedUrl.includes('?') ? '&' : '?';
  return `${embedUrl}${sep}start=${Math.floor(startSec)}&end=${Math.ceil(endSec)}`;
}

function parseBody(rawBody: unknown): Record<string, unknown> | null {
  if (!rawBody) return null;
  if (typeof rawBody === 'string') {
    if (Buffer.byteLength(rawBody, 'utf8') > MAX_BODY_BYTES) {
      throw new PayloadTooLargeError();
    }
    try {
      const parsed: unknown = JSON.parse(rawBody);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  if (typeof rawBody === 'object' && !Array.isArray(rawBody)) {
    const serializedLen = Buffer.byteLength(JSON.stringify(rawBody), 'utf8');
    if (serializedLen > MAX_BODY_BYTES) {
      throw new PayloadTooLargeError();
    }
    return rawBody as Record<string, unknown>;
  }
  return null;
}

class PayloadTooLargeError extends Error {
  constructor() {
    super(
      'Audio payload exceeds the 4.2 MB serverless limit. Please trim the clip or let the client downsample it.',
    );
  }
}

function getContentLength(req: ApiRequest): number {
  const raw = req.headers['content-length'] ?? req.headers['Content-Length'];
  const str = Array.isArray(raw) ? raw[0] : raw;
  const parsed = str ? Number(str) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  if (applyCors(req, res)) {
    return;
  }

  if (req.method?.toUpperCase() !== 'POST') {
    res.status(405).json({ error: 'Method not allowed. Use POST.' });
    return;
  }

  if (getContentLength(req) > MAX_BODY_BYTES) {
    res.status(413).json({
      error:
        'Request body exceeds the 4.2 MB limit. Try a shorter audio file or standard compressed MP3/M4A.',
    });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    res.status(503).json({
      error:
        'AI Sargam backend is not configured yet. Add GEMINI_API_KEY in Vercel Project Settings (free key at https://aistudio.google.com/apikey).',
    });
    return;
  }

  let body: Record<string, unknown> | null;
  try {
    body = parseBody(req.body);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      res.status(413).json({ error: err.message });
      return;
    }
    body = null;
  }

  if (!body) {
    res.status(400).json({ error: 'Request body must be a valid JSON object.' });
    return;
  }

  const mode = body.mode;
  if (mode !== 'song_or_link' && mode !== 'audio') {
    res.status(400).json({ error: 'Field "mode" must be "song_or_link" or "audio".' });
    return;
  }

  const difficulty: DifficultyLevel =
    typeof body.difficulty === 'string' &&
    VALID_DIFFICULTIES.has(body.difficulty as DifficultyLevel)
      ? (body.difficulty as DifficultyLevel)
      : 'intermediate';

  const fluteName =
    typeof body.fluteName === 'string' && body.fluteName.trim()
      ? body.fluteName.trim().slice(0, 64)
      : undefined;

  const clipRange = parseClipRange(body.startSec, body.endSec);
  if (clipRange.error) {
    res.status(400).json({ error: clipRange.error });
    return;
  }

  const rate = checkRateLimit(req);
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfterSec));
    res.status(429).json({
      error: `Rate limit reached (15 requests/hour). Please try again in ${Math.ceil(rate.retryAfterSec / 60)} min.`,
      retryAfterSec: rate.retryAfterSec,
    });
    return;
  }

  try {
    if (mode === 'song_or_link') {
      const input = typeof body.input === 'string' ? body.input.trim() : '';
      if (!input || input.length > 500) {
        res.status(400).json({
          error: 'Please enter a song name, YouTube link, or Spotify link (1–500 characters).',
        });
        return;
      }

      const meta = await resolveSongMetadata(input);
      const embedUrl =
        meta.platform === 'youtube'
          ? appendYouTubeClipParams(meta.embedUrl, clipRange.startSec, clipRange.endSec)
          : meta.embedUrl;

      const doc = await generateSargamWithGemini(
        {
          mode: 'song_or_link',
          title: meta.title,
          artist: meta.artist || undefined,
          rawInput: input,
          difficulty,
          fluteName,
          sourceUrl: meta.sourceUrl,
          sourcePlatform: meta.platform,
          embedUrl,
          startSec: clipRange.startSec,
          endSec: clipRange.endSec,
        },
        apiKey,
      );

      res.status(200).json(doc);
      return;
    }

    // mode === 'audio'
    const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim() : '';

    if (!audioBase64 || !mimeType.startsWith('audio/')) {
      res.status(400).json({
        error: 'Audio mode requires non-empty "audioBase64" and an "audio/*" "mimeType".',
      });
      return;
    }

    if (audioBase64.length > MAX_BODY_BYTES) {
      res.status(413).json({
        error: 'Encoded audio exceeds the 4.2 MB serverless limit.',
      });
      return;
    }

    const title =
      typeof body.title === 'string' && body.title.trim()
        ? body.title.trim().slice(0, 120)
        : undefined;
    const artist =
      typeof body.artist === 'string' && body.artist.trim()
        ? body.artist.trim().slice(0, 120)
        : undefined;

    const doc = await generateSargamWithGemini(
      {
        mode: 'audio',
        audioBase64,
        mimeType,
        title,
        artist,
        difficulty,
        fluteName,
        startSec: clipRange.startSec,
        endSec: clipRange.endSec,
      },
      apiKey,
    );

    res.status(200).json(doc);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to generate Sargam chart from AI backend.';
    const status = /quota|rate limit/i.test(message) ? 429 : 502;
    res.status(status).json({ error: message });
  }
}
