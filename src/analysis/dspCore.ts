export const TARGET_DSP_SAMPLE_RATE = 22050;
export const SALIENCE_MIN_MIDI = 45; // A2 (~110 Hz)
export const SALIENCE_MAX_MIDI = 96; // C7 (~2093 Hz)
export const SALIENCE_BINS_PER_SEMITONE = 3;
export const SALIENCE_NUM_BINS =
  (SALIENCE_MAX_MIDI - SALIENCE_MIN_MIDI) * SALIENCE_BINS_PER_SEMITONE + 1; // 154 bins

export interface SalienceFrame {
  timeSec: number;
  rms: number;
  salience: Float32Array;
}

interface TwiddleTable {
  cos: Float32Array;
  sin: Float32Array;
  bitRev: Uint32Array;
}

const twiddleCache = new Map<number, TwiddleTable>();
const hannCache = new Map<number, Float32Array>();

function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

function getTwiddleTable(n: number): TwiddleTable {
  const cached = twiddleCache.get(n);
  if (cached) return cached;

  const half = n >> 1;
  const cos = new Float32Array(half);
  const sin = new Float32Array(half);
  for (let i = 0; i < half; i++) {
    const angle = (-2 * Math.PI * i) / n;
    cos[i] = Math.cos(angle);
    sin[i] = Math.sin(angle);
  }

  const bits = Math.round(Math.log2(n));
  const bitRev = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let rev = 0;
    let x = i;
    for (let b = 0; b < bits; b++) {
      rev = (rev << 1) | (x & 1);
      x >>= 1;
    }
    bitRev[i] = rev;
  }

  const table: TwiddleTable = { cos, sin, bitRev };
  twiddleCache.set(n, table);
  return table;
}

/**
 * Periodic Hann window of length `size`.
 */
export function hannWindow(size: number): Float32Array {
  const cached = hannCache.get(size);
  if (cached) return cached;

  const win = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / size));
  }
  hannCache.set(size, win);
  return win;
}

/**
 * In-place radix-2 Cooley-Tukey Fast Fourier Transform.
 */
export function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  if (im.length !== n) {
    throw new Error('fft: real and imaginary arrays must have equal length');
  }
  if (!isPowerOfTwo(n)) {
    throw new Error(`fft: length must be a power of two (received ${n})`);
  }
  if (n <= 1) return;

  const { cos, sin, bitRev } = getTwiddleTable(n);

  // Bit-reversal permutation
  for (let i = 0; i < n; i++) {
    const j = bitRev[i];
    if (i < j) {
      const tmpRe = re[i];
      re[i] = re[j];
      re[j] = tmpRe;

      const tmpIm = im[i];
      im[i] = im[j];
      im[j] = tmpIm;
    }
  }

  // Iterative butterfly stages
  for (let size = 2; size <= n; size <<= 1) {
    const halfSize = size >> 1;
    const step = n / size;
    for (let i = 0; i < n; i += size) {
      for (let j = 0; j < halfSize; j++) {
        const k = j * step;
        const wr = cos[k];
        const wi = sin[k];

        const idx1 = i + j;
        const idx2 = idx1 + halfSize;

        const tr = wr * re[idx2] - wi * im[idx2];
        const ti = wr * im[idx2] + wi * re[idx2];

        re[idx2] = re[idx1] - tr;
        im[idx2] = im[idx1] - ti;
        re[idx1] += tr;
        im[idx1] += ti;
      }
    }
  }
}

/**
 * In-place radix-2 Inverse Fast Fourier Transform.
 */
export function ifft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  if (im.length !== n) {
    throw new Error('ifft: real and imaginary arrays must have equal length');
  }
  if (n <= 1) return;

  for (let i = 0; i < n; i++) {
    im[i] = -im[i];
  }

  fft(re, im);

  const invN = 1 / n;
  for (let i = 0; i < n; i++) {
    re[i] *= invN;
    im[i] = -im[i] * invN;
  }
}

function downsampleChannel(
  input: Float32Array,
  srcRate: number,
  targetRate: number,
): { samples: Float32Array; sampleRate: number } {
  if (srcRate <= targetRate + 500) {
    return { samples: input, sampleRate: srcRate };
  }

  const ratio = srcRate / targetRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLength);

  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
    }
    out[i] = sum / (end - start);
  }

  return { samples: out, sampleRate: targetRate };
}

