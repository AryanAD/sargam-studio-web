# Sargam Studio Web — Architecture & 3-Repo Roadmap

> **Public Web-First Architecture:** 100% browser-native, zero-backend React + TypeScript PWA deployed publicly on GitHub Pages — designed with portable core modules for seamless reuse in future Mobile and Desktop repositories.

---

## 1. The 3-Repo Ecosystem Roadmap

Sargam Studio is architected as a focused three-repository product family built in order of maximum reach and engineering leverage:

| Order | Repository | Platform | Strategy | Status |
| :---: | :--- | :--- | :--- | :---: |
| **1** | **`sargam-studio-web`** *(this repo)* | Public Web App / PWA (GitHub Pages) | 100% client-side browser studio — zero server, instant access on desktop & mobile browsers. | **Active (`v0.1.0`)** |
| **2** | **`sargam-studio-mobile`** | Mobile App (iOS & Android) | Wraps/reuses the portable `src/music/`, `src/audio/`, and `src/analysis/` core via Capacitor or React Native with offline storage & low-latency audio. | Planned |
| **3** | **`sargam-studio-desktop`** | Downloadable Desktop App (Windows / macOS / Linux) | Tauri/Electron app reusing the web studio UI + optional local GPU stem separation (`Demucs`) and local media tooling. | Planned |

Building **`sargam-studio-web` first** ensures:
1. Anyone in the world can open and use the live app immediately via GitHub Pages with zero installation.
2. Core musicology, synthesis, and client-side transcription modules are cleanly decoupled from platform shells so Mobile and Desktop repos can share them directly.

---

## 2. System Architecture (`sargam-studio-web`)

```mermaid
flowchart LR
  User["User (Desktop / Mobile Browser)"] --> UI["React 19 + Vite + TS PWA (src/components/)"]
  UI --> Music["Portable Musicology Core (src/music/)"]
  UI --> Audio["Tone.js Studio & Pitchy Tuner (src/audio/)"]
  UI --> Analysis["Browser Audio-to-Sargam Engine (src/analysis/)"]
  UI --> Storage["IndexedDB Song Library & Print/PDF (src/storage/)"]
  Analysis --> BP["@spotify/basic-pitch Web Worker + MPM Fallback"]
  Analysis -.->|"Optional User BYOK in Browser Settings"| Gemini["Gemini Multimodal API (Section Naming & Coaching)"]
```

### Core Subsystems (100% Client-Side)
1. **Portable Musicology Core (`src/music/`):**
   - Validated `SongDocumentV2` data schema.
   - Dual 6-hole **Bansuri** fingering matrices: **Standard Hindustani (`3 holes closed = Sa`)** and **Beginner Zero-Half-Hole (`6 holes closed = Sa`)** with explicit `0 / 0.5 / 1` hole states across Mandra, Madhya, and Taar saptaks.
   - Auto-Transposition engine + octave folding for any physical flute scale (`High D`, `High C`, `G Soprano`, `D Medium`, `C Natural`, `G Base`, `E Base`, `D Base`).
   - Pluggable multi-instrument schemas: **Bansuri**, **Piano**, **Baroque Recorder**, and **Guitar**.
   - Curated built-in demo songs (symbolic JSON only — zero copyrighted audio committed): *The Mountain — Gorillaz* beginner melody arrangement, *Raga Bhupali Practice*, and *Raga Yaman Alankar*.
2. **Web Audio Studio & Live Mic Tuner (`src/audio/`):**
   - `Tone.js` Transport lookahead clock (zero `setTimeout` drift), A-B phrase looping, count-in, and pitch-invariant BPM scaling.
   - Multi-track studio mixer: Breathy **Bansuri** synth (chiff + vibrato + *meend* glide), resonant **Tanpura** drone (`Pa-Sa` / `Ma-Sa` / `Ni-Sa` auto-tuned to active `Sa`), plucked **Sitar** voice, **Tabla / Metronome** taal engine (Teentaal, Keherwa, Dadra, Rupak, 4/4), and **Play-Along Original Audio** (`Tone.GrainPlayer` time-stretch + pitch-shift).
   - `pitchy` real-time microphone tuner, swara accuracy meter, and **"Detect My Flute Scale"** calibration wizard (*"Cover the top 3 holes and blow gently"*).
3. **Browser Audio-to-Sargam Engine (`src/analysis/`):**
   - Decodes user-uploaded audio files (`.mp3`, `.wav`, `.m4a`, `.flac`, `.ogg`) locally in the browser — files never leave the user's device unless they explicitly enable BYOK Gemini refinement.
   - Runs `@spotify/basic-pitch` in a Web Worker (with fast monophonic MPM fallback), applies skyline dominant-melody extraction, estimates BPM & tonic (`Sa`), and simplifies notes into Beginner / Intermediate / Pro levels.
   - Optional client-side **Bring-Your-Own-Key (BYOK) Gemini API** integration in browser settings for intelligent section naming (`Alap`, `Intro`, `Hook`), raga verification, and practice tips.
