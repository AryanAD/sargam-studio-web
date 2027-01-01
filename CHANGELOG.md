# Changelog

All notable changes to **Sargam Studio Web** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned (`v0.6.0`)
- Inline Note Editor (swara/beat/ornament editing & phrase splitting)
- A-B phrase looping & 4-beat count-in
- Play-Along time-stretched original audio sync & Sitar voice

## [0.5.0] - 2027-01-01

### Added
- **Hidden Vercel Serverless Gemini Proxy (`api/health.ts`, `api/transcribe.ts`, `api/_gemini.ts`, `api/_cors.ts`):** Deploy on Vercel Free Tier with a single server-side `GEMINI_API_KEY` (never exposed to browsers or end users), complete with CORS support (`aryanad.github.io`, `localhost`, `*.vercel.app`), per-IP rate limiting (15 requests/hour with HTTP 429 `Retry-After`), and strict `SongDocumentV2` normalization & validation.
- **Server-Side YouTube & Spotify oEmbed Resolution (`api/_oembed.ts`):** Paste any YouTube or Spotify link (or type any song name) to resolve song metadata server-side with zero CORS issues and generate multi-section Sargam charts tailored to difficulty and flute scale.
- **Full-Song Audio Upload with 8 kHz WAV Compression & 7-Min Offline DSP Fallback (`src/analysis/apiClient.ts`):** Uploads compressed `.mp3`/`.m4a`/`.ogg`/`.webm` (`<= 2.9 MB`) directly or automatically mixes & downsamples larger/uncompressed files to 8 kHz 16-bit mono PCM WAV (up to 190s) for AI listening, seamlessly falling back to the 7-minute (`420s`) offline browser DSP engine whenever the backend is unavailable.
- **Simplified 2-Tab `AddSongModal`:** Replaced technical jargon and multi-tab clutter with two clean tabs (**Song Name or Link** and **Upload Audio or Hum**), live platform badges, sandboxed YouTube/Spotify preview iframe, difficulty pills, and a calm notice on static deployments without a backend.
- **Expanded Automated Test Suite:** 100/100 passing Vitest + React Testing Library tests across `api/` serverless endpoints, `src/analysis/` client & DSP, musicology, real sampled audio, storage/PDF export, and UI workflows.

### Removed
- Removed the 1-minute desktop Browser Tab Audio Capture workaround (`src/analysis/tabCapture.ts`) and all related UI/App wiring.

## [0.4.0] - 2027-01-01

### Added
- **Real MIT-Licensed Acoustic Tabla & Tanpura Samples (`oormicreations/naad`):** Bundled compact (< 261 KB total) 44.1 kHz MP3 recordings under `public/audio/` (`dha`, `dhin`, `ge`, `ke`, `na`, `ta`, `ti`, `tin`, `tun` + `tanpura_g.mp3`, MIT attribution in `public/audio/LICENSE-NAAD.txt`). Replaced synthesized `MembraneSynth` Tabla with `Tone.Players` acoustic strokes and clean wooden-click metronome, and replaced sawtooth Tanpura with dual overlapping `Tone.Player` crossfade looping calibrated to the FFT-measured `262.4 Hz` (C4 Sa) fundamental.
- **Real Sampled Melodic Instruments (`Tone.Sampler`):** Upgraded **Piano** (Salamander Concert Grand), **Guitar** (MusyngKite Acoustic Nylon Guitar), **Baroque Recorder** (MusyngKite Wooden Recorder), and **Bansuri** (MusyngKite Concert Flute primary with warm offline synth fallback), complete with live `Loading studio samples…` indicators in the Header, Stage, and Accompaniment Bar.
- **100% Pure Algorithmic Polyphonic DSP Song-to-Sargam Engine (Zero API Keys):** New 6-stage pure TypeScript MIR pipeline (`src/analysis/dspCore.ts`, `src/analysis/viterbiTracker.ts`, `src/analysis/audioTranscriber.ts`) featuring Stereo Mid-Side center lead isolation, STFT Harmonic-Percussive Source Separation (HPSS) to strip drums/tabla, 154-bin MELODIA-style harmonic summation salience, Viterbi DP melody tracking with octave-jump penalty, 5-Thaat tonic & scale detection (`Bilawal`, `Asavari`, `Kalyan`, `Bhairavi`, `Kafi`), and optional Clip Range (`startSec`–`endSec`) + Full Mix / Solo separation mode toggle.
- **Desktop Tab Audio Capture & Direct Audio URL Analysis:** Capture playing YouTube or Spotify browser tab audio locally via W3C `getDisplayMedia` + `MediaRecorder` (`src/analysis/tabCapture.ts`) or analyze direct `.mp3`/`.wav`/`.m4a`/`.ogg`/`.flac` URLs (`src/analysis/directAudioFetch.ts`) with zero API keys.
- **Expanded Automated Test Suite:** 88 Vitest + React Testing Library tests across musicology, real sampled audio/acoustics, polyphonic DSP/Viterbi/tab capture, storage/PDF export, and UI workflows.

