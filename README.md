# Sargam Studio Web

> An interactive, 100% browser-native **Indian Sargam (`सा रे ग म प ध नि`) & Bansuri practice studio** — featuring live SVG fingering diagrams with half-holes, Web Audio Indian classical accompaniment, live microphone pitch feedback, and client-side audio-to-sargam transcription.

**Live Demo (GitHub Pages):** [https://aryanad.github.io/sargam-studio-web/](https://aryanad.github.io/sargam-studio-web/)

---

## Core Features

- **Dual Bansuri Fingering Engine:** Supports both **Standard Hindustani (`3 holes closed = Sa`)** and **Beginner Zero-Half-Hole (`6 holes closed = Sa`)** with crisp SVG half-hole (`◐`) indicators, breath-pressure cues, and **Auto-Transpose** to any physical flute scale.
- **"Detect My Flute Scale" Mic Wizard:** Cover the top 3 holes, blow gently for 2 seconds, and let the live pitch detector identify your exact flute scale automatically.
- **Indian Classical Studio Mixer (`Tone.js`):**
  - Breathy **Bansuri** synth with vibrato and *meend* pitch glides
  - Auto-tuned **Tanpura** drone (`Pa-Sa`, `Ma-Sa`, `Ni-Sa`)
  - Plucked **Sitar** voice & **Tabla / Metronome** taal engine (Teentaal, Keherwa, Dadra, Rupak, 4/4)
  - Pitch-invariant BPM tempo slider, A-B phrase looping, and **Play-Along Original Audio** time-stretching
- **Pluggable Multi-Instrument Visualizers:** Switch seamlessly between **Bansuri**, **Piano**, **Baroque Recorder**, and **Guitar** views driven by the same relative Sargam notation (Devanagari, English Bhatkhande, or Western pitch).
- **Client-Side Audio-to-Sargam Transcription:** Drop any `.mp3`, `.wav`, `.m4a`, `.flac`, or `.ogg` file to extract playable Sargam directly in the browser (`@spotify/basic-pitch` Web Worker + resilient MPM fallback), with optional Bring-Your-Own-Key Gemini refinement.
- **Practice Workflow:** Real-time microphone tuner & swara accuracy checker (`pitchy`), inline **Note Editor**, offline **IndexedDB Song Library**, JSON import/export, and printable Sargam charts (`@media print` / PDF).

---

## The 3-Repo Sargam Studio Ecosystem

| Repo | Platform | Status |
| :--- | :--- | :---: |
| **[sargam-studio-web](https://github.com/AryanAD/sargam-studio-web)** *(this repo)* | Public Web App / PWA (GitHub Pages, 100% client-side) | **Active (`v0.2.0`)** |
| `sargam-studio-mobile` | Mobile App (iOS & Android reusing core music/audio modules) | Planned |
| `sargam-studio-desktop` | Downloadable Desktop App (with optional local GPU stem separation) | Planned |

---

## Engineering Roadmap

- [x] **`v0.1.0` — Architecture & Repository Foundation:** System architecture ([docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)), reusable musicology skill, CI & GitHub Pages workflows, developer governance.
- [x] **`v0.2.0` — Core Player & Multi-Instrument Engine:** Vite + React + TypeScript scaffold, dual Bansuri SVG (w/ half-holes), Piano/Recorder/Guitar views, `Tone.js` Bansuri playback, live GitHub Pages deploy.
- [ ] **`v0.3.0` — Studio Mixer & Live Mic Tuner:** Tanpura drone, Sitar, Tabla taals, A-B loop, `pitchy` live tuner & "Detect My Flute Scale" wizard.
- [ ] **`v0.4.0` — Browser Transcription, Play-Along & Note Editor:** Client-side `@spotify/basic-pitch` Worker, Play-Along audio time-stretching, inline Note Editor, IndexedDB library.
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
