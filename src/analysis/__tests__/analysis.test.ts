import { afterEach, describe, expect, it, vi } from 'vitest';
import { midiToFreq } from '../../music/swaras';
import { validateSongDocument } from '../../music/validator';
import {
  clearStoredGeminiKey,
  generateSargamWithGemini,
  getStoredGeminiKey,
  parseSongLink,
  setStoredGeminiKey,
  transcribeAudioBuffer,
} from '../index';

interface SyntheticNote {
  midi: number;
  durationSec: number;
  gapAfterSec?: number;
}

function createSyntheticAudioBuffer(
  notes: SyntheticNote[],
  sampleRate = 44100,
): AudioBuffer {
  const totalSec =
    notes.reduce((sum, n) => sum + n.durationSec + (n.gapAfterSec ?? 0.05), 0) + 0.1;
  const totalSamples = Math.ceil(totalSec * sampleRate);
  const channel = new Float32Array(totalSamples);

  let cursorSample = Math.floor(0.05 * sampleRate);
  for (const note of notes) {
    const freq = midiToFreq(note.midi);
    const numSamples = Math.floor(note.durationSec * sampleRate);
    const fadeSamples = Math.min(Math.floor(0.015 * sampleRate), Math.floor(numSamples / 4));

    for (let i = 0; i < numSamples && cursorSample + i < totalSamples; i++) {
      let env = 1;
      if (i < fadeSamples) env = i / fadeSamples;
      else if (i > numSamples - fadeSamples) env = (numSamples - i) / fadeSamples;
      channel[cursorSample + i] = 0.6 * env * Math.sin((2 * Math.PI * freq * i) / sampleRate);
    }

    cursorSample += numSamples + Math.floor((note.gapAfterSec ?? 0.05) * sampleRate);
  }

  return {
    sampleRate,
    length: totalSamples,
    duration: totalSamples / sampleRate,
    numberOfChannels: 1,
    getChannelData: () => channel,
    copyFromChannel: () => {},
    copyToChannel: () => {},
  } as unknown as AudioBuffer;
}

