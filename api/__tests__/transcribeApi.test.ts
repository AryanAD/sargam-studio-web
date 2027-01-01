import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { validateSongDocument } from '../../src/music/validator';
import { applyCors, resetRateLimiter, type ApiRequest, type ApiResponse } from '../_cors.js';
import { extractJsonText, normalizeGeminiResponse } from '../_gemini.js';
import { resolveSongMetadata } from '../_oembed.js';
import healthHandler from '../health.js';
import transcribeHandler from '../transcribe.js';

function createMockResponse() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let jsonBody: unknown = undefined;
  let ended = false;

  const res: ApiResponse = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    setHeader(name: string, value: string) {
      headers[name.toLowerCase()] = value;
    },
    json(body: unknown) {
      jsonBody = body;
      ended = true;
    },
    end() {
      ended = true;
    },
  };

  return {
    res,
    get statusCode() {
      return statusCode;
    },
    get headers() {
      return headers;
    },
    get jsonBody() {
      return jsonBody;
    },
    get ended() {
      return ended;
    },
  };
}

const SAMPLE_GEMINI_PAYLOAD = {
  title: 'Kesariya',
  artist: 'Arijit Singh',
  detectedKey: 'C Major (Bilawal)',
  tonicMidi: 60,
  ragaHint: 'Bilawal Thaat',
  bpm: 94,
  taal: 'keherwa',
  sections: [
    {
      label: '1. Chorus / Hook',
      description: 'Kesariya tera ishq hai piya',
      tip: 'Use a gentle meend from G to P on the opening phrase.',
      notes: [
        { swaraKey: 'G', beats: 1 },
        { swaraKey: 'P', beats: 1.5, ornament: 'meend', glideFrom: 'G' },
        { swaraKey: 'D', beats: 1 },
        { swaraKey: 'P', beats: 2, ornament: 'hold' },
      ],
    },
  ],
};

