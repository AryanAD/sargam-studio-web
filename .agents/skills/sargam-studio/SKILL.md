---
name: sargam-studio
description: >-
  Builds, extends, and verifies interactive Indian Sargam and Bansuri music
  practice studios, audio-to-sargam transcription pipelines, Web Audio Indian
  classical synthesis (Bansuri, Tanpura, Sitar, Tabla), live microphone pitch
  feedback, and pluggable multi-instrument fingering visualizers. Use when
  implementing musicology math, bansuri fingering charts, Tone.js playback,
  Basic Pitch or Demucs pipelines, or practice UI components in Sargam Studio.
---

# Sargam Studio Skill

Use this skill whenever designing, implementing, or verifying features in **Sargam Studio** (frontend PWA, Web Audio engine, browser/Python transcription pipeline, or multi-instrument fingering diagrams).

## Reference Guides (Read On Demand)

Read only the reference file(s) relevant to your current task:

1. [Bansuri Acoustics & Fingering Reference](./references/bansuri-acoustics-and-fingering.md) — Flute length-to-scale table, "Detect My Flute Scale" mic wizard, exact 12-swara 6-hole arrays (including half-holes `0.5`) for Standard Hindustani (`3-closed = Sa`) and Beginner (`6-closed = Sa`) modes, auto-transposition math, Devanagari/English notation, and half-hole SVG specs.
2. [Audio Engine, Synthesis & Mic Tuner Reference](./references/audio-engine-and-synthesis.md) — `Tone.js` Transport lookahead scheduling, Breathy Bansuri synth, Tanpura *jawari* drone, Sitar resonance, Tabla/Metronome taals, time-stretched Play-Along audio, and `pitchy` live mic tuner.
3. [Audio-to-Sargam Transcription Pipeline Reference](./references/transcription-pipeline.md) — Dual-mode Tier 1 browser ML (`@spotify/basic-pitch` Web Worker + MPM fallback) and Tier 2 local GPU FastAPI backend (`Demucs` + Lead Source Selector + `librosa` + optional BYOK Gemini + feature-flagged `yt-dlp`), plus Beginner/Intermediate/Pro simplification rules.
4. [SongDocument v2 Data Contract & Instrument Schemas](./references/data-contract.md) — Versioned TypeScript interfaces, JSON payload example, pluggable `InstrumentProfile` specs (Bansuri, Piano, Recorder, Guitar), and strict runtime validation invariants.

## Core Engineering Rules

- **Relative Sargam First:** Always compute swaras relative to the active tonic (`tonicMidi` / `saMidi`), never hardcode absolute Western note names to fixed fingerings.
- **Dual Bansuri Modes + Half-Holes:** Always support both **Standard Hindustani (`3-closed = Sa`)** and **Beginner Zero-Half-Hole (`6-closed = Sa`)**, and render half-holes (`0.5` / `◐`) unambiguously in SVG.
- **Sample-Accurate Timing:** Never use `setTimeout` or `setInterval` to sequence musical notes. Use `Tone.js` Transport / `AudioContext.currentTime` lookahead scheduling, and resume `AudioContext` on user gesture.
- **Pitch-Invariant Tempo:** Adjusting the BPM slider must scale note durations and accompaniment speed inversely with BPM while keeping note frequencies (`freq`) unchanged.
- **Public Web-First Portability:** Keep the web app 100% functional statically (GitHub Pages / PWA) with zero backend server required, optional client-side BYOK Gemini refinement in browser settings, and cleanly decoupled TypeScript core modules (`src/music/`, `src/audio/`, `src/analysis/`) reusable across future Mobile (`sargam-studio-mobile`) and Desktop (`sargam-studio-desktop`) repositories. Never bundle copyrighted audio files in the repository.
- **Responsive & Accessible UI:** Support light and dark themes via CSS custom properties with WCAG AA contrast, keyboard navigation, `aria-pressed` states, and zero horizontal overflow down to `390px` mobile width.

## Verification Checklist

Before marking any Sargam Studio change complete, verify:

1. **Acoustics & Fingerings:** Spot-check Shuddha, Komal (`0.5` half-holes), Tivra Ma, Mandra, and Taar notes in both `3-closed = Sa` and `6-closed = Sa` modes against [bansuri-acoustics-and-fingering.md](./references/bansuri-acoustics-and-fingering.md).
2. **Data Contract Safety:** Confirm every parsed or edited `NoteEvent` passes validation (`Number.isFinite(freq) && freq > 0`, `Number.isFinite(beats) && beats > 0`, `0 <= midi <= 127`).
3. **Audio & Transport:** Confirm clicking any note chip updates the instrument diagram immediately and plays the exact frequency; switching sections or clicking Stop cancels scheduled Transport events cleanly; changing BPM preserves pitch.
4. **Accompaniment Sync:** Confirm Tanpura auto-tunes to active `Sa` and Tabla/Metronome locks to the active BPM without drift.
5. **UI & Print:** Confirm zero horizontal overflow at `390px` width in both light and dark modes, and verify `@media print` renders a clean notation chart.
6. **Repo Cleanliness:** Confirm no copyrighted audio binaries or API keys are committed.
