import React, { useRef, useState } from "react";
import {
  Download,
  Music2,
  Play,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Wind,
} from "lucide-react";
import { MUSIC_MOOD_CATEGORIES, SFX_CATEGORIES } from "../data/presets";
import type { AuxAudioTrack, MusicSfxState } from "../types/voice";
import { extractPeaksFromAudioBuffer, formatDuration } from "../utils/audio";
import {
  encodeAudioBufferToWav,
  generateAmbientBedBuffer,
  type ProceduralAmbientKind,
} from "../utils/audioMastering";
import {
  generateOneShotSfx,
  type OneShotSfxKind,
} from "../utils/freeEngine";

interface MusicSfxPanelProps {
  state: MusicSfxState;
  onChange: React.Dispatch<React.SetStateAction<MusicSfxState>>;
  onOpenExportModal: () => void;
  hasVoiceAudio: boolean;
}

const MUSIC_SYNTH_PRESETS: Array<{
  kind: ProceduralAmbientKind;
  label: string;
  mood: string;
}> = [
  { kind: "soft-pad", label: "Soft Ambient Pad", mood: "Calm & Atmospheric" },
  { kind: "warm-strings", label: "Warm Storytelling Bed", mood: "Romantic & Tender" },
  { kind: "melancholy-pad", label: "Melancholy Drone", mood: "Sad & Melancholic" },
  { kind: "dark-drone", label: "Suspense Dark Tension", mood: "Suspense & Thriller" },
];

const SFX_SYNTH_PRESETS: Array<{
  kind: ProceduralAmbientKind;
  label: string;
  category: string;
}> = [
  { kind: "rain", label: "Steady Monsoon Rain", category: "Rain & Thunder" },
  { kind: "wind", label: "Night Wind & Air", category: "Wind & Night Air" },
  { kind: "river", label: "River & Water Flow", category: "River & Water" },
  { kind: "thunder", label: "Distant Low Thunder", category: "Rain & Thunder" },
  { kind: "room", label: "Quiet Room Ambience", category: "Room & Indoor Ambience" },
];

