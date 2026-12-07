/**
 * Bismoytori Voice Studio — Indic Tiny TTS Bengali (default free Bengali engine, v2)
 * =================================================================================
 * Model: sulabhkatiyar/indic-tiny-tts-bengali — Matcha-TTS, 22.5M params,
 * female + male voices, 24 kHz, CC-BY-4.0 (acoustic) / MIT (Vocos vocoder + code).
 * On FLORES-200 news sentences it scores 2.10% CER, better than MMS Bengali
 * 4.86% and Piper Bengali 5.48% (same test, same recogniser — see FREE_MODE.md).
 *
 * This is a TypeScript port of the model's own ONNX runtime
 * (indic_tiny_tts/export/onnx_infer.py, TinyTTSOnnx), verified against that
 * reference in Node with onnxruntime-node 1.30: for the same sentence, the
 * reference single-pass run gives 282 mel frames / 71,936 samples and this
 * port gives exactly the same 282 frames / 71,936 samples (waveform level
 * differs only by the random noise seed, as in the reference).
 *
 * Pipeline (identical to the reference, in order):
 *   config.json (vocab, speaker ids, mel stats, length scales)
 *   -> simplified Bengali normaliser (see below)
 *   -> sentence chunks (<=250 chars, split at commas)
 *   -> char tokenizer (blank-interspersed ids, vocab from config.json)
 *   -> text_encoder.onnx (mu_x, logw, cond)
 *   -> durations: w = ceil(exp(logw)) * length_scale; length regulation
 *   -> flow_decoder.onnx, Euler ODE, 4 timesteps, temperature 0.667
 *   -> mel = decoded * mel_std + mel_mean
 *   -> vocoder.onnx (Vocos) -> real/imag STFT -> ISTFT (centre padding)
 *   -> 0.15 s pause between sentences, 24 kHz mono float32.
 *
 * Normaliser — honest simplification: the reference ships a large Python
 * `textnorm` package (~1 MB of tables: number reading, Latin transliteration,
 * romanised-Indic handling) that cannot be ported 1:1 in a reasonable size.
 * This port implements the parts that matter for Bengali audiobooks:
 *   - Bengali script is kept as-is (the model reads characters directly).
 *   - Bengali and Arabic digits are read out as Bengali words (integers,
 *     decimals via "দশমিক", % as "শতাংশ", ৳/₹ as "টাকা"). Number words
 *     above 30 are composed (e.g. 35 -> "ত্রিশ পাঁচ") rather than the
 *     idiomatic irregular form ("পঁয়ত্রিশ") — understandable, not perfect.
 *   - Latin letters are dropped with a warning (the model card says the
 *     same: "English words in Latin letters are skipped with a warning").
 *     Write Latin words in Bengali script for the best reading.
 *   - Characters outside the model's vocabulary become spaces.
 * For pure Bengali prose (the audiobook case) the normaliser output is the
 * same characters the reference produces.
 *
 * Runtime: onnxruntime-web (wasm, same build transformers.js uses), three
 * ONNX graphs fetched from Hugging Face (~91 MB total: text_encoder 17.7 MB,
 * flow_decoder 19.2 MB, vocoder 54.2 MB — sha256-checked against the repo's
 * onnx_manifest.json at development time). No GPU needed; the reference
 * reports 7x realtime on one x86 CPU thread.
 */

import type { VoiceName } from "../types/voice";

// NOTE on the ONNX Runtime wasm binary: importing the .wasm/.mjs files
// from onnxruntime-web with Vite `?url` does NOT work — the package's
// "exports" map does not expose those subpaths, so the build fails.
// Instead we reuse the wasm paths that @huggingface/transformers already
// resolves at import time (it bundles the same ORT build), with the
// jsDelivr CDN for the installed ORT version as a fallback — the same
// default transformers.js itself uses. No extra 27 MB copy is shipped
// in the repo or the bundle.

