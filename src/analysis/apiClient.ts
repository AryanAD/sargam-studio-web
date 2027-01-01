import type { DifficultyLevel, SongDocumentV2 } from '../music/types';
import { validateSongDocument } from '../music/validator';
import { transcribeAudioFile } from './audioTranscriber';
import type { TranscribeOptions } from './types';

export interface AiBackendHealth {
  available: boolean;
  aiReady: boolean;
  model?: string;
}

export interface PreparedAudioUpload {
  audioBase64: string;
  mimeType: string;
  downsampled: boolean;
  durationSec?: number;
}

export interface SongOrLinkRequest {
  input: string;
  difficulty: DifficultyLevel;
  fluteName?: string;
  startSec?: number;
  endSec?: number;
}

export interface AudioApiOptions extends TranscribeOptions {
  fluteName?: string;
}

const HEALTH_TIMEOUT_MS = 3500;
const RAW_UPLOAD_MAX_BYTES = Math.floor(2.9 * 1024 * 1024); // 2.9 MB
const TARGET_UPLOAD_SAMPLE_RATE = 8000;
const TARGET_CLIP_SAMPLE_RATE = 16000;
const MAX_UPLOAD_DURATION_SEC = 190; // ~3.04 MB 16-bit mono WAV -> ~4.05 MB base64
const COMPRESSED_EXT_REGEX = /\.(mp3|m4a|ogg|webm)$/i;
const COMPRESSED_MIME_REGEX = /^audio\/(mpeg|mp3|mp4|x-m4a|m4a|aac|ogg|webm)/i;

export function getApiBaseUrl(): string {
  const raw = (import.meta.env?.VITE_API_BASE_URL as string | undefined) ?? '';
  return raw.trim().replace(/\/+$/, '');
}

export async function checkAiBackendHealth(): Promise<AiBackendHealth> {
  const base = getApiBaseUrl();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);

  try {
    const resp = await fetch(`${base}/api/health`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!resp.ok) {
      return { available: false, aiReady: false };
    }
    const data = (await resp.json()) as Record<string, unknown>;
    return {
      available: Boolean(data.ok),
      aiReady: Boolean(data.ok && data.aiReady),
      model: typeof data.model === 'string' ? data.model : undefined,
    };
  } catch {
    return { available: false, aiReady: false };
  } finally {
    clearTimeout(timer);
  }
}

