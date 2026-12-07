import "dotenv/config";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import fs from "fs";
import os from "os";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import {
  cancelJob,
  createJobDir,
  deleteSavedRender,
  extractRepresentativeExcerptBase64,
  extractWaveformPeaks,
  getJob,
  getSavedRenderDir,
  isSafeExportName,
  listSavedRenders,
  probeAudioFile,
  renderMasteredAudioFile,
  serializeJobStatus,
  splitScriptIntoChunks,
  startLongSynthesizeJob,
  startVoiceChangeJob,
} from "./server/longAudioEngine.ts";
import type {
  BanglaDialect,
  CastCharacterInput,
  DialogueLineInput,
  DialogueSpeakerInput,
  LanguageMode,
  MasteringPayload,
  VoiceChangeMode,
} from "./server/longAudioEngine.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_VOICES = new Set(["Kore", "Puck", "Charon", "Fenrir", "Zephyr"]);
const ALLOWED_MODELS = new Set([
  "gemini-3.8-flash-tts",
  "gemini-3.8-flash-lite-tts",
]);

const CHARACTER_VOICE_COACHING: Record<string, string> = {
  Kore: "Base timbre Warm Alto: clear, poised articulation and warm studio tone.",
  Charon:
    "Base timbre Deep Baritone: grounded chest resonance, calm gravitas, and deliberate pauses.",
  Puck: "Base timbre Bright Tenor: lively, crisp conversational flow and vivid inflection.",
  Fenrir:
    "Base timbre Resonant Bass: commanding theatrical projection and rich aspirated depth.",
  Zephyr:
    "Base timbre Crisp Soprano: soft lyrical cadence, delicate nasal vowels, and intimate studio warmth.",
};

interface DialogueSpeakerPayload {
  name: string;
  voiceName: string;
  age?: number;
  depth?: number;
  texture?: string;
  deliveryStyle?: string;
  style?: string;
  sampleVocalSummary?: string;
}

interface DialogueLinePayload {
  speaker: string;
  text: string;
}

interface CastCharacterPayload {
  id?: string;
  name?: string;
  banglaName?: string;
  voiceName?: string;
  age?: number;
  depth?: number;
  texture?: string;
  deliveryStyle?: string;
  style?: string;
  sampleVocalSummary?: string;
}

interface SynthesizeBody {
  mode?: "single" | "dialogue";
  model?: string;
  text?: string;
  voiceName?: string;
  pronouncerAge?: number;
  voiceDepth?: number;
  vocalTexture?: string;
  deliveryStyle?: string;
  style?: string;
  sampleVocalSummary?: string;
  characterName?: string;
  cast?: CastCharacterPayload[];
  languageMode?: LanguageMode;
  banglaDialect?: BanglaDialect;
  autoTransliterateBanglish?: boolean;
  dialogue?: {
    speakers?: DialogueSpeakerPayload[];
    lines?: DialogueLinePayload[];
  };
}

interface PrepareBanglaBody {
  text?: string;
  banglaDialect?: BanglaDialect;
}

interface AnalyzeReferenceBody {
  audioBase64?: string;
  mimeType?: string;
  jobId?: string;
  assetKind?: "source" | "result";
}

interface CompareMatchBody {
  referenceAudioBase64?: string;
  referenceMimeType?: string;
  referenceJobId?: string;
  referenceAssetKind?: "source" | "result";
  outputAudioBase64?: string;
  outputMimeType?: string;
  outputJobId?: string;
  outputAssetKind?: "source" | "result";
  currentSpeed?: number;
  currentEqBands?: number[];
  targetAge?: number;
}

function createAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    // FREE MODE: Gemini is optional and OFF by default. The in-browser Free
    // Engine (MMS Bengali / Kokoro English) needs no key at all, so a missing
    // key must never break the app or its saved renders — it only disables
    // the optional Gemini path, with a clear message instead of a 500.
    throw Object.assign(
      new Error(
        "Gemini is not configured (Free Mode). Use the in-browser Free Engine — no key needed — or paste your own Gemini key in Settings to enable the optional Gemini path."
      ),
      { statusCode: 503 }
    );
  }

  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function snapAgeToStep(age: number): number {
  if (!Number.isFinite(age)) return 32;
  return Math.max(10, Math.min(85, Math.round(age)));
}

function getAgeStageLabel(age: number): string {
  const safe = snapAgeToStep(age);
  if (safe <= 17) return "Young / Adolescent";
  if (safe <= 30) return "Young Adult";
  if (safe <= 50) return "Mature Adult";
  if (safe <= 70) return "Older Adult";
  return "Elderly";
}

function clampVoiceDepth(depth?: number): number {
  if (typeof depth !== "number" || !Number.isFinite(depth)) return 3;
  return Math.max(1, Math.min(5, Math.round(depth)));
}

function describeVoiceDepth(depth?: number): string {
  const level = clampVoiceDepth(depth);
  switch (level) {
    case 1:
      return "Vocal depth: light, airy, lifted upper-register resonance with delicate, weightless vocal body.";
    case 2:
      return "Vocal depth: crisp, bright, clear upper-mid resonance with agile conversational lightness.";
    case 3:
      return "Vocal depth: balanced, natural mid-range studio warmth and authentic human presence.";
    case 4:
      return "Vocal depth: rich, warm mid-low chest resonance with dramatic fullness and grounded body.";
    case 5:
      return "Vocal depth: ultra-deep, heavy sub-bass chest resonance with commanding, dark theatrical gravity.";
    default:
      return "Vocal depth: balanced, natural mid-range studio warmth.";
  }
}

function describeVocalTexture(texture?: string): string {
  switch ((texture || "").toLowerCase().trim()) {
    case "clear":
      return "Vocal texture: crystal-clear, crisp studio articulation with focused clean consonants.";
    case "soft":
      return "Vocal texture: gentle, soft-edged, pillowy vocal delivery with tender low pressure.";
    case "warm":
      return "Vocal texture: warm, rounded, inviting mid-frequency bloom with comforting intimacy.";
    case "rich":
      return "Vocal texture: lush, harmonically full-bodied vocal tone with rich dramatic sheen.";
    case "breathless":
      return "Vocal texture: airy, softly breathy, close-mic vulnerability with audible gentle breath.";
    case "raspy":
      return "Vocal texture: lightly weathered, textured gravelly grain with realistic organic edge.";
    case "smooth":
      return "Vocal texture: silky, velvety, legato phrasing with seamless vocal flow.";
    case "resonant":
      return "Vocal texture: strong resonant vocal cavity projection with ringing theatrical presence.";
    case "natural":
    default:
      return "Vocal texture: organic, natural human conversational timbre without artificial gloss.";
  }
}

function describeDeliveryStyle(deliveryStyle?: string): string {
  switch ((deliveryStyle || "").trim()) {
    case "Whisper":
      return "Delivery style (Whisper): very quiet, close-to-mic breathy whispered intimacy.";
    case "Soft":
      return "Delivery style (Soft): hushed, tender, low-volume gentle delivery.";
    case "Dramatic":
      return "Delivery style (Dramatic): theatrical dynamic swells, expressive emphasis, cinematic gravity.";
    case "Slow":
      return "Delivery style (Slow): deliberate, unhurried, reflective slow cadence with lingering ends.";
    case "Fast":
      return "Delivery style (Fast): brisk, energetic rapid cadence with crisp tight consonants.";
    case "Deliberate":
      return "Delivery style (Deliberate): measured, weighty, carefully paced emphasis on each phrase.";
    case "Conversational":
      return "Delivery style (Conversational): effortless, everyday natural spoken dialogue rhythm.";
    case "Storytelling":
      return "Delivery style (Storytelling): engaging Bengali Golpokothon narrative warmth and rhythmic ebb-and-flow.";
    case "Monologue":
      return "Delivery style (Monologue): introspective, inner-voice soliloquy with thoughtful pauses.";
    case "Stage_Like":
      return "Delivery style (Stage-Like): commanding stage theater projection with resonant articulation.";
    case "Intimate":
      return "Delivery style (Intimate): warm close-mic personal confiding tone as if speaking right beside the listener.";
    case "Firm":
      return "Delivery style (Firm): resolute, controlled, decisive articulation with steady vocal authority.";
    case "Loud":
      return "Delivery style (Loud): strong elevated vocal projection with commanding volume.";
    case "Shouting":
      return "Delivery style (Shouting): forceful high-intensity dramatic call with full projection.";
    case "Robotic":
      return "Delivery style (Robotic): flat, mechanical, evenly spaced monotone cadence.";
    case "Normal_Narration":
    default:
      return "Delivery style (Normal Narration): balanced, natural, clear broadcast narration.";
  }
}

function sanitizeCastCharacters(
  rawCast?: CastCharacterPayload[]
): CastCharacterInput[] {
  if (!Array.isArray(rawCast)) return [];
  const cleaned: CastCharacterInput[] = [];
  for (const item of rawCast) {
    if (!item || typeof item !== "object") continue;
    const name = typeof item.name === "string" ? item.name.trim() : "";
    const banglaName =
      typeof item.banglaName === "string" ? item.banglaName.trim() : "";
    if (!name && !banglaName) continue;
    const voiceName =
      typeof item.voiceName === "string" && ALLOWED_VOICES.has(item.voiceName)
        ? item.voiceName
        : "Kore";
    cleaned.push({
      id: typeof item.id === "string" ? item.id : undefined,
      name: name || banglaName,
      banglaName: banglaName || undefined,
      voiceName,
      age:
        typeof item.age === "number" && Number.isFinite(item.age)
          ? snapAgeToStep(item.age)
          : 30,
      depth: clampVoiceDepth(item.depth),
      texture: typeof item.texture === "string" ? item.texture.trim() : undefined,
      deliveryStyle:
        typeof item.deliveryStyle === "string"
          ? item.deliveryStyle.trim()
          : undefined,
      style: typeof item.style === "string" ? item.style.trim() : "",
      sampleVocalSummary:
        typeof item.sampleVocalSummary === "string"
          ? item.sampleVocalSummary.trim()
          : undefined,
    });
  }
  return cleaned;
}

/**
 * Multidimensional vocal age direction across 10–85 years (5 conceptual maturity stages).
 * Models vocal maturity, resonance, breathiness, vocal weight, stability, articulation, and rhythm—
 * never relying on cartoonish pitch-only caricatures.
 */
function describePronouncerAge(age: number): string {
  const safeAge = snapAgeToStep(age);
  if (safeAge <= 17) {
    return `Perceived speaker age: ${safeAge} years old (Young / Adolescent). Expressive youthful vocal maturity with lighter vocal-cord weight, brighter forward head resonance, nimble energetic articulation, quicker conversational rhythm, and natural youthful curiosity without sounding cartoonish.`;
  }
  if (safeAge <= 30) {
    return `Perceived speaker age: ${safeAge} years old (Young Adult). Fresh, agile young-adult vocal maturity with clear vibrant mid-high resonance, steady clean breath support, crisp articulation, and lively natural phrasing.`;
  }
  if (safeAge <= 50) {
    return `Perceived speaker age: ${safeAge} years old (Mature Adult). Grounded, poised mature-adult vocal maturity with rich balanced chest-to-mid resonance, confident vocal weight, steady controlled breath, articulate diction, and measured storytelling rhythm.`;
  }
  if (safeAge <= 70) {
    return `Perceived speaker age: ${safeAge} years old (Older Adult). Seasoned, warm older-adult vocal maturity with deeper chest resonance, slightly fuller vocal weight, subtle organic breath texture, unhurried thoughtful phrasing, and calm life-experienced cadence.`;
  }
  return `Perceived speaker age: ${safeAge} years old (Elderly). Authentic elderly speaker (${safeAge}y) with gentle weathered vocal maturity, softer relaxed vocal cord tension, tender airy breathiness between clauses, slower unhurried reflective rhythm, slight organic vocal fragility, and deep dignity without caricature.`;
}

function buildBanglaLanguageCoaching(
  languageMode: LanguageMode,
  banglaDialect: BanglaDialect,
  voiceName: string
): string {
  const characterCue = CHARACTER_VOICE_COACHING[voiceName] || "";

  if (languageMode === "english") {
    return characterCue;
  }

  const dialectGuide =
    banglaDialect === "kolkata"
      ? "Kolkata Shuddho Bangla (প্রমিত কলকাতা বাংলা) radio cadence."
      : banglaDialect === "poetic"
        ? "Shuddho Bangla poetic recitation (আবৃত্তি শৈলী) with expressive pauses."
        : banglaDialect === "standard"
          ? "Standard Shuddho Bengali (প্রমিত বাংলা) clear literary broadcast articulation."
          : "Dhaka Shuddho Bangla (প্রমিত ঢাকা বাংলা) broadcast standard.";

  if (languageMode === "bilingual") {
    return `${characterCue} ${GOLPOKOTHON_AUDIO_PROFILE} Native Bengali speaker fluent in Bangla and English. ${dialectGuide} Pronounce every Bengali word, conjunct (যুক্তাক্ষর), aspirated stop, and nasal vowel with 100% authentic native Bangla diction, never anglicized.`;
  }

  return `${characterCue} ${GOLPOKOTHON_AUDIO_PROFILE} Professional native Bengali (বাংলা) voice artist. ${dialectGuide} Pronounce every Bengali word, conjunct (যুক্তাক্ষর), aspirated consonant (মহাপ্রাণ ধ্বনি), dental vs retroflex stop, chandrabindu (ঁ), and natural Bengali vowel rounding with 100% native fluency and zero foreign accent.`;
}

const GOLPOKOTHON_AUDIO_PROFILE =
  "Bismoytori Voice Studio — Master Bengali Voice Artist for immersive Bengali Golpokothon (audio storytelling). Voice: warm, articulate, expressive, with rich mid-low resonance. Style: cinematic Bengali audio drama with natural conversational flow, never robotic or news-anchor flat. Pacing: adaptive with natural micro-pauses at commas, ellipses (...), and dashes (—); let punctuation guide natural human breathwork.";

type EmotionTagKey =
  | "Narrator"
  | "Nostalgic"
  | "Suspense"
  | "Whisper"
  | "Melancholy"
  | "Warm_Joy"
  | "Sarcastic"
  | "Urgent"
  | "Furious"
  | "Awe"
  | "Tender"
  | "Romantic"
  | "Fearful"
  | "Confident"
  | "Disgust"
  | "Playful"
  | "Normal_Narration"
  | "Soft"
  | "Loud"
  | "Shouting"
  | "Dramatic"
  | "Slow"
  | "Fast"
  | "Deliberate"
  | "Conversational"
  | "Storytelling"
  | "Monologue"
  | "Stage_Like"
  | "Intimate"
  | "Firm"
  | "Robotic";

const EMOTION_TAG_DIRECTIONS: Record<EmotionTagKey, string> = {
  Narrator: "Balanced, warm, steady storytelling cadence.",
  Nostalgic: "Soft, reflective, slightly slower, gentle warmth.",
  Suspense: "Lower pitch, slower pace, tense pauses, hushed intensity.",
  Whisper: "Very quiet, breathy, close-to-mic whispered intimacy.",
  Melancholy:
    "Heavy, sorrowful, soft sighing undertone, slow fade on sentence endings.",
  Warm_Joy: "Smiling voice, bright pitch, light and lively rhythm.",
  Sarcastic:
    "Dry, slightly exaggerated stress on key words, amused skepticism.",
  Urgent: "Fast-paced, breathless, heightened energy and tension.",
  Furious:
    "Intense, sharp articulation, powerful projection, controlled anger.",
  Awe: "Slow, breathy wonder, wide-eyed amazement.",
  Tender:
    "Gentle, caring, warm softness with comforting maternal or affectionate cadence.",
  Romantic:
    "Warm, intimate, melodic softness filled with heartfelt romantic affection.",
  Fearful:
    "Trembling, unsteady breath, hushed anxious delivery with palpable dread.",
  Confident:
    "Assured, grounded chest resonance, steady poised authoritative articulation.",
  Disgust:
    "Sharp distaste, tight clipped consonants, unmistakable vocal aversion.",
  Playful:
    "Lighthearted, teasing cadence, bouncy cheerful inflection and warmth.",
  Normal_Narration:
    "Balanced, natural, clear broadcast narration with steady poise.",
  Soft: "Gentle low volume, smooth subdued projection, calm intimate delivery.",
  Loud: "Strong, elevated vocal projection with resonant commanding volume.",
  Shouting:
    "Forceful, high-intensity vocal call or shout with powerful dramatic projection.",
  Dramatic:
    "Theatrical emphasis, rich dynamic swells, heightened storytelling gravity.",
  Slow: "Deliberate, unhurried slow tempo with extended reflective phrasing.",
  Fast: "Brisk, rapid tempo with crisp, energetic, tight articulation.",
  Deliberate:
    "Measured, weighty, carefully placed pauses and clear emphasis on every phrase.",
  Conversational:
    "Natural, effortless everyday spoken cadence as if speaking directly to a friend.",
  Storytelling:
    "Expressive Bengali Golpokothon narration with warm dramatic rhythm and vivid phrasing.",
  Monologue:
    "Introspective inner-voice soliloquy with contemplative pacing and intimate stillness.",
  Stage_Like:
    "Commanding theater-stage vocal projection with heightened diction and dramatic sweep.",
  Intimate:
    "Close-to-mic warm confiding voice, soft personal presence, gentle breath.",
  Firm: "Resolute, decisive, disciplined vocal tone with strong steady conviction.",
  Robotic:
    "Flat, measured, mechanical monotone cadence with minimal pitch variation.",
};

