import { PitchDetector } from 'pitchy';
import { midiToFreq, semitonesToSwaraKey } from '../music/swaras';
import type {
  DifficultyLevel,
  NoteEvent,
  SongDocumentV2,
  SongSection,
  SwaraKey,
} from '../music/types';
import { validateSongDocument } from '../music/validator';
import {
  TARGET_DSP_SAMPLE_RATE,
  computeSalienceMatrix,
  extractCenterLead,
  separateHarmonic,
} from './dspCore';
import type { TranscribeOptions } from './types';
import { trackMelodyViterbi } from './viterbiTracker';

const WINDOW_SIZE = 2048;
const HOP_SIZE = 512;
const MIN_FREQ_HZ = 80;
const MAX_FREQ_HZ = 2200;
const CLARITY_THRESHOLD = 0.8;
const MIN_BPM = 55;
const MAX_BPM = 160;
const QUANTIZE_GRID = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4] as const;

const PITCH_CLASS_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

interface ThaatProfile {
  id: 'bilawal' | 'asavari' | 'kalyan' | 'bhairavi' | 'kafi';
  labelSuffix: string;
  ragaHint: string;
  weights: readonly number[];
  /** Gentle prior so Bilawal wins neutral ties (e.g. S-R-G-P without Ma) */
  tieBreakPrior: number;
}

const THAAT_PROFILES: readonly ThaatProfile[] = [
  {
    id: 'bilawal',
    labelSuffix: 'Major (Bilawal)',
    ragaHint: 'Bilawal Thaat',
    // Krumhansl-Schmuckler Major: S R G m P D N
    weights: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    tieBreakPrior: 0.015,
  },
  {
    id: 'asavari',
    labelSuffix: 'Minor (Asavari)',
    ragaHint: 'Asavari Thaat',
    // Krumhansl-Schmuckler Minor: S R g m P d n
    weights: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
    tieBreakPrior: 0.008,
  },
  {
    id: 'kalyan',
    labelSuffix: 'Kalyan (Tivra Ma)',
    ragaHint: 'Kalyan Thaat',
    // Lydian / Kalyan: S R G M P D N (strong Tivra Ma at +6, weak Shuddha Ma at +5)
    weights: [6.35, 2.23, 3.48, 2.33, 4.38, 2.35, 4.55, 5.19, 2.39, 3.66, 2.29, 3.15],
    tieBreakPrior: 0,
  },
  {
    id: 'bhairavi',
    labelSuffix: 'Bhairavi (Komal r-g-d-n)',
    ragaHint: 'Bhairavi Thaat',
    // Phrygian / Bhairavi: S r g m P d n
    weights: [6.33, 4.35, 2.35, 4.95, 2.45, 3.85, 2.3, 4.8, 4.15, 2.4, 3.65, 2.35],
    tieBreakPrior: 0,
  },
  {
    id: 'kafi',
    labelSuffix: 'Kafi (Komal g-n)',
    ragaHint: 'Kafi Thaat',
    // Dorian / Kafi: S R g m P D n
    weights: [6.33, 2.4, 3.65, 5.1, 2.45, 3.85, 2.35, 4.95, 2.45, 4.15, 3.75, 2.5],
    tieBreakPrior: 0,
  },
] as const;

const SUPPORTED_AUDIO_EXTENSIONS = /\.(mp3|wav|m4a|flac|ogg|webm)$/i;

interface FramePitch {
  timeSec: number;
  midi: number | null;
  rms: number;
}

interface RawNote {
  startSec: number;
  endSec: number;
  midi: number;
  ornament?: NoteEvent['ornament'];
  glideFromMidi?: number;
}