/**
 * Slices an AudioBuffer to [startSec, endSec] (capped at maxDurationSec) and extracts
 * the center-panned lead melody via frequency-domain Mid-Side soft Wiener masking.
 * Mono and dual-mono recordings pass through untouched.
 */
export function extractCenterLead(
  audioBuffer: AudioBuffer,
  startSec = 0,
  endSec?: number,
  maxDurationSec = 180,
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
  if (numChannels === 1) {
    const ch0 = audioBuffer.getChannelData(0).subarray(startIdx, endIdx);
    const copy = new Float32Array(sliceLen);
    copy.set(ch0);
    return downsampleChannel(copy, srcRate, TARGET_DSP_SAMPLE_RATE);
  }

  const leftRaw = audioBuffer.getChannelData(0).subarray(startIdx, endIdx);
  const rightRaw = audioBuffer.getChannelData(1).subarray(startIdx, endIdx);

  const midRaw = new Float32Array(sliceLen);
  const sideRaw = new Float32Array(sliceLen);
  let sideEnergy = 0;

  for (let i = 0; i < sliceLen; i++) {
    const l = leftRaw[i];
    const r = rightRaw[i];
    const m = 0.5 * (l + r);
    const s = 0.5 * (l - r);
    midRaw[i] = m;
    sideRaw[i] = s;
    sideEnergy += s * s;
  }

  const midResampled = downsampleChannel(midRaw, srcRate, TARGET_DSP_SAMPLE_RATE);

  // If recording is effectively mono (L ≈ R), return untouched mid channel
  if (sideEnergy / sliceLen < 1e-8) {
    return midResampled;
  }

  const sideResampled = downsampleChannel(sideRaw, srcRate, TARGET_DSP_SAMPLE_RATE);
  const mid = midResampled.samples;
  const side = sideResampled.samples;
  const N = 1024;
  const hop = 512;

  if (mid.length < N) {
    return midResampled;
  }

  const win = hannWindow(N);
  const halfBins = (N >> 1) + 1;
  const out = new Float32Array(mid.length);
  const winSum = new Float32Array(mid.length);

  const mRe = new Float32Array(N);
  const mIm = new Float32Array(N);
  const sRe = new Float32Array(N);
  const sIm = new Float32Array(N);

  const eps = 1e-12;
  const sideWeight = 1.5;

  for (let pos = 0; pos + N <= mid.length; pos += hop) {
    for (let i = 0; i < N; i++) {
      const w = win[i];
      mRe[i] = mid[pos + i] * w;
      mIm[i] = 0;
      sRe[i] = side[pos + i] * w;
      sIm[i] = 0;
    }

    fft(mRe, mIm);
    fft(sRe, sIm);

    for (let k = 0; k < halfBins; k++) {
      const mPow = mRe[k] * mRe[k] + mIm[k] * mIm[k];
      const sPow = sRe[k] * sRe[k] + sIm[k] * sIm[k];
      const mask = mPow / (mPow + sideWeight * sPow + eps);

      mRe[k] *= mask;
      mIm[k] *= mask;

      if (k > 0 && k < N >> 1) {
        const mirror = N - k;
        mRe[mirror] = mRe[k];
        mIm[mirror] = -mIm[k];
      }
    }

    ifft(mRe, mIm);

    for (let i = 0; i < N; i++) {
      const w = win[i];
      out[pos + i] += mRe[i] * w;
      winSum[pos + i] += w * w;
    }
  }

  for (let i = 0; i < out.length; i++) {
    if (winSum[i] > 1e-6) {
      out[i] /= winSum[i];
    } else {
      out[i] = mid[i];
    }
  }

  return { samples: out, sampleRate: midResampled.sampleRate };
}

/**
 * Insertion-sort median for tiny scratch arrays (length <= 15) with zero allocations.
 */
function fastMedianInPlace(buf: Float32Array, count: number): number {
  for (let i = 1; i < count; i++) {
    const key = buf[i];
    let j = i - 1;
    while (j >= 0 && buf[j] > key) {
      buf[j + 1] = buf[j];
      j--;
    }
    buf[j + 1] = key;
  }
  const mid = count >> 1;
  return count % 2 === 0 ? 0.5 * (buf[mid - 1] + buf[mid]) : buf[mid];
}

