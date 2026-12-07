# Bismoytori Voice Studio — 100vh DAW Workstation Redesign

Redesign Bismoytori Voice Studio from a long vertical scrolling page into a precision, full-viewport (`100vh`) 3-panel Digital Audio Workstation (DAW) interface. Every existing capability—native Shuddho Bangla pronunciation coaching, full Bengali book synthesis, 60-minute audio voice changing, 16 expressive vocal cues, pronouncer age control, 0.01× speed, live 6-band vocal EQ, reference voice matching, direct audio editing, and 192 kbps MP3/WAV export—stays 100% intact while eliminating vertical page scrolling on desktop.

## User Review & Critical Decisions

> [!IMPORTANT]
> The following UX decisions were confirmed during clarification and directly govern the workstation behavior:

- **Top-Right Header Action**: Clicking the **Export / Settings** button opens a clean **Quick Export & Studio Preferences popover** with one-click actions (Download Mastered MP3, Download WAV, Save Edited Take, Download Transcript) plus real studio preferences (Bangla script font size, auto-play generated takes, and keyboard shortcut reference).
- **Adaptive Left Inspector**: The Left Panel adapts automatically to the active top tab:
  - **Voice Studio**: Voice Character vertical list (Ananya, Arjun, Rafi, Debraj, Tania), compact `Voice Design / Fast Draft` engine toggle, Pronouncer Age slider (`10–65y`), Native Bangla Pronunciation Engine controls, and Character Emotion & Delivery Direction.
  - **Dialogue**: Dual-speaker character configurator (Character 1 & Character 2 names, voice selectors, delivery directions) plus the shared Native Bangla Pronunciation Engine controls.
  - **Voice Changer**: Target Voice Character list, `AI Re-Voice / Fast Studio Morph` & engine toggles, Target Pronouncer Age slider, Native Bangla Pronunciation Engine, and Bake Current Mastering toggle.
- **Responsive Small-Screen Drawers**: On viewports below `1024px`, the Left Inspector and Right Studio Drawer collapse cleanly into **slide-over drawers** opened from compact top-bar toggle buttons, keeping the Center Canvas and Bottom Audio Dock completely unobstructed.

---

## 1. Overview & Core Concept

- **What It Does**: Transforms Bismoytori into a zero-scroll desktop audio workstation (`h-screen overflow-hidden`) where script writing, voice casting, mastering, reference matching, and audio playback coexist side by side like a dedicated desktop DAW.
- **Target Audience / Persona**: Bengali audiobook authors, voiceover directors, podcast producers, and content creators working on everything from short brand lines to 250,000-word Bangla novels and 60-minute audio files.
- **Key Value**: Removes all scrolling friction between writing Bangla scripts, adjusting voice age/dialect, scrubbing waveforms, tweaking 6-band EQ, and comparing against reference samples—every control is one click away with the waveform player permanently anchored at the bottom.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Direct-to-Studio Landing**: Opening the app drops the user immediately inside the 3-panel workstation with no hero banner, subtitle wall, or duplicate toggles.
2. **Voice Casting & Direction (Left Inspector)**: Click any of the 5 compact character rows to switch voice, or tap the inline audition icon to hear a quick native Bangla sample. Adjust Pronouncer Age (`10–65y`), switch `Voice Design / Fast Draft`, select `Native বাংলা / বাংলা + EN / English` and dialect (`Dhaka / Kolkata / Poetic`), and fine-tune emotion direction—all inside an independently scrollable 290px column that can collapse to maximize writing space.
3. **Distraction-Free Writing & Generation (Center Canvas)**:
   - In **Voice Studio**, load a quick Bangla preset or `Import Book / .TXT`, run `Convert / Polish বাংলা`, drop any of the top 6 expressive cues inline (`+ Breath`, `+ Laugh`, `+ Sigh`, `+ Whisper`, `+ Pause`, `+ Chuckle`) or open `+ More Cues` for the other 10 cues (`+ Gasp`, `+ Sob`, `+ Giggle`, `+ Cough`, `+ Yawn`, `+ Groan`, `+ Pant`, `+ Sniff`, `+ Mhm`, `+ Yeah`), and write inside an edge-to-edge full-height Bangla editor.
   - Click the single bottom-right amber CTA (`Generate with [Active Character]` + `Ctrl + Enter` hint) to synthesize short clips or stream full Bengali novels with inline progress and cancellation.
   - Switching the top nav to **Dialogue** or **Voice Changer** swaps the Center Canvas cleanly to the multi-turn Dialogue script view or the 60-minute audio upload & voice-change workbench while the Left Inspector adapts automatically.