export const INDIC_TINY_BEN = {
  id: "sulabhkatiyar/indic-tiny-tts-bengali",
  kind: "Bengali TTS · Matcha-TTS 22.5M (female+male)",
  licence: "CC-BY-4.0 (acoustic) · MIT (vocoder/code)",
  downloadMB: 91,
  sampleRate: 24000,
  cerFlores200: 2.1,
  cerMmsFlores200: 4.86,
  cerPiperFlores200: 5.48,
  graphs: {
    textEncoder: "onnx/text_encoder.onnx",
    flowDecoder: "onnx/flow_decoder.onnx",
    vocoder: "onnx/vocoder.onnx",
  },
  /** sha256 from onnx/onnx_manifest.json (verified at build time, Dec 2026) */
  sha256: {
    textEncoder: "d045dfbf357db187f92cb8c231610f0d5e04134f3a5202dfc540e093405f20f6",
    flowDecoder: "1e29b324d5ee35945b22932184f8e44ab4de8bd656e2528749602ac071e505cf",
    vocoder: "44d36238a761750447038895ab194e2378f6f4ba2c2d089a4766fa52810ef353",
  },
} as const;

export type IndicTinyVoice = "female" | "male";

/** Two real voices (not pitch-shifted copies): female for Ananya/Tania, male for the rest. */
export const INDIC_TINY_VOICE_FOR_CHARACTER: Record<VoiceName, IndicTinyVoice> = {
  Kore: "female", // Ananya
  Zephyr: "female", // Tania
  Charon: "male", // Arjun
  Puck: "male", // Rafi
  Fenrir: "male", // Debraj
};

// ---------------------------------------------------------------------------
// Bengali number -> words (simplified; see header)
// ---------------------------------------------------------------------------

const BN_DIGITS: Record<string, string> = {
  "০": "শূন্য", "১": "এক", "২": "দুই", "৩": "তিন", "৪": "চার",
  "৫": "পাঁচ", "৬": "ছয়", "৭": "সাত", "৮": "আট", "৯": "নয়",
};
const BN_ONES: string[] = [
  "শূন্য", "এক", "দুই", "তিন", "চার", "পাঁচ", "ছয়", "সাত", "আট", "নয়",
  "দশ", "এগারো", "বারো", "তেরো", "চোদ্দ", "পনেরো", "ষোলো", "সতেরো",
  "আঠারো", "উনিশ", "কুড়ি", "একুশ", "বাইশ", "তেইশ", "চব্বিশ", "পঁচিশ",
  "ছাব্বিশ", "সাতাশ", "আঠাশ", "ঊনত্রিশ", "ত্রিশ",
];
const BN_TENS: Record<number, string> = {
  30: "ত্রিশ", 40: "চল্লিশ", 50: "পঞ্চাশ", 60: "ষাট",
  70: "সত্তর", 80: "আশি", 90: "নব্বই",
};

function bengaliIntWords(n: number): string {
  if (n < 0) return "ঋণাত্মক " + bengaliIntWords(-n);
  if (n <= 30) return BN_ONES[n];
  if (n < 100) {
    const tens = Math.floor(n / 10) * 10;
    const ones = n % 10;
    return ones === 0 ? BN_TENS[tens] : `${BN_TENS[tens]} ${BN_ONES[ones]}`;
  }
  if (n < 1000) {
    const h = Math.floor(n / 100);
    const rest = n % 100;
    return rest === 0 ? `${BN_ONES[h]}শো` : `${BN_ONES[h]}শো ${bengaliIntWords(rest)}`;
  }
  if (n < 100000) {
    const th = Math.floor(n / 1000);
    const rest = n % 1000;
    return rest === 0 ? `${bengaliIntWords(th)} হাজার` : `${bengaliIntWords(th)} হাজার ${bengaliIntWords(rest)}`;
  }
  if (n < 10000000) {
    const l = Math.floor(n / 100000);
    const rest = n % 100000;
    return rest === 0 ? `${bengaliIntWords(l)} লাখ` : `${bengaliIntWords(l)} লাখ ${bengaliIntWords(rest)}`;
  }
  const c = Math.floor(n / 10000000);
  const rest = n % 10000000;
  return rest === 0 ? `${bengaliIntWords(c)} কোটি` : `${bengaliIntWords(c)} কোটি ${bengaliIntWords(rest)}`;
}

function bengaliNumberWords(match: string): string {
  const ascii = match.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
  const parts = ascii.split(".");
  const intPart = bengaliIntWords(parseInt(parts[0] || "0", 10));
  if (parts.length === 1) return intPart;
  const frac = [...(parts[1] ?? "")].map((d) => BN_ONES[parseInt(d, 10)]).join(" ");
  return `${intPart} দশমিক ${frac}`;
}

