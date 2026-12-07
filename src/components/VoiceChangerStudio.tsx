import { useRef, useState } from "react";
import {
  AudioLines,
  Download,
  FileAudio,
  Loader2,
  Pause,
  Play,
  Sliders,
  Square,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  LanguageMode,
  LongJobStatus,
  ReferenceSample,
  StudioCharacter,
  UploadedLongAudio,
  VoiceChangeMode,
} from "../types/voice";
import { getVoiceDepthOption } from "../data/presets";
import { uploadLargeAudioFile } from "../utils/api";
import {
  formatBytes,
  formatDurationHuman,
  formatTimecode,
  sanitizeFileSlug,
  triggerBlobDownload,
} from "../utils/audio";

interface VoiceChangerStudioProps {
  activeCharacter: StudioCharacter;
  pronouncerAge: number;
  languageMode: LanguageMode;
  referenceSample: ReferenceSample | null;
  uploadedAudio: UploadedLongAudio | null;
  changeMode: VoiceChangeMode;
  activeJob: LongJobStatus | null;
  isBusy: boolean;
  onUploadedAudioChange: (audio: UploadedLongAudio | null) => void;
  onImportReferenceAsSource: () => void;
  onStartVoiceChange: () => void;
  onCancelJob: () => void;
  onLoadSourceIntoEditor: () => void;
  onError: (msg: string) => void;
}