export const MusicSfxPanel: React.FC<MusicSfxPanelProps> = ({
  state,
  onChange,
  onOpenExportModal,
  hasVoiceAudio,
}) => {
  const musicInputRef = useRef<HTMLInputElement | null>(null);
  const sfxInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  const [previewingKind, setPreviewingKind] = useState<"music" | "sfx" | null>(
    null
  );
  const [busyTrack, setBusyTrack] = useState<"music" | "sfx" | null>(null);
  const [selectedMusicMood, setSelectedMusicMood] = useState<string>(
    MUSIC_MOOD_CATEGORIES[0].label
  );
  const [selectedSfxCat, setSelectedSfxCat] = useState<string>(
    SFX_CATEGORIES[0].label
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stopPreview = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
      previewAudioRef.current = null;
    }
    setPreviewingKind(null);
  };

  const togglePreview = (kind: "music" | "sfx") => {
    const track = kind === "music" ? state.music : state.sfx;
    if (!track) return;
    if (previewingKind === kind) {
      stopPreview();
      return;
    }
    stopPreview();
    const audio = new Audio(track.audioUrl);
    audio.volume = Math.max(0, Math.min(1, track.muted ? 0 : track.volume));
    audio.loop = track.loop;
    audio.onended = () => setPreviewingKind(null);
    previewAudioRef.current = audio;
    void audio.play().catch(() => setPreviewingKind(null));
    setPreviewingKind(kind);
  };

  const decodeAudioFile = async (file: File): Promise<AudioBuffer> => {
    const arr = await file.arrayBuffer();
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new Ctx();
    try {
      return await ctx.decodeAudioData(arr.slice(0));
    } finally {
      await ctx.close();
    }
  };

  const handleImportFile = async (kind: "music" | "sfx", file: File) => {
    setErrorMsg(null);
    setBusyTrack(kind);
    stopPreview();
    try {
      const buffer = await decodeAudioFile(file);
      const url = URL.createObjectURL(file);
      const nextTrack: AuxAudioTrack = {
        id: `${kind}-${Date.now()}`,
        name: file.name.replace(/\.[^.]+$/, ""),
        category: kind === "music" ? selectedMusicMood : selectedSfxCat,
        source: "upload",
        audioUrl: url,
        audioBuffer: buffer,
        durationSec: buffer.duration,
        peaks: extractPeaksFromAudioBuffer(buffer, 96),
        enabled: true,
        muted: false,
        volume: kind === "music" ? 0.25 : 0.45,
        fadeInSec: kind === "music" ? 1.5 : 0.3,
        fadeOutSec: kind === "music" ? 2.0 : 0.5,
        loop: kind === "music",
        trimStartSec: 0,
        trimEndSec: buffer.duration,
        startOffsetSec: 0,
      };
      onChange((prev) => {
        const old = prev[kind];
        if (old?.audioUrl) URL.revokeObjectURL(old.audioUrl);
        return { ...prev, [kind]: nextTrack };
      });
    } catch {
      setErrorMsg(
        `Could not decode "${file.name}". Please upload a valid MP3, WAV, OGG, or M4A audio file.`
      );
    } finally {
      setBusyTrack(null);
    }
  };

  const handleGenerateBed = async (
    kind: "music" | "sfx",
    synthKind: ProceduralAmbientKind,
    label: string,
    category: string
  ) => {
    setErrorMsg(null);
    setBusyTrack(kind);
    stopPreview();
    try {
      // FREE MODE: generate a 60 s bed (was 14 s). The mix loops it seamlessly
      // for the full narration length, so a bed never "runs out" mid-chapter.
      const buffer = await generateAmbientBedBuffer(synthKind, 60);
      const wav = encodeAudioBufferToWav(buffer);
      const nextTrack: AuxAudioTrack = {
        id: `${kind}-${Date.now()}`,
        name: label,
        category,
        source: "generated",
        audioUrl: wav.blobUrl,
        audioBuffer: buffer,
        durationSec: buffer.duration,
        peaks: extractPeaksFromAudioBuffer(buffer, 96),
        enabled: true,
        muted: false,
        volume: kind === "music" ? 0.22 : 0.38,
        fadeInSec: kind === "music" ? 1.5 : 0.5,
        fadeOutSec: kind === "music" ? 2.0 : 0.8,
        loop: true,
        trimStartSec: 0,
        trimEndSec: buffer.duration,
        startOffsetSec: 0,
      };
      onChange((prev) => {
        const old = prev[kind];
        if (old?.audioUrl) URL.revokeObjectURL(old.audioUrl);
        return { ...prev, [kind]: nextTrack };
      });
    } catch {
      setErrorMsg("Could not synthesize ambient bed in this browser.");
    } finally {
      setBusyTrack(null);
    }
  };

  // FREE MODE: one-shot SFX, synthesized on-device (no files, no downloads).
  // Loads into the SFX slot so it can be placed on the timeline / exported.
  const ONE_SHOT_SFX: Array<{ kind: OneShotSfxKind; label: string }> = [
    { kind: "door", label: "Door Creak + Thud" },
    { kind: "footsteps", label: "Footsteps (6 steps)" },
    { kind: "thunder-clap", label: "Thunder Clap" },
    { kind: "birds", label: "Birdsong" },
  ];

  const handleGenerateOneShot = async (kind: OneShotSfxKind, label: string) => {
    setErrorMsg(null);
    setBusyTrack("sfx");
    stopPreview();
    try {
      const buffer = await generateOneShotSfx(kind);
      const wav = encodeAudioBufferToWav(buffer);
      const nextTrack: AuxAudioTrack = {
        id: `sfx-${Date.now()}`,
        name: label,
        category: "One-shot SFX",
        source: "generated",
        audioUrl: wav.blobUrl,
        audioBuffer: buffer,
        durationSec: buffer.duration,
        peaks: extractPeaksFromAudioBuffer(buffer, 96),
        enabled: true,
        muted: false,
        volume: 0.5,
        fadeInSec: 0.05,
        fadeOutSec: 0.3,
        loop: false,
        trimStartSec: 0,
        trimEndSec: buffer.duration,
        startOffsetSec: 0,
      };
      onChange((prev) => {
        const old = prev.sfx;
        if (old?.audioUrl) URL.revokeObjectURL(old.audioUrl);
        return { ...prev, sfx: nextTrack };
      });
    } catch {
      setErrorMsg("Could not synthesize that sound effect in this browser.");
    } finally {
      setBusyTrack(null);
    }
  };

  const updateTrack = (
    kind: "music" | "sfx",
    patch: Partial<AuxAudioTrack>
  ) => {
    onChange((prev) => {
      const cur = prev[kind];
      if (!cur) return prev;
      return { ...prev, [kind]: { ...cur, ...patch } };
    });
  };

  const removeTrack = (kind: "music" | "sfx") => {
    if (previewingKind === kind) stopPreview();
    onChange((prev) => {
      const old = prev[kind];
      if (old?.audioUrl) URL.revokeObjectURL(old.audioUrl);
      return { ...prev, [kind]: null };
    });
  };

  const renderTrackCard = (
    kind: "music" | "sfx",
    title: string,
    track: AuxAudioTrack | null,
    categories: string[],
    selectedCat: string,
    onSelectCat: (c: string) => void
  ) => {
    const isPreviewing = previewingKind === kind;
    const isBusy = busyTrack === kind;
    const presets = kind === "music" ? MUSIC_SYNTH_PRESETS : SFX_SYNTH_PRESETS;

    return (
      <div className="border-b border-[#1E2330] pb-4 mb-4 last:border-b-0 last:mb-0">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-1.5 min-w-0">
            {kind === "music" ? (
              <Music2 className="w-3.5 h-3.5 text-[#E59A3C] shrink-0" />
            ) : (
              <Wind className="w-3.5 h-3.5 text-[#34D399] shrink-0" />
            )}
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#E2E8F0]">
              {title}
            </span>
            <span className="text-[10px] text-[#64748B]">(Optional)</span>
          </div>

          <button
            type="button"
            onClick={() =>
              kind === "music"
                ? musicInputRef.current?.click()
                : sfxInputRef.current?.click()
            }
            disabled={isBusy}
            className="inline-flex items-center gap-1 h-6 px-2 rounded border border-[#262C3A] bg-[#161B24] hover:border-[#E59A3C]/50 text-[10px] font-medium text-[#E2E8F0] transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3 h-3 text-[#E59A3C]" />
            Import Audio
          </button>
        </div>

        {/* Category Tag Selector */}
        <div className="mb-2.5">
          <select
            value={track ? track.category : selectedCat}
            onChange={(e) => {
              onSelectCat(e.target.value);
              if (track) updateTrack(kind, { category: e.target.value });
            }}
            aria-label={`${title} category`}
            className="w-full h-7 px-2 rounded bg-[#0C0E12] border border-[#262C3A] text-[11px] text-[#CBD5E1] focus:outline-none focus:border-[#E59A3C]/60"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {track ? (
          <div className="rounded-lg border border-[#262C3A] bg-[#131720] p-2.5 space-y-2.5">
            {/* Track Header + Actions */}
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[#F1F5F9] truncate">
                  {track.name}
                </p>
                <p className="text-[10px] text-[#64748B] font-mono tabular-nums">
                  {formatDuration(track.durationSec)} ·{" "}
                  {track.source === "generated" ? "Studio Bed" : "Imported"}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => togglePreview(kind)}
                  title={isPreviewing ? "Stop Preview" : "Preview Track"}
                  className={`w-6 h-6 rounded flex items-center justify-center border transition-colors ${
                    isPreviewing
                      ? "bg-[#E59A3C] border-[#E59A3C] text-[#0C0E12]"
                      : "bg-[#1A202E] border-[#2D3547] text-[#CBD5E1] hover:text-white"
                  }`}
                >
                  {isPreviewing ? (
                    <Square className="w-2.5 h-2.5 fill-current" />
                  ) : (
                    <Play className="w-3 h-3 fill-current" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => updateTrack(kind, { muted: !track.muted })}
                  title={track.muted ? "Unmute Track" : "Mute Track"}
                  className={`w-6 h-6 rounded flex items-center justify-center border transition-colors ${
                    track.muted
                      ? "bg-red-500/20 border-red-500/40 text-red-400"
                      : "bg-[#1A202E] border-[#2D3547] text-[#94A3B8] hover:text-white"
                  }`}
                >
                  {track.muted ? (
                    <VolumeX className="w-3 h-3" />
                  ) : (
                    <Volume2 className="w-3 h-3" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => removeTrack(kind)}
                  title="Remove Track"
                  className="w-6 h-6 rounded flex items-center justify-center border border-[#2D3547] bg-[#1A202E] text-[#94A3B8] hover:text-red-400 hover:border-red-500/40 transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Enable & Loop toggles */}
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <label className="inline-flex items-center gap-1.5 text-[#CBD5E1] cursor-pointer">
                <input
                  type="checkbox"
                  checked={track.enabled}
                  onChange={(e) =>
                    updateTrack(kind, { enabled: e.target.checked })
                  }
                  className="accent-[#E59A3C]"
                />
                Include in Mix
              </label>
              <label className="inline-flex items-center gap-1.5 text-[#CBD5E1] cursor-pointer">
                <input
                  type="checkbox"
                  checked={track.loop}
                  onChange={(e) => updateTrack(kind, { loop: e.target.checked })}
                  className="accent-[#E59A3C]"
                />
                Loop Under Voice
              </label>
            </div>

            {/* Volume */}
            <div>
              <div className="flex items-center justify-between text-[10px] mb-1">
                <span className="text-[#94A3B8]">Volume</span>
                <span className="font-mono tabular-nums text-[#E2E8F0]">
                  {Math.round(track.volume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(track.volume * 100)}
                onChange={(e) =>
                  updateTrack(kind, { volume: Number(e.target.value) / 100 })
                }
                className="w-full accent-[#E59A3C] h-1.5"
              />
            </div>

            {/* Fade In / Fade Out / Start Offset */}
            <div className="grid grid-cols-3 gap-1.5">
              <div>
                <label className="block text-[9px] text-[#64748B] mb-0.5">
                  Fade In (s)
                </label>
                <input
                  type="number"
                  min={0}
                  max={10}
                  step={0.2}
                  value={track.fadeInSec}
                  onChange={(e) =>
                    updateTrack(kind, {
                      fadeInSec: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full h-6 px-1.5 rounded bg-[#0C0E12] border border-[#262C3A] text-[10px] font-mono tabular-nums text-[#E2E8F0]"
                />
              </div>
              <div>
                <label className="block text-[9px] text-[#64748B] mb-0.5">
                  Fade Out (s)
                </label>
                <input
                  type="number"
                  min={0}
                  max={10}
                  step={0.2}
                  value={track.fadeOutSec}
                  onChange={(e) =>
                    updateTrack(kind, {
                      fadeOutSec: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full h-6 px-1.5 rounded bg-[#0C0E12] border border-[#262C3A] text-[10px] font-mono tabular-nums text-[#E2E8F0]"
                />
              </div>
              <div>
                <label className="block text-[9px] text-[#64748B] mb-0.5">
                  Start At (s)
                </label>
                <input
                  type="number"
                  min={0}
                  max={600}
                  step={0.5}
                  value={track.startOffsetSec}
                  onChange={(e) =>
                    updateTrack(kind, {
                      startOffsetSec: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full h-6 px-1.5 rounded bg-[#0C0E12] border border-[#262C3A] text-[10px] font-mono tabular-nums text-[#E2E8F0]"
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-[10px] text-[#64748B] leading-relaxed">
              No {kind === "music" ? "background music" : "SFX"} loaded — pure
              narration exports cleanly without it. Import your own file or
              generate a subtle studio bed:
            </p>
            <div className="grid grid-cols-1 gap-1">
              {presets.map((p) => (
                <button
                  key={p.kind}
                  type="button"
                  disabled={isBusy}
                  onClick={() =>
                    void handleGenerateBed(
                      kind,
                      p.kind,
                      p.label,
                      "mood" in p ? p.mood : p.category
                    )
                  }
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded border border-[#1E2330] bg-[#131720] hover:border-[#E59A3C]/40 hover:bg-[#171C28] text-left transition-colors"
                >
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-[#CBD5E1] truncate">
                    <Sparkles className="w-3 h-3 text-[#E59A3C] shrink-0" />
                    {p.label}
                  </span>
                  <span className="text-[9px] text-[#64748B] shrink-0">
                    60s Bed · loops
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="p-3.5 text-[#E2E8F0]">
      <input
        ref={musicInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportFile("music", f);
          e.target.value = "";
        }}
      />
      <input
        ref={sfxInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportFile("sfx", f);
          e.target.value = "";
        }}
      />

      {errorMsg && (
        <div className="mb-3 p-2 rounded border border-red-500/30 bg-red-500/10 text-[11px] text-red-300">
          {errorMsg}
        </div>
      )}

      {renderTrackCard(
        "music",
        "Background Music",
        state.music,
        MUSIC_MOOD_CATEGORIES.map((c) => c.label),
        selectedMusicMood,
        setSelectedMusicMood
      )}

      {renderTrackCard(
        "sfx",
        "Ambience & SFX",
        state.sfx,
        SFX_CATEGORIES.map((c) => c.label),
        selectedSfxCat,
        setSelectedSfxCat
      )}

      {/* One-shot SFX — synthesized on-device, free */}
      <div className="border-t border-[#1E2330] pt-3.5 mt-2 space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#E2E8F0]">
          One-shot SFX (free · synthesized)
        </p>
        <p className="text-[10px] text-[#64748B] leading-relaxed">
          Loads into the SFX slot above — set its Start Offset on the timeline to
          place it at the right moment in the story.
        </p>
        <div className="grid grid-cols-2 gap-1.5">
          {ONE_SHOT_SFX.map((s) => (
            <button
              key={s.kind}
              type="button"
              disabled={busyTrack === "sfx"}
              onClick={() => void handleGenerateOneShot(s.kind, s.label)}
              className="px-2 py-1.5 rounded border border-[#1E2330] bg-[#131720] hover:border-[#E59A3C]/40 text-left text-[11px] text-[#CBD5E1] disabled:opacity-40"
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Auto Music Ducking */}
      <div className="border-t border-[#1E2330] pt-3.5 mt-2 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-[#E59A3C]" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#E2E8F0]">
              Auto Music Ducking
            </span>
          </div>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-[#CBD5E1] cursor-pointer">
            <input
              type="checkbox"
              checked={state.duckingEnabled}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  duckingEnabled: e.target.checked,
                }))
              }
              className="accent-[#E59A3C]"
            />
            {state.duckingEnabled ? "Active" : "Off"}
          </label>
        </div>

        <p className="text-[10px] text-[#64748B] leading-relaxed">
          Automatically dips background music during speech and gently rises
          during narration pauses.
        </p>

        {state.duckingEnabled && (
          <div>
            <div className="flex items-center justify-between text-[10px] mb-1">
              <span className="text-[#94A3B8]">Ducking Depth</span>
              <span className="font-mono tabular-nums text-[#E59A3C]">
                {state.duckingReductionDb} dB
              </span>
            </div>
            <input
              type="range"
              min={-18}
              max={-2}
              step={1}
              value={state.duckingReductionDb}
              onChange={(e) =>
                onChange((prev) => ({
                  ...prev,
                  duckingReductionDb: Number(e.target.value),
                }))
              }
              className="w-full accent-[#E59A3C] h-1.5"
            />
          </div>
        )}

        <button
          type="button"
          onClick={onOpenExportModal}
          disabled={!hasVoiceAudio && !state.music && !state.sfx}
          className="w-full mt-2 h-8 rounded-md bg-[#E59A3C] hover:bg-[#F0AD54] disabled:opacity-40 disabled:cursor-not-allowed text-[#0C0E12] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Export Track Mix…
        </button>
      </div>
    </div>
  );
};
