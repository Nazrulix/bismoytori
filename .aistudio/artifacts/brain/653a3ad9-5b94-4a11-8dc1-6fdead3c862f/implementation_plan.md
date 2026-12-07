# Bismoytori Voice Studio — Voice Synthesis, Direct Audio Editing & Mastering

Transform the voice studio into **Bismoytori**, adding pronouncer age control (`10–65` years in 5-year steps), reference voice upload and microphone recording, **direct editing of user-provided voice audio** (trim, fades, gain/normalize, pitch shift, `0.01×` speed, and 6-band EQ), multimodal reference similarity scoring with actionable EQ tips, and mastered MP3 export.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> Revised to incorporate direct editing of any voice audio you upload or record, alongside all four confirmed clarification choices.

- **Confirmed — Reference Voice Input**: Support both **audio file upload** (MP3, WAV, M4A, WebM, OGG) and **in-browser microphone recording** with live timer and preview playback.
- **Added — Edit Provided Voice Audio**: Any uploaded or recorded voice sample includes a one-click **Edit This Audio** option that loads it directly into the mastering deck with non-destructive **Trim In / Trim Out**, **Fade In / Fade Out**, **Gain & Peak Normalize**, **Pitch Shift**, **`0.01×` Speed**, and **6-Band Vocal EQ**—with options to **Download Edited MP3**, **Save Edited Take**, or **Use Cleaned Clip as Reference**.
- **Confirmed — Equalizer Layout**: **6-band vocal EQ** (`60 Hz` Sub, `160 Hz` Bass, `400 Hz` Warmth, `1.2 kHz` Presence, `4 kHz` Clarity, `10 kHz` Air; `-12 dB` to `+12 dB`) with studio presets and instant A/B bypass.
- **Confirmed — Pronouncer Age Control**: **Age slider from 10 to 65 years in 5-year increments** (`10, 15, 20, ..., 65`), integrated into persona direction and reference matching.
- **Confirmed — Reference Match Report**: Displays **overall match percentage**, **4-dimension vocal breakdown** (Timbre, Age, Pacing, Tone/Warmth), and **concrete EQ & speed adjustment tips** with one-click apply.
- **Default — Speed & Export**: `0.50×`–`2.00×` speed in `0.01×` increments (`1.00`, `1.01`, `1.02`, …) with pitch preservation during playback/rendering, exporting finalized audio as **`192 kbps` MP3** (with optional raw WAV download).

---

## 1. Overview & Core Concept

- **What It Does**: **Bismoytori** is a unified voice creation and audio editing studio. Users can either **generate new voices** (choosing script, pronouncer age from `10` to `65` in 5-year steps, and optionally matching an uploaded/recorded reference sample) OR **directly edit the voice audio they provide** (trimming silence, adjusting gain/fades/pitch, dialing in `0.01×` speed, and sculpting tone with a 6-band vocal EQ). Before exporting to MP3, users can check how closely their finalized audio matches their original reference sample and apply guided EQ/speed refinements.
- **Target Audience / Persona**: Creators, narrators, podcasters, and brand producers shaping a signature **Bismoytori** voice—whether polishing their own recorded voice or directing and matching a newly synthesized voice.
- **Key Value**: Eliminates bouncing between separate TTS tools and desktop audio editors—upload, record, edit, generate, compare similarity, and export broadcast-ready MP3s in one cohesive console.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Branding & Workspace Entry**:
   - Top bar displays the clean **Bismoytori** wordmark on the left, concise single-line navigation links (`Voice Studio`, `Dialogue`, `Audio Editor`, `Takes`), and a single primary `Generate Voice` action on the right.
   - Default script opens preloaded with `"Bismoytori"` plus quick presets (`Bismoytori`, `বিস্ময়তরী`, Phonetic Drop, Brand Intro, Bengali Welcome).
