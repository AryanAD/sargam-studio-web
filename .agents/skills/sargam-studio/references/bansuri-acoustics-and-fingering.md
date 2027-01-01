# Bansuri Acoustics, Fingering & Notation Reference

## 1. Hindustani Scale Naming & Physical Flute Lengths

In North Indian (Hindustani) bansuri nomenclature, a flute's **scale name** is defined by the pitch produced when the **top 3 finger holes (`L1, L2, L3`) are closed** (which is **Madhya `Sa`**).

Beginners frequently confuse their flute scale because a small 10-inch soprano flute sounds an octave higher than a 25-inch bass flute, or because a generic tuner reads a 6-closed note instead of a 3-closed note.

| Flute Scale (3-Closed `Sa`) | Register | Approx. Length | `Sa` Pitch (MIDI) | Notes |
| :--- | :--- | :---: | :---: | :--- |
| **High D** | Soprano / Treble | ~10–11 in | `D6` (86) | Compact pocket flute; tight finger spacing, delicate breath. |
| **High C** | Soprano / Treble | ~11.5–12 in | `C6` (84) | Bright treble register; agile for fast folk melodies. |
| **G Medium / Soprano** | Medium-High | ~13–14 in | `G5` (79) | Small/medium flute; one octave above G Base. |
| **D Medium** | Medium | ~17 in | `D5` (74) | Balanced medium register. |
| **C Natural (Medium)** | Standard Beginner | ~19 in | `C5` (72) | Most widely recommended standard beginner bansuri. |
| **G Base** | Bass | ~25–26 in | `G4` (67) | Deep, meditative tone; wider finger stretch. |
| **E Base** | Concert Bass | ~29–30 in | `E4` (64) | Classic concert Hindustani bansuri. |
| **D Base** | Low Bass | ~33–34 in | `D4` (62) | Very deep register; wide finger span. |

### "Detect My Flute Scale" Mic Calibration Protocol
1. Prompt the user: *"Cover the top 3 holes (`L1, L2, L3`) with your left hand, leave the bottom 3 holes open, and blow a steady gentle note for 2 seconds."*
2. Capture live pitch frames using `pitchy` (MPM) with `clarity >= 0.92` and stability check (std-dev `< 20 cents` over ~400 ms).
3. Quantize the median frequency `f` to nearest MIDI note: `saMidi = Math.round(69 + 12 * Math.log2(f / 440))`.
4. Map `saMidi` to the nearest standard bansuri profile (e.g., `G5` → G Soprano, `D6` → High D, `C5` → C Natural, `G4` → G Base) and display both the detected pitch (`Hz`, Western note) and recommended flute profile.

---

## 2. Dual 6-Hole Bansuri Fingering Matrices

Holes are ordered from the blowing hole outward: **`[L1, L2, L3, R1, R2, R3]`**.
- `1` = **Closed** (filled circle `●`)
- `0.5` = **Half-Hole** (partially uncovered ~15–25% by sliding/rolling the finger pad `◐`)
- `0` = **Open** (hollow circle `○`)

### Mode A: Standard Hindustani (`3 Holes Closed = Sa`)
Used by Hindustani teachers, classical notation, and most YouTube tutorials. Supports 2.5 octaves (`Mandra Pa` through `Taar Pa`).

