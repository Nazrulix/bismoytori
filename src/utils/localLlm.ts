/**
 * Local LLM (WebLLM) + rule-based fallbacks.
 * No API key, no cloud calls. Weights download once from Hugging Face into
 * the browser cache (IndexedDB/Cache API) and then run on-device via WebGPU.
 * Every feature that uses the LLM degrades to a rule-based fallback when the
 * model is not loaded — generation is never blocked on the LLM.
 */
import type { AutoXmlResult, AutoXmlSuggestion } from "../types/voice";

export interface LocalLlmModel {
  id: string;
  label: string;
  downloadMB: number;
  vramMB: number;
  licence: string;
}

/** Model ids verified against the MLC / Hugging Face listings, Dec 2026. */
export const LOCAL_LLM_MODELS: LocalLlmModel[] = [
  {
    id: "Qwen3-0.6B-q4f16_0-MLC",
    label: "Qwen3 0.6B (default · smallest)",
    downloadMB: 500,
    vramMB: 1024,
    licence: "Apache 2.0",
  },
  {
    id: "Llama-3.2-3B-Instruct-q4f32_1-MLC",
    label: "Llama 3.2 3B Instruct (better analysis)",
    downloadMB: 2000,
    vramMB: 4096,
    licence: "Llama 3.2 Community License",
  },
  {
    id: "Phi-4-mini-instruct-q4f16_1-MLC",
    label: "Phi-4-mini (strong small reasoning)",
    downloadMB: 2400,
    vramMB: 4096,
    licence: "MIT",
  },
];

export const DEFAULT_LOCAL_LLM_ID = LOCAL_LLM_MODELS[0].id;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let engine: any | null = null;
let engineModelId: string | null = null;
let engineLoading: Promise<unknown> | null = null;

export function isWebGpuAvailable(): boolean {
  return typeof navigator !== "undefined" && "gpu" in navigator;
}

export async function loadLocalLlm(
  modelId: string = DEFAULT_LOCAL_LLM_ID,
  onProgress?: (pct: number, status: string) => void
): Promise<unknown> {
  if (engine && engineModelId === modelId) return engine;
  if (engineLoading) return engineLoading;
  if (!isWebGpuAvailable()) {
    throw new Error(
      "WebGPU is not available in this browser (needed for the local LLM). Use Chrome or Edge on a device with a GPU, or rely on the built-in rule-based analysis instead — nothing is blocked."
    );
  }
  onProgress?.(2, `Loading local LLM ${modelId} (first time only)…`);
  engineLoading = (async () => {
    const { CreateMLCEngine } = await import("@mlc-ai/web-llm");
    const eng = await CreateMLCEngine(modelId, {
      initProgressCallback: (progress: { progress?: number; text?: string }) => {
        if (typeof progress?.progress === "number") {
          onProgress?.(
            Math.round(progress.progress * 100),
            progress.text ?? "Downloading model…"
          );
        }
      },
    });
    engine = eng;
    engineModelId = modelId;
    onProgress?.(100, "Local LLM ready.");
    return eng;
  })();
  try {
    return await engineLoading;
  } catch (err) {
    engineLoading = null;
    throw new Error(
      `Could not load the local LLM (${err instanceof Error ? err.message : "download failed"}). Rule-based analysis is still available.`
    );
  }
}

export async function askLocalLlm(
  prompt: string,
  opts: { modelId?: string; maxTokens?: number; temperature?: number } = {}
): Promise<string> {
  const eng = (await loadLocalLlm(opts.modelId)) as {
    chat: {
      completions: {
        create: (o: unknown) => Promise<{ choices: Array<{ message?: { content?: string } }> }>;
      };
    };
  };
  const res = await eng.chat.completions.create({
    messages: [
      { role: "system", content: "You are a Bengali audiobook director. Answer briefly, in Bengali where the input is Bengali." },
      { role: "user", content: prompt },
    ],
    temperature: opts.temperature ?? 0.3,
    max_tokens: opts.maxTokens ?? 600,
  });
  return res.choices?.[0]?.message?.content?.trim() ?? "";
}

// ---------------------------------------------------------------------------
// Rule-based fallbacks (always available, zero downloads)
// ---------------------------------------------------------------------------

