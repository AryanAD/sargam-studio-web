# Sargam Studio Web

> An interactive, 100% browser-native **Indian Sargam (`सा रे ग म प ध नि`) & Bansuri practice studio** — featuring live SVG fingering diagrams with half-holes, Web Audio Indian classical accompaniment, live microphone pitch feedback, and client-side audio-to-sargam transcription.

**Live Demo (GitHub Pages):** [https://aryanad.github.io/sargam-studio-web/](https://aryanad.github.io/sargam-studio-web/)

---

## Core Features

- **Dual Bansuri Fingering Engine:** Supports both **Standard Hindustani (`3 holes closed = Sa`)** and **Beginner Zero-Half-Hole (`6 holes closed = Sa`)** with crisp SVG half-hole (`◐`) indicators, breath-pressure cues, and **Auto-Transpose** to any physical flute scale.
- **"Detect My Flute Scale" Mic Wizard:** Cover the top 3 holes, blow gently for 2 seconds, and let the live pitch detector identify your exact flute scale automatically.
- **4 Real Synthesized Instrument Voices (`Tone.js`):**
  - Distinct voices for **Bansuri** (breathy bamboo with vibrato and *meend* glides), **Piano**, **Baroque Recorder**, and **Guitar** — with Piano, Recorder, and Guitar automatically playing in the song's true key while Bansuri supports Auto-Transpose to any physical flute scale
  - Auto-tuned **Tanpura** drone (`Pa-Sa`, `Ma-Sa`, `Ni-Sa`) locked to active `Sa`
  - Transport-synced **Tabla / Metronome** taal engine (`Teentaal`, `Keherwa`, `Dadra`, `Rupak`, `4/4`)
  - Pitch-invariant BPM tempo slider
- **Pluggable Multi-Instrument Visualizers:** Switch seamlessly between **Bansuri**, **Piano**, **Baroque Recorder**, and **Guitar** views driven by the same relative Sargam notation (Devanagari, English Bhatkhande, or Western pitch).
- **Upload, Record, or Link-to-Sargam Transcription:** Drop any `.mp3`, `.wav`, `.m4a`, `.flac`, or `.ogg` file, hum/play into your mic directly in the browser, or paste a YouTube/Spotify link or song name with optional Bring-Your-Own-Key Gemini generation and embedded reference player.
- **Practice Workflow & 1-Tap Mobile PDF Download:** Real-time microphone Swara Tuner & 3-hole **"Detect My Flute Scale"** wizard (`pitchy`), offline **IndexedDB Song Library** & custom flute persistence, JSON import/export, and true **1-tap Mobile & Desktop PDF Chart Download** (`jsPDF` + high-DPI Canvas with crisp Devanagari & half-holes — no printer redirect).

---

## The 3-Repo Sargam Studio Ecosystem

| Repo | Platform | Status |
| :--- | :--- | :---: |
| **[sargam-studio-web](https://github.com/AryanAD/sargam-studio-web)** *(this repo)* | Public Web App / PWA (GitHub Pages, 100% client-side) | **Active (`v0.3.0`)** |
| `sargam-studio-mobile` | Mobile App (iOS & Android reusing core music/audio modules) | Planned |
| `sargam-studio-desktop` | Downloadable Desktop App (with optional local GPU stem separation) | Planned |

---

## Engineering Roadmap

- [x] **`v0.1.0` — Architecture & Repository Foundation:** System architecture ([docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)), reusable musicology skill, CI & GitHub Pages workflows, developer governance.
- [x] **`v0.2.0` — Core Player & Multi-Instrument Engine:** Vite + React + TypeScript scaffold, dual Bansuri SVG (w/ half-holes), Piano/Recorder/Guitar views, `Tone.js` Bansuri playback, live GitHub Pages deploy.
- [x] **`v0.3.0` — Real Instruments, Flute Detector, Transcriber & Mobile PDF:** 4 distinct instrument voices (Bansuri/Piano/Recorder/Guitar + true-key playback), Tanpura drone & Tabla taals, `pitchy` live Swara Tuner & "Detect My Flute Scale" wizard, Upload/Record/Link-to-Sargam + BYOK Gemini, IndexedDB library, and 1-tap `jsPDF` Canvas Mobile PDF download.
- [ ] **`v0.4.0` — Inline Note Editor, A-B Looping & Play-Along:** Inline Note Editor, A-B phrase looping, 4-beat count-in, Sitar voice, and Play-Along time-stretched audio sync.
- [ ] **`v1.0.0` — Public Launch:** Full PWA offline polish, printable PDF charts, accessibility audit, and test suite.

---

## Local Development

```bash
npm install
npm run dev      # Start local Vite dev server
npm test         # Run Vitest unit & component tests
npm run build    # Typecheck and build production bundle
```

---

## Documentation & Contributing

- [Architecture & 3-Repo Blueprint](./docs/ARCHITECTURE.md)
- [Contributing & Developer Workflow](./CONTRIBUTING.md)
- [Changelog](./CHANGELOG.md)

## License

Released under the [MIT License](./LICENSE).