/**
 * STFT Harmonic-Percussive Source Separation (HPSS) with soft Wiener masking.
 * Strips drums, tabla, and transient percussion while preserving melodic harmonics.
 */
export function separateHarmonic(
  samples: Float32Array,
  _sampleRate: number,
  options?: { fftSize?: number; hopSize?: number; medianWidth?: number },
): Float32Array {
  const N = options?.fftSize ?? 1024;
  const hop = options?.hopSize ?? 512;
  const medianWidth = Math.max(3, (options?.medianWidth ?? 9) | 1);
  const halfMed = medianWidth >> 1;

  if (samples.length < N) {
    return new Float32Array(samples);
  }

  const numFrames = Math.floor((samples.length - N) / hop) + 1;
  const numBins = (N >> 1) + 1;
  const win = hannWindow(N);

  const reSpec = new Float32Array(numFrames * numBins);
  const imSpec = new Float32Array(numFrames * numBins);
  const magSpec = new Float32Array(numFrames * numBins);

  const frameRe = new Float32Array(N);
  const frameIm = new Float32Array(N);

  // Forward STFT
  for (let f = 0; f < numFrames; f++) {
    const offset = f * hop;
    for (let i = 0; i < N; i++) {
      frameRe[i] = samples[offset + i] * win[i];
      frameIm[i] = 0;
    }
    fft(frameRe, frameIm);

    const rowOffset = f * numBins;
    for (let k = 0; k < numBins; k++) {
      const r = frameRe[k];
      const im = frameIm[k];
      reSpec[rowOffset + k] = r;
      imSpec[rowOffset + k] = im;
      magSpec[rowOffset + k] = Math.hypot(r, im);
    }
  }

  // Median filtering: horizontal (time) -> Harmonic, vertical (frequency) -> Percussive
  const harmMag = new Float32Array(numFrames * numBins);
  const percMag = new Float32Array(numFrames * numBins);
  const scratch = new Float32Array(medianWidth);

  for (let f = 0; f < numFrames; f++) {
    const fStart = Math.max(0, f - halfMed);
    const fEnd = Math.min(numFrames - 1, f + halfMed);
    const rowOffset = f * numBins;

    for (let k = 0; k < numBins; k++) {
      // Horizontal median across time frames
      let hCount = 0;
      for (let t = fStart; t <= fEnd; t++) {
        scratch[hCount++] = magSpec[t * numBins + k];
      }
      harmMag[rowOffset + k] = fastMedianInPlace(scratch, hCount);

      // Vertical median across frequency bins
      const kStart = Math.max(0, k - halfMed);
      const kEnd = Math.min(numBins - 1, k + halfMed);
      let pCount = 0;
      for (let b = kStart; b <= kEnd; b++) {
        scratch[pCount++] = magSpec[rowOffset + b];
      }
      percMag[rowOffset + k] = fastMedianInPlace(scratch, pCount);
    }
  }

  // Soft Wiener mask + Overlap-Add IFFT reconstruction
  const out = new Float32Array(samples.length);
  const winSum = new Float32Array(samples.length);
  const eps = 1e-12;

  for (let f = 0; f < numFrames; f++) {
    const rowOffset = f * numBins;

    for (let k = 0; k < numBins; k++) {
      const idx = rowOffset + k;
      const h = harmMag[idx];
      const p = percMag[idx];
      const h2 = h * h;
      const p2 = p * p;
      const mask = h2 / (h2 + p2 + eps);

      const r = reSpec[idx] * mask;
      const im = imSpec[idx] * mask;
      frameRe[k] = r;
      frameIm[k] = im;

      if (k > 0 && k < N >> 1) {
        const mirror = N - k;
        frameRe[mirror] = r;
        frameIm[mirror] = -im;
      }
    }

    ifft(frameRe, frameIm);

    const offset = f * hop;
    for (let i = 0; i < N; i++) {
      const w = win[i];
      out[offset + i] += frameRe[i] * w;
      winSum[offset + i] += w * w;
    }
  }

  for (let i = 0; i < out.length; i++) {
    if (winSum[i] > 1e-6) {
      out[i] /= winSum[i];
    } else {
      out[i] = samples[i];
    }
  }

  return out;
}