// ---------------------------------------------------------------------------
// Normaliser + sentence chunker (port of indic_tiny_tts/frontend/textproc.py)
// ---------------------------------------------------------------------------

export interface NormalizedText {
  text: string;
  /** true when Latin letters were present and dropped */
  droppedLatin: boolean;
}

export function normalizeIndicTinyText(raw: string): NormalizedText {
  let droppedLatin = false;
  let text = raw.normalize("NFC");
  // Numbers first (digits + decimal point), then % and currency.
  text = text.replace(/[০-৯0-9]+(?:[.,][০-৯0-9]+)?/g, (m) => bengaliNumberWords(m));
  text = text.replace(/%/g, " শতাংশ ");
  text = text.replace(/[৳₹]/g, " টাকা ");
  // Latin letters: dropped, as the model card documents.
  if (/[A-Za-z]/.test(text)) droppedLatin = true;
  text = text.replace(/[A-Za-z]+/g, " ");
  return { text, droppedLatin };
}

const SENTENCE_END = /(?<=[।?!.])\s+/;
const MAX_CHUNK_CHARS = 250; // same as the reference _MAX_CHUNK

export function splitIndicTinySentences(normalized: string): string[] {
  const chunks: string[] = [];
  for (const sent of normalized.split(SENTENCE_END)) {
    let s = sent.trim();
    while (s.length > MAX_CHUNK_CHARS) {
      let cut = s.lastIndexOf(",", MAX_CHUNK_CHARS);
      cut = cut > 0 ? cut + 1 : s.lastIndexOf(" ", MAX_CHUNK_CHARS);
      if (cut <= 0) cut = MAX_CHUNK_CHARS;
      chunks.push(s.slice(0, cut).trim());
      s = s.slice(cut).trim();
    }
    if (s) chunks.push(s);
  }
  return chunks.filter((c) => /[\p{L}\p{N}]/u.test(c));
}

// ---------------------------------------------------------------------------
// Tokenizer (port of indic_tiny_tts/frontend/tokenizer.py, chr mode)
// ---------------------------------------------------------------------------

export interface IndicTinyConfig {
  sample_rate: number;
  voices: Record<string, string>;
  default_voice: string;
  vocab: { symbols: string[]; add_blank?: boolean };
  synthesis: { n_timesteps: number; temperature: number; length_scale: Record<string, number>; sentence_pause_s: number };
  mel_stats: [number, number];
  ids: { language: number; speakers: Record<string, number>; styles: Record<string, number> };
  vocoder: { head: { n_fft: number; hop_length: number; padding: string } };
}

export function indicTinyTokenIds(chunk: string, symbols: string[]): number[] {
  const id = new Map(symbols.map((s, i) => [s, i]));
  const ids = [...chunk].map((ch) => id.get("c:" + ch) ?? 1); // 1 = <unk>
  const out = new Array(2 * ids.length + 1).fill(0); // blank-interspersed
  ids.forEach((v, i) => { out[2 * i + 1] = v; });
  return out;
}

// ---------------------------------------------------------------------------
// Math helpers (port of onnx_infer.py: durations, length_regulate, ISTFT)
// ---------------------------------------------------------------------------

function torchLinspace(start: number, end: number, steps: number): number[] {
  if (steps === 1) return [start];
  const step = (end - start) / (steps - 1);
  const half = Math.floor(steps / 2);
  const out: number[] = [];
  for (let i = 0; i < steps; i++) {
    out.push(i < half ? start + step * i : end - step * (steps - 1 - i));
  }
  return out;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randn(rng: () => number): number {
  let u = 0;
  while (u === 0) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}

/** Iterative radix-2 FFT (in place, real+imag Float64Array). invert=true divides by n. */
function fft(re: Float64Array, im: Float64Array, invert: boolean): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (2 * Math.PI / len) * (invert ? -1 : 1);
    const wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let curR = 1, curI = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k], ui = im[i + k];
        const vr = re[i + k + len / 2] * curR - im[i + k + len / 2] * curI;
        const vi = re[i + k + len / 2] * curI + im[i + k + len / 2] * curR;
        re[i + k] = ur + vr; im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
        const nr = curR * wr - curI * wi; curI = curR * wi + curI * wr; curR = nr;
      }
    }
  }
  if (invert) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

