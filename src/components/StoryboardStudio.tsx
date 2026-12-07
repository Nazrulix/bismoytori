import { useRef, useState } from "react";
import {
  Archive,
  Check,
  Clock,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Palette,
  RefreshCw,
  Sparkles,
  Square,
  Upload,
  Wand2,
} from "lucide-react";
import type {
  StoryboardAspectRatio,
  StoryboardImageModel,
  StoryboardPlan,
  StoryboardScene,
} from "../types/voice";
import { formatDurationHuman } from "../utils/audio";

const VISUAL_STYLES = [
  "Cinematic Film Still (35mm realistic lighting)",
  "Bengali Literary Painted Illustration (warm atmospheric)",
  "Moody Atmospheric Noir (chiaroscuro shadows)",
  "Lush Watercolor Storybook Art",
  "Stylized 3D Animated Feature Film",
  "Documentary Realistic Photography",
] as const;

const ASPECT_RATIOS: { id: StoryboardAspectRatio; label: string; hint: string }[] = [
  { id: "16:9", label: "16:9", hint: "YouTube / Landscape" },
  { id: "9:16", label: "9:16", hint: "Reels / Shorts" },
  { id: "1:1", label: "1:1", hint: "Square" },
  { id: "4:3", label: "4:3", hint: "Classic Film" },
];

const SCENE_DURATIONS = [5, 6, 8, 10] as const;

interface StoryboardStudioProps {
  script: string;
  audioDurationSec: number;
  plan: StoryboardPlan | null;
  isPlanning: boolean;
  isGeneratingBatch: boolean;
  isBundlingAll: boolean;
  sceneDurationSec: number;
  aspectRatio: StoryboardAspectRatio;
  visualStyle: string;
  imageModel: StoryboardImageModel;
  onSceneDurationChange: (sec: number) => void;
  onAspectRatioChange: (ratio: StoryboardAspectRatio) => void;
  onVisualStyleChange: (style: string) => void;
  onImageModelChange: (model: StoryboardImageModel) => void;
  onCreatePlan: () => void;
  onGenerateSceneImage: (sceneId: string) => void;
  onGenerateAllImages: () => void;
  onStopBatchGeneration: () => void;
  onUploadSceneImage: (sceneId: string, file: File) => void;
  onUpdateScenePrompt: (
    sceneId: string,
    patch: Partial<Pick<StoryboardScene, "imagePrompt" | "veoMotionPrompt">>
  ) => void;
  onDownloadSceneImage: (scene: StoryboardScene) => void;
  onDownloadAllBundle: () => void;
}

