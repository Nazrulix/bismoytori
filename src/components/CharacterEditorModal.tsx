import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import {
  AGE_COMPARISON_PRESETS,
  AGE_MAX,
  AGE_MIN,
  AGE_STEP,
  EMOTION_TAGS,
  STYLE_PRESETS,
  VOCAL_TEXTURE_OPTIONS,
  VOICE_DELIVERY_TAGS,
  VOICE_DEPTH_OPTIONS,
  VOICE_PROFILES,
  getAgeStageLabel,
  getVoiceDepthOption,
  getVoiceProfile,
} from "../data/presets";
import type {
  AgeCompareSample,
  BanglaDialect,
  LanguageMode,
  ReferenceProfile,
  StudioCharacter,
  VocalTexture,
  VoiceDeliveryTagName,
  VoiceDepth,
  VoiceName,
} from "../types/voice";
import { postApiJson } from "../utils/api";
import {
  arrayBufferToBase64,
  base64ToBlobUrl,
  decodeAudioBuffer,
} from "../utils/audio";
import { encodeCompactAnalysisWav } from "../utils/audioMastering";
import type { PendingApiAction } from "./ApiConfirmModal";

interface CharacterEditorModalProps {
  character: StudioCharacter;
  languageMode?: LanguageMode;
  banglaDialect?: BanglaDialect;
  isBusy: boolean;
  isAuditioning: boolean;
  onUpdate: (patch: Partial<StudioCharacter>) => void;
  onResetCharacter: () => void;
  onDeleteCharacter?: () => void;
  onAudition: () => void;
  onInsertTag?: (name: string) => void;
  onRequestApiConfirmation?: (action: PendingApiAction) => void;
  onClose: () => void;
}

