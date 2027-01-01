# Audio-to-Sargam Transcription Pipeline Reference

In **`sargam-studio-web`**, audio transcription runs **100% client-side in the browser** so the public web app works on GitHub Pages with zero backend server, zero hosting cost, and full user privacy (uploaded audio stays on the user's device).

---

## 1. Client-Side Browser Pipeline (`src/analysis/`)

1. **Decode & Resample:**
   - Accept `.mp3`, `.wav`, `.m4a`, `.flac`, and `.ogg` files via file picker or drag-and-drop.
   - Decode with `AudioContext.decodeAudioData()`, mix down to mono, and resample to `22050 Hz` using `OfflineAudioContext`.
2. **Pitch & Note Extraction (Web Worker):**
   - **Primary Engine:** Run `@spotify/basic-pitch` (TensorFlow.js neural AMT) inside a dedicated Web Worker so the UI stays 60fps responsive. Emit live progress (`0..1`) to the UI.
   - **Resilient Fallback:** If WebGL/model assets are unavailable or offline, fall back automatically to a fast windowed monophonic MPM (`pitchy`) + energy-onset segmenter so transcription never dead-ends.
3. **Dominant Melody (Skyline) Filter:**
   - Polyphonic transcription outputs overlapping accompaniment/chords. Apply a monophonic skyline + salience filter favoring the foreground melodic register (`MIDI 52–96`, weighted by amplitude × pitch continuity) to isolate a clean single-line playable bansuri melody.
4. **Tempo (BPM) & Tonic (`Sa`) Estimation:**
   - Estimate BPM via inter-onset interval (IOI) autocorrelation clamped to `[55, 160]` BPM.
   - Estimate musical key / tonic (`Sa`) using duration-weighted pitch-class histogram correlation against Major (Bilawal) and Natural Minor (Asavari) profiles, with a 1-click user override in the studio UI.
5. **Difficulty Simplification & Sectioning:**
   - Quantize note durations to a `0.5`-beat grid (`0.5b`, `1b`, `1.5b`, `2b`, `3b`, `3.5b`, `4b`).
   - **Beginner Mode (default):** Merge rapid micro-ornaments (`duration < 0.25 beats`) into neighboring held notes; smooth brief 1-semitone vibrato glitches.
   - **Intermediate Mode:** Retain grace-note ornaments as `ornament: 'kan'` metadata without cluttering beat slots.
   - **Pro Mode:** Retain full fine-grained rhythmic subdivisions and pitch-bend `glideFrom` (*meend*) markers.
   - Auto-segment into 8–16 bar playable sections (`Part 1`, `Part 2`, ...) using silence gaps (`> 0.8 s`) and melodic phrase boundaries.

---

## 2. Optional Client-Side BYOK Gemini Refinement

Users may optionally paste their own `GEMINI_API_KEY` into Browser Settings (stored only in `localStorage` or session memory, never sent to any third-party backend):
- Sends the compact extracted `SongDocumentV2` note summary directly from the browser to the Gemini API to:
  - Name sections musically (`0. Alap`, `1. Intro`, `2. Hook`, `3. Outro`),
  - Suggest probable Raga / Scale and tonic confirmation,
  - Add 1-sentence beginner bansuri phrasing/breath tips per section.
- Always validates returned JSON against `SongDocumentV2` invariants and falls back cleanly to pure DSP output on any error.

---

## 3. Future Extension (Desktop Repo: `sargam-studio-desktop`)

Heavy multi-stem GPU separation (e.g., `Demucs htdemucs` separating `vocals` vs. `other` instrumental leads) and local media tooling are intentionally deferred to the downloadable **`sargam-studio-desktop`** repository so **`sargam-studio-web`** stays lightweight, instant-loading, and 100% static-hostable.
