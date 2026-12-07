import React, { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Cpu,
  Download,
  Languages,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Settings2,
  Square,
  Volume2,
  X,
} from "lucide-react";
import type { VoiceName } from "../types/voice";
import type { MasteringSettings, MusicSfxState } from "../types/voice";
import {
  CHARACTER_LOCAL_VOICES,
  FREE_ENGINE_LABELS,
  countWords,
  formatDurationSec,
  type FreeEngineId,
  type FreeJobProgress,
} from "../utils/freeEngine";
import { LOCAL_LLM_MODELS, isWebGpuAvailable } from "../utils/localLlm";

export type EngineDrawerTab = "engine" | "settings";

interface EngineDrawerProps {
  open: boolean;
  initialTab: EngineDrawerTab;
  onClose: () => void;
  script: string;
  languageMode: "bangla" | "bilingual" | "english";
  activeCharacterVoice: VoiceName;
  activeCharacterName: string;
  engine: FreeEngineId;
  onEngineChange: (e: FreeEngineId) => void;
  /** "Load the free voice" — downloads the model once, then caches it. */
  onLoadVoice: () => Promise<void>;
  voiceStatus: string;
  voiceProgress: number;
  voiceReady: boolean;
  mature: boolean;
  onMatureChange: (v: boolean) => void;
  job: FreeJobProgress | null;
  isGenerating: boolean;
  onGenerateFree: () => void;
  onPauseResume: () => void;
  onCancel: () => void;
  onResumeSaved: () => void;
  hasSavedChunks: boolean;
  /** Local LLM (optional, for Auto XML / story analysis). */
  llmStatus: string;
  llmProgress: number;
  llmReady: boolean;
  onLoadLlm: (modelId: string) => Promise<void>;
  onAnalyzeFree: () => void;
  isAnalyzing: boolean;
  /** Settings tab: music ducking + mastering summary + export. */
  musicSfx: MusicSfxState;
  onMusicSfxChange: React.Dispatch<React.SetStateAction<MusicSfxState>>;
  mastering: MasteringSettings;
  hasAudio: boolean;
  onOpenMastering: () => void;
  onOpenMusicSfx: () => void;
  onOpenExport: () => void;
  onQuickExport: (format: "mp3" | "wav") => void;
}

/**
 * Engine & voices — a slide-in right drawer, NOT a strip in the centre
 * column.
 *
 * Why a drawer: the old in-flow panel sat inside a centre column whose
 * ancestors are `h-screen overflow-hidden`, so when it expanded it pushed
 * the script editor to near-zero height and its own lower half overflowed
 * below the viewport with no scroll container to reach it — the wheel did
 * nothing, the user could neither scroll down to the panel's bottom nor
 * back up. The drawer fixes that by construction: it is a fixed overlay
 * with its own internal scroll, it locks the page behind it while open,
 * and it closes with X / Esc / clicking the backdrop, returning focus to
 * the button that opened it. When closed it takes no space at all, so the
 * centre column is only the story/script editor.
 *
 * The audiobook-length picker and the "words in script" length line were
 * removed here on purpose: the target length was UI-only (generation
 * always synthesises the whole script), and the word-count line is not
 * needed in this drawer — Story Cast still shows the script's size.
 */