export function CharacterEditorModal({
  character,
  languageMode = "bangla",
  banglaDialect = "dhaka",
  isBusy,
  isAuditioning,
  onUpdate,
  onResetCharacter,
  onDeleteCharacter,
  onAudition,
  onInsertTag,
  onRequestApiConfirmation,
  onClose,
}: CharacterEditorModalProps) {
  const [isAnalyzingSample, setIsAnalyzingSample] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [sampleError, setSampleError] = useState<string | null>(null);
  const [sampleStatus, setSampleStatus] = useState<string | null>(null);

  // Age & Voice Comparison state
  const [compareSentence, setCompareSentence] = useState(
    "রাত গভীর হয়েছে, তবু জানালার পাশে বসে আমি সেই পুরনো দিনের কথা ভাবছি।"
  );
  const [compareEmotion, setCompareEmotion] = useState<string>("");
  const [isComparingAges, setIsComparingAges] = useState(false);
  const [compareSamples, setCompareSamples] = useState<AgeCompareSample[]>([]);
  const [compareEngineNote, setCompareEngineNote] = useState<string | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [playingAge, setPlayingAge] = useState<number | null>(null);
  const compareAudioRef = useRef<HTMLAudioElement | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (compareAudioRef.current) {
        compareAudioRef.current.pause();
        compareAudioRef.current = null;
      }
    };
  }, [onClose]);

  const handleRunAgeComparison = async () => {
    const cleanText = compareSentence.trim();
    if (!cleanText) return;
    if (compareAudioRef.current) {
      compareAudioRef.current.pause();
      compareAudioRef.current = null;
    }
    setPlayingAge(null);
    setCompareError(null);
    setIsComparingAges(true);
    setCompareSamples((prev) => {
      prev.forEach((item) => URL.revokeObjectURL(item.audioUrl));
      return [];
    });

    try {
      for (const age of AGE_COMPARISON_PRESETS) {
        const res = await postApiJson<{
          engineNote?: string;
          samples: Array<{
            age: number;
            stageLabel: string;
            audioBase64: string;
            mimeType: string;
            byteLength: number;
            directionSummary: string;
          }>;
        }>("/api/voice/age-compare", {
          text: cleanText,
          voiceName: character.baseVoice,
          ages: [age],
          voiceDepth: character.depth,
          vocalTexture: character.texture || "natural",
          deliveryStyle: character.deliveryStyle || "Storytelling",
          emotion: compareEmotion || undefined,
          style: character.style,
          sampleVocalSummary: character.sampleVocalSummary,
          languageMode,
          banglaDialect,
        });

        const first = res.samples?.[0];
        if (first) {
          const { blobUrl } = base64ToBlobUrl(
            first.audioBase64,
            first.mimeType || "audio/wav"
          );
          const sample: AgeCompareSample = {
            age: first.age,
            stageLabel: first.stageLabel,
            audioUrl: blobUrl,
            durationSec: Math.max(0.5, (first.byteLength - 44) / 48000),
            byteLength: first.byteLength,
            directionSummary: first.directionSummary,
          };
          setCompareSamples((prev) => [...prev, sample]);
        }
        if (res.engineNote) {
          setCompareEngineNote(res.engineNote);
        }
      }
    } catch (err: unknown) {
      setCompareError(
        err instanceof Error ? err.message : "Age comparison audition failed."
      );
    } finally {
      setIsComparingAges(false);
    }
  };

  const handleTogglePlayCompare = (sample: AgeCompareSample) => {
    if (playingAge === sample.age && compareAudioRef.current) {
      compareAudioRef.current.pause();
      compareAudioRef.current.currentTime = 0;
      compareAudioRef.current = null;
      setPlayingAge(null);
      return;
    }
    if (compareAudioRef.current) {
      compareAudioRef.current.pause();
      compareAudioRef.current = null;
    }
    const audio = new Audio(sample.audioUrl);
    audio.onended = () => setPlayingAge(null);
    compareAudioRef.current = audio;
    void audio.play().catch(() => setPlayingAge(null));
    setPlayingAge(sample.age);
  };

  const defaultProfile = character.defaultVoiceKey
    ? getVoiceProfile(character.defaultVoiceKey)
    : null;
  const activeDepthInfo = getVoiceDepthOption(character.depth);
  const tagPreviewName = character.name.trim() || "Character";

  const analyzeAndApplyBlob = async (blob: Blob, fileName: string) => {
    setSampleError(null);
    setSampleStatus(null);
    setIsAnalyzingSample(true);

    try {
      const arrayBuf = await blob.arrayBuffer();
      const previewUrl = URL.createObjectURL(blob);

      let audioBase64 = "";
      let mimeType = blob.type || "audio/wav";

      try {
        const decoded = await decodeAudioBuffer(arrayBuf.slice(0));
        const compact = await encodeCompactAnalysisWav(decoded, 24);
        audioBase64 = compact.base64;
        mimeType = compact.mimeType;
      } catch {
        audioBase64 = arrayBufferToBase64(arrayBuf);
      }

      const data = await postApiJson<ReferenceProfile>(
        "/api/voice/analyze-reference",
        {
          audioBase64,
          mimeType,
        }
      );

      const recommendedVoice: VoiceName = data.recommendedVoice || character.baseVoice;
      const matchedProfile = getVoiceProfile(recommendedVoice);
      const nextDepth = (
        data.suggestedDepth && data.suggestedDepth >= 1 && data.suggestedDepth <= 5
          ? data.suggestedDepth
          : matchedProfile.defaultDepth
      ) as VoiceDepth;

      onUpdate({
        baseVoice: recommendedVoice,
        register: matchedProfile.register,
        age: data.estimatedAge || character.age,
        depth: nextDepth,
        style: data.suggestedStyle || character.style,
        sampleName: fileName,
        sampleAudioUrl: previewUrl,
        sampleVocalSummary: data.vocalSummary,
        sampleSuggestedSpeed: data.suggestedSpeed,
        sampleSuggestedEq: data.suggestedEq,
      });

      setSampleStatus(
        `Matched sample: ${matchedProfile.register}, ${data.estimatedAge}y, Depth ${nextDepth}/5.`
      );
    } catch (err: unknown) {
      setSampleError(
        err instanceof Error
          ? err.message
          : "Could not analyze voice sample. Try a short 5–20s clip."
      );
    } finally {
      setIsAnalyzingSample(false);
    }
  };

  const requestAnalyzeAndApplyBlob = (blob: Blob, fileName: string) => {
    if (onRequestApiConfirmation) {
      onRequestApiConfirmation({
        title: "Analyze Character Voice Sample",
        description: `Analyze "${fileName}" to auto-detect timber, age, depth, and delivery style for ${tagPreviewName}.`,
        creditPool: "text-ai",
        modelName: "gemini-4-hydrogen",
        estimatedCalls: 1,
        callUnit: "analysis call",
        onConfirm: () => analyzeAndApplyBlob(blob, fileName),
      });
    } else {
      void analyzeAndApplyBlob(blob, fileName);
    }
  };

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 40 * 1024 * 1024) {
      setSampleError("Character voice sample must be under 40 MB.");
      return;
    }
    requestAnalyzeAndApplyBlob(file, file.name);
  };

  const handleStartRecording = async () => {
    setSampleError(null);
    setSampleStatus(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setIsRecording(false);
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (blob.size > 0) {
          requestAnalyzeAndApplyBlob(
            blob,
            `${tagPreviewName}-mic-sample.webm`
          );
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      setSampleError("Microphone access denied or unavailable.");
    }
  };

  const handleStopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  };

  const handleResetNameOnly = () => {
    if (defaultProfile) {
      onUpdate({
        name: defaultProfile.characterName,
        banglaName: defaultProfile.banglaName,
      });
    } else {
      onUpdate({ name: "Custom Character", banglaName: "" });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Design voice for ${tagPreviewName}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-xl border border-[#262D3E] bg-[#11141C] text-[#F4F5F7] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="h-14 shrink-0 px-5 border-b border-[#1E2330] bg-[#10131A] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[#F4F5F7] truncate">
              Character Voice Designer · {tagPreviewName}
            </h2>
            <p className="text-[11px] text-[#7F889B] font-mono truncate">
              Script Tag: &lt;{tagPreviewName}&gt;...&lt;/{tagPreviewName}&gt;
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onResetCharacter}
              title="Reset this character's name, voice, age, depth, style & sample"
              className="h-7 px-2.5 inline-flex items-center gap-1 rounded-md border border-[#262C3A] bg-[#161A24] hover:border-[#E59A3C]/60 text-[11px] font-medium text-[#C5CBD6] hover:text-[#F0AD54] transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Character</span>
            </button>

            {!character.isDefault && onDeleteCharacter && (
              <button
                type="button"
                onClick={onDeleteCharacter}
                title="Delete custom character"
                className="h-7 px-2 inline-flex items-center gap-1 rounded-md border border-[#3B2024] bg-[#1E1215] hover:border-[#F87171]/60 text-[11px] font-medium text-[#FCA5A5] transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close character designer"
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#8A93A5] hover:text-[#F4F5F7] hover:bg-[#1C212E] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-5 space-y-5">
          {/* 1. Identity & Script Tag Name */}
          <section className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#C5CBD6]">
                Character Name &amp; Tag
              </span>
              <button
                type="button"
                onClick={handleResetNameOnly}
                className="text-[11px] text-[#8A93A5] hover:text-[#F0AD54] inline-flex items-center gap-1 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset Name</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="char-name-input"
                  className="block text-[11px] text-[#8A93A5]"
                >
                  Character Name (English or বাংলা)
                </label>
                <input
                  id="char-name-input"
                  type="text"
                  value={character.name}
                  onChange={(e) => onUpdate({ name: e.target.value })}
                  placeholder="e.g. রহিম, মিসির আলি, Kabir"
                  className="w-full h-9 px-3 rounded-lg bg-[#0C0E12] border border-[#252B3B] text-sm text-[#F4F5F7] placeholder:text-[#5B6476] focus:outline-none focus:border-[#E59A3C]"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="char-bangla-alias"
                  className="block text-[11px] text-[#8A93A5]"
                >
                  Optional Bangla Alias / Subtitle (also matches as tag)
                </label>
                <input
                  id="char-bangla-alias"
                  type="text"
                  value={character.banglaName}
                  onChange={(e) => onUpdate({ banglaName: e.target.value })}
                  placeholder="e.g. গোয়েন্দা কবির"
                  className="w-full h-9 px-3 rounded-lg bg-[#0C0E12] border border-[#252B3B] text-sm text-[#F4F5F7] placeholder:text-[#5B6476] focus:outline-none focus:border-[#E59A3C]"
                />
              </div>
            </div>

            <p className="text-[11px] text-[#7F889B] leading-relaxed">
              Write{" "}
              <code className="font-mono text-[#F0AD54]">
                &lt;{tagPreviewName}&gt;
              </code>{" "}
              before any line or wrap{" "}
              <code className="font-mono text-[#F0AD54]">
                &lt;{tagPreviewName}&gt;&lt;Suspense&gt;...&lt;/Suspense&gt;&lt;/{tagPreviewName}&gt;
              </code>{" "}
              in Voice Studio. Tag names are never spoken aloud.
            </p>
          </section>

          {/* 2. Voice Timber, Age & Depth */}
          <section className="pt-4 border-t border-[#1E2330] space-y-4">
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[#C5CBD6]">
                Base Voice Timber
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {VOICE_PROFILES.map((vp) => {
                  const active = character.baseVoice === vp.name;
                  return (
                    <button
                      key={vp.name}
                      type="button"
                      onClick={() =>
                        onUpdate({
                          baseVoice: vp.name,
                          register: vp.register,
                        })
                      }
                      className={`p-2 rounded-lg border text-left transition-colors ${
                        active
                          ? "border-[#E59A3C] bg-[#1C2130] text-[#F4F5F7]"
                          : "border-[#222736] bg-[#0C0E12] text-[#9AA3B2] hover:border-[#343C50] hover:text-[#F4F5F7]"
                      }`}
                    >
                      <div className="text-xs font-semibold truncate">
                        {vp.register}
                      </div>
                      <div className="text-[10px] text-[#7E879A] truncate mt-0.5">
                        {vp.characterName} · {vp.name}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Age & Depth side-by-side */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Age */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <label
                    htmlFor="modal-char-age"
                    className="text-xs font-semibold text-[#C5CBD6]"
                  >
                    Voice Age
                  </label>
                  <span className="text-xs font-mono tabular-nums text-[#F0AD54]">
                    {character.age}y ·{" "}
                    <span className="font-sans text-[#9AA3B2]">
                      {getAgeStageLabel(character.age)}
                    </span>
                  </span>
                </div>
                <input
                  id="modal-char-age"
                  type="range"
                  min={AGE_MIN}
                  max={AGE_MAX}
                  step={AGE_STEP}
                  value={character.age}
                  onChange={(e) => onUpdate({ age: Number(e.target.value) })}
                  className="w-full accent-[#E59A3C] cursor-pointer"
                />
                <div className="flex justify-between text-[10px] font-mono tabular-nums text-[#6F788C]">
                  <span>10y</span>
                  <span>20y</span>
                  <span>35y</span>
                  <span>50y</span>
                  <span>70y</span>
                  <span>85y</span>
                </div>
              </div>

              {/* Depth */}
              <div className="space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-[#C5CBD6]">
                    Voice Depth (গভীরতা)
                  </span>
                  <span className="text-xs text-[#F0AD54] truncate">
                    {activeDepthInfo.label} ({activeDepthInfo.banglaLabel})
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1 p-0.5 rounded-lg bg-[#0C0E12] border border-[#222736]">
                  {VOICE_DEPTH_OPTIONS.map((opt) => {
                    const active = character.depth === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        title={opt.description}
                        onClick={() => onUpdate({ depth: opt.value })}
                        className={`h-8 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                          active
                            ? "bg-[#E59A3C] text-[#0C0E12] font-semibold"
                            : "text-[#8A93A5] hover:text-[#F4F5F7] hover:bg-[#191E2A]"
                        }`}
                      >
                        {opt.shortLabel}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[10px] text-[#7E879A]">
                  {activeDepthInfo.description}
                </p>
              </div>
            </div>

            {/* Vocal Texture (9 presets) & Default Delivery Style (13 styles) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-[#C5CBD6]">
                  Vocal Texture (9 Presets)
                </span>
                <div className="flex flex-wrap gap-1">
                  {VOCAL_TEXTURE_OPTIONS.map((tex) => {
                    const active = (character.texture || "natural") === tex.id;
                    return (
                      <button
                        key={tex.id}
                        type="button"
                        title={`${tex.label} (${tex.banglaLabel}): ${tex.description}`}
                        onClick={() =>
                          onUpdate({ texture: tex.id as VocalTexture })
                        }
                        className={`px-2 py-1 rounded-md border text-[11px] transition-colors whitespace-nowrap ${
                          active
                            ? "border-[#E59A3C] bg-[#E59A3C]/15 text-[#F0AD54] font-medium"
                            : "border-[#232836] bg-[#0C0E12] text-[#9AA3B2] hover:text-[#F4F5F7]"
                        }`}
                      >
                        {tex.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="modal-char-delivery"
                  className="block text-xs font-semibold text-[#C5CBD6]"
                >
                  Default Delivery Style
                </label>
                <select
                  id="modal-char-delivery"
                  value={character.deliveryStyle || "Storytelling"}
                  onChange={(e) =>
                    onUpdate({
                      deliveryStyle: e.target.value as VoiceDeliveryTagName,
                    })
                  }
                  className="w-full h-9 px-2.5 rounded-lg bg-[#0C0E12] border border-[#252B3B] text-xs text-[#F4F5F7] focus:outline-none focus:border-[#E59A3C]"
                >
                  {VOICE_DELIVERY_TAGS.map((opt) => (
                    <option key={opt.tag} value={opt.tag}>
                      {opt.label} ({opt.banglaHint})
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-[#7E879A]">
                  Combines naturally with any inline &lt;Emotion&gt; tag in your script.
                </p>
              </div>
            </div>

            {/* Voice Design Prompt */}
            <div className="space-y-2">
              <label
                htmlFor="modal-char-style"
                className="block text-xs font-semibold text-[#C5CBD6]"
              >
                Voice Design &amp; Delivery Personality
              </label>
              <textarea
                id="modal-char-style"
                rows={2}
                value={character.style}
                onChange={(e) => onUpdate({ style: e.target.value })}
                placeholder="Describe how this character speaks (tone, emotion, cadence, roughness, accent)..."
                className="w-full px-3 py-2 rounded-lg bg-[#0C0E12] border border-[#252B3B] text-xs text-[#F4F5F7] placeholder:text-[#5B6476] leading-relaxed focus:outline-none focus:border-[#E59A3C] resize-none"
              />
              <div className="flex flex-wrap gap-1.5">
                {STYLE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onUpdate({ style: preset.direction })}
                    className={`px-2 py-1 rounded-md border text-[11px] transition-colors whitespace-nowrap ${
                      character.style.trim() === preset.direction.trim()
                        ? "border-[#E59A3C]/70 bg-[#E59A3C]/12 text-[#F0AD54]"
                        : "border-[#232836] bg-[#14171F] text-[#9AA3B2] hover:text-[#F4F5F7]"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* 2b. Side-by-Side Age & Voice Comparison (20y / 35y / 50y / 70y) */}
          <section className="pt-4 border-t border-[#1E2330] space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-[#C5CBD6]">
                  Age &amp; Voice Comparison (20y · 35y · 50y · 70y)
                </h3>
                <p className="text-[11px] text-[#7E879A] mt-0.5">
                  Audition the exact same sentence with the same voice identity &amp;
                  emotion across four vocal maturity stages before picking an age.
                </p>
              </div>
              <button
                type="button"
                disabled={isComparingAges || isBusy || !compareSentence.trim()}
                onClick={() => {
                  if (onRequestApiConfirmation) {
                    onRequestApiConfirmation({
                      title: "Age & Voice Comparison (4 Ages)",
                      description: `Generate 4 short audition clips (20y, 35y, 50y, 70y) for ${tagPreviewName} so you can compare vocal maturity side-by-side.`,
                      creditPool: "voice-tts",
                      modelName: "gemini-3.8-flash-lite-tts",
                      estimatedCalls: AGE_COMPARISON_PRESETS.length,
                      callUnit: "TTS calls",
                      onConfirm: () => handleRunAgeComparison(),
                    });
                  } else {
                    void handleRunAgeComparison();
                  }
                }}
                className="h-8 px-3 rounded-lg bg-[#E59A3C]/15 border border-[#E59A3C]/60 hover:bg-[#E59A3C]/25 disabled:opacity-45 text-[11px] font-semibold text-[#F0AD54] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                {isComparingAges ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Comparing 4 Ages…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Compare 20y · 35y · 50y · 70y</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                type="text"
                value={compareSentence}
                onChange={(e) => setCompareSentence(e.target.value)}
                placeholder="Enter a Bengali sentence to compare..."
                aria-label="Age comparison test sentence"
                className="sm:col-span-3 h-8 px-2.5 rounded-lg bg-[#0C0E12] border border-[#252B3B] text-xs text-[#F4F5F7] focus:outline-none focus:border-[#E59A3C]"
              />
              <select
                value={compareEmotion}
                onChange={(e) => setCompareEmotion(e.target.value)}
                aria-label="Comparison emotion"
                className="h-8 px-2 rounded-lg bg-[#0C0E12] border border-[#252B3B] text-xs text-[#CBD5E1] focus:outline-none focus:border-[#E59A3C]"
              >
                <option value="">Neutral / Character</option>
                {EMOTION_TAGS.map((em) => (
                  <option key={em.tag} value={em.tag}>
                    {em.label} ({em.banglaHint})
                  </option>
                ))}
              </select>
            </div>

            {compareError && (
              <p className="text-xs text-[#FCA5A5] bg-[#211114] border border-[#5B2127] rounded-lg px-3 py-2">
                {compareError}
              </p>
            )}

            {compareSamples.length > 0 && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {compareSamples.map((s) => {
                    const isCurrentPlaying = playingAge === s.age;
                    const isPicked = character.age === s.age;
                    return (
                      <div
                        key={s.age}
                        className={`p-2.5 rounded-lg border space-y-2 ${
                          isPicked
                            ? "border-[#E59A3C] bg-[#1A1F2D]"
                            : "border-[#222838] bg-[#0C0E12]"
                        }`}
                      >
                        <div className="flex items-baseline justify-between">
                          <span className="text-xs font-mono font-semibold text-[#F0AD54]">
                            {s.age}y
                          </span>
                          <span className="text-[10px] font-mono text-[#7E879A]">
                            {s.durationSec.toFixed(1)}s
                          </span>
                        </div>
                        <p className="text-[10px] text-[#9AA3B2] truncate">
                          {s.stageLabel}
                        </p>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleTogglePlayCompare(s)}
                            className={`flex-1 h-7 rounded text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors ${
                              isCurrentPlaying
                                ? "bg-[#E59A3C] text-[#0C0E12]"
                                : "bg-[#181D29] text-[#E2E8F0] hover:bg-[#22293A]"
                            }`}
                          >
                            {isCurrentPlaying ? (
                              <Square className="w-2.5 h-2.5 fill-current" />
                            ) : (
                              <Play className="w-2.5 h-2.5 fill-current" />
                            )}
                            <span>{isCurrentPlaying ? "Stop" : "Play"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdate({ age: s.age })}
                            className="h-7 px-2 rounded border border-[#2A3142] text-[10px] text-[#CBD5E1] hover:text-[#F0AD54] hover:border-[#E59A3C]/60"
                          >
                            Use
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="text-[10px] text-[#7E879A] leading-relaxed">
                  {compareEngineNote ||
                    "Auditions use AI vocal age & maturity direction on the selected voice timbre — distinct from acoustic pitch shifting in Mastering."}
                </p>
              </div>
            )}
          </section>

          {/* 3. Per-Character Reference Voice Sample */}
          <section className="pt-4 border-t border-[#1E2330] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold text-[#C5CBD6]">
                  Character Voice Sample (ভয়েস স্যাম্পল ম্যাচিং)
                </h3>
                <p className="text-[11px] text-[#7E879A] mt-0.5">
                  Upload or record a sample voice for this character—auto-matches
                  timber, age, depth, and delivery style.
                </p>
              </div>
              {character.sampleVocalSummary && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({
                      sampleName: undefined,
                      sampleAudioUrl: undefined,
                      sampleVocalSummary: undefined,
                      sampleSuggestedSpeed: undefined,
                      sampleSuggestedEq: undefined,
                    });
                    setSampleStatus(null);
                  }}
                  className="text-[11px] text-[#FCA5A5] hover:text-white whitespace-nowrap shrink-0"
                >
                  Clear Sample
                </button>
              )}
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                void handleFileUpload(e.target.files?.[0]);
                e.target.value = "";
              }}
            />

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isAnalyzingSample || isRecording}
                onClick={() => fileInputRef.current?.click()}
                className="h-9 px-3.5 inline-flex items-center gap-2 rounded-lg border border-[#2A3142] bg-[#161B26] hover:border-[#E59A3C]/60 text-xs font-medium text-[#F4F5F7] disabled:opacity-45 transition-colors whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 text-[#E59A3C]" />
                <span>Upload Voice Sample</span>
              </button>

              {!isRecording ? (
                <button
                  type="button"
                  disabled={isAnalyzingSample}
                  onClick={() => void handleStartRecording()}
                  className="h-9 px-3.5 inline-flex items-center gap-2 rounded-lg border border-[#2A3142] bg-[#161B26] hover:border-[#E59A3C]/60 text-xs font-medium text-[#F4F5F7] disabled:opacity-45 transition-colors whitespace-nowrap"
                >
                  <Mic className="w-3.5 h-3.5 text-[#E59A3C]" />
                  <span>Record Mic Sample</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleStopRecording}
                  className="h-9 px-3.5 inline-flex items-center gap-2 rounded-lg border border-[#F87171]/60 bg-[#2A1519] text-xs font-semibold text-[#FCA5A5] transition-colors whitespace-nowrap"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span className="font-mono tabular-nums">
                    Stop Recording ({recordSeconds}s)
                  </span>
                </button>
              )}

              {isAnalyzingSample && (
                <span className="inline-flex items-center gap-1.5 text-xs text-[#F0AD54]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Analyzing sample voice...</span>
                </span>
              )}
            </div>

            {sampleError && (
              <p className="text-xs text-[#FCA5A5] bg-[#211114] border border-[#5B2127] rounded-lg px-3 py-2">
                {sampleError}
              </p>
            )}

            {sampleStatus && (
              <p className="text-xs text-[#86EFAC] bg-[#101F17] border border-[#243B2E] rounded-lg px-3 py-2 flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#4ADE80]" />
                <span>{sampleStatus}</span>
              </p>
            )}

            {character.sampleVocalSummary && (
              <div className="p-3 rounded-lg bg-[#0C0E12] border border-[#222838] space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-[#F0AD54] inline-flex items-center gap-1.5 truncate">
                    <Volume2 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {character.sampleName || "Matched Voice Sample"}
                    </span>
                  </span>
                  {character.sampleSuggestedSpeed && (
                    <span className="text-[11px] font-mono tabular-nums text-[#8A93A5] shrink-0">
                      Rec. Speed {character.sampleSuggestedSpeed.toFixed(2)}×
                    </span>
                  )}
                </div>

                {character.sampleAudioUrl && (
                  <audio
                    controls
                    src={character.sampleAudioUrl}
                    className="w-full h-8"
                  />
                )}

                <p className="text-[11px] text-[#B8C0CE] leading-relaxed">
                  {character.sampleVocalSummary}
                </p>
              </div>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="h-14 shrink-0 px-5 border-t border-[#1E2330] bg-[#10131A] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isBusy || isAnalyzingSample}
              onClick={onAudition}
              className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#2A3142] bg-[#161B26] hover:border-[#E59A3C]/60 text-xs font-medium text-[#F4F5F7] disabled:opacity-45 transition-colors whitespace-nowrap"
            >
              {isAuditioning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E59A3C]" />
              ) : (
                <Play className="w-3 h-3 fill-current text-[#E59A3C]" />
              )}
              <span>Audition Voice</span>
            </button>

            {onInsertTag && (
              <button
                type="button"
                onClick={() => {
                  onInsertTag(tagPreviewName);
                  onClose();
                }}
                className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#2A3142] bg-[#141822] hover:border-[#E59A3C]/60 text-xs font-medium text-[#F0AD54] transition-colors whitespace-nowrap"
              >
                <span>Insert &lt;{tagPreviewName}&gt;</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 inline-flex items-center gap-1.5 rounded-lg bg-[#E59A3C] hover:bg-[#F0AD54] text-[#0C0E12] text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Save &amp; Use Character</span>
          </button>
        </div>
      </div>
    </div>
  );
}
