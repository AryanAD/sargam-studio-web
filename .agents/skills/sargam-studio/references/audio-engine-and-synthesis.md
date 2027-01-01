# Audio Engine, Synthesis & Live Mic Tuner Reference

## 1. Transport & Clock Architecture (`Tone.js`)

- **Rule:** Never schedule note playback with `setTimeout` or `setInterval`. Always use `Tone.getTransport()` (Web Audio lookahead clock) with `Tone.getDraw().schedule(...)` for UI visual sync (active note chip highlight, SVG fingering update, playhead scroll).
- **AudioContext Gesture Gate:** Call `await Tone.start()` inside the user's first click/tap handler before triggering any sound.
- **Section Switching & Stop:** Always call `transport.stop()`, `transport.cancel()`, and `synth.releaseAll()` before loading a new section or restarting playback so no overlapping notes bleed across sections.
- **Tempo Scaling:** Update `Tone.getTransport().bpm.value = bpm` smoothly (`rampTo(bpm, 0.08)`). Because durations are expressed in beats (`beats`), tempo changes automatically scale duration inversely without altering note `freq`.
- **A-B Phrase Looping & Count-In:** Support setting `loopStartBeat` and `loopEndBeat` on the Transport (`transport.loop = true`), plus an optional 4-beat count-in click before beat 0.

---

## 2. Multi-Track Studio Synthesizer Mixer

Expose independent mute/volume faders (in dB, `-40` to `0`) for each voice routed through a master subtle room `Tone.Reverb` (`decay: 1.8`, `wet: 0.18`) and `Tone.Limiter(-2)`:

### A. Breathy Bansuri Lead (`bansuriVoice`)
- **Core Oscillator:** `Tone.MonoSynth` or dual-oscillator graph (`sine` fundamental + subtle `triangle` 2nd harmonic at `-18 dB`) with smooth **portamento** (`0.045 s`) so transitions between notes support natural *meend* (pitch glides).
- **Breath Chiff Layer:** Parallel `Tone.Noise('pink')` routed through a narrow `Tone.Filter` (`type: 'bandpass'`, `Q: 4.5`, frequency tracking `noteFreq * 2.2`) with a fast envelope (`attack: 0.02`, `decay: 0.09`, `sustain: 0.04`, `release: 0.1`) mixed quietly (`-22 dB`) for realistic bamboo airiness.
- **Vibrato LFO:** `Tone.LFO({ frequency: 5.2, min: -6, max: 6 })` subtly modulating detune (cents) after a brief onset delay on sustained notes (`beats >= 1.5`).
- **Envelope:** Soft wind attack (`0.055 s`), warm sustain (`0.85`), gentle release (`0.18 s`).

### B. Authentic Tanpura Drone (`tanpuraEngine`)
- **Auto-Tuning:** Automatically locks to the active `Sa` frequency (`activeFluteTonicMidi` when Auto-Transpose is ON, or `songTonicMidi` when OFF), with an optional fine-tuning slider (`-50` to `+50` cents, e.g. 440 Hz vs 432 Hz).
- **4-String Cycle:** Selectable tuning presets:
  - **Pa-Sa (`P - S' - S' - S`)** — default for most ragas/major/minor songs (`Pa` = `Sa * 3/2` just intonation, or `Sa / 2 * 3/2` lower fifth).
  - **Ma-Sa (`m - S' - S' - S`)** — when `Pa` is omitted (`Ma` = `Sa * 4/3`).
  - **Ni-Sa (`N - S' - S' - S`)** — for ragas emphasizing `Ni` (`Ni` = `Sa * 15/8`).
- **Jawari Overtone Synthesis:** Pluck each string sequentially every ~`1.1 s` (adjustable cycle speed) using a rich harmonic oscillator (`sawtooth` / `fatSawtooth` with gentle detune) through a sweeping resonant formant `BiquadFilter` (`peaking` + `lowpass` sweeping 2800 Hz → 700 Hz over 3.5 s) + long decay (`4.2 s`) + lush reverb so the characteristic shimmering *jawari* overtone cloud rings continuously.

### C. Sitar Voice (`sitarVoice`)
- Can either double the melody (when the user switches Lead Instrument to Sitar) or play a subtle plucked accent on phrase starts.
- **Synthesis:** `Tone.PluckSynth` (Karplus-Strong waveguide, `attackNoise: 1.4`, `dampening: 3200`, `resonance: 0.96`) layered with a metallic formant `Tone.Filter` (`peaking` at 1800 Hz) and short sympathetic `Tone.FeedbackDelay('16n', 0.25)` (`wet: 0.16`).

### D. Tabla & Metronome Engine (`taalEngine`)
- Synced directly to `Tone.getTransport()` so changing BPM immediately adjusts the rhythm groove.
- **Supported Taals:**
  - `Metronome (4/4)`: Crisp woodblock accent on beat 1 (`Sam`), soft click on beats 2–4.
  - `Keherwa (8 beats)`: `Dha Ge Na Ti | Na Ka Dhi Na` (most Bollywood / pop songs).
  - `Dadra (6 beats)`: `Dha Dhi Na | Dha Tu Na` (waltz / light folk).
  - `Teentaal (16 beats)`: Classic 4+4+4+4 Hindustani cycle (`Sam` on 1, `Khali` on 9).
  - `Rupak (7 beats)`: `Tin Tin Na | Dhi Na | Dhi Na` (3+2+2).
- **Drum Synthesis:**
  - *Dayan* (`Na`/`Tin`/`Ta`): High-pitched resonant `Tone.MembraneSynth` tuned to active `Sa` (`pitchDecay: 0.02`, crisp harmonic ring).
  - *Bayan* (`Ge`/`Ghe`): Deep bass `Tone.MembraneSynth` (`octaves: 2.5`, pitch bend up slightly for expressive *Ghe*).
  - *Closed slap* (`Te`/`Ka`): Short bandpass noise burst (`decay: 0.035 s`).

### E. Play-Along Original Audio (`playAlongEngine`)
- When the user uploads an audio file, keep its decoded `AudioBuffer` in memory and load it into a `Tone.GrainPlayer`:
  - `playbackRate = currentBpm / song.bpm` (preserves pitch when slowing down to practice!).
  - `detune = transposeSemitones * 100` (optionally shifts the original track to match the user's physical flute key!).
  - Synced to the active section's `startSec` offset on Transport start.

---

## 3. Real-Time Microphone Tuner & Swara Checker (`pitchy`)

- **Capture:** `navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })` — disabling browser voice processing is **critical** so sustained flute tones aren't suppressed as "background noise"!
- **Detection:** Use `PitchDetector.forFloat32Array(2048)` from `pitchy` (McLeod Pitch Method) inside `requestAnimationFrame` (or `AudioWorklet`).
- **Filtering & Stability:**
  - Accept frames only when `clarity >= 0.90` and RMS amplitude `>= 0.012` and `180 Hz <= freq <= 2600 Hz` (full bansuri range from D Base to High D).
  - Apply a 5-frame median filter on detected MIDI/cents to eliminate jitter.
- **Visual Feedback:**
  - Display live detected swara (`सा`, `ग`, `प`), exact Hz, and a smooth **cents needle gauge (`-50¢` flat ← `0¢` in tune → `+50¢` sharp)** turning emerald green within `±12¢`.
  - In **Practice / Wait Mode**, highlight whether the user's blown note matches the currently selected or playing target swara.
