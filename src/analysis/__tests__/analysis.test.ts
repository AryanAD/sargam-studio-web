import { afterEach, describe, expect, it, vi } from 'vitest';
import { midiToFreq } from '../../music/swaras';
import { validateSongDocument } from '../../music/validator';
import {
  SALIENCE_NUM_BINS,
  checkAiBackendHealth,
  computeSalienceMatrix,
  extractCenterLead,
  fetchDirectAudioAsFile,
  fft,
  ifft,
  parseSongLink,
  prepareAudioForApiUpload,
  requestSargamFromAudio,
  requestSargamFromSongOrLink,
  separateHarmonic,
  trackMelodyViterbi,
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

/**
 * Generates a realistic polyphonic stereo mix:
 * - Center-panned harmonic foreground melody (fundamental + 2nd & 3rd harmonics)
 * - Soft panned bass/chord accompaniment
 * - Sharp broadband percussive click bursts every 0.3s
 */
function createPolyphonicDrumChordBuffer(
  notes: SyntheticNote[],
  sampleRate = 22050,
): AudioBuffer {
  const totalSec =
    notes.reduce((sum, n) => sum + n.durationSec + (n.gapAfterSec ?? 0.06), 0) + 0.15;
  const totalSamples = Math.ceil(totalSec * sampleRate);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  // Foreground center-panned lead melody with rich flute/vocal harmonics
  let cursorSample = Math.floor(0.08 * sampleRate);
  for (const note of notes) {
    const freq = midiToFreq(note.midi);
    const numSamples = Math.floor(note.durationSec * sampleRate);
    const fadeSamples = Math.min(Math.floor(0.015 * sampleRate), Math.floor(numSamples / 4));

    for (let i = 0; i < numSamples && cursorSample + i < totalSamples; i++) {
      let env = 1;
      if (i < fadeSamples) env = i / fadeSamples;
      else if (i > numSamples - fadeSamples) env = (numSamples - i) / fadeSamples;

      const t = i / sampleRate;
      const lead =
        env *
        (0.55 * Math.sin(2 * Math.PI * freq * t) +
          0.22 * Math.sin(2 * Math.PI * freq * 2 * t) +
          0.11 * Math.sin(2 * Math.PI * freq * 3 * t));
      left[cursorSample + i] += lead;
      right[cursorSample + i] += lead;
    }

    cursorSample += numSamples + Math.floor((note.gapAfterSec ?? 0.06) * sampleRate);
  }

  // Layer soft bass chord (D3 = 50, A3 = 57) panned wide + sharp percussive clicks
  const bassFreq1 = midiToFreq(50);
  const bassFreq2 = midiToFreq(57);
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const bass1 = 0.14 * Math.sin(2 * Math.PI * bassFreq1 * t);
    const bass2 = 0.12 * Math.sin(2 * Math.PI * bassFreq2 * t);
    // Panned accompaniment (left-heavy bass1, right-heavy bass2)
    left[i] += bass1 * 1.3 + bass2 * 0.3;
    right[i] += bass1 * 0.3 + bass2 * 1.3;
  }

  // Add sharp transient drum clicks every 0.3s (10ms broadband burst)
  const clickInterval = Math.floor(0.3 * sampleRate);
  const clickLen = Math.floor(0.01 * sampleRate);
  for (let pos = Math.floor(0.12 * sampleRate); pos + clickLen < totalSamples; pos += clickInterval) {
    for (let j = 0; j < clickLen; j++) {
      const env = Math.exp(-j / (clickLen * 0.25));
      // Deterministic pseudo-noise impulse
      const impulse = Math.sin(j * 12.9898) * 0.55 * env;
      left[pos + j] += impulse;
      right[pos + j] += impulse;
    }
  }

  return {
    sampleRate,
    length: totalSamples,
    duration: totalSamples / sampleRate,
    numberOfChannels: 2,
    getChannelData: (ch: number) => (ch === 0 ? left : right),
    copyFromChannel: () => {},
    copyToChannel: () => {},
  } as unknown as AudioBuffer;
}