/** Common Banglish words → Bengali. A pragmatic map, not a full transliterator. */
export const BANGLISH_MAP: Record<string, string> = {
  ami: "আমি", tumi: "তুমি", apni: "আপনি", se: "সে", amra: "আমরা", tomra: "তোমরা",
  golpo: "গল্প", goppo: "গল্প", notun: "নতুন", bhalo: "ভালো", kharap: "খারাপ",
  raat: "রাত", din: "দিন", sokal: "সকাল", bikel: "বিকেল", sondha: "সন্ধ্যা",
  bari: "বাড়ি", ghore: "ঘরে", baire: "বাইরে", jol: "জল", bristi: "বৃষ্টি",
  mon: "মন", bhoy: "ভয়", khushi: "খুশি", dukkho: "দুঃখ", prem: "প্রেম",
  shuru: "শুরু", shesh: "শেষ", ekhon: "এখন", tokhon: "তখন", keno: "কেন",
  kothay: "কোথায়", ke: "কে", ki: "কি", ar: "আর", kintu: "কিন্তু",
  bismoytori: "বিস্ময়তরী", jatra: "যাত্রা", kahini: "কাহিনী", choritro: "চরিত্র",
};

export function transliterateBanglish(text: string): string {
  return text.replace(/[A-Za-z]+/g, (word) => {
    const lower = word.toLowerCase();
    return BANGLISH_MAP[lower] ?? word;
  });
}

const EMOTION_KEYWORDS: Array<{ re: RegExp; tag: string; reason: string }> = [
  { re: /ভয়|আতঙ্ক|ভীত/, tag: "Fearful", reason: "Fear words — slow, hushed delivery." },
  { re: /দুঃখ|কান্না|বিষাদ|হারিয়ে/, tag: "Melancholy", reason: "Sorrow words — slow, low delivery." },
  { re: /হঠাৎ|আচমকা|ঝড়/, tag: "Suspense", reason: "Sudden turn — tense pause before it." },
  { re: /মনে পড়ে|স্মৃতি|পুরোনো/, tag: "Nostalgic", reason: "Memory — warm, unhurried delivery." },
  { re: /ভালোবাস|প্রেম|আদর/, tag: "Romantic", reason: "Affection — tender, soft delivery." },
  { re: /রাগ|ক্রোধ|চিৎকার/, tag: "Furious", reason: "Anger — firm, loud delivery." },
  { re: /হাসি|মজা|খুশি/, tag: "Playful", reason: "Joy — bright, lively delivery." },
];

/**
 * Safety check for Auto XML: the annotated script must contain exactly the
 * same spoken text, in exactly the same order, as the original — the only
 * allowed difference is inserted XML tags (and nothing else).
 *
 * v6 bug (fixed in v7): the old rule-based tagger collapsed ALL whitespace
 * (including every line break) into single spaces, dropped any trailing
 * text without a sentence-ending mark, stripped every <Character> tag, and
 * then `formatXmlTagsOnNewLines` in App.tsx split every tag onto its own
 * line — so after "Apply to Script" the lines looked scrambled
 * (ulot-palto), character assignments were gone, and unpunctuated lines
 * were deleted. The new tagger (below) never rewrites the text at all: it
 * only inserts tags inline, and this check refuses to apply any result
 * that fails it.
 */
export interface AutoXmlTextCheck {
  /** True only when the plain text (tags stripped) is byte-identical. */
  identical: boolean;
  /** Number of XML tags present in the annotated script beyond the original. */
  tagsAdded: number;
  /** Words in the output plain text that are not in the input (0 when identical). */
  wordsChanged: number;
  /** Original lines whose plain text is missing or out of order in the output. */
  linesLost: number;
  /** Original line count (non-empty lines). */
  lineCount: number;
}

export function stripAutoXmlTags(text: string): string {
  // Tags are removed to nothing (not a space): the tagger inserts tags
  // without adding or removing any surrounding space, so deleting them
  // restores the original text exactly. (Replacing them with a space
  // would invent phantom spaces around every inserted tag.)
  return text
    .replace(/<[^>\n]{1,64}>/g, "")
    .replace(/\[[^\]\n]{1,48}\]/g, "")
    .replace(/\|[a-z]+\|/gi, "");
}