function yieldToEventLoop(): Promise<void> {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function freqToMidi(freq: number): number {
  return 69 + 12 * Math.log2(freq / 440);
}

function sliceMonoAndResample(
  audioBuffer: AudioBuffer,
  startSec = 0,
  endSec?: number,
  maxDurationSec = 420,
): { samples: Float32Array; sampleRate: number } {
  const srcRate = audioBuffer.sampleRate;
  const safeStart = Math.max(0, Number.isFinite(startSec) ? startSec : 0);
  const rawEnd =
    endSec !== undefined && Number.isFinite(endSec)
      ? Math.min(audioBuffer.duration, Math.max(safeStart, endSec))
      : audioBuffer.duration;
  const safeEnd = Math.min(rawEnd, safeStart + Math.max(1, maxDurationSec));

  const startIdx = Math.min(audioBuffer.length, Math.floor(safeStart * srcRate));
  const endIdx = Math.min(
    audioBuffer.length,
    Math.max(startIdx, Math.floor(safeEnd * srcRate)),
  );
  const sliceLen = endIdx - startIdx;

  if (sliceLen <= 0) {
    return {
      samples: new Float32Array(0),
      sampleRate: Math.min(srcRate, TARGET_DSP_SAMPLE_RATE),
    };
  }

  const numChannels = Math.max(1, audioBuffer.numberOfChannels);
  const mono = new Float32Array(sliceLen);
  const scale = 1 / numChannels;

  for (let ch = 0; ch < numChannels; ch++) {
    const channelData = audioBuffer.getChannelData(ch);
    for (let i = 0; i < sliceLen; i++) {
      mono[i] += channelData[startIdx + i] * scale;
    }
  }

  if (srcRate <= TARGET_DSP_SAMPLE_RATE + 500) {
    return { samples: mono, sampleRate: srcRate };
  }

  const ratio = srcRate / TARGET_DSP_SAMPLE_RATE;
  const outLength = Math.max(1, Math.floor(sliceLen / ratio));
  const resampled = new Float32Array(outLength);

  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(sliceLen, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = start; j < end; j++) {
      sum += mono[j];
    }
    resampled[i] = sum / (end - start);
  }

  return { samples: resampled, sampleRate: TARGET_DSP_SAMPLE_RATE };
}

function computeRms(frame: Float32Array): number {
  let sumSq = 0;
  for (let i = 0; i < frame.length; i++) {
    sumSq += frame[i] * frame[i];
  }
  return Math.sqrt(sumSq / frame.length);
}

async function trackFramePitchesMonophonic(
  samples: Float32Array,
  sampleRate: number,
  onProgress?: (progress: number, stage: string) => void,
): Promise<FramePitch[]> {
  if (samples.length < WINDOW_SIZE) {
    return [];
  }

  const totalFrames = Math.floor((samples.length - WINDOW_SIZE) / HOP_SIZE) + 1;
  const detector = PitchDetector.forFloat32Array(WINDOW_SIZE);
  const frameBuf = new Float32Array(WINDOW_SIZE);

  let peakRms = 0;
  const stride = Math.max(1, Math.floor(totalFrames / 200));
  for (let f = 0; f < totalFrames; f += stride) {
    const offset = f * HOP_SIZE;
    frameBuf.set(samples.subarray(offset, offset + WINDOW_SIZE));
    const rms = computeRms(frameBuf);
    if (rms > peakRms) peakRms = rms;
  }

  const rmsGate = Math.max(0.012, peakRms * 0.08);
  const frames: FramePitch[] = new Array(totalFrames);

  for (let f = 0; f < totalFrames; f++) {
    const offset = f * HOP_SIZE;
    frameBuf.set(samples.subarray(offset, offset + WINDOW_SIZE));
    const rms = computeRms(frameBuf);
    const timeSec = offset / sampleRate;

    if (rms < rmsGate) {
      frames[f] = { timeSec, midi: null, rms };
    } else {
      const [freq, clarity] = detector.findPitch(frameBuf, sampleRate);
      if (
        Number.isFinite(freq) &&
        clarity >= CLARITY_THRESHOLD &&
        freq >= MIN_FREQ_HZ &&
        freq <= MAX_FREQ_HZ
      ) {
        frames[f] = { timeSec, midi: freqToMidi(freq), rms };
      } else {
        frames[f] = { timeSec, midi: null, rms };
      }
    }

    if (totalFrames > 800 && f > 0 && f % 400 === 0) {
      onProgress?.(0.22 + (f / totalFrames) * 0.45, 'Tracking melodic pitch');
      await yieldToEventLoop();
    }
  }

  return frames;
}

