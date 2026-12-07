# Bismoytori Voice Studio — FREE MODE (v7)

**No API key. No credits. No cloud calls in the default path.**

## What changed in v7 (2026-12-07)

- **Auto XML no longer scrambles the script (bug fix).** The v6 rule-based
  tagger collapsed every line break into single spaces, dropped any
  trailing text without a sentence-ending mark, stripped every
  `<Character>` tag, and then a formatter split every tag onto its own
  line — so after "Apply to Script" the lines looked jumbled
  (ulot-palto), character assignments were gone, and unpunctuated lines
  were deleted. The v7 tagger (`src/utils/localLlm.ts`) only inserts
  emotion tags inline inside sentences: it never rewrites, moves, drops
  or reorders any text, never splits a word, never lets a tag span a
  paragraph break, and keeps all existing tags untouched. A safety check
  (`checkAutoXmlPreservesText`) verifies the plain text is identical
  before applying and refuses to apply if it is not; the Auto XML panel
  shows the check ("0 lines moved, 0 words changed") before you commit,
  and Undo (Ctrl+Z) still restores the exact previous text. Verified in
  Node on the full Kankal text: plain text identical, 55 lines kept, 42
  tags added inline. The local LLM is also never asked to retype the
  story — it only contributes the literary reading.
- **Per-section character selection.** In Story Cast, "Who speaks each
  part" lists every paragraph block of the script with a character
  picker (Ananya, Arjun, Rafi, Debraj, Tania, or Default narrator). The
  choice is stored as a `<Character>` wrapper in the script text itself,
  so it is saved with the project, visible in the editor, and honoured
  by generation: the chunker never splits a chunk across characters and
  each chunk/segment is synthesised with its assigned character's voice
  (Indic Tiny female/male + a distinct pitch/rate per character), so
  different characters sound clearly different in the finished audio.
- **Voice-artist consistency.** Each character maps to ONE fixed voice
  configuration (same underlying voice, pitch offset, rate, gain) in
  every chunk, section and run — the mapping is a constant, never
  re-picked or varied per chunk. Indic Tiny's flow-decoder noise is now
  seeded deterministically per (voice, text), so the same character
  speaking the same words always sounds the same; the mastering chain
  applies its pitch/speed once to the finished mix, never per chunk.

## What changed in v6 (2026-12-07)

- **Engine & voices is now a slide-in drawer, not a strip in the centre
  column.** The v4/v5 "Engine & voices" bar sat inside a centre column
  whose ancestors are `h-screen overflow-hidden`, so when it expanded it
  pushed the script editor to near-zero height and its own lower half
  overflowed below the viewport with no scroll container to reach it —
  the wheel did nothing and the user could neither scroll down to the
  panel's bottom nor back up. The drawer (`src/components/EngineDrawer.tsx`)
  fixes that by construction: it is a fixed overlay with its own internal
  scroll, it locks the page behind it while open, and it closes with the
  X button, Esc, or clicking the backdrop, returning focus to the button
  that opened it. When closed it takes no space at all — the centre column
  is only the story/script editor. Open it from the header "Engine &
  voices" button or with Ctrl+E.
- **Removed from Engine & voices:** the audiobook-length picker (15/30/45/60
  min) and the "Audiobook length — N words in script" line. The target
  length was UI-only — generation always synthesises the whole script, so
  the `freeTargetMinutes` state is gone. The script's size is still shown
  in Story Cast.
- **Settings tab in the drawer:** Mature / Deep Cinematic toggle, music
  ducking (toggle + dB slider, wired to the same state as the Studio
  Drawer), a mastering summary with a jump to the Mastering tab, quick
  MP3/WAV export + Export Studio, and the keyboard-shortcut list.
- **Keyboard shortcuts added:** Ctrl+E opens/closes the Engine drawer,
  Ctrl+S opens Export Studio (existing: Ctrl+Enter generate, Ctrl+F find,
  Space play/pause). All are listed in the header Export &amp; Settings
  menu and in the drawer's Settings tab.
- **Generation progress while the drawer is closed:** a small chip above
  the bottom dock shows chunk x of y, %, and time left while generating
  (or paused / failed, with a tap to retry); it disappears when idle.

## What changed in v4 / v5 (2026-12-07)

- **v5 — Default story restored:** Tagore's "কঙ্কাল" (Kankal) is the default
  script again, as in the original studio — the full 2,352-word story
  (14,400 characters, narrated by Ananya/Kore) in `src/data/kankal.ts`,
  first in `SCRIPT_PRESETS`. A fresh user opens the studio on the full
  story; a returning user with a saved project keeps their own script.
  The transcript has no chapter markers, so it loads as one continuous
  script, intro first. Only the text is in the repo — no audio render.