async function readFileAsArrayBuffer(file: File): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error(`Could not read audio file "${file.name}".`));
      }
    };
    reader.onerror = () => reject(new Error(`Could not read audio file "${file.name}".`));
    reader.readAsArrayBuffer(file);
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  }
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function inferCompressedMimeType(file: File): string {
  if (file.type && COMPRESSED_MIME_REGEX.test(file.type)) {
    return file.type;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.webm')) return 'audio/webm';
  return 'audio/mpeg';
}

function encodeMonoWav16(samples: Float32Array, sampleRate: number): Uint8Array {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byteRate
  view.setUint16(32, 2, true); // blockAlign
  view.setUint16(34, 16, true); // bitsPerSample
  writeAscii(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return new Uint8Array(buffer);
}

function mixAndDownsampleAudio(
  audioBuffer: AudioBuffer,
  startSec?: number,
  endSec?: number,
): {
  samples: Float32Array;
  sampleRate: number;
  durationSec: number;
} {
  const srcRate = audioBuffer.sampleRate;
  const totalSec = audioBuffer.length / srcRate;
  const sliceStartSec =
    typeof startSec === 'number' && Number.isFinite(startSec) && startSec > 0
      ? Math.min(startSec, Math.max(0, totalSec - 1))
      : 0;
  const requestedEndSec =
    typeof endSec === 'number' && Number.isFinite(endSec) && endSec > sliceStartSec
      ? Math.min(endSec, totalSec)
      : totalSec;
  const effectiveDurationSec = Math.min(MAX_UPLOAD_DURATION_SEC, Math.max(0.1, requestedEndSec - sliceStartSec));

  const startSample = Math.min(audioBuffer.length - 1, Math.max(0, Math.floor(sliceStartSec * srcRate)));
  const endSample = Math.min(
    audioBuffer.length,
    Math.max(startSample + 1, Math.floor((sliceStartSec + effectiveDurationSec) * srcRate)),
  );
  const sliceLen = endSample - startSample;

  const numChannels = Math.max(1, audioBuffer.numberOfChannels);
  const mono = new Float32Array(sliceLen);
  const invCh = 1 / numChannels;

  for (let ch = 0; ch < numChannels; ch++) {
    const data = audioBuffer.getChannelData(ch);
    for (let i = 0; i < sliceLen; i++) {
      mono[i] += data[startSample + i] * invCh;
    }
  }

  const durationSec = sliceLen / srcRate;
  const targetRate = durationSec <= 90 ? TARGET_CLIP_SAMPLE_RATE : TARGET_UPLOAD_SAMPLE_RATE;
  if (srcRate <= targetRate) {
    return { samples: mono, sampleRate: srcRate, durationSec };
  }

  const ratio = srcRate / targetRate;
  const outLength = Math.max(1, Math.floor(sliceLen / ratio));
  const out = new Float32Array(outLength);

  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(sliceLen, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = start; j < end; j++) {
      sum += mono[j];
    }
    out[i] = sum / (end - start);
  }

  return { samples: out, sampleRate: targetRate, durationSec };
}

/**
 * Prepares an uploaded audio File for the Vercel serverless AI transcription API:
 * - When no clip slice is requested and compressed audio <= 2.9 MB, base64-encodes directly.
 * - Otherwise decodes, slices [startSec, endSec], mixes to mono, and downsamples to
 *   16 kHz (clips <= 90s) or 8 kHz (up to 190s) 16-bit PCM WAV (~3 MB raw / ~4 MB base64).
 */
export async function prepareAudioForApiUpload(
  file: File,
  startSec?: number,
  endSec?: number,
): Promise<PreparedAudioUpload> {
  if (!file || file.size === 0) {
    throw new Error('Audio file is empty or unreadable.');
  }

  const hasExplicitSlice =
    typeof startSec === 'number' &&
    typeof endSec === 'number' &&
    Number.isFinite(startSec) &&
    Number.isFinite(endSec) &&
    endSec > startSec;

  const isCompressed =
    COMPRESSED_EXT_REGEX.test(file.name) || COMPRESSED_MIME_REGEX.test(file.type);

  if (!hasExplicitSlice && isCompressed && file.size <= RAW_UPLOAD_MAX_BYTES) {
    const buf = await readFileAsArrayBuffer(file);
    return {
      audioBase64: bytesToBase64(new Uint8Array(buf)),
      mimeType: inferCompressedMimeType(file),
      downsampled: false,
    };
  }

  const AudioCtx =
    globalThis.AudioContext ??
    (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) {
    throw new Error('Web Audio API is not available to downsample this audio file.');
  }

  const arrayBuffer = await readFileAsArrayBuffer(file);
  const ctx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
  } catch {
    throw new Error(`Could not decode "${file.name}" for AI transcription.`);
  } finally {
    if (typeof ctx.close === 'function') {
      await ctx.close().catch(() => {});
    }
  }

  const { samples, sampleRate, durationSec } = mixAndDownsampleAudio(
    decoded,
    startSec,
    endSec,
  );
  const wavBytes = encodeMonoWav16(samples, sampleRate);

  return {
    audioBase64: bytesToBase64(wavBytes),
    mimeType: 'audio/wav',
    downsampled: true,
    durationSec: Number(durationSec.toFixed(2)),
  };
}

async function parseErrorResponse(resp: Response): Promise<{ message: string; retryAfterSec?: number }> {
  try {
    const data = (await resp.json()) as Record<string, unknown>;
    const message =
      typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : `Server returned HTTP ${resp.status}.`;
    const retryAfterSec =
      typeof data.retryAfterSec === 'number' && Number.isFinite(data.retryAfterSec)
        ? data.retryAfterSec
        : undefined;
    return { message, retryAfterSec };
  } catch {
    return { message: `Server returned HTTP ${resp.status}.` };
  }
}