function smoothOctaveErrors(frames: FramePitch[]): FramePitch[] {
  const n = frames.length;
  const smoothed: FramePitch[] = frames.map((fr) => ({ ...fr }));

  for (let i = 1; i < n - 1; i++) {
    const prev = frames[i - 1].midi;
    const next = frames[i + 1].midi;
    if (
      smoothed[i].midi === null &&
      prev !== null &&
      next !== null &&
      Math.abs(prev - next) <= 0.8
    ) {
      smoothed[i].midi = (prev + next) / 2;
    }
  }

  const result: FramePitch[] = smoothed.map((fr) => ({ ...fr }));
  for (let i = 0; i < n; i++) {
    const cur = smoothed[i].midi;
    if (cur === null) continue;

    const neighborhood: number[] = [];
    for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) {
      const m = smoothed[j].midi;
      if (m !== null) neighborhood.push(m);
    }

    if (neighborhood.length >= 3) {
      result[i].midi = median(neighborhood);
    }
  }

  return result;
}

function segmentNotes(
  frames: FramePitch[],
  sampleRate: number,
  minNoteSec: number,
): RawNote[] {
  const hopSec = HOP_SIZE / sampleRate;
  const rawNotes: RawNote[] = [];

  let currentPitches: number[] = [];
  let startSec = 0;
  let lastVoicedSec = 0;

  const flush = () => {
    if (currentPitches.length === 0) return;
    const endSec = lastVoicedSec + hopSec;
    const dur = endSec - startSec;
    if (dur >= minNoteSec) {
      rawNotes.push({
        startSec,
        endSec,
        midi: Math.round(median(currentPitches)),
      });
    }
    currentPitches = [];
  };

  for (const frame of frames) {
    if (frame.midi === null) {
      flush();
      continue;
    }

    if (currentPitches.length === 0) {
      startSec = frame.timeSec;
      lastVoicedSec = frame.timeSec;
      currentPitches = [frame.midi];
      continue;
    }

    const refMidi = median(currentPitches);
    if (Math.abs(frame.midi - refMidi) <= 0.6) {
      currentPitches.push(frame.midi);
      lastVoicedSec = frame.timeSec;
    } else {
      flush();
      startSec = frame.timeSec;
      lastVoicedSec = frame.timeSec;
      currentPitches = [frame.midi];
    }
  }
  flush();

  return rawNotes;
}

function estimateBpm(notes: RawNote[]): number {
  if (notes.length < 2) {
    return 96;
  }

  const iois: number[] = [];
  for (let i = 1; i < notes.length; i++) {
    const dt = notes[i].startSec - notes[i - 1].startSec;
    if (dt >= 0.15 && dt <= 2.5) {
      iois.push(dt);
    }
  }

  if (iois.length === 0) {
    return 96;
  }

  const ratios = [0.5, 1, 1.5, 2, 3, 4];
  const ratioWeights = [0.65, 1.0, 0.7, 0.9, 0.6, 0.75];

  let bestBpm = 96;
  let bestScore = -Infinity;

  for (let bpm = MIN_BPM; bpm <= MAX_BPM; bpm++) {
    const beatSec = 60 / bpm;
    let score = 0;

    for (const ioi of iois) {
      const inBeats = ioi / beatSec;
      let bestMatch = 0;
      for (let r = 0; r < ratios.length; r++) {
        const err = Math.abs(inBeats - ratios[r]);
        const gauss = Math.exp(-(err * err) / (2 * 0.08 * 0.08)) * ratioWeights[r];
        if (gauss > bestMatch) bestMatch = gauss;
      }
      score += bestMatch;
    }

    const prior = Math.exp(-Math.pow((bpm - 105) / 45, 2)) * 0.15 * iois.length;
    const total = score + prior;
    if (total > bestScore) {
      bestScore = total;
      bestBpm = bpm;
    }
  }

  return Math.max(MIN_BPM, Math.min(MAX_BPM, Math.round(bestBpm)));
}