### Removed
- Removed all Gemini API key prompts, storage helpers, and `geminiGenerator.ts` in favor of 100% local algorithmic DSP transcription.

## [0.3.0] - 2027-01-01

### Added
- **4 Distinct Real Instrument Voices (`Tone.js`):** Dedicated expressive synthesis for **Bansuri** (breathy bamboo + *meend* glides), **Piano** (warm acoustic-electric `PolySynth`), **Baroque Recorder** (woody harmonic voice), and **Guitar** (Karplus-Strong `PluckSynth`). Non-flute instruments (`Piano`, `Recorder`, `Guitar`) automatically play in the song's exact key (e.g., `D4` for *The Mountain*) while Bansuri retains optional flute-scale Auto-Transpose.
- **Tanpura Drone & Tabla/Metronome Taals:** Auto-tuned 4-string Tanpura *jawari* drone (`Pa-Sa`, `Ma-Sa`, `Ni-Sa`) locked to active `Sa`, plus Transport-synced `4/4` Metronome, `Keherwa`, `Dadra`, `Teentaal`, and `Rupak` percussion rhythms with independent volume controls.
- **Live Swara Tuner & "Detect My Flute Scale" Wizard (`pitchy`):** Real-time microphone pitch detection with 5-frame median smoothing, cents meter, target swara accuracy feedback, and a 3-hole calibration wizard that identifies standard flutes or saves custom flute profiles.
- **Audio / Mic / Link-to-Sargam Transcription & BYOK Gemini Generator:** 100% browser-native `.mp3`/`.wav`/`.m4a`/`.flac`/`.ogg` upload and live microphone hum/play-to-Sargam transcription (MPM pitch tracker + Krumhansl-Schmuckler key detection + difficulty simplification), YouTube/Spotify/Audio-URL parser with collapsible reference player embed bar, and optional client-side Bring-Your-Own-Key Gemini 2.5 Flash Sargam generator.
- **Persistent Song Library & Custom Flutes:** Offline `IndexedDB` song library (with `localStorage` fallback), JSON song import/export, song deletion for user-added songs, and custom flute profile persistence.
- **True 1-Tap Mobile & Desktop PDF Export (`jsPDF` + High-DPI Canvas):** Generates real multi-page `.pdf` Sargam charts with crisp Devanagari text and Bansuri half-hole diagrams, using Web Share Sheet on mobile or direct binary download on desktop (no network printer redirect), alongside optional desktop print.
- **Expanded Automated Test Suite:** 69 Vitest + React Testing Library tests across musicology, multi-instrument audio/mic tuner, browser transcription/Gemini/link parser, IndexedDB/PDF export, and UI workflows.

## [0.2.0] - 2027-01-01

### Added
- **Core Player & Multi-Instrument Engine:** Vite + React 19 + TypeScript PWA scaffold (`src/music/`, `src/audio/`, `src/components/`, `src/styles/`).
- **Dual Bansuri Fingering Engine:** Complete 6-hole `[L1..R3]` matrices with half-hole (`0.5`) support and breath-pressure cues for both **Standard Hindustani (`3-closed = Sa`, 25 swaras)** and **Beginner (`6-closed = Sa`)** modes, plus 8 physical flute scale profiles (`High D` to `D Base`) with automatic octave-folding transposition.
- **Breathy Bansuri Audio Engine (`Tone.js`):** Dual-oscillator bamboo synth with pink-noise breath chiff, vibrato LFO, *meend* glides, room reverb/limiter, and sample-accurate `Tone.getTransport()` + `Tone.getDraw()` lookahead scheduling with pitch-invariant BPM scaling.
- **4 Interactive Instrument SVG Views:** Horizontal 6-hole Bansuri (explicit left-semicircle half-hole SVG), 2.5-octave Piano, Baroque 8-hole Recorder, and 6-string 12-fret Guitar fretboard, plus Devanagari/Sargam/Western notation toggles.
- **Curated Demo Repertoire & Validation:** Strict `SongDocumentV2` runtime validator and 3 validated demo songs (*The Mountain*, *Raga Bhupali*, *Raga Yaman*).
- **Responsive Light/Dark Studio UI & Print Chart:** Zero-overflow responsive layout down to 390px, keyboard shortcuts (`Space`, `←`/`→`), and `@media print` Sargam notation chart export.
- **Automated Test Suite:** 29 Vitest + React Testing Library unit/component tests covering musicology, audio transport, and UI rendering.

## [0.1.0] - 2027-01-01

### Added
- Public Web-First architecture blueprint and 3-repo ecosystem roadmap (`docs/ARCHITECTURE.md`).
- Reusable Antigravity Workspace Skill (`.agents/skills/sargam-studio/`) covering bansuri acoustics, half-hole fingering matrices, Web Audio synthesis, browser transcription, and the `SongDocumentV2` data contract.
- GitHub Actions CI (`ci.yml`) and GitHub Pages deployment (`deploy-pages.yml`) workflows.
- Repository governance (`README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `LICENSE`, `.gitignore`).
- Archived initial ideation PRD and standalone reference prototype under `docs/archive/`.
