# Contributing to Sargam Studio Web

We build **Sargam Studio Web** systematically with clean version control, reproducible builds, and verifiable milestones.

## Branching Model

- `main` is always clean, tested, and deployable to GitHub Pages.
- All feature work happens on focused branches:
  - `feat/<short-name>` (e.g., `feat/music-core`, `feat/studio-mixer`)
  - `fix/<short-name>`
  - `docs/<short-name>`
  - `chore/<short-name>`
- Open a Pull Request into `main` once CI (`typecheck`, `lint`, `test`, `build`) passes.

## Commit Convention

Use [Conventional Commits](https://www.conventionalcommits.org/):

- `feat: add 6-hole bansuri SVG renderer with half-hole support`
- `fix: prevent overlapping Tone.js notes when switching sections`
- `docs: update 3-repo roadmap in ARCHITECTURE.md`
- `test: add unit tests for Hindustani and 6-closed transposition`
- `chore: configure GitHub Pages deploy workflow`

## Semantic Versioning & Releases

Milestones are tagged and published as GitHub Releases:
- `v0.1.0` — Architecture & repo foundation
- `v0.2.0` — Core player & multi-instrument engine
- `v0.3.0` — Studio accompaniment & live mic tuner
- `v0.4.0` — Client-side audio transcription, play-along & note editor
- `v1.0.0` — Public showcase launch

## Domain Rules

- Never commit copyrighted audio files (`.mp3`, `.wav`, etc.) or API keys.
- Follow the musicology, Web Audio, and `SongDocumentV2` standards documented in `.agents/skills/sargam-studio/SKILL.md`.
