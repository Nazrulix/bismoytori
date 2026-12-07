import type {
  BanglaDialect,
  DialogueLine,
  DialogueSpeaker,
  EqBandConfig,
  EqBandGains,
  EqPreset,
  MasteringSettings,
  ScriptPreset,
  StudioCharacter,
  StylePreset,
  TtsModel,
  VocalTexture,
  VoiceDeliveryTagName,
  VoiceDepth,
  VoiceName,
  VoiceProfile,
} from "../types/voice";

import { KANKAL_SCRIPT } from "./kankal";

export const AGE_MIN = 10;
export const AGE_MAX = 85;
export const AGE_STEP = 5;

export const AGE_TICKS = [10, 20, 35, 50, 70, 85] as const;

export const AGE_COMPARISON_PRESETS = [
  { age: 20, label: "20y · Young Adult" },
  { age: 35, label: "35y · Mature Adult" },
  { age: 50, label: "50y · Older Adult" },
  { age: 70, label: "70y · Elderly" },
] as const;

export const VOICE_DEPTH_OPTIONS: Array<{
  value: VoiceDepth;
  label: string;
  shortLabel: string;
  banglaLabel: string;
  description: string;
}> = [
  {
    value: 1,
    label: "Light & Airy",
    shortLabel: "Light",
    banglaLabel: "হালকা",
    description: "Bright, delicate head-voice resonance",
  },
  {
    value: 2,
    label: "Crisp & Clear",
    shortLabel: "Crisp",
    banglaLabel: "স্পষ্ট",
    description: "Clean conversational clarity, light weight",
  },
  {
    value: 3,
    label: "Balanced Natural",
    shortLabel: "Balanced",
    banglaLabel: "স্বাভাবিক",
    description: "Natural mid-range studio warmth",
  },
  {
    value: 4,
    label: "Deep Chest",
    shortLabel: "Deep",
    banglaLabel: "গম্ভীর",
    description: "Rich chest resonance and dramatic body",
  },
  {
    value: 5,
    label: "Very Deep Bass",
    shortLabel: "Very Deep",
    banglaLabel: "অতি গভীর",
    description: "Heavy sub-bass gravitas and commanding depth",
  },
];

export const VOCAL_TEXTURE_OPTIONS: Array<{
  id: VocalTexture;
  label: string;
  banglaLabel: string;
  description: string;
}> = [
  { id: "natural", label: "Natural", banglaLabel: "স্বাভাবিক", description: "Balanced human organic tone" },
  { id: "clear", label: "Clear", banglaLabel: "স্বচ্ছ", description: "Crisp, focused studio diction" },
  { id: "soft", label: "Soft", banglaLabel: "কোমল", description: "Gentle, tender velvety edge" },
  { id: "warm", label: "Warm", banglaLabel: "উষ্ণ", description: "Rich mid-warm storytelling glow" },
  { id: "rich", label: "Rich", banglaLabel: "সমৃদ্ধ", description: "Full-bodied harmonic presence" },
  { id: "breathless", label: "Breathless", banglaLabel: "শ্বাসময়", description: "Airy, intimate breath-forward tone" },
  { id: "raspy", label: "Raspy", banglaLabel: "খসখসে", description: "Weathered gravelly character grit" },
  { id: "smooth", label: "Smooth", banglaLabel: "মসৃণ", description: "Silky, effortless liquid flow" },
  { id: "resonant", label: "Resonant", banglaLabel: "অনুরণিত", description: "Deep theatrical chest projection" },
];

export function getVoiceDepthOption(depth: number) {
  const clamped = Math.max(1, Math.min(5, Math.round(depth))) as VoiceDepth;
  return (
    VOICE_DEPTH_OPTIONS.find((opt) => opt.value === clamped) ??
    VOICE_DEPTH_OPTIONS[2]
  );
}

export function getVocalTextureOption(texture?: VocalTexture) {
  return (
    VOCAL_TEXTURE_OPTIONS.find((opt) => opt.id === texture) ??
    VOCAL_TEXTURE_OPTIONS[0]
  );
}

export function getAgeStageLabel(age: number): string {
  if (age <= 17) return "Young / Adolescent";
  if (age <= 30) return "Young Adult";
  if (age <= 50) return "Mature Adult";
  if (age <= 70) return "Older Adult";
  return "Elderly";
}