- **v4 — Production home screen:** the story/script text is the main focus
  again. The old large green-bordered Free Mode panel is gone; the free
  engine controls live in a slim "Engine & voices" bar, closed by default.

## What changed in v3 (2026-12-07)

- **Default Bengali voice is now Indic Tiny TTS** (`sulabhkatiyar/indic-tiny-tts-bengali`,
  Matcha-TTS 22.5M, female+male, 24 kHz, CC-BY-4.0) — the best-rated free
  Bengali model: **2.10% CER on FLORES-200**, vs MMS Bengali 4.86% and Piper
  Bengali 5.48% (same test, same recogniser). It runs in the browser as three
  ONNX graphs via onnxruntime-web; see `src/utils/indicTiny.ts`. MMS stays
  as the fallback engine.
- **Login gate:** the public site shows only a login page (email + password
  field + Sign in) and sends a 6-digit code to the one allowed email (see
  "Login gate" below). The allowed email is set by the deployer in
  `VITE_ALLOWED_EMAIL` — it is never in this repo. The gate appears before
  any studio UI. It needs three values configured first — without them the
  site shows "Login is not set up yet".
- **Public repo, no personal information** — no email addresses, personal
  names, phone numbers, API keys, `.env` files, or audio renders in the
  repo. The deployer sets their own Supabase project and allowed email.
- **No API keys anywhere in the repo or bundle** — see "API-key protection".

This is a rebuild of the Bismoytori Voice Studio (Google AI Studio app
`1a8a440e-7eb5-491f-b24d-4e5e5b08f5f4`) so it works fully for free. The
original app only spoke through Gemini TTS (`gemini-3.8-flash-tts` /
`gemini-3.8-flash-lite-tts`, 10 free calls/day, max 800 words/call,
`GEMINI_API_KEY` required — the server returned 500 without it). A 60-minute
audiobook (~9,000 words) was impossible on that budget.

Gemini is still available, but only as an **optional, off-by-default** toggle
that requires you to paste your own key. Everything below works without it.

## How to run

```bash
npm install          # or: bun install
npm run dev          # Vite dev server (also serves the Express API on :3000)
# Production build:
npm run build
```

No `.env`, no key, no billing. The optional Express server (`server.ts`)
only serves the pre-loaded saved render and the optional Gemini path; the
Free Engine runs entirely in the browser. If you deploy the static build
alone, free generation still works — only the saved কঙ্কাল render and the
optional Gemini path need the server.

## What is free, exactly

| Feature | Free engine | Licence / source |
|---|---|---|
| Bengali narration (default) | **Indic Tiny TTS Bengali** — `sulabhkatiyar/indic-tiny-tts-bengali` (Matcha-TTS 22.5M, female+male, 24 kHz), loaded in-browser as three ONNX graphs via `onnxruntime-web` (text_encoder 17.7 MB + flow_decoder 19.2 MB + vocoder 54.2 MB ≈ 91 MB) | CC-BY-4.0 (acoustic) · MIT (vocoder/code) |
| Bengali narration (fallback) | **Meta MMS Bengali** — `facebook/mms-tts-ben` (VITS), loaded in-browser via `@huggingface/transformers` from the community ONNX conversion `payam1394/traxlate-mms-tts-ben` (fp32/q8, 153 MB) | CC-BY-NC 4.0 |
| English narration | **Kokoro-82M** — `onnx-community/Kokoro-82M-v1.0-ONNX` via `kokoro-js`, q8 (~92 MB) | Apache 2.0 |
| Instant preview | Web Speech API device voice (bn-BD when available) | device |
| Local LLM (Auto XML, story analysis, Banglish→Bengali) | **WebLLM** `@mlc-ai/web-llm` — default `Qwen3-0.6B-q4f16_0-MLC` (~500 MB); options `Llama-3.2-3B-Instruct-q4f32_1-MLC`, `Phi-4-mini-instruct-q4f16_1-MLC` | Apache 2.0 (Qwen/Phi); Llama 3.2 Community License |
| Music & SFX | Procedural Web Audio synthesis (pads, drones, rain, wind, river, thunder, room ambience + one-shot door / footsteps / thunder clap / birdsong) | generated, no licence needed |
| Mastering / MP3 export | Existing 6-band EQ, WSOLA pitch/speed, `lamejs` 192 kbps MP3 | as before |

