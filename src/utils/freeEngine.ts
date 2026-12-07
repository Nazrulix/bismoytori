/**
 * Bismoytori Voice Studio — FREE ENGINE (no API key, no credits, no cloud calls)
 * =================================================================================
 * Default path for all narration in Free Mode. Everything here runs on the user's
 * own device in the browser:
 *
 *   Bengali TTS (primary) : Indic Tiny TTS Bengali (sulabhkatiyar/indic-tiny-tts-bengali,
 *                           Matcha-TTS, 22.5M params, female+male, CC-BY-4.0) —
 *                           the best-rated free Bengali model on FLORES-200
 *                           (2.10% CER vs MMS 4.86%). Loaded in-browser as
 *                           three ONNX graphs via onnxruntime-web — see
 *                           src/utils/indicTiny.ts (a port of the model's own
 *                           ONNX runtime, verified against its reference).
 *   Bengali TTS (fallback) : Meta MMS Bengali (facebook/mms-tts-ben, VITS, CC-BY-NC 4.0)
 *                           loaded through @huggingface/transformers.js from the
 *                           community ONNX conversion "payam1394/traxlate-mms-tts-ben"
 *                           (fp32/q8, transformers.js tag, 153 MB). One native voice;
 *                           the 5 studio characters are distinguished with pitch /
 *                           rate offsets (see CHARACTER_LOCAL_VOICES) and the
 *                           existing 6-band EQ — the UI says so honestly.
 *   English TTS           : Kokoro-82M (onnx-community/Kokoro-82M-v1.0-ONNX, kokoro-js,
 *                           Apache 2.0, q8 ~92 MB). English (+Mandarin) ONLY — it
 *                           cannot read Bengali script, so it is only offered when
 *                           languageMode is "english".
 *   Instant preview       : Web Speech API (speechSynthesis) Bengali voice, when the
 *                           device has one. Preview-only: the browser cannot capture
 *                           its output, so it can never be exported as MP3.
 *   Local LLM             : WebLLM (@mlc-ai/web-llm, Apache 2.0) — see localLlm.ts.
 *   Music & SFX           : procedural Web Audio synthesis (see generateAmbientBedBuffer
 *                           in audioMastering.ts + generateOneShotSfx below). No files,
 *                           no downloads, no API.
 *
 * 60-minute generation: text is split into ~180-word chunks, each chunk is
 * synthesized in turn, saved to IndexedDB as it finishes (so a reload never
 * loses work), and joined into one mastered AudioBuffer for export. Pause /
 * resume / cancel are honoured between chunks.
 */

import type { VoiceName } from "../types/voice";

// ---------------------------------------------------------------------------
// Voice mapping (honest: one local Bengali voice, characters differ by pitch/rate)
// ---------------------------------------------------------------------------

export interface LocalVoiceMapping {
  geminiVoice: VoiceName;
  characterName: string;
  /** semitone offset applied to the local Bengali voice */
  pitchSemitones: number;
  /** playback-rate multiplier (also affects pacing) */
  rate: number;
  /** gain offset in dB */
  gainDb: number;
  note: string;
}

export const CHARACTER_LOCAL_VOICES: LocalVoiceMapping[] = [
  // v7 voice-artist consistency: this table is a module-level constant —
  // one fixed voice, pitch offset, rate and gain per character, used in
  // every chunk, every section and every run. Nothing here is re-picked,
  // randomised, or varied per chunk, so a character can never drift or
  // switch underlying voice (female/male) mid-audiobook. Indic Tiny's
  // flow-decoder noise is additionally seeded per (voice, text) — see
  // indicTinySeedFor in indicTiny.ts. The mastering chain applies its
  // pitch/speed settings once to the finished mix, never per chunk.
  { geminiVoice: "Kore", characterName: "Ananya", pitchSemitones: 2, rate: 1.0, gainDb: 0, note: "Local Bengali voice · brightened +2 st" },
  { geminiVoice: "Charon", characterName: "Arjun", pitchSemitones: -3, rate: 0.95, gainDb: 1, note: "Local Bengali voice · deepened −3 st, slower" },
  { geminiVoice: "Puck", characterName: "Rafi", pitchSemitones: 4, rate: 1.08, gainDb: 0, note: "Local Bengali voice · brightened +4 st, livelier" },
  { geminiVoice: "Fenrir", characterName: "Debraj", pitchSemitones: -5, rate: 0.92, gainDb: 1.5, note: "Local Bengali voice · deepened −5 st, slowest" },
  { geminiVoice: "Zephyr", characterName: "Tania", pitchSemitones: 3, rate: 1.05, gainDb: 0, note: "Local Bengali voice · brightened +3 st, gentle" },
];

