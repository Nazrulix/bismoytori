import { useCallback, useEffect, useRef, useState } from "react";
import {
  Archive,
  Check,
  ChevronUp,
  Download,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  Music2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Volume2,
  Wand2,
} from "lucide-react";
import { EQ_BANDS } from "../data/presets";
import type {
  AudioSourceType,
  DockMode,
  LongJobStatus,
  MasteringSettings,
} from "../types/voice";
import { formatBytes, formatDurationHuman, formatTimecode } from "../utils/audio";

export type DownloadMixVariant =
  | "voice-only"
  | "with-music"
  | "music-only"
  | "sfx-only"
  | "ready-mix";

export type DownloadFormat = "mp3" | "wav";

export interface ActiveAudioItem {
  id: string;
  title: string;
  sourceType: AudioSourceType;
  subtitle: string;
  audioUrl: string;
  byteLength: number;
  durationSec: number;
  peaks: number[];
}

interface BottomAudioDockProps {
  audioItem: ActiveAudioItem | null;
  effectivePlaybackUrl: string | null;
  isPitchRendering: boolean;
  mastering: MasteringSettings;
  isGenerating: boolean;
  isExportingMp3: boolean;
  isBundlingAll?: boolean;
  isSavingTake: boolean;
  isPlaying: boolean;
  activeVoiceLabel: string;
  hasEdits: boolean;
  activeJob: LongJobStatus | null;
  dockMode?: DockMode;
  onCycleDockMode?: () => void;
  hasMusicOrSfx?: boolean;
  hasMusicTrack?: boolean;
  hasSfxTrack?: boolean;
  storyboardImageCount?: number;
  onGenerate?: () => void;
  generateLabel?: string;
  canGenerate?: boolean;
  onOpenExportModal?: () => void;
  onTogglePlay: () => void;
  onAudioElementReady: (audio: HTMLAudioElement | null) => void;
  onPlaybackEnded: () => void;
  onMasteringChange: (patch: Partial<MasteringSettings>) => void;
  onDirectDownload: (variant: DownloadMixVariant, format: DownloadFormat) => void;
  onDownloadAllBundle?: () => void;
  onSaveEditedTake: () => void;
  onApplyEditsToReference?: () => void;
  onCancelJob?: () => void;
}

interface WebAudioChain {
  ctx: AudioContext;
  source: MediaElementAudioSourceNode;
  gainNode: GainNode;
  fadeGainNode: GainNode;
  filters: BiquadFilterNode[];
}