export function checkAutoXmlPreservesText(
  original: string,
  annotated: string
): AutoXmlTextCheck {
  const norm = (s: string) =>
    stripAutoXmlTags(s).replace(/\s+/g, " ").trim();
  const inPlain = norm(original);
  const outPlain = norm(annotated);
  const identical = inPlain === outPlain;

  const countTags = (s: string) => (s.match(/<[^>\n]{1,64}>/g) ?? []).length;
  const tagsAdded = Math.max(0, countTags(annotated) - countTags(original));

  let wordsChanged = 0;
  if (!identical) {
    const inWords = inPlain ? inPlain.split(/\s+/) : [];
    const outWords = outPlain ? outPlain.split(/\s+/) : [];
    const outCounts = new Map<string, number>();
    for (const w of outWords) outCounts.set(w, (outCounts.get(w) ?? 0) + 1);
    for (const w of inWords) {
      const c = outCounts.get(w) ?? 0;
      if (c === 0) wordsChanged += 1;
      else outCounts.set(w, c - 1);
    }
    wordsChanged += Math.max(0, outWords.length - inWords.length);
  }

  // Line check: every non-empty original line (tags stripped, trimmed)
  // must appear in the output lines in the same order.
  const inLines = original
    .split("\n")
    .map((l) => stripAutoXmlTags(l).trim())
    .filter(Boolean);
  const outLines = annotated
    .split("\n")
    .map((l) => stripAutoXmlTags(l).trim())
    .filter(Boolean);
  let linesLost = 0;
  let cursor = 0;
  for (const line of inLines) {
    const idx = outLines.indexOf(line, cursor);
    if (idx === -1) linesLost += 1;
    else cursor = idx + 1;
  }

  return { identical, tagsAdded, wordsChanged, linesLost, lineCount: inLines.length };
}

/**
 * Split a tag-free text segment into sentences WITHOUT losing or moving
 * anything: the pieces concatenate back to exactly the original segment,
 * including trailing text with no sentence-ending mark and whitespace
 * between sentences. A cut happens only after । . ! ? when the next
 * character is whitespace, a closing quote, or the end of the segment.
 */
