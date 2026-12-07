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

export function ruleBasedAutoXml(script: string): AutoXmlResult {
  const clean = script.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const suggestions: AutoXmlSuggestion[] = [];
  const sentences = clean.match(/[^।.!?]+[।.!?]+/g) ?? [clean];
  for (const s of sentences.slice(0, 40)) {
    for (const kw of EMOTION_KEYWORDS) {
      if (kw.re.test(s)) {
        suggestions.push({ excerpt: s.trim().slice(0, 80), tag: `<${kw.tag}>`, category: "emotion", reason: kw.reason });
        break;
      }
    }
    if (/[?!]{1,2}\s*$/.test(s.trim()) && suggestions.length < 40) {
      suggestions.push({ excerpt: s.trim().slice(0, 80), tag: "<pause:0.75s>", category: "pause", reason: "Strong punctuation — breathe before the next line." });
    }
  }
  const annotated = sentences
    .map((s) => {
      const hit = EMOTION_KEYWORDS.find((kw) => kw.re.test(s));
      return hit ? `<${hit.tag}>${s.trim()}</${hit.tag}>` : s.trim();
    })
    .join(" ");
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
  try {
    const text = await askLocalLlm(
      `Analyse this Bengali story excerpt and return a short literary reading, its theme, and up to 12 emotion/pause tag suggestions as JSON with keys literaryReading, storyTheme, visualImagery, suggestions (each: excerpt, tag, category, reason). Excerpt:\n${script.slice(0, 3000)}`,
      { modelId: opts.modelId, maxTokens: 900 }
    );
    const parsed = JSON.parse(text.replace(/^```json/i, "").replace(/```$/,"").trim()) as Partial<AutoXmlResult>;
    if (parsed && typeof parsed.annotatedScript === "string") {
      return { result: parsed as AutoXmlResult, usedLlm: true };
    }
    const fallback = ruleBasedAutoXml(script);
    fallback.literaryReading = text.slice(0, 500) || fallback.literaryReading;
    return { result: fallback, usedLlm: true };
  } catch {
    return { result: ruleBasedAutoXml(script), usedLlm: false };
  }
}