describe('dspCore & viterbiTracker', () => {
  it('round-trips arbitrary signals cleanly through fft and ifft', () => {
    const n = 256;
    const orig = new Float32Array(n);
    const re = new Float32Array(n);
    const im = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      orig[i] = Math.sin((2 * Math.PI * 7 * i) / n) + 0.4 * Math.cos((2 * Math.PI * 19 * i) / n);
      re[i] = orig[i];
    }

    fft(re, im);
    ifft(re, im);

    for (let i = 0; i < n; i++) {
      expect(re[i]).toBeCloseTo(orig[i], 4);
      expect(im[i]).toBeCloseTo(0, 4);
    }
  });

  it('extractCenterLead leaves mono-in-stereo recordings untouched and suppresses panned side energy', () => {
    const sr = 22050;
    const len = sr;
    const center = new Float32Array(len);
    const left = new Float32Array(len);
    const right = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const c = 0.5 * Math.sin((2 * Math.PI * 440 * i) / sr);
      const panned = 0.4 * Math.sin((2 * Math.PI * 1200 * i) / sr);
      center[i] = c;
      left[i] = c + panned;
      right[i] = c - panned;
    }

    const monoStereoBuf = {
      sampleRate: sr,
      length: len,
      duration: 1,
      numberOfChannels: 2,
      getChannelData: () => center,
    } as unknown as AudioBuffer;

    const untouched = extractCenterLead(monoStereoBuf);
    expect(untouched.samples[5000]).toBeCloseTo(center[5000], 5);

    const pannedBuf = {
      sampleRate: sr,
      length: len,
      duration: 1,
      numberOfChannels: 2,
      getChannelData: (ch: number) => (ch === 0 ? left : right),
    } as unknown as AudioBuffer;

    const isolated = extractCenterLead(pannedBuf);
    expect(isolated.samples.length).toBe(len);
    // Out-of-phase panned sine cancels completely in mid = (L+R)/2
    expect(isolated.samples[5000]).toBeCloseTo(center[5000], 3);
  });

  it('separateHarmonic attenuates sharp percussive transients while retaining sustained tones', () => {
    const sr = 22050;
    const len = sr;
    const sig = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      sig[i] = 0.4 * Math.sin((2 * Math.PI * 440 * i) / sr);
    }
    // Single sharp impulse click in the middle
    const clickPos = Math.floor(sr * 0.5);
    sig[clickPos] += 1.0;

    const harmonic = separateHarmonic(sig, sr);
    expect(harmonic.length).toBe(len);
    // Click spike is strongly attenuated
    expect(Math.abs(harmonic[clickPos])).toBeLessThan(0.75);
    // Sustained sine energy away from click is preserved
    let rms = 0;
    for (let i = 2000; i < 6000; i++) rms += harmonic[i] * harmonic[i];
    rms = Math.sqrt(rms / 4000);
    expect(rms).toBeGreaterThan(0.2);
  });

  it('computeSalienceMatrix produces 154 bins and trackMelodyViterbi locks onto 440 Hz (MIDI 69)', () => {
    const sr = 22050;
    const len = Math.floor(sr * 0.6);
    const sig = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      sig[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / sr);
    }

    const salience = computeSalienceMatrix(sig, sr);
    expect(salience.length).toBeGreaterThan(5);
    expect(salience[0].salience.length).toBe(SALIENCE_NUM_BINS);
    expect(SALIENCE_NUM_BINS).toBe(154);

    const tracked = trackMelodyViterbi(salience);
    const voiced = tracked.filter((f) => f.midi !== null);
    expect(voiced.length).toBeGreaterThan(5);
    const midFrame = voiced[Math.floor(voiced.length / 2)];
    expect(Math.round(midFrame.midi!)).toBe(69);
  });
});