describe('transcribeAudioBuffer', () => {
  it('recovers exact S R G P swaras and sensible BPM from a synthetic D4-E4-F#4-A4 melody', async () => {
    // D4 (62), E4 (64), F#4 (66), A4 (69) — S, R, G, P in D Major at ~100 BPM (0.6s IOI)
    const buffer = createSyntheticAudioBuffer([
      { midi: 62, durationSec: 0.55, gapAfterSec: 0.05 },
      { midi: 64, durationSec: 0.55, gapAfterSec: 0.05 },
      { midi: 66, durationSec: 0.55, gapAfterSec: 0.05 },
      { midi: 69, durationSec: 0.55, gapAfterSec: 0.05 },
    ]);

    const progressEvents: Array<{ progress: number; stage: string }> = [];
    const doc = await transcribeAudioBuffer(buffer, {
      difficulty: 'beginner',
      title: 'D Major Test Phrase',
      onProgress: (progress, stage) => progressEvents.push({ progress, stage }),
    });

    expect(() => validateSongDocument(doc)).not.toThrow();
    expect(doc.sourceType).toBe('upload_browser');
    expect(doc.title).toBe('D Major Test Phrase');
    expect(doc.tonicMidi).toBe(62);
    expect(doc.bpm).toBeGreaterThanOrEqual(55);
    expect(doc.bpm).toBeLessThanOrEqual(160);

    const swaras = doc.sections.flatMap((sec) => sec.notes.map((n) => n.swaraKey));
    expect(swaras).toEqual(['S', 'R', 'G', 'P']);
    expect(progressEvents.length).toBeGreaterThanOrEqual(3);
    expect(progressEvents[progressEvents.length - 1]?.progress).toBe(1);
  });

  it('honors tonicOverrideMidi and shifts relative swaras accordingly', async () => {
    const buffer = createSyntheticAudioBuffer([
      { midi: 62, durationSec: 0.45, gapAfterSec: 0.05 },
      { midi: 64, durationSec: 0.45, gapAfterSec: 0.05 },
      { midi: 66, durationSec: 0.45, gapAfterSec: 0.05 },
      { midi: 69, durationSec: 0.45, gapAfterSec: 0.05 },
    ]);

    // Override Sa to C4 (60) -> D4=R, E4=G, F#4=M, A4=D
    const doc = await transcribeAudioBuffer(buffer, {
      difficulty: 'intermediate',
      tonicOverrideMidi: 60,
    });

    expect(() => validateSongDocument(doc)).not.toThrow();
    expect(doc.tonicMidi).toBe(60);
    const swaras = doc.sections.flatMap((sec) => sec.notes.map((n) => n.swaraKey));
    expect(swaras).toEqual(['R', 'G', 'M', 'D']);
  });

  it('produces valid documents across pro difficulty and splits sections on long silence gaps', async () => {
    const buffer = createSyntheticAudioBuffer([
      { midi: 62, durationSec: 0.45, gapAfterSec: 0.04 },
      { midi: 66, durationSec: 0.45, gapAfterSec: 1.1 }, // > 0.9s silence gap -> new section
      { midi: 69, durationSec: 0.45, gapAfterSec: 0.04 },
      { midi: 74, durationSec: 0.45, gapAfterSec: 0.04 },
    ]);

    const doc = await transcribeAudioBuffer(buffer, {
      difficulty: 'pro',
      tonicOverrideMidi: 62,
    });

    expect(() => validateSongDocument(doc)).not.toThrow();
    expect(doc.sections.length).toBe(2);
    expect(doc.sections[0].notes.map((n) => n.swaraKey)).toEqual(['S', 'G']);
    expect(doc.sections[1].notes.map((n) => n.swaraKey)).toEqual(['P', "S'"]);
    expect(doc.sections[0].notes[1].glideFrom).toBe('S');
  });

  it('throws a clear error on silent audio', async () => {
    const silent = new Float32Array(22050);
    const buffer = {
      sampleRate: 22050,
      length: silent.length,
      duration: 1,
      numberOfChannels: 1,
      getChannelData: () => silent,
    } as unknown as AudioBuffer;

    await expect(
      transcribeAudioBuffer(buffer, { difficulty: 'beginner' }),
    ).rejects.toThrow(/No melodic pitch/i);
  });
});

describe('parseSongLink', () => {
  it('parses standard YouTube watch, youtu.be, shorts, and YouTube Music URLs', () => {
    const watch = parseSongLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12s');
    expect(watch.kind).toBe('youtube');
    expect(watch.videoOrTrackId).toBe('dQw4w9WgXcQ');
    expect(watch.embedUrl).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');

    const shortLink = parseSongLink('https://youtu.be/dQw4w9WgXcQ?si=test');
    expect(shortLink.kind).toBe('youtube');
    expect(shortLink.embedUrl).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');

    const shorts = parseSongLink('https://www.youtube.com/shorts/abcDEF12345');
    expect(shorts.kind).toBe('youtube');
    expect(shorts.videoOrTrackId).toBe('abcDEF12345');
    expect(shorts.embedUrl).toBe('https://www.youtube-nocookie.com/embed/abcDEF12345');

    const ytMusic = parseSongLink('https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RD123');
    expect(ytMusic.kind).toBe('youtube');
    expect(ytMusic.videoOrTrackId).toBe('dQw4w9WgXcQ');
    expect(ytMusic.embedUrl).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');
  });

  it('parses Spotify track URLs and spotify:track URIs', () => {
    const web = parseSongLink('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=abc');
    expect(web.kind).toBe('spotify');
    expect(web.videoOrTrackId).toBe('4cOdK2wGLETKBW3PvgPWqT');
    expect(web.embedUrl).toBe('https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT');

    const uri = parseSongLink('spotify:track:4cOdK2wGLETKBW3PvgPWqT');
    expect(uri.kind).toBe('spotify');
    expect(uri.videoOrTrackId).toBe('4cOdK2wGLETKBW3PvgPWqT');
    expect(uri.embedUrl).toBe('https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT');
  });

  it('parses direct audio URLs and plain text song queries', () => {
    const mp3 = parseSongLink('https://cdn.example.com/audio/kesariya-flute.mp3?token=1');
    expect(mp3.kind).toBe('audio_url');
    expect(mp3.normalizedUrl).toBe('https://cdn.example.com/audio/kesariya-flute.mp3?token=1');

    const query1 = parseSongLink('Kesariya');
    expect(query1.kind).toBe('query');
    expect(query1.rawInput).toBe('Kesariya');

    const query2 = parseSongLink('The Mountain by Gorillaz');
    expect(query2.kind).toBe('query');
    expect(query2.embedUrl).toBeUndefined();
  });
});