4. **Tabbed Post-Production Drawer (Right Panel)**: Switch between **Mastering** (`0.01×` speed, interactive 6-band vocal EQ curve + presets + Bypass A/B + Reset All, Gain/Pitch/Auto Normalize, Trim/Fade), **Reference Voice** (upload/record mic sample, direct edit, AI vocal profile, similarity match report + one-click EQ tips), and **Takes** (searchable/filterable archive with play, load into editor, MP3 download, and delete).
5. **Always-Visible Transport & Waveform Scrubbing (84px Sticky Bottom Dock)**: Play/Pause, Replay, and Loop at any time; scrub across a wide interactive waveform with live tabular timecode (`00:00.0 / 00:11.9`); drag **Trim In** and **Trim Out** handles directly on the waveform; toggle `EQ Bypass A/B`; and export `WAV` or amber `Download MP3` from anywhere in the app.

### Visual Identity & Theme

- **Aesthetic Direction**: Utilitarian dark broadcast DAW—obsidian charcoal surfaces, hairline dividers, high-contrast warm amber strictly reserved for active selection and primary actions, and zero decorative clutter.
- **Color Palette & Mood (60-30-10 Discipline)**:
  - Dominant Canvas (`60%`): Deep studio obsidian (`#0C0E12`) for the editor well and main shell.
  - Structural Surfaces (`30%`): Raised charcoal panels (`#12151C` / `#14171F`) separated by crisp `1px` borders (`#1F2430` / `#262C3A`) with no nested card-within-card boxes.
  - Accent Budget (`10%`): Warm studio amber (`#E59A3C` / `#F0AD54`) strictly for the active character ring, active tab indicator, waveform playhead/trim brackets, and the primary Generate / Download MP3 CTAs.
- **Typography & Hierarchy**:
  - Display & Navigation: `Plus Jakarta Sans` (SemiBold 600 / Bold 700).
  - Body & Bangla Script Editor: `DM Sans` paired with crisp native Bengali rendering (`16px–20px` adjustable editor scale, generous `1.75` line-height for যুক্তাক্ষর legibility).
  - Audio Telemetry & Timecodes: `JetBrains Mono` with `tabular-nums` on every timecode, dB readout, speed step (`1.00×`), age value, and word/page counter.
- **Custom Panel Scrollbars & Restraint**:
  - Ultra-thin `6px` dark charcoal scrollbars scoped strictly inside the Left Inspector, Center Canvas body, and Right Studio Drawer so the outer viewport stays locked at `100vh` on desktop.
  - Zero decorative pulsing dots, zero static metadata pill clusters (unboxed text with `·` separators), single-line `whitespace-nowrap` controls, and smooth `<= 200ms` transitions for collapsible panels and popovers.

---

## 3. Key Product Decisions & Trade-Offs

- **Single-Elevation Panel Architecture vs. Stacked Cards**
  - *Chosen Approach*: Replace outer card wrappers inside the Left and Right panels with clean full-bleed panel sections divided by `1px` hairlines (`border-b border-[#1E2330]`).
  - *Why*: Eliminates wasted horizontal padding inside `290px` and `330px` columns, keeps the 6-band EQ sliders and character rows spacious and readable without cramped double borders, and matches professional DAW hardware aesthetics.
  - *Alternatives Considered*: Shrinking existing padded cards into narrow columns—rejected because nested borders create visual noise and squeeze slider tracks.