export const BANGLA_DIALECTS: Array<{
  id: BanglaDialect;
  label: string;
  banglaLabel: string;
  description: string;
}> = [
  {
    id: "dhaka",
    label: "Dhaka Standard",
    banglaLabel: "প্রমিত ঢাকা",
    description: "Crisp Bangladeshi broadcast & storytelling fluency",
  },
  {
    id: "kolkata",
    label: "Kolkata Standard",
    banglaLabel: "প্রমিত কলকাতা",
    description: "Classic West Bengal radio & literary cadence",
  },
  {
    id: "poetic",
    label: "Poetic Recitation",
    banglaLabel: "আবৃত্তি শৈলী",
    description: "Expressive elocution for poetry & dramatic narration",
  },
  {
    id: "standard",
    label: "Standard Bengali",
    banglaLabel: "শুদ্ধ বাংলা",
    description: "Neutral Pan-Bengali Shuddho audiobook articulation",
  },
];

export const EQ_BANDS: EqBandConfig[] = [
  { index: 0, frequency: 60, shortFreq: "60 Hz", label: "Sub", type: "lowshelf", q: 0.7 },
  { index: 1, frequency: 160, shortFreq: "160 Hz", label: "Bass", type: "peaking", q: 1.0 },
  { index: 2, frequency: 400, shortFreq: "400 Hz", label: "Warmth", type: "peaking", q: 1.1 },
  { index: 3, frequency: 1200, shortFreq: "1.2 kHz", label: "Presence", type: "peaking", q: 1.1 },
  { index: 4, frequency: 4000, shortFreq: "4 kHz", label: "Clarity", type: "peaking", q: 1.2 },
  { index: 5, frequency: 10000, shortFreq: "10 kHz", label: "Air", type: "highshelf", q: 0.7 },
];

export const FLAT_EQ_GAINS: EqBandGains = [0, 0, 0, 0, 0, 0];

export const EQ_PRESETS: EqPreset[] = [
  { id: "flat", label: "Flat", gains: [0, 0, 0, 0, 0, 0] },
  { id: "broadcast-warmth", label: "Broadcast Warmth", gains: [-2, 3, 1.5, 1, 2, 1.5] },
  { id: "crisp-presence", label: "Crisp Presence", gains: [-3, -1, 0, 2.5, 4, 2.5] },
  { id: "deep-cinematic", label: "Deep Cinematic", gains: [3.5, 4, 1.5, -1, 1.5, 0.5] },
  // FREE MODE — "Mature / Deep Cinematic" mastering preset. Applied by the
  // Free Engine together with pitch −1.5 st (male narrators) and 0.95x rate.
  { id: "mature-cinematic", label: "Mature · Deep Cinematic", gains: [4, 4.5, 2, -1.5, 1, 0] },
  { id: "air-clarity", label: "Air & Clarity", gains: [-2, 0, -1, 1.5, 3, 5] },
  { id: "vintage-radio", label: "Vintage Radio", gains: [-10, -5, 3.5, 5, -2, -8] },
];

export function createDefaultMastering(durationSec = 0): MasteringSettings {
  return {
    playbackSpeed: 1.0,
    eqBands: [...FLAT_EQ_GAINS] as EqBandGains,
    eqBypassed: false,
    eqPresetId: "flat",
    gainDb: 0,
    fadeInSec: 0,
    fadeOutSec: 0,
    pitchSemitones: 0,
    trimStartSec: 0,
    trimEndSec: durationSec,
  };
}

