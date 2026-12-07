import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import JSZip from "jszip";
import {
  AlertCircle,
  Archive,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Cpu,
  Download,
  FileText,
  FolderOpen,
  Keyboard,
  Layers,
  Loader2,
  LogOut,
  PanelLeft,
  PanelRight,
  Pause,
  Pencil,
  Play,
  Plus,
  Save,
  Search,
  Settings,
  Sliders,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { LoginGate } from "./components/LoginGate";
import { getAuthSessionEmail, signOut as signOutOfGate } from "./utils/authGate";
import {
  ApiConfirmModal,
  type PendingApiAction,
} from "./components/ApiConfirmModal";
import { AudioEditorWorkspace } from "./components/AudioEditorWorkspace";
import { AutoXmlPanel } from "./components/AutoXmlPanel";
import {
  BottomAudioDock,
  type ActiveAudioItem,
  type DownloadFormat,
  type DownloadMixVariant,
} from "./components/BottomAudioDock";
import { CharacterEditorModal } from "./components/CharacterEditorModal";
import { DialogueComposer } from "./components/DialogueComposer";
import { EditorToolbar } from "./components/EditorToolbar";
import { ExportStudioModal } from "./components/ExportStudioModal";
import { EngineDrawer, type EngineDrawerTab } from "./components/EngineDrawer";
import { HighlightedScriptEditor } from "./components/HighlightedScriptEditor";
import { LeftInspector } from "./components/LeftInspector";
import { MasteringConsole } from "./components/MasteringConsole";
import { MusicSfxPanel } from "./components/MusicSfxPanel";
import { ReferenceMatcherPanel } from "./components/ReferenceMatcherPanel";
import { StoryCastPanel } from "./components/StoryCastPanel";
import { StoryboardStudio } from "./components/StoryboardStudio";
import { TakeArchive } from "./components/TakeArchive";
import { VoiceChangerStudio } from "./components/VoiceChangerStudio";
import {
  INITIAL_DIALOGUE_LINES,
  MAX_ECONOMY_WORDS,
  SCRIPT_PRESETS,
  createCustomCharacter,
  createDefaultCharacters,
  createDefaultMastering,
  getVoiceDepthOption,
  getVoiceProfile,
  resetCharacterToDefault,
} from "./data/presets";
import type {
  AudioCutRange,
  AutoXmlResult,
  BanglaDialect,
  CastCharacterPayload,
  DialogueLine,
  DockMode,
  EmotionTagName,
  EqBandGains,
  LanguageMode,
  LongJobStatus,
  MasteringSettings,
  MatchReport,
  MusicSfxState,
  NavSection,
  ReferenceProfile,
  ReferenceSample,
  RightDrawerTab,
  ScriptPreset,
  StoryboardAspectRatio,
  StoryboardImageModel,
  StoryboardPlan,
  StoryboardScene,
  StudioCharacter,
  StudioMode,
  StudioPreferences,
  StudioProjectData,
  StudioProjectSummary,
  TtsModel,
  UploadedLongAudio,
  VocalTexture,
  VoiceChangeMode,
  VoiceDeliveryTagName,
  VoiceDepth,
  VoiceName,
  VoiceTake,
} from "./types/voice";
import {
  analyzeAudioBufferInfo,
  base64ToBlobUrl,
  computePeakNormalizeGainDb,
  decodeAudioBuffer,
  downloadUrlAsBlob,
  extractPeaksFromAudioBuffer,
  fetchVerifiedAudioBlob,
  formatBytes,
  formatDurationHuman,
  sanitizeFileSlug,
  triggerBlobDownload,
  triggerWavDownload,
} from "./utils/audio";
import { analyzeStoryCast, countSpokenWords } from "./utils/storyAnalyzer";
import {
  encodeAudioBufferToMp3Blob,
  encodeAudioBufferToWav,
  encodeCompactAnalysisWav,
  renderMasteredAudioBuffer,
  renderMultitrackMixBuffer,
} from "./utils/audioMastering";
import {
  getApiJson,
  postApiJson,
  uploadLargeAudioFile,
  uploadLargeScriptText,
} from "./utils/api";
import { isFreeLocalModel } from "./types/voice";
// FREE MODE — on-device narration / LLM (no API key, no credits).
import {
  clearFreeJobChunks,
  countWords as countWordsFree,
  createFreeJobController,
  estimateDurationSec as estimateDurationFree,
  formatDurationSec,
  loadKokoroEnglish,
  loadMmsBengali,
  speakPreviewWebSpeech,
  synthesizeLongFree,
  type FreeEngineId,
  type FreeJobProgress,
} from "./utils/freeEngine";
import {
  autoXmlFree,
  checkAutoXmlPreservesText,
  loadLocalLlm,
  transliterateBanglish,
  type AutoXmlTextCheck,
} from "./utils/localLlm";
import {
  setSectionCharacter,
  splitScriptIntoSections,
} from "./utils/scriptSections";
import {
  deleteProject,
  getActiveProjectId,
  listProjects,
  loadProject,
  renameProject,
  saveProject,
} from "./utils/projectStorage";

const SCRIPT_TAG_COUNT_REGEX =
  /<(Narrator|Nostalgic|Suspense|Melancholy|Warm_Joy|Sarcastic|Urgent|Furious|Awe|Tender|Romantic|Fearful|Confident|Disgust|Playful|Whisper|Soft|Loud|Shouting|Dramatic|Slow|Fast|Robotic|Normal_Narration|Deliberate|Conversational|Storytelling|Monologue|Stage_Like|Intimate|Firm)>[\s\S]*?<\/\1>|<pause\s*[:=]\s*\d+(?:\.\d+)?\s*s?\s*\/?>/gi;

const CHARACTERS_STORAGE_KEY = "bismoytori_characters_v1";

function loadInitialCharacters(): StudioCharacter[] {
  const defaults = createDefaultCharacters();
  try {
    const raw = window.localStorage.getItem(CHARACTERS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return defaults;
    const valid: StudioCharacter[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      if (typeof item.id !== "string" || typeof item.name !== "string") continue;
      const baseVoice: VoiceName =
        item.baseVoice === "Kore" ||
        item.baseVoice === "Charon" ||
        item.baseVoice === "Puck" ||
        item.baseVoice === "Fenrir" ||
        item.baseVoice === "Zephyr"
          ? item.baseVoice
          : "Kore";
      const age =
        typeof item.age === "number" && Number.isFinite(item.age)
          ? Math.max(10, Math.min(85, Math.round(item.age)))
          : 28;
      const rawDepth =
        typeof item.depth === "number" && Number.isFinite(item.depth)
          ? Math.max(1, Math.min(5, Math.round(item.depth)))
          : 3;
      const profile = getVoiceProfile(baseVoice);
      const texture: VocalTexture =
        typeof item.texture === "string" && item.texture
          ? (item.texture as VocalTexture)
          : profile.defaultTexture;
      const deliveryStyle: VoiceDeliveryTagName =
        typeof item.deliveryStyle === "string" && item.deliveryStyle
          ? (item.deliveryStyle as VoiceDeliveryTagName)
          : profile.defaultDelivery;
      valid.push({
        id: item.id,
        name: item.name,
        banglaName: typeof item.banglaName === "string" ? item.banglaName : "",
        baseVoice,
        register:
          typeof item.register === "string" && item.register
            ? item.register
            : profile.register,
        roleTitle:
          typeof item.roleTitle === "string" && item.roleTitle
            ? item.roleTitle
            : profile.roleTitle,
        age,
        depth: rawDepth as VoiceDepth,
        texture,
        deliveryStyle,
        style: typeof item.style === "string" ? item.style : "",
        sampleLine:
          typeof item.sampleLine === "string" && item.sampleLine
            ? item.sampleLine
            : profile.sampleBanglaLine,
        isDefault: Boolean(item.isDefault),
        defaultVoiceKey: item.defaultVoiceKey,
        sampleName:
          typeof item.sampleName === "string" ? item.sampleName : undefined,
        sampleAudioUrl:
          typeof item.sampleAudioUrl === "string" &&
          !item.sampleAudioUrl.startsWith("blob:")
            ? item.sampleAudioUrl
            : undefined,
        sampleVocalSummary:
          typeof item.sampleVocalSummary === "string"
            ? item.sampleVocalSummary
            : undefined,
        sampleSuggestedSpeed:
          typeof item.sampleSuggestedSpeed === "number"
            ? item.sampleSuggestedSpeed
            : undefined,
        sampleSuggestedEq: Array.isArray(item.sampleSuggestedEq)
          ? (item.sampleSuggestedEq as EqBandGains)
          : undefined,
      });
    }
    return valid.length > 0 ? valid : defaults;
  } catch {
    return defaults;
  }
}

function normalizeTagLookupKey(raw: string): string {
  return raw.trim().replace(/[_\s]+/g, " ").toLowerCase();
}

function buildInitialDialogueLines(cast: StudioCharacter[]): DialogueLine[] {
  const arjun =
    cast.find((c) => c.defaultVoiceKey === "Charon") ?? cast[0];
  const ananya =
    cast.find((c) => c.defaultVoiceKey === "Kore") ??
    cast[1] ??
    cast[0];
  return INITIAL_DIALOGUE_LINES.map((line, idx) => {
    const char = idx % 2 === 0 ? arjun : ananya;
    return {
      ...line,
      characterId: char.id,
      speaker: char.name,
    };
  });
}

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>("studio");
  const [mode, setMode] = useState<StudioMode>("single");
  // FREE MODE (default): on-device narration — no API key, no credits.
  const [model, setModel] = useState<TtsModel>("local-indic-ben");

  // LOGIN GATE (v3): the public site is locked behind a Supabase email-code
  // login for the one email set in VITE_ALLOWED_EMAIL only. Nothing in the
  // studio renders until that email is signed in (see the early return
  // before the main render below). Session persists in this browser via
  // Supabase.
  const [authEmail, setAuthEmail] = useState<string | null>(null);
  const [authReady, setAuthReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void getAuthSessionEmail().then((email) => {
      if (alive) {
        setAuthEmail(email);
        setAuthReady(true);
      }
    });
    return () => { alive = false; };
  }, []);
  const handleSignOut = useCallback(async () => {
    await signOutOfGate();
    setAuthEmail(null);
  }, []);

  // DAW Workspace Panel & Popover states
  const [leftPanelOpen, setLeftPanelOpen] = useState(true);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileRightOpen, setMobileRightOpen] = useState(false);
  const [rightTab, setRightTab] = useState<RightDrawerTab>("mastering");
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Engine & voices drawer — a fixed overlay, never an in-flow strip in
  // the centre column (the old strip trapped scrolling: see EngineDrawer).
  const [engineDrawerOpen, setEngineDrawerOpen] = useState(false);
  const [engineDrawerTab, setEngineDrawerTab] =
    useState<EngineDrawerTab>("engine");
  const [dockMode, setDockMode] = useState<DockMode>("expanded");
  const [editorView, setEditorView] = useState<"script" | "notes">("script");
  const [aiPromptNotes, setAiPromptNotes] = useState("");
  const [findBarOpen, setFindBarOpen] = useState(false);
  const [storyCastOpen, setStoryCastOpen] = useState(true);
  const [autoXmlOpen, setAutoXmlOpen] = useState(false);
  const [isAnalyzingAutoXml, setIsAnalyzingAutoXml] = useState(false);
  const [autoXmlResult, setAutoXmlResult] = useState<AutoXmlResult | null>(null);
  const [storyboardPlan, setStoryboardPlan] = useState<StoryboardPlan | null>(null);
  const [isPlanningStoryboard, setIsPlanningStoryboard] = useState(false);
  const [isGeneratingStoryboardBatch, setIsGeneratingStoryboardBatch] = useState(false);
  const [storyboardSceneDuration, setStoryboardSceneDuration] = useState<number>(6);
  const [storyboardAspectRatio, setStoryboardAspectRatio] =
    useState<StoryboardAspectRatio>("16:9");
  const [storyboardVisualStyle, setStoryboardVisualStyle] = useState<string>(
    "Cinematic Film Still (35mm realistic lighting)"
  );
  const [storyboardImageModel, setStoryboardImageModel] =
    useState<StoryboardImageModel>("gemini-3.1-flash-lite-image");
  const [isBundlingAll, setIsBundlingAll] = useState(false);
  const storyboardBatchStopRef = useRef<boolean>(false);
  const [findQuery, setFindQuery] = useState("");
  const [replaceQuery, setReplaceQuery] = useState("");
  const [scriptUndoStack, setScriptUndoStack] = useState<string[]>([]);
  const [scriptRedoStack, setScriptRedoStack] = useState<string[]>([]);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [pendingApiAction, setPendingApiAction] =
    useState<PendingApiAction | null>(null);
  const [confirmBeforeApiCall, setConfirmBeforeApiCall] = useState<boolean>(true);
  const [preferences, setPreferences] = useState<StudioPreferences>({
    scriptFontSize: "md",
    autoPlayAfterGenerate: true,
  });

  // Optional Music & SFX Sound Design + Audio Editor cuts
  const [musicSfx, setMusicSfx] = useState<MusicSfxState>({
    music: null,
    sfx: null,
    duckingEnabled: true,
    duckingReductionDb: -10,
    voiceMuted: false,
    voiceVolume: 1,
  });
  const [voiceCutRanges, setVoiceCutRanges] = useState<AudioCutRange[]>([]);
  const [activeVoiceBuffer, setActiveVoiceBuffer] =
    useState<AudioBuffer | null>(null);

  // Project Management (localStorage-backed)
  const [projectId, setProjectId] = useState<string>(() => {
    const existingId = getActiveProjectId();
    if (existingId && loadProject(existingId)) return existingId;
    return `proj-${Date.now()}`;
  });
  const [projectName, setProjectName] = useState<string>(() => {
    const existingId = getActiveProjectId();
    const existing = existingId ? loadProject(existingId) : null;
    return existing?.name || "বিস্ময়তরী — Episode 1";
  });
  const [savedProjects, setSavedProjects] = useState<StudioProjectSummary[]>(
    () => listProjects()
  );
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [renamingProject, setRenamingProject] = useState(false);
  const [projectNameDraft, setProjectNameDraft] = useState("");

  // Explicit Native Bangla Language & Dialect coaching state
  const [languageMode, setLanguageMode] = useState<LanguageMode>("bangla");
  const [banglaDialect, setBanglaDialect] = useState<BanglaDialect>("dhaka");
  const [autoTransliterateBanglish, setAutoTransliterateBanglish] =
    useState<boolean>(true);
  const [isPolishingBangla, setIsPolishingBangla] = useState<boolean>(false);
  const [lastSpokenBangla, setLastSpokenBangla] = useState<string | null>(null);

  // Unlimited Custom Character Cast (5 Studio Defaults + Unlimited Custom)
  const [characters, setCharacters] = useState<StudioCharacter[]>(() =>
    loadInitialCharacters()
  );
  const [activeCharacterId, setActiveCharacterId] = useState<string>(() => {
    const initial = loadInitialCharacters();
    const matched = initial.find(
      (c) => c.baseVoice === SCRIPT_PRESETS[0].voiceName
    );
    return (matched ?? initial[0]).id;
  });
  const [editingCharacterId, setEditingCharacterId] = useState<string | null>(
    null
  );

  // Script state preloaded with Tagore's "কঙ্কাল" (SCRIPT_PRESETS[0]) —
  // the story the original studio opened with. A returning user with a
  // saved project gets their own saved script instead (hydrate effect).
  const [script, setScript] = useState<string>(SCRIPT_PRESETS[0].script);
  const [scriptBaseline, setScriptBaseline] = useState<string | null>(
    SCRIPT_PRESETS[0].script
  );

  // Unlimited-character dialogue state
  const [dialogueLines, setDialogueLines] = useState<DialogueLine[]>(() =>
    buildInitialDialogueLines(loadInitialCharacters())
  );

  // Reference voice sample & similarity match state
  const [referenceSample, setReferenceSample] =
    useState<ReferenceSample | null>(null);
  const [isEditingReference, setIsEditingReference] = useState(false);
  const [isAnalyzingReference, setIsAnalyzingReference] = useState(false);
  const [isComparingMatch, setIsComparingMatch] = useState(false);
  const [matchReport, setMatchReport] = useState<MatchReport | null>(null);

  // Playback, takes & mastering state
  const [takes, setTakes] = useState<VoiceTake[]>([]);
  const [activeTakeId, setActiveTakeId] = useState<string | null>(null);
  const [mastering, setMastering] = useState<MasteringSettings>(() =>
    createDefaultMastering(0)
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isExportingMp3, setIsExportingMp3] = useState(false);
  const [isSavingTake, setIsSavingTake] = useState(false);
  const [auditioningCharId, setAuditioningCharId] = useState<string | null>(
    null
  );

  // FREE MODE — on-device generation state (no API key, no credits).
  const [freeVoiceStatus, setFreeVoiceStatus] = useState<string>(
    "Bengali voice not loaded yet — one download (~91 MB), then cached for offline use."
  );
  const [freeVoiceProgress, setFreeVoiceProgress] = useState(0);
  const [freeVoiceReady, setFreeVoiceReady] = useState(false);
  const [freeMature, setFreeMature] = useState(true);
  const [freeJob, setFreeJob] = useState<FreeJobProgress | null>(null);
  const [freeHasSavedChunks, setFreeHasSavedChunks] = useState(false);
  const [freeLlmStatus, setFreeLlmStatus] = useState<string>(
    "Local LLM not loaded — Auto XML uses rule-based analysis until then."
  );
  const [freeLlmProgress, setFreeLlmProgress] = useState(0);
  const [freeLlmReady, setFreeLlmReady] = useState(false);
  const freeControllerRef = useRef<ReturnType<typeof createFreeJobController> | null>(null);

  // Pitch preview URL state
  const [pitchPreviewUrl, setPitchPreviewUrl] = useState<string | null>(null);
  const [isPitchRendering, setIsPitchRendering] = useState(false);

  // 60-Minute Long-Form Voice Changer & Unlimited Job state
  const [uploadedChangerAudio, setUploadedChangerAudio] =
    useState<UploadedLongAudio | null>(null);
  const [voiceChangeMode, setVoiceChangeMode] =
    useState<VoiceChangeMode>("ai-revoice");
  const [applyMasteringInChanger, setApplyMasteringInChanger] =
    useState<boolean>(true);
  const [activeJob, setActiveJob] = useState<LongJobStatus | null>(null);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [presetMenuOpen, setPresetMenuOpen] = useState<boolean>(false);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lastEditorSelectionRef = useRef<{
    start: number;
    end: number;
    scrollTop: number;
  } | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const scriptFileInputRef = useRef<HTMLInputElement | null>(null);
  const settingsMenuRef = useRef<HTMLDivElement | null>(null);
  const projectMenuRef = useRef<HTMLDivElement | null>(null);
  const presetMenuRef = useRef<HTMLDivElement | null>(null);
  const takesRef = useRef<VoiceTake[]>([]);
  const refSampleRef = useRef<ReferenceSample | null>(null);
  const musicSfxRef = useRef<MusicSfxState>(musicSfx);
  const pendingAutoPlayRef = useRef<boolean>(false);
  const decodedCacheRef = useRef<Map<string, AudioBuffer>>(new Map());
  const pitchUrlRef = useRef<string | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  takesRef.current = takes;
  refSampleRef.current = referenceSample;
  musicSfxRef.current = musicSfx;

  const activeCharacter = useMemo(
    () =>
      characters.find((c) => c.id === activeCharacterId) ??
      characters[0] ??
      createDefaultCharacters()[0],
    [characters, activeCharacterId]
  );

  const editingCharacter = useMemo(
    () =>
      editingCharacterId
        ? characters.find((c) => c.id === editingCharacterId) ?? null
        : null,
    [characters, editingCharacterId]
  );

  // Persist custom cast in localStorage (stripping transient blob URLs)
  useEffect(() => {
    try {
      const serializable = characters.map((c) => ({
        ...c,
        sampleAudioUrl:
          c.sampleAudioUrl && c.sampleAudioUrl.startsWith("blob:")
            ? undefined
            : c.sampleAudioUrl,
      }));
      window.localStorage.setItem(
        CHARACTERS_STORAGE_KEY,
        JSON.stringify(serializable)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [characters]);

  const showNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
  }, []);

  useEffect(() => {
    if (!statusNotice) return;
    const t = window.setTimeout(() => setStatusNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [statusNotice]);

  // Close popovers on outside click or Escape
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        settingsOpen &&
        settingsMenuRef.current &&
        !settingsMenuRef.current.contains(target)
      ) {
        setSettingsOpen(false);
      }
      if (
        projectMenuOpen &&
        projectMenuRef.current &&
        !projectMenuRef.current.contains(target)
      ) {
        setProjectMenuOpen(false);
        setRenamingProject(false);
      }
      if (
        presetMenuOpen &&
        presetMenuRef.current &&
        !presetMenuRef.current.contains(target)
      ) {
        setPresetMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSettingsOpen(false);
        setProjectMenuOpen(false);
        setPresetMenuOpen(false);
        setRenamingProject(false);
        setFindBarOpen(false);
        setMobileLeftOpen(false);
        setMobileRightOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [settingsOpen, projectMenuOpen, presetMenuOpen]);

  // Hydrate previously active saved project on initial mount (if any)
  useEffect(() => {
    const existing = loadProject(projectId);
    if (!existing) return;
    if (typeof existing.script === "string") {
      setScript(existing.script);
      setScriptBaseline(existing.script);
    }
    if (typeof existing.aiPromptNotes === "string") {
      setAiPromptNotes(existing.aiPromptNotes);
    }
    if (existing.languageMode) setLanguageMode(existing.languageMode);
    if (existing.banglaDialect) setBanglaDialect(existing.banglaDialect);
    if (typeof existing.autoTransliterateBanglish === "boolean") {
      setAutoTransliterateBanglish(existing.autoTransliterateBanglish);
    }
    if (existing.model) setModel(existing.model);
    if (Array.isArray(existing.characters) && existing.characters.length > 0) {
      setCharacters(existing.characters);
      if (existing.activeCharacterId) {
        setActiveCharacterId(existing.activeCharacterId);
      }
    }
    if (Array.isArray(existing.dialogueLines) && existing.dialogueLines.length > 0) {
      setDialogueLines(existing.dialogueLines);
    }
    if (existing.mastering) {
      setMastering((prev) => ({ ...prev, ...existing.mastering }));
    }
    if (typeof existing.duckingEnabled === "boolean") {
      setMusicSfx((prev) => ({
        ...prev,
        duckingEnabled: existing.duckingEnabled,
        duckingReductionDb:
          typeof existing.duckingReductionDb === "number"
            ? existing.duckingReductionDb
            : prev.duckingReductionDb,
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Hydrate persistent server-saved studio renders (survives restarts & page reloads)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await getApiJson<{
          renders: Array<{
            id: string;
            title: string;
            scriptPreview: string;
            voiceSummary: string;
            voiceName: string;
            model: string;
            pronouncerAge: number;
            languageMode: LanguageMode;
            durationSec: number;
            mp3ByteLength: number;
            peaks?: number[];
            createdAt: string;
            audioUrl: string;
            resultMp3Url: string;
          }>;
        }>("/api/voice/saved");
        if (cancelled || !Array.isArray(res.renders) || res.renders.length === 0) {
          return;
        }
        const hydratedTakes: VoiceTake[] = res.renders.map((r) => ({
          id: r.id,
          title: r.title,
          scriptPreview: r.scriptPreview || r.title,
          fullText: r.scriptPreview || r.title,
          sourceType: "synthesized",
          mode: "single",
          model:
            r.model === "gemini-3.8-flash-tts"
              ? "gemini-3.8-flash-tts"
              : "gemini-3.8-flash-lite-tts",
          pronouncerAge: r.pronouncerAge || 28,
          languageMode: r.languageMode || "bangla",
          voiceSummary: r.voiceSummary || "Studio Voice · 192 kbps MP3",
          voiceName: (r.voiceName || "Kore") as VoiceName,
          style: "Storytelling narration",
          audioUrl: r.audioUrl,
          audioBase64: "",
          mimeType: "audio/mpeg",
          byteLength: r.mp3ByteLength,
          durationSec: r.durationSec,
          peaks:
            Array.isArray(r.peaks) && r.peaks.length >= 16
              ? r.peaks
              : new Array(96).fill(0.45),
          createdAt: r.createdAt || "Saved",
          serverJobId: r.id,
          serverAssetKind: "result",
          resultMp3Url: r.resultMp3Url,
        }));

        setTakes((prev) => {
          const existingIds = new Set(prev.map((t) => t.id));
          const fresh = hydratedTakes.filter((t) => !existingIds.has(t.id));
          if (fresh.length === 0) return prev;
          return [...prev, ...fresh];
        });
        // FREE MODE FIX (bug 1 — voice-identity mismatch): the take is the
        // source of truth for who narrates it. The saved কঙ্কাল render is
        // Ananya (Kore); align the active character to the take's voice so
        // the cast, inspector, player and export filename all agree with
        // the audio that actually exists.
        const firstTakeVoice = hydratedTakes[0]?.voiceName;
        if (firstTakeVoice) {
          const match = loadInitialCharacters().find(
            (c) => c.baseVoice === firstTakeVoice
          );
          if (match) setActiveCharacterId(match.id);
        }
        setActiveTakeId((prevId) => {
          if (prevId) return prevId;
          pendingAutoPlayRef.current = false;
          return hydratedTakes[0].id;
        });
        // FREE MODE FIX (bug 4 — "No background music loaded"): give the
        // preloaded project a default 60 s Soft Ambient Pad bed (loops
        // seamlessly for the full narration) so Music/SFX and the Full Mix
        // export are usable immediately. The user can replace or remove it.
        void (async () => {
          try {
            const { generateAmbientBedBuffer } = await import("./utils/audioMastering");
            const bed = await generateAmbientBedBuffer("soft-pad", 60);
            const wav = encodeAudioBufferToWav(bed);
            setMusicSfx((prev) => {
              if (prev.music) return prev;
              return {
                ...prev,
                music: {
                  id: `music-default-${Date.now()}`,
                  name: "Soft Ambient Pad (default)",
                  category: "Calm & Atmospheric",
                  source: "generated",
                  audioUrl: wav.blobUrl,
                  audioBuffer: bed,
                  durationSec: bed.duration,
                  peaks: extractPeaksFromAudioBuffer(bed, 96),
                  enabled: true,
                  muted: false,
                  volume: 0.22,
                  fadeInSec: 1.5,
                  fadeOutSec: 2,
                  loop: true,
                  trimStartSec: 0,
                  trimEndSec: bed.duration,
                  startOffsetSec: 0,
                },
              };
            });
          } catch {
            // Bed is a nice-to-have; narration works without it.
          }
        })();
      } catch {
        // Non-fatal if no saved renders exist yet
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-save active project settings & script cleanly (debounced, no raw audio blobs)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const serializableChars = characters.map((c) => ({
        ...c,
        sampleAudioUrl:
          c.sampleAudioUrl && c.sampleAudioUrl.startsWith("blob:")
            ? undefined
            : c.sampleAudioUrl,
      }));
      const snapshot: StudioProjectData = {
        id: projectId,
        name: projectName.trim() || "Untitled Project",
        updatedAt: Date.now(),
        script,
        aiPromptNotes,
        languageMode,
        banglaDialect,
        autoTransliterateBanglish,
        model,
        activeCharacterId,
        characters: serializableChars,
        dialogueLines,
        mastering,
        duckingEnabled: musicSfx.duckingEnabled,
        duckingReductionDb: musicSfx.duckingReductionDb,
      };
      saveProject(snapshot);
      setSavedProjects(listProjects());
    }, 900);
    return () => window.clearTimeout(timer);
  }, [
    projectId,
    projectName,
    script,
    aiPromptNotes,
    languageMode,
    banglaDialect,
    autoTransliterateBanglish,
    model,
    activeCharacterId,
    characters,
    dialogueLines,
    mastering,
    musicSfx.duckingEnabled,
    musicSfx.duckingReductionDb,
  ]);

  // Clean up all Blob URLs and active job polling on unmount
  useEffect(() => {
    return () => {
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
      }
      for (const take of takesRef.current) {
        if (take.audioUrl.startsWith("blob:")) {
          URL.revokeObjectURL(take.audioUrl);
        }
      }
      if (refSampleRef.current?.audioUrl.startsWith("blob:")) {
        URL.revokeObjectURL(refSampleRef.current.audioUrl);
      }
      if (pitchUrlRef.current) {
        URL.revokeObjectURL(pitchUrlRef.current);
      }
      if (musicSfxRef.current.music?.audioUrl.startsWith("blob:")) {
        URL.revokeObjectURL(musicSfxRef.current.music.audioUrl);
      }
      if (musicSfxRef.current.sfx?.audioUrl.startsWith("blob:")) {
        URL.revokeObjectURL(musicSfxRef.current.sfx.audioUrl);
      }
    };
  }, []);

  const activeTake = useMemo(
    () => takes.find((t) => t.id === activeTakeId) ?? null,
    [takes, activeTakeId]
  );

  const activeAudioItem: ActiveAudioItem | null = useMemo(() => {
    if (isEditingReference && referenceSample) {
      return {
        id: referenceSample.id,
        title: referenceSample.name,
        sourceType: "provided",
        subtitle:
          referenceSample.origin === "mic"
            ? "Microphone · Reference"
            : referenceSample.origin === "edited"
              ? "Cleaned Reference"
              : "Uploaded Voice",
        audioUrl: referenceSample.audioUrl,
        byteLength: referenceSample.byteLength,
        durationSec: referenceSample.durationSec,
        peaks: referenceSample.peaks,
      };
    }

    if (activeTake) {
      return {
        id: activeTake.id,
        title: activeTake.title,
        sourceType: activeTake.sourceType,
        subtitle: `${activeTake.voiceSummary} · ${
          activeTake.sourceType === "edited"
            ? "Edited"
            : activeTake.model === "gemini-3.8-flash-tts"
              ? "Voice Design"
              : "Fast Draft"
        }`,
        audioUrl: activeTake.audioUrl,
        byteLength: activeTake.byteLength,
        durationSec: activeTake.durationSec,
        peaks: activeTake.peaks,
      };
    }

    return null;
  }, [isEditingReference, referenceSample, activeTake]);

  const activeAudioBase64 = useMemo(() => {
    if (isEditingReference && referenceSample) {
      return {
        base64: referenceSample.audioBase64,
        mimeType: referenceSample.mimeType,
      };
    }
    if (activeTake) {
      return {
        base64: activeTake.audioBase64,
        mimeType: activeTake.mimeType,
      };
    }
    return null;
  }, [isEditingReference, referenceSample, activeTake]);

  const activeServerSource = useMemo(() => {
    if (isEditingReference && referenceSample?.serverJobId) {
      return {
        jobId: referenceSample.serverJobId,
        assetKind: referenceSample.serverAssetKind || ("source" as const),
        resultMp3Url: undefined as string | undefined,
      };
    }
    if (!isEditingReference && activeTake?.serverJobId) {
      return {
        jobId: activeTake.serverJobId,
        assetKind: activeTake.serverAssetKind || ("result" as const),
        resultMp3Url: activeTake.resultMp3Url,
      };
    }
    return null;
  }, [isEditingReference, referenceSample, activeTake]);

  const getDecodedAudioBuffer = useCallback(
    async (
      id: string,
      base64: string,
      mimeType: string
    ): Promise<AudioBuffer> => {
      const cached = decodedCacheRef.current.get(id);
      if (cached) return cached;
      const { blobUrl, arrayBuffer } = base64ToBlobUrl(base64, mimeType);
      URL.revokeObjectURL(blobUrl);
      const decoded = await decodeAudioBuffer(arrayBuffer);
      decodedCacheRef.current.set(id, decoded);
      return decoded;
    },
    []
  );

  // Sync trimEndSec & reset editor cuts cleanly whenever activeAudioItem switches
  useEffect(() => {
    setVoiceCutRanges([]);
    if (!activeAudioItem) {
      setActiveVoiceBuffer(null);
      return;
    }
    setMastering((prev) => ({
      ...prev,
      trimStartSec: 0,
      trimEndSec: activeAudioItem.durationSec,
    }));
  }, [activeAudioItem?.id, activeAudioItem?.durationSec]);

  // Keep decoded AudioBuffer ready for Audio Editor & Multi-Track Mix Export
  // FREE MODE FIX (bugs 2 & 3 — editor empty / export "None" on a 20:58 take):
  // the old code skipped decoding any server track over 7 min unless the
  // editor/music tab was already open, so the loaded take never fed the
  // timeline or the mix. Decoding a 21-minute MP3 in the browser takes
  // ~1–2 s and ~30 MB, so decode it in the background for any take up to
  // 60 minutes, whenever the editor, export modal or a music/SFX track
  // needs it — and always for the active take.
  useEffect(() => {
    if (!activeAudioItem) {
      setActiveVoiceBuffer(null);
      return;
    }
    const cached = decodedCacheRef.current.get(activeAudioItem.id);
    if (cached) {
      setActiveVoiceBuffer(cached);
      return;
    }
    const isLongServerTrack =
      !activeAudioBase64?.base64 && activeAudioItem.durationSec > 3600;
    const needsDecodedBufferNow =
      activeNav === "editor" ||
      exportModalOpen ||
      Boolean(musicSfx.music?.audioBuffer) ||
      Boolean(musicSfx.sfx?.audioBuffer) ||
      activeAudioItem.durationSec <= 3600;
    if (isLongServerTrack && !needsDecodedBufferNow) {
      setActiveVoiceBuffer(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        if (activeAudioBase64?.base64) {
          const decoded = await getDecodedAudioBuffer(
            activeAudioItem.id,
            activeAudioBase64.base64,
            activeAudioBase64.mimeType
          );
          if (!cancelled) setActiveVoiceBuffer(decoded);
        } else if (activeAudioItem.audioUrl) {
          const res = await fetch(activeAudioItem.audioUrl);
          if (!res.ok) return;
          const ab = await res.arrayBuffer();
          const decoded = await decodeAudioBuffer(ab);
          decodedCacheRef.current.set(activeAudioItem.id, decoded);
          if (!cancelled) setActiveVoiceBuffer(decoded);
        }
      } catch {
        if (!cancelled) setActiveVoiceBuffer(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    activeAudioItem?.id,
    activeAudioItem?.audioUrl,
    activeAudioItem?.durationSec,
    activeAudioBase64,
    activeNav,
    exportModalOpen,
    musicSfx.music?.audioBuffer,
    musicSfx.sfx?.audioBuffer,
    getDecodedAudioBuffer,
  ]);

  // Debounced pitch-shift preview audio rendering when pitchSemitones !== 0
  useEffect(() => {
    if (
      !activeAudioItem ||
      !activeAudioBase64?.base64 ||
      activeAudioItem.durationSec > 180 ||
      Math.abs(mastering.pitchSemitones) < 0.05
    ) {
      if (pitchUrlRef.current) {
        URL.revokeObjectURL(pitchUrlRef.current);
        pitchUrlRef.current = null;
      }
      setPitchPreviewUrl(null);
      setIsPitchRendering(false);
      return;
    }

    let cancelled = false;
    setIsPitchRendering(true);

    const timer = window.setTimeout(async () => {
      try {
        const decoded = await getDecodedAudioBuffer(
          activeAudioItem.id,
          activeAudioBase64.base64,
          activeAudioBase64.mimeType
        );
        const pitchOnlySettings: MasteringSettings = {
          ...createDefaultMastering(decoded.duration),
          pitchSemitones: mastering.pitchSemitones,
          trimStartSec: 0,
          trimEndSec: decoded.duration,
        };
        const rendered = await renderMasteredAudioBuffer(
          decoded,
          pitchOnlySettings,
          24000
        );
        if (cancelled) return;
        const wav = encodeAudioBufferToWav(rendered);
        if (pitchUrlRef.current) {
          URL.revokeObjectURL(pitchUrlRef.current);
        }
        pitchUrlRef.current = wav.blobUrl;
        setPitchPreviewUrl(wav.blobUrl);
      } catch {
        // Keep base playback URL on preview failure
      } finally {
        if (!cancelled) setIsPitchRendering(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    activeAudioItem?.id,
    activeAudioBase64,
    mastering.pitchSemitones,
    getDecodedAudioBuffer,
  ]);

  const handleAudioElementReady = useCallback(
    (audio: HTMLAudioElement | null) => {
      audioElRef.current = audio;
    },
    []
  );

  useEffect(() => {
    if (!activeAudioItem || !pendingAutoPlayRef.current) return;
    pendingAutoPlayRef.current = false;
    const el = audioElRef.current;
    if (!el) return;

    el.currentTime = mastering.trimStartSec || 0;
    const playPromise = el.play();
    if (playPromise) {
      playPromise
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  }, [activeAudioItem?.id, mastering.trimStartSec]);

  const handleTogglePlay = useCallback(() => {
    const el = audioElRef.current;
    if (!el || !activeAudioItem) return;

    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      const playPromise = el.play();
      if (playPromise) {
        playPromise
          .then(() => setIsPlaying(true))
          .catch((err) => {
            setIsPlaying(false);
            setErrorMessage(
              err instanceof Error
                ? `Audio playback blocked: ${err.message}`
                : "Audio playback could not start."
            );
          });
      }
    }
  }, [activeAudioItem, isPlaying]);

  const handleMasteringChange = useCallback(
    (patch: Partial<MasteringSettings>) => {
      setMastering((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const handleNormalizeGain = useCallback(async () => {
    if (!activeAudioItem) return;
    if (!activeAudioBase64?.base64) {
      setMastering((prev) => ({ ...prev, gainDb: 1.5 }));
      showNotice("Applied broadcast loudness boost (+1.5 dB).");
      return;
    }
    try {
      const decoded = await getDecodedAudioBuffer(
        activeAudioItem.id,
        activeAudioBase64.base64,
        activeAudioBase64.mimeType
      );
      const gainDb = computePeakNormalizeGainDb(
        decoded,
        mastering.trimStartSec,
        mastering.trimEndSec
      );
      setMastering((prev) => ({ ...prev, gainDb }));
      showNotice(
        `Normalized peak level (${gainDb > 0 ? "+" : ""}${gainDb.toFixed(1)} dB)`
      );
    } catch {
      setErrorMessage("Could not analyze audio peaks for normalization.");
    }
  }, [
    activeAudioItem,
    activeAudioBase64,
    getDecodedAudioBuffer,
    mastering.trimStartSec,
    mastering.trimEndSec,
    showNotice,
  ]);

  const handleResetMastering = useCallback(() => {
    setMastering(createDefaultMastering(activeAudioItem?.durationSec ?? 0));
  }, [activeAudioItem?.durationSec]);

  const currentMasterFingerprint = useMemo(() => {
    if (!activeAudioItem) return "";
    return [
      activeAudioItem.id,
      mastering.playbackSpeed.toFixed(2),
      mastering.eqBypassed ? "bypass" : mastering.eqBands.join(","),
      mastering.gainDb.toFixed(1),
      mastering.pitchSemitones.toFixed(1),
      mastering.trimStartSec.toFixed(2),
      mastering.trimEndSec.toFixed(2),
      mastering.fadeInSec.toFixed(1),
      mastering.fadeOutSec.toFixed(1),
    ].join("|");
  }, [activeAudioItem, mastering]);

  const hasNonDefaultEdits = useMemo(() => {
    if (!activeAudioItem) return false;
    const eqActive =
      !mastering.eqBypassed &&
      mastering.eqBands.some((db) => Math.abs(db) > 0.05);
    const trimmed =
      mastering.trimStartSec > 0.05 ||
      (mastering.trimEndSec > 0 &&
        mastering.trimEndSec < activeAudioItem.durationSec - 0.05);
    return (
      eqActive ||
      trimmed ||
      Math.abs(mastering.playbackSpeed - 1) > 0.005 ||
      Math.abs(mastering.gainDb) > 0.05 ||
      Math.abs(mastering.pitchSemitones) > 0.05 ||
      mastering.fadeInSec > 0.05 ||
      mastering.fadeOutSec > 0.05
    );
  }, [activeAudioItem, mastering]);

  const stopJobPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const startJobPolling = useCallback(
    (
      initialJob: LongJobStatus,
      meta: {
        mode: StudioMode;
        model: TtsModel;
        voiceName: VoiceName;
        pronouncerAge: number;
        style: string;
        languageMode: LanguageMode;
        fullText: string;
        dialogueSnapshot?: VoiceTake["dialogueSnapshot"];
      }
    ) => {
      stopJobPolling();
      setActiveJob(initialJob);
      setIsGenerating(true);

      const pollOnce = async () => {
        try {
          const status = await getApiJson<LongJobStatus>(
            `/api/voice/jobs/${encodeURIComponent(initialJob.jobId)}/status`
          );
          setActiveJob(status);

          if (status.status === "completed") {
            stopJobPolling();
            setIsGenerating(false);

            const now = new Date();
            const createdAt = `${String(now.getHours()).padStart(2, "0")}:${String(
              now.getMinutes()
            ).padStart(2, "0")}`;

            const charProfile = getVoiceProfile(
              status.voiceName || meta.voiceName
            );
            const displaySummary =
              status.voiceSummary ||
              `${charProfile.characterName} (${charProfile.banglaName}) · ${
                status.pronouncerAge ?? meta.pronouncerAge
              }y`;

            const newTake: VoiceTake = {
              id: `job-${status.jobId}`,
              title: status.title || `${charProfile.characterName} Long Take`,
              scriptPreview:
                status.transcript?.slice(0, 140) ||
                meta.fullText.slice(0, 140) ||
                status.title ||
                "Long-form studio audio",
              fullText: status.transcript || meta.fullText,
              spokenScript: status.transcript,
              sourceType:
                status.kind === "voice-change" ? "edited" : "synthesized",
              mode: meta.mode,
              model: status.model || meta.model,
              pronouncerAge: status.pronouncerAge ?? meta.pronouncerAge,
              languageMode: status.languageMode || meta.languageMode,
              voiceSummary: displaySummary,
              voiceName: status.voiceName || meta.voiceName,
              style: status.style || meta.style,
              audioUrl: status.resultWavUrl || "",
              audioBase64: "",
              mimeType: "audio/wav",
              byteLength: status.resultByteLength || 0,
              durationSec: status.resultDurationSec || 0,
              peaks:
                status.resultPeaks && status.resultPeaks.length > 0
                  ? status.resultPeaks
                  : new Array(96).fill(0.4),
              createdAt,
              serverJobId: status.jobId,
              serverAssetKind: "result",
              resultMp3Url: status.resultMp3Url,
              transcript: status.transcript,
              dialogueSnapshot: meta.dialogueSnapshot,
            };

            setIsEditingReference(false);
            setTakes((prev) => [newTake, ...prev]);
            setActiveTakeId(newTake.id);
            showNotice(
              status.kind === "voice-change"
                ? `Voice changed (${formatDurationHuman(newTake.durationSec)}). Ready to play or download MP3.`
                : `Long-form audio generated (${formatDurationHuman(newTake.durationSec)}). Ready to play or download MP3.`
            );
          } else if (status.status === "failed") {
            stopJobPolling();
            setIsGenerating(false);
            setErrorMessage(
              status.error || "Long-form audio processing failed."
            );
          } else if (status.status === "cancelled") {
            stopJobPolling();
            setIsGenerating(false);
            showNotice("Audio processing job cancelled.");
          }
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : "";
          if (msg.includes("not found") || msg.includes("404")) {
            stopJobPolling();
            setIsGenerating(false);
            setErrorMessage(msg);
          }
        }
      };

      void pollOnce();
      pollTimerRef.current = window.setInterval(() => {
        void pollOnce();
      }, 1400);
    },
    [stopJobPolling, showNotice]
  );

  const handleCancelActiveJob = useCallback(async () => {
    if (!activeJob) return;
    try {
      await postApiJson(
        `/api/voice/jobs/${encodeURIComponent(activeJob.jobId)}/cancel`,
        {}
      );
    } catch {
      // Ignore cancel errors
    } finally {
      stopJobPolling();
      setIsGenerating(false);
      setActiveJob((prev) =>
        prev ? { ...prev, status: "cancelled", phase: "Cancelled by user" } : null
      );
    }
  }, [activeJob, stopJobPolling]);

  const handleImportScriptFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      if (file.size > 25 * 1024 * 1024) {
        setErrorMessage("Book text file must be under 25 MB.");
        return;
      }
      try {
        const text = await file.text();
        const cleaned = text.trim();
        if (!cleaned) {
          setErrorMessage("Selected script file is empty.");
          return;
        }
        const words = cleaned.split(/\s+/).length;
        const approxPages = Math.max(1, Math.round(words / 250));
        setScript(cleaned);
        setScriptBaseline(cleaned);
        showNotice(
          `Loaded "${file.name}" (${words.toLocaleString()} words · ~${approxPages} pages · no token limit).`
        );
      } catch {
        setErrorMessage("Could not read the selected text file.");
      }
    },
    [showNotice]
  );

  const handlePrepareBanglaScript = useCallback(async () => {
    if (!script.trim()) {
      setErrorMessage("Enter Bangla or Banglish text to convert and polish.");
      return;
    }
    // FREE MODE: no API call — transliterate Banglish → Bengali on-device.
    if (isFreeLocalModel(model)) {
      const converted = transliterateBanglish(script.trim());
      setScript(converted);
      setLanguageMode("bangla");
      showNotice(
        "Converted Banglish words to Bengali on-device (rule-based map). For a deeper polish, load the free local LLM."
      );
      return;
    }
    setErrorMessage(null);
    setIsPolishingBangla(true);

    try {
      const data = await postApiJson<{
        banglaScript?: string;
        pronunciationNotes?: string;
      }>("/api/voice/prepare-bangla", {
        text: script.trim(),
        banglaDialect,
      });
      if (!data.banglaScript) {
        throw new Error("Could not prepare Bangla script.");
      }
      setScript(data.banglaScript);
      setLanguageMode("bangla");
      showNotice(
        data.pronunciationNotes ||
          "Converted and formatted script in native Shuddho Bangla."
      );
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not convert script to Bangla."
      );
    } finally {
      setIsPolishingBangla(false);
    }
  }, [script, banglaDialect, model, showNotice]);

  const synthesizeVoice = useCallback(
    async (overrides?: {
      mode?: StudioMode;
      text?: string;
      character?: StudioCharacter;
      model?: TtsModel;
      languageMode?: LanguageMode;
      banglaDialect?: BanglaDialect;
      isAudition?: boolean;
    }) => {
      const targetMode = overrides?.mode ?? mode;
      const targetChar = overrides?.character ?? activeCharacter;
      const targetVoice = targetChar.baseVoice;
      const targetAge = targetChar.age;
      const targetDepth = targetChar.depth;
      const targetText = overrides?.text ?? script;
      const targetStyle = targetChar.style;
      const targetLang = overrides?.languageMode ?? languageMode;
      const targetDialect = overrides?.banglaDialect ?? banglaDialect;
      const targetModel = overrides?.model ?? model;

      if (targetMode === "single" && !targetText.trim()) {
        setErrorMessage("Enter a word or script to generate a voice clip.");
        return;
      }

      if (targetMode === "dialogue") {
        const hasSpokenLines = dialogueLines.some(
          (l) => l.text.trim().length > 0
        );
        if (!hasSpokenLines) {
          setErrorMessage(
            "Add at least one spoken line before generating a dialogue take."
          );
          return;
        }
      }

      if (audioElRef.current) {
        audioElRef.current.pause();
        setIsPlaying(false);
      }

      setErrorMessage(null);
      setActiveJob(null);
      setIsGenerating(true);
      if (overrides?.isAudition) {
        setAuditioningCharId(targetChar.id);
      }

      try {
        const castPayload: CastCharacterPayload[] = characters.map((c) => ({
          id: c.id,
          name: c.name.trim() || "Character",
          banglaName: c.banglaName?.trim() || undefined,
          voiceName: c.baseVoice,
          age: c.age,
          depth: c.depth,
          texture: c.texture,
          deliveryStyle: c.deliveryStyle,
          style: c.style.trim(),
          sampleVocalSummary: c.sampleVocalSummary,
        }));

        const resolvedDialogueLines = dialogueLines
          .filter((l) => l.text.trim().length > 0)
          .map((l) => {
            const matchedChar =
              (l.characterId &&
                characters.find((c) => c.id === l.characterId)) ||
              characters.find(
                (c) =>
                  normalizeTagLookupKey(c.name) ===
                    normalizeTagLookupKey(l.speaker) ||
                  (c.banglaName &&
                    normalizeTagLookupKey(c.banglaName) ===
                      normalizeTagLookupKey(l.speaker))
              ) ||
              characters[0];
            return {
              speaker: matchedChar?.name.trim() || l.speaker || "Character",
              text: l.text.trim(),
            };
          });

        const dialogueSpeakersPayload = characters.map((c) => ({
          id: c.id,
          name: c.name.trim() || "Character",
          voiceName: c.baseVoice,
          age: c.age,
          depth: c.depth,
          texture: c.texture,
          deliveryStyle: c.deliveryStyle,
          style: c.style.trim(),
          sampleVocalSummary: c.sampleVocalSummary,
        }));

        const dialogueTotalChars = resolvedDialogueLines.reduce(
          (acc, l) => acc + l.text.length,
          0
        );
        const dialogueTotalWords = resolvedDialogueLines.reduce(
          (acc, l) => acc + countSpokenWords(l.text),
          0
        );
        const singleTotalWords =
          targetMode === "single" ? countSpokenWords(targetText) : 0;

        // Max Economy 800-word threshold: keep everything <= 800 spoken words in a single direct synthesis request!
        const shouldUseUnlimitedChunked =
          (targetMode === "single" &&
            (singleTotalWords > MAX_ECONOMY_WORDS ||
              targetText.trim().length > 7500)) ||
          (targetMode === "dialogue" &&
            (dialogueTotalWords > MAX_ECONOMY_WORDS ||
              dialogueTotalChars > 7500));

        const payload =
          targetMode === "single"
            ? {
                mode: "single",
                model: targetModel,
                text: targetText.trim(),
                voiceName: targetVoice,
                pronouncerAge: targetAge,
                voiceDepth: targetDepth,
                vocalTexture: targetChar.texture,
                deliveryStyle: targetChar.deliveryStyle,
                style: targetStyle.trim(),
                sampleVocalSummary: targetChar.sampleVocalSummary,
                characterName: targetChar.name.trim() || "Character",
                cast: castPayload,
                languageMode: targetLang,
                banglaDialect: targetDialect,
                autoTransliterateBanglish,
              }
            : {
                mode: "dialogue",
                model: targetModel,
                languageMode: targetLang,
                banglaDialect: targetDialect,
                dialogue: {
                  speakers: dialogueSpeakersPayload,
                  lines: resolvedDialogueLines,
                },
              };

        if (shouldUseUnlimitedChunked) {
          let longPayload: Record<string, unknown> = payload;

          if (targetMode === "single") {
            const trimmedBook = targetText.trim();
            const utf8Bytes = new TextEncoder().encode(trimmedBook).byteLength;
            if (utf8Bytes > 300 * 1024) {
              const scriptJobId = await uploadLargeScriptText(
                trimmedBook,
                (pct, phase) => {
                  setActiveJob({
                    jobId: "uploading-book",
                    kind: "long-tts",
                    status: "uploading",
                    phase,
                    completedSegments: 0,
                    totalSegments: 1,
                    percent: Math.max(1, Math.round(pct * 0.15)),
                    elapsedSec: 0,
                    etaSec: null,
                    error: null,
                  });
                }
              );
              const { text: _omitted, ...rest } = payload as Record<
                string,
                unknown
              >;
              longPayload = { ...rest, scriptJobId };
            }
          }

          const started = await postApiJson<LongJobStatus>(
            "/api/voice/long-synthesize/start",
            longPayload
          );
          setAuditioningCharId(null);
          startJobPolling(started, {
            mode: targetMode,
            model: targetModel,
            voiceName: targetVoice,
            pronouncerAge: targetAge,
            style: targetStyle.trim(),
            languageMode: targetLang,
            fullText:
              targetMode === "single"
                ? targetText.trim().slice(0, 6000)
                : resolvedDialogueLines
                    .map((l) => `${l.speaker}: ${l.text}`)
                    .join("\n")
                    .slice(0, 6000),
            dialogueSnapshot:
              targetMode === "dialogue"
                ? {
                    speakers: dialogueSpeakersPayload,
                    lines: dialogueLines.map((l) => ({ ...l })),
                  }
                : undefined,
          });
          return;
        }

        const data = await postApiJson<{
          audioBase64?: string;
          mimeType?: string;
          byteLength?: number;
          model?: TtsModel;
          pronouncerAge?: number;
          spokenScript?: string;
          voiceSummary?: string;
          matchedCharacters?: string[];
        }>("/api/voice/synthesize", payload);

        if (!data.audioBase64) {
          throw new Error("Voice synthesis returned an empty audio response.");
        }

        const mimeType = data.mimeType || "audio/wav";
        const { blobUrl, arrayBuffer } = base64ToBlobUrl(
          data.audioBase64,
          mimeType
        );
        const { durationSec, peaks, audioBuffer } =
          await analyzeAudioBufferInfo(arrayBuffer, 96);

        const now = new Date();
        const createdAt = `${String(now.getHours()).padStart(2, "0")}:${String(
          now.getMinutes()
        ).padStart(2, "0")}`;

        const spoken = data.spokenScript?.trim();
        if (spoken && spoken !== targetText.trim()) {
          setLastSpokenBangla(spoken);
        } else {
          setLastSpokenBangla(null);
        }

        const cleanPreview =
          targetMode === "single"
            ? (spoken || targetText.trim()).replace(/\s+/g, " ")
            : resolvedDialogueLines
                .map((l) => `${l.speaker}: ${l.text}`)
                .join(" / ");

        // FREE MODE FIX (bug 1): every take's title — and therefore the
        // player label and the export filename — starts with the narrator
        // who actually spoke it, never a different character.
        const shortTitle =
          targetMode === "single"
            ? `${targetChar.name} — ${
                cleanPreview.length > 42
                  ? `${cleanPreview.slice(0, 42)}…`
                  : cleanPreview
              }`
            : cleanPreview.length > 42
              ? `${cleanPreview.slice(0, 42)}…`
              : cleanPreview;

        const takeId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        if (audioBuffer) {
          decodedCacheRef.current.set(takeId, audioBuffer);
        }

        const charDisplayLabel = targetChar.banglaName
          ? `${targetChar.name} (${targetChar.banglaName})`
          : targetChar.name;
        const displaySummary =
          data.voiceSummary ||
          (targetMode === "single"
            ? `${charDisplayLabel} · ${data.pronouncerAge ?? targetAge}y · ${getVoiceDepthOption(targetDepth).shortLabel}`
            : Array.from(new Set(resolvedDialogueLines.map((l) => l.speaker)))
                .slice(0, 4)
                .join(" + "));

        const newTake: VoiceTake = {
          id: takeId,
          title: shortTitle,
          scriptPreview: cleanPreview,
          fullText: targetMode === "single" ? targetText.trim() : cleanPreview,
          spokenScript: spoken,
          sourceType: "synthesized",
          mode: targetMode,
          model: data.model || targetModel,
          pronouncerAge: data.pronouncerAge ?? targetAge,
          languageMode: targetLang,
          voiceSummary: displaySummary,
          voiceName: targetVoice,
          style: targetStyle.trim(),
          audioUrl: blobUrl,
          audioBase64: data.audioBase64,
          mimeType,
          byteLength: data.byteLength ?? arrayBuffer.byteLength,
          durationSec,
          peaks,
          createdAt,
          dialogueSnapshot:
            targetMode === "dialogue"
              ? {
                  speakers: dialogueSpeakersPayload,
                  lines: dialogueLines.map((l) => ({ ...l })),
                }
              : undefined,
        };

        setIsEditingReference(false);
        pendingAutoPlayRef.current = preferences.autoPlayAfterGenerate;
        setTakes((prev) => [newTake, ...prev]);
        setActiveTakeId(newTake.id);
      } catch (err: unknown) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Could not synthesize audio. Please try again."
        );
        setIsGenerating(false);
        setAuditioningCharId(null);
      } finally {
        if (pollTimerRef.current === null) {
          setIsGenerating(false);
          setAuditioningCharId(null);
        }
      }
    },
    [
      mode,
      activeCharacter,
      characters,
      script,
      languageMode,
      banglaDialect,
      autoTransliterateBanglish,
      model,
      dialogueLines,
      preferences.autoPlayAfterGenerate,
      startJobPolling,
    ]
  );

  // Keyboard shortcuts are wired below after confirmation-guarded handlers are defined.

  // 60-Minute Voice Changer handlers
  const handleStartVoiceChange = useCallback(async () => {
    if (!uploadedChangerAudio) {
      setErrorMessage("Upload an audio file first to change its voice.");
      return;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      setIsPlaying(false);
    }
    setErrorMessage(null);
    setIsGenerating(true);

    try {
      const charLabel = activeCharacter.banglaName
        ? `${activeCharacter.name} (${activeCharacter.banglaName})`
        : activeCharacter.name;
      const started = await postApiJson<LongJobStatus>(
        "/api/voice/voice-changer/start",
        {
          sourceJobId: uploadedChangerAudio.jobId,
          changeMode: voiceChangeMode,
          model,
          voiceName: activeCharacter.baseVoice,
          pronouncerAge: activeCharacter.age,
          voiceDepth: activeCharacter.depth,
          vocalTexture: activeCharacter.texture,
          deliveryStyle: activeCharacter.deliveryStyle,
          style: activeCharacter.style.trim(),
          sampleVocalSummary: activeCharacter.sampleVocalSummary,
          languageMode,
          banglaDialect,
          characterLabel: charLabel,
          mastering: applyMasteringInChanger
            ? {
                playbackSpeed: mastering.playbackSpeed,
                eqBands: mastering.eqBands,
                eqBypassed: mastering.eqBypassed,
                gainDb: mastering.gainDb,
                fadeInSec: mastering.fadeInSec,
                fadeOutSec: mastering.fadeOutSec,
                pitchSemitones: mastering.pitchSemitones,
              }
            : undefined,
        }
      );

      startJobPolling(started, {
        mode: "changer",
        model,
        voiceName: activeCharacter.baseVoice,
        pronouncerAge: activeCharacter.age,
        style: activeCharacter.style.trim(),
        languageMode,
        fullText: uploadedChangerAudio.fileName,
      });
    } catch (err: unknown) {
      setIsGenerating(false);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not start long-form voice conversion."
      );
    }
  }, [
    uploadedChangerAudio,
    voiceChangeMode,
    model,
    activeCharacter,
    languageMode,
    banglaDialect,
    applyMasteringInChanger,
    mastering,
    startJobPolling,
  ]);

  const handleImportReferenceAsChangerSource = useCallback(async () => {
    if (!referenceSample) return;
    setErrorMessage(null);
    if (referenceSample.serverJobId) {
      setUploadedChangerAudio({
        jobId: referenceSample.serverJobId,
        fileName: referenceSample.name,
        mimeType: referenceSample.mimeType,
        byteLength: referenceSample.byteLength,
        durationSec: referenceSample.durationSec,
        peaks: referenceSample.peaks,
        sourceUrl: referenceSample.audioUrl,
      });
      showNotice(`Loaded "${referenceSample.name}" into Voice Changer.`);
      return;
    }

    try {
      const { blobUrl, arrayBuffer } = base64ToBlobUrl(
        referenceSample.audioBase64,
        referenceSample.mimeType
      );
      URL.revokeObjectURL(blobUrl);
      const blob = new Blob([arrayBuffer], { type: referenceSample.mimeType });
      const uploaded = await uploadLargeAudioFile(blob, referenceSample.name);
      setUploadedChangerAudio(uploaded);
      showNotice(`Loaded "${referenceSample.name}" into Voice Changer.`);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not load reference sample into Voice Changer."
      );
    }
  }, [referenceSample, showNotice]);

  const handleLoadChangerSourceIntoEditor = useCallback(() => {
    if (!uploadedChangerAudio) return;
    if (audioElRef.current) {
      audioElRef.current.pause();
      setIsPlaying(false);
    }
    setReferenceSample({
      id: `ref-${uploadedChangerAudio.jobId}`,
      name: uploadedChangerAudio.fileName,
      origin: "upload",
      audioUrl: uploadedChangerAudio.sourceUrl,
      audioBase64: "",
      mimeType: uploadedChangerAudio.mimeType,
      byteLength: uploadedChangerAudio.byteLength,
      durationSec: uploadedChangerAudio.durationSec,
      peaks: uploadedChangerAudio.peaks,
      profile: null,
      serverJobId: uploadedChangerAudio.jobId,
      serverAssetKind: "source",
    });
    setIsEditingReference(true);
    setRightTab("mastering");
    setRightPanelOpen(true);
    showNotice(`Loaded "${uploadedChangerAudio.fileName}" into Mastering.`);
  }, [uploadedChangerAudio, showNotice]);

  // Unlimited Character Cast Management (Select, Add, Rename, Design, Reset, Delete, Audition)
  const handleSelectCharacter = useCallback((char: StudioCharacter) => {
    setActiveCharacterId(char.id);
  }, []);

  const handleAddCharacter = useCallback(() => {
    setCharacters((prev) => {
      const customCount = prev.filter((c) => !c.isDefault).length;
      const created = createCustomCharacter(customCount);
      setActiveCharacterId(created.id);
      setEditingCharacterId(created.id);
      return [...prev, created];
    });
  }, []);

  const handleCreateCharacterForName = useCallback((rawName: string) => {
    const clean = rawName.trim();
    if (!clean) return;
    setCharacters((prev) => {
      const customCount = prev.filter((c) => !c.isDefault).length;
      const isBangla = /[\u0980-\u09FF]/.test(clean);
      const created = {
        ...createCustomCharacter(customCount),
        name: clean,
        banglaName: isBangla ? clean : "",
      };
      setActiveCharacterId(created.id);
      setEditingCharacterId(created.id);
      return [...prev, created];
    });
  }, []);

  const handleUpdateCharacter = useCallback(
    (charId: string, patch: Partial<StudioCharacter>) => {
      setCharacters((prev) =>
        prev.map((c) => {
          if (c.id !== charId) return c;
          const updated = { ...c, ...patch };
          if (patch.name !== undefined && patch.name !== c.name) {
            setDialogueLines((lines) =>
              lines.map((l) =>
                l.characterId === charId || l.speaker === c.name
                  ? { ...l, characterId: charId, speaker: patch.name! }
                  : l
              )
            );
          }
          return updated;
        })
      );
    },
    []
  );

  const handleResetCharacter = useCallback(
    (charId: string) => {
      let resetName = "";
      setCharacters((prev) =>
        prev.map((c) => {
          if (c.id !== charId) return c;
          const restored = resetCharacterToDefault(c);
          resetName = restored.name;
          if (restored.name !== c.name) {
            setDialogueLines((lines) =>
              lines.map((l) =>
                l.characterId === charId || l.speaker === c.name
                  ? { ...l, characterId: charId, speaker: restored.name }
                  : l
              )
            );
          }
          return restored;
        })
      );
      if (resetName) {
        showNotice(`Reset "${resetName}" to default name & voice settings.`);
      }
    },
    [showNotice]
  );

  const handleResetAllCharacters = useCallback(() => {
    const defaults = createDefaultCharacters();
    setCharacters(defaults);
    setActiveCharacterId(defaults[0].id);
    setEditingCharacterId(null);
    setDialogueLines(buildInitialDialogueLines(defaults));
    showNotice("Reset all characters to the 5 default studio voices.");
  }, [showNotice]);

  const handleDeleteCharacter = useCallback(
    (charId: string) => {
      setCharacters((prev) => {
        if (prev.length <= 1) return prev;
        const target = prev.find((c) => c.id === charId);
        if (target?.sampleAudioUrl?.startsWith("blob:")) {
          URL.revokeObjectURL(target.sampleAudioUrl);
        }
        const remaining = prev.filter((c) => c.id !== charId);
        if (activeCharacterId === charId && remaining[0]) {
          setActiveCharacterId(remaining[0].id);
        }
        setDialogueLines((lines) =>
          lines.map((l) =>
            l.characterId === charId && remaining[0]
              ? { ...l, characterId: remaining[0].id, speaker: remaining[0].name }
              : l
          )
        );
        return remaining;
      });
      setEditingCharacterId(null);
      showNotice("Removed custom character.");
    },
    [activeCharacterId, showNotice]
  );

  const handleAuditionCharacter = useCallback(
    (char: StudioCharacter) => {
      setActiveCharacterId(char.id);
      const baseProfile = getVoiceProfile(char.baseVoice);
      const auditionText =
        script.trim().length > 0 &&
        script.trim().length <= 320 &&
        !/<[^<>]+>/.test(script)
          ? script.trim()
          : baseProfile.sampleBanglaLine;
      void synthesizeVoice({
        mode: "single",
        character: char,
        text: auditionText,
        languageMode: languageMode === "english" ? "bangla" : languageMode,
        isAudition: true,
      });
    },
    [script, languageMode, synthesizeVoice]
  );

  // Reference Voice handlers
  const handleSetReferenceSample = useCallback(
    (sample: ReferenceSample | null) => {
      if (refSampleRef.current?.audioUrl.startsWith("blob:")) {
        URL.revokeObjectURL(refSampleRef.current.audioUrl);
        decodedCacheRef.current.delete(refSampleRef.current.id);
      }
      setReferenceSample(sample);
      setMatchReport(null);
      if (!sample) {
        setIsEditingReference(false);
      }
    },
    []
  );

  const handleEditReferenceAudio = useCallback(() => {
    if (!referenceSample) return;
    if (audioElRef.current) {
      audioElRef.current.pause();
      setIsPlaying(false);
    }
    setIsEditingReference(true);
    setRightTab("mastering");
    setMastering((prev) => ({
      ...prev,
      trimStartSec: 0,
      trimEndSec: referenceSample.durationSec,
    }));
    showNotice(`Loaded "${referenceSample.name}" into Mastering.`);
  }, [referenceSample, showNotice]);

  const handleAnalyzeReference = useCallback(async () => {
    if (!referenceSample) return;
    setErrorMessage(null);
    setIsAnalyzingReference(true);

    try {
      let payload: Record<string, unknown>;
      if (referenceSample.serverJobId) {
        payload = {
          jobId: referenceSample.serverJobId,
          assetKind: referenceSample.serverAssetKind || "source",
        };
      } else {
        let audioBase64 = referenceSample.audioBase64;
        let mimeType = referenceSample.mimeType;
        try {
          const decodedRef = await getDecodedAudioBuffer(
            referenceSample.id,
            referenceSample.audioBase64,
            referenceSample.mimeType
          );
          const compactRef = await encodeCompactAnalysisWav(decodedRef, 25);
          audioBase64 = compactRef.base64;
          mimeType = compactRef.mimeType;
        } catch {
          // Fallback to original bytes
        }
        payload = { audioBase64, mimeType };
      }

      const data = await postApiJson<ReferenceProfile>(
        "/api/voice/analyze-reference",
        payload
      );

      const profile: ReferenceProfile = {
        estimatedAge: data.estimatedAge,
        recommendedVoice: data.recommendedVoice,
        vocalSummary: data.vocalSummary,
        suggestedStyle: data.suggestedStyle,
        suggestedSpeed: data.suggestedSpeed,
        suggestedEq: data.suggestedEq,
        suggestedDepth: data.suggestedDepth,
      };

      setReferenceSample((prev) => (prev ? { ...prev, profile } : null));
      handleUpdateCharacter(activeCharacter.id, {
        baseVoice: profile.recommendedVoice,
        age: profile.estimatedAge,
        depth: profile.suggestedDepth ?? activeCharacter.depth,
        style: profile.suggestedStyle,
        sampleName: referenceSample.name,
        sampleVocalSummary: profile.vocalSummary,
        sampleSuggestedSpeed: profile.suggestedSpeed,
        sampleSuggestedEq: [...profile.suggestedEq] as EqBandGains,
      });
      setMastering((prev) => ({
        ...prev,
        playbackSpeed: profile.suggestedSpeed,
        eqBands: [...profile.suggestedEq] as EqBandGains,
        eqPresetId: "custom",
        eqBypassed: false,
      }));
      showNotice(
        `Matched sample to "${activeCharacter.name}" (${profile.estimatedAge}y · ${profile.suggestedSpeed.toFixed(2)}×).`
      );
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Reference voice analysis failed."
      );
    } finally {
      setIsAnalyzingReference(false);
    }
  }, [
    referenceSample,
    activeCharacter.id,
    activeCharacter.name,
    activeCharacter.depth,
    handleUpdateCharacter,
    getDecodedAudioBuffer,
    showNotice,
  ]);

  const handleCheckMatch = useCallback(async () => {
    if (!referenceSample || !activeAudioItem) return;
    setErrorMessage(null);
    setIsComparingMatch(true);

    try {
      const reqBody: Record<string, unknown> = {
        currentSpeed: mastering.playbackSpeed,
        currentEqBands: mastering.eqBypassed
          ? [0, 0, 0, 0, 0, 0]
          : mastering.eqBands,
        targetAge: activeCharacter.age,
      };

      if (referenceSample.serverJobId) {
        reqBody.referenceJobId = referenceSample.serverJobId;
        reqBody.referenceAssetKind = referenceSample.serverAssetKind || "source";
      } else {
        let refAudioBase64 = referenceSample.audioBase64;
        let refMimeType = referenceSample.mimeType;
        try {
          const decodedRef = await getDecodedAudioBuffer(
            referenceSample.id,
            referenceSample.audioBase64,
            referenceSample.mimeType
          );
          const compactRef = await encodeCompactAnalysisWav(decodedRef, 25);
          refAudioBase64 = compactRef.base64;
          refMimeType = compactRef.mimeType;
        } catch {
          // Fallback to original bytes
        }
        reqBody.referenceAudioBase64 = refAudioBase64;
        reqBody.referenceMimeType = refMimeType;
      }

      if (activeServerSource) {
        reqBody.outputJobId = activeServerSource.jobId;
        reqBody.outputAssetKind = activeServerSource.assetKind;
      } else if (activeAudioBase64?.base64) {
        const decoded = await getDecodedAudioBuffer(
          activeAudioItem.id,
          activeAudioBase64.base64,
          activeAudioBase64.mimeType
        );
        const rendered = await renderMasteredAudioBuffer(
          decoded,
          mastering,
          16000
        );
        const compactOut = await encodeCompactAnalysisWav(rendered, 25);
        reqBody.outputAudioBase64 = compactOut.base64;
        reqBody.outputMimeType = compactOut.mimeType;
      }

      const data = await postApiJson<
        Omit<MatchReport, "evaluatedFingerprint" | "checkedAt">
      >("/api/voice/compare-match", reqBody);

      const now = new Date();
      const checkedAt = `${String(now.getHours()).padStart(2, "0")}:${String(
        now.getMinutes()
      ).padStart(2, "0")}`;

      setMatchReport({
        ...data,
        evaluatedFingerprint: currentMasterFingerprint,
        checkedAt,
      });
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not evaluate match against reference sample."
      );
    } finally {
      setIsComparingMatch(false);
    }
  }, [
    referenceSample,
    activeAudioItem,
    activeAudioBase64,
    activeServerSource,
    getDecodedAudioBuffer,
    mastering,
    activeCharacter.age,
    currentMasterFingerprint,
  ]);

  const handleApplyMatchTips = useCallback(() => {
    if (!matchReport) return;
    setMastering((prev) => {
      const nextEq = [...prev.eqBands] as EqBandGains;
      for (const tip of matchReport.eqTips) {
        if (tip.bandIndex >= 0 && tip.bandIndex < 6) {
          const updated = (nextEq[tip.bandIndex] ?? 0) + tip.deltaDb;
          nextEq[tip.bandIndex] =
            Math.round(Math.max(-12, Math.min(12, updated)) * 2) / 2;
        }
      }
      const nextSpeed =
        Math.round(
          Math.max(
            0.5,
            Math.min(2.0, prev.playbackSpeed + (matchReport.speedAdjustment || 0))
          ) * 100
        ) / 100;

      return {
        ...prev,
        eqBands: nextEq,
        eqPresetId: "custom",
        eqBypassed: false,
        playbackSpeed: nextSpeed,
      };
    });
    showNotice("Applied suggested EQ & speed adjustments.");
  }, [matchReport, showNotice]);

  // Save edited take / apply to reference / export MP3 & WAV
  const handleSaveEditedTake = useCallback(async () => {
    if (!activeAudioItem) return;
    setErrorMessage(null);
    setIsSavingTake(true);

    try {
      const now = new Date();
      const createdAt = `${String(now.getHours()).padStart(2, "0")}:${String(
        now.getMinutes()
      ).padStart(2, "0")}`;
      const baseLabel = activeAudioItem.title.replace(/\s*\(Edited\)$/i, "");

      if (activeServerSource) {
        const res = await postApiJson<{
          downloadUrl: string;
          byteLength: number;
          durationSec: number;
        }>(
          `/api/voice/jobs/${encodeURIComponent(activeServerSource.jobId)}/master`,
          {
            assetKind: activeServerSource.assetKind,
            format: "wav",
            mastering,
          }
        );

        const editedTake: VoiceTake = {
          id: `edited-${Date.now()}`,
          title: `${baseLabel} (Edited)`,
          scriptPreview: `${baseLabel} (Edited)`,
          fullText: activeTake?.fullText || baseLabel,
          sourceType: "edited",
          mode: "single",
          model,
          pronouncerAge: activeCharacter.age,
          voiceSummary: isEditingReference
            ? `Edited Long Audio · ${mastering.playbackSpeed.toFixed(2)}×`
            : `${activeCharacter.name} · Edited · ${mastering.playbackSpeed.toFixed(2)}×`,
          voiceName: activeTake?.voiceName || activeCharacter.baseVoice,
          style: activeTake?.style || activeCharacter.style,
          audioUrl: res.downloadUrl,
          audioBase64: "",
          mimeType: "audio/wav",
          byteLength: res.byteLength,
          durationSec: res.durationSec,
          peaks: activeAudioItem.peaks,
          createdAt,
          serverJobId: activeServerSource.jobId,
          serverAssetKind: activeServerSource.assetKind,
        };

        setTakes((prev) => [editedTake, ...prev]);
        setIsEditingReference(false);
        setActiveTakeId(editedTake.id);
        setMastering(createDefaultMastering(res.durationSec));
        showNotice("Saved edited audio to Takes.");
        return;
      }

      if (!activeAudioBase64?.base64) return;
      const decoded = await getDecodedAudioBuffer(
        activeAudioItem.id,
        activeAudioBase64.base64,
        activeAudioBase64.mimeType
      );
      const rendered = await renderMasteredAudioBuffer(
        decoded,
        mastering,
        24000
      );
      const wav = encodeAudioBufferToWav(rendered);
      const peaks = extractPeaksFromAudioBuffer(rendered, 96);

      const newId = `edited-${Date.now()}`;
      decodedCacheRef.current.set(newId, rendered);

      const editedTake: VoiceTake = {
        id: newId,
        title: `${baseLabel} (Edited)`,
        scriptPreview: `${baseLabel} (Edited)`,
        fullText: activeTake?.fullText || baseLabel,
        sourceType: "edited",
        mode: "single",
        model,
        pronouncerAge: activeCharacter.age,
        voiceSummary: isEditingReference
          ? `Edited Voice · ${mastering.playbackSpeed.toFixed(2)}×`
          : `${activeCharacter.name} · Edited · ${mastering.playbackSpeed.toFixed(2)}×`,
        voiceName: activeTake?.voiceName || activeCharacter.baseVoice,
        style: activeTake?.style || activeCharacter.style,
        audioUrl: wav.blobUrl,
        audioBase64: wav.base64,
        mimeType: "audio/wav",
        byteLength: wav.byteLength,
        durationSec: rendered.duration,
        peaks,
        createdAt,
      };

      setTakes((prev) => [editedTake, ...prev]);
      setIsEditingReference(false);
      setActiveTakeId(editedTake.id);
      setMastering(createDefaultMastering(rendered.duration));
      showNotice("Saved edited audio to Takes.");
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? `Could not save edited clip: ${err.message}`
          : "Failed to render edited take."
      );
    } finally {
      setIsSavingTake(false);
    }
  }, [
    activeAudioItem,
    activeAudioBase64,
    activeServerSource,
    getDecodedAudioBuffer,
    mastering,
    activeTake,
    model,
    activeCharacter,
    isEditingReference,
    showNotice,
  ]);

  const handleApplyEditsToReference = useCallback(async () => {
    if (!isEditingReference || !referenceSample) return;
    setErrorMessage(null);
    setIsSavingTake(true);

    try {
      if (referenceSample.serverJobId) {
        const res = await postApiJson<{
          downloadUrl: string;
          byteLength: number;
          durationSec: number;
        }>(
          `/api/voice/jobs/${encodeURIComponent(referenceSample.serverJobId)}/master`,
          {
            assetKind: referenceSample.serverAssetKind || "source",
            format: "wav",
            mastering,
          }
        );
        const cleanName = referenceSample.name.replace(/\s*\(Cleaned\)$/i, "");
        setReferenceSample({
          ...referenceSample,
          id: `ref-cleaned-${Date.now()}`,
          name: `${cleanName} (Cleaned)`,
          origin: "edited",
          audioUrl: res.downloadUrl,
          byteLength: res.byteLength,
          durationSec: res.durationSec,
          profile: null,
        });
        setMatchReport(null);
        setMastering(createDefaultMastering(res.durationSec));
        showNotice("Applied edits to Reference Voice.");
        return;
      }

      const decoded = await getDecodedAudioBuffer(
        referenceSample.id,
        referenceSample.audioBase64,
        referenceSample.mimeType
      );
      const rendered = await renderMasteredAudioBuffer(
        decoded,
        mastering,
        24000
      );
      const wav = encodeAudioBufferToWav(rendered);
      const peaks = extractPeaksFromAudioBuffer(rendered, 96);

      const nextId = `ref-cleaned-${Date.now()}`;
      decodedCacheRef.current.set(nextId, rendered);
      if (referenceSample.audioUrl.startsWith("blob:")) {
        URL.revokeObjectURL(referenceSample.audioUrl);
      }
      decodedCacheRef.current.delete(referenceSample.id);

      const cleanName = referenceSample.name.replace(/\s*\(Cleaned\)$/i, "");
      setReferenceSample({
        id: nextId,
        name: `${cleanName} (Cleaned)`,
        origin: "edited",
        audioUrl: wav.blobUrl,
        audioBase64: wav.base64,
        mimeType: "audio/wav",
        byteLength: wav.byteLength,
        durationSec: rendered.duration,
        peaks,
        profile: null,
      });
      setMatchReport(null);
      setMastering(createDefaultMastering(rendered.duration));
      showNotice("Applied edits to Reference Voice.");
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? `Could not update reference audio: ${err.message}`
          : "Failed to update reference audio."
      );
    } finally {
      setIsSavingTake(false);
    }
  }, [
    isEditingReference,
    referenceSample,
    getDecodedAudioBuffer,
    mastering,
    showNotice,
  ]);

  const handleDownloadMasteredMp3 = useCallback(
    async (customFilename?: string) => {
      if (!activeAudioItem) return;
      setErrorMessage(null);
      setIsExportingMp3(true);
      const filename =
        customFilename?.trim() ||
        `bismoytori-${sanitizeFileSlug(activeAudioItem.title)}.mp3`;

      try {
        if (activeServerSource) {
          if (!hasNonDefaultEdits && activeServerSource.resultMp3Url) {
            const { byteLength } = await downloadUrlAsBlob(
              activeServerSource.resultMp3Url,
              filename,
              "mp3"
            );
            showNotice(
              `Downloaded ${filename} (${formatBytes(byteLength)} · 192 kbps MP3).`
            );
            return;
          }
          const res = await postApiJson<{ downloadUrl: string }>(
            `/api/voice/jobs/${encodeURIComponent(activeServerSource.jobId)}/master`,
            {
              assetKind: activeServerSource.assetKind,
              format: "mp3",
              mastering,
            }
          );
          const { byteLength } = await downloadUrlAsBlob(
            res.downloadUrl,
            filename,
            "mp3"
          );
          showNotice(
            `Downloaded mastered MP3 (${filename} · ${formatBytes(byteLength)}).`
          );
          return;
        }

        if (!activeAudioBase64?.base64) {
          throw new Error("No generated voice audio is ready for export yet.");
        }
        const decoded = await getDecodedAudioBuffer(
          activeAudioItem.id,
          activeAudioBase64.base64,
          activeAudioBase64.mimeType
        );
        const rendered = await renderMasteredAudioBuffer(
          decoded,
          mastering,
          44100
        );
        const mp3Blob = encodeAudioBufferToMp3Blob(rendered, 192);
        if (mp3Blob.size < 1024) {
          throw new Error("Encoded MP3 was empty. Please regenerate or retry.");
        }
        triggerBlobDownload(mp3Blob, filename);
        showNotice(
          `Downloaded mastered MP3 (${filename} · ${formatBytes(mp3Blob.size)}).`
        );
      } catch (err: unknown) {
        setErrorMessage(
          err instanceof Error
            ? `MP3 export failed: ${err.message}`
            : "Could not encode MP3 audio."
        );
      } finally {
        setIsExportingMp3(false);
      }
    },
    [
      activeAudioItem,
      activeAudioBase64,
      activeServerSource,
      hasNonDefaultEdits,
      getDecodedAudioBuffer,
      mastering,
      showNotice,
    ]
  );

  const handleDownloadRawWav = useCallback(
    async (customFilename?: string) => {
      if (!activeAudioItem) return;
      setErrorMessage(null);
      setIsExportingMp3(true);
      const filename =
        customFilename?.trim() ||
        `bismoytori-${sanitizeFileSlug(activeAudioItem.title)}.wav`;

      try {
        if (activeServerSource) {
          if (!hasNonDefaultEdits) {
            const wavUrl = activeAudioItem.audioUrl.includes("/api/voice/saved/")
              ? `/api/voice/saved/${encodeURIComponent(activeServerSource.jobId)}/result.wav`
              : activeAudioItem.audioUrl.endsWith(".mp3")
                ? `/api/voice/jobs/${encodeURIComponent(activeServerSource.jobId)}/result.wav`
                : activeAudioItem.audioUrl;
            const { byteLength } = await downloadUrlAsBlob(
              wavUrl,
              filename,
              "wav"
            );
            showNotice(
              `Downloaded studio WAV (${filename} · ${formatBytes(byteLength)}).`
            );
            return;
          }
          const res = await postApiJson<{ downloadUrl: string }>(
            `/api/voice/jobs/${encodeURIComponent(activeServerSource.jobId)}/master`,
            {
              assetKind: activeServerSource.assetKind,
              format: "wav",
              mastering,
            }
          );
          const { byteLength } = await downloadUrlAsBlob(
            res.downloadUrl,
            filename,
            "wav"
          );
          showNotice(
            `Downloaded mastered WAV (${filename} · ${formatBytes(byteLength)}).`
          );
          return;
        }

        if (!activeAudioBase64?.base64) {
          throw new Error("No generated voice audio is ready for export yet.");
        }
        if (!hasNonDefaultEdits) {
          triggerWavDownload(
            activeAudioBase64.base64,
            activeAudioBase64.mimeType,
            filename.replace(/\.wav$/i, "")
          );
          showNotice(`Downloaded studio WAV (${filename}).`);
          return;
        }
        const decoded = await getDecodedAudioBuffer(
          activeAudioItem.id,
          activeAudioBase64.base64,
          activeAudioBase64.mimeType
        );
        const rendered = await renderMasteredAudioBuffer(
          decoded,
          mastering,
          44100
        );
        const wav = encodeAudioBufferToWav(rendered);
        URL.revokeObjectURL(wav.blobUrl);
        triggerWavDownload(
          wav.base64,
          "audio/wav",
          filename.replace(/\.wav$/i, "")
        );
        showNotice(
          `Downloaded mastered WAV (${filename} · ${formatBytes(wav.byteLength)}).`
        );
      } catch (err: unknown) {
        setErrorMessage(
          err instanceof Error ? err.message : "Could not export studio WAV."
        );
      } finally {
        setIsExportingMp3(false);
      }
    },
    [
      activeAudioItem,
      activeAudioBase64,
      activeServerSource,
      hasNonDefaultEdits,
      getDecodedAudioBuffer,
      mastering,
      showNotice,
    ]
  );

  const handleDirectDownload = useCallback(
    async (variant: DownloadMixVariant, format: DownloadFormat) => {
      setErrorMessage(null);

      // Fast path for clean voice-only export (handles huge server-rendered jobs too)
      if (variant === "voice-only") {
        if (format === "mp3") {
          await handleDownloadMasteredMp3();
        } else {
          await handleDownloadRawWav();
        }
        return;
      }

      const hasMusic = Boolean(musicSfx.music?.audioBuffer);
      const hasSfx = Boolean(musicSfx.sfx?.audioBuffer);

      // If Ready Mix is requested with NO music or SFX loaded, fall back cleanly to mastered voice export
      if (variant === "ready-mix" && !hasMusic && !hasSfx) {
        if (format === "mp3") {
          await handleDownloadMasteredMp3();
        } else {
          await handleDownloadRawWav();
        }
        return;
      }

      if (variant === "music-only" && !hasMusic) {
        setErrorMessage("No background music track is loaded yet.");
        return;
      }
      if (variant === "sfx-only" && !hasSfx) {
        setErrorMessage("No sound effects (SFX) track is loaded yet.");
        return;
      }
      if (variant === "with-music" && (!activeAudioItem || !hasMusic)) {
        setErrorMessage(
          "Both generated voice audio and a background music track are needed for this download."
        );
        return;
      }

      setIsExportingMp3(true);
      try {
        let voiceBuf: AudioBuffer | null = activeVoiceBuffer;
        const needsVoice = variant === "with-music" || variant === "ready-mix";
        if (needsVoice && !voiceBuf && activeAudioItem) {
          if (activeAudioBase64?.base64) {
            voiceBuf = await getDecodedAudioBuffer(
              activeAudioItem.id,
              activeAudioBase64.base64,
              activeAudioBase64.mimeType
            );
          } else if (activeAudioItem.audioUrl) {
            const res = await fetch(activeAudioItem.audioUrl);
            if (res.ok) {
              const ab = await res.arrayBuffer();
              voiceBuf = await decodeAudioBuffer(ab);
              decodedCacheRef.current.set(activeAudioItem.id, voiceBuf);
            }
          }
        }

        const includeVoice = needsVoice && Boolean(voiceBuf);
        const includeMusic =
          (variant === "music-only" ||
            variant === "with-music" ||
            variant === "ready-mix") &&
          hasMusic;
        const includeSfx =
          (variant === "sfx-only" || variant === "ready-mix") && hasSfx;

        const mixed = await renderMultitrackMixBuffer({
          voiceBuffer: voiceBuf,
          voiceMastering: mastering,
          voiceCutRanges,
          voiceVolume: musicSfx.voiceVolume,
          voiceMuted: false,
          musicTrack: musicSfx.music
            ? {
                buffer: musicSfx.music.audioBuffer,
                enabled: true,
                muted: false,
                volume: musicSfx.music.volume,
                fadeInSec: musicSfx.music.fadeInSec,
                fadeOutSec: musicSfx.music.fadeOutSec,
                loop: musicSfx.music.loop,
                trimStartSec: musicSfx.music.trimStartSec,
                trimEndSec: musicSfx.music.trimEndSec,
                startOffsetSec: musicSfx.music.startOffsetSec,
              }
            : null,
          sfxTrack: musicSfx.sfx
            ? {
                buffer: musicSfx.sfx.audioBuffer,
                enabled: true,
                muted: false,
                volume: musicSfx.sfx.volume,
                fadeInSec: musicSfx.sfx.fadeInSec,
                fadeOutSec: musicSfx.sfx.fadeOutSec,
                loop: musicSfx.sfx.loop,
                trimStartSec: musicSfx.sfx.trimStartSec,
                trimEndSec: musicSfx.sfx.trimEndSec,
                startOffsetSec: musicSfx.sfx.startOffsetSec,
              }
            : null,
          duckingEnabled: musicSfx.duckingEnabled,
          duckingReductionDb: musicSfx.duckingReductionDb,
          includeVoice,
          includeMusic,
          includeSfx,
          targetSampleRate: 44100,
        });

        const baseSlug = sanitizeFileSlug(
          activeAudioItem?.title || projectName || "bismoytori"
        );
        const suffix =
          variant === "music-only"
            ? "background-music"
            : variant === "sfx-only"
              ? "sound-effects"
              : variant === "with-music"
                ? "with-music"
                : "ready-to-upload";
        const filename = `bismoytori-${baseSlug}-${suffix}.${format}`;

        if (format === "mp3") {
          const mp3Blob = encodeAudioBufferToMp3Blob(mixed, 192);
          if (mp3Blob.size < 1024) {
            throw new Error("Encoded MP3 mix was empty.");
          }
          triggerBlobDownload(mp3Blob, filename);
          showNotice(
            `Downloaded ${filename} (${formatBytes(mp3Blob.size)} · 192 kbps MP3).`
          );
        } else {
          const wav = encodeAudioBufferToWav(mixed);
          URL.revokeObjectURL(wav.blobUrl);
          triggerWavDownload(wav.base64, "audio/wav", filename.replace(/\.wav$/i, ""));
          showNotice(
            `Downloaded ${filename} (${formatBytes(wav.byteLength)} · Studio WAV).`
          );
        }
      } catch (err: unknown) {
        setErrorMessage(
          err instanceof Error
            ? `Download failed: ${err.message}`
            : "Could not render audio for download."
        );
      } finally {
        setIsExportingMp3(false);
      }
    },
    [
      activeAudioItem,
      activeAudioBase64,
      activeVoiceBuffer,
      getDecodedAudioBuffer,
      handleDownloadMasteredMp3,
      handleDownloadRawWav,
      mastering,
      musicSfx,
      projectName,
      showNotice,
      voiceCutRanges,
    ]
  );

  const handleAnalyzeFree = useCallback(async () => {
    if (!script.trim()) {
      setErrorMessage("Write or paste your story script before running Auto XML.");
      return;
    }
    setErrorMessage(null);
    setAutoXmlOpen(true);
    setIsAnalyzingAutoXml(true);
    try {
      const { result, usedLlm } = await autoXmlFree(script);
      setAutoXmlResult(result);
      showNotice(
        usedLlm
          ? `Auto XML analyzed with the local LLM — ${result.suggestions.length} suggestions.`
          : `Auto XML analyzed with rule-based fallback (local LLM not loaded) — ${result.suggestions.length} suggestions.`
      );
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Auto XML analysis failed.");
    } finally {
      setIsAnalyzingAutoXml(false);
    }
  }, [script, showNotice]);

  // Literary Auto-XML Notation Director (Emotion, Vocal Cues, Voice Delivery, Pauses <=2s — NEVER touches <Character>)
  const handleRunAutoXml = useCallback(async () => {
    if (!script.trim()) {
      setErrorMessage("Write or paste your story script before running Auto XML.");
      return;
    }
    // FREE MODE: local LLM when loaded, rule-based fallback otherwise — no API.
    if (isFreeLocalModel(model)) {
      await handleAnalyzeFree();
      return;
    }
    setErrorMessage(null);
    setAutoXmlOpen(true);
    setIsAnalyzingAutoXml(true);
    try {
      const data = await postApiJson<AutoXmlResult>("/api/voice/auto-xml", {
        script,
        languageMode,
        banglaDialect,
      });
      setAutoXmlResult(data);
      showNotice(
        `Auto XML analyzed the story and suggested ${data.suggestions.length} expressive notations (character tags untouched).`
      );
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : "Auto XML analysis failed."
      );
    } finally {
      setIsAnalyzingAutoXml(false);
    }
  }, [script, languageMode, banglaDialect, model, handleAnalyzeFree, showNotice]);

  // Picture Storytelling Storyboard Planner
  const handleCreateStoryboardPlan = useCallback(async () => {
    if (!script.trim()) {
      setErrorMessage("Paste or write your story in Voice Studio first.");
      return;
    }
    setErrorMessage(null);
    setIsPlanningStoryboard(true);
    try {
      const targetSec =
        activeAudioItem && activeAudioItem.durationSec >= 5
          ? Math.round(activeAudioItem.durationSec)
          : undefined;
      const plan = await postApiJson<StoryboardPlan>("/api/story/storyboard-plan", {
        script,
        sceneDurationSec: storyboardSceneDuration,
        visualStyle: storyboardVisualStyle,
        aspectRatio: storyboardAspectRatio,
        targetTotalSec: targetSec,
      });
      setStoryboardPlan(plan);
      showNotice(
        `Created ${plan.scenes.length} sequential ${plan.sceneDurationSec}s timeline scenes ready for CapCut & Google Flow.`
      );
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not build visual storyboard plan."
      );
    } finally {
      setIsPlanningStoryboard(false);
    }
  }, [
    script,
    activeAudioItem,
    storyboardSceneDuration,
    storyboardVisualStyle,
    storyboardAspectRatio,
    showNotice,
  ]);

  const handleGenerateSceneImage = useCallback(
    async (sceneId: string) => {
      if (!storyboardPlan) return;
      const target = storyboardPlan.scenes.find((s) => s.id === sceneId);
      if (!target) return;

      setStoryboardPlan((prev) =>
        prev
          ? {
              ...prev,
              scenes: prev.scenes.map((s) =>
                s.id === sceneId ? { ...s, isGenerating: true, error: null } : s
              ),
            }
          : prev
      );

      try {
        const res = await postApiJson<{
          imageDataUrl: string;
          mimeType: string;
        }>("/api/story/generate-image", {
          prompt: target.imagePrompt,
          aspectRatio: storyboardPlan.aspectRatio,
          imageModel: storyboardImageModel,
        });
        setStoryboardPlan((prev) =>
          prev
            ? {
                ...prev,
                scenes: prev.scenes.map((s) =>
                  s.id === sceneId
                    ? {
                        ...s,
                        imageDataUrl: res.imageDataUrl,
                        imageMimeType: res.mimeType,
                        isGenerating: false,
                        error: null,
                      }
                    : s
                ),
              }
            : prev
        );
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : "Image generation failed.";
        setStoryboardPlan((prev) =>
          prev
            ? {
                ...prev,
                scenes: prev.scenes.map((s) =>
                  s.id === sceneId ? { ...s, isGenerating: false, error: msg } : s
                ),
              }
            : prev
        );
      }
    },
    [storyboardPlan, storyboardImageModel]
  );

  const handleGenerateAllSceneImages = useCallback(async () => {
    if (!storyboardPlan || storyboardPlan.scenes.length === 0) return;
    storyboardBatchStopRef.current = false;
    setIsGeneratingStoryboardBatch(true);

    const targets = storyboardPlan.scenes.filter((s) => !s.imageDataUrl);
    const listToRun = targets.length > 0 ? targets : storyboardPlan.scenes;

    for (const scene of listToRun) {
      if (storyboardBatchStopRef.current) break;
      await handleGenerateSceneImage(scene.id);
    }

    setIsGeneratingStoryboardBatch(false);
    if (storyboardBatchStopRef.current) {
      showNotice("Stopped batch image generation.");
    } else {
      showNotice("Finished generating storyboard scene images.");
    }
  }, [storyboardPlan, handleGenerateSceneImage, showNotice]);

  const handleStopStoryboardBatch = useCallback(() => {
    storyboardBatchStopRef.current = true;
  }, []);

  const handleUploadSceneImage = useCallback(
    (sceneId: string, file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === "string" ? reader.result : "";
        if (!dataUrl) return;
        setStoryboardPlan((prev) =>
          prev
            ? {
                ...prev,
                scenes: prev.scenes.map((s) =>
                  s.id === sceneId
                    ? {
                        ...s,
                        imageDataUrl: dataUrl,
                        imageMimeType: file.type || "image/png",
                        error: null,
                      }
                    : s
                ),
              }
            : prev
        );
        showNotice(`Attached "${file.name}" to timeline slot.`);
      };
      reader.readAsDataURL(file);
    },
    [showNotice]
  );

  const handleUpdateScenePrompt = useCallback(
    (
      sceneId: string,
      patch: Partial<Pick<StoryboardScene, "imagePrompt" | "veoMotionPrompt">>
    ) => {
      setStoryboardPlan((prev) =>
        prev
          ? {
              ...prev,
              scenes: prev.scenes.map((s) =>
                s.id === sceneId ? { ...s, ...patch } : s
              ),
            }
          : prev
      );
    },
    []
  );

  const handleDownloadSceneImage = useCallback((scene: StoryboardScene) => {
    if (!scene.imageDataUrl) return;
    const ext = scene.imageMimeType?.includes("jpeg")
      ? "jpg"
      : scene.imageMimeType?.includes("webp")
        ? "webp"
        : "png";
    const a = document.createElement("a");
    a.href = scene.imageDataUrl;
    a.download = `${scene.fileBaseName}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }, []);

  // Master Production Bundle: Download All Together (.ZIP)
  // Bundles EVERY generated/uploaded sequential timeline image + EVERY audio stem (Mixture, Voice+Music, Voice Only, Music Only, SFX Only) + CapCut Timeline Guide
  const handleDownloadAllBundle = useCallback(async () => {
    setErrorMessage(null);
    setIsBundlingAll(true);
    try {
      const zip = new JSZip();
      const imagesFolder = zip.folder("01_images_timeline");
      const audioFolder = zip.folder("02_audio_tracks");
      const docsFolder = zip.folder("03_prompts_and_timeline");

      let addedItems = 0;

      // 1. Add all Storyboard images with exact chronological CapCut names (STORE = zero re-compression overhead)
      if (storyboardPlan && imagesFolder) {
        for (const scene of storyboardPlan.scenes) {
          if (!scene.imageDataUrl) continue;
          const commaIdx = scene.imageDataUrl.indexOf(",");
          if (commaIdx === -1) continue;
          const b64 = scene.imageDataUrl.slice(commaIdx + 1);
          const ext = scene.imageMimeType?.includes("jpeg")
            ? "jpg"
            : scene.imageMimeType?.includes("webp")
              ? "webp"
              : "png";
          imagesFolder.file(`${scene.fileBaseName}.${ext}`, b64, {
            base64: true,
            compression: "STORE",
          });
          addedItems++;
        }
      }

      const hasMusic = Boolean(musicSfx.music?.audioBuffer);
      const hasSfx = Boolean(musicSfx.sfx?.audioBuffer);

      // 2. Fast, lossless server-MP3 path for server-rendered long tracks (never fails or produces empty 0 KB folders!)
      let serverVoiceMp3Blob: Blob | null = null;
      if (activeServerSource) {
        if (!hasNonDefaultEdits && activeServerSource.resultMp3Url) {
          serverVoiceMp3Blob = await fetchVerifiedAudioBlob(
            activeServerSource.resultMp3Url,
            "mp3"
          );
        } else {
          const mastered = await postApiJson<{ downloadUrl: string }>(
            `/api/voice/jobs/${encodeURIComponent(activeServerSource.jobId)}/master`,
            {
              assetKind: activeServerSource.assetKind,
              format: "mp3",
              mastering,
            }
          );
          serverVoiceMp3Blob = await fetchVerifiedAudioBlob(
            mastered.downloadUrl,
            "mp3"
          );
        }
      }

      // Resolve decoded voice AudioBuffer only when needed (local clips OR multitrack mixing with music/SFX)
      let voiceBuf: AudioBuffer | null = activeVoiceBuffer;
      const needsBrowserVoiceDecode =
        !serverVoiceMp3Blob || hasMusic || hasSfx;
      if (needsBrowserVoiceDecode && !voiceBuf && activeAudioItem) {
        try {
          if (activeAudioBase64?.base64) {
            voiceBuf = await getDecodedAudioBuffer(
              activeAudioItem.id,
              activeAudioBase64.base64,
              activeAudioBase64.mimeType
            );
          } else if (serverVoiceMp3Blob) {
            const ab = await serverVoiceMp3Blob.arrayBuffer();
            voiceBuf = await decodeAudioBuffer(ab);
            decodedCacheRef.current.set(activeAudioItem.id, voiceBuf);
          } else if (activeAudioItem.audioUrl) {
            const res = await fetch(activeAudioItem.audioUrl);
            if (res.ok) {
              const ab = await res.arrayBuffer();
              voiceBuf = await decodeAudioBuffer(ab);
              decodedCacheRef.current.set(activeAudioItem.id, voiceBuf);
            }
          }
        } catch {
          // If browser OOMs decoding a huge 20m+ track for multitrack mixing, we still preserve serverVoiceMp3Blob!
          voiceBuf = null;
        }
      }

      const hasVoice = Boolean(serverVoiceMp3Blob || voiceBuf);
      let multiTrackFallbackNote = "";

      const renderStemMp3 = async (opts: {
        includeVoice: boolean;
        includeMusic: boolean;
        includeSfx: boolean;
      }) => {
        const rendered = await renderMultitrackMixBuffer({
          voiceBuffer: voiceBuf,
          voiceMastering: mastering,
          voiceCutRanges,
          voiceVolume: musicSfx.voiceVolume,
          voiceMuted: false,
          musicTrack: musicSfx.music
            ? {
                buffer: musicSfx.music.audioBuffer,
                enabled: true,
                muted: false,
                volume: musicSfx.music.volume,
                fadeInSec: musicSfx.music.fadeInSec,
                fadeOutSec: musicSfx.music.fadeOutSec,
                loop: musicSfx.music.loop,
                trimStartSec: musicSfx.music.trimStartSec,
                trimEndSec: musicSfx.music.trimEndSec,
                startOffsetSec: musicSfx.music.startOffsetSec,
              }
            : null,
          sfxTrack: musicSfx.sfx
            ? {
                buffer: musicSfx.sfx.audioBuffer,
                enabled: true,
                muted: false,
                volume: musicSfx.sfx.volume,
                fadeInSec: musicSfx.sfx.fadeInSec,
                fadeOutSec: musicSfx.sfx.fadeOutSec,
                loop: musicSfx.sfx.loop,
                trimStartSec: musicSfx.sfx.trimStartSec,
                trimEndSec: musicSfx.sfx.trimEndSec,
                startOffsetSec: musicSfx.sfx.startOffsetSec,
              }
            : null,
          duckingEnabled: musicSfx.duckingEnabled,
          duckingReductionDb: musicSfx.duckingReductionDb,
          includeVoice: opts.includeVoice,
          includeMusic: opts.includeMusic,
          includeSfx: opts.includeSfx,
          targetSampleRate: 44100,
        });
        return encodeAudioBufferToMp3Blob(rendered, 192);
      };

      if (audioFolder) {
        if (hasVoice && !hasMusic && !hasSfx && serverVoiceMp3Blob) {
          // Fast, bit-exact 192 kbps studio MP3 directly into ZIP (no browser re-encode!)
          audioFolder.file("01_mixture_ready_to_upload.mp3", serverVoiceMp3Blob, {
            compression: "STORE",
          });
          audioFolder.file("03_only_voice.mp3", serverVoiceMp3Blob, {
            compression: "STORE",
          });
          addedItems += 2;
        } else {
          if (hasVoice) {
            if (serverVoiceMp3Blob) {
              audioFolder.file("03_only_voice.mp3", serverVoiceMp3Blob, {
                compression: "STORE",
              });
              addedItems++;
            } else if (voiceBuf) {
              const voiceOnlyBlob = await renderStemMp3({
                includeVoice: true,
                includeMusic: false,
                includeSfx: false,
              });
              audioFolder.file("03_only_voice.mp3", voiceOnlyBlob, {
                compression: "STORE",
              });
              addedItems++;
            }
          }

          if (hasMusic) {
            const musicOnlyBlob = await renderStemMp3({
              includeVoice: false,
              includeMusic: true,
              includeSfx: false,
            });
            audioFolder.file("04_only_background_music.mp3", musicOnlyBlob, {
              compression: "STORE",
            });
            addedItems++;
          }

          if (hasSfx) {
            const sfxOnlyBlob = await renderStemMp3({
              includeVoice: false,
              includeMusic: false,
              includeSfx: true,
            });
            audioFolder.file("05_only_sound_effects.mp3", sfxOnlyBlob, {
              compression: "STORE",
            });
            addedItems++;
          }

          if (hasVoice && hasMusic) {
            if (voiceBuf) {
              try {
                const voiceWithMusicBlob = await renderStemMp3({
                  includeVoice: true,
                  includeMusic: true,
                  includeSfx: false,
                });
                audioFolder.file("02_voice_with_music.mp3", voiceWithMusicBlob, {
                  compression: "STORE",
                });
                addedItems++;
              } catch {
                multiTrackFallbackNote =
                  " (Voice, Music & SFX stems exported separately due to browser memory limit on long mix)";
              }
            } else {
              multiTrackFallbackNote =
                " (Voice, Music & SFX stems exported separately due to browser memory limit on long mix)";
            }
          }

          if (hasVoice || hasMusic || hasSfx) {
            if (!hasVoice || voiceBuf) {
              try {
                const fullMixBlob = await renderStemMp3({
                  includeVoice: hasVoice && Boolean(voiceBuf),
                  includeMusic: hasMusic,
                  includeSfx: hasSfx,
                });
                audioFolder.file("01_mixture_ready_to_upload.mp3", fullMixBlob, {
                  compression: "STORE",
                });
                addedItems++;
              } catch {
                if (serverVoiceMp3Blob) {
                  audioFolder.file(
                    "01_mixture_ready_to_upload.mp3",
                    serverVoiceMp3Blob,
                    { compression: "STORE" }
                  );
                  addedItems++;
                }
              }
            } else if (serverVoiceMp3Blob) {
              audioFolder.file(
                "01_mixture_ready_to_upload.mp3",
                serverVoiceMp3Blob,
                { compression: "STORE" }
              );
              addedItems++;
            }
          }
        }
      }

      // 3. Add CapCut Timeline Guide, JSON metadata, and Script
      if (docsFolder) {
        if (script.trim()) {
          docsFolder.file("story_script.txt", script.trim());
          addedItems++;
        }
        if (storyboardPlan) {
          const guideLines: string[] = [
            `BISMOYTORI STUDIO — CAPCUT / VIDEO EDITOR ASSEMBLY GUIDE`,
            `Story: ${storyboardPlan.storyTitle}`,
            `Scene Interval: ${storyboardPlan.sceneDurationSec}s | Aspect Ratio: ${storyboardPlan.aspectRatio}`,
            `Art Direction: ${storyboardPlan.artDirection}`,
            `Character Continuity: ${storyboardPlan.characterVisuals}`,
            `Color Palette: ${storyboardPlan.colorPalette}`,
            ``,
            `HOW TO ASSEMBLE IN CAPCUT:`,
            `1. Import all files from "01_images_timeline/" (they are already numbered 001, 002, 003... in exact timeline order).`,
            `2. Set default photo duration to ${storyboardPlan.sceneDurationSec}s (or match the exact timecode in each filename).`,
            `3. Drop "02_audio_tracks/01_mixture_ready_to_upload.mp3" onto the audio track (or layer individual Voice, Music, and SFX stems).`,
            ``,
          ];

          for (const s of storyboardPlan.scenes) {
            guideLines.push(
              `----------------------------------------------------------------`,
              `#${String(s.index).padStart(3, "0")} | ${s.startSec}s - ${s.endSec}s (${s.durationSec}s) | ${s.fileBaseName}.png`,
              `Narration: ${s.narrationExcerpt}`,
              `Visual: ${s.visualSummary}`,
              `Image Prompt: ${s.imagePrompt}`,
              `Google Flow / Veo Motion Prompt: ${s.veoMotionPrompt}`,
              ``
            );
          }

          docsFolder.file("capcut_storyboard_timeline.txt", guideLines.join("\n"));
          docsFolder.file(
            "storyboard_timeline.json",
            JSON.stringify(
              {
                ...storyboardPlan,
                scenes: storyboardPlan.scenes.map(
                  ({ imageDataUrl: _omit, isGenerating: _g, ...rest }) => rest
                ),
              },
              null,
              2
            )
          );
          addedItems++;
        }
      }

      if (addedItems === 0) {
        setErrorMessage(
          "Generate audio or create storyboard scenes before downloading the full bundle."
        );
        return;
      }

      const zipBlob = await zip.generateAsync({
        type: "blob",
        compression: "STORE",
      });
      if (zipBlob.size < 256) {
        throw new Error("Generated ZIP bundle was empty.");
      }
      const baseSlug = sanitizeFileSlug(
        storyboardPlan?.storyTitle || activeAudioItem?.title || projectName || "bismoytori"
      );
      const filename = `bismoytori-${baseSlug}-all-assets.zip`;
      triggerBlobDownload(zipBlob, filename);
      showNotice(
        `Downloaded master production bundle (${filename} · ${formatBytes(zipBlob.size)})${multiTrackFallbackNote}.`
      );
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error
          ? `Master ZIP export failed: ${err.message}`
          : "Could not build full production ZIP bundle."
      );
    } finally {
      setIsBundlingAll(false);
    }
  }, [
    storyboardPlan,
    activeVoiceBuffer,
    activeAudioItem,
    activeAudioBase64,
    activeServerSource,
    hasNonDefaultEdits,
    getDecodedAudioBuffer,
    mastering,
    voiceCutRanges,
    musicSfx,
    script,
    projectName,
    showNotice,
  ]);

  const handleDownloadTakeMp3 = useCallback(
    async (take: VoiceTake) => {
      setErrorMessage(null);
      setIsExportingMp3(true);
      const filename = `bismoytori-${sanitizeFileSlug(take.title)}.mp3`;
      try {
        if (take.serverJobId) {
          if (
            take.resultMp3Url &&
            (isEditingReference || take.id !== activeTakeId || !hasNonDefaultEdits)
          ) {
            const { byteLength } = await downloadUrlAsBlob(
              take.resultMp3Url,
              filename,
              "mp3"
            );
            showNotice(
              `Downloaded ${filename} (${formatBytes(byteLength)} · 192 kbps MP3).`
            );
            return;
          }
          const res = await postApiJson<{ downloadUrl: string }>(
            `/api/voice/jobs/${encodeURIComponent(take.serverJobId)}/master`,
            {
              assetKind: take.serverAssetKind || "result",
              format: "mp3",
              mastering:
                !isEditingReference && take.id === activeTakeId
                  ? mastering
                  : undefined,
            }
          );
          const { byteLength } = await downloadUrlAsBlob(
            res.downloadUrl,
            filename,
            "mp3"
          );
          showNotice(
            `Downloaded MP3 (${filename} · ${formatBytes(byteLength)}).`
          );
          return;
        }

        const decoded = await getDecodedAudioBuffer(
          take.id,
          take.audioBase64,
          take.mimeType
        );
        const settingsForTake =
          !isEditingReference && take.id === activeTakeId
            ? mastering
            : createDefaultMastering(decoded.duration);
        const rendered = await renderMasteredAudioBuffer(
          decoded,
          settingsForTake,
          44100
        );
        const mp3Blob = encodeAudioBufferToMp3Blob(rendered, 192);
        if (mp3Blob.size < 1024) {
          throw new Error("Encoded MP3 was empty.");
        }
        triggerBlobDownload(mp3Blob, filename);
        showNotice(
          `Downloaded MP3 (${filename} · ${formatBytes(mp3Blob.size)}).`
        );
      } catch (err: unknown) {
        setErrorMessage(
          err instanceof Error
            ? `MP3 export failed: ${err.message}`
            : "Could not encode MP3."
        );
      } finally {
        setIsExportingMp3(false);
      }
    },
    [
      getDecodedAudioBuffer,
      isEditingReference,
      activeTakeId,
      hasNonDefaultEdits,
      mastering,
      showNotice,
    ]
  );

  const handleSelectTake = useCallback(
    (take: VoiceTake, autoPlay = false) => {
      if (!isEditingReference && take.id === activeTakeId) {
        if (autoPlay) handleTogglePlay();
        return;
      }

      if (audioElRef.current) {
        audioElRef.current.pause();
        setIsPlaying(false);
      }
      setIsEditingReference(false);
      pendingAutoPlayRef.current = autoPlay;
      setActiveTakeId(take.id);
    },
    [isEditingReference, activeTakeId, handleTogglePlay]
  );

  const handleLoadTakeIntoEditor = useCallback(
    (take: VoiceTake) => {
      setIsEditingReference(false);
      setMode(take.mode);
      setActiveNav(
        take.mode === "dialogue"
          ? "dialogue"
          : take.mode === "changer"
            ? "changer"
            : "studio"
      );
      if (take.mode === "single") {
        if (take.sourceType === "synthesized") {
          setScript(take.fullText);
        }
        const matched =
          characters.find((c) => c.baseVoice === take.voiceName) ??
          characters[0];
        if (matched) {
          setActiveCharacterId(matched.id);
          handleUpdateCharacter(matched.id, {
            age: take.pronouncerAge || matched.age,
            style: take.style || matched.style,
          });
        }
        setModel(take.model);
        if (take.languageMode) {
          setLanguageMode(take.languageMode);
        }
      } else if (take.dialogueSnapshot) {
        setDialogueLines(
          take.dialogueSnapshot.lines.map((l) => {
            const matched =
              (l.characterId &&
                characters.find((c) => c.id === l.characterId)) ||
              characters.find(
                (c) =>
                  normalizeTagLookupKey(c.name) ===
                  normalizeTagLookupKey(l.speaker)
              );
            return {
              ...l,
              characterId: matched?.id ?? l.characterId,
            };
          })
        );
      }
      setActiveTakeId(take.id);
    },
    [characters, handleUpdateCharacter]
  );

  const handleRenameTake = useCallback(
    (id: string, newTitle: string) => {
      const clean = newTitle.trim();
      if (!clean) return;
      setTakes((prev) =>
        prev.map((t) => (t.id === id ? { ...t, title: clean } : t))
      );
      showNotice(`Renamed take to "${clean}".`);
    },
    [showNotice]
  );

  const handleDownloadTakeWav = useCallback(
    async (take: VoiceTake) => {
      setErrorMessage(null);
      setIsExportingMp3(true);
      const filename = `bismoytori-${sanitizeFileSlug(take.title)}.wav`;
      try {
        if (take.serverJobId) {
          const wavUrl = take.audioUrl.includes("/api/voice/saved/")
            ? `/api/voice/saved/${encodeURIComponent(take.serverJobId)}/result.wav`
            : take.audioUrl.endsWith(".mp3")
              ? `/api/voice/jobs/${encodeURIComponent(take.serverJobId)}/result.wav`
              : take.audioUrl;
          const { byteLength } = await downloadUrlAsBlob(
            wavUrl,
            filename,
            "wav"
          );
          showNotice(
            `Downloaded studio WAV (${filename} · ${formatBytes(byteLength)}).`
          );
          return;
        }
        if (take.audioBase64) {
          triggerWavDownload(
            take.audioBase64,
            take.mimeType || "audio/wav",
            filename.replace(/\.wav$/i, "")
          );
          showNotice(`Downloaded WAV (${filename}).`);
        }
      } catch (err: unknown) {
        setErrorMessage(
          err instanceof Error ? err.message : "Could not download take WAV."
        );
      } finally {
        setIsExportingMp3(false);
      }
    },
    [showNotice]
  );

  const handleSaveEditedBufferTake = useCallback(
    (renderedBuffer: AudioBuffer, title: string) => {
      const wav = encodeAudioBufferToWav(renderedBuffer);
      const peaks = extractPeaksFromAudioBuffer(renderedBuffer, 96);
      const now = new Date();
      const createdAt = `${String(now.getHours()).padStart(2, "0")}:${String(
        now.getMinutes()
      ).padStart(2, "0")}`;
      const newId = `cut-${Date.now()}`;
      decodedCacheRef.current.set(newId, renderedBuffer);
      const cutTake: VoiceTake = {
        id: newId,
        title: title.trim() || "Edited Audio Mix",
        scriptPreview: title.trim() || "Edited Audio Mix",
        fullText: activeTake?.fullText || title,
        sourceType: "edited",
        mode: "single",
        model,
        pronouncerAge: activeCharacter.age,
        voiceSummary: `Audio Editor · ${formatDurationHuman(renderedBuffer.duration)}`,
        voiceName: activeTake?.voiceName || activeCharacter.baseVoice,
        style: activeTake?.style || activeCharacter.style,
        audioUrl: wav.blobUrl,
        audioBase64: wav.base64,
        mimeType: "audio/wav",
        byteLength: wav.byteLength,
        durationSec: renderedBuffer.duration,
        peaks,
        createdAt,
      };
      setTakes((prev) => [cutTake, ...prev]);
      setIsEditingReference(false);
      setActiveTakeId(cutTake.id);
      setVoiceCutRanges([]);
      setMastering(createDefaultMastering(renderedBuffer.duration));
      showNotice(`Saved "${cutTake.title}" to Takes.`);
    },
    [activeTake, model, activeCharacter, showNotice]
  );

  const handleDeleteTake = useCallback(
    (id: string) => {
      const target = takesRef.current.find((t) => t.id === id);
      if (target) {
        if (target.audioUrl.startsWith("blob:")) {
          URL.revokeObjectURL(target.audioUrl);
        }
        if (
          target.serverJobId &&
          target.audioUrl.startsWith("/api/voice/saved/")
        ) {
          fetch(`/api/voice/saved/${encodeURIComponent(target.serverJobId)}`, {
            method: "DELETE",
          }).catch(() => {});
        }
        decodedCacheRef.current.delete(id);
      }

      setTakes((prev) => {
        const remaining = prev.filter((t) => t.id !== id);
        if (activeTakeId === id) {
          if (audioElRef.current) audioElRef.current.pause();
          setIsPlaying(false);
          setActiveTakeId(remaining[0]?.id ?? null);
        }
        return remaining;
      });
    },
    [activeTakeId]
  );

  // Script Undo/Redo History helpers
  const updateScriptWithHistory = useCallback(
    (nextValue: string) => {
      setScript((prev) => {
        if (prev === nextValue) return prev;
        setScriptUndoStack((stack) => [...stack.slice(-39), prev]);
        setScriptRedoStack([]);
        return nextValue;
      });
    },
    []
  );

  const handleApplyAutoXml = useCallback(() => {
    if (!autoXmlResult?.annotatedScript) return;
    // Safety net (v7): never apply an Auto XML result that changes the
    // story itself. The tagger only inserts tags inline, so the plain
    // text must be identical — if this check ever fails, refuse to apply
    // instead of scrambling the script (the v6 bug).
    const check = checkAutoXmlPreservesText(script, autoXmlResult.annotatedScript);
    if (!check.identical) {
      setErrorMessage(
        `Auto XML was NOT applied: the analysis would change the story text (${check.wordsChanged} words changed, ${check.linesLost} lines lost). Your script is untouched — try Re-Analyze, or use Undo if anything already changed.`
      );
      return;
    }
    const savedScrollTop = textareaRef.current?.scrollTop ?? 0;
    if (!scriptBaseline && script.trim()) {
      setScriptBaseline(script);
    }
    updateScriptWithHistory(autoXmlResult.annotatedScript);
    setAutoXmlOpen(false);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.scrollTop = savedScrollTop;
      }
    });
    showNotice(
      `Applied ${check.tagsAdded} Auto XML notations — 0 lines moved, 0 words changed (Ctrl+Z to undo).`
    );
  }, [autoXmlResult, script, scriptBaseline, updateScriptWithHistory, showNotice]);

  // What "Apply to Script" would do, checked live against the current
  // script — shown in the Auto XML panel before the user commits.
  const autoXmlTextCheck: AutoXmlTextCheck | null = useMemo(
    () =>
      autoXmlResult?.annotatedScript
        ? checkAutoXmlPreservesText(script, autoXmlResult.annotatedScript)
        : null,
    [autoXmlResult, script]
  );

  // Per-part character assignment (v7): each paragraph block of the script
  // can be assigned to one of the 5 characters. The assignment is stored
  // as a <Character> wrapper in the script text itself, so it is saved
  // with the project and honoured by generation (see freeEngine.ts).
  const scriptSections = useMemo(
    () => splitScriptIntoSections(script),
    [script]
  );
  const handleAssignSectionCharacter = useCallback(
    (sectionIndex: number, characterTag: string | null) => {
      const next = setSectionCharacter(script, sectionIndex, characterTag);
      if (next === script) return;
      updateScriptWithHistory(next);
      showNotice(
        characterTag
          ? `Section ${sectionIndex + 1} will be spoken by ${characterTag}.`
          : `Section ${sectionIndex + 1} is back to the default narrator.`
      );
    },
    [script, updateScriptWithHistory, showNotice]
  );

  const handleScriptUndo = useCallback(() => {
    const savedScrollTop = textareaRef.current?.scrollTop ?? 0;
    setScriptUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const previous = stack[stack.length - 1];
      setScriptRedoStack((redo) => [...redo.slice(-39), script]);
      setScript(previous);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.scrollTop = savedScrollTop;
        }
      });
      return stack.slice(0, -1);
    });
  }, [script]);

  const handleScriptRedo = useCallback(() => {
    const savedScrollTop = textareaRef.current?.scrollTop ?? 0;
    setScriptRedoStack((stack) => {
      if (stack.length === 0) return stack;
      const restored = stack[stack.length - 1];
      setScriptUndoStack((undo) => [...undo.slice(-39), script]);
      setScript(restored);
      requestAnimationFrame(() => {
        if (textareaRef.current) {
          textareaRef.current.scrollTop = savedScrollTop;
        }
      });
      return stack.slice(0, -1);
    });
  }, [script]);

  // Inline Find & Replace handlers
  const findMatchCount = useMemo(() => {
    if (!findQuery) return 0;
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const matches = script.match(new RegExp(escaped, "gi"));
    return matches ? matches.length : 0;
  }, [script, findQuery]);

  const handleFindNext = useCallback(() => {
    if (!findQuery || !textareaRef.current) return;
    const el = textareaRef.current;
    const lowerScript = script.toLowerCase();
    const lowerQuery = findQuery.toLowerCase();
    const startFrom = (el.selectionEnd ?? 0);
    let idx = lowerScript.indexOf(lowerQuery, startFrom);
    if (idx === -1) {
      idx = lowerScript.indexOf(lowerQuery, 0);
    }
    if (idx !== -1) {
      el.focus();
      el.setSelectionRange(idx, idx + findQuery.length);
    }
  }, [script, findQuery]);

  const handleReplaceOne = useCallback(() => {
    if (!findQuery) return;
    const el = textareaRef.current;
    const lowerQuery = findQuery.toLowerCase();
    if (el) {
      const start = el.selectionStart ?? 0;
      const end = el.selectionEnd ?? 0;
      if (script.slice(start, end).toLowerCase() === lowerQuery) {
        const next = `${script.slice(0, start)}${replaceQuery}${script.slice(end)}`;
        updateScriptWithHistory(next);
        requestAnimationFrame(() => {
          el.focus();
          el.setSelectionRange(start, start + replaceQuery.length);
        });
        return;
      }
    }
    const idx = script.toLowerCase().indexOf(lowerQuery);
    if (idx === -1) return;
    const next = `${script.slice(0, idx)}${replaceQuery}${script.slice(idx + findQuery.length)}`;
    updateScriptWithHistory(next);
  }, [script, findQuery, replaceQuery, updateScriptWithHistory]);

  const handleReplaceAll = useCallback(() => {
    if (!findQuery) return;
    const escaped = findQuery.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(escaped, "gi");
    const count = (script.match(regex) || []).length;
    if (count === 0) return;
    const next = script.replace(regex, replaceQuery);
    updateScriptWithHistory(next);
    showNotice(`Replaced ${count} occurrence${count === 1 ? "" : "s"}.`);
  }, [script, findQuery, replaceQuery, updateScriptWithHistory, showNotice]);

  // Project Management handlers
  const handleNewProject = useCallback(() => {
    const newId = `proj-${Date.now()}`;
    const num = savedProjects.length + 1;
    const defaults = createDefaultCharacters();
    setProjectId(newId);
    setProjectName(`Untitled Story ${num}`);
    setScript("");
    setScriptBaseline("");
    setAiPromptNotes("");
    setScriptUndoStack([]);
    setScriptRedoStack([]);
    setCharacters(defaults);
    setActiveCharacterId(defaults[0].id);
    setDialogueLines(buildInitialDialogueLines(defaults));
    setProjectMenuOpen(false);
    showNotice(`Created new project "Untitled Story ${num}".`);
  }, [savedProjects.length, showNotice]);

  const handleOpenProject = useCallback(
    (id: string) => {
      const loaded = loadProject(id);
      if (!loaded) return;
      setProjectId(loaded.id);
      setProjectName(loaded.name);
      setScript(loaded.script || "");
      setScriptBaseline(loaded.script || "");
      setAiPromptNotes(loaded.aiPromptNotes || "");
      setScriptUndoStack([]);
      setScriptRedoStack([]);
      if (loaded.languageMode) setLanguageMode(loaded.languageMode);
      if (loaded.banglaDialect) setBanglaDialect(loaded.banglaDialect);
      if (typeof loaded.autoTransliterateBanglish === "boolean") {
        setAutoTransliterateBanglish(loaded.autoTransliterateBanglish);
      }
      if (loaded.model) setModel(loaded.model);
      if (Array.isArray(loaded.characters) && loaded.characters.length > 0) {
        setCharacters(loaded.characters);
        setActiveCharacterId(loaded.activeCharacterId || loaded.characters[0].id);
      }
      if (Array.isArray(loaded.dialogueLines)) {
        setDialogueLines(loaded.dialogueLines);
      }
      if (loaded.mastering) {
        setMastering((prev) => ({ ...prev, ...loaded.mastering }));
      }
      setProjectMenuOpen(false);
      showNotice(`Opened project "${loaded.name}".`);
    },
    [showNotice]
  );

  const handleCommitProjectRename = useCallback(() => {
    const clean = projectNameDraft.trim();
    if (!clean) {
      setRenamingProject(false);
      return;
    }
    setProjectName(clean);
    renameProject(projectId, clean);
    setSavedProjects(listProjects());
    setRenamingProject(false);
    showNotice(`Renamed project to "${clean}".`);
  }, [projectId, projectNameDraft, showNotice]);

  const handleDeleteSavedProject = useCallback(
    (id: string) => {
      deleteProject(id);
      const nextList = listProjects();
      setSavedProjects(nextList);
      if (id === projectId) {
        if (nextList[0]) {
          handleOpenProject(nextList[0].id);
        } else {
          const freshId = `proj-${Date.now()}`;
          setProjectId(freshId);
          setProjectName("বিস্ময়তরী — Episode 1");
        }
      }
      showNotice("Deleted saved project.");
    },
    [projectId, handleOpenProject, showNotice]
  );

  const handleCycleDockMode = useCallback(() => {
    setDockMode((prev) =>
      prev === "expanded" ? "compact" : prev === "compact" ? "mini" : "expanded"
    );
  }, []);

  const captureEditorSelection = useCallback(() => {
    const el = textareaRef.current;
    if (!el) return;
    lastEditorSelectionRef.current = {
      start: el.selectionStart ?? 0,
      end: el.selectionEnd ?? 0,
      scrollTop: el.scrollTop,
    };
  }, []);

  const restoreEditorCursorWithoutScroll = useCallback(
    (cursorPos: number, savedScrollTop: number) => {
      lastEditorSelectionRef.current = {
        start: cursorPos,
        end: cursorPos,
        scrollTop: savedScrollTop,
      };
      requestAnimationFrame(() => {
        const node = textareaRef.current;
        if (!node) return;
        node.scrollTop = savedScrollTop;
        node.focus({ preventScroll: true });
        node.setSelectionRange(cursorPos, cursorPos);
        node.scrollTop = savedScrollTop;
        requestAnimationFrame(() => {
          if (textareaRef.current) {
            textareaRef.current.scrollTop = savedScrollTop;
          }
        });
      });
    },
    []
  );

  const handleInsertCue = useCallback(
    (token: string) => {
      const el = textareaRef.current;
      if (!el) {
        updateScriptWithHistory(`${script.trimEnd()}${token}`);
        return;
      }
      const isFocused = document.activeElement === el;
      const saved = lastEditorSelectionRef.current;
      const rawStart = isFocused
        ? (el.selectionStart ?? script.length)
        : (saved?.start ?? el.selectionStart ?? script.length);
      const rawEnd = isFocused
        ? (el.selectionEnd ?? script.length)
        : (saved?.end ?? el.selectionEnd ?? rawStart);
      const start = Math.max(0, Math.min(script.length, rawStart));
      const end = Math.max(start, Math.min(script.length, rawEnd));
      const savedScrollTop = el.scrollTop || saved?.scrollTop || 0;

      const next = `${script.slice(0, start)}${token}${script.slice(end)}`;
      updateScriptWithHistory(next);
      restoreEditorCursorWithoutScroll(start + token.length, savedScrollTop);
    },
    [script, updateScriptWithHistory, restoreEditorCursorWithoutScroll]
  );

  const handleWrapXmlTag = useCallback(
    (tagName: string) => {
      const cleanTag = tagName.trim();
      if (!cleanTag) return;
      const el = textareaRef.current;
      const openTag = `<${cleanTag}>`;
      const closeTag = `</${cleanTag}>`;
      if (!el) {
        updateScriptWithHistory(
          `${script}${script.endsWith("\n") || !script ? "" : "\n"}${openTag}${closeTag}`
        );
        return;
      }
      const isFocused = document.activeElement === el;
      const saved = lastEditorSelectionRef.current;
      const rawStart = isFocused
        ? (el.selectionStart ?? script.length)
        : (saved?.start ?? el.selectionStart ?? script.length);
      const rawEnd = isFocused
        ? (el.selectionEnd ?? script.length)
        : (saved?.end ?? el.selectionEnd ?? rawStart);
      const start = Math.max(0, Math.min(script.length, rawStart));
      const end = Math.max(start, Math.min(script.length, rawEnd));
      const savedScrollTop = el.scrollTop || saved?.scrollTop || 0;

      const selected = script.slice(start, end);
      const insertion = `${openTag}${selected}${closeTag}`;
      const next = `${script.slice(0, start)}${insertion}${script.slice(end)}`;
      updateScriptWithHistory(next);
      const cursorPos = selected
        ? start + insertion.length
        : start + openTag.length;
      restoreEditorCursorWithoutScroll(cursorPos, savedScrollTop);
    },
    [script, updateScriptWithHistory, restoreEditorCursorWithoutScroll]
  );

  const handleInsertEmotionTag = useCallback(
    (tag: EmotionTagName) => {
      handleWrapXmlTag(tag);
    },
    [handleWrapXmlTag]
  );

  const handleInsertDeliveryTag = useCallback(
    (tag: VoiceDeliveryTagName) => {
      handleWrapXmlTag(tag);
    },
    [handleWrapXmlTag]
  );

  const handleInsertCharacterTag = useCallback(
    (charName: string) => {
      const cleanName = charName.trim();
      if (!cleanName) return;
      if (activeNav !== "studio") setActiveNav("studio");
      if (mode !== "single") setMode("single");
      handleWrapXmlTag(cleanName);
    },
    [activeNav, mode, handleWrapXmlTag]
  );

  const handleSelectPreset = useCallback(
    (preset: ScriptPreset) => {
      updateScriptWithHistory(preset.script);
      setScriptBaseline(preset.script);
      setLanguageMode(preset.languageMode);
      setBanglaDialect(preset.banglaDialect);
      setLastSpokenBangla(null);
      const matched =
        characters.find((c) => c.defaultVoiceKey === preset.voiceName) ??
        characters.find((c) => c.baseVoice === preset.voiceName);
      if (matched) {
        setActiveCharacterId(matched.id);
      }
    },
    [characters, updateScriptWithHistory]
  );

  const handleStripAllTags = useCallback(() => {
    if (!script.trim()) return;
    const stripped = script
      .replace(/<\/?[^<>\n]{1,48}>/g, " ")
      .replace(/\|[a-z]+\|/gi, " ")
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\n[ \t]+/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    updateScriptWithHistory(stripped);
    showNotice("Removed all script tags while keeping spoken text.");
  }, [script, updateScriptWithHistory, showNotice]);

  const handleUpdateLine = (id: string, patch: Partial<DialogueLine>) => {
    setDialogueLines((prev) =>
      prev.map((line) => (line.id === id ? { ...line, ...patch } : line))
    );
  };

  const handleAddLine = () => {
    const lastLine = dialogueLines[dialogueLines.length - 1];
    const lastIdx = lastLine
      ? characters.findIndex(
          (c) =>
            c.id === lastLine.characterId ||
            normalizeTagLookupKey(c.name) ===
              normalizeTagLookupKey(lastLine.speaker)
        )
      : -1;
    const nextChar =
      characters[(lastIdx + 1) % characters.length] ?? characters[0];
    setDialogueLines((prev) => [
      ...prev,
      {
        id: `line-${Date.now()}`,
        characterId: nextChar.id,
        speaker: nextChar.name,
        text: "",
      },
    ]);
  };

  const handleRemoveLine = (id: string) => {
    setDialogueLines((prev) => prev.filter((l) => l.id !== id));
  };

  const handleResetDialogue = () => {
    setDialogueLines(buildInitialDialogueLines(characters));
  };

  const handleNavSwitch = (section: NavSection) => {
    setActiveNav(section);
    if (section === "studio") setMode("single");
    else if (section === "dialogue") setMode("dialogue");
    else if (section === "changer") setMode("changer");
  };

  const handleDownloadScriptTxt = () => {
    const textToSave =
      activeTake?.transcript ||
      activeJob?.transcript ||
      script.trim();
    if (!textToSave) return;
    const blob = new Blob([textToSave], { type: "text/plain;charset=utf-8" });
    triggerBlobDownload(blob, "bismoytori-script.txt");
    setSettingsOpen(false);
  };

  // Script statistics & estimated narration duration (~135 wpm adjusted by speed)
  const wordCount = useMemo(() => {
    const cleaned = script.replace(/<\/?[^<>\n]{1,48}>/g, " ").trim();
    return cleaned ? cleaned.split(/\s+/).length : 0;
  }, [script]);

  const scriptTagCount = useMemo(() => {
    SCRIPT_TAG_COUNT_REGEX.lastIndex = 0;
    const matches = script.match(SCRIPT_TAG_COUNT_REGEX);
    return matches ? matches.length : 0;
  }, [script]);

  const storyboardImageCount = useMemo(
    () =>
      storyboardPlan
        ? storyboardPlan.scenes.filter((s) => Boolean(s.imageDataUrl)).length
        : 0,
    [storyboardPlan]
  );

  const hasMusicOrSfx = Boolean(
    (musicSfx.music && musicSfx.music.enabled) ||
      (musicSfx.sfx && musicSfx.sfx.enabled)
  );

  const detectedCastCharacters = useMemo(() => {
    if (!script.trim()) return [];
    const tagTokens = Array.from(
      script.matchAll(/(?:<\/?([^/<>\n]{1,40})>|\[([^\[\]\n]{1,40})\])/g)
    ).map((m) => normalizeTagLookupKey(m[1] || m[2] || ""));
    if (tagTokens.length === 0) return [];
    const tokenSet = new Set(tagTokens);
    return characters.filter(
      (c) =>
        tokenSet.has(normalizeTagLookupKey(c.name)) ||
        (Boolean(c.banglaName) &&
          tokenSet.has(normalizeTagLookupKey(c.banglaName)))
    );
  }, [script, characters]);

  const storyCastAnalysis = useMemo(
    () => analyzeStoryCast(script, characters, activeCharacter, model),
    [script, characters, activeCharacter, model]
  );

  const storyCharacterIds = useMemo(() => {
    const ids = new Set<string>();
    for (const entry of storyCastAnalysis.entries) {
      if (entry.matchedCharacter) {
        ids.add(entry.matchedCharacter.id);
      }
    }
    return ids;
  }, [storyCastAnalysis]);

  const activeScriptPreset = useMemo(
    () => SCRIPT_PRESETS.find((p) => p.script.trim() === script.trim()) ?? null,
    [script]
  );

  const scriptFontClass =
    preferences.scriptFontSize === "sm"
      ? "text-[15px] leading-relaxed"
      : preferences.scriptFontSize === "lg"
        ? "text-xl leading-loose"
        : "text-[17px] leading-[1.8]";

  const isMatchStale = Boolean(
    matchReport && matchReport.evaluatedFingerprint !== currentMasterFingerprint
  );

  // API Credit Protection — ask user confirmation before spending any API call
  const requestApiConfirmation = useCallback(
    (action: PendingApiAction) => {
      if (!confirmBeforeApiCall) {
        void action.onConfirm();
        return;
      }
      setPendingApiAction(action);
    },
    [confirmBeforeApiCall]
  );

  // -------------------------------------------------------------------------
  // FREE MODE — on-device generation (no API key, no credits, no cloud calls)
  // -------------------------------------------------------------------------

  const handleLoadFreeVoice = useCallback(async () => {
    setErrorMessage(null);
    try {
      if (model === "local-kokoro-en") {
        setFreeVoiceStatus("Loading Kokoro English voice (~92 MB, first time only)…");
        await loadKokoroEnglish((pct, status) => {
          setFreeVoiceProgress(pct);
          setFreeVoiceStatus(status);
        });
      } else if (model === "local-indic-ben") {
        // Default (v2): Indic Tiny Bengali.
        const { loadIndicTinyBengali } = await import("./utils/indicTiny");
        await loadIndicTinyBengali((pct, status) => {
          setFreeVoiceProgress(pct);
          setFreeVoiceStatus(status);
        });
      } else if (model === "local-speech") {
        speakPreviewWebSpeech(script.slice(0, 400), { rate: 1 });
        setFreeVoiceStatus("Device-voice preview playing (cannot be exported).");
        setFreeVoiceReady(true);
        return;
      } else {
        // Fallback: Bengali MMS.
        await loadMmsBengali((pct, status) => {
          setFreeVoiceProgress(pct);
          setFreeVoiceStatus(status);
        });
      }
      setFreeVoiceReady(true);
      setFreeVoiceStatus("Free voice ready — cached in this browser for offline use.");
      showNotice("Free voice loaded. You can now generate the full audiobook with no API calls.");
    } catch (err: unknown) {
      setFreeVoiceReady(false);
      setErrorMessage(err instanceof Error ? err.message : "Could not load the free voice.");
    }
  }, [model, script, showNotice]);

  /** Build a VoiceTake from free-engine audio. The narrator is always the
   *  selected character — this is what fixes the take/player/export
   *  voice-identity mismatch (bug 1) for every new take. */
  const createFreeTake = useCallback(
    async (
      audio: Float32Array<ArrayBuffer>,
      sampleRate: number,
      fullText: string,
      engineId: FreeEngineId,
      durationSec: number
    ): Promise<VoiceTake> => {
      const ctx = new OfflineAudioContext(1, Math.max(64, audio.length), sampleRate);
      const buffer = ctx.createBuffer(1, audio.length, sampleRate);
      buffer.copyToChannel(audio, 0);
      // Mature preset: Deep Cinematic EQ + gentle mastering on the joined audio.
      const masteringForTake: MasteringSettings = freeMature
        ? {
            ...mastering,
            playbackSpeed: 0.95,
            eqPresetId: "mature-cinematic",
            eqBands: [4, 4.5, 2, -1.5, 1, 0],
            gainDb: 1.5,
            fadeInSec: 0.8,
            fadeOutSec: 0.8,
            pitchSemitones:
              activeCharacter.baseVoice === "Charon" || activeCharacter.baseVoice === "Fenrir"
                ? -1.5
                : 0,
          }
        : mastering;
      const mastered = await renderMasteredAudioBuffer(buffer, masteringForTake, 44100);
      const wav = encodeAudioBufferToWav(mastered);
      const peaks = extractPeaksFromAudioBuffer(mastered, 96);
      const now = new Date();
      const createdAt = `${String(now.getHours()).padStart(2, "0")}:${String(
        now.getMinutes()
      ).padStart(2, "0")}`;
      const narratorLabel = activeCharacter.banglaName
        ? `${activeCharacter.name} (${activeCharacter.banglaName})`
        : activeCharacter.name;
      const title = `${narratorLabel} — ${projectName.trim() || "Bismoytori"}`;
      return {
        id: `free-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title,
        scriptPreview: fullText.replace(/\s+/g, " ").slice(0, 200),
        fullText,
        sourceType: "synthesized",
        mode: "single",
        model: engineId as TtsModel,
        pronouncerAge: activeCharacter.age,
        languageMode,
        voiceSummary: `${narratorLabel} · Free Engine (${engineId}) · ${formatDurationHuman(Math.round(durationSec))}`,
        voiceName: activeCharacter.baseVoice,
        style: activeCharacter.style,
        audioUrl: wav.blobUrl,
        audioBase64: wav.base64,
        mimeType: "audio/wav",
        byteLength: wav.byteLength,
        durationSec,
        peaks,
        createdAt,
        masteringSnapshot: masteringForTake,
      };
    },
    [activeCharacter, freeMature, languageMode, mastering, projectName]
  );

  const handleGenerateFree = useCallback(async () => {
    const text = script.trim();
    if (!text) {
      setErrorMessage("Enter a word or script to generate a voice clip.");
      return;
    }
    if (model === "local-speech") {
      setErrorMessage(
        "Device-voice preview cannot be exported. Load the free Bengali (Indic Tiny) voice to generate an audiobook file."
      );
      return;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      setIsPlaying(false);
    }
    setErrorMessage(null);
    setIsGenerating(true);
    const jobId = `free-${Date.now()}`;
    const controller = createFreeJobController();
    freeControllerRef.current = controller;
    try {
      const result = await synthesizeLongFree({
        jobId,
        text,
        engine: model as FreeEngineId,
        characterVoice: activeCharacter.baseVoice,
        mature: freeMature,
        resume: false,
        onProgress: (p) => setFreeJob(p),
        controller,
      });
      const take = await createFreeTake(result.audio, result.sampleRate, text, model as FreeEngineId, result.durationSec);
      decodedCacheRef.current.set(take.id, await (async () => {
        const ab = await (await fetch(take.audioUrl)).arrayBuffer();
        return decodeAudioBuffer(ab);
      })());
      setTakes((prev) => [take, ...prev]);
      setActiveTakeId(take.id);
      setFreeHasSavedChunks(false);
      await clearFreeJobChunks(jobId);
      // v7: name the cast actually used — with per-part assignment, the
      // audio may have several voices; each one is the same fixed voice
      // artist throughout (see CHARACTER_LOCAL_VOICES).
      const castNames = result.voicesUsed
        .map((v) => characters.find((c) => c.baseVoice === v)?.name ?? v)
        .filter((n, i, a) => a.indexOf(n) === i);
      showNotice(
        castNames.length > 1
          ? `Free audiobook ready: mixed cast ${castNames.join(", ")} · ${formatDurationHuman(Math.round(result.durationSec))} · ${result.chunks} chunks · 0 API calls.`
          : `Free audiobook ready: ${activeCharacter.name} · ${formatDurationHuman(Math.round(result.durationSec))} · ${result.chunks} chunks · 0 API calls.`
      );
    } catch (err: unknown) {
      if (err instanceof Error && /cancelled/i.test(err.message)) {
        setFreeHasSavedChunks(true);
        showNotice("Generation paused/cancelled — finished chunks are saved. Use “Resume saved chunks” to continue.");
      } else {
        setErrorMessage(err instanceof Error ? err.message : "Free generation failed.");
      }
    } finally {
      setIsGenerating(false);
      freeControllerRef.current = null;
    }
  }, [
    script, model, activeCharacter, characters, freeMature, showNotice, createFreeTake,
  ]);

  const handleResumeFree = useCallback(async () => {
    // Resume the most recent free job from its saved IndexedDB chunks.
    const text = script.trim();
    if (!text) return;
    setErrorMessage(null);
    setIsGenerating(true);
    const jobId = `free-${Date.now()}`;
    const controller = createFreeJobController();
    freeControllerRef.current = controller;
    try {
      const result = await synthesizeLongFree({
        jobId,
        text,
        engine: model as FreeEngineId,
        characterVoice: activeCharacter.baseVoice,
        mature: freeMature,
        resume: true,
        onProgress: (p) => setFreeJob(p),
        controller,
      });
      const take = await createFreeTake(result.audio, result.sampleRate, text, model as FreeEngineId, result.durationSec);
      setTakes((prev) => [take, ...prev]);
      setActiveTakeId(take.id);
      setFreeHasSavedChunks(false);
      showNotice(`Resumed free audiobook ready: ${formatDurationHuman(Math.round(result.durationSec))} · 0 API calls.`);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : "Resume failed.");
    } finally {
      setIsGenerating(false);
      freeControllerRef.current = null;
    }
  }, [script, model, activeCharacter, freeMature, showNotice, createFreeTake]);

  const handlePauseResumeFree = useCallback(() => {
    const c = freeControllerRef.current;
    if (!c) return;
    if (freeJob?.status === "paused") {
      c.resume();
      setFreeJob((p) => (p ? { ...p, status: "running", phase: "Resuming…" } : p));
    } else {
      c.pause();
      setFreeJob((p) => (p ? { ...p, status: "paused", phase: "Paused — finished chunks are saved." } : p));
    }
  }, [freeJob?.status]);

  const handleCancelFree = useCallback(() => {
    freeControllerRef.current?.cancel();
  }, []);

  const handleLoadLocalLlm = useCallback(
    async (modelId: string) => {
      setErrorMessage(null);
      try {
        await loadLocalLlm(modelId, (pct, status) => {
          setFreeLlmProgress(pct);
          setFreeLlmStatus(status);
        });
        setFreeLlmReady(true);
        setFreeLlmStatus("Local LLM ready — story analysis now runs on-device.");
      } catch (err: unknown) {
        setErrorMessage(err instanceof Error ? err.message : "Could not load the local LLM.");
      }
    },
    []
  );



  const requestGenerateSingle = useCallback(() => {
    if (!script.trim()) {
      setErrorMessage("Enter a word or script to generate a voice clip.");
      return;
    }
    // FREE MODE: local engines cost no API calls, so they skip the credit
    // confirmation modal entirely and go straight to chunked generation.
    if (isFreeLocalModel(model)) {
      void handleGenerateFree();
      return;
    }
    const calls = Math.max(1, storyCastAnalysis.estimatedApiCalls || 1);
    requestApiConfirmation({
      title: "Generate Voice Audio",
      description: `Synthesize your current script (${wordCount.toLocaleString()} spoken words) using ${activeCharacter.name}${detectedCastCharacters.length > 1 ? ` + ${detectedCastCharacters.length - 1} more cast` : ""} in 800-word Max Economy chunks.`,
      creditPool: "voice-tts",
      modelName: model,
      estimatedCalls: calls,
      callUnit: calls === 1 ? "TTS call" : "TTS calls",
      onConfirm: () => synthesizeVoice({ mode: "single" }),
    });
  }, [
    script,
    storyCastAnalysis.estimatedApiCalls,
    wordCount,
    activeCharacter.name,
    detectedCastCharacters.length,
    model,
    handleGenerateFree,
    requestApiConfirmation,
    synthesizeVoice,
  ]);

  const requestGenerateDialogue = useCallback(() => {
    const activeLines = dialogueLines.filter((l) => l.text.trim().length > 0);
    if (activeLines.length === 0) {
      setErrorMessage(
        "Add at least one spoken line before generating a dialogue take."
      );
      return;
    }
    const totalDialogueWords = activeLines.reduce(
      (acc, l) => acc + countSpokenWords(l.text),
      0
    );
    const estCalls = Math.max(
      1,
      Math.ceil(totalDialogueWords / MAX_ECONOMY_WORDS)
    );
    requestApiConfirmation({
      title: "Generate Multi-Character Dialogue",
      description: `Synthesize ${activeLines.length} dialogue lines (${totalDialogueWords.toLocaleString()} words) using your assigned character voices.`,
      creditPool: "voice-tts",
      modelName: model,
      estimatedCalls: estCalls,
      callUnit: estCalls === 1 ? "TTS call" : "TTS calls",
      onConfirm: () => synthesizeVoice({ mode: "dialogue" }),
    });
  }, [dialogueLines, model, requestApiConfirmation, synthesizeVoice]);

  const requestAuditionCharacter = useCallback(
    (char: StudioCharacter) => {
      requestApiConfirmation({
        title: `Audition ${char.name}`,
        description: `Generate a short voice preview for ${char.name} (${char.age}y · ${char.baseVoice}).`,
        creditPool: "voice-tts",
        modelName: model,
        estimatedCalls: 1,
        callUnit: "TTS call",
        onConfirm: () => handleAuditionCharacter(char),
      });
    },
    [model, requestApiConfirmation, handleAuditionCharacter]
  );

  const requestStartVoiceChange = useCallback(() => {
    if (!uploadedChangerAudio) {
      setErrorMessage("Upload an audio file first to change its voice.");
      return;
    }
    if (voiceChangeMode === "ai-revoice") {
      const estChunks = Math.max(
        1,
        Math.ceil((uploadedChangerAudio.durationSec || 30) / 180)
      );
      const totalCalls = estChunks + 1;
      requestApiConfirmation({
        title: "AI Revoice Voice Changer",
        description: `Transcribe "${uploadedChangerAudio.fileName}" and re-voice it as ${activeCharacter.name}. This uses your Voice Generation TTS quota.`,
        creditPool: "voice-tts",
        modelName: model,
        estimatedCalls: totalCalls,
        callUnit: "API calls",
        onConfirm: () => handleStartVoiceChange(),
      });
      return;
    }
    void handleStartVoiceChange();
  }, [
    uploadedChangerAudio,
    voiceChangeMode,
    activeCharacter.name,
    model,
    requestApiConfirmation,
    handleStartVoiceChange,
  ]);

  const requestRunAutoXml = useCallback(() => {
    if (!script.trim()) {
      setErrorMessage("Write or paste your story script before running Auto XML.");
      return;
    }
    requestApiConfirmation({
      title: "Auto XML Literary Director",
      description:
        "Analyze your story and suggest Emotion, Vocal Cue, Voice Delivery, and <=2s Pause tags inline inside sentences (your text, line order and wording stay exactly the same; character tags untouched). Does NOT spend Voice TTS quota.",
      creditPool: "text-ai",
      modelName: "gemini-4-hydrogen",
      estimatedCalls: 1,
      callUnit: "text call",
      onConfirm: () => handleRunAutoXml(),
    });
  }, [script, requestApiConfirmation, handleRunAutoXml]);

  const requestPrepareBanglaScript = useCallback(() => {
    if (!script.trim()) {
      setErrorMessage("Enter Bangla or Banglish text to convert and polish.");
      return;
    }
    const chunks = Math.max(1, Math.ceil(script.trim().length / 3000));
    requestApiConfirmation({
      title: "Convert / Polish বাংলা",
      description:
        "Convert Banglish or polish punctuation into natural Shuddho Bangla. Uses separate Text AI quota (0 Voice TTS credits).",
      creditPool: "text-ai",
      modelName: "gemini-3.1-flash-lite",
      estimatedCalls: chunks,
      callUnit: chunks === 1 ? "text call" : "text calls",
      onConfirm: () => handlePrepareBanglaScript(),
    });
  }, [script, requestApiConfirmation, handlePrepareBanglaScript]);

  const requestCreateStoryboardPlan = useCallback(() => {
    if (!script.trim()) {
      setErrorMessage("Paste or write your story in Voice Studio first.");
      return;
    }
    requestApiConfirmation({
      title: "Create Storyboard Timeline Plan",
      description: `Break your story into sequential ${storyboardSceneDuration}s visual prompts ready for CapCut / Google Flow / Veo. Uses separate Text AI quota (0 Voice TTS credits).`,
      creditPool: "text-ai",
      modelName: "gemini-4-hydrogen",
      estimatedCalls: 1,
      callUnit: "text call",
      onConfirm: () => handleCreateStoryboardPlan(),
    });
  }, [
    script,
    storyboardSceneDuration,
    requestApiConfirmation,
    handleCreateStoryboardPlan,
  ]);

  const requestGenerateSceneImage = useCallback(
    (sceneId: string) => {
      const target = storyboardPlan?.scenes.find((s) => s.id === sceneId);
      requestApiConfirmation({
        title: `Generate Scene ${target ? String(target.index).padStart(3, "0") : "Image"}`,
        description: `Generate 1 visual frame${target ? ` (${target.startSec}s–${target.endSec}s)` : ""} for your picture storyboard. Uses separate Image AI quota (0 Voice TTS credits).`,
        creditPool: "image-ai",
        modelName: storyboardImageModel,
        estimatedCalls: 1,
        callUnit: "image call",
        onConfirm: () => handleGenerateSceneImage(sceneId),
      });
    },
    [
      storyboardPlan,
      storyboardImageModel,
      requestApiConfirmation,
      handleGenerateSceneImage,
    ]
  );

  const requestGenerateAllSceneImages = useCallback(() => {
    if (!storyboardPlan || storyboardPlan.scenes.length === 0) return;
    const remaining = storyboardPlan.scenes.filter((s) => !s.imageDataUrl);
    const count =
      remaining.length > 0 ? remaining.length : storyboardPlan.scenes.length;
    requestApiConfirmation({
      title: `Generate ${count} Storyboard Images`,
      description: `Generate ${count} sequential scene images for your picture story. Uses separate Image AI quota (0 Voice TTS credits). You can stop the batch anytime.`,
      creditPool: "image-ai",
      modelName: storyboardImageModel,
      estimatedCalls: count,
      callUnit: count === 1 ? "image call" : "image calls",
      onConfirm: () => handleGenerateAllSceneImages(),
    });
  }, [
    storyboardPlan,
    storyboardImageModel,
    requestApiConfirmation,
    handleGenerateAllSceneImages,
  ]);

  const requestAnalyzeReference = useCallback(() => {
    if (!referenceSample) return;
    requestApiConfirmation({
      title: "Analyze Reference Voice",
      description: `Analyze "${referenceSample.name}" to extract vocal age, timber, depth, and EQ profile. Uses separate Text/Audio AI quota (0 Voice TTS credits).`,
      creditPool: "text-ai",
      modelName: "gemini-4-hydrogen",
      estimatedCalls: 1,
      callUnit: "analysis call",
      onConfirm: () => handleAnalyzeReference(),
    });
  }, [referenceSample, requestApiConfirmation, handleAnalyzeReference]);

  const requestCheckMatch = useCallback(() => {
    if (!referenceSample || !activeAudioItem) return;
    requestApiConfirmation({
      title: "Check Voice Similarity Match",
      description:
        "Compare your generated audio against the reference voice sample for similarity score & EQ tuning. Uses separate Text/Audio AI quota (0 Voice TTS credits).",
      creditPool: "text-ai",
      modelName: "gemini-4-hydrogen",
      estimatedCalls: 1,
      callUnit: "analysis call",
      onConfirm: () => handleCheckMatch(),
    });
  }, [referenceSample, activeAudioItem, requestApiConfirmation, handleCheckMatch]);

  // Global Keyboard Shortcuts: Ctrl+Enter generate (with API confirm), Ctrl+F find/replace, Space play/pause
  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        if (pendingApiAction) return;
        if (activeNav === "studio" && !isGenerating) {
          e.preventDefault();
          requestGenerateSingle();
        } else if (activeNav === "dialogue" && !isGenerating) {
          e.preventDefault();
          requestGenerateDialogue();
        }
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        if (activeNav === "studio") {
          e.preventDefault();
          setFindBarOpen(true);
          requestAnimationFrame(() => findInputRef.current?.focus());
        }
        return;
      }

      // Ctrl/Cmd+E — Engine & voices drawer. Ctrl/Cmd+S — Export Studio.
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "e") {
        e.preventDefault();
        setEngineDrawerTab("engine");
        setEngineDrawerOpen((v) => !v);
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        setExportModalOpen(true);
        return;
      }

      if (e.code === "Space" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        const isEditable =
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          Boolean((e.target as HTMLElement | null)?.isContentEditable);
        if (!isEditable && activeAudioItem) {
          e.preventDefault();
          handleTogglePlay();
        }
      }
    };
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, [
    activeNav,
    isGenerating,
    pendingApiAction,
    requestGenerateSingle,
    requestGenerateDialogue,
    activeAudioItem,
    handleTogglePlay,
  ]);

  const leftInspectorNode = (
    <LeftInspector
      activeNav={activeNav}
      characters={characters}
      activeCharacter={activeCharacter}
      storyCharacterIds={storyCharacterIds}
      model={model}
      languageMode={languageMode}
      banglaDialect={banglaDialect}
      autoTransliterateBanglish={autoTransliterateBanglish}
      isBusy={isGenerating}
      auditioningCharId={auditioningCharId}
      voiceChangeMode={voiceChangeMode}
      applyMasteringInChanger={applyMasteringInChanger}
      onVoiceChangeModeSelect={setVoiceChangeMode}
      onToggleApplyMasteringInChanger={setApplyMasteringInChanger}
      onSelectCharacter={handleSelectCharacter}
      onAddCharacter={handleAddCharacter}
      onEditCharacter={(id) => setEditingCharacterId(id)}
      onUpdateCharacter={handleUpdateCharacter}
      onResetCharacter={handleResetCharacter}
      onResetAllCharacters={handleResetAllCharacters}
      onAuditionCharacter={requestAuditionCharacter}
      onInsertCharacterTag={handleInsertCharacterTag}
      onResetDialogue={handleResetDialogue}
      onModelChange={setModel}
      onLanguageModeChange={setLanguageMode}
      onBanglaDialectChange={setBanglaDialect}
      onAutoTransliterateChange={setAutoTransliterateBanglish}
    />
  );

  const rightDrawerContent = (
    <div className="h-full flex flex-col">
      {/* 4 Clean Top Tabs: Mastering, Reference, Music & SFX, Takes */}
      <div
        role="tablist"
        aria-label="Studio drawer tabs"
        className="h-11 shrink-0 grid grid-cols-4 border-b border-[#1E2330] bg-[#10131A]"
      >
        {(
          [
            { id: "mastering", label: "Mastering" },
            { id: "reference", label: "Reference" },
            {
              id: "music",
              label: hasMusicOrSfx ? "Music •" : "Music",
            },
            {
              id: "takes",
              label: takes.length > 0 ? `Takes (${takes.length})` : "Takes",
            },
          ] as const
        ).map((tab) => {
          const active = rightTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setRightTab(tab.id)}
              className={`relative text-[11px] font-medium transition-colors whitespace-nowrap px-1.5 ${
                active
                  ? "text-[#F0AD54] bg-[#151924]"
                  : "text-[#8A93A5] hover:text-[#D5DBE5]"
              }`}
            >
              {tab.label}
              {active && (
                <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[#E59A3C]" />
              )}
            </button>
          );
        })}
      </div>

      {/* Scrollable Tab Body */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-scroll">
        {rightTab === "mastering" && (
          <MasteringConsole
            mastering={mastering}
            durationSec={activeAudioItem?.durationSec ?? 0}
            hasAudio={Boolean(activeAudioItem)}
            isEditingProvided={isEditingReference}
            onChange={handleMasteringChange}
            onNormalizeGain={() => void handleNormalizeGain()}
            onResetAll={handleResetMastering}
          />
        )}

        {rightTab === "reference" && (
          <ReferenceMatcherPanel
            referenceSample={referenceSample}
            isEditingReference={isEditingReference}
            isAnalyzingReference={isAnalyzingReference}
            isComparingMatch={isComparingMatch}
            matchReport={matchReport}
            isMatchStale={isMatchStale}
            hasActiveAudio={Boolean(activeAudioItem)}
            onSetReferenceSample={handleSetReferenceSample}
            onEditReferenceAudio={handleEditReferenceAudio}
            onAnalyzeReference={requestAnalyzeReference}
            onCheckMatch={requestCheckMatch}
            onApplyMatchTips={handleApplyMatchTips}
            onError={setErrorMessage}
          />
        )}

        {rightTab === "music" && (
          <MusicSfxPanel
            state={musicSfx}
            onChange={setMusicSfx}
            onOpenExportModal={() => setExportModalOpen(true)}
            hasVoiceAudio={Boolean(activeAudioItem)}
          />
        )}

        {rightTab === "takes" && (
          <TakeArchive
            takes={takes}
            activeTakeId={isEditingReference ? null : activeTakeId}
            isPlaying={isPlaying}
            onSelectTake={handleSelectTake}
            onLoadIntoEditor={handleLoadTakeIntoEditor}
            onDownloadTakeMp3={(take) => void handleDownloadTakeMp3(take)}
            onDownloadTakeWav={(take) => void handleDownloadTakeWav(take)}
            onRenameTake={handleRenameTake}
            onDeleteTake={handleDeleteTake}
            onQuickRender={requestGenerateSingle}
          />
        )}
      </div>
    </div>
  );

  // LOGIN GATE: nothing in the studio — no UI, no music, no generation
  // controls, no Gemini options — renders until the owner is signed in.
  // (All hooks are above this point, so these early returns are safe.)
  if (!authReady) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-[#0C0E12] text-[#94A3B8] text-[13px]">
        Loading Bismoytori Voice Studio…
      </div>
    );
  }
  if (!authEmail) {
    return <LoginGate onSignedIn={(email) => setAuthEmail(email)} />;
  }

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0C0E12] text-[#F4F5F7]">
      {/* 1. FIXED TOP HEADER (Fully responsive across mobile / tablet / laptop / desktop — zero clipping) */}
      <header className="h-12 sm:h-14 shrink-0 bg-[#10131A] border-b border-[#1E2330] px-2.5 sm:px-4 flex items-center justify-between gap-2 z-40">
        {/* Left: Panel Toggle + Bismoytori Brand Logo + Progressive Project/Template Selectors */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0">
          <button
            type="button"
            onClick={() => setLeftPanelOpen((v) => !v)}
            title={leftPanelOpen ? "Collapse Left Inspector" : "Expand Left Inspector"}
            aria-label="Toggle voice inspector panel"
            className={`hidden lg:inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors shrink-0 ${
              leftPanelOpen
                ? "border-[#252B3B] bg-[#161A24] text-[#D0D5DF] hover:text-[#F4F5F7]"
                : "border-[#E59A3C]/50 bg-[#E59A3C]/10 text-[#F0AD54]"
            }`}
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setMobileLeftOpen(true)}
            aria-label="Open voice inspector drawer"
            className="lg:hidden inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#252B3B] bg-[#161A24] text-[#D0D5DF] shrink-0"
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 select-none shrink-0">
            <div className="h-7 w-7 rounded-md bg-[#E59A3C] text-[#0C0E12] font-bold text-sm flex items-center justify-center shrink-0">
              বি
            </div>
            <span className="font-semibold text-[14px] sm:text-[15px] tracking-tight text-[#F4F5F7]">
              Bismoytori
            </span>
          </div>

          {/* Compact Project Switcher (xl+ in header; also available in Settings on smaller screens) */}
          <div className="relative hidden xl:block" ref={projectMenuRef}>
            <button
              type="button"
              onClick={() => setProjectMenuOpen((v) => !v)}
              title="Manage studio projects (auto-saved locally)"
              className={`h-7 max-w-[165px] px-2 inline-flex items-center gap-1.5 rounded-md border text-[11px] transition-colors ${
                projectMenuOpen
                  ? "border-[#E59A3C]/70 bg-[#E59A3C]/12 text-[#F0AD54]"
                  : "border-[#232836] bg-[#141822] text-[#A8B0C0] hover:text-[#F4F5F7] hover:border-[#343C50]"
              }`}
            >
              <FolderOpen className="w-3 h-3 text-[#E59A3C] shrink-0" />
              <span className="truncate">{projectName}</span>
              <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
            </button>

            {projectMenuOpen && (
              <div className="absolute left-0 mt-2 w-72 rounded-xl border border-[#262C3A] bg-[#141822] shadow-2xl p-2.5 space-y-2.5 z-50">
                <div className="flex items-center justify-between gap-2 px-1">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7E879A]">
                    Studio Projects
                  </span>
                  <button
                    type="button"
                    onClick={handleNewProject}
                    className="h-6 px-2 inline-flex items-center gap-1 rounded bg-[#E59A3C]/15 border border-[#E59A3C]/40 text-[11px] font-medium text-[#F0AD54] hover:bg-[#E59A3C]/25 transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    <span>New</span>
                  </button>
                </div>

                {/* Active Project Rename Row */}
                <div className="px-1">
                  {renamingProject ? (
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={projectNameDraft}
                        onChange={(e) => setProjectNameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleCommitProjectRename();
                          if (e.key === "Escape") setRenamingProject(false);
                        }}
                        autoFocus
                        className="flex-1 h-7 px-2 rounded bg-[#0C0E12] border border-[#E59A3C]/70 text-xs text-[#F4F5F7] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleCommitProjectRename}
                        aria-label="Save project name"
                        className="h-7 w-7 inline-flex items-center justify-center rounded bg-[#E59A3C] text-[#0C0E12]"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-md bg-[#0E1117] border border-[#232836]">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[#F4F5F7] truncate">
                          {projectName}
                        </p>
                        <p className="text-[10px] text-[#7E879A]">
                          Auto-saved · {wordCount.toLocaleString()} words
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setProjectNameDraft(projectName);
                          setRenamingProject(true);
                        }}
                        title="Rename active project"
                        className="h-6 w-6 inline-flex items-center justify-center rounded text-[#8A93A5] hover:text-[#F0AD54] hover:bg-[#1B2030]"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                {/* Saved Projects List */}
                <div className="max-h-52 overflow-y-auto studio-scroll space-y-1 border-t border-[#222838] pt-2">
                  {savedProjects.length === 0 ? (
                    <p className="text-[11px] text-[#6F788C] px-2 py-1">
                      Current workspace auto-saves here.
                    </p>
                  ) : (
                    savedProjects.map((proj) => {
                      const isCurrent = proj.id === projectId;
                      return (
                        <div
                          key={proj.id}
                          className={`group flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md transition-colors ${
                            isCurrent
                              ? "bg-[#1D2333] text-[#F0AD54]"
                              : "hover:bg-[#1A202E] text-[#D0D5DF]"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleOpenProject(proj.id)}
                            className="flex-1 min-w-0 text-left"
                          >
                            <p className="text-xs font-medium truncate">
                              {proj.name}
                            </p>
                            <p className="text-[10px] text-[#7E879A] font-mono tabular-nums">
                              {proj.wordCount.toLocaleString()}w · {proj.characterCount} cast
                            </p>
                          </button>
                          {savedProjects.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteSavedProject(proj.id)}
                              title="Delete project"
                              className="opacity-0 group-hover:opacity-100 h-6 w-6 inline-flex items-center justify-center rounded text-[#7E879A] hover:text-[#F87171] transition-opacity"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Content Mode / Preset Selector (2xl+ in header; also available in Settings on smaller screens) */}
          <div className="relative hidden 2xl:block" ref={presetMenuRef}>
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={presetMenuOpen}
              onClick={() => setPresetMenuOpen((v) => !v)}
              title="Switch script template or content mode"
              className={`h-7 max-w-[155px] px-2 inline-flex items-center gap-1.5 rounded-md border text-[11px] font-medium transition-colors ${
                presetMenuOpen
                  ? "border-[#E59A3C]/70 bg-[#E59A3C]/12 text-[#F0AD54]"
                  : "border-[#232836] bg-[#141822] text-[#D5DBE5] hover:text-[#F4F5F7] hover:border-[#343C50]"
              }`}
            >
              <BookOpen className="w-3 h-3 text-[#E59A3C] shrink-0" />
              <span className="truncate">
                {activeScriptPreset ? activeScriptPreset.label : "Custom Script"}
              </span>
              <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
            </button>

            {presetMenuOpen && (
              <div
                role="listbox"
                aria-label="Project and content mode templates"
                className="absolute left-0 top-full mt-2 w-72 rounded-xl border border-[#262C3A] bg-[#141822] shadow-2xl p-1.5 z-50 space-y-0.5"
              >
                <div className="px-2.5 py-1.5 border-b border-[#1E2330] flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7E879A]">
                    Content Mode / Template
                  </span>
                  <span className="text-[10px] font-mono text-[#687185]">
                    {SCRIPT_PRESETS.length} presets
                  </span>
                </div>

                {SCRIPT_PRESETS.map((preset) => {
                  const isSelected = activeScriptPreset?.id === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        handleSelectPreset(preset);
                        setPresetMenuOpen(false);
                      }}
                      className={`w-full px-2.5 py-2 rounded-lg text-left transition-colors flex items-center justify-between gap-2 ${
                        isSelected
                          ? "bg-[#E59A3C]/12 text-[#F0AD54]"
                          : "text-[#D5DBE5] hover:bg-[#1C212E]"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium truncate">
                          {preset.label}
                        </p>
                        <p className="text-[10px] text-[#7E879A] truncate mt-0.5">
                          {preset.banglaDialect === "kolkata"
                            ? "Kolkata Standard"
                            : preset.banglaDialect === "poetic"
                              ? "Poetic Recitation"
                              : "Dhaka Standard"}{" "}
                          · {preset.pronouncerAge}y
                        </p>
                      </div>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-[#E59A3C] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Center: Clean Single-Row Scrollable Navigation Tabs (md+) */}
        <div className="hidden md:flex flex-1 min-w-0 justify-center px-1">
          <nav
            aria-label="Studio workspace modes"
            className="flex items-center gap-0.5 lg:gap-1 p-1 rounded-lg bg-[#0B0D11] border border-[#1E2330] max-w-full overflow-x-auto no-scrollbar"
          >
            {(
              [
                { id: "studio", label: "Voice Studio" },
                { id: "dialogue", label: "Dialogue" },
                { id: "changer", label: "Voice Changer" },
                { id: "editor", label: "Audio Editor" },
                { id: "storyboard", label: "Storyboard" },
              ] as const
            ).map((nav) => {
              const active = activeNav === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => handleNavSwitch(nav.id)}
                  className={`h-8 px-2.5 lg:px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? "bg-[#222838] text-[#F0AD54]"
                      : "text-[#8A93A5] hover:text-[#F4F5F7]"
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Drawer Toggle + Export / Settings Popover (never clips on any viewport) */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0" ref={settingsMenuRef}>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            title={`Signed in as ${authEmail} — sign out`}
            aria-label="Sign out"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#252B3B] bg-[#161A24] text-[#D0D5DF] hover:text-[#F4F5F7]"
          >
            <LogOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setMobileRightOpen(true)}
            aria-label="Open mastering and takes drawer"
            className="lg:hidden inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#252B3B] bg-[#161A24] text-[#D0D5DF]"
          >
            <Sliders className="w-4 h-4 text-[#E59A3C]" />
          </button>

          <button
            type="button"
            onClick={() => setRightPanelOpen((v) => !v)}
            title={rightPanelOpen ? "Collapse Studio Drawer" : "Expand Studio Drawer"}
            aria-label="Toggle right studio drawer"
            className={`hidden lg:inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
              rightPanelOpen
                ? "border-[#252B3B] bg-[#161A24] text-[#D0D5DF] hover:text-[#F4F5F7]"
                : "border-[#E59A3C]/50 bg-[#E59A3C]/10 text-[#F0AD54]"
            }`}
          >
            <PanelRight className="w-4 h-4" />
          </button>

          {/* Engine & voices — opens the slide-in drawer (Ctrl+E). */}
          <button
            type="button"
            onClick={() => {
              setEngineDrawerTab("engine");
              setEngineDrawerOpen(true);
            }}
            title="Engine & voices (Ctrl+E)"
            aria-label="Open Engine and voices drawer"
            aria-expanded={engineDrawerOpen}
            className={`h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              engineDrawerOpen
                ? "border-[#E59A3C]/70 bg-[#E59A3C]/12 text-[#F0AD54]"
                : "border-[#252B3B] bg-[#161A24] text-[#D0D5DF] hover:text-[#F4F5F7] hover:border-[#3A4358]"
            }`}
          >
            <Cpu className="w-3.5 h-3.5 text-[#E59A3C]" />
            <span className="hidden xl:inline">Engine &amp; voices</span>
          </button>

          <div className="relative">
            <button
              type="button"
              aria-expanded={settingsOpen}
              aria-label="Export and Settings"
              onClick={() => setSettingsOpen((v) => !v)}
              className={`h-8 px-2.5 xl:px-3 inline-flex items-center gap-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                settingsOpen
                  ? "border-[#E59A3C]/70 bg-[#E59A3C]/12 text-[#F0AD54]"
                  : "border-[#252B3B] bg-[#161A24] text-[#D0D5DF] hover:text-[#F4F5F7] hover:border-[#3A4358]"
              }`}
            >
              <Settings className="w-3.5 h-3.5 text-[#E59A3C]" />
              <span className="hidden xl:inline">Export &amp; Settings</span>
            </button>

            {settingsOpen && (
              <div className="absolute right-0 mt-2 w-72 max-w-[calc(100vw-1rem)] max-h-[82vh] overflow-y-auto studio-scroll rounded-xl border border-[#262C3A] bg-[#141822] shadow-2xl p-3 space-y-3 z-50">
                <div className="space-y-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#7E879A] px-1">
                    Export Studio
                  </p>
                  <button
                    type="button"
                    disabled={
                      (!activeAudioItem &&
                        !musicSfx.music &&
                        !musicSfx.sfx &&
                        storyboardImageCount === 0) ||
                      isBundlingAll
                    }
                    onClick={() => {
                      setSettingsOpen(false);
                      void handleDownloadAllBundle();
                    }}
                    className="w-full h-8 px-2.5 rounded-md flex items-center justify-between text-xs font-semibold text-[#86EFAC] bg-[#14231B] border border-[#2E4A39] hover:bg-[#1A2F24] disabled:opacity-40 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Archive className="w-3.5 h-3.5 text-[#86EFAC]" />
                      <span>Download All Together</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#86EFAC]">
                      .ZIP
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!activeAudioItem && !musicSfx.music && !musicSfx.sfx}
                    onClick={() => {
                      setSettingsOpen(false);
                      setExportModalOpen(true);
                    }}
                    className="w-full h-8 px-2.5 rounded-md flex items-center justify-between text-xs font-medium text-[#F0AD54] bg-[#E59A3C]/10 hover:bg-[#E59A3C]/20 disabled:opacity-40 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Layers className="w-3.5 h-3.5 text-[#E59A3C]" />
                      <span>Export Mix Selector…</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#E59A3C]">
                      MIX
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!activeAudioItem || isGenerating || isExportingMp3}
                    onClick={() => {
                      setSettingsOpen(false);
                      void handleDownloadMasteredMp3();
                    }}
                    className="w-full h-8 px-2.5 rounded-md flex items-center justify-between text-xs text-[#F4F5F7] hover:bg-[#1E2433] disabled:opacity-40 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Download className="w-3.5 h-3.5 text-[#E59A3C]" />
                      <span>Quick Export 192 kbps MP3</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#8A93A5]">
                      .MP3
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!activeAudioItem || isGenerating}
                    onClick={() => {
                      setSettingsOpen(false);
                      void handleDownloadRawWav();
                    }}
                    className="w-full h-8 px-2.5 rounded-md flex items-center justify-between text-xs text-[#D5DBE5] hover:bg-[#1E2433] disabled:opacity-40 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Download className="w-3.5 h-3.5 text-[#8A93A5]" />
                      <span>Quick Export Studio WAV</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#8A93A5]">
                      .WAV
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!activeAudioItem || isGenerating || isSavingTake}
                    onClick={() => {
                      setSettingsOpen(false);
                      void handleSaveEditedTake();
                    }}
                    className="w-full h-8 px-2.5 rounded-md flex items-center justify-between text-xs text-[#D5DBE5] hover:bg-[#1E2433] disabled:opacity-40 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Save className="w-3.5 h-3.5 text-[#E59A3C]" />
                      <span>Save Mastered Take</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    disabled={!script.trim() && !activeTake?.transcript}
                    onClick={handleDownloadScriptTxt}
                    className="w-full h-8 px-2.5 rounded-md flex items-center justify-between text-xs text-[#D5DBE5] hover:bg-[#1E2433] disabled:opacity-40 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <FileText className="w-3.5 h-3.5 text-[#8A93A5]" />
                      <span>Download Script / Transcript</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#8A93A5]">
                      .TXT
                    </span>
                  </button>
                </div>

                <div className="pt-2.5 border-t border-[#222838] space-y-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#7E879A] px-1">
                    Studio Preferences
                  </p>

                  <div className="flex items-center justify-between px-1">
                    <span className="text-xs text-[#C5CBD6]">Script Font</span>
                    <div className="inline-flex p-0.5 rounded-md bg-[#0C0E12] border border-[#232836]">
                      {(["sm", "md", "lg"] as const).map((sz) => (
                        <button
                          key={sz}
                          type="button"
                          onClick={() =>
                            setPreferences((p) => ({
                              ...p,
                              scriptFontSize: sz,
                            }))
                          }
                          className={`px-2 py-0.5 text-[11px] font-medium rounded uppercase ${
                            preferences.scriptFontSize === sz
                              ? "bg-[#222838] text-[#F0AD54]"
                              : "text-[#8A93A5] hover:text-[#F4F5F7]"
                          }`}
                        >
                          {sz}
                        </button>
                      ))}
                    </div>
                  </div>

                  <label className="flex items-center justify-between px-1 text-xs text-[#C5CBD6] cursor-pointer select-none">
                    <span>Auto-play new takes</span>
                    <input
                      type="checkbox"
                      checked={preferences.autoPlayAfterGenerate}
                      onChange={(e) =>
                        setPreferences((p) => ({
                          ...p,
                          autoPlayAfterGenerate: e.target.checked,
                        }))
                      }
                      className="accent-[#E59A3C] rounded cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-2 px-1 text-xs text-[#C5CBD6] cursor-pointer select-none">
                    <div>
                      <span className="block">Ask before API calls</span>
                      <span className="block text-[10px] text-[#7E879A]">
                        Protects limited voice TTS quota
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={confirmBeforeApiCall}
                      onChange={(e) => setConfirmBeforeApiCall(e.target.checked)}
                      className="accent-[#E59A3C] rounded cursor-pointer shrink-0"
                    />
                  </label>
                </div>

                {/* Compact Project & Script Template selectors on mobile / tablet / 1280px screens */}
                <div className="2xl:hidden pt-2.5 border-t border-[#222838] space-y-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#7E879A] px-1">
                    Project &amp; Template
                  </p>
                  <div className="xl:hidden flex items-center gap-1.5">
                    <select
                      aria-label="Switch saved project"
                      value={projectId}
                      onChange={(e) => {
                        handleOpenProject(e.target.value);
                        setSettingsOpen(false);
                      }}
                      className="flex-1 min-w-0 h-8 px-2 rounded-md bg-[#0C0E12] border border-[#252B3B] text-xs text-[#E6EAF2] focus:outline-none focus:border-[#E59A3C]"
                    >
                      <option value={projectId}>{projectName}</option>
                      {savedProjects
                        .filter((p) => p.id !== projectId)
                        .map((proj) => (
                          <option key={proj.id} value={proj.id}>
                            {proj.name} ({proj.wordCount}w)
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        handleNewProject();
                        setSettingsOpen(false);
                      }}
                      className="h-8 px-2 rounded-md bg-[#E59A3C]/15 border border-[#E59A3C]/40 text-[11px] font-medium text-[#F0AD54] hover:bg-[#E59A3C]/25 shrink-0"
                    >
                      + New
                    </button>
                  </div>
                  <select
                    aria-label="Switch script template"
                    value={activeScriptPreset?.id ?? ""}
                    onChange={(e) => {
                      const found = SCRIPT_PRESETS.find(
                        (p) => p.id === e.target.value
                      );
                      if (found) {
                        handleSelectPreset(found);
                        setSettingsOpen(false);
                      }
                    }}
                    className="w-full h-8 px-2 rounded-md bg-[#0C0E12] border border-[#252B3B] text-xs text-[#E6EAF2] focus:outline-none focus:border-[#E59A3C]"
                  >
                    <option value="">Custom Script</option>
                    {SCRIPT_PRESETS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="pt-2.5 border-t border-[#222838] space-y-1.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#7E879A] px-1 inline-flex items-center gap-1.5">
                    <Keyboard className="w-3 h-3" />
                    <span>Shortcuts</span>
                  </p>
                  <div className="px-1 space-y-1 text-[11px] text-[#9AA3B2]">
                    <div className="flex items-center justify-between">
                      <span>Generate voice</span>
                      <kbd className="font-mono text-[10px] text-[#D0D5DF]">
                        Ctrl + Enter
                      </kbd>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Engine &amp; voices drawer</span>
                      <kbd className="font-mono text-[10px] text-[#D0D5DF]">
                        Ctrl + E
                      </kbd>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Export Studio</span>
                      <kbd className="font-mono text-[10px] text-[#D0D5DF]">
                        Ctrl + S
                      </kbd>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Find &amp; Replace</span>
                      <kbd className="font-mono text-[10px] text-[#D0D5DF]">
                        Ctrl + F
                      </kbd>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Play / Pause audio</span>
                      <kbd className="font-mono text-[10px] text-[#D0D5DF]">
                        Space
                      </kbd>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* 1b. MOBILE / SMALL-TABLET NAVIGATION SUB-BAR (< 768px — shows all 5 tabs cleanly with horizontal swipe) */}
      <nav
        aria-label="Mobile studio workspace modes"
        className="md:hidden shrink-0 bg-[#0D1017] border-b border-[#1E2330] px-2 py-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar z-30"
      >
        {(
          [
            { id: "studio", label: "Voice Studio" },
            { id: "dialogue", label: "Dialogue" },
            { id: "changer", label: "Voice Changer" },
            { id: "editor", label: "Audio Editor" },
            { id: "storyboard", label: "Storyboard" },
          ] as const
        ).map((nav) => {
          const active = activeNav === nav.id;
          return (
            <button
              key={nav.id}
              type="button"
              onClick={() => handleNavSwitch(nav.id)}
              className={`h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? "bg-[#222838] text-[#F0AD54] border border-[#E59A3C]/40"
                  : "text-[#8A93A5] hover:text-[#F4F5F7] border border-transparent"
              }`}
            >
              {nav.label}
            </button>
          );
        })}
      </nav>

      {/* 2. MAIN 3-PANEL DAW WORKSPACE (Fluid height between Header and Dock) */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* LEFT PANEL — Voice & Style Inspector (Desktop) */}
        {leftPanelOpen && (
          <aside
            aria-label="Voice and style inspector"
            className="hidden lg:flex lg:flex-col w-[290px] shrink-0 bg-[#11141C] border-r border-[#1E2330] overflow-hidden"
          >
            {leftInspectorNode}
          </aside>
        )}

        {/* MOBILE LEFT DRAWER (< 1024px) */}
        {mobileLeftOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex">
            <div
              className="fixed inset-0 bg-black/60"
              onClick={() => setMobileLeftOpen(false)}
            />
            <aside className="relative z-10 w-[300px] max-w-[85vw] h-full bg-[#11141C] border-r border-[#232836] flex flex-col">
              <div className="h-12 shrink-0 px-4 border-b border-[#1E2330] flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F4F5F7]">
                  Voice &amp; Style Inspector
                </span>
                <button
                  type="button"
                  onClick={() => setMobileLeftOpen(false)}
                  aria-label="Close inspector"
                  className="p-1 text-[#8A93A5] hover:text-[#F4F5F7]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0">{leftInspectorNode}</div>
            </aside>
          </div>
        )}

        {/* CENTER CANVAS — Distraction-Free Script / Dialogue / Voice Changer Studio */}
        <main className="flex-1 min-w-0 flex flex-col bg-[#0C0E12] overflow-hidden">
          {/* Compact inline feedback banners */}
          {(errorMessage || statusNotice) && (
            <div className="shrink-0 px-5 pt-2.5 space-y-1.5">
              {errorMessage && (
                <div
                  role="alert"
                  className="px-3.5 py-2 rounded-lg border border-[#5B2127] bg-[#211114] text-xs text-[#FCA5A5] flex items-center justify-between gap-3"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 text-[#F87171]" />
                    <span className="truncate">{errorMessage}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setErrorMessage(null)}
                    aria-label="Dismiss error"
                    className="text-[#FCA5A5] hover:text-white shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {statusNotice && !errorMessage && (
                <div
                  role="status"
                  className="px-3.5 py-2 rounded-lg border border-[#243B2E] bg-[#101F17] text-xs text-[#86EFAC] flex items-center justify-between gap-3"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#4ADE80]" />
                    <span className="truncate">{statusNotice}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setStatusNotice(null)}
                    aria-label="Dismiss notice"
                    className="text-[#86EFAC] hover:text-white shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {activeNav === "studio" && (
            <div className="flex-1 min-h-0 flex flex-col">
              <input
                ref={scriptFileInputRef}
                type="file"
                accept=".txt,.md,.srt,.text,text/plain"
                className="hidden"
                onChange={(e) => {
                  void handleImportScriptFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />

              {/* Single Unified Compact Editor Toolbar (Model, Story Cast, Character, Emotion, Vocal Cues, Voice Delivery, Pause, More, Auto XML) */}
              <EditorToolbar
                script={script}
                model={model}
                onModelChange={setModel}
                characters={characters}
                detectedCastCount={detectedCastCharacters.length}
                tagCount={scriptTagCount}
                storyCharacterCount={storyCastAnalysis.totalCharacters}
                storyEstimatedCalls={storyCastAnalysis.estimatedApiCalls}
                storyCastOpen={storyCastOpen}
                onToggleStoryCast={() => setStoryCastOpen((v) => !v)}
                isPolishingBangla={isPolishingBangla}
                isAnalyzingAutoXml={isAnalyzingAutoXml}
                autoXmlOpen={autoXmlOpen}
                onRunAutoXml={requestRunAutoXml}
                scriptFontSize={preferences.scriptFontSize}
                canUndo={scriptUndoStack.length > 0}
                canRedo={scriptRedoStack.length > 0}
                onUndo={handleScriptUndo}
                onRedo={handleScriptRedo}
                findBarOpen={findBarOpen}
                onToggleFindBar={() => {
                  setFindBarOpen((v) => {
                    const next = !v;
                    if (next) requestAnimationFrame(() => findInputRef.current?.focus());
                    return next;
                  });
                }}
                editorView={editorView}
                onChangeEditorView={setEditorView}
                onTriggerImportFile={() => scriptFileInputRef.current?.click()}
                onPrepareBangla={requestPrepareBanglaScript}
                onClearScript={() => {
                  updateScriptWithHistory("");
                  setScriptBaseline("");
                  setLastSpokenBangla(null);
                  textareaRef.current?.focus();
                }}
                onInsertCharacterTag={handleInsertCharacterTag}
                onAddCharacter={handleAddCharacter}
                onInsertEmotionTag={handleInsertEmotionTag}
                onInsertVocalCue={handleInsertCue}
                onInsertDeliveryTag={handleInsertDeliveryTag}
                onInsertPauseToken={handleInsertCue}
                onInsertRawTag={handleWrapXmlTag}
                onStripAllTags={handleStripAllTags}
                onDownloadScriptTxt={handleDownloadScriptTxt}
                onChangeFontSize={(sz) =>
                  setPreferences((p) => ({ ...p, scriptFontSize: sz }))
                }
              />

              {/* Engine & voices lives in the slide-in drawer (header
                  "Engine & voices" button, Ctrl+E) — nothing in this
                  centre column, so the script is the whole home screen. */}

              {/* Compact Inline Find & Replace Bar */}
              {findBarOpen && editorView === "script" && (
                <div className="shrink-0 px-4 py-2 bg-[#11151E] border-b border-[#1E2330] flex flex-wrap items-center gap-2 text-xs">
                  <div className="flex items-center gap-1.5 flex-1 min-w-[160px] max-w-[240px] h-7 px-2 rounded bg-[#0C0E12] border border-[#252B3B]">
                    <Search className="w-3 h-3 text-[#7E879A] shrink-0" />
                    <input
                      ref={findInputRef}
                      type="text"
                      value={findQuery}
                      onChange={(e) => setFindQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleFindNext();
                      }}
                      placeholder="Find in script..."
                      className="w-full bg-transparent text-xs text-[#F4F5F7] placeholder:text-[#5B6478] focus:outline-none"
                    />
                    {findQuery && (
                      <span className="font-mono text-[10px] text-[#8A93A5] tabular-nums shrink-0">
                        {findMatchCount}
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    value={replaceQuery}
                    onChange={(e) => setReplaceQuery(e.target.value)}
                    placeholder="Replace with..."
                    className="flex-1 min-w-[140px] max-w-[200px] h-7 px-2 rounded bg-[#0C0E12] border border-[#252B3B] text-xs text-[#F4F5F7] placeholder:text-[#5B6478] focus:outline-none focus:border-[#E59A3C]"
                  />
                  <button
                    type="button"
                    onClick={handleFindNext}
                    disabled={!findQuery || findMatchCount === 0}
                    className="h-7 px-2.5 rounded border border-[#252B3B] bg-[#161A24] text-[11px] text-[#D0D5DF] hover:text-[#F4F5F7] disabled:opacity-40 whitespace-nowrap"
                  >
                    Next
                  </button>
                  <button
                    type="button"
                    onClick={handleReplaceOne}
                    disabled={!findQuery || findMatchCount === 0}
                    className="h-7 px-2.5 rounded border border-[#252B3B] bg-[#161A24] text-[11px] text-[#D0D5DF] hover:text-[#F4F5F7] disabled:opacity-40 whitespace-nowrap"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={handleReplaceAll}
                    disabled={!findQuery || findMatchCount === 0}
                    className="h-7 px-2.5 rounded border border-[#E59A3C]/40 bg-[#E59A3C]/10 text-[11px] text-[#F0AD54] hover:bg-[#E59A3C]/20 disabled:opacity-40 whitespace-nowrap"
                  >
                    Replace All
                  </button>
                  <button
                    type="button"
                    onClick={() => setFindBarOpen(false)}
                    aria-label="Close find bar"
                    className="ml-auto h-7 w-7 inline-flex items-center justify-center rounded text-[#7E879A] hover:text-[#F4F5F7]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Auto XML Literary Director Panel (Emotion, Vocal Cues, Delivery, Pauses <=2s — Character tags untouched) */}
              {autoXmlOpen && editorView === "script" && (
                <AutoXmlPanel
                  result={autoXmlResult}
                  isAnalyzing={isAnalyzingAutoXml}
                  textCheck={autoXmlTextCheck}
                  onApplyToScript={handleApplyAutoXml}
                  onReAnalyze={requestRunAutoXml}
                  onClose={() => setAutoXmlOpen(false)}
                />
              )}

              {/* Story Cast List Panel (all characters in this story + emotions + API call estimate) */}
              {storyCastOpen && editorView === "script" && (
                <StoryCastPanel
                  analysis={storyCastAnalysis}
                  model={model}
                  onModelChange={setModel}
                  activeCharacterId={activeCharacter.id}
                  auditioningCharId={auditioningCharId}
                  isBusy={isGenerating || isExportingMp3 || isSavingTake}
                  onSelectCharacter={handleSelectCharacter}
                  onEditCharacter={(id) => setEditingCharacterId(id)}
                  onAuditionCharacter={requestAuditionCharacter}
                  onCreateCharacterForName={handleCreateCharacterForName}
                  onClose={() => setStoryCastOpen(false)}
                  sections={scriptSections}
                  characters={characters}
                  defaultNarratorName={activeCharacter.name}
                  onAssignSection={handleAssignSectionCharacter}
                />
              )}

              {/* Main Color-Coded Script / Director Notes Canvas */}
              <div className="flex-1 min-h-0 flex flex-col relative">
                {editorView === "script" ? (
                  <HighlightedScriptEditor
                    textareaRef={textareaRef}
                    value={script}
                    baselineText={scriptBaseline}
                    scriptFontClass={scriptFontClass}
                    placeholder="এখানে বাংলা গল্প, সম্পূর্ণ বই বা বহু-চরিত্রের স্ক্রিপ্ট পেস্ট করুন… (<রহিম><Suspense>...</Suspense></রহিম> বা <Ananya><Romantic><Whisper>...</Whisper></Romantic></Ananya> — চরিত্র, ইমোশন বা ডেলিভারি ট্যাগের নাম কখনো উচ্চারিত হবে না)"
                    onChange={(nextVal, start, end, scrollTop) => {
                      lastEditorSelectionRef.current = {
                        start,
                        end,
                        scrollTop,
                      };
                      updateScriptWithHistory(nextVal);
                    }}
                    onCaptureSelection={captureEditorSelection}
                    onPasteBaselineCapture={(pastedFull) =>
                      setScriptBaseline(pastedFull)
                    }
                    onCommitBaseline={() => {
                      setScriptBaseline(script);
                      showNotice("Saved current additions as baseline story text.");
                    }}
                  />
                ) : (
                  <div className="flex-1 min-h-0 flex flex-col px-6 py-5">
                    <div className="mb-2 flex items-center justify-between text-xs text-[#8A93A5]">
                      <span>
                        Director &amp; AI Prompt Notes (saved per project — never spoken aloud)
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditorView("script")}
                        className="text-[#F0AD54] hover:underline"
                      >
                        Back to Script
                      </button>
                    </div>
                    <textarea
                      value={aiPromptNotes}
                      onChange={(e) => setAiPromptNotes(e.target.value)}
                      placeholder="Write pronunciation reminders, character arcs, scene atmosphere notes, or custom vocal direction notes for this episode…"
                      aria-label="Director and AI prompt notes"
                      className="flex-1 w-full p-4 rounded-lg bg-[#10131A] border border-[#1E2330] text-sm leading-relaxed text-[#E6EAF2] placeholder:text-[#4E5668] focus:outline-none focus:border-[#E59A3C]/60 resize-none studio-scroll"
                    />
                  </div>
                )}

                {lastSpokenBangla && editorView === "script" && (
                  <div className="shrink-0 mx-5 mb-2 px-3 py-1.5 rounded-md bg-[#11151E] border border-[#222838] flex items-center justify-between gap-3 text-[11px]">
                    <span className="text-[#9AA3B2] truncate">
                      <span className="text-[#F0AD54] font-medium">
                        Spoken বাংলা:
                      </span>{" "}
                      {lastSpokenBangla}
                    </span>
                    <button
                      type="button"
                      onClick={() => setLastSpokenBangla(null)}
                      className="text-[#6F788C] hover:text-[#F4F5F7] shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeNav === "dialogue" && (
            <DialogueComposer
              characters={characters}
              lines={dialogueLines}
              model={model}
              onModelChange={setModel}
              isGenerating={isGenerating}
              onUpdateLine={handleUpdateLine}
              onAddLine={handleAddLine}
              onRemoveLine={handleRemoveLine}
              onAddCharacter={handleAddCharacter}
              onEditCharacter={(id) => setEditingCharacterId(id)}
              onGenerateDialogue={requestGenerateDialogue}
            />
          )}

          {activeNav === "changer" && (
            <VoiceChangerStudio
              activeCharacter={activeCharacter}
              pronouncerAge={activeCharacter.age}
              languageMode={languageMode}
              referenceSample={referenceSample}
              uploadedAudio={uploadedChangerAudio}
              changeMode={voiceChangeMode}
              activeJob={activeJob}
              isBusy={isGenerating}
              onUploadedAudioChange={setUploadedChangerAudio}
              onImportReferenceAsSource={() =>
                void handleImportReferenceAsChangerSource()
              }
              onStartVoiceChange={requestStartVoiceChange}
              onCancelJob={() => void handleCancelActiveJob()}
              onLoadSourceIntoEditor={handleLoadChangerSourceIntoEditor}
              onError={setErrorMessage}
            />
          )}

          {activeNav === "editor" && (
            <AudioEditorWorkspace
              activeTake={activeTake}
              voiceBuffer={activeVoiceBuffer}
              voicePeaks={activeAudioItem?.peaks ?? []}
              mastering={mastering}
              onUpdateMastering={handleMasteringChange}
              cutRanges={voiceCutRanges}
              onChangeCutRanges={setVoiceCutRanges}
              musicSfx={musicSfx}
              onChangeMusicSfx={setMusicSfx}
              onOpenMusicTab={() => {
                setRightTab("music");
                setRightPanelOpen(true);
              }}
              onOpenExportModal={() => setExportModalOpen(true)}
              onSaveEditedTake={handleSaveEditedBufferTake}
            />
          )}

          {activeNav === "storyboard" && (
            <StoryboardStudio
              script={script}
              audioDurationSec={activeAudioItem?.durationSec ?? 0}
              plan={storyboardPlan}
              isPlanning={isPlanningStoryboard}
              isGeneratingBatch={isGeneratingStoryboardBatch}
              isBundlingAll={isBundlingAll}
              sceneDurationSec={storyboardSceneDuration}
              aspectRatio={storyboardAspectRatio}
              visualStyle={storyboardVisualStyle}
              imageModel={storyboardImageModel}
              onSceneDurationChange={setStoryboardSceneDuration}
              onAspectRatioChange={setStoryboardAspectRatio}
              onVisualStyleChange={setStoryboardVisualStyle}
              onImageModelChange={setStoryboardImageModel}
              onCreatePlan={requestCreateStoryboardPlan}
              onGenerateSceneImage={requestGenerateSceneImage}
              onGenerateAllImages={requestGenerateAllSceneImages}
              onStopBatchGeneration={handleStopStoryboardBatch}
              onUploadSceneImage={handleUploadSceneImage}
              onUpdateScenePrompt={handleUpdateScenePrompt}
              onDownloadSceneImage={handleDownloadSceneImage}
              onDownloadAllBundle={() => void handleDownloadAllBundle()}
            />
          )}
        </main>

        {/* RIGHT PANEL — Tabbed Studio Drawer (Desktop) */}
        {rightPanelOpen && (
          <aside
            aria-label="Mastering, reference voice, music and SFX, and takes drawer"
            className="hidden lg:flex lg:flex-col w-[330px] shrink-0 bg-[#11141C] border-l border-[#1E2330] overflow-hidden"
          >
            {rightDrawerContent}
          </aside>
        )}

        {/* MOBILE RIGHT DRAWER (< 1024px) */}
        {mobileRightOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex justify-end">
            <div
              className="fixed inset-0 bg-black/60"
              onClick={() => setMobileRightOpen(false)}
            />
            <aside className="relative z-10 w-[330px] max-w-[90vw] h-full bg-[#11141C] border-l border-[#232836] flex flex-col">
              <div className="h-12 shrink-0 px-4 border-b border-[#1E2330] flex items-center justify-between">
                <span className="text-xs font-semibold text-[#F4F5F7]">
                  Studio Drawer
                </span>
                <button
                  type="button"
                  onClick={() => setMobileRightOpen(false)}
                  aria-label="Close studio drawer"
                  className="p-1 text-[#8A93A5] hover:text-[#F4F5F7]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0">{rightDrawerContent}</div>
            </aside>
          </div>
        )}
      </div>

      {/* 3. STICKY BOTTOM DOCK — Generate CTA right before Play + Collapsible Player */}
      <BottomAudioDock
        audioItem={activeAudioItem}
        effectivePlaybackUrl={pitchPreviewUrl}
        isPitchRendering={isPitchRendering}
        mastering={mastering}
        isGenerating={isGenerating}
        isExportingMp3={isExportingMp3}
        isBundlingAll={isBundlingAll}
        isSavingTake={isSavingTake}
        isPlaying={isPlaying}
        activeVoiceLabel={`${activeCharacter.name}${
          activeCharacter.banglaName ? ` (${activeCharacter.banglaName})` : ""
        } · ${activeCharacter.age}y · ${getVoiceDepthOption(activeCharacter.depth).shortLabel}`}
        hasEdits={hasNonDefaultEdits}
        activeJob={activeJob}
        dockMode={dockMode}
        onCycleDockMode={handleCycleDockMode}
        hasMusicOrSfx={hasMusicOrSfx}
        hasMusicTrack={Boolean(musicSfx.music?.audioBuffer)}
        hasSfxTrack={Boolean(musicSfx.sfx?.audioBuffer)}
        storyboardImageCount={storyboardImageCount}
        onGenerate={
          activeNav === "dialogue"
            ? requestGenerateDialogue
            : requestGenerateSingle
        }
        generateLabel={
          activeNav === "dialogue"
            ? "Generate Dialogue"
            : detectedCastCharacters.length > 1
              ? `Generate (${detectedCastCharacters.length})`
              : "Generate"
        }
        canGenerate={
          activeNav === "dialogue"
            ? dialogueLines.some((l) => l.text.trim().length > 0)
            : Boolean(script.trim())
        }
        onOpenExportModal={() => setExportModalOpen(true)}
        onTogglePlay={handleTogglePlay}
        onAudioElementReady={handleAudioElementReady}
        onPlaybackEnded={() => setIsPlaying(false)}
        onMasteringChange={handleMasteringChange}
        onDirectDownload={(variant, format) =>
          void handleDirectDownload(variant, format)
        }
        onDownloadAllBundle={() => void handleDownloadAllBundle()}
        onSaveEditedTake={() => void handleSaveEditedTake()}
        onApplyEditsToReference={
          isEditingReference
            ? () => void handleApplyEditsToReference()
            : undefined
        }
        onCancelJob={activeJob ? () => void handleCancelActiveJob() : undefined}
      />

      {/* Generation progress chip — visible only while a free job is
          running/paused/failed, so progress is never hidden while the
          Engine drawer is closed, and never dominates when idle. */}
      {freeJob && (isGenerating || freeJob.status === "paused" || freeJob.error) && (
        <button
          type="button"
          onClick={() => {
            setEngineDrawerTab("engine");
            setEngineDrawerOpen(true);
          }}
          title="Open Engine & voices for generation progress"
          className="fixed bottom-24 right-4 z-40 max-w-[calc(100vw-2rem)] rounded-lg border border-[#E59A3C]/50 bg-[#141822]/95 shadow-2xl px-3 py-2 text-left"
        >
          <span className="flex items-center gap-2 text-[11px] font-medium text-[#F4F5F7]">
            {freeJob.status === "paused" ? <Pause className="w-3.5 h-3.5 text-[#E59A3C]" /> : <Play className="w-3.5 h-3.5 text-[#E59A3C]" />}
            <span className="truncate">
              Chunk {freeJob.completedChunks} of {freeJob.totalChunks} · {freeJob.percent}% ·{" "}
              {freeJob.etaSec !== null ? `~${formatDurationSec(freeJob.etaSec)} left` : freeJob.phase}
              {freeJob.status === "paused" ? " · Paused" : ""}
              {freeJob.error ? " · Failed — tap to retry" : ""}
            </span>
          </span>
          <span className="block mt-1.5 h-1 rounded bg-[#1E2330] overflow-hidden">
            <span className="block h-full bg-[#E59A3C]" style={{ width: `${freeJob.percent}%` }} />
          </span>
        </button>
      )}

      {/* Engine & voices slide-in drawer (overlay; Esc / backdrop / X closes). */}
      <EngineDrawer
        open={engineDrawerOpen}
        initialTab={engineDrawerTab}
        onClose={() => setEngineDrawerOpen(false)}
        script={script}
        languageMode={languageMode}
        activeCharacterVoice={activeCharacter.baseVoice}
        activeCharacterName={activeCharacter.name}
        engine={model as FreeEngineId}
        onEngineChange={(e) => setModel(e as TtsModel)}
        onLoadVoice={handleLoadFreeVoice}
        voiceStatus={freeVoiceStatus}
        voiceProgress={freeVoiceProgress}
        voiceReady={freeVoiceReady}
        mature={freeMature}
        onMatureChange={setFreeMature}
        job={freeJob}
        isGenerating={isGenerating}
        onGenerateFree={() => void handleGenerateFree()}
        onPauseResume={handlePauseResumeFree}
        onCancel={handleCancelFree}
        onResumeSaved={() => void handleResumeFree()}
        hasSavedChunks={freeHasSavedChunks}
        llmStatus={freeLlmStatus}
        llmProgress={freeLlmProgress}
        llmReady={freeLlmReady}
        onLoadLlm={handleLoadLocalLlm}
        onAnalyzeFree={() => void handleAnalyzeFree()}
        isAnalyzing={isAnalyzingAutoXml}
        musicSfx={musicSfx}
        onMusicSfxChange={setMusicSfx}
        mastering={mastering}
        hasAudio={Boolean(activeAudioItem)}
        onOpenMastering={() => {
          setEngineDrawerOpen(false);
          setRightTab("mastering");
          setRightPanelOpen(true);
          setMobileRightOpen(true);
        }}
        onOpenMusicSfx={() => {
          setEngineDrawerOpen(false);
          setRightTab("music");
          setRightPanelOpen(true);
          setMobileRightOpen(true);
        }}
        onOpenExport={() => {
          setEngineDrawerOpen(false);
          setExportModalOpen(true);
        }}
        onQuickExport={(format) => void handleDirectDownload("voice-only", format)}
      />

      {/* Character Voice Designer & Age Comparison Modal */}
      {editingCharacter && (
        <CharacterEditorModal
          character={editingCharacter}
          languageMode={languageMode}
          banglaDialect={banglaDialect}
          isBusy={isGenerating}
          isAuditioning={auditioningCharId === editingCharacter.id}
          onUpdate={(patch) => handleUpdateCharacter(editingCharacter.id, patch)}
          onResetCharacter={() => handleResetCharacter(editingCharacter.id)}
          onDeleteCharacter={
            !editingCharacter.isDefault && characters.length > 1
              ? () => handleDeleteCharacter(editingCharacter.id)
              : undefined
          }
          onAudition={() => requestAuditionCharacter(editingCharacter)}
          onInsertTag={(name) => {
            setEditingCharacterId(null);
            handleInsertCharacterTag(name);
          }}
          onRequestApiConfirmation={requestApiConfirmation}
          onClose={() => setEditingCharacterId(null)}
        />
      )}

      {/* Multi-Track Export Studio Modal */}
      <ExportStudioModal
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        defaultFileName={
          activeAudioItem?.title
            ? `bismoytori-${sanitizeFileSlug(activeAudioItem.title)}`
            : `bismoytori-${sanitizeFileSlug(projectName)}`
        }
        voiceBuffer={activeVoiceBuffer}
        hasServerVoice={Boolean(activeServerSource)}
        serverVoiceDurationSec={activeAudioItem?.durationSec ?? 0}
        serverVoiceSizeBytes={activeAudioItem?.byteLength ?? 0}
        onDownloadServerVoice={async (fmt, customFilename) => {
          if (fmt === "mp3") {
            await handleDownloadMasteredMp3(customFilename);
          } else {
            await handleDownloadRawWav(customFilename);
          }
        }}
        voiceMastering={mastering}
        voiceCutRanges={voiceCutRanges}
        voiceVolume={musicSfx.voiceVolume}
        voiceMuted={musicSfx.voiceMuted}
        musicSfx={musicSfx}
      />

      {/* API Credit Protection Confirmation Modal */}
      <ApiConfirmModal
        pending={pendingApiAction}
        onCancel={() => setPendingApiAction(null)}
        onProceed={() => {
          const action = pendingApiAction;
          setPendingApiAction(null);
          if (action) {
            void action.onConfirm();
          }
        }}
      />
    </div>
  );
}