| Swara Key | Devanagari | English | Semitones from `Sa` | `[L1, L2, L3, R1, R2, R3]` | Breath Pressure |
| :---: | :---: | :---: | :---: | :---: | :--- |
| `.P` | `.प` | `.P` | `-5` | `[1, 1, 1, 1, 1, 1]` | `Soft` (Mandra) |
| `.d` | `.ध॒` | `.d` | `-4` | `[1, 1, 1, 1, 1, 0.5]` | `Soft` (Mandra) |
| `.D` | `.ध` | `.D` | `-3` | `[1, 1, 1, 1, 1, 0]` | `Soft` (Mandra) |
| `.n` | `.नि॒` | `.n` | `-2` | `[1, 1, 1, 1, 0.5, 0]` | `Soft` (Mandra) |
| `.N` | `.नि` | `.N` | `-1` | `[1, 1, 1, 1, 0, 0]` | `Soft` (Mandra) |
| `S` | `सा` | `S` | `0` | `[1, 1, 1, 0, 0, 0]` | `Steady` (Madhya) |
| `r` | `रे॒` | `r` | `+1` | `[1, 1, 0.5, 0, 0, 0]` | `Steady` (Madhya) |
| `R` | `रे` | `R` | `+2` | `[1, 1, 0, 0, 0, 0]` | `Steady` (Madhya) |
| `g` | `ग॒` | `g` | `+3` | `[1, 0.5, 0, 0, 0, 0]` | `Steady` (Madhya) |
| `G` | `ग` | `G` | `+4` | `[1, 0, 0, 0, 0, 0]` | `Steady` (Madhya) |
| `m` | `म` | `m` | `+5` | `[0.5, 0, 0, 0, 0, 0]` | `Light` (Madhya) |
| `M` | `म॑` | `M` | `+6` | `[0, 0, 0, 0, 0, 0]` | `Light` (Madhya) |
| `P` | `प` | `P` | `+7` | `[1, 1, 1, 1, 1, 1]` | `Focused` (Madhya; alt `[0,1,1,1,1,1]`) |
| `d` | `ध॒` | `d` | `+8` | `[1, 1, 1, 1, 1, 0.5]` | `Focused` (Madhya) |
| `D` | `ध` | `D` | `+9` | `[1, 1, 1, 1, 1, 0]` | `Focused` (Madhya) |
| `n` | `नि॒` | `n` | `+10` | `[1, 1, 1, 1, 0.5, 0]` | `Focused` (Madhya) |
| `N` | `नि` | `N` | `+11` | `[1, 1, 1, 1, 0, 0]` | `Focused` (Madhya) |
| `S'` | `सा̇` | `S'` | `+12` | `[1, 1, 1, 0, 0, 0]` | `Faster` (Taar) |
| `r'` | `रे॒̇` | `r'` | `+13` | `[1, 1, 0.5, 0, 0, 0]` | `Faster` (Taar) |
| `R'` | `रे̇` | `R'` | `+14` | `[1, 1, 0, 0, 0, 0]` | `Faster` (Taar) |
| `g'` | `ग॒̇` | `g'` | `+15` | `[1, 0.5, 0, 0, 0, 0]` | `Faster` (Taar) |
| `G'` | `ग̇` | `G'` | `+16` | `[1, 0, 0, 0, 0, 0]` | `Faster` (Taar) |
| `m'` | `म̇` | `m'` | `+17` | `[0.5, 0, 0, 0, 0, 0]` | `Faster` (Taar) |
| `M'` | `म̇॑` | `M'` | `+18` | `[0, 0, 0, 0, 0, 0]` | `Faster` (Taar) |
| `P'` | `प̇` | `P'` | `+19` | `[1, 1, 1, 1, 1, 1]` | `Faster` (Taar) |

### Mode B: Beginner Zero-Half-Hole (`6 Holes Closed = Sa` / Pa-as-Sa)
Treats all 6 holes closed as `Sa` (e.g., playing D major on a G bansuri, or G major on a C bansuri). The entire major scale (`Bilawal Thaat`) uses **zero half-holes**!

