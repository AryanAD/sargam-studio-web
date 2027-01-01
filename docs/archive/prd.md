# Product Requirements Document (PRD): Sargam Studio

## 1. Product Vision
A web and mobile-friendly (PWA) music practice app where a user uploads an audio file or submits a supported song link, chooses an instrument and scale, and immediately gets an interactive, section-by-section playable notation player—complete with Web Audio playback, tempo control, clickable note chips, and a live synced fingering diagram.

## 2. Target User & Default Profile
- **Primary Persona:** Beginner/self-taught musician learning melodies by ear on acoustic instruments (starting with the **bansuri / bamboo flute**).
- **Default Instrument Profile:** G Base / Natural bansuri (all 6 holes closed = `D` / `सा` when playing songs in D; 3 holes closed = `G` standard tonic).
- **Default Notation:** Devanagari (`सा रे ग म प ध नि`), clean beginner phrasing (simplified holds and phrases, minimal heavy ornaments).
- **Future Instrument Support:** Pluggable instrument schema supporting C Natural / E Base bansuri, recorder, tin whistle, piano, and guitar.

## 3. Core User Flows & Requirements

### UC-01: Audio Input & Stem Isolation
- User uploads an audio file (`.mp3`, `.wav`, `.m4a`, `.flac`) or provides a supported URL.
- Backend validates format/duration and isolates the dominant melody stem (e.g., via Demucs or similar source separation).
- Exception flow: Unsupported URLs or files without a clear melodic line return a clear validation error and fallback prompt to upload an audio file.

### UC-02: Pitch Extraction, Key Detection & Sectioning
- Pipeline extracts note pitch (Hz / MIDI), onset time, and duration (in beats) from the isolated melody stem (e.g., via Basic Pitch or librosa).
- System estimates BPM, musical key/tonic, and segments the melody into playable sections (e.g., `0. Alap`, `1. Intro`, `2. With Beat`, `3. Main Theme / Hook`).
- Beginner mode merges micro-ornaments (rapid `kan`/`meend` glitches) into clean, readable notes with accurate hold durations.

### UC-03: Scale-to-Notation & Fingering Mapping
- Maps extracted MIDI pitches to relative **sargam** (`सा रे ग म प ध नि`) using the chosen instrument's tonic mapping.
- Notation conventions:
  - Shuddha (natural): `सा  रे  ग  म  प  ध  नि`
  - Komal (flat): `रे॒  ग॒  ध॒  नि॒`
  - Tivra (sharp) Ma: `म॑`
  - Mandra Saptak (lower octave): `.प  .ध  .नि`
  - Taar Saptak (higher octave): `सा̇  रे̇  ग̇`
- Supports toggling between **Devanagari** and **English (`S R G M P D N`)** notation.

### UC-04: Interactive Playable Practice UI
- **Section Chips:** Single-row wrapping chips to switch between detected sections.
- **Play Section / Stop:** Web Audio API synthesizer plays the active section with a warm flute-like tone (sine + subtle triangle harmonic + soft attack/release envelope).
- **Synced SVG Fingering Diagram:** Updates live on every note during playback and on click. For bansuri: 6 holes (`L1 L2 L3 | R1 R2 R3`), filled circle = closed, hollow circle = open, plus breath-pressure badge (`Soft`, `Steady`, `Light`, `Faster`).
- **Clickable Note Strip:** Each note renders as a button showing the sargam glyph and beat duration (`1b`, `2b`, `3.5b`). Tapping any chip plays that note immediately and shows its fingering.
- **Tempo Slider (BPM):** Range `44–120+ BPM` so beginners can practice slowly without changing pitch.

## 4. Shared JSON Contract (Backend -> Frontend)
```json
{
  "title": "The Mountain",
  "artist": "Gorillaz",
  "detectedKey": "D major",
  "bpm": 72,
  "instrumentId": "bansuri_g_base_d_tonic",
  "notation": "devanagari",
  "sections": [
    {
      "id": "p0",
      "label": "0. 0:00 Alap",
      "description": "Slow floating opening over drone.",
      "notes": [
        { "key": "P", "label": "प", "pitch": "A4", "freq": 440.0, "beats": 3.0 }
      ]
    }
  ]
}
```

## 5. Architecture & Milestones
1. **MVP (Phase 1):** Standalone frontend player (see reference prototype `bansuri_prototype.html`) driven by static JSON, supporting G Base & C Natural bansuri + Devanagari/English toggle.
2. **Audio Pipeline (Phase 2):** Python/FastAPI service accepting file uploads, running pitch detection + key estimation, and emitting the shared JSON contract.
3. **Multi-Instrument Expansion (Phase 3):** Add pluggable instrument packs (recorder, piano keyboard view, guitar tabs) and local PWA installability.

## 6. Acceptance Criteria (Gherkin)
- **Given** a loaded song JSON with 4 sections, **when** the user taps a section chip, **then** the note strip updates and the SVG fingering diagram highlights the first note of that section.
- **Given** playback is active at 60 BPM, **when** a note with `beats: 2` plays, **then** it sounds for ~2 seconds and the SVG diagram displays its exact closed/open hole pattern.
- **Given** an uploaded `.wav` melody clip, **when** processed by `/api/analyze`, **then** the response validates against the Section JSON Contract with non-empty `sections` and finite `freq`/`beats` values.
- **Given** the user adjusts the tempo slider, **when** playing any note or section, **then** note pitch (`freq`) remains unchanged while playback duration scales inversely with BPM.