2. **Provide a Reference Voice (Upload or Record) — Match OR Edit Directly**:
   - In the **Reference Voice Sample** panel, users drop/browse an audio file or record directly via microphone (with live elapsed counter and preview playback).
   - Once loaded, two clear actions appear on the sample:
     - **Edit This Audio**: Immediately loads the provided voice into the **Waveform Deck & Audio Editor** so the user can trim, fade, normalize/gain-adjust, pitch-shift, change speed in `0.01×` steps, apply the 6-band EQ, save the edited version to the Take Archive, replace the reference with the cleaned trim, or download directly as an MP3.
     - **Analyze & Match Sample**: Extracts the reference speaker's estimated age (snapped to the nearest 5-year step in `10–65`), vocal timbre, pacing, delivery style, and starting EQ balance—syncing the studio controls for voice synthesis while keeping everything editable.
3. **Direct Audio Editing Controls (Works on Provided Audio & Synthesized Takes)**:
   - **Waveform Trim Region**: Interactive Trim Start (`In`) and Trim End (`Out`) range controls right beneath/over the waveform with exact `tabular-nums` timecodes (`00:00.0`) and a visual shaded selection window showing the kept audio segment.
   - **Fade, Gain & Pitch Strip**:
     - **Gain** (`-12 dB` to `+12 dB`) + one-click **Normalize** button (peaks audio cleanly to `-1 dBFS`).
     - **Fade In / Fade Out** (`0.0s` to `2.0s` in `0.1s` steps) to remove abrupt starts/clicks.
     - **Pitch Shift** (`-6.0` to `+6.0` semitones in `0.5 st` steps) for subtle vocal timbre/register sculpting on provided audio or generated takes, plus **Reset Edits**.
   - **Apply to Reference / Save Edited Take**: Users editing their provided sample can click **Save as Take** (preserving both original and edited versions in the archive) or **Apply Trim/EQ to Reference** to clean their sample before voice matching.
4. **Pronouncer Age & Script Generation**:
   - **Pronouncer Age Slider** (`10` to `65` years, `step = 5`) with labeled age ticks and vocal maturity indicator (*Child/Youth*, *Teen*, *Young Adult*, *Adult*, *Mature*, *Senior*).
   - Synthesizes single-speaker or dual-speaker dialogue takes incorporating age, persona style, and reference-matched characteristics.
5. **Live Mastering: `0.01×` Speed & 6-Band Vocal EQ**:
   - **Precision Speed Control**: `−0.01` and `+0.01` step buttons, direct numeric input (`1.00`, `1.01`, `1.02`, …), reset to `1.00×`, and fine slider (`0.50×`–`2.00×`), audible immediately during playback.
   - **6-Band Vocal Equalizer**: Six vertical faders (`60 Hz`, `160 Hz`, `400 Hz`, `1.2 kHz`, `4 kHz`, `10 kHz`; `-12 dB` to `+12 dB`), live frequency-response curve, EQ Bypass toggle, Reset Flat button, and presets (*Flat*, *Broadcast Warmth*, *Crisp Presence*, *Deep Cinematic*, *Telephone/Lo-Fi*, *Air & Clarity*).
6. **Reference Match Check & Mastered MP3 Export**:
   - Clicking **Check Voice Match** renders the active audio *with* all current edits (trim, gain, fades, pitch, `0.01×` speed, and 6-band EQ) baked in, compares it against the initial reference sample, and displays **Overall Match %**, **4-dimension vocal breakdown** (Timbre, Age, Pacing, Tone/Warmth), and **concrete EQ & speed tips** with a one-click **Apply Suggested EQ & Speed** button.
   - Clicking **Download MP3** renders the complete mastering chain offline and downloads a `192 kbps` `.mp3` file (`bismoytori-<slug>.mp3`).

### Visual Identity & Theme

- **Aesthetic Direction**: Refined dark acoustic mastering console—flat single-elevation surfaces, crisp 1px hairline borders, generous spacing, zero decorative clutter.
- **Color Palette & Mood (60-30-10 Discipline)**:
  - Dominant canvas (60%): Obsidian `#0C0E12` (`--background`)
  - Structural panels & hairline dividers (30%): Slate `#14171F`, recessed well `#0E1117`, borders `#232836`, muted metadata `#9AA3B2`
  - High-intent accent (10%): Warm studio amber `#E59A3C` / `#F0AD54` strictly for primary CTAs, active waveform trim/playhead, active EQ curve, and selected fader thumbs; semantic green/amber/crimson paired with text labels for match diagnostics and errors.