First-load download sizes (cached in the browser afterwards, then offline):
- Bengali voice (Indic Tiny, default): **~91 MB**
- Bengali voice (MMS, fallback): **~153 MB**
- Kokoro English: **~92 MB**
- Local LLM Qwen3-0.6B: **~500 MB** (optional; rule-based fallback is always on)

Browser requirements: a modern Chrome/Edge (WebGPU for the local LLM;
WASM fallback for TTS). Firefox/Safari work for TTS via WASM; WebLLM needs
WebGPU, so on those browsers Auto XML uses the rule-based fallback.
First load needs internet (to download the model weights from Hugging Face);
after caching, generation works offline.

## 60-minute audiobooks

1. Paste the full book (the script box has no token limit).
2. Pick a target — 15 / 30 / 45 / **60 min** (~9,000 words at ~150 wpm Bengali).
3. Press **Generate Free Audiobook**. The text is split into ~180-word
   sentence-aware chunks, synthesized one at a time, and **each finished
   chunk is saved to IndexedDB immediately** — reload the page and press
   **Resume saved chunks** to continue. Pause / Resume / Cancel work between
   chunks. Progress shows chunks, words, audio so far, elapsed and ETA.
4. Chapters are derived automatically (one per ~1,500 words).
5. Export from Export Studio Mix (MP3 192 kbps / WAV / ZIP) — Voice + Music
   + SFX with Auto-Ducking (−10 dB default).

## Mature narration

The **Mature / Deep Cinematic** toggle (on by default) applies: 0.95× rate,
Deep Cinematic EQ, breath pauses at sentence ends, and −1.5 semitones for
Arjun/Debraj. The script tags you already use still work and are mapped to
the local engine: `<pause:0.5s>` → silence, `<Whisper>` → quieter gain,
`<Slow>` / `<Fast>` → rate, `<emotion>` tags → character delivery notes.

## Login gate (v3)

The public site — the GitHub Pages project site at
https://Nazrulix.github.io/bismoytori/ (repo `bismoytori`) — shows only a
login page: an email field, a password field
(left empty — no password is asked for, stored, or sent), and a **Sign in**
button. Clicking Sign in sends a 6-digit code to the one allowed email
(Supabase Auth email OTP, free tier) and shows "A code is sent to your
email address." — no email address is shown in that message. Entering the
code and clicking Sign in opens the studio. Before any studio UI, music
or generation control renders, the gate checks the session.

Only the email set in `VITE_ALLOWED_EMAIL` can sign in. Any other email
is refused before a code is sent, and a session for any other email is
signed out. The session persists on that device; sign out from the
log-out icon in the header. No instructions appear on the login page
itself.

Setup (do this before expecting the login to work): **SUPABASE_SETUP.md**
— create a free Supabase project, enable Email OTP, copy the Project URL
+ anon key, and set `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` /
`VITE_ALLOWED_EMAIL` as GitHub Secrets (for GitHub Pages) or in `.env`
(for local runs). No Supabase project was created for you — there is no
project URL or key in this repo, and the gate shows "Login is not set up
yet" until the values exist. Anyone who forks this repo must set up their
own Supabase project and their own allowed email — a fork does not
inherit the deployer's login.

## API-key protection (v3)

Audited 2026-12-07 — **no real API key exists anywhere in this repo, in
any `.env` file, or hardcoded in code**:

- `.env.example` contains only placeholders (`YOUR_SUPABASE_ANON_KEY`, `YOUR_EMAIL_ADDRESS`).
  No `.env` file exists in the repo at all.
- The only key reference in server code is `process.env.GEMINI_API_KEY` in
  `server.ts` (server-side only, never bundled to the browser).