export const VOICE_PROFILES: VoiceProfile[] = [
  {
    name: "Kore",
    characterName: "Ananya",
    banglaName: "অনন্যা",
    register: "Warm Alto",
    roleTitle: "Shuddho News & Storyteller",
    banglaRole: "প্রমিত সংবাদ ও গল্পকথক",
    character:
      "Crystal-clear Shuddho Bangla diction, flawless conjuncts (যুক্তাক্ষর), warm studio poise.",
    recommendedFor: "Brand signatures, news broadcasts, Bengali narration",
    defaultAge: 30,
    defaultDepth: 3,
    defaultTexture: "warm",
    defaultDelivery: "Storytelling",
    defaultStyle:
      "Warm, poised native Bangla broadcast narrator with unhurried Shuddho diction and natural warmth",
    sampleBanglaLine: "বিস্ময়তরী। প্রতিটি গল্পে লুকিয়ে আছে নতুন বিস্ময়।",
  },
  {
    name: "Charon",
    characterName: "Arjun",
    banglaName: "অর্জুন",
    register: "Deep Baritone",
    roleTitle: "Documentary & Brand Voice",
    banglaRole: "গভীর প্রামাণ্যচিত্র কণ্ঠ",
    character:
      "Authoritative chest resonance, measured pauses, rich classical Bangla gravity.",
    recommendedFor: "Documentaries, dramatic intros, authoritative Bengali drops",
    defaultAge: 40,
    defaultDepth: 4,
    defaultTexture: "resonant",
    defaultDelivery: "Normal_Narration",
    defaultStyle:
      "Deep, measured native Bangla documentary voice with calm authority and resonant studio finish",
    sampleBanglaLine: "বিস্ময়তরীর নতুন অধ্যায়ে আপনাকে স্বাগতম।",
  },
  {
    name: "Puck",
    characterName: "Rafi",
    banglaName: "রাফি",
    register: "Bright Tenor",
    roleTitle: "Lively Radio & Podcast Host",
    banglaRole: "প্রাণবন্ত রেডিও উপস্থাপক",
    character:
      "Energetic contemporary Bangla rhythm, crisp conversational articulation, vivid modulation.",
    recommendedFor: "Podcasts, energetic welcomes, modern Bangla explainers",
    defaultAge: 25,
    defaultDepth: 2,
    defaultTexture: "clear",
    defaultDelivery: "Conversational",
    defaultStyle:
      "Bright, friendly native Bangla radio host with natural conversational rhythm and lively warmth",
    sampleBanglaLine: "নমস্কার ও শুভেচ্ছা! আজ আমরা বিস্ময়তরীর সাথে নতুন যাত্রা শুরু করছি।",
  },
  {
    name: "Fenrir",
    characterName: "Debraj",
    banglaName: "দেবরাজ",
    register: "Resonant Bass",
    roleTitle: "Dramatic Poetry Reciter",
    banglaRole: "নাটকীয় আবৃত্তিকার",
    character:
      "Commanding theatrical projection, clear aspirated stops (মহাপ্রাণ ধ্বনি), deep dramatic power.",
    recommendedFor: "Poetry recitation (আবৃত্তি), cinematic trailers, bold intros",
    defaultAge: 50,
    defaultDepth: 5,
    defaultTexture: "rich",
    defaultDelivery: "Dramatic",
    defaultStyle:
      "Commanding native Bangla poetry reciter with rich dramatic resonance and crisp aspirated consonants",
    sampleBanglaLine: "মেঘের আড়ালে লুকিয়ে থাকা সূর্যের মতো, বিস্ময়তরীতে জেগে ওঠে নতুন প্রাণ।",
  },
  {
    name: "Zephyr",
    characterName: "Tania",
    banglaName: "তানিয়া",
    register: "Crisp Soprano",
    roleTitle: "Lyrical Audiobook Narrator",
    banglaRole: "স্নিগ্ধ অডিওবুক কথক",
    character:
      "Delicate lyrical cadence, natural chandrabindu (ঁ) nuance, intimate close-mic clarity.",
    recommendedFor: "Audiobooks, poetic storytelling, soft calming narration",
    defaultAge: 25,
    defaultDepth: 1,
    defaultTexture: "soft",
    defaultDelivery: "Intimate",
    defaultStyle:
      "Gentle, lyrical native Bangla audiobook narrator with intimate studio warmth and graceful pacing",
    sampleBanglaLine: "রাতের নিস্তব্ধতায় নদীর ঢেউয়ের সাথে ভেসে আসে বিস্ময়তরীর গল্প।",
  },
];

export function getVoiceProfile(voiceName: VoiceName): VoiceProfile {
  return (
    VOICE_PROFILES.find((v) => v.name === voiceName) ?? VOICE_PROFILES[0]
  );
}

export function createDefaultCharacterFromProfile(
  profile: VoiceProfile
): StudioCharacter {
  return {
    id: `default-${profile.name.toLowerCase()}`,
    name: profile.characterName,
    banglaName: profile.banglaName,
    baseVoice: profile.name,
    register: profile.register,
    roleTitle: profile.banglaRole,
    age: profile.defaultAge,
    depth: profile.defaultDepth,
    texture: profile.defaultTexture,
    deliveryStyle: profile.defaultDelivery,
    style: profile.defaultStyle,
    sampleLine: profile.sampleBanglaLine,
    isDefault: true,
    defaultVoiceKey: profile.name,
  };
}

export function createDefaultCharacters(): StudioCharacter[] {
  return VOICE_PROFILES.map(createDefaultCharacterFromProfile);
}