- **Typography & Hierarchy**:
  - Display & headings: `Plus Jakarta Sans` (SemiBold/Bold, `text-wrap: balance`)
  - Body & scripts: `DM Sans` (clean English & Bengali readability)
  - Readouts (`0.01×` speed, `10–65` age ticks, Trim In/Out timecodes, Gain/Pitch/EQ dB, Hz labels, Match %): `JetBrains Mono` with strict `tabular-nums`.
- **Component Styling & Layout**:
  - Desktop 1440px baseline two-column workspace: left primary mastering column (Waveform & Trim Deck -> Audio Editor Strip + 6-Band EQ & `0.01×` Speed Rack -> Script/Age/Persona or Dialogue Composer), right column (Reference Voice Sample with *Edit This Audio* & *Analyze* -> Reference Match Inspector -> Voice Cast -> Take Archive).
  - Unboxed metadata separated by `·` (zero pill capsules), zero nested card-within-card framing, and single-line controls (`whitespace-nowrap`).

### Interactive Feedback & Motion

- Sub-200ms transitions (`transform`/`opacity`) on faders, trim handles, preset switches, and bypass toggles.
- Clear active-source indicator showing whether the mastering deck is currently editing **Uploaded/Recorded Audio** or a **Synthesized Take**, with instant one-click switching between them.
- Explicit loading states for reference analysis, synthesis, match evaluation, and MP3 encoding, plus clear error banners with recovery actions.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Unified Non-Destructive Mastering Engine for Both Provided Audio & Synthesized Takes**
  - *Chosen Approach*: Treat an uploaded/recorded voice sample as a first-class editable audio source inside the same non-destructive Web Audio mastering chain (Trim -> Gain/Normalize -> Fade In/Out -> Pitch Shift -> `0.01×` Speed -> 6-Band `BiquadFilterNode` EQ).
  - *Why*: Users get full real-time editing on their own voice immediately, can non-destructively revert or tweak any parameter without degrading audio quality, and export MP3s through one unified pipeline.
  - *Alternatives Considered*: Destructive re-encoding after every edit step (causes generation loss and slow UI) or a separate stripped-down modal editor (fragments the EQ/speed workflow).

- **Decision 2 — Real-Time Web Audio Preview + Exact Offline Rendering for Match Check & MP3 Export**
  - *Chosen Approach*: Preview Gain, Trim bounds, `0.01×` Speed, and 6-Band EQ live in the browser via Web Audio (`GainNode` + 6 `BiquadFilterNode`s), and run the exact same DSP chain (including overlap-add WSOLA time-stretch/pitch processing and smooth fade envelopes) in an offline rendering pass whenever the user saves an edited take, runs **Check Voice Match**, or clicks **Download MP3**.
  - *Why*: Guarantees what the user hears matches the exported MP3 and ensures the similarity check accurately scores the user's real edits.
  - *Alternatives Considered*: Server-side FFmpeg transcoding on every slider drag (too slow for real-time audio editing and adds native binary risk).

- **Decision 3 — Multimodal Audio Analysis & Similarity Comparison**
  - *Chosen Approach*: Use server-side Gemini multimodal audio understanding (`gemini-4-hydrogen` with structured JSON `responseSchema`) to profile reference voice samples and score finalized post-edit/post-EQ audio directly against the original reference sample with concrete 6-band EQ & speed tips.
  - *Why*: Delivers accurate voice profiling (age, timbre, cadence) and actionable EQ recommendations without external voice-cloning dependencies or browser-exposed keys.
  - *Alternatives Considered*: Simple FFT magnitude comparison alone (misses perceived age, cadence, warmth, and natural vocal guidance).

- **Decision 4 — Pure-JS Client-Side MP3 Encoding (`192 kbps`)**
  - *Chosen Approach*: Encode the offline-rendered PCM output directly to `audio/mpeg` MP3 (`192 kbps`) in the browser using a pure-JS LAME encoder.
  - *Why*: Fast, portable, works offline with zero server binary dependencies, and preserves all trim, fade, gain, pitch, speed, and 6-band EQ edits.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                      Bismoytori Voice Studio (Client)                      │