/**
 * MELODIA-style Harmonic Summation Pitch Salience matrix.
 * Computes 154 log-spaced bins across MIDI 45..96 (3 bins/semitone, ~110 Hz..2093 Hz)
 * summing harmonics h = 1..5 with exponential decay 0.8^(h-1) and local peak sharpening.
 */
export function computeSalienceMatrix(
  samples: Float32Array,
  sampleRate: number,
  options?: { fftSize?: number; hopSize?: number },
): SalienceFrame[] {
  const N = options?.fftSize ?? 2048;
  const hop = options?.hopSize ?? 512;

  if (samples.length < N) {
    return [];
  }

  const numFrames = Math.floor((samples.length - N) / hop) + 1;
  const numBins = (N >> 1) + 1;
  const binHz = sampleRate / N;
  const win = hannWindow(N);

  const numHarmonics = 5;
  const harmonicWeights = new Float32Array(numHarmonics);
  for (let h = 0; h < numHarmonics; h++) {
    harmonicWeights[h] = Math.pow(0.8, h);
  }

  // Precompute FFT fractional bin positions for each (pitchBin, harmonic)
  const pitchBinFreqs = new Float32Array(SALIENCE_NUM_BINS);
  const harmonicBinIdx = new Float32Array(SALIENCE_NUM_BINS * numHarmonics);
  for (let b = 0; b < SALIENCE_NUM_BINS; b++) {
    const midi = SALIENCE_MIN_MIDI + b / SALIENCE_BINS_PER_SEMITONE;
    const f0 = 440 * Math.pow(2, (midi - 69) / 12);
    pitchBinFreqs[b] = f0;
    for (let h = 0; h < numHarmonics; h++) {
      harmonicBinIdx[b * numHarmonics + h] = (f0 * (h + 1)) / binHz;
    }
  }

  const frameRe = new Float32Array(N);
  const frameIm = new Float32Array(N);
  const mag = new Float32Array(numBins);
  const sharpMag = new Float32Array(numBins);
  const rawSal = new Float32Array(SALIENCE_NUM_BINS);
  const frames: SalienceFrame[] = new Array(numFrames);

  for (let f = 0; f < numFrames; f++) {
    const offset = f * hop;
    let sumSq = 0;
    for (let i = 0; i < N; i++) {
      const s = samples[offset + i];
      sumSq += s * s;
      frameRe[i] = s * win[i];
      frameIm[i] = 0;
    }
    const rms = Math.sqrt(sumSq / N);
    const timeSec = offset / sampleRate;

    fft(frameRe, frameIm);

    for (let k = 0; k < numBins; k++) {
      mag[k] = Math.hypot(frameRe[k], frameIm[k]);
    }

    // Spectral peak sharpening: subtract local shoulder floor 3 bins away
    for (let k = 0; k < numBins; k++) {
      const left = k >= 3 ? mag[k - 3] : 0;
      const right = k + 3 < numBins ? mag[k + 3] : 0;
      const floor = 0.5 * (left + right);
      const val = mag[k] - floor;
      sharpMag[k] = val > 0 ? val : 0;
    }

    // Harmonic summation across h = 1..5
    for (let b = 0; b < SALIENCE_NUM_BINS; b++) {
      let sum = 0;
      const base = b * numHarmonics;
      for (let h = 0; h < numHarmonics; h++) {
        const fk = harmonicBinIdx[base + h];
        const k0 = Math.floor(fk);
        if (k0 < 1 || k0 >= numBins - 1) continue;
        const frac = fk - k0;
        const interp = sharpMag[k0] * (1 - frac) + sharpMag[k0 + 1] * frac;
        sum += harmonicWeights[h] * interp;
      }
      rawSal[b] = sum;
    }

    // Local peak sharpening in pitch salience domain
    const salience = new Float32Array(SALIENCE_NUM_BINS);
    for (let b = 0; b < SALIENCE_NUM_BINS; b++) {
      const cur = rawSal[b];
      const prev = b > 0 ? rawSal[b - 1] : 0;
      const next = b + 1 < SALIENCE_NUM_BINS ? rawSal[b + 1] : 0;
      if (cur >= prev && cur >= next && cur > 0) {
        // Boost true local salience peaks relative to shoulder bins
        salience[b] = cur * 1.15;
      } else {
        salience[b] = cur * 0.85;
      }
    }

    frames[f] = { timeSec, rms, salience };
  }

  return frames;
}