function pearsonCorrelation(a: readonly number[], b: readonly number[]): number {
  const n = a.length;
  let sumA = 0;
  let sumB = 0;
  for (let i = 0; i < n; i++) {
    sumA += a[i];
    sumB += b[i];
  }
  const meanA = sumA / n;
  const meanB = sumB / n;

  let num = 0;
  let denA = 0;
  let denB = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - meanA;
    const db = b[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }

  const denom = Math.sqrt(denA * denB);
  return denom === 0 ? 0 : num / denom;
}

function estimateTonicAndThaat(
  notes: RawNote[],
  tonicOverrideMidi?: number | null,
): { tonicMidi: number; detectedKey: string; ragaHint: string } {
  const histogram = new Array<number>(12).fill(0);
  for (const n of notes) {
    const pc = ((n.midi % 12) + 12) % 12;
    histogram[pc] += Math.max(0.05, n.endSec - n.startSec);
  }

  const bestThaatForPc = (pc: number): { profile: ThaatProfile; score: number } => {
    const rotated = new Array<number>(12);
    for (let i = 0; i < 12; i++) {
      rotated[i] = histogram[(pc + i) % 12];
    }

    let bestProfile = THAAT_PROFILES[0];
    let bestScore = -Infinity;
    for (const profile of THAAT_PROFILES) {
      const score = pearsonCorrelation(rotated, profile.weights) + profile.tieBreakPrior;
      if (score > bestScore) {
        bestScore = score;
        bestProfile = profile;
      }
    }
    return { profile: bestProfile, score: bestScore };
  };

  if (
    typeof tonicOverrideMidi === 'number' &&
    Number.isFinite(tonicOverrideMidi) &&
    tonicOverrideMidi >= 24 &&
    tonicOverrideMidi <= 96
  ) {
    const tonicMidi = Math.round(tonicOverrideMidi);
    const pc = ((tonicMidi % 12) + 12) % 12;
    const { profile } = bestThaatForPc(pc);
    return {
      tonicMidi,
      detectedKey: `${PITCH_CLASS_NAMES[pc]} ${profile.labelSuffix}`,
      ragaHint: profile.ragaHint,
    };
  }

  let bestPc = 0;
  let bestProfile: ThaatProfile = THAAT_PROFILES[0];
  let bestScore = -Infinity;

  for (let pc = 0; pc < 12; pc++) {
    const { profile, score } = bestThaatForPc(pc);
    if (score > bestScore) {
      bestScore = score;
      bestPc = pc;
      bestProfile = profile;
    }
  }

  // Choose the octave of bestPc so the melody sits naturally in madhya saptak [0, 12]
  const sortedMidis = notes.map((n) => n.midi).sort((a, b) => a - b);
  const p25Midi = sortedMidis[Math.floor(sortedMidis.length * 0.25)] ?? 62;
  let bestTonicMidi = 60 + bestPc;
  let bestFitScore = -Infinity;

  for (let octave = 3; octave <= 6; octave++) {
    const candidate = octave * 12 + bestPc;
    if (candidate < 36 || candidate > 84) continue;
    let inMadhya = 0;
    for (const n of notes) {
      const rel = n.midi - candidate;
      if (rel >= 0 && rel <= 12) inMadhya += 1;
      else if (rel >= -5 && rel <= 19) inMadhya += 0.5;
    }
    const distPenalty = Math.abs(candidate - p25Midi) * 0.08;
    const fit = inMadhya - distPenalty;
    if (fit > bestFitScore) {
      bestFitScore = fit;
      bestTonicMidi = candidate;
    }
  }

  return {
    tonicMidi: bestTonicMidi,
    detectedKey: `${PITCH_CLASS_NAMES[bestPc]} ${bestProfile.labelSuffix}`,
    ragaHint: bestProfile.ragaHint,
  };
}