describe('generateSargamWithGemini', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    clearStoredGeminiKey();
  });

  it('stores, reads, and clears the Gemini API key in localStorage', () => {
    const store = new Map<string, string>();
    const mockStorage: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (k: string) => store.get(k) ?? null,
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      removeItem: (k: string) => {
        store.delete(k);
      },
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };
    vi.stubGlobal('localStorage', mockStorage);

    expect(getStoredGeminiKey()).toBe('');
    setStoredGeminiKey('  AIzaTestKey123  ');
    expect(getStoredGeminiKey()).toBe('AIzaTestKey123');
    clearStoredGeminiKey();
    expect(getStoredGeminiKey()).toBe('');
  });

  it('parses fenced JSON, validates invariants, and attaches embedUrl from parsedLink', async () => {
    const geminiPayload = {
      title: 'Kesariya',
      artist: 'Arijit Singh',
      bpm: 94,
      tonicMidi: 62,
      detectedKey: 'D Major (Bilawal)',
      ragaHint: 'Bilawal Thaat',
      taal: 'keherwa',
      sections: [
        {
          label: '1. Sthayi (Hook)',
          description: 'Kesariya tera ishq hai piya',
          tip: 'Keep breath steady across G-m-P transition.',
          notes: [
            { swara: 'S', beats: 1, lyric: 'Ke' },
            { swara: 'R', beats: 0.5, lyric: 'sa' },
            { swara: 'G', beats: 1.5, lyric: 'ri' },
            { swara: 'P', beats: 2, lyric: 'ya' },
          ],
        },
      ],
    };

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ text: '```json\n' + JSON.stringify(geminiPayload) + '\n```' }],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const parsedLink = parseSongLink('https://youtu.be/BddP6PYo2gs');
    const doc = await generateSargamWithGemini({
      apiKey: 'AIza-test-key',
      input: 'https://youtu.be/BddP6PYo2gs',
      parsedLink,
      difficulty: 'beginner',
      fluteName: 'G Base Bansuri',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('gemini-2.5-flash:generateContent');
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe('AIza-test-key');

    expect(() => validateSongDocument(doc)).not.toThrow();
    expect(doc.title).toBe('Kesariya');
    expect(doc.sourcePlatform).toBe('youtube');
    expect(doc.embedUrl).toBe('https://www.youtube-nocookie.com/embed/BddP6PYo2gs');
    expect(doc.sourceUrl).toBe('https://www.youtube.com/watch?v=BddP6PYo2gs');

    const notes = doc.sections[0].notes;
    expect(notes.map((n) => n.swaraKey)).toEqual(['S', 'R', 'G', 'P']);
    expect(notes.map((n) => n.startBeat)).toEqual([0, 1, 1.5, 3]);
    expect(notes[0].freq).toBeCloseTo(midiToFreq(62), 1);
    expect(notes[3].freq).toBeCloseTo(midiToFreq(69), 1);
  });

  it('throws a clear error when API key is missing without calling fetch', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    await expect(
      generateSargamWithGemini({
        apiKey: '   ',
        input: 'Kesariya',
        difficulty: 'beginner',
      }),
    ).rejects.toThrow(/API key is required/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('throws a descriptive error when Gemini returns an HTTP error', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: { message: 'API key not valid.' } }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(
      generateSargamWithGemini({
        apiKey: 'bad-key',
        input: 'Kesariya',
        difficulty: 'beginner',
      }),
    ).rejects.toThrow(/Gemini API error \(400\): API key not valid/i);
  });
});