├────────────────────────────────────────────────────────────────────────────┤
│ Top Bar [ Bismoytori | Studio · Dialogue · Audio Editor · Takes | Generate ]│
├─────────────────────────────────────┬──────────────────────────────────────┤
│        Primary Mastering Column     │       Voice Matching & Archive       │
│  ┌───────────────────────────────┐  │  ┌────────────────────────────────┐  │
│  │ Waveform & Trim Deck          │  │  │ Reference Voice Sample Panel   │  │
│  │ • Canvas waveform + scrub     │  │  │ • File Upload / Mic Recorder   │  │
│  │ • Visual Trim In / Trim Out   │  │  │ • [Edit This Audio] button ────┼──┼─┐
│  │ • 0.01× Speed (− / + / input) │  │  │ • [Analyze & Match] + Profile  │  │ │
│  │ • Download MP3 / Save Take    │  │  └───────────────┬────────────────┘  │ │
│  └───────────────▲───────────────┘  │                  │                   │ │
│                  │ Active Source    │  ┌───────────────▼────────────────┐  │ │
│  ┌───────────────┴───────────────┐  │  │ Reference Match Inspector      │  │ │
│  │ Direct Audio Edit & 6-Band EQ │  │  │ • Overall Match % + 4 metrics  │  │ │
│  │ • Trim In/Out, Fade In/Out    │  │  │ • Actionable EQ & Speed Tips   │  │ │
│  │ • Gain/Normalize, Pitch Shift │  │  │ • One-click Apply Suggestions  │  │ │
│  │ • 60/160/400/1.2k/4k/10k Hz   │  │  └────────────────────────────────┘  │ │
│  │ • Live EQ Curve + Presets/A-B │  │                                      │ │
│  └───────────────────────────────┘  │  ┌────────────────────────────────┐  │ │
│  ┌───────────────────────────────┐  │  │ Voice Cast (5 Timbres + Quick  │  │ │
│  │ Script, Age & Persona Panel   │  │  │ Audition) & Session Take List  │  │ │
│  │ • Bismoytori presets & cues   │  │  │ (Synthesized & Edited Clips)   │  │ │
│  │ • Pronouncer Age (10–65, +5)  │  │  └────────────────────────────────┘  │ │
│  │ • Persona style / Dialogue    │  │                                      │ │
│  └───────────────────────────────┘  │                                      │ │
└──────────────────┬──────────────────┴──────────────────┬───────────────────┘ │
                   │ Loads Provided Audio Directly ◄─────┘                     │
                   │                                                           │
                   ▼ Offline & Live Audio Engine         ▼ HTTPS JSON API
┌─────────────────────────────────────┐ ┌────────────────────────────────────┐
│  Browser Audio & DSP Engine         │ │  Express Server (Port 3000)        │
│  • Live Gain + 6 Biquads + TrimLoop │ │  • POST /api/voice/synthesize      │
│  • Offline Trim/Fade/Gain/Pitch/EQ  │ │    (gemini-3.8-flash-tts / lite)   │
│  • WSOLA 0.01× Speed Time-Stretch   │ │  • POST /api/voice/analyze-ref     │
│  • Pure-JS LAME MP3 Encoder (192k)  │ │    (gemini-4-hydrogen multimodal)  │
│  • MediaRecorder (Mic Capture)      │ │  • POST /api/voice/compare-match   │
└─────────────────────────────────────┘ │    (gemini-4-hydrogen multimodal)  │
                                        └────────────────────────────────────┘