- The browser code uses `import.meta.env` ONLY for the three login values
  (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_ALLOWED_EMAIL`),
  which Vite bakes into the built bundle at build time. That is by design
  and is safe for those three values: the Supabase anon key is public-safe
  (Supabase enforces auth server-side), and the allowed email is only an
  allowlist check — knowing it does not let anyone sign in, because the
  6-digit code is still sent only to that email's inbox. **No Gemini or
  other AI-model key is ever in a `VITE_` variable, in the repo, or in
  the bundle.**
- No Gemini key is stored in the browser: the app's localStorage holds only
  characters and projects. There is no in-app field to paste a Gemini key.

Where keys live, and where they do NOT live:

- **Gemini stays optional and off by default.** The Gemini toggle/voice
  options are only reachable *after* the email-code login, so a stranger
  who somehow opens the public site cannot even reach them. On a static
  site there is no server at all, so Gemini is unavailable there
  regardless — the free on-device engines are the only path.
- If a Gemini key is ever used, it is only a key the owner types in
  themselves on their own device, stored only in that browser, never sent
  to any server we run, never in the repo, never in the bundle.
- **If a key is ever suspected leaked:** revoke/rotate it immediately in
  Google AI Studio / Google Cloud (API keys page → delete or regenerate the
  key), then enter the new one if needed. The old key stops working
  immediately. Also check Google Cloud's key usage history for calls you
  did not make. Never commit a key to "fix" a leak — rotate first.

## Honest limits (read this before judging the voices)

- **Indic Tiny is the best free Bengali voice measured, but it is still a
  local model, not Gemini/ElevenLabs.** It has two real voices (female +
  male, calm reading style, 24 kHz); the 5 studio characters map onto them
  with pitch/rate offsets, so characters sharing a gender still sound
  related. It will not sound identical to Gemini Charon/Kore.
- **Indic Tiny normaliser is a simplification.** The reference ships a
  large Python `textnorm` package (number reading, Latin transliteration,
  romanised-Indic handling) that cannot be ported 1:1. This port reads
  Bengali script and Bengali/Arabic digits as Bengali words, and drops
  Latin letters with a warning (the model card documents the same). Numbers
  above 30 are composed (e.g. 35 → "ত্রিশ পাঁচ") rather than the idiomatic
  irregular form. For pure Bengali prose the output matches the reference.
- **Local Bengali voices do not sound identical to Gemini Charon/Kore.**
  MMS Bengali is a single native voice (16 kHz). The 5 studio characters
  (Ananya, Arjun, Rafi, Debraj, Tania) are that one voice with different
  pitch/rate/EQ offsets — distinct, but not 5 different people. The UI
  says this on the voice-map table.
- **Piper Bengali is NOT wired in either.** `bn_BD-google-medium.onnx`
  (73 MB) needs the eSpeak phonemiser, which has no reliable in-browser
  build; MMS is the working Bengali path.
- **Kokoro is English (+Mandarin) only.** It cannot read Bengali script.
- **Web Speech preview cannot be exported** — the browser will not let a
  page capture its own speech-synthesis output.
- **Local LLM is small.** Qwen3-0.6B gives useful tagging/analysis, not
  Gemini-grade literary direction. The rule-based fallback (cue words +
  punctuation) is always available and is what runs if the LLM is not loaded.
- **Speed:** Indic Tiny on CPU/WASM synthesizes roughly 2–7× realtime in
  the reference (7× on one x86 thread, 38× on Apple M1); a 60-min book
  takes on the order of 10–30 minutes of synthesis on a laptop, in chunks,
  with resume. MMS on CPU/WASM is similar (2–7× realtime). WebGPU (where
  available) is faster.
- **Music is synthesized, not recorded.** Pads/drones/rain/wind are clean
  and loopable, but they are not real instruments or recordings.

## Bugs fixed in this rebuild (verified in the live preview, 2026-12-06)

1. **Voice-identity mismatch** — the narrator shown as Arjun (Charon) while
   the only take / player file / export filename was Ananya's
   ("bismoytori-ananya"). Now the take is the source of truth: on load, the
   active character is aligned to the take's voice (কঙ্কাল = Ananya/Kore),
   and every new take's title and export filename start with the narrator
   who actually spoke it.
2. **Export Studio Mix showed Voice Narration "None"** and all mix options
   except Voice Only disabled, despite a 20:58 take existing. The modal now
   shows the server take's real duration when its buffer is not decoded yet.
3. **Audio Editor empty** ("No voice audio loaded in the timeline yet")
   despite the take existing. The old code skipped decoding any server track
   over 7 minutes unless the editor was already open. Takes up to 60 minutes
   are now decoded in the background (also when the export modal opens).
4. **Music/SFX "not loaded", every bed only 14 s.** Beds are now generated
   at 60 s and looped seamlessly for the full narration in the mix; a
   default Soft Ambient Pad bed is auto-loaded for the preloaded project;
   one-shot SFX (door, footsteps, thunder clap, birdsong) are synthesized
   on-device and can be placed on the timeline. Auto-Ducking (−10 dB) still
   applies, and Voice+Music / Voice+SFX / Full Mix exports are enabled
   once a bed is chosen.
5. **No 60-minute path.** Chunked, resumable, cancellable generation with
   target-duration estimates and per-chapter progress (see above). The
   10-calls/day Gemini limit no longer applies in Free Mode.

## Files changed (v2, vs the v1 free rebuild)

- `src/utils/indicTiny.ts` — NEW. TypeScript port of the Indic Tiny ONNX
  runtime (config/vocab, simplified Bengali normaliser, sentence chunker,
  char tokenizer, durations + length regulation, Euler flow decode, Vocos
  ISTFT), run on onnxruntime-web. Verified against the reference runtime
  in Node: same sentence gives exactly 282 mel frames / 71,936 samples in
  both (waveform differs only by the random noise seed).
- `src/utils/freeEngine.ts` — new default engine `local-indic-ben`
  (MMS kept as `local-mms-ben` fallback); `src/utils/authGate.ts` — NEW
  (Supabase email-OTP gate, owner email only); `src/components/LoginGate.tsx`
  — NEW (email → 6-digit code screen, shown before any studio UI);
  `src/App.tsx` — default model is now `local-indic-ben`, gate early-return
  + header sign-out; `src/types/voice.ts`, `src/data/presets.ts`,
  `src/components/FreeStudioPanel.tsx` — Indic Tiny listed first.
- `SUPABASE_SETUP.md` — NEW. Exact free Supabase setup steps.
- `package.json` — added `onnxruntime-web` (same build transformers.js
  uses) and `@supabase/supabase-js` ^2.120.0.
- `FREE_MODE.md` — this file.

## Files changed (v1, vs the original AI Studio zip)

- `src/utils/freeEngine.ts` — NEW. Chunking, script-tag parser, duration
  estimates, IndexedDB chunk store, MMS/Kokoro/Web-Speech loaders,
  character voice map, chunked long-form synthesis with pause/resume/cancel,
  procedural one-shot SFX, bed looping.
- `src/utils/localLlm.ts` — NEW. WebLLM loader (Qwen3-0.6B default,
  Llama-3.2-3B / Phi-4-mini options), rule-based Auto XML + Banglish
  transliteration fallbacks.
- `src/components/FreeStudioPanel.tsx` — NEW. Engine picker, voice map,
  target duration (15/30/45/60 min), generation queue UI, local-LLM card.
- `src/types/voice.ts` — `TtsModel` extended with `local-mms-ben`,
  `local-kokoro-en`, `local-speech`; `isFreeLocalModel()` helper.
- `src/data/presets.ts` — model picker now lists the free engines first;
  added "Mature · Deep Cinematic" EQ preset.
- `src/App.tsx` — default model is now `local-mms-ben`; Free Engine
  handlers (load voice, generate, pause/resume/cancel, resume saved,
  local-LLM analysis); Generate bypasses the API-credit confirmation for
  free engines; Bangla polish and Auto XML use the local path in Free Mode;
  saved-take hydration aligns the narrator; long takes decode in the
  background; a default music bed is auto-loaded for the preloaded project;
  take titles/filenames start with the narrator.
- `src/components/MusicSfxPanel.tsx` — 60 s beds (was 14 s), one-shot SFX.
- `src/components/ExportStudioModal.tsx` — server-take duration fallback.
- `src/utils/audioMastering.ts` — bed cap raised 30 s → 60 s.
- `server.ts` — Gemini missing key is now a 503 with a clear Free-Mode
  message instead of a 500; `/api/health` reports `freeMode` and whether
  Gemini is configured. Saved renders still served.
- `package.json` — added `@huggingface/transformers` ^4.3.2, `kokoro-js`
  ^1.2.1, `@mlc-ai/web-llm` ^0.2.89; `esbuild` ^0.28.0 (Vite 8).
- `FREE_MODE.md` — this file. `saved_renders/kankal_20m58s/` — unchanged,
  the original 20:58 take is kept as-is.

## What was NOT verified

- Full 60-minute generation in a real browser (no browser was available in
  this build environment; the production build and TypeScript compile were
  verified — see the build report). The chunk/IndexedDB/join path is the
  same code path as the short generation, but first-load model download
  (91 MB Indic Tiny) and long-session memory were not exercised end-to-end here.
- The Indic Tiny loader in a real browser: the ONNX graphs, Euler decode
  and ISTFT were verified in Node with onnxruntime-node (exact frame-count
  match with the reference runtime), but the first real-browser load of the
  graphs through onnxruntime-web (wasm) and the Supabase OTP login flow
  (which needs a real Supabase project — none was created here) have not
  been exercised end-to-end. The login screen reports setup/config errors
  plainly instead of failing silently, and the engine falls back to MMS if
  Indic Tiny fails to load.
- The exact runtime behaviour of `payam1394/traxlate-mms-tts-ben` under
  transformers.js v4 (the conversion is tagged transformers.js / ONNX and
  the VITS pipeline is the standard one, but the first real-browser load
  should be confirmed on first use — the panel reports load errors plainly
  instead of failing silently).