const EMOTION_CANONICAL_MAP: Record<string, EmotionTagKey> = {
  narrator: "Narrator",
  nostalgic: "Nostalgic",
  suspense: "Suspense",
  whisper: "Whisper",
  melancholy: "Melancholy",
  warm_joy: "Warm_Joy",
  sarcastic: "Sarcastic",
  urgent: "Urgent",
  furious: "Furious",
  awe: "Awe",
  tender: "Tender",
  romantic: "Romantic",
  fearful: "Fearful",
  confident: "Confident",
  disgust: "Disgust",
  playful: "Playful",
  normal_narration: "Normal_Narration",
  soft: "Soft",
  loud: "Loud",
  shouting: "Shouting",
  dramatic: "Dramatic",
  slow: "Slow",
  fast: "Fast",
  deliberate: "Deliberate",
  conversational: "Conversational",
  storytelling: "Storytelling",
  monologue: "Monologue",
  stage_like: "Stage_Like",
  intimate: "Intimate",
  firm: "Firm",
  robotic: "Robotic",
};

const ALL_DIRECTION_TAG_NAMES =
  "Narrator|Nostalgic|Suspense|Whisper|Melancholy|Warm_Joy|Sarcastic|Urgent|Furious|Awe|Tender|Romantic|Fearful|Confident|Disgust|Playful|Normal_Narration|Soft|Loud|Shouting|Dramatic|Slow|Fast|Deliberate|Conversational|Storytelling|Monologue|Stage_Like|Intimate|Firm|Robotic";

const PAIRED_EMOTION_TAG_REGEX = new RegExp(
  `<(${ALL_DIRECTION_TAG_NAMES})>([\\s\\S]*?)<\\/\\1>`,
  "gi"
);

const STRAY_NON_WHISPER_EMOTION_TAG_REGEX = new RegExp(
  `<\\/?(Narrator|Nostalgic|Suspense|Melancholy|Warm_Joy|Sarcastic|Urgent|Furious|Awe|Tender|Romantic|Fearful|Confident|Disgust|Playful|Normal_Narration|Soft|Loud|Shouting|Dramatic|Slow|Fast|Deliberate|Conversational|Storytelling|Monologue|Stage_Like|Intimate|Firm|Robotic)>`,
  "gi"
);

const CLOSING_WHISPER_TAG_REGEX = /<\/Whisper>/gi;
const PAUSE_TAG_REGEX = /<pause\s*[:=]\s*(\d+(?:\.\d+)?)\s*s?\s*\/?>/gi;

const EXPRESSIVE_CUE_REGEX =
  /<(breath|laugh|gasp|sigh|chuckle|whisper|sob|giggle|cough|yawn|groan|pant|sniff)>|\|(mhm|yeah)\|/i;

const EXPRESSIVE_CUE_COACHING =
  "Perform inline vocal cues (<breath>, <laugh>, <gasp>, <sigh>, <chuckle>, <whisper>, <sob>, <giggle>, <cough>, <yawn>, <groan>, <pant>, <sniff>, |mhm|, |yeah|) naturally as genuine non-verbal human vocal expressions in character—never pronounce the cue tag names as spoken words.";

function hasExpressiveVocalCues(text: string): boolean {
  return EXPRESSIVE_CUE_REGEX.test(text);
}

interface ParsedEmotionSegment {
  emotions: EmotionTagKey[];
  text: string;
}

function stripStrayEmotionTags(text: string, stripOpeningWhisper: boolean): string {
  let cleaned = text
    .replace(STRAY_NON_WHISPER_EMOTION_TAG_REGEX, " ")
    .replace(CLOSING_WHISPER_TAG_REGEX, " ");
  if (stripOpeningWhisper) {
    cleaned = cleaned.replace(/<Whisper>/gi, " ");
  }
  return cleaned.replace(/[ \t]{2,}/g, " ").trim();
}

/**
 * Strictly parses <Emotion_Name> and <Delivery_Style> XML tags (including nested
 * combinations like <Romantic><Whisper>text</Whisper></Romantic> or <Furious><Firm>...</Firm></Furious>)
 * so tag names are NEVER spoken aloud and each segment receives all active vocal cues.
 */
function parseEmotionSegments(
  rawText: string,
  inheritedEmotions: EmotionTagKey[] = []
): {
  segments: ParsedEmotionSegment[];
  hasEmotionTags: boolean;
} {
  const segments: ParsedEmotionSegment[] = [];
  let hasEmotionTags = false;
  const hasPairedWhisper = /<Whisper>[\s\S]*?<\/Whisper>/i.test(rawText);

  const localRegex = new RegExp(
    `<(${ALL_DIRECTION_TAG_NAMES})>([\\s\\S]*?)<\\/\\1>`,
    "gi"
  );
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = localRegex.exec(rawText)) !== null) {
    hasEmotionTags = true;
    const beforeRaw = rawText.slice(lastIndex, match.index);
    const beforeClean = stripStrayEmotionTags(beforeRaw, hasPairedWhisper);
    if (beforeClean) {
      segments.push({ emotions: [...inheritedEmotions], text: beforeClean });
    }

    const canonical =
      EMOTION_CANONICAL_MAP[match[1].toLowerCase()] ?? "Narrator";
    const nextStack = inheritedEmotions.includes(canonical)
      ? [...inheritedEmotions]
      : [...inheritedEmotions, canonical];

    const innerRaw = match[2];
    const nestedTest = new RegExp(
      `<(${ALL_DIRECTION_TAG_NAMES})>[\\s\\S]*?<\\/\\1>`,
      "i"
    );
    if (nestedTest.test(innerRaw)) {
      const nested = parseEmotionSegments(innerRaw, nextStack);
      segments.push(...nested.segments);
    } else {
      const innerClean = stripStrayEmotionTags(innerRaw, true);
      if (innerClean) {
        segments.push({ emotions: nextStack, text: innerClean });
      }
    }

    lastIndex = match.index + match[0].length;
  }

  const tailRaw = rawText.slice(lastIndex);
  if (
    !hasEmotionTags &&
    STRAY_NON_WHISPER_EMOTION_TAG_REGEX.test(rawText)
  ) {
    STRAY_NON_WHISPER_EMOTION_TAG_REGEX.lastIndex = 0;
    hasEmotionTags = true;
    let activeEmotion: EmotionTagKey | null = null;
    let cursor = 0;
    let openMatch: RegExpExecArray | null;
    while (
      (openMatch = STRAY_NON_WHISPER_EMOTION_TAG_REGEX.exec(rawText)) !== null
    ) {
      const span = stripStrayEmotionTags(
        rawText.slice(cursor, openMatch.index),
        false
      );
      if (span) {
        segments.push({
          emotions: activeEmotion
            ? [...inheritedEmotions, activeEmotion]
            : [...inheritedEmotions],
          text: span,
        });
      }
      const isClosing = openMatch[0].startsWith("</");
      activeEmotion = isClosing
        ? null
        : (EMOTION_CANONICAL_MAP[openMatch[1].toLowerCase()] ?? null);
      cursor = openMatch.index + openMatch[0].length;
    }
    const finalTail = stripStrayEmotionTags(rawText.slice(cursor), false);
    if (finalTail) {
      segments.push({
        emotions: activeEmotion
          ? [...inheritedEmotions, activeEmotion]
          : [...inheritedEmotions],
        text: finalTail,
      });
    }
  } else {
    const tailClean = stripStrayEmotionTags(tailRaw, hasPairedWhisper);
    if (tailClean) {
      segments.push({ emotions: [...inheritedEmotions], text: tailClean });
    }
  }

  if (segments.length === 0) {
    const fallbackText = stripStrayEmotionTags(rawText, hasPairedWhisper);
    if (fallbackText) {
      segments.push({ emotions: [...inheritedEmotions], text: fallbackText });
    }
  }

  return { segments, hasEmotionTags };
}

const RESERVED_NON_CHARACTER_TAGS = new Set([
  "narrator",
  "nostalgic",
  "suspense",
  "whisper",
  "melancholy",
  "warm_joy",
  "sarcastic",
  "urgent",
  "furious",
  "awe",
  "tender",
  "romantic",
  "fearful",
  "confident",
  "disgust",
  "playful",
  "normal_narration",
  "soft",
  "loud",
  "shouting",
  "dramatic",
  "slow",
  "fast",
  "deliberate",
  "conversational",
  "storytelling",
  "monologue",
  "stage_like",
  "intimate",
  "firm",
  "robotic",
  "pause",
  "breath",
  "laugh",
  "gasp",
  "sigh",
  "chuckle",
  "sob",
  "giggle",
  "cough",
  "yawn",
  "groan",
  "pant",
  "sniff",
]);

function normalizeCharacterKey(raw: string): string {
  return raw.trim().replace(/[\s_]+/g, " ").toLowerCase();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

interface ParsedCharacterTurn {
  character: CastCharacterInput;
  text: string;
}

/**
 * Parses unlimited character tags (<CharName>...</CharName>, prefix <CharName>, or [CharName])
 * matching English or Bengali Unicode character names/aliases from the active cast.
 * Never confuses emotion tags or inline vocal cues, and strips all character tags so names
 * are NEVER spoken aloud.
 */
function parseCharacterTurns(
  rawText: string,
  cast: CastCharacterInput[],
  fallbackCharacter: CastCharacterInput
): { turns: ParsedCharacterTurn[]; matchedCharacters: string[] } {
  const lookup = new Map<string, CastCharacterInput>();
  const aliasList: string[] = [];

  for (const member of cast) {
    for (const candidate of [member.name, member.banglaName]) {
      const clean = (candidate || "").trim();
      if (!clean) continue;
      const norm = normalizeCharacterKey(clean);
      if (!norm || RESERVED_NON_CHARACTER_TAGS.has(norm)) continue;
      if (!lookup.has(norm)) {
        lookup.set(norm, member);
        aliasList.push(clean);
      }
    }
  }

  if (aliasList.length === 0) {
    return {
      turns: rawText.trim()
        ? [{ character: fallbackCharacter, text: rawText.trim() }]
        : [],
      matchedCharacters: [],
    };
  }

  aliasList.sort((a, b) => b.length - a.length);
  const pattern = aliasList
    .map((alias) => escapeRegExp(alias).replace(/\\ /g, "[\\s_]+"))
    .join("|");
  const tagRegex = new RegExp(`<(/?)(${pattern})>|\\[(${pattern})\\]`, "gi");

  tagRegex.lastIndex = 0;
  if (!tagRegex.test(rawText)) {
    return {
      turns: rawText.trim()
        ? [{ character: fallbackCharacter, text: rawText.trim() }]
        : [],
      matchedCharacters: [],
    };
  }

  tagRegex.lastIndex = 0;
  const turns: ParsedCharacterTurn[] = [];
  const matchedSet = new Set<string>();
  let currentChar: CastCharacterInput = fallbackCharacter;
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(rawText)) !== null) {
    const span = rawText.slice(cursor, match.index).trim();
    if (span) {
      turns.push({ character: currentChar, text: span });
    }
    const isClosing = match[1] === "/";
    const rawLabel = (match[2] || match[3] || "").trim();
    if (isClosing) {
      currentChar = fallbackCharacter;
    } else {
      const resolved = lookup.get(normalizeCharacterKey(rawLabel));
      if (resolved) {
        currentChar = resolved;
        matchedSet.add(resolved.name);
      }
    }
    cursor = match.index + match[0].length;
  }

  const tail = rawText.slice(cursor).trim();
  if (tail) {
    turns.push({ character: currentChar, text: tail });
  }

  // Merge adjacent turns belonging to the exact same character
  const merged: ParsedCharacterTurn[] = [];
  for (const t of turns) {
    if (!t.text) continue;
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.character.name === t.character.name &&
      prev.character.voiceName === t.character.voiceName &&
      prev.character.age === t.character.age &&
      prev.character.depth === t.character.depth
    ) {
      prev.text = `${prev.text}\n${t.text}`;
    } else {
      merged.push(t);
    }
  }

  return {
    turns:
      merged.length > 0
        ? merged
        : rawText.trim()
          ? [{ character: fallbackCharacter, text: rawText.trim() }]
          : [],
    matchedCharacters: Array.from(matchedSet),
  };
}

/**
 * Concatenates multiple PCM WAV buffers cleanly in memory, optionally inserting a
 * natural silence pause (in ms) between distinct character turns.
 */
function concatPcmWavBuffers(buffers: Buffer[], pauseMs = 0): Buffer {
  if (buffers.length === 0) return Buffer.alloc(0);
  if (buffers.length === 1) return buffers[0];

  const extractPcmData = (
    buf: Buffer
  ): { header: Buffer; pcm: Buffer; byteRate: number; blockAlign: number } => {
    let byteRate = 48000; // 24kHz * 1ch * 2 bytes default
    let blockAlign = 2;
    let offset = 12;
    while (offset + 8 <= buf.length) {
      const chunkId = buf.toString("ascii", offset, offset + 4);
      const chunkSize = buf.readUInt32LE(offset + 4);
      if (chunkId === "fmt " && offset + 24 <= buf.length) {
        byteRate = buf.readUInt32LE(offset + 16) || 48000;
        blockAlign = buf.readUInt16LE(offset + 20) || 2;
      }
      if (chunkId === "data") {
        const dataStart = offset + 8;
        const dataEnd = Math.min(buf.length, dataStart + chunkSize);
        return {
          header: buf.subarray(0, dataStart),
          pcm: buf.subarray(dataStart, dataEnd),
          byteRate,
          blockAlign,
        };
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
    return {
      header: buf.subarray(0, 44),
      pcm: buf.subarray(44),
      byteRate,
      blockAlign,
    };
  };

  const extracted = buffers.map(extractPcmData);
  const first = extracted[0];
  const firstHeader = Buffer.from(first.header);

  let silenceBuf: Buffer | null = null;
  if (pauseMs > 0) {
    const rawBytes = Math.round((first.byteRate * pauseMs) / 1000);
    const alignedBytes = Math.max(
      first.blockAlign,
      rawBytes - (rawBytes % first.blockAlign)
    );
    silenceBuf = Buffer.alloc(alignedBytes);
  }

  const partsToConcat: Buffer[] = [firstHeader];
  let totalPcmLen = 0;
  for (let i = 0; i < extracted.length; i++) {
    partsToConcat.push(extracted[i].pcm);
    totalPcmLen += extracted[i].pcm.length;
    if (silenceBuf && i < extracted.length - 1) {
      partsToConcat.push(silenceBuf);
      totalPcmLen += silenceBuf.length;
    }
  }

  if (firstHeader.length >= 44) {
    firstHeader.writeUInt32LE(firstHeader.length - 8 + totalPcmLen, 4);
    firstHeader.writeUInt32LE(totalPcmLen, firstHeader.length - 4);
  }

  return Buffer.concat(partsToConcat);
}

function hasLatinLettersOutsideCues(text: string): boolean {
  // Ignore ALL angle-bracket tags (<CharName>, <Narrator>, </Warm_Joy>, <breath>), square character tags ([CharName]), and |mhm| cues
  const stripped = text
    .replace(/<\/?[^>]+>/g, " ")
    .replace(/\[[^\]]+\]/g, " ")
    .replace(/\|[a-z]+\|/gi, " ");
  return /[a-zA-Z]{2,}/.test(stripped);
}

function quickBrandBangla(text: string): string {
  return text
    .replace(/\bbismoytorir\b/gi, "বিস্ময়তরীর")
    .replace(/\bbismoytori\b/gi, "বিস্ময়তরী");
}

async function prepareNativeBanglaChunk(
  ai: GoogleGenAI,
  inputChunk: string,
  banglaDialect: BanglaDialect
): Promise<{ banglaScript: string; pronunciationNotes: string }> {
  const preMapped = quickBrandBangla(inputChunk.trim());
  const styleHint =
    banglaDialect === "kolkata"
      ? "classic Kolkata Shuddho Bangla (প্রমিত কলকাতা)"
      : banglaDialect === "poetic"
        ? "expressive literary Bangla recitation (আবৃত্তি)"
        : banglaDialect === "standard"
          ? "Standard Shuddho Bengali (প্রমিত বাংলা)"
          : "Dhaka Shuddho Bangla broadcast standard (প্রমিত ঢাকা)";

  const prompt = `You are a professional Bengali (বাংলা) broadcast linguist preparing text for a native Bangla voice actor using ${styleHint}.

Task:
1. Convert any romanized Bengali / Banglish words into accurate native Bengali Unicode script (বাংলা লিপি). Keep "বিস্ময়তরী" for Bismoytori.
2. Preserve existing correct Bengali Unicode words with accurate Shuddho Bangla spelling (যুক্তাক্ষর, ঁ, ং, ঃ, দাঁড়ি "।").
3. Preserve ALL tags inside <...> and [...] EXACTLY character-for-character without translating, renaming, or removing them — including custom character tags (like <Arjun>, </Arjun>, <রহিম>, </রহিম>, [Character]), XML emotion tags (<Narrator>, <Nostalgic>, <Suspense>, <Whisper>, <Melancholy>, <Warm_Joy>, <Sarcastic>, <Urgent>, <Furious>, <Awe>), AND inline vocal cue tags (<breath>, <laugh>, <gasp>, <sigh>, <chuckle>, <whisper>, <sob>, <giggle>, <cough>, <yawn>, <groan>, <pant>, <sniff>, |mhm|, |yeah|).
4. Return concise JSON only.

Input text:
${preMapped}`;

  const runPrepareModel = async (modelId: string) =>
    withRetry(
      () =>
        ai.models.generateContent({
          model: modelId,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                banglaScript: { type: Type.STRING },
                pronunciationNotes: { type: Type.STRING },
              },
              required: ["banglaScript", "pronunciationNotes"],
            },
          },
        }),
      2
    );

  let response;
  try {
    response = await runPrepareModel("gemini-3.1-flash-lite");
  } catch {
    response = await runPrepareModel("gemini-4-hydrogen");
  }

  const parsed = JSON.parse((response.text ?? "{}").trim()) as {
    banglaScript?: string;
    pronunciationNotes?: string;
  };

  return {
    banglaScript: (parsed.banglaScript || preMapped).trim(),
    pronunciationNotes:
      parsed.pronunciationNotes ||
      "Formatted in native Shuddho Bangla script for broadcast pronunciation.",
  };
}