```

### Data Model & State

- **Active Audio Source (`activeAudio`)**: Either a synthesized `VoiceTake`, a saved edited clip, or the user's directly loaded `ReferenceSample` (`sourceType: "synthesized" | "provided" | "edited"`), all sharing a unified decoded audio buffer, waveform peaks, and duration.
- **Studio Composition State**: Mode (`single` | `dialogue`), engine (`gemini-3.8-flash-tts` | `gemini-3.8-flash-lite-tts`), script text, selected voice timbre, **pronouncerAge** (`10..65`, step `5`, default `30`), custom persona style direction, and dual-speaker configuration.
- **Direct Audio Editing & Mastering State**:
  - `trimStartSec` & `trimEndSec`: non-destructive selection bounds clamped within `[0, durationSec]`.
  - `fadeInSec` & `fadeOutSec`: `0.0s` to `2.0s` smooth gain ramps.
  - `gainDb`: `-12.0` to `+12.0 dB` (plus calculated peak-normalize helper).
  - `pitchSemitones`: `-6.0` to `+6.0` in `0.5` semitone steps.
  - `playbackSpeed`: `0.50` to `2.00` in exact `0.01` increments (`1.00`, `1.01`, `1.02`, …).
  - `eqBands`: 6 gains (`-12` to `+12 dB`) at `60 Hz`, `160 Hz`, `400 Hz`, `1200 Hz`, `4000 Hz`, `10000 Hz`, plus `eqBypassed` flag and active preset ID.
- **Reference Voice & Match State**: Original uploaded/recorded reference audio (`blobUrl`, `base64`, `mimeType`, `durationSec`, `peaks`), extracted `ReferenceProfile`, and `MatchReport` (`overallMatchPercent`, `timbre`, `age`, `pacing`, `warmth`, comparison summary, and structured EQ/speed adjustment suggestions).

### Interactive Component & State Mapping

- **Reference Voice Panel -> Edit This Audio**: Uploading a file or stopping a mic recording decodes its waveform and exposes **Edit This Audio** (loads the clip directly into the Mastering Deck & Audio Editor with trim bounds initialized to `0..duration`, ready for immediate EQ, speed, trim, gain, fade, pitch editing, and MP3 download) alongside **Analyze & Match Sample**.
- **Waveform & Trim Deck**: Clicking waveform seeks within `[trimStartSec, trimEndSec]`; playback automatically respects Trim In/Out bounds and applies live Gain, `0.01×` Speed, and 6-Band EQ; **Save Edited Take** renders the edits into a new archive entry; **Apply to Reference** updates the cleaned reference clip for matching.
- **Direct Audio Editor Controls**: Sliders/steppers for Trim In/Out, Fade In/Out, Gain, Normalize, and Pitch Shift update mastering state in real time; **Reset Edits** restores full clip bounds, `0 dB` gain, `0s` fades, `0 st` pitch, `1.00×` speed, and flat EQ.
- **Pronouncer Age Slider (`10–65`, step `5`)**: Updates age state and injects explicit age/vocal-maturity instructions into voice synthesis prompts.
- **Precision Speed (`0.01×`) & 6-Band EQ Console**: `−0.01`/`+0.01` buttons, direct numeric input, band faders, presets, and Bypass toggle update live Web Audio nodes smoothly (`setTargetAtTime`) without clicks and mark any prior match score as stale until re-checked.
- **Reference Match Inspector**: Clicking **Check Voice Match** renders the currently active edited/mastered audio offline, submits both reference and finalized audio to `/api/voice/compare-match`, and displays the score, 4-part breakdown, and one-click **Apply Suggested EQ & Speed**.
- **Final MP3 Download**: Clicking **Download MP3** executes the offline mastering render (Trim + Gain + Fades + Pitch + `0.01×` Speed + 6-Band EQ) and encodes the PCM signal to a `192 kbps` `.mp3` download.

### Key Sequences & Integrations

1. **Direct Audio Edit Flow (User-Provided Voice)**: User uploads file or records mic -> Clicks **Edit This Audio** -> Adjusts Trim, Fades, Gain/Normalize, Pitch, `0.01×` Speed, and 6-Band EQ with live playback -> Clicks **Download MP3** (or **Save as Take** / **Apply to Reference**).
2. **Reference Analysis & Age-Guided Synthesis Flow**: User clicks **Analyze & Match Sample** -> `POST /api/voice/analyze-reference` (`gemini-4-hydrogen` multimodal + JSON `responseSchema`) -> Populates Pronouncer Age (`10–65` step `5`), matched voice, persona direction, and optional starting EQ -> User generates take via `POST /api/voice/synthesize` (`gemini-3.8-flash-tts` / `lite`, `apiVersion: "v1beta"`).
3. **Post-Mastering Similarity Check Flow**: User clicks **Check Voice Match** -> Client renders offline mastered WAV reflecting current edits, `0.01×` speed, and 6-band EQ -> `POST /api/voice/compare-match` with `[referenceAudio, masteredOutputAudio]` -> `gemini-4-hydrogen` returns match percentage, 4 vocal metrics, and structured EQ/speed tips -> User clicks **Apply Suggested EQ & Speed** or downloads finalized MP3.