4. **Practice UI, Note Editor & Persistence (`src/components/`, `src/storage/`):**
   - Responsive light/dark PWA shell (zero horizontal overflow down to `390px`).
   - Interactive SVG instrument diagrams (with crisp half-hole `◐` rendering on Bansuri), clickable note strip, inline Note Editor, `IndexedDB` Song Library, JSON import/export, and `@media print` printable Sargam sheet / PDF export.

---

## 3. Input Feasibility & Legal Boundaries

| Input Source | Support in Public Web App | Notes |
| :--- | :---: | :--- |
| **Local Audio Upload** (`.mp3`, `.wav`, `.m4a`, `.flac`, `.ogg`) | **Full Support** | Processed 100% in-browser; private, fast, zero DRM/ToS issues. |
| **Built-In Demo Library** | **Full Support** | Symbolic JSON notation synthesized live via Web Audio — zero copyrighted audio bundled. |
| **Spotify / YouTube Links** | **Not Direct in Public Web** | Spotify streams are Widevine DRM-encrypted and `/audio-analysis` was deprecated in Nov 2024; YouTube blocks browser/cloud scraping. UI explains this transparently and guides users to upload audio files. |

---

## 4. Dedicated Web Repository Layout

```text
sargam-studio-web/
├── .agents/
│   └── skills/
│       └── sargam-studio/           # Reusable Antigravity Skill (portable across all 3 repos)
│           ├── SKILL.md
│           └── references/
├── .github/
│   └── workflows/
│       ├── ci.yml                   # Typecheck, lint, test, build on push & PR
│       └── deploy-pages.yml         # Auto-deploy live public app to GitHub Pages
├── docs/
│   ├── ARCHITECTURE.md              # This blueprint
│   └── archive/                     # Original ideation PRD & standalone HTML prototype
├── public/                          # PWA manifest & icons (scaffolded in v0.2.0)
├── src/                             # Application source (scaffolded in v0.2.0)
│   ├── music/                       # Portable musicology core
│   ├── audio/                       # Tone.js synths, transport, play-along, pitchy tuner
│   ├── analysis/                    # Client-side @spotify/basic-pitch worker & MPM fallback
│   ├── storage/                     # IndexedDB library & JSON/print export
│   └── components/                  # Multi-instrument SVGs, studio mixer, note editor, tuner
├── CHANGELOG.md
├── CONTRIBUTING.md
├── LICENSE
└── README.md
```

---

## 5. Parallel Swarm Workstreams & Release Milestones

### 4 Parallel Workstreams (Ready for `/swarm` or Milestone Branches)
1. **`music-core` (`src/music/`):** `SongDocumentV2` schema/validator, dual bansuri fingering matrices, auto-transposition, Piano/Recorder/Guitar schemas, demo songs, unit tests.
2. **`audio-engine` (`src/audio/`):** `Tone.js` Transport, Bansuri/Sitar/Tanpura/Tabla synths, Play-Along `GrainPlayer`, `pitchy` live mic tuner & flute-scale detector.
3. **`studio-ui` (`src/components/`):** Responsive light/dark PWA shell, synced multi-instrument SVGs, clickable note strip, studio mixer, mic tuner UI, inline Note Editor, print view.
4. **`browser-ml-storage` (`src/analysis/`, `src/storage/`):** `@spotify/basic-pitch` Web Worker + MPM fallback, BPM/tonic/simplification pipeline, optional BYOK Gemini refiner, `IndexedDB` library & JSON export.

### Semantic Versioning Milestones
- **`v0.1.0` — Foundation:** Architecture blueprint, reusable engineering skill, CI & GitHub Pages workflows, repo governance (`README`, `CONTRIBUTING`, `CHANGELOG`, `LICENSE`).
- **`v0.2.0` — Core Player & Multi-Instrument Engine:** Vite + React + TS scaffold, `music-core`, dual Bansuri SVG (w/ half-holes) + Piano/Recorder/Guitar views, `Tone.js` Bansuri player, live GitHub Pages deployment.
- **`v0.3.0` — Studio Accompaniment & Live Mic Tuner:** Tanpura drone, Sitar voice, Tabla/Metronome taals, A-B loop, `pitchy` live mic tuner & "Detect My Flute Scale" wizard.
- **`v0.4.0` — Browser Audio-to-Sargam, Play-Along & Note Editor:** Client-side `@spotify/basic-pitch` transcription, Play-Along original audio time-stretch/pitch-shift, inline Note Editor, `IndexedDB` library, optional BYOK Gemini refinement.
- **`v1.0.0` — Public Launch:** Full PWA offline polish, print/PDF sheets, accessibility audit, comprehensive tests, and public showcase release.