function formatTimelineSpan(startSec: number, endSec: number): string {
  const fmt = (sec: number) => {
    const s = Math.max(0, Math.round(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  };
  return `${fmt(startSec)} – ${fmt(endSec)}`;
}

export function StoryboardStudio({
  script,
  audioDurationSec,
  plan,
  isPlanning,
  isGeneratingBatch,
  isBundlingAll,
  sceneDurationSec,
  aspectRatio,
  visualStyle,
  imageModel,
  onSceneDurationChange,
  onAspectRatioChange,
  onVisualStyleChange,
  onImageModelChange,
  onCreatePlan,
  onGenerateSceneImage,
  onGenerateAllImages,
  onStopBatchGeneration,
  onUploadSceneImage,
  onUpdateScenePrompt,
  onDownloadSceneImage,
  onDownloadAllBundle,
}: StoryboardStudioProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const uploadInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const generatedCount = plan
    ? plan.scenes.filter((s) => Boolean(s.imageDataUrl)).length
    : 0;
  const totalScenes = plan?.scenes.length ?? 0;

  const copyText = (key: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(key);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  const handleCopyAllPrompts = () => {
    if (!plan) return;
    const lines: string[] = [
      `STORYBOARD: ${plan.storyTitle}`,
      `ART DIRECTION: ${plan.artDirection}`,
      `CHARACTER VISUALS: ${plan.characterVisuals}`,
      `COLOR PALETTE: ${plan.colorPalette}`,
      `INTERVAL: ${plan.sceneDurationSec}s | ASPECT RATIO: ${plan.aspectRatio}`,
      "",
    ];
    for (const s of plan.scenes) {
      lines.push(
        `================================================================`,
        `#${String(s.index).padStart(3, "0")} | ${formatTimelineSpan(s.startSec, s.endSec)} (${s.durationSec}s) | FILE: ${s.fileBaseName}.png`,
        `NARRATION: ${s.narrationExcerpt}`,
        `IMAGE PROMPT (Nano Banana / Imagen / Flow):`,
        s.imagePrompt,
        `GOOGLE FLOW / VEO MOTION PROMPT:`,
        s.veoMotionPrompt,
        ""
      );
    }
    copyText("all-prompts", lines.join("\n"));
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#0C0E12] overflow-hidden">
      {/* Top Controls Bar */}
      <div className="shrink-0 px-4 sm:px-5 py-2.5 border-b border-[#1E2330] bg-[#10131A] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Scene Interval Selector */}
          <div className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#E59A3C]" />
            <span className="text-[11px] text-[#8A93A5]">Interval:</span>
            <div className="inline-flex p-0.5 rounded-md bg-[#0C0E12] border border-[#232836]">
              {SCENE_DURATIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onSceneDurationChange(sec)}
                  className={`h-6 px-2 rounded text-[11px] font-mono font-medium transition-colors ${
                    sceneDurationSec === sec
                      ? "bg-[#222838] text-[#F0AD54]"
                      : "text-[#8A93A5] hover:text-[#F4F5F7]"
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          {/* Aspect Ratio */}
          <div className="inline-flex p-0.5 rounded-md bg-[#0C0E12] border border-[#232836]">
            {ASPECT_RATIOS.map((r) => (
              <button
                key={r.id}
                type="button"
                title={r.hint}
                onClick={() => onAspectRatioChange(r.id)}
                className={`h-6 px-2 rounded text-[11px] font-mono font-medium transition-colors ${
                  aspectRatio === r.id
                    ? "bg-[#222838] text-[#F0AD54]"
                    : "text-[#8A93A5] hover:text-[#F4F5F7]"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          {/* Visual Style */}
          <select
            aria-label="Storyboard visual art style"
            value={visualStyle}
            onChange={(e) => onVisualStyleChange(e.target.value)}
            className="h-7 max-w-[230px] px-2 rounded-md border border-[#232836] bg-[#141822] text-[11px] text-[#E6EAF2] focus:outline-none focus:border-[#E59A3C]"
          >
            {VISUAL_STYLES.map((style) => (
              <option key={style} value={style} className="bg-[#141822]">
                {style}
              </option>
            ))}
          </select>

          {/* Image Model */}
          <select
            aria-label="Image generation model"
            value={imageModel}
            onChange={(e) =>
              onImageModelChange(e.target.value as StoryboardImageModel)
            }
            className="h-7 px-2 rounded-md border border-[#232836] bg-[#141822] text-[11px] text-[#F0AD54] font-medium focus:outline-none focus:border-[#E59A3C]"
          >
            <option value="gemini-3.1-flash-lite-image" className="bg-[#141822]">
              Gemini Flash Image (Fast)
            </option>
            <option value="gemini-nano-banana-2.1" className="bg-[#141822]">
              Nano Banana 2.1 (HD Pro)
            </option>
          </select>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={isPlanning || !script.trim()}
            onClick={onCreatePlan}
            className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md bg-[#E59A3C] hover:bg-[#F0AD54] text-[#0C0E12] text-xs font-semibold disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            {isPlanning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Planning Scenes...</span>
              </>
            ) : (
              <>
                <Wand2 className="w-3.5 h-3.5" />
                <span>{plan ? "Rebuild Timeline" : "Create Picture Plan"}</span>
              </>
            )}
          </button>

          {plan && plan.scenes.length > 0 && (
            <>
              {isGeneratingBatch ? (
                <button
                  type="button"
                  onClick={onStopBatchGeneration}
                  className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md border border-[#5B2127] bg-[#211114] text-[#FCA5A5] hover:bg-[#2E161B] text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>
                    Stop ({generatedCount}/{totalScenes})
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isPlanning}
                  onClick={onGenerateAllImages}
                  className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md border border-[#E59A3C]/50 bg-[#E59A3C]/12 hover:bg-[#E59A3C]/22 text-[#F0AD54] text-xs font-medium transition-colors whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>
                    Generate All Images ({generatedCount}/{totalScenes})
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={handleCopyAllPrompts}
                title="Copy all sequential image & Google Flow / Veo motion prompts for CapCut"
                className="h-8 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-[#252B3B] bg-[#141822] hover:border-[#3A4358] text-xs text-[#D0D5DF] hover:text-[#F4F5F7] transition-colors whitespace-nowrap"
              >
                {copiedId === "all-prompts" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-[#86EFAC]" />
                    <span className="text-[#86EFAC]">Copied All</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-[#8A93A5]" />
                    <span>Copy Flow / Veo Prompts</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isBundlingAll}
                onClick={onDownloadAllBundle}
                title="Download ZIP containing all sequential timeline images + Voice, Music, SFX, Full Mix + CapCut timeline prompts"
                className="h-8 px-3 inline-flex items-center gap-1.5 rounded-md border border-[#2E4A39] bg-[#14231B] hover:bg-[#1B3126] text-[#86EFAC] text-xs font-semibold disabled:opacity-45 transition-colors whitespace-nowrap"
              >
                {isBundlingAll ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Archive className="w-3.5 h-3.5" />
                )}
                <span>Download All (.ZIP)</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-4 sm:p-5 space-y-4">
        {!plan && !isPlanning && (
          <div className="max-w-2xl mx-auto mt-10 p-6 rounded-xl border border-[#1E2432] bg-[#10131A] text-center space-y-3">
            <div className="mx-auto h-11 w-11 rounded-lg bg-[#E59A3C]/12 border border-[#E59A3C]/30 flex items-center justify-center">
              <Film className="w-5 h-5 text-[#E59A3C]" />
            </div>
            <h2 className="text-base font-semibold text-[#F4F5F7]">
              Picture Storytelling &amp; CapCut Timeline Studio
            </h2>
            <p className="text-xs text-[#9AA3B2] leading-relaxed max-w-lg mx-auto">
              Turn your story into sequential{" "}
              <span className="text-[#F0AD54] font-medium">
                {sceneDurationSec}-second visual scenes
              </span>{" "}
              {audioDurationSec > 0
                ? `(synced to your ${formatDurationHuman(audioDurationSec)} generated audio)`
                : "(auto-timed to Bengali narration pace)"}
              . Every image is named chronologically (e.g.{" "}
              <code className="font-mono text-[#D0D5DF]">
                001_00m00s-00m0{sceneDurationSec}s_scene.png
              </code>
              ) so you can drop them straight into CapCut, Premiere, or DaVinci.
            </p>
            <p className="text-[11px] text-[#7E879A] max-w-lg mx-auto">
              Generate pictures right here with Gemini Image models, OR copy the
              tailored{" "}
              <span className="text-[#D0D5DF] font-medium">
                Google Flow / Veo prompts
              </span>{" "}
              and upload your renders into each slot — then export everything
              together in one master <code className="font-mono">.ZIP</code>{" "}
              bundle.
            </p>
            <div className="pt-2">
              <button
                type="button"
                disabled={!script.trim()}
                onClick={onCreatePlan}
                className="h-9 px-4 inline-flex items-center gap-2 rounded-lg bg-[#E59A3C] hover:bg-[#F0AD54] text-[#0C0E12] text-xs font-semibold disabled:opacity-40 transition-colors"
              >
                <Wand2 className="w-4 h-4" />
                <span>Create {sceneDurationSec}s Picture Plan from Script</span>
              </button>
              {!script.trim() && (
                <p className="text-[11px] text-[#FCA5A5] mt-2">
                  Paste or write a story in Voice Studio first.
                </p>
              )}
            </div>
          </div>
        )}

        {isPlanning && (
          <div className="max-w-xl mx-auto mt-12 p-6 rounded-xl border border-[#23293A] bg-[#10131A] flex flex-col items-center gap-3 text-center">
            <Loader2 className="w-6 h-6 animate-spin text-[#E59A3C]" />
            <p className="text-sm font-semibold text-[#F4F5F7]">
              Directing your visual storyboard…
            </p>
            <p className="text-xs text-[#8A93A5]">
              Breaking the story into {sceneDurationSec}-second beats, building
              a consistent Visual Bible, and crafting sequential CapCut filenames
              and Google Flow / Veo prompts.
            </p>
          </div>
        )}

        {plan && !isPlanning && (
          <>
            {/* Visual Bible Banner */}
            <div className="p-3.5 rounded-xl border border-[#222838] bg-[#10131A] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Palette className="w-4 h-4 text-[#E59A3C]" />
                  <h2 className="text-sm font-semibold text-[#F4F5F7]">
                    {plan.storyTitle}
                  </h2>
                  <span className="text-[11px] font-mono text-[#F0AD54]">
                    {plan.scenes.length} scenes · {plan.sceneDurationSec}s each ·{" "}
                    ~{formatDurationHuman(plan.totalEstimatedSec)}
                  </span>
                </div>
                <span className="text-[11px] text-[#8A93A5]">
                  Drag exported <code className="font-mono text-[#D0D5DF]">01_images_timeline/</code> straight into CapCut
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
                <div className="p-2 rounded-lg bg-[#0C0E12] border border-[#1E2330]">
                  <span className="block text-[10px] uppercase tracking-wider text-[#7E879A] font-semibold mb-0.5">
                    Art Direction
                  </span>
                  <p className="text-[#D0D5DF] leading-snug">
                    {plan.artDirection}
                  </p>
                </div>
                <div className="p-2 rounded-lg bg-[#0C0E12] border border-[#1E2330]">
                  <span className="block text-[10px] uppercase tracking-wider text-[#7E879A] font-semibold mb-0.5">
                    Character Continuity
                  </span>
                  <p className="text-[#D0D5DF] leading-snug">
                    {plan.characterVisuals}
                  </p>
                </div>
                <div className="p-2 rounded-lg bg-[#0C0E12] border border-[#1E2330]">
                  <span className="block text-[10px] uppercase tracking-wider text-[#7E879A] font-semibold mb-0.5">
                    Color &amp; Lighting Palette
                  </span>
                  <p className="text-[#D0D5DF] leading-snug">
                    {plan.colorPalette}
                  </p>
                </div>
              </div>
            </div>

            {/* Scene Cards Grid */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
              {plan.scenes.map((scene) => {
                const frameAspectClass =
                  plan.aspectRatio === "9:16"
                    ? "aspect-[9/16] max-h-[300px] mx-auto"
                    : plan.aspectRatio === "1:1"
                      ? "aspect-square max-h-[260px] mx-auto"
                      : plan.aspectRatio === "4:3"
                        ? "aspect-[4/3]"
                        : "aspect-video";

                return (
                  <article
                    key={scene.id}
                    className="rounded-xl border border-[#222838] bg-[#10131A] overflow-hidden flex flex-col"
                  >
                    {/* Card Header: Order + Timeline + CapCut Filename */}
                    <div className="px-3.5 py-2 border-b border-[#1E2330] bg-[#141822] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="px-1.5 py-0.5 rounded bg-[#E59A3C]/15 border border-[#E59A3C]/40 font-mono text-[11px] font-semibold text-[#F0AD54] shrink-0">
                          #{String(scene.index).padStart(3, "0")}
                        </span>
                        <span className="font-mono text-[11px] text-[#E6EAF2] tabular-nums shrink-0">
                          {formatTimelineSpan(scene.startSec, scene.endSec)} ({scene.durationSec}s)
                        </span>
                      </div>
                      <span
                        title={`${scene.fileBaseName}.png`}
                        className="font-mono text-[10px] text-[#8A93A5] truncate"
                      >
                        {scene.fileBaseName}.png
                      </span>
                    </div>

                    {/* Visual Preview Frame */}
                    <div className="p-3 bg-[#0B0D12] border-b border-[#1A1F2B]">
                      <div
                        className={`relative w-full ${frameAspectClass} rounded-lg border border-[#23293A] bg-[#0F1219] overflow-hidden flex items-center justify-center`}
                      >
                        {scene.imageDataUrl ? (
                          <img
                            src={scene.imageDataUrl}
                            alt={`Scene ${scene.index}: ${scene.visualSummary}`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="p-4 text-center space-y-1.5">
                            {scene.isGenerating ? (
                              <>
                                <Loader2 className="w-6 h-6 animate-spin text-[#E59A3C] mx-auto" />
                                <p className="text-[11px] text-[#F0AD54]">
                                  Rendering scene #{scene.index}...
                                </p>
                              </>
                            ) : (
                              <>
                                <ImageIcon className="w-6 h-6 text-[#4A5368] mx-auto" />
                                <p className="text-[11px] text-[#8A93A5] max-w-xs mx-auto line-clamp-2">
                                  {scene.visualSummary}
                                </p>
                              </>
                            )}
                          </div>
                        )}

                        {scene.isGenerating && scene.imageDataUrl && (
                          <div className="absolute inset-0 bg-black/60 flex items-center justify-center gap-2 text-xs text-[#F0AD54]">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Regenerating...</span>
                          </div>
                        )}
                      </div>

                      {scene.error && (
                        <p className="mt-2 text-[11px] text-[#FCA5A5] leading-snug">
                          {scene.error}
                        </p>
                      )}

                      {/* Frame Actions */}
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={scene.isGenerating}
                          onClick={() => onGenerateSceneImage(scene.id)}
                          className="h-7 px-2.5 inline-flex items-center gap-1.5 rounded-md bg-[#E59A3C] hover:bg-[#F0AD54] text-[#0C0E12] text-[11px] font-semibold disabled:opacity-45 transition-colors"
                        >
                          {scene.isGenerating ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : scene.imageDataUrl ? (
                            <RefreshCw className="w-3 h-3" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          <span>
                            {scene.imageDataUrl ? "Regenerate" : "Generate Image"}
                          </span>
                        </button>

                        <input
                          ref={(el) => {
                            uploadInputRefs.current[scene.id] = el;
                          }}
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) onUploadSceneImage(scene.id, f);
                            e.target.value = "";
                          }}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            uploadInputRefs.current[scene.id]?.click()
                          }
                          title="Upload an image you created in Google Flow / Veo into this exact timeline slot"
                          className="h-7 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-[#252B3B] bg-[#141822] hover:border-[#3A4358] text-[11px] text-[#D0D5DF] hover:text-[#F4F5F7] transition-colors"
                        >
                          <Upload className="w-3 h-3 text-[#8A93A5]" />
                          <span>Upload from Flow</span>
                        </button>

                        {scene.imageDataUrl && (
                          <button
                            type="button"
                            onClick={() => onDownloadSceneImage(scene)}
                            className="ml-auto h-7 px-2.5 inline-flex items-center gap-1 rounded-md border border-[#252B3B] bg-[#141822] hover:border-[#E59A3C]/60 text-[11px] text-[#D0D5DF] hover:text-[#F0AD54] transition-colors"
                          >
                            <Download className="w-3 h-3" />
                            <span>PNG</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Narration Excerpt + Editable Prompts */}
                    <div className="p-3.5 space-y-2.5 flex-1 flex flex-col">
                      <div>
                        <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#7E879A] mb-0.5">
                          Narration ({formatTimelineSpan(scene.startSec, scene.endSec)})
                        </span>
                        <p className="text-xs text-[#E6EAF2] leading-relaxed">
                          “{scene.narrationExcerpt}”
                        </p>
                      </div>

                      {/* Image Prompt */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#F0AD54]">
                            Picture Prompt (Gemini / Flow)
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              copyText(`img-${scene.id}`, scene.imagePrompt)
                            }
                            className="text-[10.5px] text-[#8A93A5] hover:text-[#F0AD54] inline-flex items-center gap-1"
                          >
                            {copiedId === `img-${scene.id}` ? (
                              <>
                                <Check className="w-3 h-3 text-[#86EFAC]" />
                                <span className="text-[#86EFAC]">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={scene.imagePrompt}
                          onChange={(e) =>
                            onUpdateScenePrompt(scene.id, {
                              imagePrompt: e.target.value,
                            })
                          }
                          className="w-full p-2 rounded-md bg-[#0C0E12] border border-[#222838] focus:border-[#E59A3C]/70 text-[11px] text-[#C5CBD6] leading-snug resize-none focus:outline-none studio-scroll"
                        />
                      </div>

                      {/* Google Flow / Veo Motion Prompt */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#93C5FD]">
                            Google Flow / Veo Motion Prompt
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              copyText(`veo-${scene.id}`, scene.veoMotionPrompt)
                            }
                            className="text-[10.5px] text-[#8A93A5] hover:text-[#93C5FD] inline-flex items-center gap-1"
                          >
                            {copiedId === `veo-${scene.id}` ? (
                              <>
                                <Check className="w-3 h-3 text-[#86EFAC]" />
                                <span className="text-[#86EFAC]">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={scene.veoMotionPrompt}
                          onChange={(e) =>
                            onUpdateScenePrompt(scene.id, {
                              veoMotionPrompt: e.target.value,
                            })
                          }
                          className="w-full p-2 rounded-md bg-[#0C0E12] border border-[#222838] focus:border-[#60A5FA]/70 text-[11px] text-[#A8B4C8] leading-snug resize-none focus:outline-none studio-scroll"
                        />
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
