import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Download,
  Loader2,
  Music2,
  Play,
  Sliders,
  Square,
  Volume2,
  Wind,
  X,
} from "lucide-react";
import type {
  AudioCutRange,
  ExportTrackSelection,
  MasteringSettings,
  MusicSfxState,
} from "../types/voice";
import { formatBytes, formatDuration, triggerBlobDownload } from "../utils/audio";
import {
  encodeAudioBufferToMp3Blob,
  encodeAudioBufferToWav,
  renderMultitrackMixBuffer,
} from "../utils/audioMastering";

interface ExportStudioModalProps {
  open: boolean;
  onClose: () => void;
  defaultFileName: string;
  voiceBuffer: AudioBuffer | null;
  hasServerVoice?: boolean;
  serverVoiceDurationSec?: number;
  serverVoiceSizeBytes?: number;
  onDownloadServerVoice?: (format: "mp3" | "wav", customFileName: string) => Promise<void>;
  voiceMastering: MasteringSettings;
  voiceCutRanges: AudioCutRange[];
  voiceVolume?: number;
  voiceMuted?: boolean;
  musicSfx: MusicSfxState;
}

const PRESETS: Array<{
  id: string;
  label: string;
  voice: boolean;
  music: boolean;
  sfx: boolean;
}> = [
  { id: "voice-only", label: "Voice Only", voice: true, music: false, sfx: false },
  { id: "music-only", label: "Music Only", voice: false, music: true, sfx: false },
  { id: "sfx-only", label: "SFX Only", voice: false, music: false, sfx: true },
  { id: "voice-music", label: "Voice + Music", voice: true, music: true, sfx: false },
  { id: "voice-sfx", label: "Voice + SFX", voice: true, music: false, sfx: true },
  { id: "music-sfx", label: "Music + SFX", voice: false, music: true, sfx: true },
  { id: "full-mix", label: "Full Mix", voice: true, music: true, sfx: true },
];

