import { PitchDetector } from 'pitchy';
import { midiToWestern } from '../music/swaras';
import type { FluteProfile } from '../music/types';
import type {
  FluteDetectionResult,
  MicPitchReading,
  MicTunerAPI,
} from './types';

const FFT_SIZE = 2048;
const MIN_CLARITY = 0.88;
const MIN_RMS = 0.01;
const MIN_FREQ_HZ = 160;
const MAX_FREQ_HZ = 2800;
const MEDIAN_WINDOW_SIZE = 5;
const MIN_DETECTION_READINGS = 5;
const MAX_STABLE_SPREAD_CENTS = 30;

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

function freqToExactMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440);
}

function computeRms(samples: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = samples[i];
    sum += v * v;
  }
  return Math.sqrt(sum / samples.length);
}

/**
 * Analyzes a set of microphone pitch readings (e.g. user blowing steady Sa)
 * to identify the physical bansuri scale or generate a custom FluteProfile.
 *
 * Requires at least 5 stable readings whose min-to-max spread is < 30 cents.
 */
export function detectFluteScale(
  readings: readonly MicPitchReading[],
  profiles: readonly FluteProfile[],
): FluteDetectionResult | null {
  const validFreqs = readings
    .map((r) => r.freq)
    .filter((f) => Number.isFinite(f) && f > 0);

  if (validFreqs.length < MIN_DETECTION_READINGS) {
    return null;
  }

  let minFreq = validFreqs[0];
  let maxFreq = validFreqs[0];
  for (let i = 1; i < validFreqs.length; i += 1) {
    if (validFreqs[i] < minFreq) minFreq = validFreqs[i];
    if (validFreqs[i] > maxFreq) maxFreq = validFreqs[i];
  }

  const spreadCents = 1200 * Math.log2(maxFreq / minFreq);
  if (!Number.isFinite(spreadCents) || spreadCents >= MAX_STABLE_SPREAD_CENTS) {
    return null;
  }

  const medianFreq = median(validFreqs);
  const saMidi = Math.round(freqToExactMidi(medianFreq));
  const westernNote = midiToWestern(saMidi);

  let nearestProfile: FluteProfile | null = null;
  let nearestDistance = Number.POSITIVE_INFINITY;

  for (const profile of profiles) {
    const distance = Math.abs(profile.saMidi - saMidi);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestProfile = profile;
    }
  }

  if (nearestProfile && nearestDistance <= 1) {
    return {
      freq: medianFreq,
      saMidi,
      westernNote,
      matchedProfileId: nearestProfile.id,
      suggestedProfile: nearestProfile,
    };
  }

  const slug = westernNote.toLowerCase().replace('#', 'sharp');
  const customProfile: FluteProfile = {
    id: `custom_${slug}`,
    name: `${westernNote} Custom Bansuri`,
    saMidi,
    lengthInches: 'Custom',
    isCustom: true,
  };

  return {
    freq: medianFreq,
    saMidi,
    westernNote,
    matchedProfileId: null,
    suggestedProfile: customProfile,
  };
}

/**
 * Real-time microphone pitch detector powered by `pitchy` (McLeod Pitch Method).
 * Disables browser echo cancellation, noise suppression, and auto-gain control
 * so sustained flute tones are never stripped as background noise.
 */
export function createMicTuner(): MicTunerAPI {
  let running = false;
  let startGeneration = 0;
  let rafId: number | null = null;
  let mediaStream: MediaStream | null = null;
  let audioContext: AudioContext | null = null;
  let sourceNode: MediaStreamAudioSourceNode | null = null;
  let analyserNode: AnalyserNode | null = null;
  let freqWindow: number[] = [];

  const cleanup = (): void => {
    startGeneration += 1;
    running = false;
    freqWindow = [];

    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
    }
    rafId = null;

    try {
      sourceNode?.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    sourceNode = null;
    analyserNode = null;

    if (mediaStream) {
      for (const track of mediaStream.getTracks()) {
        track.stop();
      }
      mediaStream = null;
    }

    if (audioContext) {
      void audioContext.close().catch(() => {
        // Ignore close errors
      });
      audioContext = null;
    }
  };

  const start = async (
    onReading: (reading: MicPitchReading) => void,
    onError?: (error: Error) => void,
  ): Promise<void> => {
    cleanup();
    const generation = startGeneration;

    try {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        throw new Error('Microphone capture is not supported in this browser.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });

      if (generation !== startGeneration) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        return;
      }

      const AudioCtx =
        globalThis.AudioContext ??
        (
          globalThis as unknown as {
            webkitAudioContext?: typeof AudioContext;
          }
        ).webkitAudioContext;

      if (!AudioCtx) {
        for (const track of stream.getTracks()) {
          track.stop();
        }
        throw new Error('Web Audio API is not supported in this browser.');
      }

      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      source.connect(analyser);

      mediaStream = stream;
      audioContext = ctx;
      sourceNode = source;
      analyserNode = analyser;
      running = true;

      const detector = PitchDetector.forFloat32Array(FFT_SIZE);
      const buffer = new Float32Array(FFT_SIZE);

      const tick = (): void => {
        if (!running || !analyserNode || !audioContext) return;

        analyserNode.getFloatTimeDomainData(buffer);
        const rms = computeRms(buffer);

        if (rms >= MIN_RMS) {
          const [rawFreq, clarity] = detector.findPitch(
            buffer,
            audioContext.sampleRate,
          );

          if (
            clarity >= MIN_CLARITY &&
            Number.isFinite(rawFreq) &&
            rawFreq >= MIN_FREQ_HZ &&
            rawFreq <= MAX_FREQ_HZ
          ) {
            freqWindow.push(rawFreq);
            if (freqWindow.length > MEDIAN_WINDOW_SIZE) {
              freqWindow.shift();
            }

            const smoothedFreq = median(freqWindow);
            const exactMidi = freqToExactMidi(smoothedFreq);
            const midi = Math.round(exactMidi);
            const centsOff = Math.max(
              -50,
              Math.min(50, Math.round((exactMidi - midi) * 100)),
            );

            onReading({
              freq: smoothedFreq,
              clarity,
              midi,
              centsOff,
              westernNote: midiToWestern(midi),
              rms,
            });
          }
        }

        if (running && typeof requestAnimationFrame === 'function') {
          rafId = requestAnimationFrame(tick);
        }
      };

      if (typeof requestAnimationFrame === 'function') {
        rafId = requestAnimationFrame(tick);
      }
    } catch (err) {
      if (generation !== startGeneration) {
        return;
      }
      cleanup();
      const error = err instanceof Error ? err : new Error(String(err));
      if (onError) {
        onError(error);
      } else {
        throw error;
      }
    }
  };

  const stop = (): void => {
    cleanup();
  };

  const isRunning = (): boolean => running;

  return {
    start,
    stop,
    isRunning,
  };
}