function simplifyByDifficulty(
  rawNotes: RawNote[],
  bpm: number,
  difficulty: DifficultyLevel,
): RawNote[] {
  const secPerBeat = 60 / bpm;
  let notes = rawNotes.map((n) => ({ ...n }));

  if (difficulty === 'beginner') {
    const smoothed: RawNote[] = [];
    for (let i = 0; i < notes.length; i++) {
      const cur = notes[i];
      const prev = smoothed[smoothed.length - 1];
      const next = notes[i + 1];
      const curBeats = (cur.endSec - cur.startSec) / secPerBeat;

      if (
        prev &&
        next &&
        curBeats < 0.5 &&
        Math.abs(cur.midi - prev.midi) === 1 &&
        next.midi === prev.midi &&
        cur.startSec - prev.endSec < 0.12 &&
        next.startSec - cur.endSec < 0.12
      ) {
        prev.endSec = next.endSec;
        i += 1;
        continue;
      }
      smoothed.push(cur);
    }

    const merged: RawNote[] = [];
    for (let i = 0; i < smoothed.length; i++) {
      const cur = smoothed[i];
      const curBeats = (cur.endSec - cur.startSec) / secPerBeat;
      if (curBeats < 0.35 && smoothed.length > 1) {
        if (merged.length > 0 && cur.startSec - merged[merged.length - 1].endSec < 0.25) {
          merged[merged.length - 1].endSec = Math.max(
            merged[merged.length - 1].endSec,
            cur.endSec,
          );
          continue;
        }
        if (i + 1 < smoothed.length && smoothed[i + 1].startSec - cur.endSec < 0.25) {
          smoothed[i + 1] = {
            ...smoothed[i + 1],
            startSec: cur.startSec,
          };
          continue;
        }
      }
      merged.push(cur);
    }

    notes = [];
    for (const n of merged) {
      const prev = notes[notes.length - 1];
      if (prev && prev.midi === n.midi && n.startSec - prev.endSec < 0.08) {
        prev.endSec = n.endSec;
      } else {
        notes.push(n);
      }
    }
    return notes.length > 0 ? notes : rawNotes;
  }

  if (difficulty === 'intermediate') {
    return notes.map((n) => {
      const beats = (n.endSec - n.startSec) / secPerBeat;
      if (beats < 0.35) {
        return { ...n, ornament: 'kan' as const };
      }
      return n;
    });
  }

  return notes.map((n, idx) => {
    if (idx === 0) return n;
    const prev = notes[idx - 1];
    const gap = n.startSec - prev.endSec;
    const interval = Math.abs(n.midi - prev.midi);
    const beats = (n.endSec - n.startSec) / secPerBeat;
    if (gap <= 0.12 && interval >= 2 && interval <= 7) {
      return {
        ...n,
        glideFromMidi: prev.midi,
        ornament: beats >= 0.5 && interval >= 3 ? ('meend' as const) : undefined,
      };
    }
    return n;
  });
}

function quantizeBeats(rawBeats: number): number {
  let best: number = QUANTIZE_GRID[0];
  let bestDiff = Math.abs(rawBeats - best);
  for (const candidate of QUANTIZE_GRID) {
    const diff = Math.abs(rawBeats - candidate);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = candidate;
    }
  }
  return best;
}