- **Compact Top-6 Cues + `+ More Cues` Popover vs. Full 16-Button Grid**
  - *Chosen Approach*: Pin the 6 highest-frequency vocal cues (`+ Breath`, `+ Laugh`, `+ Sigh`, `+ Whisper`, `+ Pause`, `+ Chuckle`) inline and place the remaining 10 cues in a clean click-outside popover menu (`+ More Cues`), while keeping all 16 cues one click away.
  - *Why*: Frees vertical height for the Bangla script textarea and reduces toolbar clutter without losing a single expressive vocal cue.
  - *Alternatives Considered*: Hiding cues in a modal or removing cues—rejected to maintain instant single-click authoring speed.

- **Direct Draggable Trim Handles on the Sticky Bottom Waveform**
  - *Chosen Approach*: Render interactive **Trim In** and **Trim Out** vertical bracket handles directly over the bottom dock waveform with shaded excluded regions, synchronized bidirectionally with the numeric Trim/Fade sliders in the Right Panel's Mastering tab.
  - *Why*: Audio editors expect immediate visual trimming right on the waveform while preserving precise numeric entry in the Mastering drawer.
  - *Alternatives Considered*: Numeric-only trim inputs in the drawer—rejected as slower for trimming long recordings and reference samples.

- **Slide-Over Drawers on Narrow Screens (`< 1024px`)**
  - *Chosen Approach*: On desktop (`>= 1024px`), all 3 panels are visible side-by-side (with an optional collapse toggle on the Left Inspector). Below `1024px`, Left Inspector and Right Drawer slide smoothly over the canvas with a backdrop scrim from compact top-bar drawer buttons.
  - *Why*: Preserves the distraction-free editor and bottom audio dock on tablets and narrow windows without breaking into a long vertical scroll page.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ FIXED TOP HEADER (56px)                                                      │
