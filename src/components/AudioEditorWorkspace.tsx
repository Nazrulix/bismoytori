import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  Loader2,
  Music2,
  Play,
  Redo2,
  RotateCcw,
  Save,
  Scissors,
  Square,
  Trash2,
  Undo2,
  Volume2,
  VolumeX,
  Wind,
} from "lucide-react";
import type {
  AudioCutRange,
  MasteringSettings,
  MusicSfxState,
  VoiceTake,
} from "../types/voice";
import { formatDuration } from "../utils/audio";
import {
  encodeAudioBufferToWav,
  renderMultitrackMixBuffer,
} from "../utils/audioMastering";

interface AudioEditorWorkspaceProps {
  activeTake: VoiceTake | null;
  voiceBuffer: AudioBuffer | null;
  voicePeaks: number[];
  mastering: MasteringSettings;
  onUpdateMastering: (patch: Partial<MasteringSettings>) => void;
  cutRanges: AudioCutRange[];
  onChangeCutRanges: (next: AudioCutRange[]) => void;
  musicSfx: MusicSfxState;
  onChangeMusicSfx: React.Dispatch<React.SetStateAction<MusicSfxState>>;
  onOpenMusicTab: () => void;
  onOpenExportModal: () => void;
  onSaveEditedTake: (renderedBuffer: AudioBuffer, title: string) => void;
}

interface EditorSnapshot {
  splitPoints: number[];
  cutRanges: AudioCutRange[];
}