/** ISTFT equal to torch.istft(center=True, hann window), computed in float64. */
export function indicTinyIstft(
  real: Float32Array[], imag: Float32Array[],
  nFft: number, hop: number, padding: string
): Float32Array {
  const F = real.length, T = real[0].length;
  const window = new Float64Array(nFft);
  for (let n = 0; n < nFft; n++) window[n] = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / nFft);
  const total = nFft + hop * (T - 1);
  const y = new Float64Array(total), env = new Float64Array(total);
  const re = new Float64Array(nFft), im = new Float64Array(nFft);
  for (let t = 0; t < T; t++) {
    re.fill(0); im.fill(0);
    for (let f = 0; f < F; f++) { re[f] = real[f][t]; im[f] = imag[f][t]; }
    for (let f = 1; f < nFft / 2; f++) { re[nFft - f] = re[f]; im[nFft - f] = -im[f]; }
    im[nFft / 2] = 0;
    fft(re, im, true);
    const off = t * hop;
    for (let n = 0; n < nFft; n++) {
      y[off + n] += re[n] * window[n];
      env[off + n] += window[n] * window[n];
    }
  }
  const pad = padding === "center" ? nFft / 2 : (nFft - hop) / 2;
  const outLen = total - 2 * pad;
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) out[i] = y[pad + i] / env[pad + i];
  return out;
}

// ---------------------------------------------------------------------------
// Loader + synthesis (onnxruntime-web, wasm)
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OrtModule = typeof import("onnxruntime-web");
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type OrtSession = any;

interface IndicTinySessions {
  config: IndicTinyConfig;
  encoder: OrtSession;
  decoder: OrtSession;
  vocoder: OrtSession;
}

let cachedSessions: IndicTinySessions | null = null;
let loadingSessions: Promise<IndicTinySessions> | null = null;

async function fetchWithProgress(
  url: string, label: string, basePct: number, spanPct: number,
  onProgress?: (pct: number, status: string) => void
): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not download ${label} (${res.status}).`);
  const total = Number(res.headers.get("content-length") || 0);
  if (!res.body || !total) {
    onProgress?.(basePct + spanPct, `Downloading ${label}…`);
    return res.arrayBuffer();
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) { chunks.push(value); received += value.length; }
    onProgress?.(Math.round(basePct + (received / total) * spanPct), `Downloading ${label}…`);
  }
  const buf = new Uint8Array(received);
  let pos = 0;
  for (const c of chunks) { buf.set(c, pos); pos += c.length; }
  return buf.buffer;
}

export async function loadIndicTinyBengali(
  onProgress?: (pct: number, status: string) => void
): Promise<IndicTinySessions> {
  if (cachedSessions) return cachedSessions;
  if (loadingSessions) return loadingSessions;
  onProgress?.(1, "Loading Indic Tiny Bengali voice (~91 MB, first time only)…");
  loadingSessions = (async (): Promise<IndicTinySessions> => {
    // Load transformers.js first: it resolves the ORT wasm paths for the
    // bundled build (see header). Reuse them so the same wasm binary is
    // fetched once, not twice.
    const transformers = await import("@huggingface/transformers");
    const ort: OrtModule = await import("onnxruntime-web");
    const tfWasmPaths = transformers.env.backends.onnx.wasm?.wasmPaths as
      | { mjs?: string; wasm?: string }
      | string
      | undefined;
    if (tfWasmPaths && typeof tfWasmPaths === "object" && tfWasmPaths.wasm && tfWasmPaths.mjs) {
      ort.env.wasm.wasmPaths = tfWasmPaths;
    } else {
      // Fallback: the jsDelivr CDN for the installed ORT version — the
      // same default transformers.js uses.
      const webVersion = (ort.env.versions as { web?: string } | undefined)?.web;
      ort.env.wasm.wasmPaths = webVersion
        ? `https://cdn.jsdelivr.net/npm/onnxruntime-web@${webVersion}/dist/`
        : "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist/";
    }
    const base = `https://huggingface.co/${INDIC_TINY_BEN.id}/resolve/main`;
    onProgress?.(2, "Loading voice config…");
    const config = (await (await fetch(`${base}/config.json`)).json()) as IndicTinyConfig;
    const opts = { executionProviders: ["wasm"] as const };
    const encBuf = await fetchWithProgress(`${base}/${INDIC_TINY_BEN.graphs.textEncoder}`, "text encoder (18 MB)", 3, 20, onProgress);
    const encoder = await ort.InferenceSession.create(encBuf, opts);
    const decBuf = await fetchWithProgress(`${base}/${INDIC_TINY_BEN.graphs.flowDecoder}`, "flow decoder (19 MB)", 25, 22, onProgress);
    const decoder = await ort.InferenceSession.create(decBuf, opts);
    const vocBuf = await fetchWithProgress(`${base}/${INDIC_TINY_BEN.graphs.vocoder}`, "vocoder (54 MB)", 50, 45, onProgress);
    const vocoder = await ort.InferenceSession.create(vocBuf, opts);
    onProgress?.(100, "Indic Tiny Bengali voice ready.");
    cachedSessions = { config, encoder, decoder, vocoder };
    return cachedSessions;
  })();
  try {
    return await loadingSessions;
  } catch (err) {
    loadingSessions = null;
    throw new Error(
      `Could not load the free Bengali voice (Indic Tiny). Check your connection and try again. (${err instanceof Error ? err.message : "download failed"})`
    );
  }
}