export const EngineDrawer: React.FC<EngineDrawerProps> = (props) => {
  const {
    open, initialTab, onClose, script, languageMode, activeCharacterVoice,
    activeCharacterName, engine, onEngineChange, onLoadVoice, voiceStatus,
    voiceProgress, voiceReady, mature, onMatureChange, job, isGenerating,
    onGenerateFree, onPauseResume, onCancel, onResumeSaved, hasSavedChunks,
    llmStatus, llmProgress, llmReady, onLoadLlm, onAnalyzeFree, isAnalyzing,
    musicSfx, onMusicSfxChange, mastering, hasAudio, onOpenMastering,
    onOpenMusicSfx, onOpenExport, onQuickExport,
  } = props;

  const [tab, setTab] = useState<EngineDrawerTab>(initialTab);
  const [llmModelId, setLlmModelId] = useState(LOCAL_LLM_MODELS[0].id);
  const [showVoiceMap, setShowVoiceMap] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

  // When opened: remember focus, focus the close button, lock the page
  // behind the drawer, and close on Esc. All restored on close.
  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    previouslyFocusedRef.current =
      (document.activeElement as HTMLElement | null) ?? null;
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
      previouslyFocusedRef.current?.focus?.();
    };
    // Re-run when the drawer is (re)opened; onClose is stable in App.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const words = countWords(script);
  const generateDisabled =
    isGenerating || words === 0 || engine === "local-speech";
  const voiceStateLabel = voiceReady
    ? "Voice ready"
    : voiceProgress > 0 && voiceProgress < 100
      ? `Loading voice · ${voiceProgress}%`
      : "Voice not loaded";

  const engineOptions: Array<{ id: FreeEngineId; disabled?: boolean; hint: string }> = [
    { id: "local-indic-ben", hint: "Bengali · Indic Tiny Matcha-TTS · female+male · ~91 MB first load · CC-BY-4.0 · 2.10% CER" },
    { id: "local-mms-ben", hint: "Bengali · MMS VITS · ~153 MB first load · CC-BY-NC 4.0 · fallback" },
    { id: "local-kokoro-en", disabled: languageMode !== "english", hint: "English only · Kokoro-82M · ~92 MB · Apache 2.0" },
    { id: "local-speech", hint: "Instant preview only — device voice, cannot export" },
    { id: "gemini-optional", hint: "Off by default · needs your own Gemini key · 10 free calls/day" },
  ];

  if (!open) return null;

  const tabBtn = (id: EngineDrawerTab, label: string, icon: React.ReactNode) => (
    <button
      key={id}
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => setTab(id)}
      className={`relative flex-1 h-9 inline-flex items-center justify-center gap-1.5 text-[12px] font-medium transition-colors ${
        tab === id ? "text-[#F0AD54] bg-[#151924]" : "text-[#8A93A5] hover:text-[#D5DBE5]"
      }`}
    >
      {icon}
      {label}
      {tab === id && <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[#E59A3C]" />}
    </button>
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Engine and voices">
      {/* Backdrop — click closes, page behind cannot scroll (body locked). */}
      <div className="fixed inset-0 bg-black/60" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 w-[400px] max-w-[92vw] h-full bg-[#11141C] border-l border-[#232836] flex flex-col shadow-2xl">
        {/* Header */}
        <div className="h-12 shrink-0 px-4 border-b border-[#1E2330] flex items-center gap-2">
          <Cpu className="w-4 h-4 text-[#E59A3C] shrink-0" />
          <span className="text-[13px] font-semibold text-[#F4F5F7] flex-1 min-w-0 truncate">
            Engine &amp; voices
          </span>
          <span className="text-[11px] text-[#94A3B8] truncate hidden sm:inline">
            {FREE_ENGINE_LABELS[engine]} · {activeCharacterName}
          </span>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close Engine and voices (Esc)"
            title="Close (Esc)"
            className="p-1.5 rounded text-[#8A93A5] hover:text-[#F4F5F7] hover:bg-[#1E2330]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div role="tablist" aria-label="Engine drawer tabs" className="shrink-0 flex border-b border-[#1E2330] bg-[#10131A] relative">
          {tabBtn("engine", "Engine", <Cpu className="w-3.5 h-3.5" />)}
          {tabBtn("settings", "Settings", <Settings2 className="w-3.5 h-3.5" />)}
        </div>

        {/* Scrollable body — the drawer scrolls internally, never the page. */}
        <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-4 space-y-4">
          {tab === "engine" && (
            <>
              <p className="text-[11px] leading-relaxed text-[#94A3B8]">
                Narration runs on this device with free open models. The
                Bengali voice downloads once (~91 MB) and is then cached, so
                it works offline afterwards. Two local Bengali voices (female
                + male) are mapped to the 5 characters with their own pitch
                and rate (see the voice map below).
              </p>

              {/* Engine picker */}
              <div>
                <label className="block text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1.5">
                  Narration engine
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  {engineOptions.map((o) => (
                    <button
                      key={o.id}
                      type="button"
                      disabled={o.disabled}
                      onClick={() => onEngineChange(o.id)}
                      className={`text-left px-3 py-2 rounded-lg border text-[11px] transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                        engine === o.id
                          ? "bg-[#E59A3C]/15 border-[#E59A3C] text-[#FDE68A]"
                          : "bg-[#141822] border-[#262C3A] text-[#CBD5E1] hover:border-[#3A4358]"
                      }`}
                    >
                      <span className="font-semibold block">{FREE_ENGINE_LABELS[o.id]}</span>
                      <span className="text-[10px] text-[#94A3B8]">{o.hint}</span>
                    </button>
                  ))}
                </div>
                {engine === "local-kokoro-en" && languageMode !== "english" && (
                  <p className="text-[11px] text-amber-300 mt-1.5">
                    Kokoro reads English only — switch Language to English to use it.
                  </p>
                )}
              </div>

              {/* Voice load / status — clear empty state */}
              <div className="rounded-lg border border-[#262C3A] bg-[#141822] p-3 space-y-2">
                <p className="text-[11px] font-semibold flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-[#E59A3C]" />
                  {voiceStateLabel}
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${voiceReady ? "bg-[#E59A3C]" : "bg-[#5B6478]"}`}
                  />
                </p>
                {!voiceReady ? (
                  <p className="text-[11px] leading-relaxed text-[#94A3B8]">
                    The voice is not loaded yet. One tap downloads it (~91 MB
                    for Bengali) and caches it in this browser — after that it
                    works offline and there is nothing more to download.
                  </p>
                ) : (
                  <p className="text-[11px] text-[#94A3B8]">{voiceStatus}</p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void onLoadVoice()}
                    disabled={voiceReady && engine !== "local-speech"}
                    className="h-8 px-3 rounded bg-[#E59A3C] hover:bg-[#F0AD54] disabled:opacity-50 text-[#0C0E12] text-[11px] font-semibold inline-flex items-center gap-1.5"
                  >
                    {voiceProgress > 0 && voiceProgress < 100 ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    {voiceReady ? "Voice ready ✓" : "Load voice (~91 MB)"}
                  </button>
                  {voiceProgress > 0 && voiceProgress < 100 && (
                    <span className="text-[11px] text-[#94A3B8]">{voiceProgress}%</span>
                  )}
                </div>
                {voiceProgress > 0 && voiceProgress < 100 && (
                  <div className="w-full h-1.5 rounded bg-[#1E2330] overflow-hidden">
                    <div className="h-full bg-[#E59A3C]" style={{ width: `${voiceProgress}%` }} />
                  </div>
                )}
              </div>

              {/* Voice map */}
              <div>
                <button
                  type="button"
                  onClick={() => setShowVoiceMap((v) => !v)}
                  className="text-[11px] font-medium text-[#F0AD54] hover:underline inline-flex items-center gap-1"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  {showVoiceMap ? "Hide" : "Show"} character → local voice map (5 characters, 2 Bengali voices)
                </button>
                {showVoiceMap && (
                  <table className="w-full mt-2 text-[11px] border border-[#262C3A] rounded-lg overflow-hidden">
                    <thead>
                      <tr className="bg-[#141822] text-[#94A3B8] text-left">
                        <th className="px-2 py-1.5 font-medium">Character</th>
                        <th className="px-2 py-1.5 font-medium">Local voice</th>
                        <th className="px-2 py-1.5 font-medium">Pitch / Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {CHARACTER_LOCAL_VOICES.map((m) => (
                        <tr
                          key={m.geminiVoice}
                          className={`border-t border-[#1E2330] ${m.characterName === activeCharacterName ? "bg-[#E59A3C]/10" : ""}`}
                        >
                          <td className="px-2 py-1.5 font-medium">{m.characterName}</td>
                          <td className="px-2 py-1.5 text-[#94A3B8]">{m.note}</td>
                          <td className="px-2 py-1.5 font-mono">
                            {m.pitchSemitones > 0 ? `+${m.pitchSemitones}` : m.pitchSemitones} st · {m.rate}×
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Generation — progress + actions */}
              <div className="rounded-lg border border-[#262C3A] bg-[#141822] p-3 space-y-2">
                <p className="text-[11px] font-semibold flex items-center gap-1.5">
                  <BookOpen className="w-3.5 h-3.5 text-[#E59A3C]" />
                  Generate audiobook
                </p>
                {job ? (
                  <div className="space-y-1">
                    <p className="text-[11px] font-medium">{job.phase}</p>
                    <div className="w-full h-1.5 rounded bg-[#1E2330] overflow-hidden">
                      <div className="h-full bg-[#E59A3C]" style={{ width: `${job.percent}%` }} />
                    </div>
                    <p className="text-[11px] text-[#94A3B8] font-mono">
                      Chunk {job.completedChunks} of {job.totalChunks} · {job.percent}% ·{" "}
                      {job.wordsDone.toLocaleString()}/{job.totalWords.toLocaleString()} words ·{" "}
                      {formatDurationSec(job.durationSecSoFar)} audio · elapsed {formatDurationSec(job.elapsedSec)}
                      {job.etaSec !== null ? ` · ~${formatDurationSec(job.etaSec)} left` : ""}
                      {job.status === "paused" ? " · PAUSED — finished chunks are saved" : ""}
                    </p>
                    <p className="text-[10px] text-[#64748B]">
                      Chunks are saved in this browser as they finish, so reloading the page never loses work.
                    </p>
                    {job.error && (
                      <div className="rounded border border-[#5B2127] bg-[#211114] px-2.5 py-2 space-y-1.5">
                        <p className="text-[11px] text-red-300">{job.error}</p>
                        <button
                          type="button"
                          onClick={onGenerateFree}
                          disabled={isGenerating}
                          className="h-7 px-2.5 rounded bg-[#E59A3C] text-[#0C0E12] text-[11px] font-semibold disabled:opacity-40"
                        >
                          Retry generation
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#94A3B8]">
                    Narrator for this take: <strong className="text-[#E2E8F0]">{activeCharacterName}</strong> —
                    the take, player and export filename all follow the selected narrator. The whole script is
                    generated in ~180-word chunks, saved as they finish.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={onGenerateFree}
                    disabled={generateDisabled}
                    className="h-9 px-4 rounded bg-[#E59A3C] hover:bg-[#F0AD54] disabled:opacity-40 text-[#0C0E12] text-[12px] font-semibold inline-flex items-center gap-1.5"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Generate Audiobook
                  </button>
                  {isGenerating && job && (
                    <>
                      <button
                        type="button"
                        onClick={onPauseResume}
                        className="h-9 px-3 rounded border border-[#2A3142] bg-[#181D28] text-[12px] font-medium inline-flex items-center gap-1.5"
                      >
                        {job.status === "paused" ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                        {job.status === "paused" ? "Resume" : "Pause"}
                      </button>
                      <button
                        type="button"
                        onClick={onCancel}
                        className="h-9 px-3 rounded border border-red-500/40 bg-red-500/10 text-red-300 text-[12px] font-medium inline-flex items-center gap-1.5"
                      >
                        <Square className="w-3.5 h-3.5" /> Cancel
                      </button>
                    </>
                  )}
                  {hasSavedChunks && !isGenerating && (
                    <button
                      type="button"
                      onClick={onResumeSaved}
                      className="h-9 px-3 rounded border border-[#E59A3C]/40 bg-[#E59A3C]/10 text-[#F0AD54] text-[12px] font-medium inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Resume saved chunks
                    </button>
                  )}
                </div>
              </div>

              {/* Local LLM */}
              <div className="rounded-lg border border-[#262C3A] bg-[#141822] p-3 space-y-2">
                <p className="text-[11px] font-semibold flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[#E59A3C]" />
                  Local LLM — story analysis / Auto XML (optional)
                </p>
                <p className="text-[11px] text-[#94A3B8]">
                  Runs on-device with WebGPU ({isWebGpuAvailable() ? "WebGPU available in this browser" : "WebGPU not detected — rule-based analysis will be used instead"}).
                  Nothing is blocked if it is not loaded: Auto XML falls back to cue-word + punctuation rules.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={llmModelId}
                    onChange={(e) => setLlmModelId(e.target.value)}
                    className="h-8 px-2 rounded bg-[#0C0E12] border border-[#262C3A] text-[11px] text-[#F1F5F9] max-w-full"
                  >
                    {LOCAL_LLM_MODELS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} · ~{m.downloadMB >= 1000 ? `${(m.downloadMB / 1000).toFixed(1)} GB` : `${m.downloadMB} MB`} · {m.licence}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void onLoadLlm(llmModelId)}
                    disabled={llmReady}
                    className="h-8 px-3 rounded border border-[#2A3142] bg-[#181D28] disabled:opacity-50 text-[11px] font-medium inline-flex items-center gap-1.5"
                  >
                    {llmProgress > 0 && llmProgress < 100 ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                    {llmReady ? "LLM ready ✓" : "Load local LLM"}
                  </button>
                  <button
                    type="button"
                    onClick={onAnalyzeFree}
                    disabled={isAnalyzing}
                    className="h-8 px-3 rounded border border-[#E59A3C]/40 bg-[#E59A3C]/10 text-[#F0AD54] text-[11px] font-medium inline-flex items-center gap-1.5"
                  >
                    <Languages className="w-3.5 h-3.5" />
                    {isAnalyzing ? "Analysing…" : "Analyse script (Auto XML)"}
                  </button>
                </div>
                <p className="text-[11px] text-[#94A3B8]">
                  {llmStatus}
                  {llmProgress > 0 && llmProgress < 100 ? ` · ${llmProgress}%` : ""}
                  {!llmReady && " · Rule-based fallback is always on."}
                </p>
              </div>
            </>
          )}

          {tab === "settings" && (
            <>
              <p className="text-[11px] leading-relaxed text-[#94A3B8]">
                Everything here is free and on-device — no paid service, no
                credits, no API key needed. The full Mastering, Music &amp;
                SFX and Takes panels still live in the Studio Drawer on the
                right; this tab gathers the settings you reach for most.
              </p>

              {/* Mature / cinematic */}
              <div className="rounded-lg border border-[#262C3A] bg-[#141822] p-3">
                <label className="flex items-start gap-2 text-[11px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mature}
                    onChange={(e) => onMatureChange(e.target.checked)}
                    className="accent-[#E59A3C] mt-0.5"
                  />
                  <span>
                    <strong>Mature / Deep Cinematic</strong> — slower (0.95×), deeper pitch for
                    Arjun/Debraj (−1.5 st), breath pauses at punctuation, Deep Cinematic EQ.
                  </span>
                </label>
              </div>

              {/* Music & SFX ducking — wired to the same state as the right drawer */}
              <div className="rounded-lg border border-[#262C3A] bg-[#141822] p-3 space-y-2">
                <p className="text-[11px] font-semibold">Music &amp; SFX — ducking</p>
                <label className="flex items-center gap-2 text-[11px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={musicSfx.duckingEnabled}
                    onChange={(e) =>
                      onMusicSfxChange((s) => ({ ...s, duckingEnabled: e.target.checked }))
                    }
                    className="accent-[#E59A3C]"
                  />
                  <span>
                    Auto-duck music under the voice —{" "}
                    {musicSfx.duckingEnabled ? "Active" : "Off"}
                  </span>
                </label>
                {musicSfx.duckingEnabled && (
                  <label className="block text-[11px] text-[#94A3B8]">
                    Duck by {musicSfx.duckingReductionDb} dB
                    <input
                      type="range"
                      min={-18}
                      max={-3}
                      step={1}
                      value={musicSfx.duckingReductionDb}
                      onChange={(e) =>
                        onMusicSfxChange((s) => ({ ...s, duckingReductionDb: Number(e.target.value) }))
                      }
                      className="w-full accent-[#E59A3C]"
                    />
                  </label>
                )}
                <p className="text-[11px] text-[#94A3B8]">
                  Music: {musicSfx.music ? "loaded" : "none"} · SFX: {musicSfx.sfx ? "loaded" : "none"}
                </p>
                <button
                  type="button"
                  onClick={onOpenMusicSfx}
                  className="h-8 px-3 rounded border border-[#2A3142] bg-[#181D28] text-[11px] font-medium"
                >
                  Open Music &amp; SFX →
                </button>
              </div>

              {/* Mastering summary */}
              <div className="rounded-lg border border-[#262C3A] bg-[#141822] p-3 space-y-2">
                <p className="text-[11px] font-semibold">Mastering</p>
                <p className="text-[11px] text-[#94A3B8]">
                  EQ preset: {mastering.eqPresetId} · Gain {mastering.gainDb.toFixed(1)} dB · Speed{" "}
                  {mastering.playbackSpeed.toFixed(2)}× · Pitch {mastering.pitchSemitones.toFixed(1)} st
                  {mastering.eqBypassed ? " · EQ bypassed" : ""}
                </p>
                <button
                  type="button"
                  onClick={onOpenMastering}
                  className="h-8 px-3 rounded border border-[#2A3142] bg-[#181D28] text-[11px] font-medium"
                >
                  Open Mastering →
                </button>
              </div>

              {/* Export */}
              <div className="rounded-lg border border-[#262C3A] bg-[#141822] p-3 space-y-2">
                <p className="text-[11px] font-semibold">Export</p>
                <p className="text-[11px] text-[#94A3B8]">
                  {hasAudio
                    ? "Voice audio is ready — download it, or open Export Studio for voice + music / full-mix exports (MP3, WAV, ZIP)."
                    : "No voice audio yet — generate first, then export from here."}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={!hasAudio}
                    onClick={() => onQuickExport("mp3")}
                    className="h-8 px-3 rounded bg-[#E59A3C] hover:bg-[#F0AD54] disabled:opacity-40 text-[#0C0E12] text-[11px] font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> MP3
                  </button>
                  <button
                    type="button"
                    disabled={!hasAudio}
                    onClick={() => onQuickExport("wav")}
                    className="h-8 px-3 rounded border border-[#2A3142] bg-[#181D28] text-[11px] font-medium inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" /> WAV
                  </button>
                  <button
                    type="button"
                    onClick={onOpenExport}
                    className="h-8 px-3 rounded border border-[#E59A3C]/40 bg-[#E59A3C]/10 text-[#F0AD54] text-[11px] font-medium"
                  >
                    Export Studio…
                  </button>
                </div>
              </div>

              {/* Shortcuts */}
              <div className="rounded-lg border border-[#262C3A] bg-[#141822] p-3 space-y-1">
                <p className="text-[11px] font-semibold">Keyboard shortcuts</p>
                {[
                  ["Generate voice", "Ctrl + Enter"],
                  ["Engine & voices drawer", "Ctrl + E"],
                  ["Export Studio", "Ctrl + S"],
                  ["Find & Replace", "Ctrl + F"],
                  ["Play / Pause audio", "Space"],
                ].map(([label, keys]) => (
                  <div key={label} className="flex items-center justify-between text-[11px] text-[#9AA3B2]">
                    <span>{label}</span>
                    <kbd className="font-mono text-[10px] text-[#D0D5DF]">{keys}</kbd>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Footer — always-visible actions */}
        <div className="shrink-0 border-t border-[#1E2330] px-4 py-2.5 flex items-center gap-2">
          <span className="text-[11px] text-[#94A3B8] flex-1 min-w-0 truncate">
            {voiceStateLabel} · Narrator: {activeCharacterName}
          </span>
          <button
            type="button"
            onClick={onGenerateFree}
            disabled={generateDisabled}
            className="h-8 px-3 rounded bg-[#E59A3C] hover:bg-[#F0AD54] disabled:opacity-40 text-[#0C0E12] text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Generate
          </button>
        </div>
      </aside>
    </div>
  );
};