export const AudioEditorWorkspace: React.FC<AudioEditorWorkspaceProps> = ({
  activeTake,
  voiceBuffer,
  voicePeaks,
  mastering,
  onUpdateMastering,
  cutRanges,
  onChangeCutRanges,
  musicSfx,
  onChangeMusicSfx,
  onOpenMusicTab,
  onOpenExportModal,
  onSaveEditedTake,
}) => {
  const duration = voiceBuffer?.duration ?? activeTake?.durationSec ?? 0;

  const [playheadSec, setPlayheadSec] = useState(0);
  const [splitPoints, setSplitPoints] = useState<number[]>([]);
  const [selectedSegIdx, setSelectedSegIdx] = useState<number | null>(null);
  const [undoStack, setUndoStack] = useState<EditorSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<EditorSnapshot[]>([]);

  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voiceVolume, setVoiceVolume] = useState(1.0);
  const [soloTrack, setSoloTrack] = useState<"voice" | "music" | "sfx" | null>(
    null
  );

  const [isRenderingMix, setIsRenderingMix] = useState(false);
  const [isPlayingMix, setIsPlayingMix] = useState(false);
  const [mixPreviewTime, setMixPreviewTime] = useState(0);
  const [mixPreviewDur, setMixPreviewDur] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previewUrlRef = useRef<string | null>(null);

  // Reset split markers if the active take changes
  useEffect(() => {
    setSplitPoints([]);
    setSelectedSegIdx(null);
    setPlayheadSec(0);
    setUndoStack([]);
    setRedoStack([]);
    stopMixPreview();
  }, [activeTake?.id]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const stopMixPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    setIsPlayingMix(false);
    setMixPreviewTime(0);
  };

  // Compute segments from split points
  const segments = useMemo(() => {
    if (duration <= 0) return [];
    const bounds = [
      0,
      ...splitPoints
        .filter((p) => p > 0.05 && p < duration - 0.05)
        .sort((a, b) => a - b),
      duration,
    ];
    const list: Array<{
      index: number;
      startSec: number;
      endSec: number;
      isDeleted: boolean;
    }> = [];
    for (let i = 0; i < bounds.length - 1; i++) {
      const s = bounds[i];
      const e = bounds[i + 1];
      const mid = (s + e) / 2;
      const isDeleted = cutRanges.some(
        (c) => mid >= c.startSec && mid <= c.endSec
      );
      list.push({ index: i, startSec: s, endSec: e, isDeleted });
    }
    return list;
  }, [duration, splitPoints, cutRanges]);

  const pushUndo = () => {
    setUndoStack((prev) => [
      ...prev.slice(-24),
      { splitPoints: [...splitPoints], cutRanges: [...cutRanges] },
    ]);
    setRedoStack([]);
  };

  const handleSplitAtPlayhead = () => {
    if (duration <= 0.2) return;
    const clamped = Math.max(0.08, Math.min(duration - 0.08, playheadSec));
    if (splitPoints.some((p) => Math.abs(p - clamped) < 0.08)) {
      setStatusMsg("Playhead is already on a split point.");
      return;
    }
    pushUndo();
    const nextSplits = [...splitPoints, clamped].sort((a, b) => a - b);
    setSplitPoints(nextSplits);
    setStatusMsg(`Split clip at ${formatDuration(clamped)}. Click a segment to delete or restore it.`);
  };

  const handleDeleteSelectedSegment = () => {
    if (selectedSegIdx === null) return;
    const seg = segments[selectedSegIdx];
    if (!seg) return;
    pushUndo();
    if (seg.isDeleted) {
      // Restore this segment
      const mid = (seg.startSec + seg.endSec) / 2;
      onChangeCutRanges(
        cutRanges.filter((c) => !(mid >= c.startSec && mid <= c.endSec))
      );
      setStatusMsg(`Restored segment ${seg.index + 1}.`);
    } else {
      onChangeCutRanges([
        ...cutRanges,
        {
          id: `cut-${Date.now()}`,
          startSec: seg.startSec,
          endSec: seg.endSec,
        },
      ]);
      setStatusMsg(
        `Removed segment ${seg.index + 1} (${formatDuration(seg.startSec)} – ${formatDuration(seg.endSec)}).`
      );
    }
  };

  const handleUndo = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setRedoStack((prev) => [
      ...prev,
      { splitPoints: [...splitPoints], cutRanges: [...cutRanges] },
    ]);
    setUndoStack((prev) => prev.slice(0, -1));
    setSplitPoints(last.splitPoints);
    onChangeCutRanges(last.cutRanges);
  };

  const handleRedo = () => {
    const next = redoStack[redoStack.length - 1];
    if (!next) return;
    setUndoStack((prev) => [
      ...prev,
      { splitPoints: [...splitPoints], cutRanges: [...cutRanges] },
    ]);
    setRedoStack((prev) => prev.slice(0, -1));
    setSplitPoints(next.splitPoints);
    onChangeCutRanges(next.cutRanges);
  };

  const handleResetEdits = () => {
    pushUndo();
    setSplitPoints([]);
    setSelectedSegIdx(null);
    onChangeCutRanges([]);
    onUpdateMastering({
      trimStartSec: 0,
      trimEndSec: duration,
      fadeInSec: 0,
      fadeOutSec: 0,
      playbackSpeed: 1,
    });
    setStatusMsg("Reset timeline splits, cuts, trim, and fades.");
  };

  const effectiveIncludeVoice =
    Boolean(voiceBuffer) &&
    !voiceMuted &&
    (soloTrack === null || soloTrack === "voice");
  const effectiveIncludeMusic =
    Boolean(musicSfx.music?.audioBuffer && musicSfx.music.enabled) &&
    !musicSfx.music!.muted &&
    (soloTrack === null || soloTrack === "music");
  const effectiveIncludeSfx =
    Boolean(musicSfx.sfx?.audioBuffer && musicSfx.sfx.enabled) &&
    !musicSfx.sfx!.muted &&
    (soloTrack === null || soloTrack === "sfx");

  const renderCurrentTimelineMix = async (): Promise<AudioBuffer> => {
    return renderMultitrackMixBuffer({
      voiceBuffer,
      voiceMastering: mastering,
      voiceCutRanges: cutRanges,
      voiceVolume,
      voiceMuted: !effectiveIncludeVoice,
      musicTrack: musicSfx.music
        ? {
            buffer: musicSfx.music.audioBuffer,
            enabled: musicSfx.music.enabled,
            muted: !effectiveIncludeMusic,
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
            enabled: musicSfx.sfx.enabled,
            muted: !effectiveIncludeSfx,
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
      includeVoice: effectiveIncludeVoice,
      includeMusic: effectiveIncludeMusic,
      includeSfx: effectiveIncludeSfx,
      targetSampleRate: 44100,
    });
  };

  const handleTogglePlayMix = async () => {
    if (isPlayingMix) {
      stopMixPreview();
      return;
    }
    if (!effectiveIncludeVoice && !effectiveIncludeMusic && !effectiveIncludeSfx) {
      setStatusMsg("Unmute or load at least one track to preview.");
      return;
    }

    setIsRenderingMix(true);
    setStatusMsg(null);
    try {
      const rendered = await renderCurrentTimelineMix();
      const wav = encodeAudioBufferToWav(rendered);
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = wav.blobUrl;
      setMixPreviewDur(rendered.duration);

      const audio = new Audio(wav.blobUrl);
      audio.ontimeupdate = () => setMixPreviewTime(audio.currentTime);
      audio.onended = () => {
        setIsPlayingMix(false);
        setMixPreviewTime(0);
      };
      audioRef.current = audio;
      await audio.play();
      setIsPlayingMix(true);
    } catch {
      setStatusMsg("Could not render timeline preview.");
    } finally {
      setIsRenderingMix(false);
    }
  };

  const handleSaveAsNewTake = async () => {
    if (!voiceBuffer && !musicSfx.music && !musicSfx.sfx) return;
    setIsRenderingMix(true);
    try {
      const rendered = await renderCurrentTimelineMix();
      const title = `${activeTake?.title || "Edited Mix"} (Cut)`;
      onSaveEditedTake(rendered, title);
      setStatusMsg(`Saved "${title}" to Takes Archive.`);
    } catch {
      setStatusMsg("Failed to save edited take.");
    } finally {
      setIsRenderingMix(false);
    }
  };

  const trimStart = Math.max(0, Math.min(duration, mastering.trimStartSec || 0));
  const trimEnd =
    mastering.trimEndSec > 0
      ? Math.min(duration, mastering.trimEndSec)
      : duration;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-[#0C0E12] text-[#E2E8F0] overflow-y-auto">
      {/* Compact Editor Action Bar */}
      <div className="shrink-0 px-4 py-2.5 border-b border-[#1E2330] bg-[#10131A] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            disabled={!voiceBuffer && !musicSfx.music && !musicSfx.sfx}
            onClick={() => void handleTogglePlayMix()}
            className="h-7 px-3 rounded bg-[#E59A3C] hover:bg-[#F0AD54] disabled:opacity-40 text-[#0C0E12] text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            {isRenderingMix ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : isPlayingMix ? (
              <Square className="w-3 h-3 fill-current" />
            ) : (
              <Play className="w-3 h-3 fill-current" />
            )}
            {isPlayingMix
              ? `Stop (${formatDuration(mixPreviewTime)} / ${formatDuration(mixPreviewDur)})`
              : "Preview Mix"}
          </button>

          <div className="w-px h-4 bg-[#262C3A] mx-0.5" />

          <button
            type="button"
            disabled={!voiceBuffer}
            onClick={handleSplitAtPlayhead}
            title="Split Voice Clip at Playhead"
            className="h-7 px-2.5 rounded border border-[#262C3A] bg-[#151923] hover:border-[#E59A3C]/50 disabled:opacity-35 text-[11px] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Scissors className="w-3.5 h-3.5 text-[#E59A3C]" />
            Split
          </button>

          <button
            type="button"
            disabled={selectedSegIdx === null}
            onClick={handleDeleteSelectedSegment}
            title="Delete or Restore Selected Segment"
            className="h-7 px-2.5 rounded border border-[#262C3A] bg-[#151923] hover:border-red-500/50 disabled:opacity-35 text-[11px] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5 text-red-400" />
            {selectedSegIdx !== null && segments[selectedSegIdx]?.isDeleted
              ? "Restore Segment"
              : "Delete Segment"}
          </button>

          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            title="Undo Timeline Edit"
            className="h-7 w-7 rounded border border-[#262C3A] bg-[#151923] hover:text-white disabled:opacity-35 flex items-center justify-center text-[#94A3B8]"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            title="Redo Timeline Edit"
            className="h-7 w-7 rounded border border-[#262C3A] bg-[#151923] hover:text-white disabled:opacity-35 flex items-center justify-center text-[#94A3B8]"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!voiceBuffer}
            onClick={handleResetEdits}
            title="Reset Splits, Cuts & Trim"
            className="h-7 px-2 rounded border border-[#262C3A] bg-[#151923] hover:text-white disabled:opacity-35 text-[10px] text-[#94A3B8] inline-flex items-center gap-1 whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={(!voiceBuffer && !musicSfx.music && !musicSfx.sfx) || isRenderingMix}
            onClick={() => void handleSaveAsNewTake()}
            className="h-7 px-2.5 rounded border border-[#262C3A] bg-[#151923] hover:border-[#34D399]/50 disabled:opacity-35 text-[11px] text-[#CBD5E1] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5 text-[#34D399]" />
            Save Cut to Takes
          </button>
          <button
            type="button"
            disabled={!voiceBuffer && !musicSfx.music && !musicSfx.sfx}
            onClick={onOpenExportModal}
            className="h-7 px-2.5 rounded border border-[#E59A3C]/50 bg-[#E59A3C]/10 hover:bg-[#E59A3C]/20 disabled:opacity-35 text-[11px] font-medium text-[#F0AD54] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Tracks…
          </button>
        </div>
      </div>

      <div className="p-4 space-y-4">
        {statusMsg && (
          <div className="px-3 py-1.5 rounded border border-[#262C3A] bg-[#131720] text-[11px] text-[#CBD5E1] flex items-center justify-between">
            <span>{statusMsg}</span>
            <button
              type="button"
              onClick={() => setStatusMsg(null)}
              className="text-[10px] text-[#64748B] hover:text-white ml-2"
            >
              Dismiss
            </button>
          </div>
        )}

        {!voiceBuffer ? (
          <div className="rounded-xl border border-dashed border-[#262C3A] bg-[#10131A] p-8 text-center">
            <p className="text-[13px] font-medium text-[#CBD5E1] mb-1">
              No voice audio loaded in the timeline yet
            </p>
            <p className="text-[11px] text-[#64748B] max-w-md mx-auto">
              Generate a narration in Voice Studio, build a Dialogue, convert
              audio in Voice Changer, or pick a saved take from the Takes Archive
              to trim, split, remove mistakes, and layer optional Music & SFX.
            </p>
          </div>
        ) : (
          <>
            {/* Interactive 3-Track Timeline */}
            <div className="rounded-xl border border-[#1E2330] bg-[#10131A] overflow-hidden">
              {/* Timeline Ruler */}
              <div className="px-3 py-1.5 border-b border-[#1E2330] bg-[#131720] flex items-center justify-between text-[10px] font-mono tabular-nums text-[#94A3B8]">
                <span>
                  Take: <strong className="text-[#F1F5F9] font-sans">{activeTake?.title || "Active Voice"}</strong>
                </span>
                <span>
                  Playhead: <strong className="text-[#E59A3C]">{formatDuration(playheadSec)}</strong> / {formatDuration(duration)}
                </span>
              </div>

              {/* TRACK 1: VOICE */}
              <div className="grid grid-cols-12 border-b border-[#1E2330]">
                <div className="col-span-3 p-3 border-r border-[#1E2330] bg-[#12161F] flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#F1F5F9]">
                      <Volume2 className="w-3.5 h-3.5 text-[#E59A3C]" />
                      Voice
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setVoiceMuted((v) => !v)}
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                          voiceMuted
                            ? "bg-red-500/20 border-red-500/40 text-red-400"
                            : "bg-[#1A202E] border-[#2A3142] text-[#94A3B8]"
                        }`}
                      >
                        M
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setSoloTrack((s) => (s === "voice" ? null : "voice"))
                        }
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                          soloTrack === "voice"
                            ? "bg-[#E59A3C] border-[#E59A3C] text-[#0C0E12]"
                            : "bg-[#1A202E] border-[#2A3142] text-[#94A3B8]"
                        }`}
                      >
                        S
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={0}
                      max={150}
                      value={Math.round(voiceVolume * 100)}
                      onChange={(e) => setVoiceVolume(Number(e.target.value) / 100)}
                      className="w-full accent-[#E59A3C] h-1"
                    />
                    <span className="text-[10px] font-mono tabular-nums text-[#94A3B8] w-8 text-right">
                      {Math.round(voiceVolume * 100)}%
                    </span>
                  </div>
                </div>

                {/* Voice Interactive Waveform Lane */}
                <div
                  className="col-span-9 relative h-24 bg-[#0B0D11] cursor-crosshair select-none overflow-hidden"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const ratio = Math.max(
                      0,
                      Math.min(1, (e.clientX - rect.left) / rect.width)
                    );
                    const sec = ratio * duration;
                    setPlayheadSec(sec);
                    const hitIdx = segments.findIndex(
                      (s) => sec >= s.startSec && sec <= s.endSec
                    );
                    if (hitIdx >= 0) setSelectedSegIdx(hitIdx);
                  }}
                >
                  {/* Segment highlights & deleted cut overlays */}
                  {segments.map((seg) => {
                    const leftPct = (seg.startSec / duration) * 100;
                    const widthPct = ((seg.endSec - seg.startSec) / duration) * 100;
                    const isSelected = selectedSegIdx === seg.index;
                    return (
                      <div
                        key={seg.index}
                        style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                        className={`absolute top-0 bottom-0 transition-colors ${
                          seg.isDeleted
                            ? "bg-red-500/20 border-x border-red-500/40"
                            : isSelected
                              ? "bg-[#E59A3C]/12 border-x border-[#E59A3C]/60"
                              : "border-r border-[#262C3A]/50"
                        }`}
                      >
                        {seg.isDeleted && (
                          <span className="absolute top-1 left-1 text-[9px] font-mono text-red-300 bg-black/60 px-1 rounded">
                            CUT
                          </span>
                        )}
                      </div>
                    );
                  })}

                  {/* Trim dimmers */}
                  {trimStart > 0.02 && (
                    <div
                      style={{ width: `${(trimStart / duration) * 100}%` }}
                      className="absolute left-0 top-0 bottom-0 bg-black/60 pointer-events-none"
                    />
                  )}
                  {trimEnd < duration - 0.02 && (
                    <div
                      style={{
                        left: `${(trimEnd / duration) * 100}%`,
                        right: 0,
                      }}
                      className="absolute top-0 bottom-0 bg-black/60 pointer-events-none"
                    />
                  )}

                  {/* Waveform Bars */}
                  <div className="absolute inset-0 flex items-center gap-[2px] px-2 pointer-events-none">
                    {(voicePeaks.length > 0
                      ? voicePeaks
                      : Array.from({ length: 72 }, () => 0.25)
                    ).map((peak, i) => (
                      <div
                        key={i}
                        className="flex-1 rounded-full bg-[#E59A3C]/75"
                        style={{
                          height: `${Math.max(8, Math.min(90, peak * 88))}%`,
                        }}
                      />
                    ))}
                  </div>

                  {/* Split Markers */}
                  {splitPoints.map((pt, i) => (
                    <div
                      key={i}
                      style={{ left: `${(pt / duration) * 100}%` }}
                      className="absolute top-0 bottom-0 w-px bg-[#38BDF8] pointer-events-none"
                    />
                  ))}

                  {/* Playhead Line */}
                  <div
                    style={{ left: `${(playheadSec / duration) * 100}%` }}
                    className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)] pointer-events-none"
                  />
                </div>
              </div>

              {/* TRACK 2: MUSIC */}
              <div className="grid grid-cols-12 border-b border-[#1E2330]">
                <div className="col-span-3 p-3 border-r border-[#1E2330] bg-[#12161F] flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#CBD5E1]">
                      <Music2 className="w-3.5 h-3.5 text-[#E59A3C]" />
                      Music
                    </span>
                    {musicSfx.music && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onChangeMusicSfx((prev) =>
                              prev.music
                                ? {
                                    ...prev,
                                    music: {
                                      ...prev.music,
                                      muted: !prev.music.muted,
                                    },
                                  }
                                : prev
                            )
                          }
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                            musicSfx.music.muted
                              ? "bg-red-500/20 border-red-500/40 text-red-400"
                              : "bg-[#1A202E] border-[#2A3142] text-[#94A3B8]"
                          }`}
                        >
                          M
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSoloTrack((s) => (s === "music" ? null : "music"))
                          }
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                            soloTrack === "music"
                              ? "bg-[#E59A3C] border-[#E59A3C] text-[#0C0E12]"
                              : "bg-[#1A202E] border-[#2A3142] text-[#94A3B8]"
                          }`}
                        >
                          S
                        </button>
                      </div>
                    )}
                  </div>
                  {musicSfx.music ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(musicSfx.music.volume * 100)}
                        onChange={(e) =>
                          onChangeMusicSfx((prev) =>
                            prev.music
                              ? {
                                  ...prev,
                                  music: {
                                    ...prev.music,
                                    volume: Number(e.target.value) / 100,
                                  },
                                }
                              : prev
                          )
                        }
                        className="w-full accent-[#E59A3C] h-1"
                      />
                      <span className="text-[10px] font-mono tabular-nums text-[#94A3B8] w-8 text-right">
                        {Math.round(musicSfx.music.volume * 100)}%
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenMusicTab}
                      className="text-left text-[10px] text-[#E59A3C] hover:underline"
                    >
                      + Add Optional Music
                    </button>
                  )}
                </div>

                <div className="col-span-9 h-14 bg-[#0B0D11] px-3 flex items-center">
                  {musicSfx.music ? (
                    <div
                      className={`h-9 rounded border px-2.5 flex items-center justify-between w-full ${
                        musicSfx.music.enabled && !musicSfx.music.muted
                          ? "border-[#E59A3C]/40 bg-[#E59A3C]/12 text-[#F0AD54]"
                          : "border-[#262C3A] bg-[#151923] text-[#64748B]"
                      }`}
                    >
                      <span className="text-[11px] font-medium truncate">
                        {musicSfx.music.name} {musicSfx.music.loop ? "· Looped" : ""}
                      </span>
                      <span className="text-[10px] font-mono tabular-nums shrink-0 ml-2">
                        {musicSfx.duckingEnabled
                          ? `Duck ${musicSfx.duckingReductionDb} dB`
                          : formatDuration(musicSfx.music.durationSec)}
                      </span>
                    </div>
                  ) : (
                    <span className="text-[10px] text-[#475569]">
                      Empty optional music lane — voice-only export stays untouched
                    </span>
                  )}
                </div>
              </div>

              {/* TRACK 3: SFX */}
              <div className="grid grid-cols-12">
                <div className="col-span-3 p-3 border-r border-[#1E2330] bg-[#12161F] flex flex-col justify-between gap-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#CBD5E1]">
                      <Wind className="w-3.5 h-3.5 text-[#34D399]" />
                      SFX
                    </span>
                    {musicSfx.sfx && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            onChangeMusicSfx((prev) =>
                              prev.sfx
                                ? {
                                    ...prev,
                                    sfx: { ...prev.sfx, muted: !prev.sfx.muted },
                                  }
                                : prev
                            )
                          }
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                            musicSfx.sfx.muted
                              ? "bg-red-500/20 border-red-500/40 text-red-400"
                              : "bg-[#1A202E] border-[#2A3142] text-[#94A3B8]"
                          }`}
                        >
                          M
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setSoloTrack((s) => (s === "sfx" ? null : "sfx"))
                          }
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                            soloTrack === "sfx"
                              ? "bg-[#34D399] border-[#34D399] text-[#0C0E12]"
                              : "bg-[#1A202E] border-[#2A3142] text-[#94A3B8]"
                          }`}
                        >
                          S
                        </button>
                      </div>
                    )}
                  </div>
                  {musicSfx.sfx ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round(musicSfx.sfx.volume * 100)}
                        onChange={(e) =>
                          onChangeMusicSfx((prev) =>
                            prev.sfx
                              ? {
                                  ...prev,
                                  sfx: {
                                    ...prev.sfx,
                                    volume: Number(e.target.value) / 100,
                                  },
                                }
                              : prev
                          )
                        }
                        className="w-full accent-[#34D399] h-1"
                      />
                      <span className="text-[10px] font-mono tabular-nums text-[#94A3B8] w-8 text-right">
                        {Math.round(musicSfx.sfx.volume * 100)}%
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenMusicTab}
                      className="text-left text-[10px] text-[#34D399] hover:underline"
                    >
                      + Add Optional SFX
                    </button>
                  )}
                </div>

                <div className="col-span-9 h-14 bg-[#0B0D11] px-3 flex items-center">
                  {musicSfx.sfx ? (
                    <div
                      className={`h-9 rounded border px-2.5 flex items-center justify-between w-full ${
                        musicSfx.sfx.enabled && !musicSfx.sfx.muted
                          ? "border-[#34D399]/40 bg-[#34D399]/12 text-[#34D399]"
                          : "border-[#262C3A] bg-[#151923] text-[#64748B]"
                      }`}
                    >
                      <span className="text-[11px] font-medium truncate">
                        {musicSfx.sfx.name} {musicSfx.sfx.loop ? "· Looped" : ""}
                      </span>
                      <span className="text-[10px] font-mono tabular-nums shrink-0 ml-2">
                        @{formatDuration(musicSfx.sfx.startOffsetSec)}
                      </span>
                    </div>
                  ) : (
                    <span className="text-[10px] text-[#475569]">
                      Empty optional SFX / ambience lane
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Precision Trim, Fade & Speed Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 rounded-xl border border-[#1E2330] bg-[#10131A] p-3.5">
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1">
                  Trim Start (s)
                </label>
                <input
                  type="number"
                  min={0}
                  max={Math.max(0, trimEnd - 0.1)}
                  step={0.1}
                  value={Number(trimStart.toFixed(2))}
                  onChange={(e) =>
                    onUpdateMastering({
                      trimStartSec: Math.max(
                        0,
                        Math.min(trimEnd - 0.1, Number(e.target.value) || 0)
                      ),
                    })
                  }
                  className="w-full h-7 px-2 rounded bg-[#0C0E12] border border-[#262C3A] text-[11px] font-mono tabular-nums text-[#F1F5F9]"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1">
                  Trim End (s)
                </label>
                <input
                  type="number"
                  min={trimStart + 0.1}
                  max={duration}
                  step={0.1}
                  value={Number(trimEnd.toFixed(2))}
                  onChange={(e) =>
                    onUpdateMastering({
                      trimEndSec: Math.max(
                        trimStart + 0.1,
                        Math.min(duration, Number(e.target.value) || duration)
                      ),
                    })
                  }
                  className="w-full h-7 px-2 rounded bg-[#0C0E12] border border-[#262C3A] text-[11px] font-mono tabular-nums text-[#F1F5F9]"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1">
                  Fade In (s)
                </label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  step={0.1}
                  value={mastering.fadeInSec}
                  onChange={(e) =>
                    onUpdateMastering({
                      fadeInSec: Math.max(0, Math.min(5, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full h-7 px-2 rounded bg-[#0C0E12] border border-[#262C3A] text-[11px] font-mono tabular-nums text-[#F1F5F9]"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1">
                  Fade Out (s)
                </label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  step={0.1}
                  value={mastering.fadeOutSec}
                  onChange={(e) =>
                    onUpdateMastering({
                      fadeOutSec: Math.max(0, Math.min(5, Number(e.target.value) || 0)),
                    })
                  }
                  className="w-full h-7 px-2 rounded bg-[#0C0E12] border border-[#262C3A] text-[11px] font-mono tabular-nums text-[#F1F5F9]"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1">
                  Speed ({mastering.playbackSpeed.toFixed(2)}×)
                </label>
                <input
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.01}
                  value={mastering.playbackSpeed}
                  onChange={(e) =>
                    onUpdateMastering({ playbackSpeed: Number(e.target.value) })
                  }
                  className="w-full accent-[#E59A3C] h-1.5 mt-2"
                />
              </div>
            </div>

            {voiceMuted && (
              <div className="inline-flex items-center gap-1.5 text-[11px] text-amber-300">
                <VolumeX className="w-3.5 h-3.5" />
                Voice track is currently muted in timeline preview.
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
