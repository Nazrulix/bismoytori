export type VoiceName = "Kore" | "Puck" | "Charon" | "Fenrir" | "Zephyr";

export type VoiceDepth = 1 | 2 | 3 | 4 | 5;

export type VocalTexture =
  | "natural"
  | "clear"
  | "soft"
  | "warm"
  | "rich"
  | "breathless"
  | "raspy"
  | "smooth"
  | "resonant";

export type TtsModel =
  | "gemini-3.8-flash-tts"
  | "gemini-3.8-flash-lite-tts"
  // FREE MODE (no API key, no credits — runs on-device in the browser):
  | "local-indic-ben" // Bengali · Indic Tiny TTS (sulabhkatiyar/indic-tiny-tts-bengali) — default
  | "local-mms-ben" // Bengali · Meta MMS via transformers.js (payam1394/traxlate-mms-tts-ben) — fallback
  | "local-kokoro-en" // English only · Kokoro-82M (onnx-community/Kokoro-82M-v1.0-ONNX)
  | "local-speech"; // Device Web Speech voice — instant preview only, cannot export

/** True when the selected model needs no server / API key at all. */
export const isFreeLocalModel = (m: TtsModel): boolean =>
  m === "local-indic-ben" || m === "local-mms-ben" || m === "local-kokoro-en" || m === "local-speech";

export type StudioMode = "single" | "dialogue" | "changer";

export type NavSection = "studio" | "dialogue" | "changer" | "editor" | "storyboard";

export type RightDrawerTab = "mastering" | "reference" | "takes" | "music";

export type DockMode = "expanded" | "compact" | "mini";

export type ScriptFontSize = "sm" | "md" | "lg";

export interface StudioPreferences {
  scriptFontSize: ScriptFontSize;
  autoPlayAfterGenerate: boolean;
}

export type EmotionTagName =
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

export type VoiceDeliveryTagName =
  | "Normal_Narration"
  | "Whisper"
  | "Soft"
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
  | "Loud"
  | "Shouting"
  | "Robotic";

export type AudioSourceType = "synthesized" | "provided" | "edited";

export type VoiceChangeMode = "ai-revoice" | "studio-morph";

export type LanguageMode = "bangla" | "bilingual" | "english";

export type BanglaDialect = "dhaka" | "kolkata" | "poetic" | "standard";

export type EqBandGains = [number, number, number, number, number, number];

export interface EqBandConfig {
  index: number;
  frequency: number;
  shortFreq: string;
  label: string;
  type: BiquadFilterType;
  q: number;
}

export interface EqPreset {
  id: string;
  label: string;
  gains: EqBandGains;
}

export interface MasteringSettings {
  playbackSpeed: number; // 0.50 to 2.00 in 0.01 steps
  eqBands: EqBandGains; // -12 to +12 dB
  eqBypassed: boolean;
  eqPresetId: string;
  gainDb: number; // -12 to +12 dB
  fadeInSec: number; // 0.0 to 2.0 s
  fadeOutSec: number; // 0.0 to 2.0 s
  pitchSemitones: number; // -6.0 to +6.0 in 0.5 steps
  trimStartSec: number;
  trimEndSec: number;
}

export interface VoiceProfile {
  name: VoiceName;
  characterName: string;
  banglaName: string;
  register: string;
  roleTitle: string;
  banglaRole: string;
  character: string;
  recommendedFor: string;
  defaultAge: number;
  defaultDepth: VoiceDepth;
  defaultTexture: VocalTexture;
  defaultDelivery: VoiceDeliveryTagName;
  defaultStyle: string;
  sampleBanglaLine: string;
}

export interface StudioCharacter {
  id: string;
  name: string; // Editable name (English or বাংলা), used as <Name> tag
  banglaName: string; // Optional secondary label / alias (also matched in tags)
  baseVoice: VoiceName;
  register: string;
  roleTitle: string;
  age: number; // 10..85
  depth: VoiceDepth; // 1..5
  texture: VocalTexture;
  deliveryStyle: VoiceDeliveryTagName;
  style: string; // Custom voice design prompt
  sampleLine: string;
  isDefault: boolean;
  defaultVoiceKey?: VoiceName;
  // Per-character reference voice sample profile
  sampleName?: string;
  sampleAudioUrl?: string;
  sampleVocalSummary?: string;
  sampleSuggestedSpeed?: number;
  sampleSuggestedEq?: EqBandGains;
}

