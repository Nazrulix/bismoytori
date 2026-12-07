import { useMemo, useState } from "react";
import { Minus, Plus, RotateCcw, Sparkles } from "lucide-react";
import { EQ_BANDS, EQ_PRESETS, FLAT_EQ_GAINS } from "../data/presets";
import type { EqBandGains, MasteringSettings } from "../types/voice";
import { formatTimecode } from "../utils/audio";
import { computeEqCurvePath } from "../utils/audioMastering";

interface MasteringConsoleProps {
  mastering: MasteringSettings;
  durationSec: number;
  hasAudio: boolean;
  isEditingProvided: boolean;
  onChange: (patch: Partial<MasteringSettings>) => void;
  onNormalizeGain: () => void;
  onResetAll: () => void;
}

export function MasteringConsole({
  mastering,
  durationSec,
  hasAudio,
  isEditingProvided,
  onChange,
  onNormalizeGain,
  onResetAll,
}: MasteringConsoleProps) {
  const [speedDraft, setSpeedDraft] = useState<string | null>(null);

  const clampSpeed = (val: number) =>
    Math.round(Math.max(0.5, Math.min(2.0, val)) * 100) / 100;

  const stepSpeed = (delta: number) => {
    setSpeedDraft(null);
    onChange({ playbackSpeed: clampSpeed(mastering.playbackSpeed + delta) });
  };

  const commitSpeedDraft = (raw: string) => {
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed)) {
      onChange({ playbackSpeed: clampSpeed(parsed) });
    }
    setSpeedDraft(null);
  };

  const handleBandChange = (index: number, dbValue: number) => {
    const next = [...mastering.eqBands] as EqBandGains;
    next[index] = Math.round(Math.max(-12, Math.min(12, dbValue)) * 2) / 2;
    onChange({
      eqBands: next,
      eqPresetId: "custom",
      eqBypassed: false,
    });
  };

  const handleSelectPreset = (presetId: string, gains: EqBandGains) => {
    onChange({
      eqBands: [...gains] as EqBandGains,
      eqPresetId: presetId,
      eqBypassed: false,
    });
  };

  const curvePath = useMemo(
    () => computeEqCurvePath(mastering.eqBands, mastering.eqBypassed, 300, 56),
    [mastering.eqBands, mastering.eqBypassed]
  );

  const safeDur = Math.max(0.1, durationSec || 0);
  const trimStart = Math.max(0, Math.min(safeDur, mastering.trimStartSec));
  const trimEnd =
    mastering.trimEndSec > trimStart && mastering.trimEndSec <= safeDur + 0.05
      ? Math.min(safeDur, mastering.trimEndSec)
      : safeDur;

  return (
    <div
      id="audio-editor"
      aria-label="Mastering console and 6-band equalizer"
      className="divide-y divide-[#1E2330]"
    >
      {/* Playback Speed (0.01x precision) */}
      <div className="px-4 py-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <label
              htmlFor="precision-speed-input"
              className="text-[11px] font-semibold uppercase tracking-wider text-[#8A93A5]"
            >
              Playback Speed (0.01×)
            </label>
            {isEditingProvided && (
              <p className="text-[10px] text-[#F0AD54] mt-0.5">
                Editing provided reference audio
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onResetAll}
            className="inline-flex items-center gap-1 text-[11px] text-[#9AA3B2] hover:text-[#F4F5F7] transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset All</span>
          </button>
        </div>

        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() => stepSpeed(-0.05)}
            aria-label="Decrease speed by 0.05"
            className="h-7 px-2 rounded-md border border-[#252B3B] bg-[#141822] text-[11px] font-mono tabular-nums text-[#9AA3B2] hover:text-[#F4F5F7] hover:border-[#3A4358] transition-colors"
          >
            −0.05
          </button>
          <button
            type="button"
            onClick={() => stepSpeed(-0.01)}
            aria-label="Decrease speed by 0.01"
            className="h-7 px-1.5 inline-flex items-center gap-0.5 rounded-md border border-[#252B3B] bg-[#141822] text-[11px] font-mono tabular-nums text-[#F4F5F7] hover:border-[#E59A3C]/70 transition-colors"
          >
            <Minus className="w-2.5 h-2.5 text-[#E59A3C]" />
            <span>.01</span>
          </button>

          <div className="relative flex-1 max-w-[78px]">
            <input
              id="precision-speed-input"
              type="text"
              inputMode="decimal"
              value={
                speedDraft !== null
                  ? speedDraft
                  : mastering.playbackSpeed.toFixed(2)
              }
              onChange={(e) => setSpeedDraft(e.target.value)}
              onBlur={(e) => commitSpeedDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  commitSpeedDraft((e.target as HTMLInputElement).value);
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  stepSpeed(0.01);
                } else if (e.key === "ArrowDown") {
                  e.preventDefault();
                  stepSpeed(-0.01);
                }
              }}
              aria-label="Exact playback speed multiplier"
              className="w-full h-7 px-2 pr-4 rounded-md bg-[#0C0E12] border border-[#E59A3C]/50 text-center font-mono text-xs tabular-nums text-[#F4F5F7] focus:outline-none focus:border-[#E59A3C]"
            />
            <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-[#8A93A5]">
              ×
            </span>
          </div>

          <button
            type="button"
            onClick={() => stepSpeed(0.01)}
            aria-label="Increase speed by 0.01"
            className="h-7 px-1.5 inline-flex items-center gap-0.5 rounded-md border border-[#252B3B] bg-[#141822] text-[11px] font-mono tabular-nums text-[#F4F5F7] hover:border-[#E59A3C]/70 transition-colors"
          >
            <Plus className="w-2.5 h-2.5 text-[#E59A3C]" />
            <span>.01</span>
          </button>
          <button
            type="button"
            onClick={() => stepSpeed(0.05)}
            aria-label="Increase speed by 0.05"
            className="h-7 px-2 rounded-md border border-[#252B3B] bg-[#141822] text-[11px] font-mono tabular-nums text-[#9AA3B2] hover:text-[#F4F5F7] hover:border-[#3A4358] transition-colors"
          >
            +0.05
          </button>
        </div>

        <input
          type="range"
          min={0.5}
          max={2.0}
          step={0.01}
          value={mastering.playbackSpeed}
          onChange={(e) =>
            onChange({ playbackSpeed: clampSpeed(Number(e.target.value)) })
          }
          aria-label="Playback speed slider"
          className="w-full accent-[#E59A3C] cursor-pointer"
        />
        <div className="flex justify-between text-[10px] font-mono tabular-nums text-[#6B7487]">
          <span>0.50×</span>
          <button
            type="button"
            onClick={() => onChange({ playbackSpeed: 1.0 })}
            className="text-[#9AA3B2] hover:text-[#F0AD54]"
          >
            1.00×
          </button>
          <span>1.50×</span>
          <span>2.00×</span>
        </div>
      </div>

      {/* 6-Band Vocal Equalizer */}
      <div className="px-4 py-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8A93A5] whitespace-nowrap">
              6-Band Vocal EQ
            </span>
            <span
              className={`text-[10px] font-mono truncate ${
                mastering.eqBypassed
                  ? "text-[#6E778B]"
                  : mastering.eqPresetId === "custom"
                    ? "text-[#F0AD54] font-semibold"
                    : "text-[#8A93A5]"
              }`}
            >
              {mastering.eqBypassed
                ? "Bypassed"
                : mastering.eqPresetId === "custom"
                  ? "Custom"
                  : EQ_PRESETS.find((p) => p.id === mastering.eqPresetId)
                      ?.label ?? "Flat"}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              aria-pressed={mastering.eqBypassed}
              onClick={() => onChange({ eqBypassed: !mastering.eqBypassed })}
              title="Compare processed EQ vs dry audio"
              className={`h-6 px-2 rounded border text-[11px] font-medium transition-colors whitespace-nowrap ${
                mastering.eqBypassed
                  ? "border-[#E59A3C]/70 bg-[#E59A3C]/14 text-[#F0AD54]"
                  : "border-[#252B3B] bg-[#141822] text-[#C5CBD6] hover:text-[#F4F5F7] hover:border-[#3A4358]"
              }`}
            >
              {mastering.eqBypassed ? "Bypassed" : "Bypass A/B"}
            </button>
            <button
              type="button"
              onClick={() => handleSelectPreset("flat", FLAT_EQ_GAINS)}
              title="Reset all 6 EQ bands to 0 dB"
              className="h-6 px-2 rounded border border-[#252B3B] bg-[#141822] text-[11px] text-[#9AA3B2] hover:text-[#F4F5F7] hover:border-[#3A4358] transition-colors"
            >
              Flat
            </button>
          </div>
        </div>

        {/* EQ Preset grid */}
        <div className="grid grid-cols-2 gap-1">
          {EQ_PRESETS.map((preset) => {
            const active =
              !mastering.eqBypassed && mastering.eqPresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectPreset(preset.id, preset.gains)}
                className={`h-7 px-2 rounded-md text-[11px] font-medium border transition-colors whitespace-nowrap truncate text-left flex items-center justify-between gap-1 ${
                  active
                    ? "border-[#E59A3C]/80 bg-[#E59A3C]/14 text-[#F0AD54]"
                    : "border-[#222736] bg-[#131720] text-[#9AA3B2] hover:text-[#F4F5F7] hover:border-[#343C50]"
                }`}
              >
                <span className="truncate">{preset.label}</span>
                {active && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#E59A3C] shrink-0" />
                )}
              </button>
            );
          })}
        </div>

        {!mastering.eqBypassed && mastering.eqPresetId === "custom" && (
          <div className="flex items-center justify-between px-2 py-1 rounded-md border border-[#E59A3C]/35 bg-[#E59A3C]/8 text-[10.5px]">
            <span className="text-[#F0AD54] font-medium">
              Custom EQ curve active
            </span>
            <button
              type="button"
              onClick={() => handleSelectPreset("flat", FLAT_EQ_GAINS)}
              className="text-[#9AA3B2] hover:text-[#F4F5F7] underline"
            >
              Reset
            </button>
          </div>
        )}

        {/* Frequency response SVG curve */}
        <div className="rounded-lg bg-[#0C0E12] border border-[#1E2330] px-2 py-1.5">
          <svg
            viewBox="0 0 300 56"
            className="w-full h-14 overflow-visible"
            aria-hidden="true"
          >
            <line
              x1="0"
              y1="14"
              x2="300"
              y2="14"
              stroke="rgba(154,163,178,0.1)"
              strokeDasharray="3 4"
            />
            <line
              x1="0"
              y1="28"
              x2="300"
              y2="28"
              stroke="rgba(154,163,178,0.22)"
            />
            <line
              x1="0"
              y1="42"
              x2="300"
              y2="42"
              stroke="rgba(154,163,178,0.1)"
              strokeDasharray="3 4"
            />
            <path
              d={curvePath}
              fill="none"
              stroke={mastering.eqBypassed ? "#5A6376" : "#E59A3C"}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        {/* 6 Compact Vertical Faders */}
        <div className="grid grid-cols-6 gap-1">
          {EQ_BANDS.map((band) => {
            const db = mastering.eqBands[band.index] ?? 0;
            const formattedDb = `${db > 0 ? "+" : ""}${db.toFixed(1)}`;
            return (
              <div
                key={band.frequency}
                className="flex flex-col items-center bg-[#0C0E12] border border-[#1E2330] rounded-md py-2 px-0.5"
              >
                <span
                  className={`text-[10px] font-mono tabular-nums ${
                    Math.abs(db) > 0.05 && !mastering.eqBypassed
                      ? "text-[#F0AD54]"
                      : "text-[#7A8396]"
                  }`}
                >
                  {formattedDb}
                </span>

                <div className="h-24 w-7 flex items-center justify-center my-0.5 overflow-hidden">
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={db}
                    onChange={(e) =>
                      handleBandChange(band.index, Number(e.target.value))
                    }
                    onDoubleClick={() => handleBandChange(band.index, 0)}
                    aria-label={`${band.shortFreq} ${band.label} gain in decibels`}
                    title={`${band.label} (${band.shortFreq}) — double-click to reset`}
                    className="w-20 -rotate-90 accent-[#E59A3C] cursor-pointer"
                  />
                </div>

                <span className="text-[10px] font-medium text-[#D5DBE5] truncate max-w-full">
                  {band.label}
                </span>
                <span className="text-[9px] font-mono tabular-nums text-[#6B7487]">
                  {band.shortFreq.replace(" Hz", "").replace(" kHz", "k")}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Direct Audio Controls: Gain, Pitch, Normalize, Trim & Fades */}
      <div className="px-4 py-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8A93A5]">
            Direct Audio Controls
          </span>
          <button
            type="button"
            disabled={!hasAudio}
            onClick={onNormalizeGain}
            className="h-6 px-2 inline-flex items-center gap-1 rounded border border-[#252B3B] bg-[#141822] text-[11px] font-medium text-[#D0D5DF] hover:text-[#F4F5F7] hover:border-[#3A4358] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Sparkles className="w-3 h-3 text-[#E59A3C]" />
            <span>Auto Normalize</span>
          </button>
        </div>

        {/* Output Gain */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="gain-slider" className="text-[#C5CBD6]">
              Output Gain
            </label>
            <span className="font-mono tabular-nums text-[#F0AD54] text-[11px]">
              {mastering.gainDb > 0 ? "+" : ""}
              {mastering.gainDb.toFixed(1)} dB
            </span>
          </div>
          <input
            id="gain-slider"
            type="range"
            disabled={!hasAudio}
            min={-12}
            max={12}
            step={0.5}
            value={mastering.gainDb}
            onChange={(e) => onChange({ gainDb: Number(e.target.value) })}
            className="w-full accent-[#E59A3C] cursor-pointer disabled:opacity-40"
          />
        </div>

        {/* Pitch Shift */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="pitch-slider" className="text-[#C5CBD6]">
              Pitch Shift
            </label>
            <span className="font-mono tabular-nums text-[#F0AD54] text-[11px]">
              {mastering.pitchSemitones > 0 ? "+" : ""}
              {mastering.pitchSemitones.toFixed(1)} st
            </span>
          </div>
          <input
            id="pitch-slider"
            type="range"
            disabled={!hasAudio}
            min={-6}
            max={6}
            step={0.5}
            value={mastering.pitchSemitones}
            onChange={(e) =>
              onChange({ pitchSemitones: Number(e.target.value) })
            }
            className="w-full accent-[#E59A3C] cursor-pointer disabled:opacity-40"
          />
        </div>

        {/* Trim Region */}
        <div className="pt-2 border-t border-[#1C212E] space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#C5CBD6] font-medium">Trim Region</span>
            <span className="font-mono tabular-nums text-[#8A93A5]">
              {formatTimecode(trimStart)} – {formatTimecode(trimEnd)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="trim-in-slider"
              className="text-[11px] text-[#7E879A] w-11 shrink-0"
            >
              In
            </label>
            <input
              id="trim-in-slider"
              type="range"
              disabled={!hasAudio}
              min={0}
              max={Math.max(0, trimEnd - 0.1)}
              step={0.05}
              value={trimStart}
              onChange={(e) =>
                onChange({
                  trimStartSec: Math.min(
                    Number(e.target.value),
                    Math.max(0, trimEnd - 0.1)
                  ),
                })
              }
              className="flex-1 accent-[#E59A3C] cursor-pointer disabled:opacity-40"
            />
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="trim-out-slider"
              className="text-[11px] text-[#7E879A] w-11 shrink-0"
            >
              Out
            </label>
            <input
              id="trim-out-slider"
              type="range"
              disabled={!hasAudio}
              min={Math.min(safeDur, trimStart + 0.1)}
              max={safeDur}
              step={0.05}
              value={trimEnd}
              onChange={(e) =>
                onChange({
                  trimEndSec: Math.max(
                    Number(e.target.value),
                    Math.min(safeDur, trimStart + 0.1)
                  ),
                })
              }
              className="flex-1 accent-[#E59A3C] cursor-pointer disabled:opacity-40"
            />
          </div>
        </div>

        {/* Fade Envelopes */}
        <div className="pt-2 border-t border-[#1C212E] space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-[#C5CBD6] font-medium">Fades</span>
            <span className="font-mono tabular-nums text-[#8A93A5]">
              In {mastering.fadeInSec.toFixed(1)}s · Out{" "}
              {mastering.fadeOutSec.toFixed(1)}s
            </span>
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="fade-in-slider"
              className="text-[11px] text-[#7E879A] w-11 shrink-0"
            >
              Fade In
            </label>
            <input
              id="fade-in-slider"
              type="range"
              disabled={!hasAudio}
              min={0}
              max={2.0}
              step={0.1}
              value={mastering.fadeInSec}
              onChange={(e) => onChange({ fadeInSec: Number(e.target.value) })}
              className="flex-1 accent-[#E59A3C] cursor-pointer disabled:opacity-40"
            />
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="fade-out-slider"
              className="text-[11px] text-[#7E879A] w-11 shrink-0"
            >
              Fade Out
            </label>
            <input
              id="fade-out-slider"
              type="range"
              disabled={!hasAudio}
              min={0}
              max={2.0}
              step={0.1}
              value={mastering.fadeOutSec}
              onChange={(e) => onChange({ fadeOutSec: Number(e.target.value) })}
              className="flex-1 accent-[#E59A3C] cursor-pointer disabled:opacity-40"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