function buildSections(
  notes: RawNote[],
  bpm: number,
  tonicMidi: number,
): SongSection[] {
  const secPerBeat = 60 / bpm;
  const groups: RawNote[][] = [];
  let current: RawNote[] = [];

  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    if (current.length > 0) {
      const prev = current[current.length - 1];
      const silenceGap = note.startSec - prev.endSec;
      const shouldSplit =
        silenceGap > 0.9 ||
        current.length >= 16 ||
        (current.length >= 12 && silenceGap > 0.25);

      if (shouldSplit) {
        groups.push(current);
        current = [];
      }
    }
    current.push(note);
  }
  if (current.length > 0) {
    groups.push(current);
  }

  return groups.map((group, secIdx) => {
    let cursorBeat = 0;
    const noteEvents: NoteEvent[] = group.map((raw, noteIdx) => {
      const midi = Math.max(0, Math.min(127, Math.round(raw.midi)));
      const swaraKey: SwaraKey = semitonesToSwaraKey(midi - tonicMidi);
      const rawBeats = Math.max(0.05, (raw.endSec - raw.startSec) / secPerBeat);
      const beats = quantizeBeats(rawBeats);
      const startBeat = Number(cursorBeat.toFixed(2));
      cursorBeat += beats;

      const event: NoteEvent = {
        id: `n-${secIdx + 1}-${noteIdx + 1}`,
        swaraKey,
        midi,
        freq: Number(midiToFreq(midi).toFixed(2)),
        beats,
        startBeat,
      };

      if (raw.ornament) {
        event.ornament = raw.ornament;
      }
      if (raw.glideFromMidi !== undefined) {
        event.glideFrom = semitonesToSwaraKey(raw.glideFromMidi - tonicMidi);
      }

      return event;
    });

    const firstSwara = noteEvents[0]?.swaraKey ?? 'S';
    const lastSwara = noteEvents[noteEvents.length - 1]?.swaraKey ?? 'S';
    const startSec = Number(Math.max(0, group[0].startSec).toFixed(2));
    const endSec = Number(Math.max(startSec, group[group.length - 1].endSec).toFixed(2));

    return {
      id: `sec-${secIdx + 1}`,
      label: secIdx === 0 ? '1. Opening Phrase' : `${secIdx + 1}. Phrase ${secIdx + 1}`,
      description: `${noteEvents.length} notes • ${firstSwara} → ${lastSwara}`,
      tip: 'Play smoothly at a steady breath before increasing tempo.',
      startSec,
      endSec,
      notes: noteEvents,
    };
  });
}

function makeSlugId(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `transcribed-${slug || 'melody'}-${Date.now().toString(36)}`;
}