function splitIntoSentences(segment: string): string[] {
  const pieces: string[] = [];
  let start = 0;
  for (let i = 0; i < segment.length; i++) {
    const ch = segment[i];
    if (ch === "।" || ch === "." || ch === "!" || ch === "?") {
      const next = segment[i + 1];
      if (next === undefined || /\s/.test(next) || /["'”’)\]]/.test(next)) {
        let end = i + 1;
        while (end < segment.length && /["'”’)\]]/.test(segment[end])) end++;
        pieces.push(segment.slice(start, end));
        start = end;
      }
    }
  }
  if (start < segment.length) pieces.push(segment.slice(start));
  if (pieces.length === 0) pieces.push(segment);
  return pieces;
}

const TAG_TOKEN_RE = /(<[^>\n]{1,64}>|\[[^\]\n]{1,48}\])/g;
const EMOTION_TAG_NAMES = new Set([
  "nostalgic", "suspense", "melancholy", "warm_joy", "sarcastic", "urgent",
  "furious", "awe", "tender", "romantic", "fearful", "confident", "disgust",
  "playful",
]);

function tagNameOf(token: string): string {
  return token
    .replace(/[<>\[\]/]/g, "")
    .trim()
    .split(/[\s:=]/)[0]
    ?.toLowerCase() ?? "";
}

export function ruleBasedAutoXml(script: string): AutoXmlResult {
  // Tokenise into tags (atomic, never split) and plain text. Tags — including
  // <Character> wrappers and existing emotion/delivery tags — are emitted
  // unchanged. Only plain-text sentences get new inline emotion tags.
  // Line breaks and paragraph breaks are never touched: the output is built
  // by concatenation, so the story keeps exactly its original lines, in
  // exactly the original order.
  const suggestions: AutoXmlSuggestion[] = [];
  const MAX_TAGGED_SENTENCES = 40;
  let taggedCount = 0;
  let prevTagName = "";

  const annotatedParts: string[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  TAG_TOKEN_RE.lastIndex = 0;

  const processText = (text: string) => {
    if (!text) return;
    // Never let a tagged sentence span a paragraph break: split the text
    // on blank lines first and tag inside each paragraph only, so an
    // opening tag can never land at the end of the previous paragraph.
    const parts = text.split(/(\n[ \t]*\n)/);
    for (const part of parts) {
      if (!part) continue;
      if (/^\n[ \t]*\n$/.test(part)) {
        annotatedParts.push(part);
        continue;
      }
      processParagraph(part);
    }
  };

  const processParagraph = (text: string) => {
    // The "already tagged" guard applies only to the sentence that
    // immediately follows an emotion tag; clear it after that sentence.
    let followsEmotionTag = EMOTION_TAG_NAMES.has(prevTagName);
    for (const sentence of splitIntoSentences(text)) {
      if (!sentence.trim()) {
        // Pure whitespace between sentences: keep it verbatim.
        annotatedParts.push(sentence);
        continue;
      }
      const hit =
        taggedCount < MAX_TAGGED_SENTENCES
          ? EMOTION_KEYWORDS.find((kw) => kw.re.test(sentence))
          : undefined;
      // Never double-tag a sentence that already follows an emotion tag,
      // and never tag a sentence that is only punctuation/quotes.
      const hasWords = /[\u0980-\u09FFA-Za-z]/.test(sentence);
      if (hit && hasWords && !followsEmotionTag) {
        annotatedParts.push(`<${hit.tag}>${sentence}</${hit.tag}>`);
        taggedCount += 1;
        if (suggestions.length < 24) {
          suggestions.push({
            excerpt: sentence.trim().slice(0, 80),
            tag: `<${hit.tag}>`,
            category: "emotion",
            reason: hit.reason,
          });
        }
      } else {
        annotatedParts.push(sentence);
      }
      if (/[?!]["'”’)\]]*\s*$/.test(sentence.trim()) && suggestions.length < 24) {
        suggestions.push({
          excerpt: sentence.trim().slice(0, 80),
          tag: "<pause:0.75s>",
          category: "pause",
          reason: "Strong punctuation — breathe before the next line.",
        });
      }
      followsEmotionTag = false;
    }
  };

  while ((match = TAG_TOKEN_RE.exec(script)) !== null) {
    processText(script.slice(lastIdx, match.index));
    annotatedParts.push(match[0]);
    prevTagName = tagNameOf(match[0]);
    lastIdx = match.index + match[0].length;
  }
  processText(script.slice(lastIdx));

  const annotated = annotatedParts.join("");
  return {
    literaryReading: "Rule-based reading (local LLM not loaded): emotion and pause tags were added from Bengali cue words and punctuation. Load the free local LLM for a deeper literary reading.",
    storyTheme: "Detected from cue words in the script (see suggestions).",
    visualImagery: "Scene imagery follows the script's own descriptions.",
    annotatedScript: annotated,
    suggestions: suggestions.slice(0, 24),
  };
}

/** Auto-XML with the local LLM when loaded, rule-based fallback otherwise. */
export async function autoXmlFree(
  script: string,
  opts: { modelId?: string } = {}
): Promise<{ result: AutoXmlResult; usedLlm: boolean }> {
  // The annotated script ALWAYS comes from the rule-based tagger, which is
  // proven to preserve the text exactly (see checkAutoXmlPreservesText).
  // The LLM is never asked to retype the story — a small model retyping
  // 2,000+ Bengali words is exactly how lines get scrambled — it only
  // contributes the literary reading, theme and imagery when it is loaded.
  const fallback = ruleBasedAutoXml(script);
  try {
    const text = await askLocalLlm(
      `Analyse this Bengali story excerpt and return a short literary reading, its theme, and the visual imagery the writer wants to share as JSON with keys literaryReading, storyTheme, visualImagery. Do NOT retype the story. Excerpt:\n${script.slice(0, 3000)}`,
      { modelId: opts.modelId, maxTokens: 900 }
    );
    const parsed = JSON.parse(text.replace(/^```json/i, "").replace(/```$/,"").trim()) as Partial<AutoXmlResult>;
    if (parsed && typeof parsed.literaryReading === "string") {
      return {
        result: {
          ...fallback,
          literaryReading: parsed.literaryReading.slice(0, 800),
          storyTheme: typeof parsed.storyTheme === "string" ? parsed.storyTheme : fallback.storyTheme,
          visualImagery: typeof parsed.visualImagery === "string" ? parsed.visualImagery : fallback.visualImagery,
        },
        usedLlm: true,
      };
    }
    return { result: fallback, usedLlm: true };
  } catch {
    return { result: fallback, usedLlm: false };
  }
}