export const ExportStudioModal: React.FC<ExportStudioModalProps> = ({
  open,
  onClose,
  defaultFileName,
  voiceBuffer,
  hasServerVoice = false,
  serverVoiceDurationSec = 0,
  serverVoiceSizeBytes = 0,
  onDownloadServerVoice,
  voiceMastering,
  voiceCutRanges,
  voiceVolume = 1,
  voiceMuted = false,
  musicSfx,
}) => {
  const hasVoice = Boolean(voiceBuffer) || hasServerVoice;
  const hasMusic = Boolean(musicSfx.music?.audioBuffer);
  const hasSfx = Boolean(musicSfx.sfx?.audioBuffer);

  const [selection, setSelection] = useState<ExportTrackSelection>({
    includeVoice: hasVoice,
    includeMusic: hasMusic && Boolean(musicSfx.music?.enabled),
    includeSfx: hasSfx && Boolean(musicSfx.sfx?.enabled),
    format: "mp3",
    fileName: defaultFileName || "bismoytori-master",
  });
  const [isRenderingPreview, setIsRenderingPreview] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewDuration, setPreviewDuration] = useState<number>(0);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (open) {
      setSelection((prev) => ({
        ...prev,
        includeVoice: Boolean(voiceBuffer) || hasServerVoice,
        includeMusic: Boolean(musicSfx.music?.audioBuffer && musicSfx.music?.enabled),
        includeSfx: Boolean(musicSfx.sfx?.audioBuffer && musicSfx.sfx?.enabled),
        fileName: defaultFileName || prev.fileName || "bismoytori-master",
      }));
      setErrorMsg(null);
      setStatusNotice(null);
    } else {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      setIsPlayingPreview(false);
    }
  }, [open, voiceBuffer, hasServerVoice, musicSfx.music, musicSfx.sfx, defaultFileName]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!open) return null;

  const canExport =
    (selection.includeVoice && hasVoice) ||
    (selection.includeMusic && hasMusic) ||
    (selection.includeSfx && hasSfx);

  const buildMixBuffer = async (): Promise<AudioBuffer> => {
    return renderMultitrackMixBuffer({
      voiceBuffer,
      voiceMastering,
      voiceCutRanges,
      voiceVolume,
      voiceMuted: false, // Export uses explicit checkbox selection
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
      includeVoice: selection.includeVoice && hasVoice,
      includeMusic: selection.includeMusic && hasMusic,
      includeSfx: selection.includeSfx && hasSfx,
      targetSampleRate: 44100,
    });
  };

  const handleTogglePreview = async () => {
    if (isPlayingPreview && audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setIsPlayingPreview(false);
      return;
    }

    if (!canExport) {
      setErrorMsg("Select at least one available track to preview.");
      return;
    }

    setErrorMsg(null);
    setIsRenderingPreview(true);
    try {
      const mixed = await buildMixBuffer();
      const wav = encodeAudioBufferToWav(mixed);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(wav.blobUrl);
      setPreviewDuration(mixed.duration);

      const audio = new Audio(wav.blobUrl);
      audio.onended = () => setIsPlayingPreview(false);
      audioRef.current = audio;
      await audio.play();
      setIsPlayingPreview(true);
    } catch {
      setErrorMsg("Failed to render mix preview.");
    } finally {
      setIsRenderingPreview(false);
    }
  };

  const handleDownloadExport = async () => {
    if (!canExport) {
      setErrorMsg("Select at least one available track to export.");
      return;
    }

    setErrorMsg(null);
    setStatusNotice(null);
    setIsExporting(true);
    try {
      const cleanName =
        selection.fileName.trim().replace(/[^a-zA-Z0-9._-]+/g, "-") ||
        "bismoytori-master";
      const wantMusic = selection.includeMusic && hasMusic;
      const wantSfx = selection.includeSfx && hasSfx;

      // Fast lossless/192kbps server path for long voice-only renders (avoids browser OOM on 20-60 min audio)
      if (
        selection.includeVoice &&
        !wantMusic &&
        !wantSfx &&
        hasServerVoice &&
        voiceCutRanges.length === 0 &&
        onDownloadServerVoice
      ) {
        await onDownloadServerVoice(selection.format, `${cleanName}.${selection.format}`);
        const metaInfo =
          serverVoiceSizeBytes > 0 && selection.format === "mp3"
            ? `${formatDuration(serverVoiceDurationSec)} · ${formatBytes(serverVoiceSizeBytes)}`
            : formatDuration(serverVoiceDurationSec);
        setStatusNotice(`Downloaded ${cleanName}.${selection.format} (${metaInfo})`);
        return;
      }

      if (selection.includeVoice && !voiceBuffer) {
        throw new Error(
          "This long audio track is still decoding for multi-track mixing. Export Voice Only directly or wait a moment for decoding to finish."
        );
      }

      const mixed = await buildMixBuffer();

      if (selection.format === "mp3") {
        const blob = encodeAudioBufferToMp3Blob(mixed, 192);
        triggerBlobDownload(blob, `${cleanName}.mp3`);
        setStatusNotice(
          `Downloaded ${cleanName}.mp3 (${formatDuration(mixed.duration)} · ${formatBytes(blob.size)})`
        );
      } else {
        const wav = encodeAudioBufferToWav(mixed);
        const wavRes = await fetch(wav.blobUrl);
        const wavBlob = await wavRes.blob();
        URL.revokeObjectURL(wav.blobUrl);
        triggerBlobDownload(wavBlob, `${cleanName}.wav`);
        setStatusNotice(
          `Downloaded ${cleanName}.wav (${formatDuration(mixed.duration)} · ${formatBytes(wavBlob.size)})`
        );
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Export rendering failed. Please try again."
      );
    } finally {
      setIsExporting(false);
    }
  };

  const applyPreset = (p: (typeof PRESETS)[number]) => {
    setSelection((prev) => ({
      ...prev,
      includeVoice: p.voice && hasVoice,
      includeMusic: p.music && hasMusic,
      includeSfx: p.sfx && hasSfx,
    }));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-xl border border-[#262C3A] bg-[#10131A] shadow-2xl overflow-hidden text-[#E2E8F0]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#1E2330] bg-[#131720]">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#E59A3C]" />
            <h2 className="text-[13px] font-semibold tracking-tight">
              Export Studio Mix
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-[#1E2330]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Quick Presets */}
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-2">
              Quick Track Selection
            </p>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => {
                const disabled =
                  (p.voice && !hasVoice) ||
                  (p.music && !hasMusic) ||
                  (p.sfx && !hasSfx);
                const isActive =
                  selection.includeVoice === p.voice &&
                  selection.includeMusic === p.music &&
                  selection.includeSfx === p.sfx &&
                  !disabled;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => applyPreset(p)}
                    className={`h-7 px-2.5 rounded text-[11px] font-medium border transition-colors whitespace-nowrap ${
                      isActive
                        ? "bg-[#E59A3C]/15 border-[#E59A3C] text-[#F0AD54]"
                        : "bg-[#151923] border-[#262C3A] text-[#CBD5E1] hover:border-[#3A4358] disabled:opacity-35 disabled:cursor-not-allowed"
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Individual Track Checkboxes */}
          <div className="space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-1">
              Tracks Included in Export
            </p>
            <label
              className={`flex items-center justify-between px-3 py-2 rounded-lg border ${
                hasVoice
                  ? "border-[#262C3A] bg-[#141822] cursor-pointer"
                  : "border-[#1E2330] bg-[#10131A] opacity-45 cursor-not-allowed"
              }`}
            >
              <span className="flex items-center gap-2 text-[12px]">
                <input
                  type="checkbox"
                  disabled={!hasVoice}
                  checked={selection.includeVoice && hasVoice}
                  onChange={(e) =>
                    setSelection((prev) => ({
                      ...prev,
                      includeVoice: e.target.checked,
                    }))
                  }
                  className="accent-[#E59A3C]"
                />
                <Volume2 className="w-3.5 h-3.5 text-[#E59A3C]" />
                Voice Narration
                {voiceCutRanges.length > 0 && (
                  <span className="text-[10px] text-[#E59A3C]">
                    ({voiceCutRanges.length} cut{voiceCutRanges.length > 1 ? "s" : ""})
                  </span>
                )}
              </span>
              <span className="text-[10px] font-mono tabular-nums text-[#94A3B8]">
                {/* FREE MODE FIX: a long server take (e.g. the 20:58 কঙ্কাল render)
                    may not have its AudioBuffer decoded yet — show its real
                    duration from the server instead of "None". */}
                {voiceBuffer
                  ? formatDuration(voiceBuffer.duration)
                  : hasServerVoice && serverVoiceDurationSec > 0
                    ? `${formatDuration(serverVoiceDurationSec)} (server)`
                    : "None"}
              </span>
            </label>

            <label
              className={`flex items-center justify-between px-3 py-2 rounded-lg border ${
                hasMusic
                  ? "border-[#262C3A] bg-[#141822] cursor-pointer"
                  : "border-[#1E2330] bg-[#10131A] opacity-45 cursor-not-allowed"
              }`}
            >
              <span className="flex items-center gap-2 text-[12px]">
                <input
                  type="checkbox"
                  disabled={!hasMusic}
                  checked={selection.includeMusic && hasMusic}
                  onChange={(e) =>
                    setSelection((prev) => ({
                      ...prev,
                      includeMusic: e.target.checked,
                    }))
                  }
                  className="accent-[#E59A3C]"
                />
                <Music2 className="w-3.5 h-3.5 text-[#E59A3C]" />
                {musicSfx.music ? musicSfx.music.name : "Background Music"}
                {hasMusic && musicSfx.duckingEnabled && selection.includeVoice && (
                  <span className="text-[10px] text-[#34D399]">
                    Auto-Duck {musicSfx.duckingReductionDb} dB
                  </span>
                )}
              </span>
              <span className="text-[10px] font-mono tabular-nums text-[#94A3B8]">
                {musicSfx.music ? `${Math.round(musicSfx.music.volume * 100)}%` : "Not loaded"}
              </span>
            </label>

            <label
              className={`flex items-center justify-between px-3 py-2 rounded-lg border ${
                hasSfx
                  ? "border-[#262C3A] bg-[#141822] cursor-pointer"
                  : "border-[#1E2330] bg-[#10131A] opacity-45 cursor-not-allowed"
              }`}
            >
              <span className="flex items-center gap-2 text-[12px]">
                <input
                  type="checkbox"
                  disabled={!hasSfx}
                  checked={selection.includeSfx && hasSfx}
                  onChange={(e) =>
                    setSelection((prev) => ({
                      ...prev,
                      includeSfx: e.target.checked,
                    }))
                  }
                  className="accent-[#E59A3C]"
                />
                <Wind className="w-3.5 h-3.5 text-[#34D399]" />
                {musicSfx.sfx ? musicSfx.sfx.name : "Ambience / SFX"}
              </span>
              <span className="text-[10px] font-mono tabular-nums text-[#94A3B8]">
                {musicSfx.sfx ? `${Math.round(musicSfx.sfx.volume * 100)}%` : "Not loaded"}
              </span>
            </label>
          </div>

          {/* Filename & Format */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2">
              <label className="block text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1">
                Output Filename
              </label>
              <input
                type="text"
                value={selection.fileName}
                onChange={(e) =>
                  setSelection((prev) => ({ ...prev, fileName: e.target.value }))
                }
                placeholder="bismoytori-master"
                className="w-full h-8 px-2.5 rounded bg-[#0C0E12] border border-[#262C3A] text-[12px] text-[#F1F5F9] focus:outline-none focus:border-[#E59A3C]/60"
              />
            </div>
            <div>
              <label className="block text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1">
                Format
              </label>
              <select
                value={selection.format}
                onChange={(e) =>
                  setSelection((prev) => ({
                    ...prev,
                    format: e.target.value === "wav" ? "wav" : "mp3",
                  }))
                }
                className="w-full h-8 px-2 rounded bg-[#0C0E12] border border-[#262C3A] text-[12px] text-[#F1F5F9] focus:outline-none focus:border-[#E59A3C]/60"
              >
                <option value="mp3">MP3 (192k)</option>
                <option value="wav">WAV (PCM)</option>
              </select>
            </div>
          </div>

          {voiceMuted && selection.includeVoice && (
            <p className="text-[10px] text-[#94A3B8]">
              Note: Voice track is muted in the editor preview, but will be
              included cleanly in export because Voice Narration is checked above.
            </p>
          )}

          {errorMsg && (
            <div className="p-2 rounded border border-red-500/30 bg-red-500/10 text-[11px] text-red-300">
              {errorMsg}
            </div>
          )}

          {statusNotice && (
            <div className="p-2 rounded border border-[#34D399]/30 bg-[#34D399]/10 text-[11px] text-[#34D399] inline-flex items-center gap-1.5 w-full">
              <Check className="w-3.5 h-3.5 shrink-0" />
              {statusNotice}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-[#1E2330] bg-[#131720]">
          <button
            type="button"
            disabled={!canExport || isRenderingPreview || isExporting}
            onClick={() => void handleTogglePreview()}
            className="h-8 px-3 rounded border border-[#2A3142] bg-[#181D28] hover:border-[#E59A3C]/50 disabled:opacity-40 text-[11px] font-medium text-[#E2E8F0] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            {isRenderingPreview ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E59A3C]" />
            ) : isPlayingPreview ? (
              <Square className="w-3 h-3 fill-current text-[#E59A3C]" />
            ) : (
              <Play className="w-3 h-3 fill-current text-[#E59A3C]" />
            )}
            {isPlayingPreview
              ? `Stop Preview (${formatDuration(previewDuration)})`
              : "Preview Mix"}
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3 rounded border border-[#262C3A] text-[11px] text-[#94A3B8] hover:text-white"
            >
              Close
            </button>
            <button
              type="button"
              disabled={!canExport || isExporting}
              onClick={() => void handleDownloadExport()}
              className="h-8 px-4 rounded bg-[#E59A3C] hover:bg-[#F0AD54] disabled:opacity-40 text-[#0C0E12] text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Export {selection.format.toUpperCase()}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