export function localVoiceFor(geminiVoice: VoiceName): LocalVoiceMapping {
  return (
    CHARACTER_LOCAL_VOICES.find((m) => m.geminiVoice === geminiVoice) ??
    CHARACTER_LOCAL_VOICES[0]
  );
}

/** Kokoro voices (English only). af_heart = warm female, am_adam = deep male. */
export const KOKORO_VOICES: Record<VoiceName, string> = {
  Kore: "af_heart",
  Charon: "am_adam",
  Puck: "am_echo",
  Fenrir: "am_michael",
  Zephyr: "af_bella",
};

// ---------------------------------------------------------------------------
// Model registry (exact ids, verified against Hugging Face / npm, Dec 2026)
// ---------------------------------------------------------------------------

export const FREE_MODELS = {
  /** transformers.js ONNX conversion of facebook/mms-tts-ben (VITS, CC-BY-NC 4.0) */
  mmsBen: {
    id: "payam1394/traxlate-mms-tts-ben",
    canonical: "facebook/mms-tts-ben",
    kind: "Bengali TTS · VITS",
    licence: "CC-BY-NC 4.0",
    downloadMB: 153,
    sampleRate: 16000,
  },
  kokoro: {
    id: "onnx-community/Kokoro-82M-v1.0-ONNX",
    kind: "English TTS · Kokoro-82M",
    licence: "Apache 2.0",
    downloadMB: 92,
    sampleRate: 24000,
  },
  /** Default Bengali engine (v2): wired in via src/utils/indicTiny.ts. */
  indicTinyBen: {
    id: "sulabhkatiyar/indic-tiny-tts-bengali",
    kind: "Bengali TTS · Matcha-TTS 22.5M (female+male)",
    licence: "CC-BY-4.0",
    downloadMB: 91,
    sampleRate: 24000,
    status: "wired" as const,
  },
} as const;

export type FreeEngineId = "local-indic-ben" | "local-mms-ben" | "local-kokoro-en" | "local-speech" | "gemini-optional";

export const FREE_ENGINE_LABELS: Record<FreeEngineId, string> = {
  "local-indic-ben": "Free · Bengali (Indic Tiny, on-device)",
  "local-mms-ben": "Free · Bengali (MMS, on-device)",
  "local-kokoro-en": "Free · English (Kokoro-82M, on-device)",
  "local-speech": "Instant preview · Device voice (no export)",
  "gemini-optional": "Gemini (optional · needs your own key)",
};

// ---------------------------------------------------------------------------
// Duration / word-count estimation
// ---------------------------------------------------------------------------

export const BENGALI_NARRATION_WPM = 150; // measured-ish: 140–160 wpm for Bengali narration

export function countWords(text: string): number {
  const clean = stripScriptTags(text).trim();
  if (!clean) return 0;
  return clean.split(/\s+/).length;
}

export function estimateDurationSec(wordCount: number, wpm = BENGALI_NARRATION_WPM): number {
  return Math.round((wordCount / wpm) * 60);
}

export function wordsNeededForMinutes(minutes: number, wpm = BENGALI_NARRATION_WPM): number {
  return Math.round(minutes * wpm);
}

export function formatDurationSec(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    return `${h}h ${String(m % 60).padStart(2, "0")}m ${String(rem).padStart(2, "0")}s`;
  }
  return `${m}m ${String(rem).padStart(2, "0")}s`;
}

// ---------------------------------------------------------------------------
// Script parsing — respects the studio's XML tags, mapped to local parameters
// ---------------------------------------------------------------------------

export interface ScriptSegment {
  text: string;
  /** silence to insert after this segment, seconds */
  pauseAfterSec: number;
  /** rate multiplier for this segment (Slow/Fast tags) */
  rate: number;
  /** gain multiplier (Whisper = quieter) */
  gain: number;
  whisper: boolean;
  emotion?: string;
  /**
   * Voice for this segment, from a <Character> wrapper tag (v7 per-part
   * character assignment). Undefined = the chunk's default narrator voice.
   */
  voice?: VoiceName;
}

/**
 * Character tag name (English, Bangla, or Gemini voice name) -> the voice
 * the free engines synthesise with. The 5 studio characters map to 2 real
 * Bengali voices (Indic Tiny female/male) plus distinct pitch/rate per
 * character (see CHARACTER_LOCAL_VOICES), so each character still sounds
 * clearly different.
 */
