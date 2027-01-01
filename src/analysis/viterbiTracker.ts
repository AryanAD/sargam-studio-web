import {
  SALIENCE_BINS_PER_SEMITONE,
  SALIENCE_MIN_MIDI,
  type SalienceFrame,
} from './dspCore';

export interface ViterbiFrame {
  timeSec: number;
  midi: number | null;
  confidence: number;
}

export interface ViterbiOptions {
  minMidi?: number;
  binsPerSemitone?: number;
}

/**
 * Viterbi Dynamic Programming Dominant Melody Tracker.
 * States: pitch bins [0..numBins-1] + 1 unvoiced state.
 * Smoothly favors stepwise/melodic intervals, heavily penalizes ±12 semitone octave jumps,
 * and applies clean voicing hysteresis so silence/noise drops cleanly to null.
 */
export function trackMelodyViterbi(
  salienceFrames: SalienceFrame[],
  options?: ViterbiOptions,
): ViterbiFrame[] {
  const numFrames = salienceFrames.length;
  if (numFrames === 0) return [];

  const minMidi = options?.minMidi ?? SALIENCE_MIN_MIDI;
  const binsPerSemitone = options?.binsPerSemitone ?? SALIENCE_BINS_PER_SEMITONE;
  const numBins = salienceFrames[0].salience.length;
  const UNVOICED = numBins;
  const numStates = numBins + 1;

  // Estimate global peak RMS and peak salience for adaptive voicing gate
  let peakRms = 0;
  let peakSalience = 0;
  for (let t = 0; t < numFrames; t++) {
    const fr = salienceFrames[t];
    if (fr.rms > peakRms) peakRms = fr.rms;
    const sal = fr.salience;
    for (let b = 0; b < numBins; b++) {
      if (sal[b] > peakSalience) peakSalience = sal[b];
    }
  }

  if (peakRms < 1e-4 || peakSalience < 1e-5) {
    return salienceFrames.map((fr) => ({
      timeSec: fr.timeSec,
      midi: null,
      confidence: 0,
    }));
  }

  const rmsGate = Math.max(0.008, peakRms * 0.06);
  const salGate = Math.max(1e-4, peakSalience * 0.12);

  // Precompute voiced->voiced transition penalty table
  const transVV = new Float32Array(numBins * numBins);
  for (let prev = 0; prev < numBins; prev++) {
    const row = prev * numBins;
    for (let cur = 0; cur < numBins; cur++) {
      const deltaSemis = Math.abs(cur - prev) / binsPerSemitone;
      let penalty: number;
      if (deltaSemis <= 0.5) {
        penalty = -0.02 * deltaSemis;
      } else if (deltaSemis <= 7) {
        penalty = -0.01 - 0.035 * deltaSemis;
      } else {
        penalty = -0.255 - 0.075 * (deltaSemis - 7);
      }

      // Heavy octave-jump penalty (±12 or ±24 semitones)
      if (
        Math.abs(deltaSemis - 12) <= 0.7 ||
        Math.abs(deltaSemis - 24) <= 0.7
      ) {
        penalty -= 0.85;
      }

      transVV[row + cur] = penalty;
    }
  }

  const TRANS_V_TO_U = -0.22;
  const TRANS_U_TO_V = -0.22;
  const TRANS_U_TO_U = 0.0;

  let prevDp = new Float32Array(numStates);
  let curDp = new Float32Array(numStates);
  const backptr = new Uint16Array(numFrames * numStates);
  const emit = new Float32Array(numStates);

  const computeEmissions = (fr: SalienceFrame) => {
    const sal = fr.salience;
    let frameMaxSal = 0;
    for (let b = 0; b < numBins; b++) {
      if (sal[b] > frameMaxSal) frameMaxSal = sal[b];
    }

    if (fr.rms < rmsGate || frameMaxSal < salGate) {
      emit.fill(-2.0, 0, numBins);
      emit[UNVOICED] = 1.0;
      return;
    }

    const relEnergy = Math.min(1, frameMaxSal / (peakSalience * 0.35 + 1e-9));
    const energyScale = 0.65 + 0.35 * relEnergy;
    const invMax = 1 / (frameMaxSal + 1e-9);

    for (let b = 0; b < numBins; b++) {
      emit[b] = sal[b] * invMax * energyScale;
    }
    emit[UNVOICED] = 0.35;
  };

  // Frame 0 initialization
  computeEmissions(salienceFrames[0]);
  for (let s = 0; s < numStates; s++) {
    prevDp[s] = emit[s];
    backptr[s] = s;
  }

  // Viterbi forward pass
  for (let t = 1; t < numFrames; t++) {
    computeEmissions(salienceFrames[t]);
    const bpOffset = t * numStates;
    const prevUnvoicedScore = prevDp[UNVOICED];

    // Transition into each voiced pitch state c
    for (let c = 0; c < numBins; c++) {
      let bestScore = prevUnvoicedScore + TRANS_U_TO_V;
      let bestPrev = UNVOICED;

      for (let p = 0; p < numBins; p++) {
        const candidate = prevDp[p] + transVV[p * numBins + c];
        if (candidate > bestScore) {
          bestScore = candidate;
          bestPrev = p;
        }
      }

      curDp[c] = bestScore + emit[c];
      backptr[bpOffset + c] = bestPrev;
    }

    // Transition into UNVOICED state
    let bestUScore = prevUnvoicedScore + TRANS_U_TO_U;
    let bestUPrev = UNVOICED;
    for (let p = 0; p < numBins; p++) {
      const candidate = prevDp[p] + TRANS_V_TO_U;
      if (candidate > bestUScore) {
        bestUScore = candidate;
        bestUPrev = p;
      }
    }
    curDp[UNVOICED] = bestUScore + emit[UNVOICED];
    backptr[bpOffset + UNVOICED] = bestUPrev;

    // Swap buffers
    const tmp = prevDp;
    prevDp = curDp;
    curDp = tmp;
  }

  // Backtrack best path
  let bestFinalState = UNVOICED;
  let bestFinalScore = -Infinity;
  for (let s = 0; s < numStates; s++) {
    if (prevDp[s] > bestFinalScore) {
      bestFinalScore = prevDp[s];
      bestFinalState = s;
    }
  }

  const path = new Uint16Array(numFrames);
  path[numFrames - 1] = bestFinalState;
  for (let t = numFrames - 1; t >= 1; t--) {
    path[t - 1] = backptr[t * numStates + path[t]];
  }

  // Decode path to MIDI with parabolic sub-bin refinement
  const result: ViterbiFrame[] = new Array(numFrames);
  for (let t = 0; t < numFrames; t++) {
    const fr = salienceFrames[t];
    const state = path[t];
    if (state === UNVOICED) {
      result[t] = { timeSec: fr.timeSec, midi: null, confidence: 0 };
      continue;
    }

    const sal = fr.salience;
    let refinedBin = state;
    if (state > 0 && state < numBins - 1) {
      const y0 = sal[state - 1];
      const y1 = sal[state];
      const y2 = sal[state + 1];
      const denom = y0 - 2 * y1 + y2;
      if (denom < -1e-9 && y1 >= y0 && y1 >= y2) {
        const delta = 0.5 * ((y0 - y2) / denom);
        if (Math.abs(delta) <= 0.5) {
          refinedBin = state + delta;
        }
      }
    }

    const midi = minMidi + refinedBin / binsPerSemitone;
    const confidence = Math.max(0, Math.min(1, sal[state] / (peakSalience + 1e-9)));
    result[t] = { timeSec: fr.timeSec, midi, confidence };
  }

  return result;
}