│ [Bismoytori]     [Voice Studio | Dialogue | Voice Changer]   [Export/Prefs]  │
│ (Mobile/Tablet: Left Inspector & Right Drawer slide-over trigger icons)      │
├──────────────────┬───────────────────────────────────────┬───────────────────┤
│ LEFT INSPECTOR   │ CENTER CANVAS (flex-1, flex-col)      │ RIGHT DRAWER      │
│ (290px, scroll,  │                                       │ (330px, scroll)   │
│  collapsible)    │ ┌───────────────────────────────────┐ │ [Mastering |      │
│                  │ │ Toolbar: Presets | Import/Polish  │ │  Reference |      │
│ Adapts by Tab:   │ ├───────────────────────────────────┤ │  Takes]           │
│ • Voice Studio:  │ │ Vocal Cues: Top 6 + [+More Cues]  │ │                   │
│   5 Char Rows    │ ├───────────────────────────────────┤ │ • Mastering:      │
│   Model Toggle   │ │                                   │ │   0.01x Speed     │
│   Age (10-65y)   │ │  Main Bangla Script Textarea      │ │   6-Band EQ Graph │
│   Bangla Engine  │ │  (or Dialogue Turns / 60-Min      │ │   + Sliders + A/B │
│   Emotion/Style  │ │   Voice Changer Workbench)        │ │   Gain/Pitch/Trim │
│ • Dialogue:      │ │                                   │ │ • Reference:      │
│   2 Speakers +   │ │  (Inline Job Progress & Cancel    │ │   Upload / Mic    │
│   Bangla Engine  │ │   banner when long job runs)      │ │   Match + EQ Tips │
│ • Voice Changer: │ ├───────────────────────────────────┤ │ • Takes:          │
│   Target Char +  │ │ Footer: Words/Pages | [Generate]  │ │   Search/Filter + │
│   Mode/Age/Style │ └───────────────────────────────────┘ │   Archive Rows    │
├──────────────────┴───────────────────────────────────────┴───────────────────┤
│ STICKY BOTTOM AUDIO DOCK (84px, full width)                                  │
│ [Title · Char · Play/Replay/Loop] [Waveform + Trim In/Out + Time] [A/B|WAV|MP3] │
└──────────────────────────────────────────────────────────────────────────────┘
                                       │
                                       ▼ (Unchanged Existing APIs & Audio Graph)
        Web Audio 6-Band Live EQ Graph  ◄──►  Express + FFmpeg + Gemini 3.8 TTS
                                              /api/voice/* (Chunked Upload,
                                              Long Book TTS, 60-Min Changer,
                                              Mastered MP3/WAV, Similarity)
```

### Data Model & State

- **Preserved Studio State (100% Intact)**: All existing audio engine hooks, Web Audio 6-band `BiquadFilterNode` chain, decoded `AudioBuffer` cache, pitch preview renderer, chunked book & 60-minute audio uploaders, background job poller, reference voice recorder/analyzer, similarity scorer, and MP3/WAV exporters remain untouched in logic.
- **New Layout & UX State**:
  - `leftPanelCollapsed`: boolean toggle on desktop to maximize Center Canvas writing area.
  - `mobileDrawer`: `"none" | "left" | "right"` for responsive slide-over drawers below `1024px`.
  - `rightTab`: `"mastering" | "reference" | "takes"` controlling the 3-tab Right Studio Drawer (auto-switches cleanly when the user clicks "Edit Sample" or inspects a newly analyzed reference if desired).
  - `isLooping`: boolean wired directly to `<audio loop>` and playback end handling in the Sticky Bottom Dock.
  - `takeSearchQuery` & `takeFilter`: client-side search/filter state inside the Takes tab (`All`, `Synthesized`, `Edited`).
  - `studioPrefs`: `{ autoPlayOnGenerate: boolean; scriptFontSize: "sm" | "md" | "lg" }` persisted in `localStorage` and controlled from the top-right Export/Preferences popover.
  - `isMoreCuesOpen` & `isHeaderMenuOpen`: click-outside / Escape-dismissible popovers for `+ More Cues` and `Export / Settings`.

### Interactive Component & State Mapping

- **Top Header Bar**: Switches `mode` (`single` / `dialogue` / `changer`), toggles mobile drawers, and opens the `Export / Settings` popover wired to `handleDownloadMasteredMp3`, `handleDownloadRawWav`, `handleSaveEditedTake`, transcript download (when available), `autoPlayOnGenerate`, and `scriptFontSize`.
- **Adaptive Left Inspector**: Directly mutates `voiceName`, `model`, `pronouncerAge`, `languageMode`, `banglaDialect`, `autoTransliterateBanglish`, `styleDirection`, `speakers` (in Dialogue), and `voiceChangeMode` / `applyMasteringInChanger` (in Voice Changer); inline character Play buttons call `handleAuditionCharacter`.
- **Center Canvas**:
  - *Voice Studio*: Quick presets, `.TXT` full-book import, `Convert / Polish বাংলা`, inline top-6 cues + `+ More Cues` popover inserting at cursor via `handleInsertCue`, full-height textarea sized by `scriptFontSize`, inline non-blocking error/status/long-job progress strip, and anchored `Generate with [Character]` CTA (`Ctrl + Enter`).
  - *Dialogue*: Scrollable turn editor with all 16 vocal cues and anchored `Generate Dialogue Take` footer bar.
  - *Voice Changer*: Focused 60-minute audio dropzone, source preview, live segment progress & transcript preview, and anchored `Change Voice` footer bar (with character/mode/age controls moved cleanly to the Left Inspector so nothing is duplicated).
- **Tabbed Right Studio Drawer**:
  - *Mastering Tab*: Compact DAW-density `0.01×` speed stepper + slider, interactive SVG 6-band EQ curve + vertical sliders + presets + `Bypass A/B` + `Reset All`, Output Gain, Pitch Shift, `Auto Normalize`, and Trim/Fade numeric controls.
  - *Reference Voice Tab*: Upload/Mic recorder, reference playback, direct edit trigger, AI Vocal Profile, and Similarity Match breakdown + one-click `Apply Match Tips`.
  - *Takes Tab*: Live search input + source filter (`All / Voice / Edited`) + compact take rows with Play, Load into Editor, MP3 Download, and Delete.
- **Sticky Bottom Audio Dock**:
  - Hosts the single authoritative `<audio>` element connected to the Web Audio 6-band EQ graph, Play/Pause, Replay (jump to `trimStartSec`), Loop toggle, interactive click/scrub waveform with pointer-draggable `Trim In` / `Trim Out` handles (updating `mastering.trimStartSec` / `trimEndSec` in real time), live tabular timecode, `EQ Bypass A/B` toggle, `WAV`, and amber `Download MP3`.