export async function transcribeAudioBuffer(
  audioBuffer: AudioBuffer,
  options: TranscribeOptions,
): Promise<SongDocumentV2> {
  const maxDurationSec = options.maxDurationSec ?? 420;
  const usePolyphonic = options.usePolyphonicSeparation !== false;

  // Stage 1: Clip slicing + Mid-Side center extraction (polyphonic) or mono mix (solo)
  options.onProgress?.(0.05, 'Preparing audio');
  const { samples, sampleRate } = usePolyphonic
    ? extractCenterLead(audioBuffer, options.startSec, options.endSec, maxDurationSec)
    : sliceMonoAndResample(audioBuffer, options.startSec, options.endSec, maxDurationSec);

  let frames: FramePitch[];

  if (usePolyphonic) {
    // Stage 2: STFT Harmonic-Percussive Source Separation (HPSS)
    options.onProgress?.(0.2, 'Separating drums & harmonies');
    await yieldToEventLoop();
    const harmonicSamples = separateHarmonic(samples, sampleRate);

    // Stage 3: Harmonic Summation Pitch Salience + Viterbi DP Melody Tracking
    options.onProgress?.(0.45, 'Tracking lead melody (Viterbi)');
    await yieldToEventLoop();
    const salienceFrames = computeSalienceMatrix(harmonicSamples, sampleRate, {
      fftSize: WINDOW_SIZE,
      hopSize: HOP_SIZE,
    });
    const viterbiFrames = trackMelodyViterbi(salienceFrames);
    frames = viterbiFrames.map((vf) => ({
      timeSec: vf.timeSec,
      midi: vf.midi,
      rms: vf.confidence,
    }));
  } else {
    // Clean solo / humming mic mode: fast pitchy MPM tracker
    options.onProgress?.(0.2, 'Tracking melodic pitch');
    const rawFrames = await trackFramePitchesMonophonic(
      samples,
      sampleRate,
      options.onProgress,
    );
    options.onProgress?.(0.65, 'Smoothing pitch contour');
    frames = smoothOctaveErrors(rawFrames);
  }

  // Stage 4: Onset/note segmentation + IOI Autocorrelation BPM estimation
  options.onProgress?.(0.72, 'Segmenting notes & estimating tempo');
  const minNoteSec = options.difficulty === 'beginner' ? 0.08 : 0.05;
  const rawNotes = segmentNotes(frames, sampleRate, minNoteSec);

  if (rawNotes.length === 0) {
    throw new Error(
      'No melodic pitch could be detected in this audio. Try a clearer vocal or instrumental recording.',
    );
  }

  const bpm = estimateBpm(rawNotes);

  // Stage 5: 5-Thaat Tonic & Scale Correlation
  options.onProgress?.(0.82, 'Detecting Sa (tonic) & Thaat');
  const { tonicMidi, detectedKey, ragaHint } = estimateTonicAndThaat(
    rawNotes,
    options.tonicOverrideMidi,
  );

  // Stage 6: Difficulty simplification, beat quantization, sectioning, validation
  options.onProgress?.(0.9, 'Quantizing Sargam phrases');
  const simplified = simplifyByDifficulty(rawNotes, bpm, options.difficulty);
  const sections = buildSections(simplified, bpm, tonicMidi);

  const title = options.title?.trim() || 'Transcribed Melody';
  const artist = options.artist?.trim() || 'Pure Algorithmic DSP Transcription';

  const doc: SongDocumentV2 = {
    schemaVersion: 2,
    id: makeSlugId(title),
    title,
    artist,
    sourceType: 'upload_browser',
    detectedKey,
    tonicMidi,
    ragaHint,
    bpm,
    taal: 'keherwa',
    difficulty: options.difficulty,
    defaultFingeringMode: 'hindustani_3_closed',
    createdAt: new Date().toISOString(),
    sections,
    ...(options.sourceUrl ? { sourceUrl: options.sourceUrl } : {}),
    ...(options.sourcePlatform ? { sourcePlatform: options.sourcePlatform } : {}),
    ...(options.embedUrl ? { embedUrl: options.embedUrl } : {}),
  };

  options.onProgress?.(1, 'Done');
  return validateSongDocument(doc);
}

export async function transcribeAudioFile(
  file: File,
  options: TranscribeOptions,
): Promise<SongDocumentV2> {
  if (!file || file.size === 0) {
    throw new Error('Audio file is empty or unreadable.');
  }

  const isAudioMime = typeof file.type === 'string' && file.type.startsWith('audio/');
  const hasSupportedExt = SUPPORTED_AUDIO_EXTENSIONS.test(file.name);
  if (!isAudioMime && !hasSupportedExt) {
    throw new Error(
      `Unsupported file format "${file.name}". Please upload an MP3, WAV, M4A, FLAC, or OGG file.`,
    );
  }

  const AudioCtx =
    globalThis.AudioContext ??
    (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) {
    throw new Error('Web Audio API is not available in this browser environment.');
  }

  options.onProgress?.(0.02, 'Decoding audio file');
  let arrayBuffer: ArrayBuffer;
  try {
    if (typeof file.arrayBuffer === 'function') {
      arrayBuffer = await file.arrayBuffer();
    } else {
      arrayBuffer = await new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (reader.result instanceof ArrayBuffer) resolve(reader.result);
          else reject(new Error('Failed to read file'));
        };
        reader.onerror = () => reject(new Error('Failed to read file'));
        reader.readAsArrayBuffer(file);
      });
    }
  } catch {
    throw new Error(`Could not read audio file "${file.name}".`);
  }

  const ctx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
  } catch {
    throw new Error(
      `Could not decode "${file.name}". Ensure it is a valid MP3, WAV, M4A, FLAC, or OGG audio file.`,
    );
  } finally {
    if (typeof ctx.close === 'function') {
      await ctx.close().catch(() => {});
    }
  }

  const inferredTitle =
    options.title?.trim() ||
    file.name
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim() ||
    'Uploaded Song';

  return transcribeAudioBuffer(decoded, {
    ...options,
    title: inferredTitle,
  });
}
