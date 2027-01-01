# Changelog

All notable changes to **Sargam Studio Web** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned (`v0.3.0`)
- Auto-tuned Tanpura *jawari* drone (`Pa-Sa`, `Ma-Sa`, `Ni-Sa`)
- Sitar voice & Tabla/Metronome taal engine (`Teentaal`, `Keherwa`, `Dadra`, `Rupak`)
- A-B phrase looping & 4-beat count-in
- `pitchy` live microphone tuner, swara accuracy gauge, and "Detect My Flute Scale" wizard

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