async function prepareNativeBanglaText(
  ai: GoogleGenAI,
  inputText: string,
  banglaDialect: BanglaDialect
): Promise<{ banglaScript: string; pronunciationNotes: string }> {
  const trimmed = inputText.trim();
  if (trimmed.length <= 3200) {
    return prepareNativeBanglaChunk(ai, trimmed, banglaDialect);
  }

  const chunks = splitScriptIntoChunks(trimmed, 3000);
  const results: string[] = [];
  let notes = "";

  for (const chunk of chunks) {
    const res = await prepareNativeBanglaChunk(ai, chunk, banglaDialect);
    results.push(res.banglaScript);
    if (!notes && res.pronunciationNotes) {
      notes = res.pronunciationNotes;
    }
  }

  return {
    banglaScript: results.join("\n\n"),
    pronunciationNotes:
      notes ||
      `Formatted ${chunks.length} manuscript sections in native Shuddho Bangla.`,
  };
}

function isRateLimitError(err: unknown): boolean {
  const errMsg = err instanceof Error ? err.message : String(err ?? "");
  const errStatus =
    typeof err === "object" && err !== null
      ? Number(
          (err as { status?: number; statusCode?: number }).status ??
            (err as { statusCode?: number }).statusCode
        )
      : NaN;
  return (
    errStatus === 429 ||
    /429|RESOURCE_EXHAUSTED|quota|rate.?limit|too many requests/i.test(errMsg)
  );
}

function isDailyQuotaError(err: unknown): boolean {
  const errMsg = err instanceof Error ? err.message : String(err ?? "");
  return /GenerateRequestsPerDay|perday|PerDay|requests per day/i.test(errMsg);
}

function isTransientServerError(err: unknown): boolean {
  const errMsg = err instanceof Error ? err.message : String(err ?? "");
  const errStatus =
    typeof err === "object" && err !== null
      ? Number(
          (err as { status?: number; statusCode?: number }).status ??
            (err as { statusCode?: number }).statusCode
        )
      : NaN;
  return (
    errStatus === 500 ||
    errStatus === 502 ||
    errStatus === 503 ||
    errStatus === 504 ||
    /503|UNAVAILABLE|high demand|overloaded|temporarily unavailable/i.test(errMsg)
  );
}

function parseRetryDelayMs(err: unknown): number {
  const errMsg = err instanceof Error ? err.message : String(err ?? "");
  const match =
    errMsg.match(/retryDelay["']?\s*[:=]\s*["']?(\d+(?:\.\d+)?)s/i) ||
    errMsg.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
  if (match) {
    const sec = Number.parseFloat(match[1]);
    if (Number.isFinite(sec) && sec > 0) {
      return Math.max(2000, Math.min(62000, Math.ceil(sec * 1000) + 1000));
    }
  }
  return 18000;
}

const modelCooldownUntil = new Map<string, number>();
let ttsPacingTail: Promise<void> = Promise.resolve();
let lastTtsCallStartedAt = 0;
const TTS_MIN_GAP_MS = 750;

const ttsClipCache = new Map<string, { wavBuffer: Buffer; mimeType: string }>();
const TTS_CACHE_MAX = 64;

function getCachedTtsClip(
  key: string
): { wavBuffer: Buffer; mimeType: string } | undefined {
  const hit = ttsClipCache.get(key);
  if (!hit) return undefined;
  ttsClipCache.delete(key);
  ttsClipCache.set(key, hit);
  return hit;
}

function setCachedTtsClip(
  key: string,
  val: { wavBuffer: Buffer; mimeType: string }
): void {
  if (ttsClipCache.has(key)) ttsClipCache.delete(key);
  ttsClipCache.set(key, val);
  if (ttsClipCache.size > TTS_CACHE_MAX) {
    const oldest = ttsClipCache.keys().next().value;
    if (oldest !== undefined) ttsClipCache.delete(oldest);
  }
}

async function schedulePacedTts<T>(fn: () => Promise<T>): Promise<T> {
  const prev = ttsPacingTail;
  let release!: () => void;
  ttsPacingTail = new Promise<void>((resolve) => {
    release = resolve;
  });
  await prev;
  try {
    const elapsed = Date.now() - lastTtsCallStartedAt;
    if (elapsed < TTS_MIN_GAP_MS) {
      await new Promise((r) => setTimeout(r, TTS_MIN_GAP_MS - elapsed));
    }
    lastTtsCallStartedAt = Date.now();
    return await fn();
  } finally {
    release();
  }
}

async function callTtsWithSmartFallback<T>(
  preferredModel: string,
  invoke: (targetModel: string) => Promise<T>,
  options?: { allowLongBackoff?: boolean; disableModelSwitch?: boolean }
): Promise<{ result: T; modelUsed: string }> {
  const alternateModel =
    preferredModel === "gemini-3.8-flash-tts"
      ? "gemini-3.8-flash-lite-tts"
      : "gemini-3.8-flash-tts";

  const allowLongBackoff = Boolean(options?.allowLongBackoff);
  const maxRounds = allowLongBackoff ? 4 : 2;
  const maxInteractiveSleepMs = 6500;
  let lastErr: unknown;

  for (let round = 1; round <= maxRounds; round++) {
    const now = Date.now();
    const prefCooldown = modelCooldownUntil.get(preferredModel) ?? 0;
    const altCooldown = modelCooldownUntil.get(alternateModel) ?? 0;

    if (
      !options?.disableModelSwitch &&
      prefCooldown > now &&
      altCooldown > now
    ) {
      const earliest = Math.min(prefCooldown, altCooldown);
      const waitMs = Math.max(earliest - now + 350, 1200);
      if (!allowLongBackoff && waitMs > maxInteractiveSleepMs) {
        if (lastErr) throw lastErr;
        // Wait at most a short window on round 1 if both were cooled down from an earlier request
        await new Promise((r) => setTimeout(r, maxInteractiveSleepMs));
      } else {
        await new Promise((r) =>
          setTimeout(r, Math.min(waitMs, allowLongBackoff ? 62000 : maxInteractiveSleepMs))
        );
      }
    }

    const afterWaitNow = Date.now();
    const pCd = modelCooldownUntil.get(preferredModel) ?? 0;
    const aCd = modelCooldownUntil.get(alternateModel) ?? 0;

    const candidates = options?.disableModelSwitch
      ? [preferredModel]
      : pCd <= afterWaitNow
        ? [preferredModel, alternateModel]
        : aCd <= afterWaitNow
          ? [alternateModel, preferredModel]
          : pCd <= aCd
            ? [preferredModel, alternateModel]
            : [alternateModel, preferredModel];

    for (const candidate of candidates) {
      const cd = modelCooldownUntil.get(candidate) ?? 0;
      const other =
        candidate === preferredModel ? alternateModel : preferredModel;
      const otherCd = modelCooldownUntil.get(other) ?? 0;
      if (!options?.disableModelSwitch && cd > Date.now() && otherCd <= Date.now()) {
        continue;
      }

      try {
        const result = await schedulePacedTts(() => invoke(candidate));
        return { result, modelUsed: candidate };
      } catch (err: unknown) {
        lastErr = err;
        if (isRateLimitError(err)) {
          const retryMs = parseRetryDelayMs(err);
          modelCooldownUntil.set(
            candidate,
            Date.now() + (isDailyQuotaError(err) ? 10 * 60 * 1000 : retryMs)
          );
          continue;
        }
        if (isTransientServerError(err)) {
          modelCooldownUntil.set(candidate, Date.now() + 12000);
          await new Promise((r) => setTimeout(r, 900));
          continue;
        }
        const status =
          typeof err === "object" && err !== null
            ? Number(
                (err as { status?: number; statusCode?: number }).status ??
                  (err as { statusCode?: number }).statusCode
              )
            : NaN;
        if (Number.isFinite(status) && status >= 400 && status < 500) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 900));
      }
    }

    if (isDailyQuotaError(lastErr)) {
      break;
    }

    if (round < maxRounds && (isRateLimitError(lastErr) || isTransientServerError(lastErr))) {
      const pEnd = modelCooldownUntil.get(preferredModel) ?? Date.now() + 5000;
      const aEnd = modelCooldownUntil.get(alternateModel) ?? Date.now() + 5000;
      const neededMs = Math.max(Math.min(pEnd, aEnd) - Date.now() + 350, 1500);
      if (!allowLongBackoff && neededMs > maxInteractiveSleepMs) {
        break;
      }
      await new Promise((r) =>
        setTimeout(r, Math.min(neededMs, allowLongBackoff ? 62000 : maxInteractiveSleepMs))
      );
    }
  }

  throw lastErr;
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status =
        typeof err === "object" && err !== null && "status" in err
          ? Number((err as { status?: number }).status)
          : undefined;

      if (status && status >= 400 && status < 500 && status !== 429) {
        throw err;
      }

      if (attempt < maxAttempts) {
        const delayMs = isRateLimitError(err)
          ? Math.min(parseRetryDelayMs(err), 8000)
          : Math.min(900 * Math.pow(2, attempt - 1), 3500);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw lastError;
}

function extractReadableMessage(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed) as {
        error?: { message?: string };
        message?: string;
      };
      if (parsed?.error?.message) return parsed.error.message;
      if (parsed?.message) return parsed.message;
    } catch {
      // Keep original string if JSON parsing fails
    }
  }
  return raw;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const rawMessage =
    err instanceof Error ? err.message : "Audio processing failed.";
  const readableMessage = extractReadableMessage(rawMessage);
  const statusFromErr =
    typeof err === "object" && err !== null && "status" in err
      ? Number((err as { status?: number }).status)
      : typeof err === "object" && err !== null && "statusCode" in err
        ? Number((err as { statusCode?: number }).statusCode)
        : 500;

  if (
    statusFromErr === 403 ||
    rawMessage.includes("PERMISSION_DENIED") ||
    rawMessage.includes("API_KEY_INVALID")
  ) {
    return {
      status: statusFromErr === 403 ? 403 : 400,
      message:
        "Authentication failed. Please check your Gemini API key configuration.",
    };
  }

  if (isRateLimitError(err)) {
    const isDailyQuota = isDailyQuotaError(err);
    return {
      status: 429,
      message: isDailyQuota
        ? "Free-tier Gemini API daily limit (10 requests/day per TTS model) is currently exhausted on Google's server. Wait for daily reset or connect a billed API key."
        : "Google voice engine is momentarily busy (per-minute burst limit). Waiting a few seconds and trying again.",
    };
  }

  if (isTransientServerError(err)) {
    return {
      status: 503,
      message:
        "Voice engine server is experiencing high demand right now. Please try again in a few seconds.",
    };
  }

  return {
    status:
      Number.isFinite(statusFromErr) && statusFromErr >= 400 && statusFromErr < 600
        ? statusFromErr
        : 500,
    message: readableMessage,
  };
}

function sanitizeAudioMime(mime?: string): string {
  const clean = (mime || "audio/wav").split(";")[0].trim().toLowerCase();
  if (
    clean === "audio/wav" ||
    clean === "audio/x-wav" ||
    clean === "audio/wave"
  ) {
    return "audio/wav";
  }
  if (clean === "audio/mpeg" || clean === "audio/mp3") return "audio/mp3";
  if (clean === "audio/mp4" || clean === "audio/m4a" || clean === "audio/x-m4a") {
    return "audio/mp4";
  }
  if (clean === "audio/webm") return "audio/webm";
  if (clean === "audio/ogg") return "audio/ogg";
  if (clean === "audio/flac") return "audio/flac";
  return "audio/wav";
}

function parseLanguageMode(val?: string): LanguageMode {
  if (val === "bilingual" || val === "english") return val;
  return "bangla";
}

function parseBanglaDialect(val?: string): BanglaDialect {
  if (val === "kolkata" || val === "poetic" || val === "standard") return val;
  return "dhaka";
}

function resolveJobAudioPath(
  jobId?: string,
  assetKind?: "source" | "result"
): string | null {
  if (!jobId) return null;
  const job = getJob(jobId);
  if (!job) return null;
  if (assetKind === "source") {
    return job.sourcePath && fs.existsSync(job.sourcePath)
      ? job.sourcePath
      : null;
  }
  if (assetKind === "result") {
    return job.resultWavPath && fs.existsSync(job.resultWavPath)
      ? job.resultWavPath
      : null;
  }
  if (job.resultWavPath && fs.existsSync(job.resultWavPath)) {
    return job.resultWavPath;
  }
  if (job.sourcePath && fs.existsSync(job.sourcePath)) {
    return job.sourcePath;
  }
  return null;
}

async function synthesizeCharacterTurnAudio(
  ai: GoogleGenAI,
  turnText: string,
  character: CastCharacterInput,
  opts: {
    model: string;
    languageMode: LanguageMode;
    banglaDialect: BanglaDialect;
    allowLongBackoff?: boolean;
  }
): Promise<{
  wavBuffer: Buffer;
  mimeType: string;
  spokenText: string;
  modelUsed: string;
}> {
  const ageDirection = describePronouncerAge(character.age);
  const depthDirection = describeVoiceDepth(character.depth);
  const textureDirection = describeVocalTexture(character.texture);
  const deliveryDirection = describeDeliveryStyle(character.deliveryStyle);
  const identityAnchor =
    character.name && character.name !== "Active Character"
      ? `Maintain consistent character voice identity for "${character.name}" throughout.`
      : "";
  const langCoaching = buildBanglaLanguageCoaching(
    opts.languageMode,
    opts.banglaDialect,
    character.voiceName
  );
  const sampleDirection = character.sampleVocalSummary
    ? `Reference voice sample vocal match: ${character.sampleVocalSummary}`
    : "";
  const { segments } = parseEmotionSegments(turnText);
  if (segments.length === 0) {
    return {
      wavBuffer: Buffer.alloc(0),
      mimeType: "audio/wav",
      spokenText: "",
      modelUsed: opts.model,
    };
  }
  const primaryModel =
    opts.model === "gemini-3.8-flash-tts"
      ? "gemini-3.8-flash-tts"
      : "gemini-3.8-flash-lite-tts";

  const buildSegmentStyle = (seg: ParsedEmotionSegment, extraPauseHint = ""): string => {
    const emotionDirection =
      seg.emotions.length > 0
        ? seg.emotions
            .map((e) => `DIRECTION CUE (${e}): ${EMOTION_TAG_DIRECTIONS[e]}`)
            .join(" ") +
          " Shift vocal tone, pitch, pace, and breath immediately for this segment without ever speaking any tag or character name."
        : "";
    return [
      langCoaching,
      identityAnchor,
      ageDirection,
      depthDirection,
      textureDirection,
      deliveryDirection,
      sampleDirection,
      emotionDirection,
      extraPauseHint,
      hasExpressiveVocalCues(seg.text) ? EXPRESSIVE_CUE_COACHING : "",
      character.style,
    ]
      .filter(Boolean)
      .join(" ");
  };

  const synthesizePartsCall = async (
    ttsParts: Array<{ text: string; speechMetadata: { style: string } }>
  ): Promise<{ wavBuffer: Buffer; mimeType: string; modelUsed: string }> => {
    const totalChars = ttsParts.reduce((sum, p) => sum + p.text.length, 0);
    const cacheKey =
      totalChars <= 900
        ? JSON.stringify([primaryModel, character.voiceName, ttsParts])
        : null;
    if (cacheKey) {
      const cached = getCachedTtsClip(cacheKey);
      if (cached) return { ...cached, modelUsed: primaryModel };
    }

    const callModel = (targetModel: string) =>
      ai.models.generateContent({
        model: targetModel,
        contents: [
          {
            role: "user",
            parts: ttsParts,
          },
        ],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: character.voiceName },
            },
          },
        },
      });

    const { result: response, modelUsed } = await callTtsWithSmartFallback(
      primaryModel,
      callModel,
      { allowLongBackoff: opts.allowLongBackoff }
    );

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    const audioPart = parts.find((p) => Boolean(p.inlineData?.data));
    const base64Audio = audioPart?.inlineData?.data;
    const mimeType = audioPart?.inlineData?.mimeType || "audio/wav";

    if (!base64Audio) {
      throw Object.assign(
        new Error(
          "The voice engine did not return audio data for a script segment. Try simplifying the text or style prompt."
        ),
        { statusCode: 502 }
      );
    }

    const result = {
      wavBuffer: Buffer.from(base64Audio, "base64"),
      mimeType,
    };
    if (cacheKey) setCachedTtsClip(cacheKey, result);
    return { ...result, modelUsed };
  };

  // Strict 2.0s max pause cap: convert ALL <pause:Xs> tags (<= 2.0s) into natural inline prosodic pause cues
  // so pauses NEVER split a script into extra API calls (Max Economy mode).
  const speechSegments: Array<{
    emotions: EmotionTagKey[];
    text: string;
    pauseWeight: 0 | 1 | 2;
  }> = [];

  for (const seg of segments) {
    PAUSE_TAG_REGEX.lastIndex = 0;
    let cursor = 0;
    let m: RegExpExecArray | null;
    let inlineAcc = "";
    let pauseWeight: 0 | 1 | 2 = 0;

    while ((m = PAUSE_TAG_REGEX.exec(seg.text)) !== null) {
      const before = seg.text
        .slice(cursor, m.index)
        .replace(/[ \t]{2,}/g, " ")
        .trim();
      const sec = Number.parseFloat(m[1]);
      // Hard cap at 2000ms (2.0s max) everywhere in the studio
      const pauseMs =
        Number.isFinite(sec) && sec > 0
          ? Math.max(100, Math.min(2000, Math.round(sec * 1000)))
          : 0;

      if (before) {
        inlineAcc = inlineAcc ? `${inlineAcc} ${before}` : before;
      }
      if (pauseMs >= 1200) {
        inlineAcc = inlineAcc ? `${inlineAcc} ... — ...` : "... — ...";
        pauseWeight = 2;
      } else if (pauseMs >= 400) {
        inlineAcc = inlineAcc ? `${inlineAcc} ... —` : "...";
        if (pauseWeight < 1) pauseWeight = 1;
      } else if (pauseMs > 0) {
        inlineAcc = inlineAcc ? `${inlineAcc},` : "";
      }
      cursor = m.index + m[0].length;
    }

    const tail = seg.text.slice(cursor).replace(/[ \t]{2,}/g, " ").trim();
    const finalSegText = `${inlineAcc} ${tail}`.trim();
    if (finalSegText) {
      speechSegments.push({
        emotions: seg.emotions,
        text: finalSegText,
        pauseWeight,
      });
    }
  }

  if (speechSegments.length === 0) {
    return {
      wavBuffer: Buffer.alloc(0),
      mimeType: "audio/wav",
      spokenText: "",
      modelUsed: primaryModel,
    };
  }

  const pauseHintFor = (seg: { pauseWeight: 0 | 1 | 2 }) =>
    seg.pauseWeight === 2
      ? "Observe a clear, deliberate 1.5 to 2 second silent breath pause at each '... — ...' beat."
      : seg.pauseWeight === 1
        ? "Observe a clear natural breath pause at ellipsis (...) and em-dash (—) beats."
        : "";

  const ttsParts = speechSegments.map((seg) => ({
    text: seg.text,
    speechMetadata: { style: buildSegmentStyle(seg, pauseHintFor(seg)) },
  }));

  if (ttsParts.length === 1) {
    const single = await synthesizePartsCall(ttsParts);
    return {
      wavBuffer: single.wavBuffer,
      mimeType: single.mimeType,
      spokenText: speechSegments.map((s) => s.text).join(" "),
      modelUsed: single.modelUsed,
    };
  }

  try {
    const multiRes = await synthesizePartsCall(ttsParts);
    return {
      wavBuffer: multiRes.wavBuffer,
      mimeType: multiRes.mimeType,
      spokenText: speechSegments.map((s) => s.text).join(" "),
      modelUsed: multiRes.modelUsed,
    };
  } catch (multiErr: unknown) {
    // NEVER explode into per-part API calls when rate-limited or transiently overloaded
    if (isRateLimitError(multiErr) || isTransientServerError(multiErr)) {
      throw multiErr;
    }
    const segmentWavBuffers: Buffer[] = [];
    let resolvedMime = "audio/wav";
    let resolvedModel = primaryModel;
    for (const part of ttsParts) {
      const segRes = await synthesizePartsCall([part]);
      segmentWavBuffers.push(segRes.wavBuffer);
      resolvedMime = segRes.mimeType;
      resolvedModel = segRes.modelUsed;
    }
    return {
      wavBuffer: concatPcmWavBuffers(segmentWavBuffers, 0),
      mimeType: resolvedMime,
      spokenText: speechSegments.map((s) => s.text).join(" "),
      modelUsed: resolvedModel,
    };
  }
}