export const CHARACTER_TAG_TO_VOICE: Record<string, VoiceName> = {
  ananya: "Kore",
  "অনন্যা": "Kore",
  kore: "Kore",
  arjun: "Charon",
  "অর্জুন": "Charon",
  charon: "Charon",
  rafi: "Puck",
  "রাফি": "Puck",
  puck: "Puck",
  debraj: "Fenrir",
  "দেবরাজ": "Fenrir",
  fenrir: "Fenrir",
  tania: "Zephyr",
  "তানিয়া": "Zephyr",
  zephyr: "Zephyr",
};

export function voiceForCharacterTag(tagName: string): VoiceName | null {
  return CHARACTER_TAG_TO_VOICE[tagName.trim().toLowerCase()] ?? null;
}

/** Tags the parser understands. Unknown tags are stripped, never spoken. */
const PAUSE_RE = /<pause(?::|=)?\s*(\d+(?:\.\d+)?)\s*s?\s*\/?>/gi;

export function stripScriptTags(text: string): string {
  return text
    .replace(PAUSE_RE, " ")
    .replace(/<\/?(breath|sigh|laugh|cough)\s*\/?>/gi, " ")
    .replace(/<[^>]{1,48}>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseScriptSegments(raw: string): ScriptSegment[] {
  const segments: ScriptSegment[] = [];
  // Split on EVERY tag so inline tags mid-sentence (e.g. <Whisper> after a
  // comma) are honoured too — splitting only on <pause> tags silently
  // stripped a <Whisper>/<Slow>/<emotion> that did not follow a pause
  // without ever changing rate/gain.
  const parts = raw.split(/(<[^>]{1,64}>)/g);
  let pendingPause = 0;
  let rate = 1;
  let gain = 1;
  let whisper = false;
  let emotion: string | undefined;
  // v7: a <Character> wrapper switches the voice for the segments that
  // follow it, until its closing tag (or the next character tag).
  let voice: VoiceName | undefined;

  for (const part of parts) {
    if (!part) continue;
    const trimmed = part.trim();
    if (trimmed.startsWith("<") && trimmed.endsWith(">")) {
      const pauseMatch = trimmed.match(/<pause(?::|=)?\s*(\d+(?:\.\d+)?)\s*s?\s*\/?>/i);
      if (pauseMatch) {
        pendingPause = Math.min(2, Math.max(0.25, Number(pauseMatch[1]) || 0.5));
        continue;
      }
      const tagName = trimmed.replace(/[<>/]/g, "").trim().split(/\s+/)[0]?.toLowerCase() ?? "";
      const isClosing = trimmed.startsWith("</");
      if (isClosing) {
        if (tagName === "slow" || tagName === "fast") rate = 1;
        if (tagName === "whisper") { whisper = false; gain = 1; }
        // Closing a character wrapper hands the voice back to the narrator.
        if (voiceForCharacterTag(tagName)) voice = undefined;
        continue;
      }
      const charVoice = voiceForCharacterTag(tagName);
      if (charVoice) {
        voice = charVoice;
        continue;
      }
      if (tagName === "slow") rate = 0.85;
      else if (tagName === "fast") rate = 1.15;
      else if (tagName === "whisper") { whisper = true; gain = 0.55; }
      else if (tagName === "breath" || tagName === "sigh") {
        pendingPause = Math.max(pendingPause, 0.5);
      } else if (["nostalgic", "suspense", "melancholy", "warm_joy", "sarcastic", "urgent", "furious", "awe", "tender", "romantic", "fearful", "confident", "disgust", "playful"].includes(tagName)) {
        emotion = tagName;
      }
      // Unknown tags are dropped, never spoken.
      continue;
    }
    const text = stripScriptTags(part);
    if (!text) continue;
    segments.push({ text, pauseAfterSec: pendingPause, rate, gain, whisper, emotion, voice });
    pendingPause = 0;
  }
  return segments;
}

// ---------------------------------------------------------------------------
// Chunking for long-form generation
// ---------------------------------------------------------------------------

export interface TextChunk {
  index: number;
  text: string;
  words: number;
  /** chapter number (1-based), derived from headings / every N words */
  chapter: number;
  /**
   * Voice for this chunk, from a <Character> wrapper around its section
   * (v7 per-part character assignment). Undefined = default narrator.
   */
  characterVoice?: VoiceName;
}

/**
 * Split the raw script into character turns: a turn is the text between
 * <Character> ... </Character> wrapper tags (or un-wrapped text, voice
 * null). The wrapper tags themselves are removed from the turn text —
 * the voice travels on the turn instead — while emotion/delivery/pause
 * tags are kept for parseScriptSegments to honour.
 */
function splitIntoCharacterTurns(
  rawText: string
): Array<{ voice: VoiceName | null; text: string }> {
  const turns: Array<{ voice: VoiceName | null; text: string }> = [];
  const tagRe = /<\/?[^>]{1,64}>/g;
  let currentVoice: VoiceName | null = null;
  let current = "";
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  const flush = () => {
    if (current.trim()) turns.push({ voice: currentVoice, text: current });
    current = "";
  };
  while ((m = tagRe.exec(rawText)) !== null) {
    const tag = m[0];
    const isClosing = tag.startsWith("</");
    const name = tag
      .replace(/[<>/]/g, "")
      .trim()
      .split(/[\s:=]/)[0]
      ?.toLowerCase() ?? "";
    const charVoice = voiceForCharacterTag(name);
    if (!charVoice) {
      // Not a character tag: keep it in the current turn's text.
      current += rawText.slice(lastIdx, m.index + tag.length);
      lastIdx = m.index + tag.length;
      continue;
    }
    current += rawText.slice(lastIdx, m.index);
    if (isClosing) {
      flush();
      currentVoice = null;
    } else {
      flush();
      currentVoice = charVoice;
    }
    lastIdx = m.index + tag.length;
  }
  current += rawText.slice(lastIdx);
  flush();
  return turns.length > 0 ? turns : [{ voice: null, text: rawText }];
}

export function splitScriptIntoChunks(
  rawText: string,
  targetWords = 180,
  chapterWords = 1500
): TextChunk[] {
  // Chunk inside each character turn, never across one, so a chunk (and
  // the voice it is generated with) always belongs to one character.
  const chunks: TextChunk[] = [];
  let totalWords = 0;
  for (const turn of splitIntoCharacterTurns(rawText)) {
    const clean = stripScriptTags(turn.text);
    if (!clean) continue;
    // Sentence-aware split: keep sentences whole.
    const sentences = clean.match(/[^।.!?]+[।.!?]+["'”’)]?\s*/g) ?? [clean];
    let current = "";
    let currentWords = 0;
    const flush = () => {
      if (!current.trim()) return;
      const words = current.trim().split(/\s+/).length;
      totalWords += words;
      chunks.push({
        index: chunks.length,
        text: current.trim(),
        words,
        chapter: Math.max(1, Math.floor(totalWords / chapterWords) + 1),
        characterVoice: turn.voice ?? undefined,
      });
      current = "";
      currentWords = 0;
    };
    // A single sentence longer than the target (e.g. unpunctuated text) is
    // hard-split at word boundaries so no chunk can grow unbounded.
    const expanded: string[] = [];
    for (const s of sentences) {
      const words = s.trim().split(/\s+/);
      if (words.length <= targetWords) {
        expanded.push(s.trim());
        continue;
      }
      for (let i = 0; i < words.length; i += targetWords) {
        expanded.push(words.slice(i, i + targetWords).join(" "));
      }
    }
    for (const s of expanded) {
      const w = s.trim().split(/\s+/).length;
      if (currentWords + w > targetWords && currentWords > 0) flush();
      current += (current ? " " : "") + s.trim();
      currentWords += w;
    }
    flush();
  }
  return chunks;
}

// ---------------------------------------------------------------------------
// IndexedDB chunk store — resume after reload, never lose finished chunks
// ---------------------------------------------------------------------------

const IDB_NAME = "bismoytori-free";
const IDB_STORE = "chunks";
const IDB_VERSION = 1;

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB unavailable"));
  });
}

async function idbPut(key: string, value: ArrayBuffer): Promise<void> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(value, key);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

async function idbGet(key: string): Promise<ArrayBuffer | null> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const req = db.transaction(IDB_STORE, "readonly").objectStore(IDB_STORE).get(key);
    req.onsuccess = () => { db.close(); resolve((req.result as ArrayBuffer) ?? null); };
    req.onerror = () => { db.close(); reject(req.error); };
  });
}