describe('transcribeAudioBuffer', () => {
  it('recovers exact S R G P from D4-E4-F#4-A4 in monophonic mode', async () => {
    const buffer = createSyntheticAudioBuffer([
      { midi: 62, durationSec: 0.55, gapAfterSec: 0.05 },
      { midi: 64, durationSec: 0.55, gapAfterSec: 0.05 },
      { midi: 66, durationSec: 0.55, gapAfterSec: 0.05 },
      { midi: 69, durationSec: 0.55, gapAfterSec: 0.05 },
    ]);

    const progressEvents: Array<{ progress: number; stage: string }> = [];
    const doc = await transcribeAudioBuffer(buffer, {
      difficulty: 'beginner',
      title: 'D Major Mono Phrase',
      usePolyphonicSeparation: false,
      onProgress: (progress, stage) => progressEvents.push({ progress, stage }),
    });

    expect(() => validateSongDocument(doc)).not.toThrow();
    expect(doc.sourceType).toBe('upload_browser');
    expect(doc.title).toBe('D Major Mono Phrase');
    expect(doc.tonicMidi).toBe(62);
    expect(doc.bpm).toBeGreaterThanOrEqual(55);
    expect(doc.bpm).toBeLessThanOrEqual(160);

    const swaras = doc.sections.flatMap((sec) => sec.notes.map((n) => n.swaraKey));
    expect(swaras).toEqual(['S', 'R', 'G', 'P']);
    expect(progressEvents[progressEvents.length - 1]?.progress).toBe(1);
  });

  it('recovers exact S R G P from D4-E4-F#4-A4 in polyphonic HPSS + Viterbi mode', async () => {
    const buffer = createSyntheticAudioBuffer([
      { midi: 62, durationSec: 0.55, gapAfterSec: 0.06 },
      { midi: 64, durationSec: 0.55, gapAfterSec: 0.06 },
      { midi: 66, durationSec: 0.55, gapAfterSec: 0.06 },
      { midi: 69, durationSec: 0.55, gapAfterSec: 0.06 },
    ]);

    const stages: string[] = [];
    const doc = await transcribeAudioBuffer(buffer, {
      difficulty: 'beginner',
      title: 'D Major Poly Phrase',
      usePolyphonicSeparation: true,
      sourceUrl: 'https://www.youtube.com/watch?v=test12345',
      sourcePlatform: 'youtube',
      embedUrl: 'https://www.youtube-nocookie.com/embed/test12345',
      onProgress: (_p, stage) => stages.push(stage),
    });

    expect(() => validateSongDocument(doc)).not.toThrow();
    expect(doc.tonicMidi).toBe(62);
    expect(doc.sourcePlatform).toBe('youtube');
    expect(doc.embedUrl).toBe('https://www.youtube-nocookie.com/embed/test12345');
    expect(stages).toContain('Separating drums & harmonies');
    expect(stages).toContain('Tracking lead melody (Viterbi)');

    const swaras = doc.sections.flatMap((sec) => sec.notes.map((n) => n.swaraKey));
    expect(swaras).toEqual(['S', 'R', 'G', 'P']);
  });

  it('recovers melody from polyphonic chord + percussive drum click mix via HPSS + Salience + Viterbi', async () => {
    const buffer = createPolyphonicDrumChordBuffer([
      { midi: 62, durationSec: 0.55, gapAfterSec: 0.06 },
      { midi: 64, durationSec: 0.55, gapAfterSec: 0.06 },
      { midi: 66, durationSec: 0.55, gapAfterSec: 0.06 },
      { midi: 69, durationSec: 0.55, gapAfterSec: 0.06 },
    ]);

    const doc = await transcribeAudioBuffer(buffer, {
      difficulty: 'beginner',
      tonicOverrideMidi: 62,
      usePolyphonicSeparation: true,
    });

    expect(() => validateSongDocument(doc)).not.toThrow();
    const swaras = doc.sections.flatMap((sec) => sec.notes.map((n) => n.swaraKey));
    expect(swaras).toEqual(['S', 'R', 'G', 'P']);
  });

  it('detects Kalyan Thaat (Tivra Ma M / F# over C) via 5-Thaat correlation', async () => {
    // C4 (60), D4 (62), E4 (64), F#4 (66 = Tivra Ma), G4 (67), A4 (69), B4 (71), C5 (72)
    const buffer = createSyntheticAudioBuffer([
      { midi: 60, durationSec: 0.45, gapAfterSec: 0.05 },
      { midi: 62, durationSec: 0.35, gapAfterSec: 0.05 },
      { midi: 64, durationSec: 0.35, gapAfterSec: 0.05 },
      { midi: 66, durationSec: 0.45, gapAfterSec: 0.05 },
      { midi: 67, durationSec: 0.45, gapAfterSec: 0.05 },
      { midi: 60, durationSec: 0.5, gapAfterSec: 0.05 },
    ]);

    const doc = await transcribeAudioBuffer(buffer, {
      difficulty: 'intermediate',
      tonicOverrideMidi: 60,
      usePolyphonicSeparation: true,
    });

    expect(() => validateSongDocument(doc)).not.toThrow();
    expect(doc.tonicMidi).toBe(60);
    expect(doc.ragaHint).toBe('Kalyan Thaat');
    expect(doc.detectedKey).toContain('Kalyan');

    const swaras = doc.sections.flatMap((sec) => sec.notes.map((n) => n.swaraKey));
    expect(swaras).toEqual(['S', 'R', 'G', 'M', 'P', 'S']);
  });

  it('slices audio cleanly using startSec and endSec to isolate only the requested window', async () => {
    // First 1.2s: C4, D4; Next 1.2s: G4, A4
    const buffer = createSyntheticAudioBuffer([
      { midi: 60, durationSec: 0.55, gapAfterSec: 0.05 }, // 0.05..0.60
      { midi: 62, durationSec: 0.55, gapAfterSec: 0.05 }, // 0.65..1.20
      { midi: 67, durationSec: 0.55, gapAfterSec: 0.05 }, // 1.25..1.80
      { midi: 69, durationSec: 0.55, gapAfterSec: 0.05 }, // 1.85..2.40
    ]);

    const doc = await transcribeAudioBuffer(buffer, {
      difficulty: 'beginner',
      tonicOverrideMidi: 60,
      startSec: 1.22,
      endSec: 2.5,
      usePolyphonicSeparation: true,
    });

    expect(() => validateSongDocument(doc)).not.toThrow();
    const swaras = doc.sections.flatMap((sec) => sec.notes.map((n) => n.swaraKey));
    expect(swaras).toEqual(['P', 'D']);
  });

  it('produces valid documents across pro difficulty and splits sections on long silence gaps', async () => {
    const buffer = createSyntheticAudioBuffer([
      { midi: 62, durationSec: 0.45, gapAfterSec: 0.04 },
      { midi: 66, durationSec: 0.45, gapAfterSec: 1.1 },
      { midi: 69, durationSec: 0.45, gapAfterSec: 0.04 },
      { midi: 74, durationSec: 0.45, gapAfterSec: 0.04 },
    ]);

    const doc = await transcribeAudioBuffer(buffer, {
      difficulty: 'pro',
      tonicOverrideMidi: 62,
      usePolyphonicSeparation: false,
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

describe('directAudioFetch & apiClient', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('fetches direct audio URLs as a File and surfaces polite CORS errors', async () => {
    const payload = new Uint8Array([0x49, 0x44, 0x33, 0x03]);
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(payload, {
        status: 200,
        headers: { 'Content-Type': 'audio/mpeg' },
      }),
    );

    const file = await fetchDirectAudioAsFile('https://cdn.example.com/flute-clip.mp3');
    expect(file).toBeInstanceOf(File);
    expect(file.name).toBe('flute-clip.mp3');
    expect(file.type).toBe('audio/mpeg');
    expect(file.size).toBe(4);

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(
      fetchDirectAudioAsFile('https://blocked.example.com/song.mp3'),
    ).rejects.toThrow(/CORS/i);
  });

  it('prepareAudioForApiUpload passes small compressed MP3 through without downsampling', async () => {
    const bytes = new Uint8Array([0x49, 0x44, 0x33, 0x03, 0x00, 0x00]);
    const mp3 = new File([bytes], 'kesariya.mp3', { type: 'audio/mpeg' });
    const prepared = await prepareAudioForApiUpload(mp3);
    expect(prepared.downsampled).toBe(false);
    expect(prepared.mimeType).toBe('audio/mpeg');
    expect(prepared.audioBase64).toBe(Buffer.from(bytes).toString('base64'));
  });

  it('prepareAudioForApiUpload downsamples WAV/large audio to 8 kHz 16-bit mono PCM WAV', async () => {
    const syntheticBuf = createSyntheticAudioBuffer(
      [{ midi: 62, durationSec: 0.5, gapAfterSec: 0.05 }],
      44100,
    );
    class FakeAudioContext {
      async decodeAudioData() {
        return syntheticBuf;
      }
      async close() {}
    }
    vi.stubGlobal('AudioContext', FakeAudioContext);

    const wavFile = new File([new Uint8Array(64)], 'long-recording.wav', { type: 'audio/wav' });
    const prepared = await prepareAudioForApiUpload(wavFile);
    expect(prepared.downsampled).toBe(true);
    expect(prepared.mimeType).toBe('audio/wav');

    const decodedBytes = Buffer.from(prepared.audioBase64, 'base64');
    // RIFF....WAVE header + 8000 Hz sample rate at bytes 24..27 (little-endian)
    expect(decodedBytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(decodedBytes.subarray(8, 12).toString('ascii')).toBe('WAVE');
    expect(decodedBytes.readUInt32LE(24)).toBe(16000);
    expect(decodedBytes.readUInt16LE(22)).toBe(1); // mono
    expect(decodedBytes.readUInt16LE(34)).toBe(16); // 16-bit PCM
  });

  it('checkAiBackendHealth returns available/aiReady cleanly and never throws on network failure', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: true, aiReady: true, model: 'gemini-2.5-flash' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    const healthy = await checkAiBackendHealth();
    expect(healthy).toEqual({ available: true, aiReady: true, model: 'gemini-2.5-flash' });

    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const offline = await checkAiBackendHealth();
    expect(offline).toEqual({ available: false, aiReady: false });
  });

  it('requestSargamFromSongOrLink validates response and formats 429/503 errors cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Rate limit', retryAfterSec: 120 }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      requestSargamFromSongOrLink({ input: 'Kesariya', difficulty: 'beginner' }),
    ).rejects.toThrow(/2 minutes/i);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Set GEMINI_API_KEY on Vercel' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    await expect(
      requestSargamFromSongOrLink({ input: 'Kesariya', difficulty: 'beginner' }),
    ).rejects.toThrow(/GEMINI_API_KEY/i);
  });

  it('requestSargamFromAudio falls back seamlessly to offline browser DSP when backend is unavailable', async () => {
    const syntheticBuf = createSyntheticAudioBuffer([
      { midi: 62, durationSec: 0.5, gapAfterSec: 0.05 },
      { midi: 64, durationSec: 0.5, gapAfterSec: 0.05 },
      { midi: 66, durationSec: 0.5, gapAfterSec: 0.05 },
      { midi: 69, durationSec: 0.5, gapAfterSec: 0.05 },
    ]);
    class FakeAudioContext {
      async decodeAudioData() {
        return syntheticBuf;
      }
      async close() {}
    }
    vi.stubGlobal('AudioContext', FakeAudioContext);

    // /api/health returns 404 (e.g. GitHub Pages static host without backend)
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('Not Found', { status: 404 }));

    const file = new File([new Uint8Array([1, 2, 3, 4])], 'offline-test.mp3', {
      type: 'audio/mpeg',
    });
    const doc = await requestSargamFromAudio(file, {
      difficulty: 'beginner',
      tonicOverrideMidi: 62,
      usePolyphonicSeparation: false,
    });

    expect(() => validateSongDocument(doc)).not.toThrow();
    expect(doc.sourceType).toBe('upload_browser');
    const swaras = doc.sections.flatMap((s) => s.notes.map((n) => n.swaraKey));
    expect(swaras).toEqual(['S', 'R', 'G', 'P']);
  });
});