async function synthesizeSingleChunk(
  ai: GoogleGenAI,
  rawChunkText: string,
  opts: {
    model: string;
    voiceName: string;
    pronouncerAge: number;
    voiceDepth?: number;
    vocalTexture?: string;
    deliveryStyle?: string;
    style: string;
    sampleVocalSummary?: string;
    cast?: CastCharacterInput[];
    languageMode: LanguageMode;
    banglaDialect: BanglaDialect;
    autoTransliterateBanglish: boolean;
    allowLongBackoff?: boolean;
  }
): Promise<{
  wavBuffer: Buffer;
  mimeType: string;
  spokenText: string;
  matchedCharacters?: string[];
  modelUsed: string;
}> {
  const fallbackCharacter: CastCharacterInput = {
    name: "Active Character",
    voiceName: opts.voiceName,
    age: opts.pronouncerAge,
    depth: clampVoiceDepth(opts.voiceDepth),
    texture: opts.vocalTexture,
    deliveryStyle: opts.deliveryStyle,
    style: opts.style,
    sampleVocalSummary: opts.sampleVocalSummary,
  };

  // Parse character turns BEFORE Banglish conversion so character tags are cleanly extracted and never altered
  const { turns, matchedCharacters } = parseCharacterTurns(
    rawChunkText,
    opts.cast || [],
    fallbackCharacter
  );

  if (turns.length === 0) {
    throw Object.assign(
      new Error("Script contains no speakable text outside tags."),
      { statusCode: 400 }
    );
  }

  const preparedTurns: Array<{ character: CastCharacterInput; text: string }> = [];
  for (const turn of turns) {
    let preparedTurnText =
      opts.languageMode === "bangla" && opts.autoTransliterateBanglish
        ? quickBrandBangla(turn.text)
        : turn.text;

    if (
      opts.languageMode === "bangla" &&
      opts.autoTransliterateBanglish &&
      hasLatinLettersOutsideCues(preparedTurnText)
    ) {
      try {
        const prepared = await prepareNativeBanglaText(
          ai,
          preparedTurnText,
          opts.banglaDialect
        );
        if (prepared.banglaScript) {
          preparedTurnText = prepared.banglaScript;
        }
      } catch {
        // Fall back cleanly to pre-mapped text if transliteration is busy
      }
    }
    preparedTurns.push({ character: turn.character, text: preparedTurnText });
  }

  // Max Economy 2-Speaker 1-Call Shortcut:
  // When a single-editor script alternates between EXACTLY 2 distinct characters (e.g., Arjun <-> Ananya)
  // and the user selected Voice Design (gemini-3.8-flash-tts), route through Gemini's native
  // multiSpeakerVoiceConfig so ALL alternating turns up to 800 words run in 1 single API call!
  if (preparedTurns.length >= 2 && opts.model === "gemini-3.8-flash-tts") {
    const distinctSpeakers: DialogueSpeakerInput[] = [];
    const seenKeys = new Map<string, string>();
    const dialogueLines: DialogueLineInput[] = [];

    for (const pt of preparedTurns) {
      const baseName = (pt.character.name || "Character").trim();
      const key = `${normalizeCharacterKey(baseName)}|${pt.character.voiceName}`;
      let speakerLabel = seenKeys.get(key);
      if (!speakerLabel) {
        speakerLabel = distinctSpeakers.some(
          (s) => normalizeCharacterKey(s.name) === normalizeCharacterKey(baseName)
        )
          ? `${baseName} ${distinctSpeakers.length + 1}`
          : baseName;
        seenKeys.set(key, speakerLabel);
        distinctSpeakers.push({
          name: speakerLabel,
          voiceName: pt.character.voiceName,
          age: pt.character.age,
          depth: pt.character.depth,
          texture: pt.character.texture,
          deliveryStyle: pt.character.deliveryStyle,
          style: pt.character.style,
          sampleVocalSummary: pt.character.sampleVocalSummary,
        });
      }
      dialogueLines.push({ speaker: speakerLabel, text: pt.text });
    }

    if (distinctSpeakers.length === 2) {
      const dualRes = await synthesizeDialogueChunk(
        ai,
        distinctSpeakers,
        dialogueLines,
        {
          model: "gemini-3.8-flash-tts",
          languageMode: opts.languageMode,
          banglaDialect: opts.banglaDialect,
          allowLongBackoff: opts.allowLongBackoff,
        }
      );
      return {
        wavBuffer: dualRes.wavBuffer,
        mimeType: dualRes.mimeType,
        spokenText: preparedTurns
          .map((t) => t.text.replace(/<\/?[^<>\n]{1,48}>/g, " ").trim())
          .filter(Boolean)
          .join(" "),
        matchedCharacters,
        modelUsed: dualRes.modelUsed,
      };
    }
  }

  const turnBuffers: Buffer[] = [];
  const spokenParts: string[] = [];
  let resolvedMime = "audio/wav";
  let resolvedModel = opts.model;

  for (const pt of preparedTurns) {
    const res = await synthesizeCharacterTurnAudio(
      ai,
      pt.text,
      pt.character,
      {
        model: opts.model,
        languageMode: opts.languageMode,
        banglaDialect: opts.banglaDialect,
        allowLongBackoff: opts.allowLongBackoff,
      }
    );

    if (res.wavBuffer.byteLength > 0) {
      turnBuffers.push(res.wavBuffer);
      resolvedMime = res.mimeType;
      resolvedModel = res.modelUsed;
    }
    if (res.spokenText) {
      spokenParts.push(res.spokenText);
    }
  }

  if (turnBuffers.length === 0) {
    throw Object.assign(
      new Error("No speakable audio was produced from this script."),
      { statusCode: 400 }
    );
  }

  return {
    wavBuffer:
      turnBuffers.length === 1
        ? turnBuffers[0]
        : concatPcmWavBuffers(turnBuffers, 130),
    mimeType: resolvedMime,
    spokenText: spokenParts.join(" "),
    matchedCharacters,
    modelUsed: resolvedModel,
  };
}

async function synthesizeDialogueChunk(
  ai: GoogleGenAI,
  speakers: DialogueSpeakerInput[],
  lines: DialogueLineInput[],
  opts: {
    model?: string;
    languageMode: LanguageMode;
    banglaDialect: BanglaDialect;
    allowLongBackoff?: boolean;
  }
): Promise<{ wavBuffer: Buffer; mimeType: string; modelUsed: string }> {
  const speakerLookup = new Map<string, DialogueSpeakerInput>();
  for (const s of speakers) {
    speakerLookup.set(s.name, s);
    speakerLookup.set(normalizeCharacterKey(s.name), s);
  }

  // Merge consecutive lines by the same speaker to minimize TTS API calls
  const mergedLines: DialogueLineInput[] = [];
  for (const line of lines) {
    const matched =
      speakerLookup.get(line.speaker) ??
      speakerLookup.get(normalizeCharacterKey(line.speaker)) ??
      speakers[0];
    const resolvedName = matched?.name ?? line.speaker;
    const prev = mergedLines[mergedLines.length - 1];
    if (
      prev &&
      normalizeCharacterKey(prev.speaker) === normalizeCharacterKey(resolvedName)
    ) {
      prev.text = `${prev.text.trim()} ${line.text.trim()}`;
    } else {
      mergedLines.push({ speaker: resolvedName, text: line.text.trim() });
    }
  }

  // Count distinct active speakers actually used in these lines
  const activeSpeakerList: DialogueSpeakerInput[] = [];
  const activeSpeakerKeys = new Set<string>();
  for (const line of mergedLines) {
    const matched =
      speakerLookup.get(line.speaker) ??
      speakerLookup.get(normalizeCharacterKey(line.speaker)) ??
      speakers[0];
    if (matched) {
      const key = normalizeCharacterKey(matched.name);
      if (!activeSpeakerKeys.has(key)) {
        activeSpeakerKeys.add(key);
        activeSpeakerList.push(matched);
      }
    }
  }

  const preferredModel =
    opts.model === "gemini-3.8-flash-tts"
      ? "gemini-3.8-flash-tts"
      : "gemini-3.8-flash-lite-tts";

  // Use native 1-call dual-speaker API when exactly 2 distinct speakers appear AND user selected Voice Design
  // (gemini-3.8-flash-tts) and it isn't cooled down; automatically fall back to turn stitching on error.
  const flashCooldown = modelCooldownUntil.get("gemini-3.8-flash-tts") ?? 0;
  if (
    activeSpeakerList.length === 2 &&
    preferredModel === "gemini-3.8-flash-tts" &&
    flashCooldown <= Date.now()
  ) {
    const parts: Array<{
      text: string;
      speechMetadata: { speaker: string; style: string };
    }> = [];

    for (const line of mergedLines) {
      const matched =
        speakerLookup.get(line.speaker) ??
        speakerLookup.get(normalizeCharacterKey(line.speaker)) ??
        activeSpeakerList[0];
      const langCoaching = buildBanglaLanguageCoaching(
        opts.languageMode,
        opts.banglaDialect,
        matched.voiceName
      );
      const ageDirection =
        typeof matched.age === "number"
          ? describePronouncerAge(matched.age)
          : "";
      const depthDirection =
        typeof matched.depth === "number"
          ? describeVoiceDepth(matched.depth)
          : "";
      const textureDirection = matched.texture
        ? describeVocalTexture(matched.texture)
        : "";
      const deliveryDirection = matched.deliveryStyle
        ? describeDeliveryStyle(matched.deliveryStyle)
        : "";
      const sampleDirection = matched.sampleVocalSummary
        ? `Reference voice sample vocal match: ${matched.sampleVocalSummary}`
        : "";
      const { segments } = parseEmotionSegments(line.text);
      for (const seg of segments) {
        // Convert any <pause:Xs> tags (capped <= 2.0s) into natural prosodic cues so tags are never read aloud
        const pauseState: { weight: 0 | 1 | 2 } = { weight: 0 };
        PAUSE_TAG_REGEX.lastIndex = 0;
        const cleanSegText = seg.text
          .replace(PAUSE_TAG_REGEX, (_match, rawSec: string) => {
            const sec = Number.parseFloat(rawSec);
            const ms =
              Number.isFinite(sec) && sec > 0
                ? Math.max(100, Math.min(2000, Math.round(sec * 1000)))
                : 0;
            if (ms >= 1200) {
              pauseState.weight = 2;
              return " ... — ... ";
            }
            if (ms >= 400) {
              if (pauseState.weight < 1) pauseState.weight = 1;
              return " ... — ";
            }
            return ", ";
          })
          .replace(/[ \t]{2,}/g, " ")
          .trim();
        if (!cleanSegText) continue;

        const pauseCoaching =
          pauseState.weight === 2
            ? "Observe a clear, deliberate 1.5 to 2 second silent breath pause at each '... — ...' beat."
            : pauseState.weight === 1
              ? "Observe a clear natural breath pause at ellipsis (...) and em-dash (—) beats."
              : "";
        const emotionDirection =
          seg.emotions.length > 0
            ? seg.emotions
                .map((e) => `DIRECTION CUE (${e}): ${EMOTION_TAG_DIRECTIONS[e]}`)
                .join(" ") + " Never speak any tag name."
            : "";
        const cueCoaching = hasExpressiveVocalCues(cleanSegText)
          ? EXPRESSIVE_CUE_COACHING
          : "";
        const fullSpeakerStyle = [
          langCoaching,
          ageDirection,
          depthDirection,
          textureDirection,
          deliveryDirection,
          sampleDirection,
          emotionDirection,
          cueCoaching,
          pauseCoaching,
          matched.style,
        ]
          .filter(Boolean)
          .join(" ");

        parts.push({
          text: `${matched.name}: ${cleanSegText}`,
          speechMetadata: {
            speaker: matched.name,
            style: fullSpeakerStyle,
          },
        });
      }
    }

    try {
      const response = await schedulePacedTts(() =>
        ai.models.generateContent({
          model: "gemini-3.8-flash-tts",
          contents: [
            {
              role: "user",
              parts,
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              multiSpeakerVoiceConfig: {
                speakerVoiceConfigs: activeSpeakerList.map((sp) => ({
                  speaker: sp.name,
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: sp.voiceName },
                  },
                })),
              },
            },
          },
        })
      );

      const responseParts = response.candidates?.[0]?.content?.parts ?? [];
      const audioPart = responseParts.find((p) => Boolean(p.inlineData?.data));
      const base64Audio = audioPart?.inlineData?.data;
      const mimeType = audioPart?.inlineData?.mimeType || "audio/wav";

      if (base64Audio) {
        return {
          wavBuffer: Buffer.from(base64Audio, "base64"),
          mimeType,
          modelUsed: "gemini-3.8-flash-tts",
        };
      }
    } catch (dualErr: unknown) {
      if (isRateLimitError(dualErr)) {
        modelCooldownUntil.set(
          "gemini-3.8-flash-tts",
          Date.now() + parseRetryDelayMs(dualErr)
        );
      } else if (isTransientServerError(dualErr)) {
        modelCooldownUntil.set("gemini-3.8-flash-tts", Date.now() + 12000);
      }
      // Fall through cleanly to single-speaker turn-by-turn synthesis on high-quota model
    }
  }

  // Unlimited-speaker dialogue path (1 speaker, 3+ speakers, or failover from dual-speaker):
  // Synthesize each speaker turn with its exact voice, age, depth, design prompt & voice sample, then stitch cleanly!
  const turnBuffers: Buffer[] = [];
  let resolvedMime = "audio/wav";
  let resolvedModel = preferredModel;

  for (const line of mergedLines) {
    const matched =
      speakerLookup.get(line.speaker) ??
      speakerLookup.get(normalizeCharacterKey(line.speaker)) ??
      speakers[0];
    if (!matched) continue;

    const charProfile: CastCharacterInput = {
      name: matched.name,
      voiceName: matched.voiceName,
      age:
        typeof matched.age === "number" && Number.isFinite(matched.age)
          ? snapAgeToStep(matched.age)
          : 30,
      depth: clampVoiceDepth(matched.depth),
      texture: matched.texture,
      deliveryStyle: matched.deliveryStyle,
      style: matched.style || "",
      sampleVocalSummary: matched.sampleVocalSummary,
    };

    const res = await synthesizeCharacterTurnAudio(ai, line.text, charProfile, {
      model: preferredModel,
      languageMode: opts.languageMode,
      banglaDialect: opts.banglaDialect,
      allowLongBackoff: opts.allowLongBackoff,
    });
    if (res.wavBuffer.byteLength > 0) {
      turnBuffers.push(res.wavBuffer);
      resolvedMime = res.mimeType;
      resolvedModel = res.modelUsed;
    }
  }

  if (turnBuffers.length === 0) {
    throw Object.assign(
      new Error("Dialogue section did not produce speakable audio."),
      { statusCode: 502 }
    );
  }

  return {
    wavBuffer:
      turnBuffers.length === 1
        ? turnBuffers[0]
        : concatPcmWavBuffers(turnBuffers, 130),
    mimeType: resolvedMime,
    modelUsed: resolvedModel,
  };
}