export function BottomAudioDock({
  audioItem,
  effectivePlaybackUrl,
  isPitchRendering,
  mastering,
  isGenerating,
  isExportingMp3,
  isBundlingAll = false,
  isSavingTake,
  isPlaying,
  activeVoiceLabel,
  hasEdits,
  activeJob,
  dockMode = "expanded",
  onCycleDockMode,
  hasMusicOrSfx = false,
  hasMusicTrack = false,
  hasSfxTrack = false,
  storyboardImageCount = 0,
  onGenerate,
  generateLabel = "Generate",
  canGenerate = true,
  onOpenExportModal,
  onTogglePlay,
  onAudioElementReady,
  onPlaybackEnded,
  onMasteringChange,
  onDirectDownload,
  onDownloadAllBundle,
  onSaveEditedTake,
  onApplyEditsToReference,
  onCancelJob,
}: BottomAudioDockProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveContainerRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const chainRef = useRef<WebAudioChain | null>(null);
  const downloadMenuRef = useRef<HTMLDivElement | null>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isLooping, setIsLooping] = useState(false);
  const [hoverProgress, setHoverProgress] = useState<number | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<
    "start" | "end" | null
  >(null);
  const [downloadMenuOpen, setDownloadMenuOpen] = useState(false);
  const [downloadFormat, setDownloadFormat] = useState<DownloadFormat>("mp3");

  useEffect(() => {
    if (!downloadMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        downloadMenuRef.current &&
        !downloadMenuRef.current.contains(e.target as Node)
      ) {
        setDownloadMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDownloadMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [downloadMenuOpen]);

  const canDownloadAny = Boolean(
    audioItem || hasMusicTrack || hasSfxTrack || storyboardImageCount > 0
  );

  const totalDur = duration > 0 ? duration : audioItem?.durationSec || 0;
  const trimStart = Math.max(0, Math.min(totalDur, mastering.trimStartSec));
  const trimEnd =
    mastering.trimEndSec > trimStart && mastering.trimEndSec <= totalDur + 0.05
      ? Math.min(totalDur, mastering.trimEndSec)
      : totalDur;

  // Ensure singleton Web Audio 6-band EQ + Gain + Fade chain
  const ensureAudioChain = useCallback(() => {
    const el = audioRef.current;
    if (!el) return null;

    if (chainRef.current) {
      if (chainRef.current.ctx.state === "suspended") {
        void chainRef.current.ctx.resume();
      }
      return chainRef.current;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const source = ctx.createMediaElementSource(el);
    const gainNode = ctx.createGain();
    const fadeGainNode = ctx.createGain();

    const filters = EQ_BANDS.map((cfg, idx) => {
      const filter = ctx.createBiquadFilter();
      filter.type = cfg.type;
      filter.frequency.value = cfg.frequency;
      filter.Q.value = cfg.q;
      filter.gain.value = mastering.eqBypassed
        ? 0
        : (mastering.eqBands[idx] ?? 0);
      return filter;
    });

    let tail: AudioNode = source;
    tail.connect(gainNode);
    tail = gainNode;
    tail.connect(fadeGainNode);
    tail = fadeGainNode;
    for (const f of filters) {
      tail.connect(f);
      tail = f;
    }
    tail.connect(ctx.destination);

    const chain: WebAudioChain = {
      ctx,
      source,
      gainNode,
      fadeGainNode,
      filters,
    };
    chainRef.current = chain;
    return chain;
  }, [mastering.eqBands, mastering.eqBypassed]);

  useEffect(() => {
    onAudioElementReady(audioRef.current);
    return () => onAudioElementReady(null);
  }, [onAudioElementReady]);

  useEffect(() => {
    return () => {
      if (chainRef.current) {
        void chainRef.current.ctx.close().catch(() => {});
        chainRef.current = null;
      }
    };
  }, []);

  // Live 6-band EQ + Gain sync
  useEffect(() => {
    const chain = chainRef.current;
    if (!chain) return;
    const now = chain.ctx.currentTime;
    const linearGain = Math.pow(10, (mastering.gainDb || 0) / 20);
    chain.gainNode.gain.setTargetAtTime(linearGain, now, 0.015);

    chain.filters.forEach((filter, idx) => {
      const targetDb = mastering.eqBypassed
        ? 0
        : (mastering.eqBands[idx] ?? 0);
      filter.gain.setTargetAtTime(targetDb, now, 0.015);
    });
  }, [mastering.eqBands, mastering.eqBypassed, mastering.gainDb]);

  // 0.01x precision playback speed with pitch preservation
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.playbackRate = Math.max(0.5, Math.min(2.0, mastering.playbackSpeed));
    const anyEl = el as HTMLAudioElement & {
      preservesPitch?: boolean;
      mozPreservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    anyEl.preservesPitch = true;
    anyEl.mozPreservesPitch = true;
    anyEl.webkitPreservesPitch = true;
  }, [mastering.playbackSpeed, effectivePlaybackUrl]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.loop = isLooping;
    }
  }, [isLooping]);

  useEffect(() => {
    setCurrentTime(mastering.trimStartSec || 0);
    setDuration(audioItem?.durationSec ?? 0);
    if (audioRef.current) {
      audioRef.current.currentTime = mastering.trimStartSec || 0;
    }
  }, [audioItem?.id]);

  // Real-time playhead + trim region + live fade preview loop
  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    ensureAudioChain();

    const tick = () => {
      const el = audioRef.current;
      if (el) {
        const dur =
          Number.isFinite(el.duration) && el.duration > 0
            ? el.duration
            : totalDur;
        const activeStart = Math.max(0, Math.min(dur, mastering.trimStartSec));
        const activeEnd =
          mastering.trimEndSec > activeStart && mastering.trimEndSec <= dur
            ? mastering.trimEndSec
            : dur;

        if (el.currentTime < activeStart - 0.02) {
          el.currentTime = activeStart;
        }

        if (activeEnd > activeStart + 0.05 && el.currentTime >= activeEnd) {
          if (isLooping) {
            el.currentTime = activeStart;
          } else {
            el.pause();
            el.currentTime = activeStart;
            setCurrentTime(activeStart);
            onPlaybackEnded();
            return;
          }
        }

        const chain = chainRef.current;
        if (chain) {
          const regionLen = Math.max(0.05, activeEnd - activeStart);
          const posInRegion = Math.max(0, el.currentTime - activeStart);
          const remaining = Math.max(0, activeEnd - el.currentTime);
          let env = 1;
          const effFadeIn = Math.min(mastering.fadeInSec, regionLen * 0.48);
          const effFadeOut = Math.min(mastering.fadeOutSec, regionLen * 0.48);
          if (effFadeIn > 0.01 && posInRegion < effFadeIn) {
            env = Math.min(env, posInRegion / effFadeIn);
          }
          if (effFadeOut > 0.01 && remaining < effFadeOut) {
            env = Math.min(env, remaining / effFadeOut);
          }
          chain.fadeGainNode.gain.setTargetAtTime(
            Math.max(0.001, env),
            chain.ctx.currentTime,
            0.01
          );
        }

        setCurrentTime(el.currentTime);
        if (Number.isFinite(el.duration) && el.duration > 0) {
          setDuration(el.duration);
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [
    isPlaying,
    isLooping,
    mastering.trimStartSec,
    mastering.trimEndSec,
    mastering.fadeInSec,
    mastering.fadeOutSec,
    totalDur,
    ensureAudioChain,
    onPlaybackEnded,
  ]);

  const drawWaveform = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, rect.width, rect.height);

    const w = rect.width;
    const h = rect.height;
    const midY = h / 2;

    ctx.strokeStyle = "rgba(154, 163, 178, 0.12)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    const peaks = audioItem?.peaks ?? [];
    if (peaks.length === 0) {
      const barCount = Math.max(48, Math.floor(w / 6));
      const step = w / barCount;
      const barW = Math.max(2, step * 0.42);
      for (let i = 0; i < barCount; i++) {
        const x = i * step + (step - barW) / 2;
        const barH = i % 5 === 0 ? 10 : 4;
        ctx.fillStyle = "rgba(154, 163, 178, 0.14)";
        ctx.fillRect(x, midY - barH / 2, barW, barH);
      }
      ctx.restore();
      return;
    }

    const dur = totalDur > 0 ? totalDur : 1;
    const startRatio = Math.max(0, Math.min(1, trimStart / dur));
    const endRatio = Math.max(startRatio, Math.min(1, trimEnd / dur));
    const progress = Math.max(0, Math.min(1, currentTime / dur));

    if (startRatio > 0.002) {
      ctx.fillStyle = "rgba(8, 10, 14, 0.62)";
      ctx.fillRect(0, 0, startRatio * w, h);
    }
    if (endRatio < 0.998) {
      ctx.fillStyle = "rgba(8, 10, 14, 0.62)";
      ctx.fillRect(endRatio * w, 0, (1 - endRatio) * w, h);
    }

    const count = peaks.length;
    const step = w / count;
    const barW = Math.max(2, Math.min(4.5, step * 0.56));
    const maxBarH = h - 10;

    for (let i = 0; i < count; i++) {
      const barProgress = (i + 0.5) / count;
      const amp = peaks[i];
      const barH = Math.max(3, amp * maxBarH);
      const x = i * step + (step - barW) / 2;
      const y = midY - barH / 2;

      const outsideTrim = barProgress < startRatio || barProgress > endRatio;

      if (outsideTrim) {
        ctx.fillStyle = "#222838";
      } else if (barProgress <= progress && barProgress >= startRatio) {
        ctx.fillStyle = "#E59A3C";
      } else if (
        hoverProgress !== null &&
        barProgress <= hoverProgress &&
        barProgress >= startRatio
      ) {
        ctx.fillStyle = "rgba(229, 154, 60, 0.52)";
      } else {
        ctx.fillStyle = "#48536B";
      }

      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, 1.5);
      ctx.fill();
    }

    // Playhead vertical hairline
    if (progress > 0 && progress < 1) {
      const px = progress * w;
      ctx.strokeStyle = "#F4F5F7";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px, 2);
      ctx.lineTo(px, h - 2);
      ctx.stroke();
    }

    ctx.restore();
  }, [audioItem, totalDur, trimStart, trimEnd, currentTime, hoverProgress]);

  useEffect(() => {
    drawWaveform();
  }, [drawWaveform]);

  useEffect(() => {
    const handleResize = () => drawWaveform();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [drawWaveform]);

  // Dragging Trim In / Trim Out directly on the waveform
  useEffect(() => {
    if (!draggingHandle || !audioItem || totalDur <= 0.1) return;

    const handlePointerMove = (e: PointerEvent) => {
      const box = waveContainerRef.current;
      if (!box) return;
      const rect = box.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const sec = Math.round(ratio * totalDur * 20) / 20;

      if (draggingHandle === "start") {
        const clamped = Math.max(0, Math.min(sec, Math.max(0, trimEnd - 0.1)));
        onMasteringChange({ trimStartSec: clamped });
        if (audioRef.current && audioRef.current.currentTime < clamped) {
          audioRef.current.currentTime = clamped;
          setCurrentTime(clamped);
        }
      } else {
        const clamped = Math.min(
          totalDur,
          Math.max(sec, Math.min(totalDur, trimStart + 0.1))
        );
        onMasteringChange({ trimEndSec: clamped });
        if (audioRef.current && audioRef.current.currentTime > clamped) {
          audioRef.current.currentTime = Math.max(trimStart, clamped - 0.05);
          setCurrentTime(audioRef.current.currentTime);
        }
      }
    };

    const handlePointerUp = () => {
      setDraggingHandle(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [draggingHandle, audioItem, totalDur, trimStart, trimEnd, onMasteringChange]);

  const handleSeek = (clientX: number) => {
    if (draggingHandle) return;
    const canvas = canvasRef.current;
    const audio = audioRef.current;
    if (!canvas || !audio || !audioItem) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const dur =
      Number.isFinite(audio.duration) && audio.duration > 0
        ? audio.duration
        : audioItem.durationSec;
    const nextTime = Math.max(trimStart, Math.min(trimEnd, ratio * dur));
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handlePlayClick = () => {
    ensureAudioChain();
    const el = audioRef.current;
    if (el && (el.currentTime < trimStart || el.currentTime >= trimEnd - 0.05)) {
      el.currentTime = trimStart;
      setCurrentTime(trimStart);
    }
    onTogglePlay();
  };

  const handleRestart = () => {
    ensureAudioChain();
    if (!audioRef.current || !audioItem) return;
    audioRef.current.currentTime = trimStart;
    setCurrentTime(trimStart);
    if (!isPlaying) {
      onTogglePlay();
    }
  };

  const startPct = totalDur > 0 ? (trimStart / totalDur) * 100 : 0;
  const endPct = totalDur > 0 ? (trimEnd / totalDur) * 100 : 100;
  const isMini = dockMode === "mini";
  const isCompact = dockMode === "compact";
  const dockHeightClass = isMini
    ? "h-[44px]"
    : isCompact
      ? "h-[58px]"
      : "h-[84px]";
  const waveHeightClass = isMini ? "h-6" : isCompact ? "h-8" : "h-12";

  return (
    <footer
      aria-label="Audio transport and mastering dock"
      className={`${dockHeightClass} shrink-0 bg-[#10131A] border-t border-[#222736] px-2.5 sm:px-4 flex items-center gap-2 sm:gap-3 z-30 select-none transition-all duration-150 overflow-visible`}
    >
      <audio
        ref={audioRef}
        src={effectivePlaybackUrl ?? audioItem?.audioUrl}
        preload="auto"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setDuration(el.duration);
          }
          el.playbackRate = mastering.playbackSpeed;
        }}
        onEnded={() => {
          if (!isLooping) {
            if (audioRef.current) {
              audioRef.current.currentTime = trimStart;
            }
            setCurrentTime(trimStart);
            onPlaybackEnded();
          }
        }}
      />

      {/* LEFT: Generate CTA (right before Play) + Transport Controls + Active Take Info */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 min-w-0 max-w-[380px]">
        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          {onGenerate && (
            <button
              type="button"
              disabled={isGenerating || !canGenerate}
              onClick={onGenerate}
              title={`${generateLabel} (Ctrl + Enter)`}
              className={`${
                isMini ? "h-7 px-2 text-[11px]" : "h-8 sm:h-9 px-2.5 sm:px-3.5 text-[11px] sm:text-xs"
              } inline-flex items-center justify-center gap-1 sm:gap-1.5 rounded-lg bg-[#E59A3C] text-[#0C0E12] font-semibold hover:bg-[#F0AD54] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0`}
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>
                    {activeJob ? `${activeJob.percent}%` : "Generating..."}
                  </span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>{generateLabel}</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            disabled={!audioItem || isGenerating}
            onClick={handlePlayClick}
            aria-label={isPlaying ? "Pause audio" : "Play audio"}
            className={`${isMini ? "h-7 w-7" : "h-8 w-8 sm:h-9 sm:w-9"} rounded-full bg-[#E59A3C] text-[#0C0E12] hover:bg-[#F0AD54] disabled:opacity-35 disabled:cursor-not-allowed inline-flex items-center justify-center transition-colors shrink-0`}
          >
            {isPlaying ? (
              <Pause className={`${isMini ? "w-3 h-3" : "w-3.5 h-3.5 sm:w-4 sm:h-4"} fill-current`} />
            ) : (
              <Play className={`${isMini ? "w-3 h-3" : "w-3.5 h-3.5 sm:w-4 sm:h-4"} fill-current ml-0.5`} />
            )}
          </button>

          <button
            type="button"
            disabled={!audioItem || isGenerating}
            onClick={handleRestart}
            title="Replay from Trim In"
            aria-label="Replay from trim start"
            className="hidden sm:inline-flex h-8 w-8 rounded-md border border-[#252B3B] bg-[#161A24] text-[#C5CBD6] hover:text-[#F4F5F7] hover:border-[#3A4358] disabled:opacity-35 items-center justify-center transition-colors shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!audioItem || isGenerating}
            onClick={() => setIsLooping((prev) => !prev)}
            aria-pressed={isLooping}
            title="Loop region"
            aria-label="Toggle loop"
            className={`hidden sm:inline-flex h-8 w-8 rounded-md border items-center justify-center transition-colors shrink-0 disabled:opacity-35 ${
              isLooping
                ? "border-[#E59A3C]/70 bg-[#E59A3C]/14 text-[#F0AD54]"
                : "border-[#252B3B] bg-[#161A24] text-[#8A93A5] hover:text-[#F4F5F7]"
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="min-w-0 max-w-[140px] hidden lg:block">
          <p className="text-xs font-semibold text-[#F4F5F7] truncate">
            {audioItem ? audioItem.title : "Ready to generate"}
          </p>
          <p className="text-[11px] text-[#8A93A5] truncate mt-0.5">
            {audioItem ? (
              <>
                <span className="text-[#F0AD54] font-medium">
                  {audioItem.subtitle.split("·")[0]?.trim()}
                </span>
                <span className="mx-1 text-[#5A6275]">·</span>
                <span className="font-mono tabular-nums">
                  {mastering.playbackSpeed.toFixed(2)}×
                </span>
              </>
            ) : (
              <span>{activeVoiceLabel}</span>
            )}
          </p>
        </div>
      </div>

      {/* CENTER: Wide Interactive Waveform Scrubber + Draggable Trim Handles + Timecode */}
      <div className="flex-1 min-w-0 flex items-center gap-3">
        {isGenerating ? (
          <div
            className="flex-1 h-12 rounded-lg bg-[#0C0E12] border border-[#232836] px-4 flex flex-col justify-center gap-1.5"
            role="status"
            aria-live="polite"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-2 font-medium text-[#F0AD54] truncate">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="truncate">
                  {activeJob ? activeJob.phase : "Synthesizing Golpokothon studio audio..."}
                </span>
              </span>
              <div className="flex items-center gap-2.5 shrink-0 font-mono tabular-nums text-[11px] text-[#9AA3B2]">
                {activeJob && (
                  <>
                    <span>{activeJob.percent}%</span>
                    {activeJob.totalSegments > 0 && (
                      <span className="hidden md:inline">
                        ({activeJob.completedSegments}/{activeJob.totalSegments})
                      </span>
                    )}
                    {activeJob.etaSec !== null && (
                      <span className="hidden lg:inline">
                        ETA ~{formatDurationHuman(activeJob.etaSec)}
                      </span>
                    )}
                    {onCancelJob && (
                      <button
                        type="button"
                        onClick={onCancelJob}
                        className="text-[#FCA5A5] hover:text-white font-sans font-semibold underline"
                      >
                        Cancel
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
            <div className="h-1.5 w-full rounded-full bg-[#181C26] overflow-hidden">
              <div
                className="h-full bg-[#E59A3C] transition-all duration-300"
                style={{
                  width: `${activeJob ? Math.max(4, activeJob.percent) : 60}%`,
                }}
              />
            </div>
          </div>
        ) : (
          <>
            <span className="text-[11px] font-mono tabular-nums text-[#F4F5F7] shrink-0 w-12 text-right hidden md:inline">
              {formatTimecode(currentTime)}
            </span>

            <div
              ref={waveContainerRef}
              className={`relative flex-1 ${waveHeightClass} rounded-lg bg-[#0B0D12] border border-[#23293A] hover:border-[#323B52] transition-colors overflow-hidden`}
            >
              <canvas
                ref={canvasRef}
                onClick={(e) => handleSeek(e.clientX)}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setHoverProgress(
                    Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
                  );
                }}
                onMouseLeave={() => setHoverProgress(null)}
                role="slider"
                aria-label="Audio waveform scrubber"
                aria-valuemin={Math.round(trimStart * 10) / 10}
                aria-valuemax={Math.round(trimEnd * 10) / 10}
                aria-valuenow={Math.round(currentTime * 10) / 10}
                tabIndex={audioItem ? 0 : -1}
                onKeyDown={(e) => {
                  if (!audioRef.current || !audioItem) return;
                  if (e.key === "ArrowRight") {
                    e.preventDefault();
                    audioRef.current.currentTime = Math.min(
                      trimEnd,
                      audioRef.current.currentTime + 0.5
                    );
                    setCurrentTime(audioRef.current.currentTime);
                  } else if (e.key === "ArrowLeft") {
                    e.preventDefault();
                    audioRef.current.currentTime = Math.max(
                      trimStart,
                      audioRef.current.currentTime - 0.5
                    );
                    setCurrentTime(audioRef.current.currentTime);
                  } else if (e.key === " ") {
                    e.preventDefault();
                    handlePlayClick();
                  }
                }}
                className="w-full h-full cursor-pointer block focus:outline-none"
              />

              {/* Draggable Trim In Handle */}
              {audioItem && totalDur > 0.1 && (
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label="Drag Trim In handle"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(trimEnd * 10) / 10}
                  aria-valuenow={Math.round(trimStart * 10) / 10}
                  title={`Trim In: ${formatTimecode(trimStart)} (drag to trim)`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDraggingHandle("start");
                  }}
                  style={{ left: `${startPct}%` }}
                  className="absolute top-0 bottom-0 w-3 -ml-1.5 cursor-ew-resize z-10 group flex items-center justify-center touch-none"
                >
                  <div
                    className={`w-[2px] h-full transition-colors ${
                      draggingHandle === "start"
                        ? "bg-[#F7C278]"
                        : "bg-[#E59A3C]/80 group-hover:bg-[#F7C278]"
                    }`}
                  />
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-2.5 h-2 rounded-b-sm bg-[#E59A3C] group-hover:bg-[#F7C278]" />
                </div>
              )}

              {/* Draggable Trim Out Handle */}
              {audioItem && totalDur > 0.1 && (
                <div
                  role="slider"
                  tabIndex={0}
                  aria-label="Drag Trim Out handle"
                  aria-valuemin={Math.round(trimStart * 10) / 10}
                  aria-valuemax={Math.round(totalDur * 10) / 10}
                  aria-valuenow={Math.round(trimEnd * 10) / 10}
                  title={`Trim Out: ${formatTimecode(trimEnd)} (drag to trim)`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    setDraggingHandle("end");
                  }}
                  style={{ left: `${endPct}%` }}
                  className="absolute top-0 bottom-0 w-3 -ml-1.5 cursor-ew-resize z-10 group flex items-center justify-center touch-none"
                >
                  <div
                    className={`w-[2px] h-full transition-colors ${
                      draggingHandle === "end"
                        ? "bg-[#F7C278]"
                        : "bg-[#E59A3C]/80 group-hover:bg-[#F7C278]"
                    }`}
                  />
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-2.5 h-2 rounded-b-sm bg-[#E59A3C] group-hover:bg-[#F7C278]" />
                </div>
              )}

              {isPitchRendering && (
                <div className="absolute top-1 right-2 px-2 py-0.5 rounded bg-[#14171F]/90 border border-[#2A3142] text-[10px] text-[#F0AD54] flex items-center gap-1 pointer-events-none">
                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                  <span>Pitch</span>
                </div>
              )}
            </div>

            <span className="text-[11px] font-mono tabular-nums text-[#8A93A5] shrink-0 w-12 hidden md:inline">
              {formatTimecode(totalDur)}
            </span>
          </>
        )}
      </div>

      {/* RIGHT: Quick EQ Bypass A/B, Save/Apply when edited, WAV & Amber Download MP3 */}
      <div className="flex items-center gap-1.5 shrink-0">
        {audioItem && (hasEdits || audioItem.sourceType === "provided") && (
          <button
            type="button"
            disabled={isGenerating || isSavingTake}
            onClick={onSaveEditedTake}
            title="Save edited audio to Takes"
            className="h-8 px-2.5 hidden xl:inline-flex items-center gap-1.5 rounded-md border border-[#262C3A] bg-[#161A24] text-xs font-medium text-[#D0D5DF] hover:text-[#F4F5F7] hover:border-[#3A4358] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            {isSavingTake ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E59A3C]" />
            ) : (
              <Save className="w-3.5 h-3.5 text-[#E59A3C]" />
            )}
            <span>Save Edit</span>
          </button>
        )}

        {audioItem?.sourceType === "provided" && onApplyEditsToReference && (
          <button
            type="button"
            disabled={isGenerating || isSavingTake}
            onClick={onApplyEditsToReference}
            title="Apply edits to Reference Voice"
            className="h-8 px-2.5 hidden 2xl:inline-flex items-center gap-1.5 rounded-md border border-[#2E4A39] bg-[#14231B] text-xs font-medium text-[#86EFAC] hover:bg-[#1A2F24] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Apply Ref</span>
          </button>
        )}

        <button
          type="button"
          aria-pressed={mastering.eqBypassed}
          onClick={() =>
            onMasteringChange({ eqBypassed: !mastering.eqBypassed })
          }
          title="Toggle 6-Band EQ Bypass A/B"
          className={`h-8 px-2.5 hidden lg:inline-flex items-center gap-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            mastering.eqBypassed
              ? "border-[#E59A3C]/70 bg-[#E59A3C]/14 text-[#F0AD54]"
              : "border-[#252B3B] bg-[#161A24] text-[#B8C0CE] hover:text-[#F4F5F7] hover:border-[#3A4358]"
          }`}
        >
          <Sliders className="w-3.5 h-3.5 text-[#E59A3C]" />
          <span>{mastering.eqBypassed ? "EQ Bypassed" : "EQ Live"}</span>
        </button>

        {onOpenExportModal && (
          <button
            type="button"
            disabled={(!audioItem && !hasMusicOrSfx) || isGenerating}
            onClick={onOpenExportModal}
            title="Choose exact tracks to export (Voice, Music, SFX, or Full Mix)"
            className={`h-8 px-2.5 hidden sm:inline-flex items-center gap-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-35 ${
              hasMusicOrSfx
                ? "border-[#E59A3C]/50 bg-[#E59A3C]/10 text-[#F0AD54] hover:bg-[#E59A3C]/20"
                : "border-[#252B3B] bg-[#161A24] text-[#C5CBD6] hover:text-[#F4F5F7] hover:border-[#3A4358]"
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-[#E59A3C]" />
            <span>Mix</span>
          </button>
        )}

        <div ref={downloadMenuRef} className="relative flex items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            disabled={!canDownloadAny || isGenerating || isExportingMp3}
            onClick={() => {
              if (downloadMenuOpen && downloadFormat === "wav") {
                setDownloadMenuOpen(false);
              } else {
                setDownloadFormat("wav");
                setDownloadMenuOpen(true);
              }
            }}
            title="Choose what to download in WAV directly to your device"
            className={`hidden sm:inline-flex h-8 px-2.5 items-center justify-center rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-35 disabled:cursor-not-allowed ${
              downloadMenuOpen && downloadFormat === "wav"
                ? "border-[#E59A3C]/70 bg-[#E59A3C]/12 text-[#F0AD54]"
                : "border-[#252B3B] bg-[#161A24] text-[#C5CBD6] hover:text-[#F4F5F7] hover:border-[#3A4358]"
            }`}
          >
            WAV
          </button>

          <button
            type="button"
            disabled={!canDownloadAny || isGenerating || isExportingMp3}
            aria-haspopup="menu"
            aria-expanded={downloadMenuOpen}
            onClick={() => {
              if (downloadMenuOpen && downloadFormat === "mp3") {
                setDownloadMenuOpen(false);
              } else {
                setDownloadFormat("mp3");
                setDownloadMenuOpen(true);
              }
            }}
            title="Choose track mix to download directly to your device"
            className="h-8 px-3 inline-flex items-center justify-center gap-1.5 rounded-md bg-[#E59A3C] text-[#0C0E12] text-xs font-semibold hover:bg-[#F0AD54] disabled:opacity-35 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            {isExportingMp3 ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Exporting...</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Download</span>
                <ChevronUp
                  className={`w-3 h-3 transition-transform ${
                    downloadMenuOpen ? "rotate-180" : ""
                  }`}
                />
              </>
            )}
          </button>

          {downloadMenuOpen && (
            <div
              role="menu"
              aria-label="Direct download mix options"
              className="absolute right-0 bottom-full mb-2 w-80 max-w-[92vw] rounded-xl border border-[#2A3142] bg-[#131722] shadow-2xl p-2 z-50 space-y-1.5"
            >
              {/* Header + MP3/WAV switch */}
              <div className="px-2 py-1 border-b border-[#1E2432] flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#9AA3B2]">
                  Download to Device
                </span>
                <div className="inline-flex p-0.5 rounded bg-[#0C0E12] border border-[#232836]">
                  {(["mp3", "wav"] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setDownloadFormat(fmt)}
                      className={`px-2 py-0.5 rounded text-[10px] font-mono uppercase font-semibold transition-colors ${
                        downloadFormat === fmt
                          ? "bg-[#E59A3C] text-[#0C0E12]"
                          : "text-[#8A93A5] hover:text-[#F4F5F7]"
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              {/* 1. With Background Music */}
              <button
                type="button"
                role="menuitem"
                disabled={!audioItem || !hasMusicTrack}
                onClick={() => {
                  setDownloadMenuOpen(false);
                  onDirectDownload("with-music", downloadFormat);
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left border border-transparent hover:border-[#E59A3C]/45 hover:bg-[#1B2130] disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-start gap-2.5"
              >
                <Music2 className="w-4 h-4 text-[#E59A3C] shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F4F5F7]">
                      With Background Music
                    </span>
                    <span className="text-[10px] font-mono uppercase text-[#F0AD54]">
                      .{downloadFormat}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-[#8A93A5] mt-0.5">
                    {hasMusicTrack
                      ? "Voice narration + background music track"
                      : "Load a BGM track in Audio Editor / Music tab first"}
                  </p>
                </div>
              </button>

              {/* 2. Only Background Music */}
              <button
                type="button"
                role="menuitem"
                disabled={!hasMusicTrack}
                onClick={() => {
                  setDownloadMenuOpen(false);
                  onDirectDownload("music-only", downloadFormat);
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left border border-transparent hover:border-[#343E54] hover:bg-[#1B2130] disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-start gap-2.5"
              >
                <Music2 className="w-4 h-4 text-[#86EFAC] shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F4F5F7]">
                      Only Background Music
                    </span>
                    <span className="text-[10px] font-mono uppercase text-[#8A93A5]">
                      .{downloadFormat}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-[#8A93A5] mt-0.5">
                    {hasMusicTrack
                      ? "Download the background music track only"
                      : "No background music loaded yet"}
                  </p>
                </div>
              </button>

              {/* 3. Only Audio (Voice Only) */}
              <button
                type="button"
                role="menuitem"
                disabled={!audioItem}
                onClick={() => {
                  setDownloadMenuOpen(false);
                  onDirectDownload("voice-only", downloadFormat);
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left border border-transparent hover:border-[#343E54] hover:bg-[#1B2130] disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-start gap-2.5"
              >
                <Volume2 className="w-4 h-4 text-[#93C5FD] shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F4F5F7]">
                      Only Audio (Voice Only)
                    </span>
                    <span className="text-[10px] font-mono uppercase text-[#8A93A5]">
                      {downloadFormat === "mp3" ? "192k .mp3" : ".wav"}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-[#8A93A5] mt-0.5">
                    {audioItem
                      ? `Clean voice (${formatDurationHuman(audioItem.durationSec)}${
                          audioItem.byteLength > 0
                            ? ` · ${formatBytes(audioItem.byteLength)}`
                            : ""
                        })`
                      : "Clean mastered voice narration without music or SFX"}
                  </p>
                </div>
              </button>

              {/* 4. Only Sound Effects (SFX) */}
              <button
                type="button"
                role="menuitem"
                disabled={!hasSfxTrack}
                onClick={() => {
                  setDownloadMenuOpen(false);
                  onDirectDownload("sfx-only", downloadFormat);
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left border border-transparent hover:border-[#343E54] hover:bg-[#1B2130] disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-start gap-2.5"
              >
                <Wand2 className="w-4 h-4 text-[#D8B4FE] shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F4F5F7]">
                      Only Sound Effects (SFX)
                    </span>
                    <span className="text-[10px] font-mono uppercase text-[#8A93A5]">
                      .{downloadFormat}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-[#8A93A5] mt-0.5">
                    {hasSfxTrack
                      ? "Download the sound effects / ambient layer only"
                      : "No SFX track loaded yet"}
                  </p>
                </div>
              </button>

              {/* 5. Mixture Ready to Upload */}
              <button
                type="button"
                role="menuitem"
                disabled={!audioItem && !hasMusicTrack && !hasSfxTrack}
                onClick={() => {
                  setDownloadMenuOpen(false);
                  onDirectDownload("ready-mix", downloadFormat);
                }}
                className="w-full px-2.5 py-2 rounded-lg text-left border border-[#E59A3C]/40 bg-[#E59A3C]/10 hover:bg-[#E59A3C]/18 disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-start gap-2.5"
              >
                <Sparkles className="w-4 h-4 text-[#F0AD54] shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#F0AD54]">
                      Mixture Ready to Upload
                    </span>
                    <span className="text-[10px] font-mono uppercase text-[#F0AD54]">
                      {downloadFormat === "mp3" ? "192k .mp3" : ".wav"}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-[#C5CBD6] mt-0.5">
                    Full mastered mix (Voice
                    {hasMusicTrack ? " + Music" : ""}
                    {hasSfxTrack ? " + SFX" : ""}) ready for YouTube / Podcast
                  </p>
                </div>
              </button>

              {/* 6. Download All Together (.ZIP) */}
              {onDownloadAllBundle && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={!canDownloadAny || isBundlingAll}
                  onClick={() => {
                    setDownloadMenuOpen(false);
                    onDownloadAllBundle();
                  }}
                  className="w-full px-2.5 py-2 rounded-lg text-left border border-[#2E4A39] bg-[#132219] hover:bg-[#192F22] disabled:opacity-40 disabled:cursor-not-allowed transition-colors flex items-start gap-2.5"
                >
                  {isBundlingAll ? (
                    <Loader2 className="w-4 h-4 text-[#86EFAC] shrink-0 mt-0.5 animate-spin" />
                  ) : (
                    <Archive className="w-4 h-4 text-[#86EFAC] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#86EFAC]">
                        Download All Together
                      </span>
                      <span className="text-[10px] font-mono uppercase text-[#86EFAC]">
                        .ZIP
                      </span>
                    </div>
                    <p className="text-[10.5px] text-[#A8C8B4] mt-0.5">
                      {storyboardImageCount > 0
                        ? `${storyboardImageCount} timeline images + `
                        : ""}
                      All audio stems (Voice, Music, SFX, Full Mix) + CapCut guide
                    </p>
                  </div>
                </button>
              )}

              {onOpenExportModal && (
                <div className="pt-1 border-t border-[#1E2432]">
                  <button
                    type="button"
                    onClick={() => {
                      setDownloadMenuOpen(false);
                      onOpenExportModal();
                    }}
                    className="w-full h-7 px-2 rounded-md text-[11px] text-[#9AA3B2] hover:text-[#F0AD54] hover:bg-[#1B2130] inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Layers className="w-3 h-3" />
                    <span>Custom Filename &amp; Preview Mix…</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {onCycleDockMode && (
          <button
            type="button"
            onClick={onCycleDockMode}
            title={`Player Dock Size: ${dockMode} (click to switch Expanded / Compact / Mini)`}
            aria-label="Cycle player dock height"
            className="hidden sm:inline-flex h-8 w-7 rounded-md border border-[#252B3B] bg-[#161A24] text-[#8A93A5] hover:text-[#F0AD54] hover:border-[#3A4358] items-center justify-center transition-colors shrink-0"
          >
            {isMini ? (
              <Maximize2 className="w-3.5 h-3.5" />
            ) : (
              <Minimize2 className="w-3.5 h-3.5" />
            )}
          </button>
        )}
      </div>
    </footer>
  );
}
