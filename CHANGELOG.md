# Changelog

All notable changes to **Sargam Studio Web** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned (`v0.2.0`)
- Vite + React 19 + TypeScript PWA scaffold
- Portable `src/music/` core (dual Bansuri fingering matrices, auto-transposition, multi-instrument schemas, curated demo songs)
- Live interactive SVG visualizers (Bansuri with half-holes, Piano, Recorder, Guitar)
- `Tone.js` lookahead Bansuri playback engine & first live GitHub Pages deployment

## [0.1.0] - 2027-01-01

### Added
- Public Web-First architecture blueprint and 3-repo ecosystem roadmap (`docs/ARCHITECTURE.md`).
- Reusable Antigravity Workspace Skill (`.agents/skills/sargam-studio/`) covering bansuri acoustics, half-hole fingering matrices, Web Audio synthesis, browser transcription, and the `SongDocumentV2` data contract.
- GitHub Actions CI (`ci.yml`) and GitHub Pages deployment (`deploy-pages.yml`) workflows.
- Repository governance (`README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `LICENSE`, `.gitignore`).
- Archived initial ideation PRD and standalone reference prototype under `docs/archive/`.