function makeGeminiHttpResponse(jsonObj: unknown) {
  return new Response(
    JSON.stringify({
      candidates: [
        {
          content: {
            parts: [{ text: JSON.stringify(jsonObj) }],
          },
        },
      ],
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

describe('CORS & health endpoint', () => {
  const originalKey = process.env.GEMINI_API_KEY;
  const originalModel = process.env.GEMINI_MODEL;

  afterEach(() => {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
    if (originalModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = originalModel;
  });

  it('sets CORS headers for allowed origins and handles OPTIONS preflight', () => {
    const allowedOrigins = [
      'https://aryanad.github.io',
      'http://localhost:5173',
      'http://127.0.0.1:4173',
      'https://sargam-studio-preview.vercel.app',
    ];

    for (const origin of allowedOrigins) {
      const mock = createMockResponse();
      const handled = applyCors(
        { method: 'OPTIONS', headers: { origin } },
        mock.res,
      );
      expect(handled).toBe(true);
      expect(mock.statusCode).toBe(204);
      expect(mock.headers['access-control-allow-origin']).toBe(origin);
      expect(mock.headers['access-control-allow-methods']).toContain('POST');
    }

    // Disallowed origin does not receive Access-Control-Allow-Origin
    const evilMock = createMockResponse();
    const handled = applyCors(
      { method: 'GET', headers: { origin: 'https://evil.example.com' } },
      evilMock.res,
    );
    expect(handled).toBe(false);
    expect(evilMock.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('GET /api/health reports aiReady status and v0.5.0', () => {
    delete process.env.GEMINI_API_KEY;
    const mock1 = createMockResponse();
    healthHandler({ method: 'GET', headers: {} }, mock1.res);
    expect(mock1.statusCode).toBe(200);
    expect(mock1.jsonBody).toMatchObject({
      ok: true,
      aiReady: false,
      version: '0.5.0',
    });

    process.env.GEMINI_API_KEY = 'test-secret-key';
    process.env.GEMINI_MODEL = 'gemini-2.5-flash';
    const mock2 = createMockResponse();
    healthHandler({ method: 'GET', headers: {} }, mock2.res);
    expect(mock2.statusCode).toBe(200);
    expect(mock2.jsonBody).toMatchObject({
      ok: true,
      aiReady: true,
      model: 'gemini-2.5-flash',
      version: '0.5.0',
    });
  });
});

describe('oEmbed metadata resolver (_oembed)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resolves YouTube oEmbed title, artist, and embedUrl', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          title: 'Kesariya - Brahmāstra',
          author_name: 'Sony Music India',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const meta = await resolveSongMetadata('https://youtu.be/BddP6PYo2gs');
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('https://www.youtube.com/oembed?url='),
      expect.any(Object),
    );
    expect(meta.oembedResolved).toBe(true);
    expect(meta.platform).toBe('youtube');
    expect(meta.title).toBe('Kesariya - Brahmāstra');
    expect(meta.artist).toBe('Sony Music India');
    expect(meta.embedUrl).toBe('https://www.youtube-nocookie.com/embed/BddP6PYo2gs');
  });

  it('resolves Spotify track URLs & URIs via Spotify oEmbed with graceful fallback on failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          title: 'Tum Hi Ho',
          author_name: 'Arijit Singh',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const meta = await resolveSongMetadata('spotify:track:4cOdK2wGLETKBW3PvgPWqT');
    expect(meta.oembedResolved).toBe(true);
    expect(meta.platform).toBe('spotify');
    expect(meta.title).toBe('Tum Hi Ho');
    expect(meta.embedUrl).toBe('https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT');

    // Graceful fallback if oEmbed fails
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new Error('timeout'));
    const fallback = await resolveSongMetadata(
      'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
    );
    expect(fallback.oembedResolved).toBe(false);
    expect(fallback.platform).toBe('spotify');
    expect(fallback.embedUrl).toBe('https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT');
  });
});

describe('Gemini response normalization (_gemini)', () => {
  it('normalizes swaras, clamps bpm/tonic/beats, computes exact midi & freq, and attaches metadata', () => {
    const doc = normalizeGeminiResponse(
      {
        title: 'Normalized Raga',
        artist: 'Test Artist',
        detectedKey: 'D Major',
        tonicMidi: 62,
        bpm: 400, // out of range -> clamped to 260
        taal: 'invalid_taal',
        sections: [
          {
            label: '1. Alap',
            description: 'Opening',
            notes: [
              { swaraKey: 'Sa', beats: 0.1 }, // alias + clamped to 0.5
              { swaraKey: 'G', beats: 2 },
              { swaraKey: 'P', beats: 99 }, // clamped to 4
            ],
          },
        ],
      },
      {
        mode: 'song_or_link',
        title: 'Fallback',
        rawInput: 'https://youtu.be/BddP6PYo2gs',
        difficulty: 'beginner',
        sourceUrl: 'https://www.youtube.com/watch?v=BddP6PYo2gs',
        sourcePlatform: 'youtube',
        embedUrl: 'https://www.youtube-nocookie.com/embed/BddP6PYo2gs',
      },
    );

    expect(() => validateSongDocument(doc)).not.toThrow();
    expect(doc.bpm).toBe(260);
    expect(doc.taal).toBe('keherwa');
    expect(doc.sourcePlatform).toBe('youtube');
    expect(doc.embedUrl).toBe('https://www.youtube-nocookie.com/embed/BddP6PYo2gs');

    const notes = doc.sections[0].notes;
    expect(notes.map((n) => n.swaraKey)).toEqual(['S', 'G', 'P']);
    expect(notes.map((n) => n.midi)).toEqual([62, 66, 69]);
    expect(notes[2].freq).toBeCloseTo(440, 2); // A4 = MIDI 69 = 440 Hz
    expect(notes.map((n) => n.beats)).toEqual([0.5, 2, 4]);
    expect(notes.map((n) => n.startBeat)).toEqual([0, 0.5, 2.5]);
  });
});

describe('POST /api/transcribe', () => {
  const originalKey = process.env.GEMINI_API_KEY;
  const originalSearch = process.env.GEMINI_ENABLE_SEARCH;

  beforeEach(() => {
    resetRateLimiter();
    process.env.GEMINI_API_KEY = 'secret-test-key';
    delete process.env.GEMINI_ENABLE_SEARCH;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
    if (originalSearch === undefined) delete process.env.GEMINI_ENABLE_SEARCH;
    else process.env.GEMINI_ENABLE_SEARCH = originalSearch;
  });

  it('returns HTTP 503 with friendly setup hint when GEMINI_API_KEY is missing', async () => {
    delete process.env.GEMINI_API_KEY;
    const mock = createMockResponse();
    await transcribeHandler(
      {
        method: 'POST',
        headers: {},
        body: { mode: 'song_or_link', input: 'Kesariya', difficulty: 'beginner' },
      },
      mock.res,
    );

    expect(mock.statusCode).toBe(503);
    expect(JSON.stringify(mock.jsonBody)).toMatch(/GEMINI_API_KEY/i);
  });

  it('handles mode: song_or_link via oEmbed + Gemini and returns validated SongDocumentV2', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ title: 'Kesariya', author_name: 'Sony Music India' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(makeGeminiHttpResponse(SAMPLE_GEMINI_PAYLOAD));

    const mock = createMockResponse();
    await transcribeHandler(
      {
        method: 'POST',
        headers: { origin: 'https://aryanad.github.io', 'x-forwarded-for': '203.0.113.10' },
        body: {
          mode: 'song_or_link',
          input: 'https://www.youtube.com/watch?v=BddP6PYo2gs',
          difficulty: 'intermediate',
          fluteName: 'G Bass',
        },
      },
      mock.res,
    );

    expect(mock.statusCode).toBe(200);
    expect(mock.headers['access-control-allow-origin']).toBe('https://aryanad.github.io');
    const doc = validateSongDocument(mock.jsonBody);
    expect(doc.title).toBe('Kesariya');
    expect(doc.sourcePlatform).toBe('youtube');
    expect(doc.embedUrl).toBe('https://www.youtube-nocookie.com/embed/BddP6PYo2gs');
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('handles mode: audio by sending inlineData to Gemini with x-goog-api-key header', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(makeGeminiHttpResponse(SAMPLE_GEMINI_PAYLOAD));

    const mock = createMockResponse();
    await transcribeHandler(
      {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.11' },
        body: {
          mode: 'audio',
          audioBase64: 'UklGRiQAAABXQVZFZm10IBAAAAABAAEA',
          mimeType: 'audio/wav',
          title: 'My Flute Clip',
          difficulty: 'pro',
        },
      },
      mock.res,
    );

    expect(mock.statusCode).toBe(200);
    const doc = validateSongDocument(mock.jsonBody);
    expect(doc.sourceType).toBe('upload_backend');

    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toContain('generativelanguage.googleapis.com');
    const headers = (init?.headers ?? {}) as Record<string, string>;
    expect(headers['x-goog-api-key']).toBe('secret-test-key');
    const parsedReq = JSON.parse(String(init?.body)) as {
      contents: Array<{ parts: Array<{ inlineData?: { mimeType: string; data: string } }> }>;
    };
    expect(parsedReq.contents[0].parts[1].inlineData).toEqual({
      mimeType: 'audio/wav',
      data: 'UklGRiQAAABXQVZFZm10IBAAAAABAAEA',
    });
  });

  it('rejects oversized payloads (> 4.2 MB) with HTTP 413', async () => {
    const mock = createMockResponse();
    await transcribeHandler(
      {
        method: 'POST',
        headers: { 'content-length': String(5 * 1024 * 1024) },
        body: { mode: 'audio', audioBase64: 'AA==', mimeType: 'audio/wav' },
      },
      mock.res,
    );
    expect(mock.statusCode).toBe(413);
  });

  it('enforces per-IP rate limit (15 requests/hour) and returns HTTP 429 with retryAfterSec', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      makeGeminiHttpResponse(SAMPLE_GEMINI_PAYLOAD),
    );

    const makeReq = (): ApiRequest => ({
      method: 'POST',
      headers: { 'x-forwarded-for': '198.51.100.42' },
      body: { mode: 'song_or_link', input: 'Kesariya', difficulty: 'beginner' },
    });

    for (let i = 0; i < 15; i++) {
      const m = createMockResponse();
      await transcribeHandler(makeReq(), m.res);
      expect(m.statusCode).toBe(200);
    }

    const blocked = createMockResponse();
    await transcribeHandler(makeReq(), blocked.res);
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect((blocked.jsonBody as { retryAfterSec: number }).retryAfterSec).toBeGreaterThan(0);
  });

  it('sends YouTube fileData + videoMetadata startOffset/endOffset when startSec/endSec are given and syncs embedUrl', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ title: 'Kesariya', author_name: 'Sony Music India' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        makeGeminiHttpResponse({
          ...SAMPLE_GEMINI_PAYLOAD,
          sections: [
            {
              ...SAMPLE_GEMINI_PAYLOAD.sections[0],
              startSec: 30,
              endSec: 75,
            },
          ],
        }),
      );

    const mock = createMockResponse();
    await transcribeHandler(
      {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.55' },
        body: {
          mode: 'song_or_link',
          input: 'https://music.youtube.com/watch?v=BddP6PYo2gs',
          difficulty: 'beginner',
          startSec: 30,
          endSec: 75,
        },
      },
      mock.res,
    );

    expect(mock.statusCode).toBe(200);
    const doc = validateSongDocument(mock.jsonBody);
    expect(doc.embedUrl).toBe('https://www.youtube-nocookie.com/embed/BddP6PYo2gs?start=30&end=75');
    expect(doc.sections[0].startSec).toBe(30);
    expect(doc.sections[0].endSec).toBe(75);

    const [, geminiInit] = fetchSpy.mock.calls[1];
    const parsedReq = JSON.parse(String(geminiInit?.body)) as {
      contents: Array<{
        parts: Array<{
          fileData?: { fileUri: string };
          videoMetadata?: { startOffset: string; endOffset: string; fps: number };
        }>;
      }>;
    };
    expect(parsedReq.contents[0].parts[0]).toEqual({
      fileData: { fileUri: 'https://www.youtube.com/watch?v=BddP6PYo2gs' },
      videoMetadata: { startOffset: '30s', endOffset: '75s', fps: 0.25 },
    });
  });

  it('rejects invalid timestamp ranges (endSec <= startSec or > 180s) with HTTP 400', async () => {
    const m1 = createMockResponse();
    await transcribeHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          mode: 'song_or_link',
          input: 'https://youtu.be/BddP6PYo2gs',
          startSec: 60,
          endSec: 50,
        },
      },
      m1.res,
    );
    expect(m1.statusCode).toBe(400);

    const m2 = createMockResponse();
    await transcribeHandler(
      {
        method: 'POST',
        headers: {},
        body: {
          mode: 'song_or_link',
          input: 'https://youtu.be/BddP6PYo2gs',
          startSec: 0,
          endSec: 250,
        },
      },
      m2.res,
    );
    expect(m2.statusCode).toBe(400);
  });

  it('automatically falls back to text metadata arrangement when YouTube Music returns 403 PERMISSION_DENIED on fileData', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ title: 'The Mountain', author_name: 'Gorillaz - Topic' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { message: 'The caller does not have permission' } }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(makeGeminiHttpResponse(SAMPLE_GEMINI_PAYLOAD));

    const mock = createMockResponse();
    await transcribeHandler(
      {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.77' },
        body: {
          mode: 'song_or_link',
          input: 'https://music.youtube.com/watch?v=RestrictedArt1',
          difficulty: 'beginner',
          startSec: 15,
          endSec: 55,
        },
      },
      mock.res,
    );

    expect(mock.statusCode).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    const doc = validateSongDocument(mock.jsonBody);
    expect(doc.embedUrl).toBe(
      'https://www.youtube-nocookie.com/embed/RestrictedArt1?start=15&end=55',
    );
    expect(doc.sections[0].tip).toMatch(/restricted on this track/i);
  });

  it('still surfaces API key rejection error when text-only call itself fails with 403 across fallback models', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(
        JSON.stringify({ error: { message: 'API key not valid' } }),
        { status: 403, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const mock = createMockResponse();
    await transcribeHandler(
      {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.78' },
        body: {
          mode: 'song_or_link',
          input: 'Kesariya',
          difficulty: 'beginner',
        },
      },
      mock.res,
    );

    expect(mock.statusCode).toBe(502);
    expect(JSON.stringify(mock.jsonBody)).toMatch(/GEMINI_API_KEY/i);
  });

  it('uses gemini-helium with JSON mode by default on free keys and enables Google Search when GEMINI_ENABLE_SEARCH=true', async () => {
    // Default (free tier): no tools, JSON mimeType
    const fetchSpy1 = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(makeGeminiHttpResponse(SAMPLE_GEMINI_PAYLOAD));

    const mock1 = createMockResponse();
    await transcribeHandler(
      {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.79' },
        body: {
          mode: 'song_or_link',
          input: 'The Mountain by Gorillaz',
          difficulty: 'beginner',
        },
      },
      mock1.res,
    );
    expect(mock1.statusCode).toBe(200);
    const [url1, init1] = fetchSpy1.mock.calls[0];
    expect(String(url1)).toContain('/models/gemini-helium:generateContent');
    const req1 = JSON.parse(String(init1?.body)) as {
      tools?: unknown;
      generationConfig?: { responseMimeType?: string };
    };
    expect(req1.tools).toBeUndefined();
    expect(req1.generationConfig?.responseMimeType).toBe('application/json');

    // Opt-in Google Search grounding
    vi.restoreAllMocks();
    process.env.GEMINI_ENABLE_SEARCH = 'true';
    const fetchSpy2 = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: `Here are the verified Sargam notes:\n\`\`\`json\n${JSON.stringify(SAMPLE_GEMINI_PAYLOAD)}\n\`\`\`\nEnjoy practicing!`,
                  },
                ],
              },
              groundingMetadata: {
                webSearchQueries: ['The Mountain Gorillaz flute sargam notes'],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const mock2 = createMockResponse();
    await transcribeHandler(
      {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.82' },
        body: {
          mode: 'song_or_link',
          input: 'The Mountain by Gorillaz',
          difficulty: 'beginner',
        },
      },
      mock2.res,
    );

    expect(mock2.statusCode).toBe(200);
    const [, init2] = fetchSpy2.mock.calls[0];
    const parsedReq = JSON.parse(String(init2?.body)) as {
      tools?: Array<{ googleSearch?: Record<string, never> }>;
      generationConfig?: { responseMimeType?: string };
    };
    expect(parsedReq.tools).toEqual([{ googleSearch: {} }]);
    expect(parsedReq.generationConfig?.responseMimeType).toBeUndefined();

    const doc = validateSongDocument(mock2.jsonBody);
    expect(doc.sections[0].tip).toMatch(/Google Search/i);
    expect(doc.sections[0].tip).toMatch(/gemini-helium/i);
  });

  it('falls back from gemini-helium to gemini-3.5-flash-lite on 404 or 429', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { message: 'Model not found' } }),
          { status: 404, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(makeGeminiHttpResponse(SAMPLE_GEMINI_PAYLOAD));

    const mock = createMockResponse();
    await transcribeHandler(
      {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.80' },
        body: {
          mode: 'song_or_link',
          input: 'The Mountain by Gorillaz',
          difficulty: 'beginner',
        },
      },
      mock.res,
    );

    expect(mock.statusCode).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(String(fetchSpy.mock.calls[0][0])).toContain('/models/gemini-helium:generateContent');
    expect(String(fetchSpy.mock.calls[1][0])).toContain(
      '/models/gemini-3.5-flash-lite:generateContent',
    );
    const doc = validateSongDocument(mock.jsonBody);
    expect(doc.sections[0].tip).toMatch(/gemini-3\.5-flash-lite/i);
  });

  it('retries without Google Search tools if Google Search returns HTTP 400 or 429', async () => {
    process.env.GEMINI_ENABLE_SEARCH = 'true';
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { message: 'Search grounding quota exceeded' } }),
          { status: 429, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(makeGeminiHttpResponse(SAMPLE_GEMINI_PAYLOAD));

    const mock = createMockResponse();
    await transcribeHandler(
      {
        method: 'POST',
        headers: { 'x-forwarded-for': '203.0.113.81' },
        body: {
          mode: 'song_or_link',
          input: 'Kesariya',
          difficulty: 'beginner',
        },
      },
      mock.res,
    );

    expect(mock.statusCode).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const retryBody = JSON.parse(String(fetchSpy.mock.calls[1][1]?.body)) as {
      tools?: unknown;
      generationConfig?: { responseMimeType?: string };
    };
    expect(retryBody.tools).toBeUndefined();
    expect(retryBody.generationConfig?.responseMimeType).toBe('application/json');
  });

  it('extractJsonText strips prose around raw JSON objects without fences', () => {
    expect(extractJsonText('Sure! Here is JSON:\n{"a":1,"b":{"c":2}}\nHope that helps.')).toBe(
      '{"a":1,"b":{"c":2}}',
    );
  });
});

describe('Vercel Node ESM import hygiene', () => {
  it('uses explicit .js extensions on all runtime relative imports in api/*.ts and never runtime-imports ../src/', () => {
    const apiDir = dirname(dirname(fileURLToPath(import.meta.url)));
    const tsFiles = readdirSync(apiDir).filter((f) => f.endsWith('.ts'));
    expect(tsFiles.length).toBeGreaterThanOrEqual(5);

    const runtimeImportRegex = /^import\s+(?!type\b)[\s\S]*?\bfrom\s+['"]([^'"]+)['"];?/gm;
    for (const file of tsFiles) {
      const content = readFileSync(join(apiDir, file), 'utf8');
      let match: RegExpExecArray | null;
      while ((match = runtimeImportRegex.exec(content)) !== null) {
        const spec = match[1];
        if (spec.startsWith('.')) {
          expect(spec, `${file} must not runtime-import outside api/`).not.toMatch(/^\.\.\/src\//);
          expect(spec, `${file} runtime import "${spec}" must end with .js for Node ESM`).toMatch(
            /\.js$/,
          );
        }
      }
    }
  });
});