async function startServer() {
  const app = express();

  // Stamp all /api responses as non-cacheable JSON-owned endpoints so proxies never serve stale HTML
  app.use("/api", (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("X-Bismoytori-Api", "1");
    next();
  });

  app.use(express.json({ limit: "128mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      engine: "bismoytori-studio",
      freeMode: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      note: "Default narration runs in the browser (Free Engine, no key). Gemini is optional and off by default.",
    });
  });

  app.get("/api/voice/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      engine: "bismoytori-studio",
      freeMode: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  // 0. Prepare / Convert Banglish or Polish Bangla Script for Native Broadcast Delivery
  app.post("/api/voice/prepare-bangla", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as PrepareBanglaBody;
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text) {
        res.status(400).json({ error: "Enter text to convert or polish in Bangla." });
        return;
      }
      const banglaDialect = parseBanglaDialect(body.banglaDialect);
      const ai = createAiClient();
      const result = await prepareNativeBanglaText(ai, text, banglaDialect);
      res.json(result);
    } catch (err: unknown) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 1. Voice Synthesis (Explicit Native Bangla Coaching + Character Personas + Age Direction)
  app.post("/api/voice/synthesize", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as SynthesizeBody;
      const mode = body.mode === "dialogue" ? "dialogue" : "single";
      const languageMode = parseLanguageMode(body.languageMode);
      const banglaDialect = parseBanglaDialect(body.banglaDialect);
      const autoTransliterate = body.autoTransliterateBanglish !== false;
      const ai = createAiClient();

      if (mode === "single") {
        const rawText = typeof body.text === "string" ? body.text.trim() : "";
        if (!rawText) {
          res.status(400).json({ error: "Enter text to synthesize a voice clip." });
          return;
        }

        const voiceName =
          typeof body.voiceName === "string" && ALLOWED_VOICES.has(body.voiceName)
            ? body.voiceName
            : "Kore";

        const model =
          typeof body.model === "string" && ALLOWED_MODELS.has(body.model)
            ? body.model
            : "gemini-3.8-flash-lite-tts";

        const ageNum =
          typeof body.pronouncerAge === "number" && Number.isFinite(body.pronouncerAge)
            ? snapAgeToStep(body.pronouncerAge)
            : 30;
        const depthNum = clampVoiceDepth(body.voiceDepth);
        const vocalTexture =
          typeof body.vocalTexture === "string" ? body.vocalTexture.trim() : undefined;
        const deliveryStyle =
          typeof body.deliveryStyle === "string" ? body.deliveryStyle.trim() : undefined;
        const userStyle = typeof body.style === "string" ? body.style.trim() : "";
        const sampleVocalSummary =
          typeof body.sampleVocalSummary === "string"
            ? body.sampleVocalSummary.trim()
            : undefined;
        const cast = sanitizeCastCharacters(body.cast);

        const { wavBuffer, mimeType, spokenText, matchedCharacters, modelUsed } =
          await synthesizeSingleChunk(ai, rawText, {
            model,
            voiceName,
            pronouncerAge: ageNum,
            voiceDepth: depthNum,
            vocalTexture,
            deliveryStyle,
            style: userStyle,
            sampleVocalSummary,
            cast,
            languageMode,
            banglaDialect,
            autoTransliterateBanglish: autoTransliterate,
          });

        const charTitle =
          typeof body.characterName === "string" && body.characterName.trim()
            ? body.characterName.trim()
            : voiceName;
        const multiSummary =
          matchedCharacters && matchedCharacters.length > 1
            ? `${matchedCharacters.slice(0, 3).join(", ")}${matchedCharacters.length > 3 ? ` +${matchedCharacters.length - 3}` : ""} (${matchedCharacters.length} Cast)`
            : matchedCharacters && matchedCharacters.length === 1
              ? `${matchedCharacters[0]} · ${ageNum}y`
              : `${charTitle} · ${ageNum}y`;

        res.json({
          audioBase64: wavBuffer.toString("base64"),
          mimeType,
          byteLength: wavBuffer.byteLength,
          model: modelUsed,
          pronouncerAge: ageNum,
          spokenScript: spokenText,
          voiceSummary: multiSummary,
          matchedCharacters: matchedCharacters || [],
        });
        return;
      }

      // Unlimited-character dialogue synthesis with explicit native Bangla coaching
      const rawSpeakers = Array.isArray(body.dialogue?.speakers)
        ? body.dialogue.speakers
        : [];
      const rawLines = Array.isArray(body.dialogue?.lines)
        ? body.dialogue.lines
        : [];

      if (rawSpeakers.length === 0) {
        res.status(400).json({
          error: "Dialogue mode requires at least 1 configured character.",
        });
        return;
      }

      const speakers: DialogueSpeakerInput[] = rawSpeakers.map((sp, idx) => {
        const name = (sp.name || "").trim() || `Character ${idx + 1}`;
        const voiceName = ALLOWED_VOICES.has(sp.voiceName)
          ? sp.voiceName
          : idx % 2 === 0
            ? "Charon"
            : "Kore";
        const style = typeof sp.style === "string" ? sp.style.trim() : "";
        return {
          name,
          voiceName,
          age:
            typeof sp.age === "number" && Number.isFinite(sp.age)
              ? snapAgeToStep(sp.age)
              : undefined,
          depth:
            typeof sp.depth === "number" && Number.isFinite(sp.depth)
              ? clampVoiceDepth(sp.depth)
              : undefined,
          texture:
            typeof sp.texture === "string" ? sp.texture.trim() : undefined,
          deliveryStyle:
            typeof sp.deliveryStyle === "string"
              ? sp.deliveryStyle.trim()
              : undefined,
          style,
          sampleVocalSummary:
            typeof sp.sampleVocalSummary === "string"
              ? sp.sampleVocalSummary.trim()
              : undefined,
        };
      });

      const validLines = rawLines
        .map((line) => ({
          speaker: (line.speaker || "").trim(),
          text: (line.text || "").trim(),
        }))
        .filter((line) => line.text.length > 0);

      if (validLines.length === 0) {
        res.status(400).json({
          error: "Add at least one spoken line to generate a dialogue take.",
        });
        return;
      }

      const dialogueModel =
        typeof body.model === "string" && ALLOWED_MODELS.has(body.model)
          ? body.model
          : "gemini-3.8-flash-lite-tts";

      const { wavBuffer, mimeType, modelUsed } = await synthesizeDialogueChunk(
        ai,
        speakers,
        validLines,
        {
          model: dialogueModel,
          languageMode,
          banglaDialect,
        }
      );

      const usedNames = Array.from(
        new Set(validLines.map((l) => l.speaker).filter(Boolean))
      );
      const summaryNames =
        usedNames.length > 0 ? usedNames : speakers.map((s) => s.name);

      res.json({
        audioBase64: wavBuffer.toString("base64"),
        mimeType,
        byteLength: wavBuffer.byteLength,
        model: modelUsed,
        voiceSummary:
          summaryNames.length <= 3
            ? summaryNames.join(" + ")
            : `${summaryNames.slice(0, 3).join(", ")} +${summaryNames.length - 3} more`,
      });
    } catch (err: unknown) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. Analyze Uploaded or Recorded Reference Voice Sample (supports both base64 and 60-min server jobs)
  app.post("/api/voice/analyze-reference", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as AnalyzeReferenceBody;
      let audioBase64 =
        typeof body.audioBase64 === "string" ? body.audioBase64.trim() : "";
      let mimeType = sanitizeAudioMime(body.mimeType);

      if (!audioBase64 && body.jobId) {
        const audioPath = resolveJobAudioPath(body.jobId, body.assetKind);
        if (audioPath) {
          const excerpt = await extractRepresentativeExcerptBase64(audioPath, 22);
          audioBase64 = excerpt.base64;
          mimeType = excerpt.mimeType;
        }
      }

      if (!audioBase64) {
        res.status(400).json({ error: "Provide an audio sample to analyze." });
        return;
      }

      const ai = createAiClient();

      const prompt = `Listen carefully to this reference voice sample. Analyze the speaker's vocal profile so a native Bengali & bilingual voice studio can match it closely.
Return structured JSON with:
- estimatedAge: integer between 10 and 85 representing the speaker's perceived vocal age (10-17 young/adolescent, 18-30 young adult, 31-50 mature adult, 51-70 older adult, 71-85 elderly)
- recommendedVoice: pick the single closest base voice from exactly these 5 timbres:
  - "Kore" (Warm Alto, clear and poised)
  - "Charon" (Deep Baritone, calm and authoritative)
  - "Puck" (Bright Tenor, lively and conversational)
  - "Fenrir" (Resonant Bass, rich and dramatic)
  - "Zephyr" (Crisp Soprano, light and articulate)
- suggestedDepth: integer from 1 to 5 indicating vocal depth/chest resonance (1=Light & Airy, 2=Crisp & Clear, 3=Balanced Natural, 4=Warm Mid-Low, 5=Deep Resonant Bass)
- vocalSummary: 1-2 crisp sentences describing the speaker's register, resonance, accent/articulation, and pacing.
- suggestedStyle: a concise, concrete TTS delivery direction prompt (under 25 words) capturing tone, Bangla/regional cadence, warmth, and pacing so generated speech matches this speaker.
- suggestedSpeed: recommended playback speed multiplier between 0.85 and 1.15 rounded to 0.01 (e.g. 0.96, 1.00, 1.04).
- suggestedEq: array of exactly 6 numbers (each between -6 and 6, in dB) for a 6-band vocal EQ at [60 Hz, 160 Hz, 400 Hz, 1200 Hz, 4000 Hz, 10000 Hz] that shapes a studio TTS voice closer to this speaker's tonal balance.`;

      const runAnalyzeModel = (modelId: string) =>
        withRetry(
          () =>
            ai.models.generateContent({
              model: modelId,
              contents: {
                parts: [
                  {
                    inlineData: {
                      mimeType,
                      data: audioBase64,
                    },
                  },
                  { text: prompt },
                ],
              },
              config: {
                ...(modelId === "gemini-4-hydrogen"
                  ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                  : {}),
                responseMimeType: "application/json",
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    estimatedAge: { type: Type.INTEGER },
                    recommendedVoice: { type: Type.STRING },
                    suggestedDepth: { type: Type.INTEGER },
                    vocalSummary: { type: Type.STRING },
                    suggestedStyle: { type: Type.STRING },
                    suggestedSpeed: { type: Type.NUMBER },
                    suggestedEq: {
                      type: Type.ARRAY,
                      items: { type: Type.NUMBER },
                    },
                  },
                  required: [
                    "estimatedAge",
                    "recommendedVoice",
                    "suggestedDepth",
                    "vocalSummary",
                    "suggestedStyle",
                    "suggestedSpeed",
                    "suggestedEq",
                  ],
                },
              },
            }),
          2
        );

      let response;
      try {
        response = await runAnalyzeModel("gemini-4-hydrogen");
      } catch {
        response = await runAnalyzeModel("gemini-3.1-flash-lite");
      }

      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText) as {
        estimatedAge?: number;
        recommendedVoice?: string;
        suggestedDepth?: number;
        vocalSummary?: string;
        suggestedStyle?: string;
        suggestedSpeed?: number;
        suggestedEq?: number[];
      };

      const estimatedAge = snapAgeToStep(Number(parsed.estimatedAge) || 30);
      const recommendedVoice = ALLOWED_VOICES.has(parsed.recommendedVoice || "")
        ? parsed.recommendedVoice!
        : "Kore";
      const suggestedDepth = clampVoiceDepth(Number(parsed.suggestedDepth) || 3);
      const suggestedSpeed =
        Math.round(
          Math.max(0.8, Math.min(1.25, Number(parsed.suggestedSpeed) || 1)) * 100
        ) / 100;

      const rawEq = Array.isArray(parsed.suggestedEq) ? parsed.suggestedEq : [];
      const suggestedEq = [0, 1, 2, 3, 4, 5].map((idx) => {
        const val = Number(rawEq[idx]);
        if (!Number.isFinite(val)) return 0;
        return Math.round(Math.max(-6, Math.min(6, val)) * 2) / 2;
      });

      res.json({
        estimatedAge,
        recommendedVoice,
        suggestedDepth,
        vocalSummary:
          parsed.vocalSummary ||
          "Balanced vocal sample analyzed for studio matching.",
        suggestedStyle:
          parsed.suggestedStyle ||
          "Warm, clear native Bangla articulation with natural conversational pacing",
        suggestedSpeed,
        suggestedEq,
      });
    } catch (err: unknown) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 3. Compare Mastered Audio Output Against Initial Reference Sample (supports both base64 & 60-min server jobs)
  app.post("/api/voice/compare-match", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as CompareMatchBody;
      let refBase64 =
        typeof body.referenceAudioBase64 === "string"
          ? body.referenceAudioBase64.trim()
          : "";
      let refMime = sanitizeAudioMime(body.referenceMimeType);
      let outBase64 =
        typeof body.outputAudioBase64 === "string"
          ? body.outputAudioBase64.trim()
          : "";
      let outMime = sanitizeAudioMime(body.outputMimeType);

      if (!refBase64 && body.referenceJobId) {
        const refPath = resolveJobAudioPath(
          body.referenceJobId,
          body.referenceAssetKind
        );
        if (refPath) {
          const excerpt = await extractRepresentativeExcerptBase64(refPath, 22);
          refBase64 = excerpt.base64;
          refMime = excerpt.mimeType;
        }
      }

      if (!outBase64 && body.outputJobId) {
        const outPath = resolveJobAudioPath(
          body.outputJobId,
          body.outputAssetKind
        );
        if (outPath) {
          const excerpt = await extractRepresentativeExcerptBase64(outPath, 22);
          outBase64 = excerpt.base64;
          outMime = excerpt.mimeType;
        }
      }

      if (!refBase64 || !outBase64) {
        res.status(400).json({
          error:
            "Both a reference voice sample and a finalized audio output are required to compute a match score.",
        });
        return;
      }
      const currentSpeed = Number.isFinite(body.currentSpeed)
        ? Number(body.currentSpeed)
        : 1.0;
      const currentEq = Array.isArray(body.currentEqBands)
        ? body.currentEqBands.slice(0, 6)
        : [0, 0, 0, 0, 0, 0];
      const targetAge = Number.isFinite(body.targetAge)
        ? snapAgeToStep(Number(body.targetAge))
        : 30;

      const ai = createAiClient();

      const prompt = `You are a mastering audio engineer comparing two voice clips:
Audio 1 is the INITIAL REFERENCE VOICE SAMPLE provided by the user.
Audio 2 is the FINALIZED STUDIO OUTPUT (currently set to speed ${currentSpeed.toFixed(2)}x, target pronouncer age ${targetAge} years, and 6-band EQ gains [60Hz, 160Hz, 400Hz, 1.2kHz, 4kHz, 10kHz] = [${currentEq.map((v) => Number(v).toFixed(1)).join(", ")}] dB).

Listen carefully to both clips and objectively evaluate how closely Audio 2 matches Audio 1 across vocal timbre, perceived age, cadence/pacing, and tonal warmth/brightness.
Be honest and calibrated—do not inflate scores if the voices differ, and score high (85-98) if Audio 2 is a closely matched or edited version of Audio 1.

Return strict JSON with:
- overallMatchPercent: integer 0-100
- timbreMatch: integer 0-100 (vocal resonance & character alignment)
- ageMatch: integer 0-100 (perceived speaker age alignment)
- pacingMatch: integer 0-100 (speaking speed & rhythm alignment)
- toneWarmthMatch: integer 0-100 (frequency balance, bass warmth & treble clarity alignment)
- summary: 1-2 clear sentences summarizing what already matches well and the main acoustic gap.
- breakdownNotes: object with concise 1-line notes for timbre, age, pacing, warmth.
- eqTips: array of 2 to 4 concrete 6-band EQ adjustments to move Audio 2 closer to Audio 1. Each item has:
  - bandIndex: integer 0..5 (0=60Hz Sub, 1=160Hz Bass, 2=400Hz Warmth, 3=1.2kHz Presence, 4=4kHz Clarity, 5=10kHz Air)
  - frequencyLabel: string like "160 Hz Bass" or "4 kHz Clarity"
  - deltaDb: number between -5.0 and +5.0 (relative dB adjustment to apply on top of current EQ)
  - reason: short plain-English reason (under 14 words)
- speedAdjustment: number between -0.12 and +0.12 rounded to 0.01 (relative change to current speed, e.g. +0.03 or -0.02, or 0 if pacing already matches)
- speedTip: short plain-English pacing recommendation.`;

      const runCompareModel = (modelId: string) =>
        withRetry(
          () =>
            ai.models.generateContent({
              model: modelId,
              contents: {
                parts: [
                  { text: "Audio 1 (Reference Voice Sample):" },
                  {
                    inlineData: {
                      mimeType: refMime,
                      data: refBase64,
                    },
                  },
                  { text: "Audio 2 (Finalized Studio Output):" },
                  {
                    inlineData: {
                      mimeType: outMime,
                      data: outBase64,
                    },
                  },
                  { text: prompt },
                ],
              },
              config: {
                ...(modelId === "gemini-4-hydrogen"
                  ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                  : {}),
                responseMimeType: "application/json",
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    overallMatchPercent: { type: Type.INTEGER },
                    timbreMatch: { type: Type.INTEGER },
                    ageMatch: { type: Type.INTEGER },
                    pacingMatch: { type: Type.INTEGER },
                    toneWarmthMatch: { type: Type.INTEGER },
                    summary: { type: Type.STRING },
                    breakdownNotes: {
                      type: Type.OBJECT,
                      properties: {
                        timbre: { type: Type.STRING },
                        age: { type: Type.STRING },
                        pacing: { type: Type.STRING },
                        warmth: { type: Type.STRING },
                      },
                      required: ["timbre", "age", "pacing", "warmth"],
                    },
                    eqTips: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          bandIndex: { type: Type.INTEGER },
                          frequencyLabel: { type: Type.STRING },
                          deltaDb: { type: Type.NUMBER },
                          reason: { type: Type.STRING },
                        },
                        required: [
                          "bandIndex",
                          "frequencyLabel",
                          "deltaDb",
                          "reason",
                        ],
                      },
                    },
                    speedAdjustment: { type: Type.NUMBER },
                    speedTip: { type: Type.STRING },
                  },
                  required: [
                    "overallMatchPercent",
                    "timbreMatch",
                    "ageMatch",
                    "pacingMatch",
                    "toneWarmthMatch",
                    "summary",
                    "breakdownNotes",
                    "eqTips",
                    "speedAdjustment",
                    "speedTip",
                  ],
                },
              },
            }),
          2
        );

      let response;
      try {
        response = await runCompareModel("gemini-4-hydrogen");
      } catch {
        response = await runCompareModel("gemini-3.1-flash-lite");
      }

      const rawText = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawText) as {
        overallMatchPercent?: number;
        timbreMatch?: number;
        ageMatch?: number;
        pacingMatch?: number;
        toneWarmthMatch?: number;
        summary?: string;
        breakdownNotes?: {
          timbre?: string;
          age?: string;
          pacing?: string;
          warmth?: string;
        };
        eqTips?: Array<{
          bandIndex?: number;
          frequencyLabel?: string;
          deltaDb?: number;
          reason?: string;
        }>;
        speedAdjustment?: number;
        speedTip?: string;
      };

      const clampPct = (val: unknown) =>
        Math.max(0, Math.min(100, Math.round(Number(val) || 0)));

      const bandLabels = [
        "60 Hz Sub",
        "160 Hz Bass",
        "400 Hz Warmth",
        "1.2 kHz Presence",
        "4 kHz Clarity",
        "10 kHz Air",
      ];

      const eqTips = (Array.isArray(parsed.eqTips) ? parsed.eqTips : [])
        .slice(0, 6)
        .map((tip) => {
          const idx = Math.max(
            0,
            Math.min(5, Math.round(Number(tip.bandIndex) || 0))
          );
          const delta =
            Math.round(
              Math.max(-6, Math.min(6, Number(tip.deltaDb) || 0)) * 2
            ) / 2;
          return {
            bandIndex: idx,
            frequencyLabel: tip.frequencyLabel || bandLabels[idx],
            deltaDb: delta,
            reason: tip.reason || "Balances vocal tone toward reference.",
          };
        });

      const speedAdjustment =
        Math.round(
          Math.max(-0.15, Math.min(0.15, Number(parsed.speedAdjustment) || 0)) *
            100
        ) / 100;

      res.json({
        overallMatchPercent: clampPct(parsed.overallMatchPercent),
        timbreMatch: clampPct(parsed.timbreMatch),
        ageMatch: clampPct(parsed.ageMatch),
        pacingMatch: clampPct(parsed.pacingMatch),
        toneWarmthMatch: clampPct(parsed.toneWarmthMatch),
        summary:
          parsed.summary || "Acoustic comparison completed against reference.",
        breakdownNotes: {
          timbre: parsed.breakdownNotes?.timbre || "Comparable vocal texture.",
          age: parsed.breakdownNotes?.age || "Age maturity is aligned.",
          pacing: parsed.breakdownNotes?.pacing || "Speaking cadence compared.",
          warmth: parsed.breakdownNotes?.warmth || "Tonal balance evaluated.",
        },
        eqTips,
        speedAdjustment,
        speedTip:
          parsed.speedTip ||
          (speedAdjustment === 0
            ? "Speaking speed closely matches your reference."
            : `Adjust speed by ${speedAdjustment > 0 ? "+" : ""}${speedAdjustment.toFixed(2)}× to match cadence.`),
      });
    } catch (err: unknown) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4. Chunked Binary Upload for Long Audio Files (60+ Minutes / up to 600 MB)
  app.post("/api/voice/upload/init", (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        fileName?: string;
        mimeType?: string;
        totalBytes?: number;
      };
      const rawName = (body.fileName || "audio-upload.mp3").trim();
      const extMatch = rawName.match(/\.(mp3|wav|m4a|ogg|webm|flac|aac|mp4)$/i);
      const ext = extMatch ? extMatch[0].toLowerCase() : ".mp3";
      const totalBytes = Number(body.totalBytes) || 0;
      if (totalBytes > 600 * 1024 * 1024) {
        res.status(413).json({
          error: "Audio file exceeds the 600 MB upload limit.",
        });
        return;
      }

      const job = createJobDir("upload", "uploading", "Receiving audio upload...");
      const sourcePath = path.join(job.dirPath, `source${ext}`);
      fs.writeFileSync(sourcePath, Buffer.alloc(0));
      job.sourcePath = sourcePath;
      job.sourceFileName = rawName;
      job.sourceMimeType = body.mimeType || "audio/mpeg";
      job.sourceByteLength = totalBytes;

      res.json({ jobId: job.id });
    } catch (err: unknown) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post(
    "/api/voice/upload/chunk",
    express.raw({ type: "application/octet-stream", limit: "12mb" }),
    (req: Request, res: Response) => {
      try {
        const jobId = String(req.query.jobId || "");
        const job = getJob(jobId);
        if (!job || !job.sourcePath) {
          res.status(404).json({ error: "Upload session not found." });
          return;
        }
        const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (buf.byteLength === 0) {
          res.status(400).json({ error: "Empty upload chunk received." });
          return;
        }
        fs.appendFileSync(job.sourcePath, buf);
        res.json({ ok: true, receivedBytes: buf.byteLength });
      } catch (err: unknown) {
        const formatted = formatApiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  app.post("/api/voice/upload/complete", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as { jobId?: string };
      const job = getJob(String(body.jobId || ""));
      if (!job || !job.sourcePath || !fs.existsSync(job.sourcePath)) {
        res.status(404).json({ error: "Uploaded audio file not found." });
        return;
      }

      const stat = fs.statSync(job.sourcePath);
      if (stat.size === 0) {
        res.status(400).json({ error: "Uploaded audio file is empty." });
        return;
      }

      const probe = await probeAudioFile(job.sourcePath);
      const peaks = await extractWaveformPeaks(job.sourcePath, 96);

      job.sourceByteLength = stat.size;
      job.sourceDurationSec = probe.durationSec;
      job.sourcePeaks = peaks;
      job.status = "ready";
      job.phase = "Audio ready for voice changing or editing";

      res.json({
        jobId: job.id,
        fileName: job.sourceFileName || "audio-upload",
        mimeType: job.sourceMimeType || "audio/mpeg",
        byteLength: stat.size,
        durationSec: probe.durationSec,
        peaks,
        sourceUrl: `/api/voice/jobs/${job.id}/source`,
      });
    } catch (err: unknown) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 4b. Chunked Full-Book Script Upload (up to 25 MB / 5,000,000+ Bangla characters)
  app.post("/api/voice/script-upload/init", (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as { totalBytes?: number };
      const totalBytes = Number(body.totalBytes) || 0;
      if (totalBytes > 25 * 1024 * 1024) {
        res.status(413).json({
          error: "Script manuscript exceeds the 25 MB text upload ceiling.",
        });
        return;
      }

      const job = createJobDir("upload", "uploading", "Receiving book manuscript...");
      const scriptPath = path.join(job.dirPath, "script.txt");
      fs.writeFileSync(scriptPath, Buffer.alloc(0));
      job.sourcePath = scriptPath;
      job.sourceFileName = "manuscript.txt";
      job.sourceMimeType = "text/plain; charset=utf-8";
      job.sourceByteLength = totalBytes;

      res.json({ scriptJobId: job.id });
    } catch (err: unknown) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post(
    "/api/voice/script-upload/chunk",
    express.raw({ type: "application/octet-stream", limit: "4mb" }),
    (req: Request, res: Response) => {
      try {
        const scriptJobId = String(req.query.scriptJobId || "");
        const job = getJob(scriptJobId);
        if (!job || !job.sourcePath) {
          res.status(404).json({ error: "Script upload session not found." });
          return;
        }
        const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        if (buf.byteLength === 0) {
          res.status(400).json({ error: "Empty script chunk received." });
          return;
        }
        fs.appendFileSync(job.sourcePath, buf);
        res.json({ ok: true, receivedBytes: buf.byteLength });
      } catch (err: unknown) {
        const formatted = formatApiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  // 5. Unlimited Token-Free Long-Form Voice Synthesis (Full Bangla Books & Dialogue)
  app.post("/api/voice/long-synthesize/start", (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as SynthesizeBody & {
        title?: string;
        scriptJobId?: string;
      };
      const mode = body.mode === "dialogue" ? "dialogue" : "single";
      const languageMode = parseLanguageMode(body.languageMode);
      const banglaDialect = parseBanglaDialect(body.banglaDialect);
      const autoTransliterate = body.autoTransliterateBanglish !== false;

      const voiceName =
        typeof body.voiceName === "string" && ALLOWED_VOICES.has(body.voiceName)
          ? body.voiceName
          : "Kore";
      const model =
        typeof body.model === "string" && ALLOWED_MODELS.has(body.model)
          ? body.model
          : "gemini-3.8-flash-lite-tts";
      const ageNum =
        typeof body.pronouncerAge === "number" && Number.isFinite(body.pronouncerAge)
          ? snapAgeToStep(body.pronouncerAge)
          : 30;
      const depthNum = clampVoiceDepth(body.voiceDepth);
      const vocalTexture =
        typeof body.vocalTexture === "string" ? body.vocalTexture.trim() : undefined;
      const deliveryStyle =
        typeof body.deliveryStyle === "string" ? body.deliveryStyle.trim() : undefined;
      const style = typeof body.style === "string" ? body.style.trim() : "";
      const sampleVocalSummary =
        typeof body.sampleVocalSummary === "string"
          ? body.sampleVocalSummary.trim()
          : undefined;
      const cast = sanitizeCastCharacters(body.cast);
      const charTitle =
        typeof body.characterName === "string" && body.characterName.trim()
          ? body.characterName.trim()
          : voiceName;

      if (mode === "single") {
        let scriptPath: string | undefined;
        let text = typeof body.text === "string" ? body.text.trim() : "";

        if (typeof body.scriptJobId === "string" && body.scriptJobId.trim()) {
          const uploadedScriptJob = getJob(body.scriptJobId.trim());
          if (
            !uploadedScriptJob?.sourcePath ||
            !fs.existsSync(uploadedScriptJob.sourcePath)
          ) {
            res.status(404).json({
              error: "Uploaded book script not found or expired. Please try again.",
            });
            return;
          }
          scriptPath = uploadedScriptJob.sourcePath;
          const fd = fs.openSync(scriptPath, "r");
          try {
            const snippetBuf = Buffer.alloc(512);
            const bytesRead = fs.readSync(fd, snippetBuf, 0, 512, 0);
            text = snippetBuf.subarray(0, bytesRead).toString("utf8").trim();
          } finally {
            fs.closeSync(fd);
          }
        }

        if (!text && !scriptPath) {
          res.status(400).json({ error: "Enter text to synthesize." });
          return;
        }
        const preview = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        const title =
          body.title?.trim() ||
          (preview.length > 42 ? `${preview.slice(0, 42)}…` : preview || "Multi-Character Book");

        const job = startLongSynthesizeJob(
          {
            mode: "single",
            text: scriptPath ? undefined : text,
            scriptPath,
            model,
            voiceName,
            pronouncerAge: ageNum,
            voiceDepth: depthNum,
            vocalTexture,
            deliveryStyle,
            style,
            sampleVocalSummary,
            cast,
            languageMode,
            banglaDialect,
            autoTransliterateBanglish: autoTransliterate,
            title,
            voiceSummary:
              cast.length > 1
                ? `${charTitle} + Cast (${cast.length} Voices)`
                : `${charTitle} · ${ageNum}y`,
          },
          {
            createAiClient,
            withRetry,
            synthesizeSingleChunk,
            synthesizeDialogueChunk,
            formatApiError,
          }
        );

        res.json(serializeJobStatus(job));
        return;
      }

      const rawSpeakers = Array.isArray(body.dialogue?.speakers)
        ? body.dialogue.speakers
        : [];
      const rawLines = Array.isArray(body.dialogue?.lines)
        ? body.dialogue.lines
        : [];

      if (rawSpeakers.length === 0) {
        res.status(400).json({
          error: "Dialogue mode requires at least 1 configured character.",
        });
        return;
      }

      const speakers: DialogueSpeakerInput[] = rawSpeakers.map((sp, idx) => ({
        name: (sp.name || "").trim() || `Character ${idx + 1}`,
        voiceName: ALLOWED_VOICES.has(sp.voiceName)
          ? sp.voiceName
          : idx % 2 === 0
            ? "Charon"
            : "Kore",
        age:
          typeof sp.age === "number" && Number.isFinite(sp.age)
            ? snapAgeToStep(sp.age)
            : undefined,
        depth:
          typeof sp.depth === "number" && Number.isFinite(sp.depth)
            ? clampVoiceDepth(sp.depth)
            : undefined,
        texture:
          typeof sp.texture === "string" ? sp.texture.trim() : undefined,
        deliveryStyle:
          typeof sp.deliveryStyle === "string"
            ? sp.deliveryStyle.trim()
            : undefined,
        style: typeof sp.style === "string" ? sp.style.trim() : "",
        sampleVocalSummary:
          typeof sp.sampleVocalSummary === "string"
            ? sp.sampleVocalSummary.trim()
            : undefined,
      }));

      const validLines: DialogueLineInput[] = rawLines
        .map((line) => ({
          speaker: (line.speaker || "").trim(),
          text: (line.text || "").trim(),
        }))
        .filter((line) => line.text.length > 0);

      if (validLines.length === 0) {
        res.status(400).json({
          error: "Add at least one spoken line before generating dialogue.",
        });
        return;
      }

      const usedSpeakerNames = Array.from(
        new Set(validLines.map((l) => l.speaker).filter(Boolean))
      );
      const summaryNames =
        usedSpeakerNames.length > 0
          ? usedSpeakerNames
          : speakers.map((s) => s.name);

      const job = startLongSynthesizeJob(
        {
          mode: "dialogue",
          model,
          voiceName: speakers[0].voiceName,
          pronouncerAge: ageNum,
          voiceDepth: depthNum,
          style: "",
          languageMode,
          banglaDialect,
          autoTransliterateBanglish: autoTransliterate,
          speakers,
          lines: validLines,
          title:
            body.title?.trim() ||
            (summaryNames.length <= 2
              ? `${summaryNames.join(" & ")} Dialogue`
              : `${summaryNames.slice(0, 2).join(", ")} +${summaryNames.length - 2} Drama`),
          voiceSummary:
            summaryNames.length <= 3
              ? summaryNames.join(" + ")
              : `${summaryNames.slice(0, 3).join(", ")} +${summaryNames.length - 3} more`,
        },
        {
          createAiClient,
          withRetry,
          synthesizeSingleChunk,
          synthesizeDialogueChunk,
          formatApiError,
        }
      );

      res.json(serializeJobStatus(job));
    } catch (err: unknown) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 6. 60+ Minute Long-Form Audio Voice Changer (AI Full Re-Voice OR Fast Studio Acoustic Morph)
  app.post("/api/voice/voice-changer/start", (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        sourceJobId?: string;
        changeMode?: VoiceChangeMode;
        model?: string;
        voiceName?: string;
        pronouncerAge?: number;
        voiceDepth?: number;
        vocalTexture?: string;
        deliveryStyle?: string;
        style?: string;
        sampleVocalSummary?: string;
        languageMode?: LanguageMode;
        banglaDialect?: BanglaDialect;
        mastering?: MasteringPayload;
        characterLabel?: string;
      };

      const sourceJobId = String(body.sourceJobId || "").trim();
      if (!sourceJobId) {
        res.status(400).json({
          error: "Upload an audio file first before starting voice conversion.",
        });
        return;
      }

      const changeMode: VoiceChangeMode =
        body.changeMode === "studio-morph" ? "studio-morph" : "ai-revoice";
      const voiceName =
        typeof body.voiceName === "string" && ALLOWED_VOICES.has(body.voiceName)
          ? body.voiceName
          : "Kore";
      const model =
        typeof body.model === "string" && ALLOWED_MODELS.has(body.model)
          ? body.model
          : "gemini-3.8-flash-lite-tts";
      const ageNum =
        typeof body.pronouncerAge === "number" && Number.isFinite(body.pronouncerAge)
          ? snapAgeToStep(body.pronouncerAge)
          : 30;
      const depthNum = clampVoiceDepth(body.voiceDepth);
      const vocalTexture =
        typeof body.vocalTexture === "string" ? body.vocalTexture.trim() : undefined;
      const deliveryStyle =
        typeof body.deliveryStyle === "string" ? body.deliveryStyle.trim() : undefined;
      const languageMode = parseLanguageMode(body.languageMode);
      const banglaDialect = parseBanglaDialect(body.banglaDialect);
      const style = typeof body.style === "string" ? body.style.trim() : "";
      const sampleVocalSummary =
        typeof body.sampleVocalSummary === "string"
          ? body.sampleVocalSummary.trim()
          : undefined;

      const sourceJob = getJob(sourceJobId);
      const baseName = (sourceJob?.sourceFileName || "Audio").replace(
        /\.[^.]+$/,
        ""
      );
      const charLabel = body.characterLabel?.trim() || voiceName;

      const job = startVoiceChangeJob(
        {
          sourceJobId,
          changeMode,
          model,
          voiceName,
          pronouncerAge: ageNum,
          voiceDepth: depthNum,
          vocalTexture,
          deliveryStyle,
          style,
          sampleVocalSummary,
          languageMode,
          banglaDialect,
          mastering: body.mastering,
          voiceSummary: `${charLabel} · ${ageNum}y · ${
            changeMode === "ai-revoice" ? "AI Re-Voice" : "Studio Morph"
          }`,
          title: `${baseName} (${charLabel})`,
        },
        {
          createAiClient,
          withRetry,
          synthesizeSingleChunk,
          synthesizeDialogueChunk,
          formatApiError,
        }
      );

      res.json(serializeJobStatus(job));
    } catch (err: unknown) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 6b. Side-by-Side Age & Voice Comparison Audition (Same text, same character, same emotion, multiple ages)
  app.post("/api/voice/age-compare", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        text?: string;
        voiceName?: string;
        ages?: number[];
        voiceDepth?: number;
        vocalTexture?: string;
        deliveryStyle?: string;
        emotion?: string;
        style?: string;
        sampleVocalSummary?: string;
        languageMode?: LanguageMode;
        banglaDialect?: BanglaDialect;
        model?: string;
      };

      const rawText = typeof body.text === "string" ? body.text.trim() : "";
      if (!rawText) {
        res.status(400).json({ error: "Enter a test sentence to compare voice ages." });
        return;
      }

      const voiceName =
        typeof body.voiceName === "string" && ALLOWED_VOICES.has(body.voiceName)
          ? body.voiceName
          : "Charon";
      const model =
        typeof body.model === "string" && ALLOWED_MODELS.has(body.model)
          ? body.model
          : "gemini-3.8-flash-lite-tts";
      const depthNum = clampVoiceDepth(body.voiceDepth);
      const vocalTexture =
        typeof body.vocalTexture === "string" ? body.vocalTexture.trim() : "natural";
      const deliveryStyle =
        typeof body.deliveryStyle === "string"
          ? body.deliveryStyle.trim()
          : "Storytelling";
      const languageMode = parseLanguageMode(body.languageMode);
      const banglaDialect = parseBanglaDialect(body.banglaDialect);
      const userStyle = typeof body.style === "string" ? body.style.trim() : "";
      const sampleVocalSummary =
        typeof body.sampleVocalSummary === "string"
          ? body.sampleVocalSummary.trim()
          : undefined;

      const requestedAges =
        Array.isArray(body.ages) && body.ages.length > 0
          ? body.ages.slice(0, 5).map((a) => snapAgeToStep(Number(a)))
          : [20, 35, 50, 70];
      const uniqueAges = Array.from(new Set(requestedAges));

      const emotionKey =
        typeof body.emotion === "string" &&
        EMOTION_CANONICAL_MAP[body.emotion.toLowerCase().trim()]
          ? EMOTION_CANONICAL_MAP[body.emotion.toLowerCase().trim()]
          : null;

      const wrappedText =
        emotionKey && !rawText.includes(`<${emotionKey}>`)
          ? `<${emotionKey}>${rawText}</${emotionKey}>`
          : rawText;

      const ai = createAiClient();
      const samples: Array<{
        age: number;
        stageLabel: string;
        audioBase64: string;
        mimeType: string;
        byteLength: number;
        directionSummary: string;
      }> = [];

      // Synthesize sequentially (gentle on rate limits while keeping identical text/voice/emotion)
      for (const age of uniqueAges) {
        const result = await synthesizeSingleChunk(ai, wrappedText, {
          model,
          voiceName,
          pronouncerAge: age,
          voiceDepth: depthNum,
          vocalTexture,
          deliveryStyle,
          style: userStyle,
          sampleVocalSummary,
          languageMode,
          banglaDialect,
          autoTransliterateBanglish: false,
        });
        samples.push({
          age,
          stageLabel: getAgeStageLabel(age),
          audioBase64: result.wavBuffer.toString("base64"),
          mimeType: result.mimeType,
          byteLength: result.wavBuffer.byteLength,
          directionSummary: `${voiceName} · ${age}y (${getAgeStageLabel(age)}) · Depth ${depthNum}/5 · ${vocalTexture}${emotionKey ? ` · ${emotionKey}` : ""}`,
        });
      }

      res.json({
        voiceName,
        model,
        engineNote:
          "Generated using prompt-based AI vocal age & maturity direction on the same voice timbre (distinct from post-processing pitch shift in Mastering).",
        samples,
      });
    } catch (err: unknown) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 7. Job Status, Cancel, Streaming Audio Playback & 60-Min Server Mastering Export
  app.get("/api/voice/jobs/:jobId/status", (req: Request, res: Response) => {
    const job = getJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: "Voice job not found or expired." });
      return;
    }
    res.json(serializeJobStatus(job));
  });

  app.post("/api/voice/jobs/:jobId/cancel", (req: Request, res: Response) => {
    const ok = cancelJob(req.params.jobId);
    if (!ok) {
      res.status(404).json({ error: "Voice job not found." });
      return;
    }
    const job = getJob(req.params.jobId);
    res.json(job ? serializeJobStatus(job) : { ok: true });
  });

  // Helper: safely stream or force-download verified audio files with full Content-Length & Content-Disposition
  const sendAudioFile = (
    req: Request,
    res: Response,
    filePath: string,
    mimeType: string,
    fallbackFilename: string
  ) => {
    const isDownload =
      req.query.download === "1" || req.query.download === "true";
    const rawName =
      typeof req.query.filename === "string" && req.query.filename.trim()
        ? req.query.filename.trim()
        : fallbackFilename;
    const safeName =
      rawName
        .replace(/[^a-zA-Z0-9._-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 100) || fallbackFilename;

    res.setHeader("Content-Type", mimeType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Accept-Ranges", "bytes");
    if (isDownload) {
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${safeName}"`
      );
      res.setHeader("Cache-Control", "no-store");
    }
    res.sendFile(filePath);
  };

  app.get("/api/voice/jobs/:jobId/source", (req: Request, res: Response) => {
    const job = getJob(req.params.jobId);
    if (!job?.sourcePath || !fs.existsSync(job.sourcePath)) {
      res.status(404).json({ error: "Source audio not found." });
      return;
    }
    sendAudioFile(
      req,
      res,
      job.sourcePath,
      job.sourceMimeType || "audio/mpeg",
      job.sourceFileName || "source-audio.mp3"
    );
  });

  app.get(
    "/api/voice/jobs/:jobId/result.wav",
    async (req: Request, res: Response) => {
      const job = getJob(req.params.jobId);
      if (job?.resultWavPath && fs.existsSync(job.resultWavPath)) {
        sendAudioFile(
          req,
          res,
          job.resultWavPath,
          "audio/wav",
          `bismoytori-${job.id}.wav`
        );
        return;
      }
      // Fallback to persistent saved_renders if server restarted
      const savedDir = getSavedRenderDir(req.params.jobId);
      if (savedDir) {
        const savedWav = path.join(savedDir, "result.wav");
        const savedMp3 = path.join(savedDir, "result.mp3");
        if (fs.existsSync(savedWav)) {
          sendAudioFile(
            req,
            res,
            savedWav,
            "audio/wav",
            `bismoytori-${req.params.jobId}.wav`
          );
          return;
        }
        if (fs.existsSync(savedMp3)) {
          try {
            await renderMasteredAudioFile(savedMp3, savedWav, undefined, "wav");
            sendAudioFile(
              req,
              res,
              savedWav,
              "audio/wav",
              `bismoytori-${req.params.jobId}.wav`
            );
            return;
          } catch {
            // fall through to 404
          }
        }
      }
      res.status(404).json({ error: "Converted WAV audio not ready." });
    }
  );

  app.get("/api/voice/jobs/:jobId/result.mp3", (req: Request, res: Response) => {
    const job = getJob(req.params.jobId);
    if (job?.resultMp3Path && fs.existsSync(job.resultMp3Path)) {
      sendAudioFile(
        req,
        res,
        job.resultMp3Path,
        "audio/mpeg",
        `bismoytori-${job.id}.mp3`
      );
      return;
    }
    // Fallback to persistent saved_renders if server restarted
    const savedDir = getSavedRenderDir(req.params.jobId);
    if (savedDir) {
      const savedMp3 = path.join(savedDir, "result.mp3");
      if (fs.existsSync(savedMp3)) {
        sendAudioFile(
          req,
          res,
          savedMp3,
          "audio/mpeg",
          `bismoytori-${req.params.jobId}.mp3`
        );
        return;
      }
    }
    res.status(404).json({ error: "Converted MP3 audio not ready." });
  });

  app.post(
    "/api/voice/jobs/:jobId/master",
    async (req: Request, res: Response) => {
      try {
        const job = getJob(req.params.jobId);
        const savedDir = !job ? getSavedRenderDir(req.params.jobId) : null;
        if (!job && !savedDir) {
          res.status(404).json({ error: "Audio session not found or expired." });
          return;
        }
        const body = (req.body ?? {}) as {
          assetKind?: "source" | "result";
          format?: "mp3" | "wav";
          mastering?: MasteringPayload;
        };
        const inputPath = job
          ? resolveJobAudioPath(job.id, body.assetKind)
          : savedDir
            ? fs.existsSync(path.join(savedDir, "result.wav"))
              ? path.join(savedDir, "result.wav")
              : path.join(savedDir, "result.mp3")
            : null;
        if (!inputPath || !fs.existsSync(inputPath)) {
          res.status(404).json({ error: "Audio file not found for mastering." });
          return;
        }

        const format = body.format === "wav" ? "wav" : "mp3";
        const exportFile = `master_${Date.now()}.${format}`;
        const outDir = job
          ? job.dirPath
          : path.join(os.tmpdir(), "bismoytori-saved-exports", req.params.jobId);
        fs.mkdirSync(outDir, { recursive: true });
        const outputPath = path.join(outDir, exportFile);

        const rendered = await renderMasteredAudioFile(
          inputPath,
          outputPath,
          body.mastering,
          format
        );

        res.json({
          downloadUrl: job
            ? `/api/voice/jobs/${job.id}/export/${exportFile}`
            : `/api/voice/saved/${encodeURIComponent(req.params.jobId)}/export/${exportFile}`,
          byteLength: rendered.byteLength,
          durationSec: rendered.durationSec,
          format,
        });
      } catch (err: unknown) {
        const formatted = formatApiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  app.get(
    "/api/voice/jobs/:jobId/export/:fileName",
    (req: Request, res: Response) => {
      const job = getJob(req.params.jobId);
      const fileName = req.params.fileName || "";
      if (!job || !isSafeExportName(fileName)) {
        res.status(404).json({ error: "Exported file not found." });
        return;
      }
      const targetPath = path.join(job.dirPath, fileName);
      if (!fs.existsSync(targetPath)) {
        res.status(404).json({ error: "Exported file not found." });
        return;
      }
      const mime = fileName.endsWith(".wav") ? "audio/wav" : "audio/mpeg";
      sendAudioFile(req, res, targetPath, mime, fileName);
    }
  );

  app.get(
    "/api/voice/jobs/:jobId/transcript.txt",
    (req: Request, res: Response) => {
      const job = getJob(req.params.jobId);
      if (job) {
        if (job.transcriptPath && fs.existsSync(job.transcriptPath)) {
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
          res.sendFile(job.transcriptPath);
          return;
        }
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.send(job.transcript || "");
        return;
      }
      const savedDir = getSavedRenderDir(req.params.jobId);
      if (savedDir && fs.existsSync(path.join(savedDir, "transcript.txt"))) {
        res.setHeader("Content-Type", "text/plain; charset=utf-8");
        res.sendFile(path.join(savedDir, "transcript.txt"));
        return;
      }
      res.status(404).json({ error: "Transcript not found." });
    }
  );

  // 7b. Persistent Saved Renders (survives server restarts & page reloads)
  app.get("/api/voice/saved", async (_req: Request, res: Response) => {
    try {
      const items = await listSavedRenders();
      res.json({
        renders: items.map((item) => ({
          ...item,
          audioUrl: `/api/voice/saved/${encodeURIComponent(item.id)}/result.mp3`,
          resultMp3Url: `/api/voice/saved/${encodeURIComponent(item.id)}/result.mp3`,
          resultWavUrl: `/api/voice/saved/${encodeURIComponent(item.id)}/result.wav`,
          transcriptUrl: item.hasTranscript
            ? `/api/voice/saved/${encodeURIComponent(item.id)}/transcript.txt`
            : undefined,
        })),
      });
    } catch (err: unknown) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.get("/api/voice/saved/:id/result.mp3", (req: Request, res: Response) => {
    const dir = getSavedRenderDir(req.params.id);
    if (!dir) {
      res.status(404).json({ error: "Saved MP3 render not found." });
      return;
    }
    const mp3Path = path.join(dir, "result.mp3");
    if (!fs.existsSync(mp3Path)) {
      res.status(404).json({ error: "Saved MP3 file not found." });
      return;
    }
    sendAudioFile(
      req,
      res,
      mp3Path,
      "audio/mpeg",
      `bismoytori-${req.params.id}.mp3`
    );
  });

  app.get(
    "/api/voice/saved/:id/result.wav",
    async (req: Request, res: Response) => {
      const dir = getSavedRenderDir(req.params.id);
      if (!dir) {
        res.status(404).json({ error: "Saved audio render not found." });
        return;
      }
      const wavPath = path.join(dir, "result.wav");
      const mp3Path = path.join(dir, "result.mp3");
      if (fs.existsSync(wavPath)) {
        sendAudioFile(
          req,
          res,
          wavPath,
          "audio/wav",
          `bismoytori-${req.params.id}.wav`
        );
        return;
      }
      if (!fs.existsSync(mp3Path)) {
        res.status(404).json({ error: "Saved audio file not found." });
        return;
      }
      try {
        const tmpWavDir = path.join(
          os.tmpdir(),
          "bismoytori-saved-exports",
          req.params.id
        );
        fs.mkdirSync(tmpWavDir, { recursive: true });
        const tmpWavPath = path.join(tmpWavDir, "result.wav");
        if (!fs.existsSync(tmpWavPath)) {
          await renderMasteredAudioFile(mp3Path, tmpWavPath, undefined, "wav");
        }
        sendAudioFile(
          req,
          res,
          tmpWavPath,
          "audio/wav",
          `bismoytori-${req.params.id}.wav`
        );
      } catch (err: unknown) {
        const formatted = formatApiError(err);
        res.status(formatted.status).json({ error: formatted.message });
      }
    }
  );

  app.get(
    "/api/voice/saved/:id/export/:fileName",
    (req: Request, res: Response) => {
      const dir = getSavedRenderDir(req.params.id);
      const fileName = req.params.fileName || "";
      if (!dir || !isSafeExportName(fileName)) {
        res.status(404).json({ error: "Exported file not found." });
        return;
      }
      const tmpTargetPath = path.join(
        os.tmpdir(),
        "bismoytori-saved-exports",
        req.params.id,
        fileName
      );
      const savedTargetPath = path.join(dir, fileName);
      const targetPath = fs.existsSync(tmpTargetPath)
        ? tmpTargetPath
        : savedTargetPath;
      if (!fs.existsSync(targetPath)) {
        res.status(404).json({ error: "Exported file not found." });
        return;
      }
      const mime = fileName.endsWith(".wav") ? "audio/wav" : "audio/mpeg";
      sendAudioFile(req, res, targetPath, mime, fileName);
    }
  );

  app.get("/api/voice/saved/:id/transcript.txt", (req: Request, res: Response) => {
    const dir = getSavedRenderDir(req.params.id);
    if (!dir) {
      res.status(404).json({ error: "Transcript not found." });
      return;
    }
    const transcriptPath = path.join(dir, "transcript.txt");
    if (!fs.existsSync(transcriptPath)) {
      res.status(404).json({ error: "Transcript not found." });
      return;
    }
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.sendFile(transcriptPath);
  });

  app.delete("/api/voice/saved/:id", (req: Request, res: Response) => {
    const ok = deleteSavedRender(req.params.id);
    if (!ok) {
      res.status(404).json({ error: "Saved render not found." });
      return;
    }
    res.json({ ok: true });
  });

  // 8. Literary Auto-XML Notation Director (Emotion, Delivery, Vocal Cues, Pause <=2s — NEVER touches <Character> tags)
  app.post("/api/voice/auto-xml", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        script?: string;
        languageMode?: LanguageMode;
        banglaDialect?: BanglaDialect;
      };
      const rawScript = typeof body.script === "string" ? body.script.trim() : "";
      if (!rawScript) {
        res.status(400).json({ error: "Enter or paste your story script first." });
        return;
      }

      const ai = createAiClient();
      const prompt = `You are a master Bengali & literary audio-drama director (Golpokothon Director) helping an author enrich their written story with expressive voice notations.

FIRST: Read the writer's prose deeply and carefully. Understand:
- What story is actually being told (genre, subtext, emotional journey, pacing).
- What mental picture, mood, and atmosphere the writer wants the listener to feel and see.

TASK: Suggest and apply expressive XML audio notations to the script with TASTE and RESTRAINT — like a real human studio director, NEVER cluttering every single sentence.

STRICT ALLOWED TAGS ONLY (use exact spelling & casing):
1. Emotion wrapper tags (wrap a meaningful emotional phrase/sentence):
   <Nostalgic>...</Nostalgic>, <Suspense>...</Suspense>, <Melancholy>...</Melancholy>, <Warm_Joy>...</Warm_Joy>, <Sarcastic>...</Sarcastic>, <Urgent>...</Urgent>, <Furious>...</Furious>, <Awe>...</Awe>, <Tender>...</Tender>, <Romantic>...</Romantic>, <Fearful>...</Fearful>, <Confident>...</Confident>, <Disgust>...</Disgust>, <Playful>...</Playful>
2. Voice Delivery wrapper tags (wrap when vocal projection/tempo genuinely shifts):
   <Whisper>...</Whisper>, <Soft>...</Soft>, <Dramatic>...</Dramatic>, <Slow>...</Slow>, <Fast>...</Fast>, <Deliberate>...</Deliberate>, <Conversational>...</Conversational>, <Storytelling>...</Storytelling>, <Monologue>...</Monologue>, <Stage_Like>...</Stage_Like>, <Intimate>...</Intimate>, <Firm>...</Firm>, <Loud>...</Loud>, <Shouting>...</Shouting>
3. Inline Vocal Cues (place naturally right before or inside a beat — never overuse):
   <breath>, <sigh>, <laugh>, <gasp>, <chuckle>, <sob>, <giggle>, <cough>, <yawn>, <groan>, <pant>, <sniff>, |mhm|, |yeah|
4. Timed Pauses (STRICT MAXIMUM 2.0 SECONDS — NEVER exceed 2s):
   <pause:0.5s>, <pause:1s>, <pause:1.5s>, <pause:2s>

CRITICAL NON-NEGOTIABLE RULES:
- DO NOT add, remove, rename, or modify ANY <Character> tags (such as <Arjun>, <Ananya>, <রহিম>, <Narrator>, etc.). If the author already placed character tags, keep them 100% untouched in their exact positions and nest emotion/delivery tags cleanly inside them. If there are no character tags, DO NOT add any character tags!
- DO NOT rewrite, translate, delete, or alter a single spoken word or punctuation mark of the writer's prose. Every original word must remain intact.
- FORMATTING RULE: Start EVERY inserted XML tag block (<Emotion>, <Delivery>, <pause:...>, and standalone cues) on a NEW LINE so the script is super easy to read and edit.
- Keep annotations tasteful and purposeful (typically 4–18 well-chosen notations depending on script length).
- Return concise JSON matching the schema. Write "literaryReading", "storyTheme", "visualImagery", and each suggestion's "reason" clearly (matching the user's language or clear English/Bangla mix).

WRITER'S SCRIPT:
${rawScript}`;

      const response = await withRetry(
        () =>
          ai.models.generateContent({
            model: "gemini-4-hydrogen",
            contents: prompt,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  literaryReading: { type: Type.STRING },
                  storyTheme: { type: Type.STRING },
                  visualImagery: { type: Type.STRING },
                  annotatedScript: { type: Type.STRING },
                  suggestions: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        excerpt: { type: Type.STRING },
                        tag: { type: Type.STRING },
                        category: {
                          type: Type.STRING,
                          enum: ["emotion", "cue", "delivery", "pause"],
                        },
                        reason: { type: Type.STRING },
                      },
                      required: ["excerpt", "tag", "category", "reason"],
                    },
                  },
                },
                required: [
                  "literaryReading",
                  "storyTheme",
                  "visualImagery",
                  "annotatedScript",
                  "suggestions",
                ],
              },
            },
          }),
        2
      );

      const parsed = JSON.parse((response.text ?? "{}").trim()) as {
        literaryReading?: string;
        storyTheme?: string;
        visualImagery?: string;
        annotatedScript?: string;
        suggestions?: Array<{
          excerpt?: string;
          tag?: string;
          category?: string;
          reason?: string;
        }>;
      };

      // Enforce <= 2s pause cap and start every XML tag block cleanly on a new line
      const clampedScript = (parsed.annotatedScript || rawScript)
        .replace(
          /<pause\s*[:=]\s*(\d+(?:\.\d+)?)\s*s?\s*\/?>/gi,
          (_m, secStr: string) => {
            const val = Number.parseFloat(secStr);
            const safe = Number.isFinite(val)
              ? Math.max(0.25, Math.min(2, Math.round(val * 100) / 100))
              : 1;
            return `<pause:${safe}s>`;
          }
        )
        // Put every opening XML tag (<Tag> or <pause:...>) on a new line (keep directly adjacent nested tags like <Romantic><Whisper> together)
        .replace(/([^\n>])[ \t]*(<(?!\/)[A-Za-z][^<>\n]*>)/g, "$1\n$2")
        // Separate pause tags from following text/tags onto a new line
        .replace(/(<pause:\d+(?:\.\d+)?s>)[ \t]*(?!\n)/gi, "$1\n")
        // Put text resuming after a closing tag </Tag> onto a new line (unless immediately followed by another closing tag)
        .replace(/(<\/[A-Za-z][^<>\n]*>)[ \t]*(?!\n|<\/)/g, "$1\n")
        // Clean excess blank lines and stray line spaces
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n[ \t]+/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

      const safeSuggestions = Array.isArray(parsed.suggestions)
        ? parsed.suggestions
            .filter((s) => s && typeof s.tag === "string" && typeof s.reason === "string")
            .slice(0, 40)
            .map((s) => ({
              excerpt: String(s.excerpt || "").slice(0, 140),
              tag: String(s.tag || "").trim(),
              category:
                s.category === "cue" ||
                s.category === "delivery" ||
                s.category === "pause"
                  ? s.category
                  : "emotion",
              reason: String(s.reason || "").trim(),
            }))
        : [];

      res.json({
        literaryReading:
          parsed.literaryReading ||
          "Analyzed the story's narrative pacing and emotional beats.",
        storyTheme: parsed.storyTheme || "Atmospheric Narrative",
        visualImagery:
          parsed.visualImagery ||
          "Cinematic visual storytelling grounded in the writer's scene descriptions.",
        annotatedScript: clampedScript,
        suggestions: safeSuggestions,
      });
    } catch (err: unknown) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 9. Picture Storytelling Storyboard Planner (5–10s scenes + Sequential CapCut Naming + Flow/Veo Prompts)
  app.post("/api/story/storyboard-plan", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        script?: string;
        sceneDurationSec?: number;
        visualStyle?: string;
        aspectRatio?: string;
        targetTotalSec?: number;
      };

      const rawScript = typeof body.script === "string" ? body.script.trim() : "";
      if (!rawScript) {
        res.status(400).json({ error: "Enter or paste your story script first." });
        return;
      }

      const sceneDurationSec = Math.max(
        5,
        Math.min(10, Math.round(Number(body.sceneDurationSec) || 6))
      );
      const aspectRatio =
        body.aspectRatio === "9:16" ||
        body.aspectRatio === "1:1" ||
        body.aspectRatio === "4:3"
          ? body.aspectRatio
          : "16:9";
      const visualStyle =
        typeof body.visualStyle === "string" && body.visualStyle.trim()
          ? body.visualStyle.trim()
          : "Cinematic Film Still (35mm realistic lighting)";

      const cleanSpoken = rawScript
        .replace(/<\/?[^<>\n]{1,64}>/g, " ")
        .replace(/\|[a-z]+\|/gi, " ")
        .replace(/\s+/g, " ")
        .trim();
      const words = cleanSpoken ? cleanSpoken.split(/\s+/).length : 0;

      const estimatedFromWords = Math.max(
        sceneDurationSec,
        Math.round((words / 135) * 60)
      );
      const totalEstimatedSec =
        typeof body.targetTotalSec === "number" &&
        Number.isFinite(body.targetTotalSec) &&
        body.targetTotalSec >= 5
          ? Math.round(body.targetTotalSec)
          : estimatedFromWords;

      const sceneCount = Math.max(
        1,
        Math.min(60, Math.ceil(totalEstimatedSec / sceneDurationSec))
      );

      const ai = createAiClient();
      const prompt = `You are a master cinematic storyboard director turning a written story into a sequential picture-storytelling timeline for CapCut / video editing and Google Flow / Veo.

PARAMETERS:
- Target number of sequential scenes: EXACTLY ${sceneCount} scenes
- Duration per scene: ${sceneDurationSec} seconds (covering 0s to ~${totalEstimatedSec}s)
- Visual Style: ${visualStyle}
- Aspect Ratio: ${aspectRatio}

INSTRUCTIONS:
1. Deeply understand the story, setting, era, culture (e.g., Bengali / South Asian details if Bengali prose), lighting, and characters.
2. First define a consistent VISUAL BIBLE:
   - "storyTitle": short evocative English/Bangla title
   - "artDirection": cohesive cinematography, lens, texture, and style rule across ALL scenes
   - "characterVisuals": consistent appearance (age, clothing, hair, defining props) of main characters so every scene looks like the same film
   - "colorPalette": consistent lighting & color mood
3. Break the story chronologically from start to finish into EXACTLY ${sceneCount} sequential beats (each representing ~${sceneDurationSec} seconds of narration).
4. For EACH scene provide:
   - "sceneSlug": 2–4 lowercase English words separated by underscores describing the shot (e.g. "rainy_village_lantern", "old_man_window_gaze"). ASCII letters/numbers/underscores ONLY.
   - "narrationExcerpt": the exact brief line(s) from the story spoken during this ${sceneDurationSec}s window.
   - "visualSummary": concise 1-sentence description of what appears on screen.
   - "imagePrompt": rich, detailed English prompt for generating a high-fidelity still picture (Gemini Image / Imagen / Flow). Include subject, action, setting, lighting, camera angle, framing (${aspectRatio}), and visual style. Mention consistent character appearance whenever a character appears. Never include text/subtitles/watermarks in the image.
   - "veoMotionPrompt": cinematic English motion prompt tailored for Google Flow / Veo (${sceneDurationSec}s clip) describing subtle camera movement (slow dolly-in, gentle pan, drifting rain/dust, blinking lantern light) and atmospheric motion.

STORY SCRIPT:
${rawScript.slice(0, 24000)}`;

      const response = await withRetry(
        () =>
          ai.models.generateContent({
            model: "gemini-4-hydrogen",
            contents: prompt,
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  storyTitle: { type: Type.STRING },
                  artDirection: { type: Type.STRING },
                  characterVisuals: { type: Type.STRING },
                  colorPalette: { type: Type.STRING },
                  scenes: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        sceneSlug: { type: Type.STRING },
                        narrationExcerpt: { type: Type.STRING },
                        visualSummary: { type: Type.STRING },
                        imagePrompt: { type: Type.STRING },
                        veoMotionPrompt: { type: Type.STRING },
                      },
                      required: [
                        "sceneSlug",
                        "narrationExcerpt",
                        "visualSummary",
                        "imagePrompt",
                        "veoMotionPrompt",
                      ],
                    },
                  },
                },
                required: [
                  "storyTitle",
                  "artDirection",
                  "characterVisuals",
                  "colorPalette",
                  "scenes",
                ],
              },
            },
          }),
        2
      );

      const parsed = JSON.parse((response.text ?? "{}").trim()) as {
        storyTitle?: string;
        artDirection?: string;
        characterVisuals?: string;
        colorPalette?: string;
        scenes?: Array<{
          sceneSlug?: string;
          narrationExcerpt?: string;
          visualSummary?: string;
          imagePrompt?: string;
          veoMotionPrompt?: string;
        }>;
      };

      const fmtStamp = (sec: number) => {
        const s = Math.max(0, Math.round(sec));
        const m = Math.floor(s / 60);
        const rem = s % 60;
        return `${String(m).padStart(2, "0")}m${String(rem).padStart(2, "0")}s`;
      };

      const rawScenes = Array.isArray(parsed.scenes) ? parsed.scenes : [];
      const scenes = rawScenes.map((s, idx) => {
        const startSec = idx * sceneDurationSec;
        const endSec = Math.min(
          Math.max(totalEstimatedSec, (idx + 1) * sceneDurationSec),
          (idx + 1) * sceneDurationSec
        );
        const durationSec = Math.max(1, endSec - startSec);
        const safeSlug =
          String(s.sceneSlug || `scene_${idx + 1}`)
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "_")
            .replace(/^_+|_+$/g, "")
            .slice(0, 36) || `scene_${idx + 1}`;
        const pad3 = String(idx + 1).padStart(3, "0");
        const fileBaseName = `${pad3}_${fmtStamp(startSec)}-${fmtStamp(endSec)}_${safeSlug}`;

        return {
          id: `scene-${Date.now()}-${idx + 1}`,
          index: idx + 1,
          startSec,
          endSec,
          durationSec,
          fileBaseName,
          narrationExcerpt: String(s.narrationExcerpt || "").trim(),
          visualSummary: String(s.visualSummary || "").trim(),
          imagePrompt: String(s.imagePrompt || "").trim(),
          veoMotionPrompt: String(s.veoMotionPrompt || "").trim(),
        };
      });

      res.json({
        storyTitle: parsed.storyTitle || "Bismoytori Visual Story",
        artDirection: parsed.artDirection || visualStyle,
        characterVisuals:
          parsed.characterVisuals || "Consistent main character styling across all frames.",
        colorPalette:
          parsed.colorPalette || "Warm cinematic storytelling palette.",
        sceneDurationSec,
        totalEstimatedSec:
          scenes.length > 0
            ? scenes[scenes.length - 1].endSec
            : totalEstimatedSec,
        aspectRatio,
        visualStyle,
        scenes,
      });
    } catch (err: unknown) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 10. Storyboard Scene Image Generation (Gemini Image / Nano Banana 2.1)
  app.post("/api/story/generate-image", async (req: Request, res: Response) => {
    try {
      const body = (req.body ?? {}) as {
        prompt?: string;
        aspectRatio?: string;
        imageModel?: string;
      };

      const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
      if (!prompt) {
        res.status(400).json({ error: "Image prompt cannot be empty." });
        return;
      }

      const safeRatio =
        body.aspectRatio === "9:16" ||
        body.aspectRatio === "1:1" ||
        body.aspectRatio === "4:3"
          ? body.aspectRatio
          : "16:9";
      const safeModel =
        body.imageModel === "gemini-nano-banana-2.1"
          ? "gemini-nano-banana-2.1"
          : "gemini-3.1-flash-lite-image";

      const ai = createAiClient();
      const response = await withRetry(
        () =>
          ai.models.generateContent({
            model: safeModel,
            contents: prompt,
            config: {
              imageConfig: {
                aspectRatio: safeRatio,
              },
            },
          }),
        2
      );

      const parts = response.candidates?.[0]?.content?.parts ?? [];
      let imageBase64 = "";
      let mimeType = "image/png";
      for (const part of parts) {
        if (part.inlineData?.data) {
          imageBase64 = part.inlineData.data;
          mimeType = part.inlineData.mimeType || "image/png";
          break;
        }
      }

      if (!imageBase64) {
        res.status(502).json({
          error:
            "The image model did not return image data for this prompt. Try adjusting the prompt or switching models.",
        });
        return;
      }

      res.json({
        imageDataUrl: `data:${mimeType};base64,${imageBase64}`,
        mimeType,
        modelUsed: safeModel,
      });
    } catch (err: unknown) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Catch any unmatched /api/* route with JSON 404 so it never falls through to SPA HTML
  app.use("/api", (req: Request, res: Response) => {
    res
      .status(404)
      .json({ error: `API endpoint not found: ${req.method} ${req.originalUrl}` });
  });

  // Always return JSON for Express/body-parser errors on /api/* routes (e.g. 413 PayloadTooLargeError, 400 invalid JSON)
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.originalUrl.startsWith("/api") && !req.path.startsWith("/api")) {
      next(err);
      return;
    }
    if (res.headersSent) {
      next(err);
      return;
    }
    const errObj = err as {
      type?: string;
      status?: number;
      statusCode?: number;
      message?: string;
    };
    if (errObj?.type === "entity.too.large" || errObj?.status === 413) {
      res.status(413).json({
        error:
          "Request payload exceeded single-transfer size. The studio will stream large scripts or audio in chunks automatically.",
      });
      return;
    }
    if (
      errObj?.type === "entity.parse.failed" ||
      (err instanceof SyntaxError && (errObj?.status === 400 || errObj?.statusCode === 400))
    ) {
      res.status(400).json({
        error: "Invalid JSON request body sent to voice server.",
      });
      return;
    }
    const status =
      typeof errObj?.status === "number" && errObj.status >= 400 && errObj.status < 600
        ? errObj.status
        : 500;
    res.status(status).json({
      error: errObj?.message || "Unexpected server error while processing voice request.",
    });
  });

  // Absolute firewall: never let any /api/* path reach Vite middleware or SPA index.html
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.originalUrl === "/api" || req.originalUrl.startsWith("/api/")) {
      res.status(404).json({ error: "API endpoint not found." });
      return;
    }
    next();
  });

  const isProduction = process.env.NODE_ENV === "production";
  const distPath = path.resolve(__dirname, "dist");

  if (!isProduction) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: "spa",
      plugins: [
        {
          name: "disable-hmr-client-ws",
          enforce: "post",
          transform(code, id) {
            if (id.includes("vite/dist/client/client.mjs")) {
              return {
                code: code.replace(
                  "transport.connect(createHMRHandler(handleMessage));",
                  "/* HMR WebSocket disabled in studio preview */"
                ),
                map: null,
              };
            }
            return null;
          },
        },
      ],
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.use((req: Request, res: Response) => {
      if (req.method !== "GET") {
        res.status(404).json({ error: "Not found." });
        return;
      }
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`Bismoytori Voice Studio listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