export interface CastCharacterPayload {
  id: string;
  name: string;
  banglaName?: string;
  voiceName: VoiceName;
  age: number;
  depth: VoiceDepth;
  texture?: VocalTexture;
  deliveryStyle?: VoiceDeliveryTagName;
  style: string;
  sampleVocalSummary?: string;
}

export interface ScriptPreset {
  id: string;
  label: string;
  script: string;
  style: string;
  voiceName: VoiceName;
  pronouncerAge: number;
  languageMode: LanguageMode;
  banglaDialect: BanglaDialect;
}

export interface StylePreset {
  id: string;
  label: string;
  direction: string;
}

export interface DialogueSpeaker {
  id: string;
  name: string;
  voiceName: VoiceName;
  age?: number;
  depth?: VoiceDepth;
  texture?: VocalTexture;
  deliveryStyle?: VoiceDeliveryTagName;
  style: string;
  sampleVocalSummary?: string;
}

export interface DialogueLine {
  id: string;
  characterId?: string;
  speaker: string;
  text: string;
}

export interface ReferenceProfile {
  estimatedAge: number;
  recommendedVoice: VoiceName;
  suggestedDepth?: VoiceDepth;
  vocalSummary: string;
  suggestedStyle: string;
  suggestedSpeed: number;
  suggestedEq: EqBandGains;
}

export interface ReferenceSample {
  id: string;
  name: string;
  origin: "upload" | "mic" | "edited";
  audioUrl: string;
  audioBase64: string;
  mimeType: string;
  byteLength: number;
  durationSec: number;
  peaks: number[];
  profile: ReferenceProfile | null;
  serverJobId?: string;
  serverAssetKind?: "source" | "result";
}

export interface UploadedLongAudio {
  jobId: string;
  fileName: string;
  mimeType: string;
  byteLength: number;
  durationSec: number;
  peaks: number[];
  sourceUrl: string;
}

export interface LongJobStatus {
  jobId: string;
  kind: "upload" | "long-tts" | "voice-change";
  status:
    | "uploading"
    | "ready"
    | "queued"
    | "processing"
    | "stitching"
    | "completed"
    | "cancelled"
    | "failed";
  phase: string;
  completedSegments: number;
  totalSegments: number;
  percent: number;
  elapsedSec: number;
  etaSec: number | null;
  sourceFileName?: string;
  sourceDurationSec?: number;
  sourceByteLength?: number;
  sourcePeaks?: number[];
  sourceUrl?: string;
  resultDurationSec?: number;
  resultByteLength?: number;
  resultMp3ByteLength?: number;
  resultPeaks?: number[];
  resultWavUrl?: string;
  resultMp3Url?: string;
  transcript?: string;
  transcriptUrl?: string;
  voiceSummary?: string;
  model?: TtsModel;
  pronouncerAge?: number;
  voiceName?: VoiceName;
  style?: string;
  languageMode?: LanguageMode;
  title?: string;
  error: string | null;
}

export interface EqTip {
  bandIndex: number;
  frequencyLabel: string;
  deltaDb: number;
  reason: string;
}

export interface MatchReport {
  overallMatchPercent: number;
  timbreMatch: number;
  ageMatch: number;
  pacingMatch: number;
  toneWarmthMatch: number;
  summary: string;
  breakdownNotes: {
    timbre: string;
    age: string;
    pacing: string;
    warmth: string;
  };
  eqTips: EqTip[];
  speedAdjustment: number;
  speedTip: string;
  evaluatedFingerprint: string;
  checkedAt: string;
}