async function idbDeletePrefix(prefix: string): Promise<void> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    const store = tx.objectStore(IDB_STORE);
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) return;
      if (String(cursor.key).startsWith(prefix)) store.delete(cursor.key);
      cursor.continue();
    };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

// ---------------------------------------------------------------------------
// Local TTS loaders (lazy, cached, with progress)
// ---------------------------------------------------------------------------

export type EngineStatus =
  | "not-loaded"
  | "loading"
  | "ready"
  | "error"
  | "unavailable";

export interface EngineState {
  status: EngineStatus;
  progress: number; // 0..100
  message: string;
  sampleRate: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type TransformersPipeline = (text: string) => Promise<{ audio: Float32Array; sampling_rate: number }>;

let mmsPipeline: TransformersPipeline | null = null;
let mmsLoading: Promise<TransformersPipeline> | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let kokoroTts: any | null = null;
let kokoroLoading: Promise<unknown> | null = null;

export async function loadMmsBengali(
  onProgress?: (pct: number, status: string) => void
): Promise<TransformersPipeline> {
  if (mmsPipeline) return mmsPipeline;
  if (mmsLoading) return mmsLoading;
  onProgress?.(2, "Loading Bengali voice (MMS, ~153 MB, first time only)…");
  mmsLoading = (async () => {
    const transformers = await import("@huggingface/transformers");
    // transformers.js v4: pipeline(task, model, { dtype, device, progress_callback })
    const pipe = await transformers.pipeline(
      "text-to-speech",
      FREE_MODELS.mmsBen.id,
      {
        dtype: "q8",
        device: "webgpu",
        progress_callback: (p: { progress?: number; status?: string }) => {
          if (typeof p?.progress === "number") {
            onProgress?.(Math.round(p.progress), p.status ?? "Downloading voice…");
          }
        },
      } as Record<string, unknown>
    ).catch(async () => {
      // WebGPU unavailable on this device — fall back to WASM (slower, works everywhere).
      onProgress?.(5, "WebGPU unavailable — falling back to CPU (WASM)…");
      return transformers.pipeline(
        "text-to-speech",
        FREE_MODELS.mmsBen.id,
        {
          dtype: "q8",
          device: "wasm",
          progress_callback: (p: { progress?: number; status?: string }) => {
            if (typeof p?.progress === "number") {
              onProgress?.(Math.round(p.progress), p.status ?? "Downloading voice…");
            }
          },
        } as Record<string, unknown>
      );
    });
    onProgress?.(100, "Bengali voice ready.");
    mmsPipeline = pipe as unknown as TransformersPipeline;
    return mmsPipeline;
  })();
  try {
    return await mmsLoading;
  } catch (err) {
    mmsLoading = null;
    throw new Error(
      `Could not load the free Bengali voice (MMS). Check your connection and try again. (${err instanceof Error ? err.message : "download failed"})`
    );
  }
}

export async function loadKokoroEnglish(
  onProgress?: (pct: number, status: string) => void
): Promise<unknown> {
  if (kokoroTts) return kokoroTts;
  if (kokoroLoading) return kokoroLoading;
  onProgress?.(2, "Loading Kokoro English voice (~92 MB, first time only)…");
  kokoroLoading = (async () => {
    const { KokoroTTS } = await import("kokoro-js");
    const tts = await KokoroTTS.from_pretrained(FREE_MODELS.kokoro.id, {
      dtype: "q8",
      device: "wasm",
    });
    onProgress?.(100, "Kokoro English voice ready.");
    kokoroTts = tts;
    return tts;
  })();
  try {
    return await kokoroLoading;
  } catch (err) {
    kokoroLoading = null;
    throw new Error(
      `Could not load Kokoro English voice. (${err instanceof Error ? err.message : "download failed"})`
    );
  }
}

/** Web Speech API: instant, no download — preview only, cannot be exported. */
export function pickWebSpeechBengaliVoice(): SpeechSynthesisVoice | null {
  if (!("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang?.toLowerCase().startsWith("bn")) ??
    voices.find((v) => v.lang?.toLowerCase().includes("bengali")) ??
    null
  );
}

export function speakPreviewWebSpeech(
  text: string,
  opts: { rate?: number; pitch?: number } = {}
): void {
  if (!("speechSynthesis" in window)) {
    throw new Error("This browser has no built-in speech voices.");
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(stripScriptTags(text));
  utter.lang = "bn-BD";
  const voice = pickWebSpeechBengaliVoice();
  if (voice) utter.voice = voice;
  utter.rate = opts.rate ?? 1;
  utter.pitch = opts.pitch ?? 1;
  window.speechSynthesis.speak(utter);
}

// ---------------------------------------------------------------------------
// Chunk synthesis
// ---------------------------------------------------------------------------

export interface SynthesizeChunkOptions {
  engine: FreeEngineId;
  characterVoice: VoiceName;
  /** Mature / Deep Cinematic preset: slower, deeper, breath pauses */
  mature?: boolean;
  onProgress?: (pct: number, status: string) => void;
}

/** Pitch-shift by resampling (semitones). Duration changes slightly; the
 *  mastering chain in audioMastering.ts does the pitch-preserving version
 *  for the final joined audio — this keeps per-chunk synthesis fast. */
export function shiftPitchResample(samples: Float32Array, semitones: number): Float32Array {
  if (Math.abs(semitones) < 0.05) return samples;
  const ratio = Math.pow(2, semitones / 12);
  const outLen = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = samples[Math.min(idx, samples.length - 1)] ?? 0;
    const s1 = samples[Math.min(idx + 1, samples.length - 1)] ?? s0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

function applyGain(samples: Float32Array, gain: number): Float32Array {
  if (Math.abs(gain - 1) < 0.01) return samples;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) out[i] = samples[i] * gain;
  return out;
}

function silenceSec(sampleRate: number, seconds: number): Float32Array {
  return new Float32Array(Math.max(1, Math.round(sampleRate * seconds)));
}

function concatFloat32(parts: Float32Array[]): Float32Array<ArrayBuffer> {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Float32Array(total);
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

export async function synthesizeChunkFree(
  chunkText: string,
  opts: SynthesizeChunkOptions
): Promise<{ audio: Float32Array<ArrayBuffer>; sampleRate: number }> {
  const segments = parseScriptSegments(chunkText);
  const pieces: Float32Array[] = [];
  let sampleRate = 16000;

  for (const seg of segments) {
    // v7: each segment uses its own character's voice when the script
    // assigns one (<Character> wrapper), otherwise the chunk narrator.
    // That is what makes characters audibly different in the finished
    // audio: Indic Tiny female/male + a distinct pitch/rate per character.
    const voice = seg.voice ?? opts.characterVoice;
    const mapping = localVoiceFor(voice);
    let audio: Float32Array;
    if (opts.engine === "local-kokoro-en") {
      const tts = await loadKokoroEnglish(opts.onProgress) as {
        generate: (text: string, o: { voice: string; speed: number }) => Promise<{ audio: Float32Array; sampling_rate: number }>;
      };
      const out = await tts.generate(seg.text, {
        voice: KOKORO_VOICES[voice],
        speed: Math.max(0.5, Math.min(2, seg.rate * (opts.mature ? 0.95 : 1))),
      });
      audio = out.audio;
      sampleRate = out.sampling_rate || 24000;
    } else if (opts.engine === "local-indic-ben") {
      // Default (v2): Indic Tiny Bengali — two real voices, sentence-chunked
      // internally (see indicTiny.ts). Speed comes from the segment rate.
      const { loadIndicTinyBengali, synthesizeIndicTiny, INDIC_TINY_VOICE_FOR_CHARACTER, indicTinySeedFor } = await import("./indicTiny");
      await loadIndicTinyBengali(opts.onProgress);
      const indicVoice = INDIC_TINY_VOICE_FOR_CHARACTER[voice];
      const out = await synthesizeIndicTiny(seg.text, {
        voice: indicVoice,
        speed: Math.max(0.5, Math.min(2, seg.rate * (opts.mature ? 0.95 : 1))),
        // v7: fixed seed per (voice, text) — the same character always
        // sounds like the same voice artist, in every chunk and run.
        seed: indicTinySeedFor(indicVoice, seg.text),
      });
      audio = out.audio;
      sampleRate = out.sampleRate;
    } else {
      // Fallback: Bengali MMS.
      const pipe = await loadMmsBengali(opts.onProgress);
      const out = await pipe(seg.text);
      audio = out.audio;
      sampleRate = out.sampling_rate || 16000;
    }
    // Character identity: pitch offset (+ whisper gain). Per-segment
    // Slow/Fast rate is applied by the TTS call itself (Kokoro `speed`;
    // MMS has no rate control, so its segments keep natural timing and the
    // overall 0.95x mature rate is applied at mastering).
    const pitch = mapping.pitchSemitones + (opts.mature && (voice === "Charon" || voice === "Fenrir") ? -1.5 : 0);
    audio = shiftPitchResample(audio, pitch);
    audio = applyGain(audio, seg.gain * (seg.whisper ? 0.8 : 1));
    pieces.push(audio);
    const pause = seg.pauseAfterSec + (opts.mature && /[।.]$/.test(seg.text) ? 0.25 : 0);
    if (pause > 0) pieces.push(silenceSec(sampleRate, pause));
  }

  return { audio: concatFloat32(pieces), sampleRate };
}

// ---------------------------------------------------------------------------
// Long-form generation job (chunked, resumable, cancellable)
// ---------------------------------------------------------------------------

export interface FreeJobProgress {
  jobId: string;
  status: "running" | "paused" | "completed" | "cancelled" | "failed";
  phase: string;
  completedChunks: number;
  totalChunks: number;
  percent: number;
  elapsedSec: number;
  etaSec: number | null;
  wordsDone: number;
  totalWords: number;
  durationSecSoFar: number;
  error: string | null;
}

export interface FreeJobController {
  pause: () => void;
  resume: () => void;
  cancel: () => void;
  isPaused: () => boolean;
  isCancelled: () => boolean;
}

export function createFreeJobController(): FreeJobController & { waitWhilePaused: () => Promise<void>; signal: { cancelled: boolean } } {
  let paused = false;
  let cancelled = false;
  const signal = { cancelled: false };
  return {
    pause: () => { paused = true; },
    resume: () => { paused = false; },
    cancel: () => { cancelled = true; signal.cancelled = true; },
    isPaused: () => paused,
    isCancelled: () => cancelled,
    signal,
    waitWhilePaused: async () => {
      while (paused && !cancelled) {
        await new Promise((r) => setTimeout(r, 250));
      }
    },
  };
}

export interface SynthesizeLongOptions {
  jobId: string;
  text: string;
  engine: FreeEngineId;
  characterVoice: VoiceName;
  mature?: boolean;
  /** Resume from chunks already saved in IndexedDB for this jobId. */
  resume?: boolean;
  targetWordsPerChunk?: number;
  onProgress?: (p: FreeJobProgress) => void;
  controller?: ReturnType<typeof createFreeJobController>;
}

export async function synthesizeLongFree(
  opts: SynthesizeLongOptions
): Promise<{ audio: Float32Array<ArrayBuffer>; sampleRate: number; chunks: number; durationSec: number; voicesUsed: VoiceName[] }> {
  if (opts.engine === "local-speech") {
    throw new Error(
      "Device-voice preview cannot be exported. Load the free Bengali (Indic Tiny) voice to generate an audiobook file."
    );
  }
  const chunks = splitScriptIntoChunks(opts.text, opts.targetWordsPerChunk ?? 180);
  if (chunks.length === 0) throw new Error("No text to generate.");
  const totalWords = chunks.reduce((a, c) => a + c.words, 0);
  const controller = opts.controller ?? createFreeJobController();
  const startedAt = Date.now();
  const saved: Array<{ audio: Float32Array; sampleRate: number }> = new Array(chunks.length);
  let sampleRate = 16000;
  let wordsDone = 0;
  let durationSecSoFar = 0;
  const voicesUsed: VoiceName[] = [];

  const report = (status: FreeJobProgress["status"], phase: string, error: string | null = null) => {
    const elapsedSec = (Date.now() - startedAt) / 1000;
    const done = saved.filter(Boolean).length;
    const etaSec =
      done > 0 && status === "running"
        ? Math.round((elapsedSec / done) * (chunks.length - done))
        : null;
    opts.onProgress?.({
      jobId: opts.jobId,
      status,
      phase,
      completedChunks: done,
      totalChunks: chunks.length,
      percent: Math.round((done / chunks.length) * 100),
      elapsedSec: Math.round(elapsedSec),
      etaSec,
      wordsDone,
      totalWords,
      durationSecSoFar: Math.round(durationSecSoFar),
      error,
    });
  };

  for (let i = 0; i < chunks.length; i++) {
    await controller.waitWhilePaused();
    if (controller.isCancelled()) {
      report("cancelled", "Generation cancelled.");
      throw new Error("Generation cancelled by user.");
    }
    const key = `${opts.jobId}:chunk:${i}`;
    if (opts.resume) {
      const existing = await idbGet(key).catch(() => null);
      if (existing) {
        const view = new Float32Array(existing);
        saved[i] = { audio: view, sampleRate: 16000 };
        wordsDone += chunks[i].words;
        durationSecSoFar += view.length / 16000;
        report("running", `Resumed chunk ${i + 1}/${chunks.length} (already done)`);
        continue;
      }
    }
    report("running", `Synthesizing chunk ${i + 1}/${chunks.length} · Chapter ${chunks[i].chapter} · ${chunks[i].words} words`);
    // v7: a chunk assigned to a character is generated with that
    // character's voice; unassigned chunks use the narrator.
    const chunkVoice = chunks[i].characterVoice ?? opts.characterVoice;
    if (!voicesUsed.includes(chunkVoice)) voicesUsed.push(chunkVoice);
    const out = await synthesizeChunkFree(chunks[i].text, {
      engine: opts.engine,
      characterVoice: chunkVoice,
      mature: opts.mature,
    });
    sampleRate = out.sampleRate;
    saved[i] = out;
    wordsDone += chunks[i].words;
    durationSecSoFar += out.audio.length / out.sampleRate;
    // Persist immediately — a reload resumes from here.
    await idbPut(key, out.audio.buffer.slice(out.audio.byteOffset, out.audio.byteOffset + out.audio.byteLength) as ArrayBuffer).catch(() => undefined);
    report("running", `Chunk ${i + 1}/${chunks.length} done · ${formatDurationSec(durationSecSoFar)} so far`);
  }

  const joined = concatFloat32(saved.map((s) => s.audio));
  report("completed", `Finished ${chunks.length} chunks · ${formatDurationSec(joined.length / sampleRate)}`);
  return { audio: joined, sampleRate, chunks: chunks.length, durationSec: joined.length / sampleRate, voicesUsed };
}

/** Remove a finished job's saved chunks from IndexedDB. */
export async function clearFreeJobChunks(jobId: string): Promise<void> {
  await idbDeletePrefix(`${jobId}:chunk:`).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Procedural one-shot SFX (no files, no downloads)
// ---------------------------------------------------------------------------

export type OneShotSfxKind = "door" | "footsteps" | "thunder-clap" | "birds";

export async function generateOneShotSfx(kind: OneShotSfxKind): Promise<AudioBuffer> {
  const sampleRate = 44100;
  const durationSec = kind === "birds" ? 6 : kind === "footsteps" ? 4 : kind === "thunder-clap" ? 5 : 2.5;
  const length = Math.floor(sampleRate * durationSec);
  const offline = new OfflineAudioContext(1, length, sampleRate);
  const master = offline.createGain();
  master.gain.value = 0.9;
  master.connect(offline.destination);

  const noiseBuffer = () => {
    const buf = offline.createBuffer(1, length, sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < length; i++) ch[i] = Math.random() * 2 - 1;
    return buf;
  };

  if (kind === "door") {
    // Low thud + creak sweep.
    const osc = offline.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(180, 0);
    osc.frequency.exponentialRampToValueAtTime(55, 0.35);
    const g = offline.createGain();
    g.gain.setValueAtTime(0.9, 0);
    g.gain.exponentialRampToValueAtTime(0.001, 0.5);
    osc.connect(g); g.connect(master);
    osc.start(0); osc.stop(0.55);
    const creak = offline.createOscillator();
    creak.type = "sawtooth";
    creak.frequency.setValueAtTime(320, 0.15);
    creak.frequency.linearRampToValueAtTime(520, 0.9);
    const cg = offline.createGain();
    cg.gain.setValueAtTime(0.0001, 0.15);
    cg.gain.linearRampToValueAtTime(0.12, 0.4);
    cg.gain.linearRampToValueAtTime(0.0001, 1.1);
    const cf = offline.createBiquadFilter();
    cf.type = "bandpass"; cf.frequency.value = 900; cf.Q.value = 6;
    creak.connect(cf); cf.connect(cg); cg.connect(master);
    creak.start(0.15); creak.stop(1.2);
  } else if (kind === "footsteps") {
    for (let step = 0; step < 6; step++) {
      const t = step * 0.62;
      const src = offline.createBufferSource();
      src.buffer = noiseBuffer();
      const f = offline.createBiquadFilter();
      f.type = "lowpass"; f.frequency.value = 320;
      const g = offline.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.7, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t, Math.random() * 0.5, 0.3);
    }
  } else if (kind === "thunder-clap") {
    const src = offline.createBufferSource();
    src.buffer = noiseBuffer();
    const f = offline.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(400, 0);
    f.frequency.exponentialRampToValueAtTime(60, 4.5);
    const g = offline.createGain();
    g.gain.setValueAtTime(0.0001, 0);
    g.gain.linearRampToValueAtTime(1.0, 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, 4.8);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(0);
  } else {
    // Birds: a few chirp blips (sine glissandi).
    for (let b = 0; b < 7; b++) {
      const t = 0.2 + b * 0.75 + Math.random() * 0.2;
      const osc = offline.createOscillator();
      osc.type = "sine";
      const base = 2400 + Math.random() * 1400;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.linearRampToValueAtTime(base * 1.4, t + 0.12);
      osc.frequency.linearRampToValueAtTime(base * 0.9, t + 0.28);
      const g = offline.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.05);
      g.gain.linearRampToValueAtTime(0.0001, t + 0.32);
      osc.connect(g); g.connect(master);
      osc.start(t); osc.stop(t + 0.35);
    }
  }
  return offline.startRendering();
}

/** Tile a short bed buffer seamlessly to a target duration (crossfaded loops). */
export function loopBedToDuration(
  bed: Float32Array,
  sampleRate: number,
  targetSec: number
): Float32Array {
  const targetLen = Math.max(bed.length, Math.round(targetSec * sampleRate));
  const out = new Float32Array(targetLen);
  const fade = Math.min(Math.floor(sampleRate * 0.5), Math.floor(bed.length / 4));
  let pos = 0;
  while (pos < targetLen) {
    const copyLen = Math.min(bed.length, targetLen - pos);
    for (let i = 0; i < copyLen; i++) {
      let s = bed[i];
      if (pos > 0 && i < fade) s *= i / fade; // crossfade into the loop point
      out[pos + i] += s;
    }
    pos += copyLen;
  }
  return out;
}