export async function requestSargamFromSongOrLink(
  params: SongOrLinkRequest,
): Promise<SongDocumentV2> {
  const input = params.input.trim();
  if (!input) {
    throw new Error('Please enter a song name, YouTube link, or Spotify link.');
  }

  const base = getApiBaseUrl();
  let resp: Response;
  try {
    resp = await fetch(`${base}/api/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'song_or_link',
        input,
        difficulty: params.difficulty,
        ...(params.fluteName ? { fluteName: params.fluteName } : {}),
        ...(params.startSec !== undefined ? { startSec: params.startSec } : {}),
        ...(params.endSec !== undefined ? { endSec: params.endSec } : {}),
      }),
    });
  } catch {
    throw new Error(
      'Could not reach the AI Sargam backend. Check your internet connection or deploy on Vercel with GEMINI_API_KEY.',
    );
  }

  if (!resp.ok) {
    const { message, retryAfterSec } = await parseErrorResponse(resp);
    if (resp.status === 429) {
      const waitMin = retryAfterSec ? Math.max(1, Math.ceil(retryAfterSec / 60)) : 5;
      throw new Error(
        `Hourly AI limit reached. Please try again in ~${waitMin} minute${waitMin === 1 ? '' : 's'}.`,
      );
    }
    if (resp.status === 503 || resp.status === 404) {
      throw new Error(
        message ||
          'AI Sargam backend is not enabled on this deployment. Upload an audio file to use offline DSP transcription, or deploy on Vercel with GEMINI_API_KEY.',
      );
    }
    throw new Error(message);
  }

  const data: unknown = await resp.json();
  return validateSongDocument(data);
}

/**
 * Transcribes an audio file using the Vercel AI backend when available & configured,
 * and falls back seamlessly to local offline browser DSP transcription when the backend
 * is unavailable, unconfigured (503), or missing (404).
 */
export async function requestSargamFromAudio(
  file: File,
  options: AudioApiOptions,
): Promise<SongDocumentV2> {
  const health = await checkAiBackendHealth();
  if (!health.available || !health.aiReady) {
    return transcribeAudioFile(file, options);
  }

  const base = getApiBaseUrl();
  try {
    options.onProgress?.(0.1, 'Preparing audio for AI transcription');
    const prepared = await prepareAudioForApiUpload(file, options.startSec, options.endSec);

    options.onProgress?.(0.35, 'Listening & transcribing with AI');
    const inferredTitle =
      options.title?.trim() ||
      file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim() ||
      undefined;

    const resp = await fetch(`${base}/api/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'audio',
        audioBase64: prepared.audioBase64,
        mimeType: prepared.mimeType,
        ...(inferredTitle ? { title: inferredTitle } : {}),
        ...(options.artist?.trim() ? { artist: options.artist.trim() } : {}),
        difficulty: options.difficulty,
        ...(options.fluteName ? { fluteName: options.fluteName } : {}),
        ...(options.startSec !== undefined ? { startSec: options.startSec } : {}),
        ...(options.endSec !== undefined ? { endSec: options.endSec } : {}),
      }),
    });

    if (resp.status === 503 || resp.status === 404) {
      return transcribeAudioFile(file, options);
    }

    if (!resp.ok) {
      const { message, retryAfterSec } = await parseErrorResponse(resp);
      if (resp.status === 429) {
        const waitMin = retryAfterSec ? Math.max(1, Math.ceil(retryAfterSec / 60)) : 5;
        throw new Error(
          `Hourly AI limit reached. Please try again in ~${waitMin} minute${waitMin === 1 ? '' : 's'}.`,
        );
      }
      throw new Error(message);
    }

    const data: unknown = await resp.json();
    const doc = validateSongDocument(data);
    options.onProgress?.(1, 'Done');
    return doc;
  } catch (err) {
    if (err instanceof TypeError) {
      // Network error reaching /api/transcribe — fall back cleanly to offline DSP
      return transcribeAudioFile(file, options);
    }
    throw err;
  }
}