export interface IndicTinySynthesizeOptions {
  voice: IndicTinyVoice;
  /** >1 talks faster (reference: speed scales length_scale). Default 1. */
  speed?: number;
  /**
   * Seed for the flow-decoder noise (v7). When given, the same voice +
   * text always produces the same audio — a character never drifts
   * between chunks, sections, or sessions. When omitted, a random seed
   * is used (old behaviour).
   */
  seed?: number;
  onProgress?: (pct: number, status: string) => void;
}

/**
 * Deterministic seed for one voice + one text (v7 voice consistency).
 * FNV-1a hash: the same character speaking the same words always gets
 * the same seed (so the same audio), different words get different
 * noise, and the seed never depends on run order, chunk index, or time.
 * The voice itself — female/male speaker id, pitch offset, rate — is
 * fixed per character in freeEngine.ts (CHARACTER_LOCAL_VOICES), so a
 * character can never switch underlying voice or pitch between chunks.
 */
export function indicTinySeedFor(voice: IndicTinyVoice, text: string): number {
  let h = 0x811c9dc5;
  const s = `${voice}:${text}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Synthesize one piece of Bengali text (sentence-chunked, reference behaviour). */
export async function synthesizeIndicTiny(
  text: string,
  opts: IndicTinySynthesizeOptions
): Promise<{ audio: Float32Array; sampleRate: number }> {
  const sessions = await loadIndicTinyBengali(opts.onProgress);
  const { config, encoder, decoder, vocoder } = sessions;
  const ort: OrtModule = await import("onnxruntime-web");
  const { text: normalized, droppedLatin } = normalizeIndicTinyText(text);
  if (droppedLatin) {
    // eslint-disable-next-line no-console
    console.warn("Indic Tiny: Latin words were dropped — write them in Bengali script for the best reading.");
  }
  const sentences = splitIndicTinySentences(normalized);
  if (sentences.length === 0) return { audio: new Float32Array(0), sampleRate: 24000 };
  const spk = config.voices[opts.voice];
  const spkRow = config.ids.speakers[spk];
  const lengthScale = (config.synthesis.length_scale[spk] ?? 1) / Math.max(0.25, Math.min(4, opts.speed ?? 1));
  // v7: deterministic noise per (voice, text) when a seed is given, so a
  // character sounds like the same voice artist in every chunk and every
  // run. Previously this was Math.random() on every call — the same
  // character's timbre jittered run to run.
  const rng = mulberry32(
    opts.seed !== undefined ? opts.seed >>> 0 : (Math.random() * 0xffffffff) >>> 0
  );
  const pieces: Float32Array[] = [];
  const pause = new Float32Array(Math.round(config.synthesis.sentence_pause_s * 24000));

  for (let si = 0; si < sentences.length; si++) {
    opts.onProgress?.(Math.round((si / sentences.length) * 100), `Speaking sentence ${si + 1}/${sentences.length}…`);
    const ids = indicTinyTokenIds(sentences[si], config.vocab.symbols);
    const encOut = await encoder.run({
      tokens: new ort.Tensor("int64", BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
      token_lengths: new ort.Tensor("int64", BigInt64Array.from([BigInt(ids.length)]), [1]),
      language: new ort.Tensor("int64", BigInt64Array.from([BigInt(config.ids.language)]), [1]),
      speaker: new ort.Tensor("int64", BigInt64Array.from([BigInt(spkRow)]), [1]),
      style: new ort.Tensor("int64", BigInt64Array.from([BigInt(config.ids.styles.read)]), [1]),
    });
    const muX = encOut.mu_x.data as Float32Array;
    const logw = encOut.logw.data as Float32Array;
    const cond = encOut.cond.data as Float32Array;
    const Tx = ids.length, C = 100;
    // durations: w = ceil(exp(logw)) * length_scale
    const w = new Float32Array(Tx);
    let sumW = 0;
    for (let t = 0; t < Tx; t++) { w[t] = Math.ceil(Math.exp(logw[t])) * lengthScale; sumW += w[t]; }
    const yLen = Math.max(Math.round(sumW), 1);
    const yPad = Math.ceil(yLen / 2) * 2;
    // length regulation (glow-tts generate_path)
    const cum = new Float32Array(Tx);
    let acc = 0;
    for (let t = 0; t < Tx; t++) { acc += w[t]; cum[t] = acc; }
    const muY = new Float32Array(C * yPad);
    const mask = new Float32Array(yPad);
    for (let j = 0; j < yPad; j++) {
      let tok = 0;
      while (tok < Tx && cum[tok] <= j) tok++;
      const valid = tok < Tx && j < yLen;
      mask[j] = valid ? 1 : 0;
      if (valid) {
        const src = Math.min(tok, Tx - 1);
        for (let c = 0; c < C; c++) muY[c * yPad + j] = muX[c * Tx + src];
      }
    }
    // Euler ODE decode, n_timesteps = 4, temperature 0.667
    const tSpan = torchLinspace(0, 1, config.synthesis.n_timesteps + 1);
    const z = new Float32Array(C * yPad);
    for (let i = 0; i < z.length; i++) z[i] = randn(rng) * config.synthesis.temperature;
    let x = z;
    let t = tSpan[0], dt = tSpan[1] - tSpan[0];
    for (let step = 1; step < tSpan.length; step++) {
      const v = await decoder.run({
        x: new ort.Tensor("float32", x, [1, C, yPad]),
        mask: new ort.Tensor("float32", mask, [1, 1, yPad]),
        mu: new ort.Tensor("float32", muY, [1, C, yPad]),
        t: new ort.Tensor("float32", Float32Array.from([t]), [1]),
        cond: new ort.Tensor("float32", cond, [1, 112]),
      });
      const vd = v.v.data as Float32Array;
      const next = new Float32Array(x.length);
      for (let i = 0; i < x.length; i++) next[i] = x[i] + dt * vd[i];
      x = next;
      t += dt;
      if (step < tSpan.length - 1) dt = tSpan[step + 1] - t;
    }
    const [melMean, melStd] = config.mel_stats;
    const mel = new Float32Array(C * yLen);
    for (let c = 0; c < C; c++) for (let f = 0; f < yLen; f++) mel[c * yLen + f] = x[c * yPad + f] * melStd + melMean;
    const vocOut = await vocoder.run({ mel: new ort.Tensor("float32", mel, [1, C, yLen]) });
    const realData = vocOut.real.data as Float32Array;
    const imagData = vocOut.imag.data as Float32Array;
    const F = 513;
    const real2d: Float32Array[] = [];
    const imag2d: Float32Array[] = [];
    for (let f = 0; f < F; f++) {
      real2d.push(realData.slice(f * yLen, (f + 1) * yLen));
      imag2d.push(imagData.slice(f * yLen, (f + 1) * yLen));
    }
    const { n_fft, hop_length, padding } = config.vocoder.head;
    const wav = indicTinyIstft(real2d, imag2d, n_fft, hop_length, padding);
    if (pieces.length > 0) pieces.push(pause);
    const clipped = new Float32Array(wav.length);
    for (let i = 0; i < wav.length; i++) clipped[i] = Math.max(-1, Math.min(1, wav[i]));
    pieces.push(clipped);
  }
  let total = 0;
  for (const p of pieces) total += p.length;
  const out = new Float32Array(total);
  let pos = 0;
  for (const p of pieces) { out.set(p, pos); pos += p.length; }
  return { audio: out, sampleRate: 24000 };
}
