# Sargam Studio Web

> An interactive, 100% browser-native **Indian Sargam (`सा रे ग म प ध नि`) & Bansuri practice studio** — featuring live SVG fingering diagrams with half-holes, Web Audio Indian classical accompaniment, live microphone pitch feedback, and client-side audio-to-sargam transcription.

**Live Demo (GitHub Pages):** [https://aryanad.github.io/sargam-studio-web/](https://aryanad.github.io/sargam-studio-web/)

---

## Core Features

- **Dual Bansuri Fingering Engine:** Supports both **Standard Hindustani (`3 holes closed = Sa`)** and **Beginner Zero-Half-Hole (`6 holes closed = Sa`)** with crisp SVG half-hole (`◐`) indicators, breath-pressure cues, and **Auto-Transpose** to any physical flute scale.
- **"Detect My Flute Scale" Mic Wizard:** Cover the top 3 holes, blow gently for 2 seconds, and let the live pitch detector identify your exact flute scale automatically.
- **Real Sampled Acoustic Instruments & Classical Accompaniment (`Tone.js`):**
  - Real `Tone.Sampler` acoustic libraries for **Bansuri** (Concert Flute with warm offline fallback and *meend* glides), **Salamander Concert Grand Piano**, **Acoustic Nylon Guitar**, and **Wooden Baroque Recorder** — with Piano, Recorder, and Guitar automatically playing in the song's true key while Bansuri supports Auto-Transpose to any physical flute scale
  - Seamless dual-player crossfading **Acoustic Tanpura** drone (`Pa-Sa`, `Ma-Sa`, `Ni-Sa`) auto-tuned to any active `Sa` (FFT-calibrated MIT acoustic recording)
  - Transport-synced **Acoustic Tabla** (`Teentaal`, `Keherwa`, `Dadra`, `Rupak`) using real MIT-licensed bol recordings (`oormicreations/naad`) plus a crisp wooden-click `4/4` Metronome
  - Pitch-invariant BPM tempo slider
- **Pluggable Multi-Instrument Visualizers:** Switch seamlessly between **Bansuri**, **Piano**, **Baroque Recorder**, and **Guitar** views driven by the same relative Sargam notation (Devanagari, English Bhatkhande, or Western pitch).
- **One-Click Song-to-Sargam (Vercel Serverless AI + 7-Min Offline DSP Fallback):** Type any song name, paste a YouTube or Spotify link, upload a full-length `.mp3`/`.wav`/`.m4a`/`.flac`/`.ogg` file, or hum/sing into your microphone. When deployed on Vercel Free Tier with one hidden server-side `GEMINI_API_KEY`, users get instant multi-section Sargam charts with zero API key prompts; when hosted statically or offline, audio upload & humming seamlessly fall back to the built-in 7-minute pure TypeScript polyphonic DSP engine.
- **Practice Workflow & 1-Tap Mobile PDF Download:** Real-time microphone Swara Tuner & 3-hole **"Detect My Flute Scale"** wizard (`pitchy`), offline **IndexedDB Song Library** & custom flute persistence, JSON import/export, and true **1-tap Mobile & Desktop PDF Chart Download** (`jsPDF` + high-DPI Canvas with crisp Devanagari & half-holes — no printer redirect).

---

## The 3-Repo Sargam Studio Ecosystem

| Repo | Platform | Status |
| :--- | :--- | :---: |
| **[sargam-studio-web](https://github.com/AryanAD/sargam-studio-web)** *(this repo)* | Public Web App / PWA (Vercel Free Tier / GitHub Pages) | **Active (`v0.5.0`)** |
| `sargam-studio-mobile` | Mobile App (iOS & Android reusing core music/audio modules) | Planned |
| `sargam-studio-desktop` | Downloadable Desktop App (with optional local GPU stem separation) | Planned |

---

## Engineering Roadmap

- [x] **`v0.1.0` — Architecture & Repository Foundation:** System architecture ([docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md)), reusable musicology skill, CI & GitHub Pages workflows, developer governance.
- [x] **`v0.2.0` — Core Player & Multi-Instrument Engine:** Vite + React + TypeScript scaffold, dual Bansuri SVG (w/ half-holes), Piano/Recorder/Guitar views, `Tone.js` Bansuri playback, live GitHub Pages deploy.
- [x] **`v0.3.0` — Real Instruments, Flute Detector, Transcriber & Mobile PDF:** 4 distinct instrument voices (Bansuri/Piano/Recorder/Guitar + true-key playback), Tanpura drone & Tabla taals, `pitchy` live Swara Tuner & "Detect My Flute Scale" wizard, Upload/Record/Link-to-Sargam + BYOK Gemini, IndexedDB library, and 1-tap `jsPDF` Canvas Mobile PDF download.
- [x] **`v0.4.0` — Real Acoustic Instruments & Zero-API Polyphonic DSP:** Real MIT-licensed acoustic Tabla & crossfading Tanpura samples (`oormicreations/naad`), `Tone.Sampler` Salamander Piano / Nylon Guitar / Recorder / Concert Flute, 6-stage pure TypeScript polyphonic DSP (Mid-Side + STFT HPSS + Salience + Viterbi DP + 5-Thaat), desktop Tab Audio Capture & direct audio URL analysis with zero API keys.
- [x] **`v0.5.0` — One-Click Song-to-Sargam & Vercel Free Tier Proxy:** Hidden Vercel serverless Gemini API (`/api/health`, `/api/transcribe`) with per-IP rate limiting & server-side YouTube/Spotify oEmbed lookup, full-song audio upload with 8 kHz mono WAV compression + 7-min offline DSP fallback, removal of 1-minute Tab Capture, simplified 2-tab `AddSongModal`, and 100/100 passing tests.
- [ ] **`v0.6.0` — Inline Note Editor, A-B Looping & Play-Along:** Inline Note Editor, A-B phrase looping, 4-beat count-in, Sitar voice, and Play-Along time-stretched audio sync.
- [ ] **`v1.0.0` — Public Launch:** Full PWA offline polish, printable PDF charts, accessibility audit, and test suite.

---

## 3-Step Free Vercel Deploy (Enables Instant Song & Link AI)

Want instant Song Name, YouTube/Spotify link, and AI audio transcription with **zero API keys ever shown to end users**? Deploy free on Vercel in 60 seconds:

1. **Import `AryanAD/sargam-studio-web`** at [vercel.com/new](https://vercel.com/new) (Vercel auto-detects `vercel.json` + Vite + `/api/*` serverless functions).
2. **Add 1 free `GEMINI_API_KEY`** under **Project Settings → Environment Variables** (get a free key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey) — it stays strictly hidden on the Vercel server and is protected by built-in per-IP rate limiting).
3. **Click Deploy!** Your live app immediately unlocks one-click **Song Name or Link → Sargam** and **AI Audio Transcription** for every visitor.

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

## License & Audio Attribution

Released under the [MIT License](./LICENSE).

Bundled acoustic Tabla bol and Tanpura drone samples (`public/audio/`) are transcoded from [oormicreations/naad](https://github.com/oormicreations/naad) under the MIT License (see [public/audio/LICENSE-NAAD.txt](./public/audio/LICENSE-NAAD.txt)).