export function VoiceChangerStudio({
  activeCharacter,
  pronouncerAge,
  languageMode,
  referenceSample,
  uploadedAudio,
  changeMode,
  activeJob,
  isBusy,
  onUploadedAudioChange,
  onImportReferenceAsSource,
  onStartVoiceChange,
  onCancelJob,
  onLoadSourceIntoEditor,
  onError,
}: VoiceChangerStudioProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [uploadPhase, setUploadPhase] = useState("");
  const [isDragOver, setIsDragOver] = useState(false);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (
      !file.type.startsWith("audio/") &&
      !/\.(mp3|wav|m4a|ogg|webm|flac|aac|mp4)$/i.test(file.name)
    ) {
      onError(
        "Please select a supported audio file (MP3, WAV, M4A, OGG, FLAC, AAC, or WebM)."
      );
      return;
    }
    if (file.size > 600 * 1024 * 1024) {
      onError("Audio file must be under 600 MB.");
      return;
    }

    setIsUploading(true);
    setUploadPercent(2);
    setUploadPhase("Preparing chunked upload...");
    try {
      const result = await uploadLargeAudioFile(
        file,
        file.name,
        (pct, phase) => {
          setUploadPercent(pct);
          setUploadPhase(phase);
        }
      );
      onUploadedAudioChange(result);
    } catch (err: unknown) {
      onError(
        err instanceof Error
          ? err.message
          : "Could not upload the audio file."
      );
    } finally {
      setIsUploading(false);
      setUploadPercent(0);
      setUploadPhase("");
    }
  };

  const toggleSourcePreview = () => {
    const el = previewAudioRef.current;
    if (!el || !uploadedAudio) return;
    if (isPreviewPlaying) {
      el.pause();
      setIsPreviewPlaying(false);
    } else {
      void el
        .play()
        .then(() => setIsPreviewPlaying(true))
        .catch(() => setIsPreviewPlaying(false));
    }
  };

  const estimatedSegments = uploadedAudio
    ? Math.max(1, Math.ceil(uploadedAudio.durationSec / 45))
    : 0;

  const isVoiceChangeRunning =
    activeJob?.kind === "voice-change" &&
    (activeJob.status === "queued" ||
      activeJob.status === "processing" ||
      activeJob.status === "stitching");

  const handleDownloadTranscript = () => {
    if (!activeJob?.transcript) return;
    const blob = new Blob([activeJob.transcript], {
      type: "text/plain;charset=utf-8",
    });
    const base = sanitizeFileSlug(uploadedAudio?.fileName || "bismoytori");
    triggerBlobDownload(blob, `${base}-transcript.txt`);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.flac,.aac"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {/* Top toolbar */}
      <div className="h-11 shrink-0 px-5 border-b border-[#1E2330] bg-[#10131A] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <AudioLines className="w-3.5 h-3.5 text-[#E59A3C] shrink-0" />
          <span className="text-xs font-semibold text-[#F4F5F7] truncate">
            60-Minute Voice Changer
          </span>
          <span className="text-[11px] text-[#7E879A] hidden sm:inline truncate">
            Up to 600 MB · Target character &amp; engine in Left Panel
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {referenceSample && !uploadedAudio && !isUploading && (
            <button
              type="button"
              onClick={onImportReferenceAsSource}
              className="h-7 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-[#2C3447] bg-[#161A24] hover:border-[#E59A3C]/60 text-xs font-medium text-[#F0AD54] transition-colors whitespace-nowrap"
            >
              <FileAudio className="w-3.5 h-3.5" />
              <span>Use Reference Sample</span>
            </button>
          )}
          <button
            type="button"
            disabled={isBusy || isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="h-7 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-[#262C3A] bg-[#161A24] hover:bg-[#1F2533] text-xs font-medium text-[#F4F5F7] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5 text-[#E59A3C]" />
            <span>{uploadedAudio ? "Replace File" : "Upload Audio"}</span>
          </button>
        </div>
      </div>

      {/* Scrollable workspace body */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-6 space-y-5">
        {isUploading ? (
          <div className="rounded-xl border border-[#262C3A] bg-[#11141C] p-6 space-y-3">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="inline-flex items-center gap-2 font-medium text-[#F4F5F7]">
                <Loader2 className="w-4 h-4 animate-spin text-[#E59A3C]" />
                <span>{uploadPhase || "Uploading audio..."}</span>
              </span>
              <span className="font-mono tabular-nums text-[#F0AD54]">
                {uploadPercent}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#181C26] overflow-hidden">
              <div
                className="h-full bg-[#E59A3C] transition-all duration-200"
                style={{ width: `${uploadPercent}%` }}
              />
            </div>
            <p className="text-[11px] text-[#8A93A5]">
              Streaming in 4 MB chunks for reliable 60-minute uploads.
            </p>
          </div>
        ) : !uploadedAudio ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              void handleFile(e.dataTransfer.files?.[0]);
            }}
            className={`min-h-[260px] rounded-xl border-2 border-dashed p-8 flex flex-col items-center justify-center text-center transition-colors ${
              isDragOver
                ? "border-[#E59A3C] bg-[#E59A3C]/8"
                : "border-[#252B3B] bg-[#10131A] hover:border-[#3A4359]"
            }`}
          >
            <div className="w-12 h-12 rounded-xl bg-[#181C26] border border-[#262C3A] flex items-center justify-center mb-3">
              <Upload className="w-5 h-5 text-[#E59A3C]" />
            </div>
            <p className="text-sm font-semibold text-[#F4F5F7]">
              Drop any long recording here (up to 60+ minutes · 600 MB)
            </p>
            <p className="text-xs text-[#8A93A5] mt-1.5 mb-5 max-w-md leading-relaxed">
              Automatically splits on natural speech pauses, converts the speaker
              into{" "}
              <span className="text-[#F0AD54]">
                {activeCharacter.name}
                {activeCharacter.banglaName
                  ? ` (${activeCharacter.banglaName})`
                  : ""}
              </span>
              , and stitches a mastered 192 kbps MP3.
            </p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-10 px-5 inline-flex items-center justify-center gap-2 rounded-lg bg-[#1C2230] hover:bg-[#252D3F] border border-[#323B50] text-xs font-semibold text-[#F4F5F7] transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#E59A3C]" />
              <span>Select Audio File</span>
            </button>
          </div>
        ) : (
          <div className="rounded-xl border border-[#232836] bg-[#11141C] p-4 space-y-3">
            <audio
              ref={previewAudioRef}
              src={uploadedAudio.sourceUrl}
              onEnded={() => setIsPreviewPlaying(false)}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={toggleSourcePreview}
                  aria-label={
                    isPreviewPlaying ? "Pause source audio" : "Play source audio"
                  }
                  className="h-10 w-10 rounded-lg border border-[#262C3A] bg-[#181C26] hover:border-[#E59A3C]/70 text-[#F4F5F7] inline-flex items-center justify-center shrink-0 transition-colors"
                >
                  {isPreviewPlaying ? (
                    <Pause className="w-4 h-4 fill-current" />
                  ) : (
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  )}
                </button>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#F4F5F7] truncate">
                    {uploadedAudio.fileName}
                  </p>
                  <p className="text-xs text-[#9AA3B2] font-mono tabular-nums mt-0.5">
                    {formatTimecode(uploadedAudio.durationSec)} (
                    {formatDurationHuman(uploadedAudio.durationSec)}) ·{" "}
                    {formatBytes(uploadedAudio.byteLength)} ·{" "}
                    {estimatedSegments}{" "}
                    {estimatedSegments === 1 ? "segment" : "auto-segments"}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={onLoadSourceIntoEditor}
                  className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#262C3A] bg-[#181C26] hover:border-[#3A4256] text-xs font-medium text-[#D0D5DF] hover:text-[#F4F5F7] disabled:opacity-40 transition-colors whitespace-nowrap"
                >
                  <Sliders className="w-3.5 h-3.5 text-[#E59A3C]" />
                  <span>Direct Edit</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    if (previewAudioRef.current) previewAudioRef.current.pause();
                    setIsPreviewPlaying(false);
                    onUploadedAudioChange(null);
                  }}
                  aria-label="Remove source audio"
                  className="h-8 w-8 inline-flex items-center justify-center rounded-lg border border-[#262C3A] bg-[#181C26] text-[#8A93A5] hover:text-[#F87171] disabled:opacity-40 transition-colors shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Live Conversion Progress & Streaming Transcript */}
        {activeJob?.kind === "voice-change" && (
          <div className="rounded-xl border border-[#262C3A] bg-[#11141C] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#F4F5F7]">
                {isVoiceChangeRunning && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E59A3C]" />
                )}
                <span>{activeJob.phase}</span>
              </div>

              <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                {activeJob.totalSegments > 0 && (
                  <span className="text-[#C5CBD6]">
                    {activeJob.completedSegments}/{activeJob.totalSegments}
                  </span>
                )}
                <span className="text-[#F0AD54] font-semibold">
                  {activeJob.percent}%
                </span>
                <span className="text-[#8A93A5]">
                  {formatDurationHuman(activeJob.elapsedSec)}
                </span>
                {activeJob.etaSec !== null && isVoiceChangeRunning && (
                  <span className="text-[#8A93A5]">
                    ETA ~{formatDurationHuman(activeJob.etaSec)}
                  </span>
                )}
              </div>
            </div>

            <div className="h-1.5 w-full rounded-full bg-[#181C26] overflow-hidden">
              <div
                className="h-full bg-[#E59A3C] transition-all duration-300"
                style={{ width: `${activeJob.percent}%` }}
              />
            </div>

            {activeJob.transcript && (
              <div className="pt-2.5 border-t border-[#1E2432] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-[#9AA3B2]">
                    Converted Transcript ({languageMode})
                  </span>
                  <button
                    type="button"
                    onClick={handleDownloadTranscript}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#F0AD54] hover:text-[#F7C278]"
                  >
                    <Download className="w-3 h-3" />
                    <span>Download .TXT</span>
                  </button>
                </div>
                <div className="max-h-48 overflow-y-auto studio-scroll rounded-lg bg-[#0C0E12] border border-[#202532] p-3 text-xs text-[#C5CBD6] leading-relaxed whitespace-pre-wrap">
                  {activeJob.transcript}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer Action Bar */}
      <div className="h-14 shrink-0 px-5 border-t border-[#1E2330] bg-[#10131A] flex items-center justify-between gap-4">
        <div className="text-xs text-[#8A93A5] truncate">
          Target:{" "}
          <span className="text-[#F4F5F7] font-medium">
            {activeCharacter.name || "Character"}
            {activeCharacter.banglaName &&
            activeCharacter.banglaName !== activeCharacter.name
              ? ` (${activeCharacter.banglaName})`
              : ""}
          </span>
          <span className="mx-1.5 text-[#454D60]">·</span>
          <span className="font-mono tabular-nums text-[#D0D5DF]">
            {pronouncerAge}y · {getVoiceDepthOption(activeCharacter.depth).shortLabel}
          </span>
          <span className="mx-1.5 text-[#454D60]">·</span>
          <span>
            {changeMode === "ai-revoice" ? "AI Re-Voice" : "Acoustic Morph"}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isVoiceChangeRunning && (
            <button
              type="button"
              onClick={onCancelJob}
              className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border border-[#7F1D1D] bg-[#2D1418] hover:bg-[#3A191F] text-xs font-semibold text-[#FCA5A5] transition-colors whitespace-nowrap"
            >
              <Square className="w-3 h-3 fill-current" />
              <span>Cancel</span>
            </button>
          )}

          <button
            type="button"
            disabled={!uploadedAudio || isBusy || isUploading}
            onClick={onStartVoiceChange}
            className="h-9 px-4 inline-flex items-center gap-2 rounded-lg bg-[#E59A3C] text-[#0C0E12] text-xs font-semibold hover:bg-[#F0AD54] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            {isVoiceChangeRunning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Converting ({activeJob?.percent ?? 0}%)...</span>
              </>
            ) : (
              <>
                <AudioLines className="w-3.5 h-3.5" />
                <span>Change Voice to {activeCharacter.name || "Character"}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