export function createCustomCharacter(customCount: number): StudioCharacter {
  const voiceCycle: VoiceName[] = ["Charon", "Kore", "Puck", "Fenrir", "Zephyr"];
  const baseVoice = voiceCycle[customCount % voiceCycle.length];
  const profile = getVoiceProfile(baseVoice);
  const num = customCount + 1;
  return {
    id: `char-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: `Character ${num}`,
    banglaName: `চরিত্র ${num}`,
    baseVoice,
    register: profile.register,
    roleTitle: "Custom Voice",
    age: profile.defaultAge,
    depth: profile.defaultDepth,
    texture: profile.defaultTexture,
    deliveryStyle: profile.defaultDelivery,
    style: profile.defaultStyle,
    sampleLine: profile.sampleBanglaLine,
    isDefault: false,
  };
}

export function resetCharacterToDefault(char: StudioCharacter): StudioCharacter {
  if (char.isDefault && char.defaultVoiceKey) {
    const profile = getVoiceProfile(char.defaultVoiceKey);
    return {
      ...createDefaultCharacterFromProfile(profile),
      id: char.id,
    };
  }
  const profile = getVoiceProfile(char.baseVoice);
  return {
    ...char,
    name: char.name.trim() || "Custom Character",
    banglaName: "",
    age: profile.defaultAge,
    depth: profile.defaultDepth,
    texture: profile.defaultTexture,
    deliveryStyle: profile.defaultDelivery,
    style: profile.defaultStyle,
    register: profile.register,
    sampleName: undefined,
    sampleAudioUrl: undefined,
    sampleVocalSummary: undefined,
    sampleSuggestedSpeed: undefined,
    sampleSuggestedEq: undefined,
  };
}

export function isCharacterModified(char: StudioCharacter): boolean {
  if (!char.isDefault || !char.defaultVoiceKey) {
    return Boolean(char.sampleVocalSummary);
  }
  const base = getVoiceProfile(char.defaultVoiceKey);
  return (
    char.name !== base.characterName ||
    char.banglaName !== base.banglaName ||
    char.baseVoice !== base.name ||
    char.age !== base.defaultAge ||
    char.depth !== base.defaultDepth ||
    char.texture !== base.defaultTexture ||
    char.deliveryStyle !== base.defaultDelivery ||
    char.style !== base.defaultStyle ||
    Boolean(char.sampleVocalSummary)
  );
}

export const SCRIPT_PRESETS: ScriptPreset[] = [
  {
    id: "kankal-tagore",
    label: "কঙ্কাল — রবীন্দ্রনাথ ঠাকুর",
    script: KANKAL_SCRIPT,
    style:
      "Warm, poised native Bangla storytelling voice with unhurried Shuddho diction, gentle suspense, and natural warmth — Tagore's classic mystery story, as narrated by Ananya in the original studio",
    voiceName: "Kore",
    pronouncerAge: 28,
    languageMode: "bangla",
    banglaDialect: "dhaka",
  },
  {
    id: "bismoytori-bangla",
    label: "বিস্ময়তরী",
    script: "বিস্ময়তরী",
    style:
      "Warm, resonant native Bangla brand signature voice with crisp Shuddho articulation and calm authority",
    voiceName: "Kore",
    pronouncerAge: 30,
    languageMode: "bangla",
    banglaDialect: "dhaka",
  },
  {
    id: "bismoytori-multicast",
    label: "বহু-চরিত্র নাটক (Multi-Cast)",
    script: `<Arjun><Narrator>রাত তখন বারোটা। পুরোনো জমিদার বাড়ির বারান্দায় হঠাৎ ঝড়ের দমকা হাওয়ায় নিভে গেল হ্যারিকেনের আলো।</Narrator></Arjun>
<Ananya><Whisper>শুনছো? <breath> সিঁড়ির ওপাশে যেন কারো পায়ের শব্দ শোনা যাচ্ছে...</Whisper></Ananya>
<Rafi><Urgent>দাঁড়াও! কেউ বাইরে যেও না—দরজার ছিটকিনিটা আগে ভালো করে আটকে দাও!</Urgent></Rafi>
<Debraj><Suspense>ভয় পেয়ো না... <sigh> অন্ধকারের ভেতর থেকে যে আসছে, সে আমাদের অনেক দিনের চেনা।</Suspense></Debraj>`,
    style:
      "Cinematic multi-character Bengali audio drama with distinct vocal age, depth, and authentic Golpokothon emotion shifts",
    voiceName: "Charon",
    pronouncerAge: 40,
    languageMode: "bangla",
    banglaDialect: "kolkata",
  },
  {
    id: "bismoytori-golpokothon",
    label: "গল্পকথন (Multi-Emotion)",
    script: `<Narrator>রাতের নিস্তব্ধতায় নদীর ঢেউয়ের সঙ্গে ভেসে আসে বিস্ময়তরীর গল্প—যেখানে প্রতিটি শব্দের গভীরে লুকিয়ে থাকে প্রাণ।</Narrator>
<Nostalgic>মনে পড়ে সেই পুরোনো বর্ষার সন্ধ্যার কথা... যখন বারান্দায় বসে বৃষ্টির শব্দে হারিয়ে যেতাম আমরা।</Nostalgic>
<Suspense>হঠাৎই নিভে গেল ঘরের আলো—দরজার ওপাশে যেন কারো ধীর পায়ের শব্দ...</Suspense>
<Whisper>শুনছো? <breath> কেউ যেন অন্ধকারে ফিসফিস করে আমাদের নাম ধরে ডাকছে।</Whisper>
<Awe>দরজা খুলতেই দেখা গেল, আকাশজুড়ে অজস্র জোনাকির মতো জ্বলে উঠেছে এক অপূর্ব আলোর ভেলা!</Awe>`,
    style:
      "Cinematic Bengali Golpokothon audio drama with warm mid-low resonance, expressive breathwork, and seamless emotional transitions",
    voiceName: "Charon",
    pronouncerAge: 35,
    languageMode: "bangla",
    banglaDialect: "kolkata",
  },
  {
    id: "bismoytori-poetry",
    label: "কবিতা আবৃত্তি",
    script:
      "মেঘের আড়ালে লুকিয়ে থাকা সূর্যের মতো, <breath> বিস্ময়তরীর প্রতিটি শব্দে জেগে ওঠে এক নতুন ভোরের প্রাণ।",
    style:
      "Expressive native Bangla poetry reciter with rich dramatic resonance, melodic pauses, and deep emotional warmth",
    voiceName: "Fenrir",
    pronouncerAge: 50,
    languageMode: "bangla",
    banglaDialect: "poetic",
  },
  {
    id: "bismoytori-banglish",
    label: "Banglish → বাংলা",
    script: "Bismoytori — notun golper jatra shuru hok ekhon.",
    style:
      "Bright, warm native Bangla host with natural conversational rhythm and clear pronunciation",
    voiceName: "Puck",
    pronouncerAge: 25,
    languageMode: "bangla",
    banglaDialect: "dhaka",
  },
];

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: "golpokothon-drama",
    label: "গল্পকথন (Audio Drama)",
    direction:
      "Cinematic Bengali Golpokothon voice artist—warm mid-low resonance, adaptive pauses at punctuation, natural breathwork, never robotic",
  },
  {
    id: "shuddho-broadcast",
    label: "প্রমিত সংবাদ (Broadcast)",
    direction:
      "Crisp, poised native Bangla broadcast newsreader with impeccable Shuddho diction and steady rhythm",
  },
  {
    id: "brand-signature",
    label: "Brand Signature",
    direction:
      "Warm, resonant native Bangla brand signature voice with calm authority and studio warmth",
  },
  {
    id: "poetic-recitation",
    label: "আবৃত্তি (Poetry)",
    direction:
      "Expressive native Bangla literary recitation, melodic cadence, deliberate pauses, and emotional depth",
  },
  {
    id: "radio-host",
    label: "রেডিও উপস্থাপক (Host)",
    direction:
      "Lively, friendly native Bangla radio and podcast presenter with crisp natural energy",
  },
];

export const INITIAL_DIALOGUE_SPEAKERS: [DialogueSpeaker, DialogueSpeaker] = [
  {
    id: "speaker-1",
    name: "Arjun",
    voiceName: "Charon",
    style:
      "Warm, thoughtful native Bangla host with deep calm pacing and Shuddho diction",
  },
  {
    id: "speaker-2",
    name: "Ananya",
    voiceName: "Kore",
    style:
      "Curious, articulate native Bangla co-host with poised broadcast warmth",
  },
];

export const INITIAL_DIALOGUE_LINES: DialogueLine[] = [
  {
    id: "line-1",
    speaker: "Arjun",
    text: "স্বাগতম বিস্ময়তরীতে। <breath> আজ আমাদের স্টুডিওতে থাকছে একেবারে প্রমিত বাংলার নতুন কণ্ঠস্বর।",
  },
  {
    id: "line-2",
    speaker: "Ananya",
    text: "|yeah| সত্যিই অসাধারণ! প্রতিটি বাংলা শব্দ আর যুক্তাক্ষর একদম স্বাভাবিকভাবে শোনা যাচ্ছে।",
  },
  {
    id: "line-3",
    speaker: "Arjun",
    text: "ঠিক তাই—প্রতিটি চরিত্রের নিজস্ব কণ্ঠ আর আবেগ এখানে প্রাণ পায়।",
  },
];

export interface ExpressiveVocalCue {
  id: string;
  label: string;
  banglaHint: string;
  token: string;
  hint: string;
  frequent?: boolean;
}

// 16 Expressive Vocal Cues (6 Pinned: Breath, Laugh, Sigh, Whisper, Pause, Chuckle + 10 in More Cues)
export const EXPRESSIVE_VOCAL_CUES: ExpressiveVocalCue[] = [
  { id: "breath", label: "Breath", banglaHint: "শ্বাস", token: " <breath> ", hint: "Natural inhale / breath pause", frequent: true },
  { id: "laugh", label: "Laugh", banglaHint: "হাসি", token: " <laugh> ", hint: "Warm, natural laughter", frequent: true },
  { id: "sigh", label: "Sigh", banglaHint: "দীর্ঘশ্বাস", token: " <sigh> ", hint: "Deep emotional exhale or relief", frequent: true },
  { id: "whisper", label: "Whisper", banglaHint: "ফিসফিস", token: " <whisper> ", hint: "Quiet hushed whisper cue", frequent: true },
  { id: "pause", label: "Pause", banglaHint: "বিরতি", token: " <pause:0.5s> ", hint: "Natural 0.5s timed silence pause", frequent: true },
  { id: "chuckle", label: "Chuckle", banglaHint: "মৃদু হাসি", token: " <chuckle> ", hint: "Soft amused chuckle", frequent: true },
  { id: "gasp", label: "Gasp", banglaHint: "চমকে ওঠা", token: " <gasp> ", hint: "Sudden gasp of shock or awe" },
  { id: "sob", label: "Sob", banglaHint: "ফোঁপানো", token: " <sob> ", hint: "Tearful emotional catch or sob" },
  { id: "giggle", label: "Giggle", banglaHint: "খিলখিল", token: " <giggle> ", hint: "Light, playful giggle" },
  { id: "cough", label: "Cough", banglaHint: "কাশি", token: " <cough> ", hint: "Natural brief cough or throat clear" },
  { id: "yawn", label: "Yawn", banglaHint: "হাই", token: " <yawn> ", hint: "Relaxed or sleepy yawn" },
  { id: "groan", label: "Groan", banglaHint: "আর্তনাদ", token: " <groan> ", hint: "Weary or frustrated groan" },
  { id: "pant", label: "Pant", banglaHint: "হাঁপানো", token: " <pant> ", hint: "Out-of-breath hurried panting" },
  { id: "sniff", label: "Sniff", banglaHint: "ফোঁস", token: " <sniff> ", hint: "Subtle emotional sniffle" },
  { id: "mhm", label: "Mhm", banglaHint: "হুঁ", token: " |mhm| ", hint: "Warm affirmative vocal hum" },
  { id: "yeah", label: "Yeah", banglaHint: "হ্যাঁ", token: " |yeah| ", hint: "Natural conversational backchannel" },
];

export interface EmotionTagPreset {
  tag:
    | "Nostalgic"
    | "Suspense"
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
    | "Playful";
  label: string;
  banglaHint: string;
  direction: string;
  accentColor: string;
}

// Exact 14 Literary Emotions
export const EMOTION_TAGS: EmotionTagPreset[] = [
  { tag: "Nostalgic", label: "Nostalgic", banglaHint: "স্মৃতিময়", direction: "Soft, reflective, slightly slower, gentle warmth.", accentColor: "#D4A373" },
  { tag: "Suspense", label: "Suspense", banglaHint: "রহস্য / উত্তেজনা", direction: "Lower pitch, slower pace, tense pauses, hushed intensity.", accentColor: "#9F8FEF" },
  { tag: "Melancholy", label: "Melancholy", banglaHint: "বিষণ্ণতা", direction: "Heavy, sorrowful, soft sighing undertone, slow fade on endings.", accentColor: "#6B9BD2" },
  { tag: "Warm_Joy", label: "Warm_Joy", banglaHint: "স্নিগ্ধ আনন্দ", direction: "Smiling voice, bright pitch, light and lively rhythm.", accentColor: "#E59A3C" },
  { tag: "Sarcastic", label: "Sarcastic", banglaHint: "ব্যঙ্গ / বিদ্রূপ", direction: "Dry, slightly exaggerated stress on key words, amused skepticism.", accentColor: "#C586C0" },
  { tag: "Urgent", label: "Urgent", banglaHint: "জরুরি / তাড়াহুড়া", direction: "Fast-paced, breathless, heightened energy and tension.", accentColor: "#F28B50" },
  { tag: "Furious", label: "Furious", banglaHint: "ক্রোধ", direction: "Intense, sharp articulation, powerful projection, controlled anger.", accentColor: "#E06C75" },
  { tag: "Awe", label: "Awe", banglaHint: "বিস্ময় / মুগ্ধতা", direction: "Slow, breathy wonder, wide-eyed amazement.", accentColor: "#56B6C2" },
  { tag: "Tender", label: "Tender", banglaHint: "স্নেহ / মমতা", direction: "Gentle, caring, warm softness with comforting cadence.", accentColor: "#E2A699" },
  { tag: "Romantic", label: "Romantic", banglaHint: "প্রেম / রোমান্টিক আবেগ", direction: "Warm, intimate, melodic softness filled with affection.", accentColor: "#D97B9B" },
  { tag: "Fearful", label: "Fearful", banglaHint: "ভয় / আতঙ্ক", direction: "Trembling, unsteady breath, hushed anxious delivery.", accentColor: "#8C98B8" },
  { tag: "Confident", label: "Confident", banglaHint: "দৃঢ়তা / আত্মবিশ্বাস", direction: "Assured, grounded chest tone, steady poised articulation.", accentColor: "#78B88A" },
  { tag: "Disgust", label: "Disgust", banglaHint: "ঘৃণা / বিতৃষ্ণা", direction: "Sharp distaste, tight clipped consonants, clear aversion.", accentColor: "#A5A863" },
  { tag: "Playful", label: "Playful", banglaHint: "খুনসুটি / দুষ্টুমি", direction: "Lighthearted, teasing cadence, bouncy cheerful inflection.", accentColor: "#E8B858" },
];

export interface VoiceDeliveryPreset {
  tag: VoiceDeliveryTagName;
  label: string;
  banglaHint: string;
  direction: string;
}

export const VOICE_DELIVERY_TAGS: VoiceDeliveryPreset[] = [
  { tag: "Normal_Narration", label: "Normal Narration", banglaHint: "স্বাভাবিক পাঠ", direction: "Balanced, clear audiobook narration with natural rhythm." },
  { tag: "Whisper", label: "Whispered", banglaHint: "ফিসফিস", direction: "Very quiet, breathy, close-to-mic whispered intimacy." },
  { tag: "Soft", label: "Soft", banglaHint: "কোমল স্বর", direction: "Gentle volume, smooth subdued projection." },
  { tag: "Dramatic", label: "Dramatic", banglaHint: "নাটকীয়", direction: "Theatrical emphasis, rich dynamic swells and gravity." },
  { tag: "Slow", label: "Slow", banglaHint: "ধীর গতি", direction: "Deliberate, unhurried pace with extended phrasing." },
  { tag: "Fast", label: "Fast", banglaHint: "দ্রুত গতি", direction: "Brisk, rapid tempo with crisp tight articulation." },
  { tag: "Deliberate", label: "Deliberate", banglaHint: "স্থির ও সচেতন", direction: "Measured, intentional stress on every phrase and pause." },
  { tag: "Conversational", label: "Conversational", banglaHint: "কথোপকথন", direction: "Relaxed, natural everyday spoken Bengali cadence." },
  { tag: "Storytelling", label: "Storytelling", banglaHint: "গল্পকথন", direction: "Engaging literary Golpokothon narrative flow with expressive turns." },
  { tag: "Monologue", label: "Monologue", banglaHint: "স্বগতোক্তি", direction: "Reflective inner-thought cadence spoken as solitary confession." },
  { tag: "Stage_Like", label: "Stage-like", banglaHint: "মঞ্চনাটক", direction: "Projected, crisp theatrical stage articulation and dynamic range." },
  { tag: "Intimate", label: "Intimate", banglaHint: "অন্তরঙ্গ", direction: "Close, warm, personal near-mic presence." },
  { tag: "Firm", label: "Firm", banglaHint: "দৃঢ় স্বর", direction: "Strong, unwavering, authoritative vocal control." },
];

export function getVoiceDeliveryOption(tag?: VoiceDeliveryTagName) {
  return (
    VOICE_DELIVERY_TAGS.find((d) => d.tag === tag) ?? VOICE_DELIVERY_TAGS[0]
  );
}

export interface PausePreset {
  id: string;
  label: string;
  seconds: number;
  token: string;
  hint: string;
}

export const MAX_PAUSE_SECONDS = 2.0;
export const MAX_ECONOMY_WORDS = 800;

export const TTS_MODEL_OPTIONS: Array<{
  id: TtsModel;
  label: string;
  shortLabel: string;
  quotaHint: string;
  description: string;
}> = [
  // FREE MODE (default): on-device, no API key, no daily limit.
  {
    id: "local-indic-ben",
    label: "Free Bengali (Indic Tiny, on-device)",
    shortLabel: "Free Bengali",
    quotaHint: "FREE · No limit · ~91 MB first load · Best Bengali CER",
    description:
      "Indic Tiny TTS Bengali (Matcha-TTS, 22.5M) running in your browser — two real voices (female + male), 2.10% CER on FLORES-200, the best-rated free Bengali model. Best for Bengali audiobooks of any length.",
  },
  {
    id: "local-mms-ben",
    label: "Free Bengali (MMS, on-device)",
    shortLabel: "Free Bengali (MMS)",
    quotaHint: "FREE · No limit · ~153 MB first load",
    description:
      "Meta MMS Bengali (VITS) running in your browser. One local Bengali voice; the 5 characters differ by pitch/rate. Fallback if Indic Tiny cannot load.",
  },
  {
    id: "local-kokoro-en",
    label: "Free English (Kokoro-82M, on-device)",
    shortLabel: "Free English",
    quotaHint: "FREE · No limit · English only",
    description:
      "Kokoro-82M for English narration in your browser. Cannot read Bengali script — use Free Bengali for Bengali text.",
  },
  {
    id: "local-speech",
    label: "Device Voice Preview",
    shortLabel: "Device Preview",
    quotaHint: "FREE · Instant · No export",
    description:
      "Your device's built-in Bengali voice for instant preview. Cannot be saved or exported as MP3.",
  },
  {
    id: "gemini-3.8-flash-lite-tts",
    label: "Flash Lite TTS (Gemini, optional)",
    shortLabel: "Flash Lite",
    quotaHint: "10 free calls/day · Max 800w/call",
    description:
      "Fastest high-efficiency voice model. Ideal for 800-word single-narrator audiobook chapters. Needs your own Gemini key (optional).",
  },
  {
    id: "gemini-3.8-flash-tts",
    label: "Voice Design (Flash TTS, optional)",
    shortLabel: "Voice Design",
    quotaHint: "10 free calls/day · 2 speakers in 1 call",
    description:
      "Flagship expressive model. Runs 2-character alternating dialogue (up to 800 words) in 1 single API call. Needs your own Gemini key (optional).",
  },
];

export const PAUSE_PRESETS: PausePreset[] = [
  { id: "0.25s", label: "0.25s", seconds: 0.25, token: " <pause:0.25s> ", hint: "Brief micro-beat pause" },
  { id: "0.5s", label: "0.5s", seconds: 0.5, token: " <pause:0.5s> ", hint: "Natural comma/clause pause" },
  { id: "1s", label: "1s", seconds: 1, token: " <pause:1s> ", hint: "Dramatic beat pause" },
  { id: "1.5s", label: "1.5s", seconds: 1.5, token: " <pause:1.5s> ", hint: "Reflective breath pause" },
  { id: "2s", label: "2s (Max)", seconds: 2, token: " <pause:2s> ", hint: "Maximum 2s scene pause (stays in 1 API call)" },
];

export const MUSIC_MOOD_CATEGORIES = [
  { id: "emotional-piano", label: "Emotional Piano", synthPreset: "soft-pad" as const },
  { id: "soft-ambient", label: "Soft Ambient", synthPreset: "soft-pad" as const },
  { id: "cinematic-strings", label: "Cinematic Strings", synthPreset: "warm-strings" as const },
  { id: "suspense-atmosphere", label: "Suspense Atmosphere", synthPreset: "dark-drone" as const },
  { id: "dark-ambient", label: "Dark Ambient", synthPreset: "dark-drone" as const },
  { id: "romantic-instrumental", label: "Romantic Instrumental", synthPreset: "warm-strings" as const },
  { id: "nature-atmosphere", label: "Nature Atmosphere", synthPreset: "soft-pad" as const },
  { id: "calm-background", label: "Calm Background", synthPreset: "soft-pad" as const },
  { id: "inspirational", label: "Inspirational", synthPreset: "warm-strings" as const },
  { id: "minimal-background", label: "Minimal Background", synthPreset: "soft-pad" as const },
  { id: "sad-piano", label: "Sad Piano", synthPreset: "melancholy-pad" as const },
  { id: "dramatic-cinematic", label: "Dramatic Cinematic", synthPreset: "dark-drone" as const },
] as const;

export const SFX_CATEGORIES = [
  { id: "rain", label: "Rain", synthPreset: "rain" as const },
  { id: "wind", label: "Wind", synthPreset: "wind" as const },
  { id: "river", label: "River", synthPreset: "river" as const },
  { id: "forest", label: "Forest", synthPreset: "wind" as const },
  { id: "birds", label: "Birds", synthPreset: "wind" as const },
  { id: "footsteps", label: "Footsteps", synthPreset: "room" as const },
  { id: "door", label: "Door", synthPreset: "room" as const },
  { id: "room-ambience", label: "Room Ambience", synthPreset: "room" as const },
  { id: "crowd-ambience", label: "Crowd Ambience", synthPreset: "room" as const },
  { id: "city-ambience", label: "City Ambience", synthPreset: "room" as const },
  { id: "thunder", label: "Thunder", synthPreset: "thunder" as const },
  { id: "mechanical-ambience", label: "Mechanical Ambience", synthPreset: "room" as const },
] as const;