export interface VoiceTake {
  id: string;
  title: string;
  scriptPreview: string;
  fullText: string;
  spokenScript?: string;
  sourceType: AudioSourceType;
  mode: StudioMode;
  model: TtsModel;
  pronouncerAge: number;
  languageMode?: LanguageMode;
  voiceSummary: string;
  voiceName: VoiceName;
  style: string;
  audioUrl: string;
  audioBase64: string;
  mimeType: string;
  byteLength: number;
  durationSec: number;
  peaks: number[];
  createdAt: string;
  serverJobId?: string;
  serverAssetKind?: "source" | "result";
  resultMp3Url?: string;
  transcript?: string;
  masteringSnapshot?: Partial<MasteringSettings>;
  dialogueSnapshot?: {
    speakers: DialogueSpeaker[];
    lines: DialogueLine[];
  };
}

export interface AuxAudioTrack {
  id: string;
  name: string;
  category?: string;
  source: "upload" | "generated";
  audioUrl: string;
  audioBuffer: AudioBuffer;
  durationSec: number;
  peaks: number[];
  enabled: boolean;
  muted: boolean;
  volume: number; // 0..1
  fadeInSec: number; // 0..6
  fadeOutSec: number; // 0..6
  loop: boolean;
  startOffsetSec: number; // placement in seconds on timeline
  trimStartSec: number;
  trimEndSec: number;
}

export interface MusicSfxState {
  music: AuxAudioTrack | null;
  sfx: AuxAudioTrack | null;
  duckingEnabled: boolean;
  duckingReductionDb: number; // -3 to -18 dB (default -10 dB)
  voiceMuted: boolean;
  voiceVolume: number; // 0..1.5 (default 1)
}

export interface AudioCutRange {
  id: string;
  startSec: number;
  endSec: number;
}

export interface ExportTrackSelection {
  includeVoice: boolean;
  includeMusic: boolean;
  includeSfx: boolean;
  format: "mp3" | "wav";
  fileName: string;
}

export interface AgeCompareSample {
  age: number;
  stageLabel: string;
  audioUrl: string;
  durationSec: number;
  byteLength: number;
  directionSummary: string;
}

export interface StudioProjectData {
  id: string;
  name: string;
  updatedAt: number;
  script: string;
  aiPromptNotes: string;
  languageMode: LanguageMode;
  banglaDialect: BanglaDialect;
  autoTransliterateBanglish: boolean;
  model: TtsModel;
  activeCharacterId: string;
  characters: StudioCharacter[];
  dialogueLines: DialogueLine[];
  mastering: MasteringSettings;
  duckingEnabled: boolean;
  duckingReductionDb: number;
}

export interface StudioProjectSummary {
  id: string;
  name: string;
  updatedAt: number;
  wordCount: number;
  characterCount: number;
}

export type AutoXmlCategory = "emotion" | "cue" | "delivery" | "pause";

export interface AutoXmlSuggestion {
  excerpt: string;
  tag: string;
  category: AutoXmlCategory;
  reason: string;
}

export interface AutoXmlResult {
  literaryReading: string;
  storyTheme: string;
  visualImagery: string;
  annotatedScript: string;
  suggestions: AutoXmlSuggestion[];
}

export type StoryboardAspectRatio = "16:9" | "9:16" | "1:1" | "4:3";

export type StoryboardImageModel =
  | "gemini-3.1-flash-lite-image"
  | "gemini-nano-banana-2.1";

export interface StoryboardScene {
  id: string;
  index: number; // 1-based sequential order
  startSec: number;
  endSec: number;
  durationSec: number;
  fileBaseName: string; // e.g., 001_00m00s-00m06s_midnight_riverbank
  narrationExcerpt: string;
  visualSummary: string;
  imagePrompt: string;
  veoMotionPrompt: string;
  imageDataUrl?: string;
  imageMimeType?: string;
  isGenerating?: boolean;
  error?: string | null;
}

export interface StoryboardPlan {
  storyTitle: string;
  artDirection: string;
  characterVisuals: string;
  colorPalette: string;
  sceneDurationSec: number;
  totalEstimatedSec: number;
  aspectRatio: StoryboardAspectRatio;
  visualStyle: string;
  scenes: StoryboardScene[];
}

