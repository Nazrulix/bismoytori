# Bismoytori Voice Studio — Free Edition (v5)

A Bengali audiobook / voiceover studio that runs **fully free, on your own
device** — no API key, no credits, no cloud calls in the default path.

- **Default story: Tagore's "কঙ্কাল" (Kankal)** — the full 2,352-word story
  (14,400 characters) is pre-loaded as the default script, narrated by
  Ananya (Kore), exactly as in the original studio. Pick another preset
  from the script menu, or paste your own text.

- **Bengali narration (default): Indic Tiny TTS** — `sulabhkatiyar/indic-tiny-tts-bengali`
  (Matcha-TTS, 22.5M params, female + male voices, 24 kHz, CC-BY-4.0).
  Best-rated free Bengali model: **2.10% CER on FLORES-200** (vs MMS 4.86%,
  Piper 5.48%). Runs in the browser as three ONNX graphs (~91 MB first load,
  cached afterwards). Meta MMS Bengali stays as the fallback engine.
- **English narration:** Kokoro-82M, on-device (Apache 2.0).
- **Local LLM (optional):** WebLLM Qwen3-0.6B for Auto XML / story analysis,
  with rule-based fallbacks when it is not loaded.
- **60-minute audiobooks:** chunked, resumable, cancellable generation with
  per-chunk IndexedDB saving, pause/resume, and MP3/WAV/ZIP export with
  procedural music beds and SFX.
- **Login gate:** the deployed site shows only a login page (email + password
  field + Sign in) and sends a 6-digit code to the one allowed email — see
  [SUPABASE_SETUP.md](SUPABASE_SETUP.md). The allowed email is set by the
  deployer in `VITE_ALLOWED_EMAIL`; it is never in this repo.
- **Gemini: optional, off by default.** No key is in this repo or in the
  deployed site. See [FREE_MODE.md](FREE_MODE.md#api-key-protection-v2).

> **This repo is public.** Anyone may use or fork it under GitHub's policy.
> No personal information is in it: no email addresses, no personal names,
> no phone numbers, no API keys, no `.env` files, no audio renders. The
> person who deploys it sets their own Supabase project and their own
> allowed email (see below) — a fork does not inherit the deployer's login.

## Live site (GitHub Pages)

After the setup below, the site is at:

**https://Nazrulix.github.io/bismoytori/**

It shows only the login page: an email field, a password field (leave it
empty), and a **Sign in** button. Clicking Sign in sends a 6-digit code to
the allowed email; the message shown is "A code is sent to your email
address." — no email address is shown in that message. Enter the code and
click Sign in again to open the studio. Only the email set in
`VITE_ALLOWED_EMAIL` can get in.

## Deploy to GitHub Pages

1. Create a **public** repo named **`bismoytori`** and push this code to
   its `main` branch.
2. Enable Pages: repo **Settings → Pages → Build and deployment → Source:
   GitHub Actions**.
3. Add three repository Secrets (**Settings → Secrets and variables →
   Actions → New repository secret**):
   - `VITE_SUPABASE_URL` — your free Supabase project's Project URL
   - `VITE_SUPABASE_ANON_KEY` — your Supabase project's anon / public key
   - `VITE_ALLOWED_EMAIL` — the ONE email address allowed to sign in
4. Push to `main`. The workflow in `.github/workflows/pages.yml` builds
   the app (base path `/bismoytori/`) and deploys it to Pages.
5. Open https://Nazrulix.github.io/bismoytori/ and sign in with the code
   sent to your email. Exact Supabase steps are in
   [SUPABASE_SETUP.md](SUPABASE_SETUP.md).

Without the three secrets the build still succeeds, but the site shows
only "Login is not set up yet." — no instructions appear on the login
page itself.

## Run locally

**Prerequisites:** Node.js 20+ (Node 24 works — see the install flag below).

```bash
npm install --legacy-peer-deps --ignore-scripts
npm run dev
# open the local address shown (http://localhost:3000)
```

The `--ignore-scripts` flag matters: `onnxruntime-node`'s postinstall fails
under Node 24, and it is not needed in the browser. If you use Bun instead:
`bun install` then `bun run dev`.

**First run:** in the Free Studio panel, click **Load free voice** — the
Indic Tiny Bengali voice downloads once (~91 MB from Hugging Face, cached
in the browser afterwards), then works offline. Paste your Bengali text,
pick a target (15 / 30 / 45 / **60 min**), press **Generate Free Audiobook**,
and export MP3 from Export Studio Mix.

**Login gate:** without Supabase values the app shows "Login is not set up
yet". For local testing, copy `.env.example` to `.env` and fill in
`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` / `VITE_ALLOWED_EMAIL`
from your free Supabase project — exact steps in
[SUPABASE_SETUP.md](SUPABASE_SETUP.md).

## Run in GitHub Codespaces (one click)

1. On the repo page, **Code → Codespaces → Create codespace on main**.
2. The dev container installs dependencies automatically and starts the dev
   server (see `.devcontainer/devcontainer.json`).
3. Click the forwarded port (3000) when it appears — the studio opens in
   your browser. The login gate applies there too unless you add the
   Supabase values as Codespace secrets (`VITE_SUPABASE_URL`,
   `VITE_SUPABASE_ANON_KEY`, `VITE_ALLOWED_EMAIL`).

## Build

```bash
npm run build   # production build into dist/ (root base locally; Pages builds use GITHUB_PAGES=true for /bismoytori/)
GITHUB_PAGES=true npm run build   # build exactly as the Pages workflow does
npx tsc --noEmit  # typecheck (must pass with zero errors)
```

Two GitHub Actions workflows: `.github/workflows/build.yml` runs the build
on every push (build only, no deploy), and
`.github/workflows/pages.yml` builds and deploys to GitHub Pages on pushes
to `main`.

## Docs

- [FREE_MODE.md](FREE_MODE.md) — what is free, the models and licences,
  honest limits, what was verified and what was not.
- [SUPABASE_SETUP.md](SUPABASE_SETUP.md) — exact steps for the login gate.

## Original

Rebuilt from the Google AI Studio app "Bismoytori Voice Studio"
(`1a8a440e-7eb5-491f-b24d-4e5e5b08f5f4`), pre-loaded with Tagore's "কঙ্কাল".
The original was Gemini-only (10 free calls/day, max 800 words/call); this
free edition keeps Gemini only as an optional, off-by-default toggle.