| Swara Key | Devanagari | English | Semitones from `6-Closed Sa` | `[L1, L2, L3, R1, R2, R3]` | Breath Pressure |
| :---: | :---: | :---: | :---: | :---: | :--- |
| `S` | `सा` | `S` | `0` | `[1, 1, 1, 1, 1, 1]` | `Soft` |
| `r` | `रे॒` | `r` | `+1` | `[1, 1, 1, 1, 1, 0.5]` | `Soft` |
| `R` | `रे` | `R` | `+2` | `[1, 1, 1, 1, 1, 0]` | `Soft` |
| `g` | `ग॒` | `g` | `+3` | `[1, 1, 1, 1, 0.5, 0]` | `Soft` |
| `G` | `ग` | `G` | `+4` | `[1, 1, 1, 1, 0, 0]` | `Soft` |
| `m` | `म` | `m` | `+5` | `[1, 1, 1, 0, 0, 0]` | `Steady` |
| `M` | `म॑` | `M` | `+6` | `[1, 1, 0.5, 0, 0, 0]` | `Steady` |
| `P` | `प` | `P` | `+7` | `[1, 1, 0, 0, 0, 0]` | `Steady` |
| `d` | `ध॒` | `d` | `+8` | `[1, 0.5, 0, 0, 0, 0]` | `Steady` |
| `D` | `ध` | `D` | `+9` | `[1, 0, 0, 0, 0, 0]` | `Steady` |
| `n` | `नि॒` | `n` | `+10` | `[0.5, 0, 0, 0, 0, 0]` | `Light` |
| `N` | `नि` | `N` | `+11` | `[0, 0, 0, 0, 0, 0]` | `Light` |
| `S'` | `सा̇` | `S'` | `+12` | `[1, 1, 1, 1, 1, 1]` | `Faster` (Overblown) |
| `R'` | `रे̇` | `R'` | `+14` | `[1, 1, 1, 1, 1, 0]` | `Faster` |
| `G'` | `ग̇` | `G'` | `+16` | `[1, 1, 1, 1, 0, 0]` | `Faster` |
| `m'` | `म̇` | `m'` | `+17` | `[1, 1, 1, 0, 0, 0]` | `Faster` |
| `P'` | `प̇` | `P'` | `+19` | `[1, 1, 0, 0, 0, 0]` | `Faster` |

---

## 3. Auto-Transposition Algorithm

When a user owns a physical flute with tonic `fluteSaMidi` (for Mode A, 3-closed pitch; for Mode B, `fluteSaMidi - 5` i.e. 6-closed pitch) and loads a song whose detected tonic is `songTonicMidi`:

1. Compute relative semitone offset of every note from the song's tonic:
   `rel = note.midi - songTonicMidi`
2. Clamp/fold `rel` into the flute's playable range (`[-5, +19]` in Mode A; `[0, +23]` in Mode B) by adding/subtracting `12` only if a note falls outside physical flute bounds.
3. Map `rel` directly to its `SwaraKey` and fingering array `[h0..h5]`.
4. Compute playback pitch:
   - **Auto-Transpose ON (Play on My Flute):** `playbackMidi = activeFluteTonicMidi + rel`, `playbackFreq = 440 * 2 ** ((playbackMidi - 69) / 12)`. Also pitch-shift the Tanpura drone and optional Play-Along audio by `deltaSemitones = activeFluteTonicMidi - songTonicMidi` (wrapped to `[-6, +6]` for natural-sounding audio time-stretch/pitch-shift).
   - **Original Key Mode:** `playbackMidi = note.midi` (fingering still shows relative sargam for learning).

---

## 4. Notation & SVG Rendering Conventions

- **Devanagari:** Shuddha (`सा रे ग म प ध नि`), Komal underline (`रे॒ ग॒ ध॒ नि॒`), Tivra (`म॑`), Mandra prefix dot (`.प .ध .नि`), Taar dot above (`सा̇ रे̇ ग̇`).
- **English (Bhatkhande):** Shuddha uppercase (`S R G P D N`), Shuddha Ma lowercase (`m`), Tivra Ma uppercase (`M`), Komal lowercase (`r g d n`), Mandra prefix `.` (`.P`), Taar suffix `'` (`S'`).
- **Western Toggle:** Scientific pitch (`D4`, `F#4`, `A4`) displayed cleanly alongside or instead of sargam.
- **SVG Half-Hole Rendering (`0.5`):**
  - Never render a half-hole as gray or ambiguous opacity.
  - Use an SVG `<clipPath>` or explicit `<path>` filling the **left semicircle** (`d="M cx (cy-r) A r r 0 0 0 cx (cy+r) Z"`) with solid ink (`var(--on-surface)`), leaving the right half hollow inside the full circle outline. Add a subtle tooltip/legend: `● Closed · ◐ Half-hole (15–25% vent) · ○ Open`.
