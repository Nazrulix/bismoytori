import React, { useMemo, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  Languages,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Volume2,
} from "lucide-react";
import type { VoiceName } from "../types/voice";
import {
  BENGALI_NARRATION_WPM,
  CHARACTER_LOCAL_VOICES,
  FREE_ENGINE_LABELS,
  FREE_MODELS,
  countWords,
  estimateDurationSec,
  formatDurationSec,
  wordsNeededForMinutes,
  type FreeEngineId,
  type FreeJobProgress,
} from "../utils/freeEngine";
import { LOCAL_LLM_MODELS, isWebGpuAvailable } from "../utils/localLlm";

export type TargetMinutes = 15 | 30 | 45 | 60;

interface FreeStudioPanelProps {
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
  targetMinutes: TargetMinutes;
  onTargetMinutesChange: (v: TargetMinutes) => void;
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
}

/**
 * Engine & voices — a compact bar on the home screen, closed by default.
 *
 * The script is the home screen: this component renders as one slim row
 * (engine, narrator, voice status, word count / length, Generate) and only
 * expands into the full engine, voice, target-length and local-LLM controls
 * when the user opens it. Voice-download and generation progress stay
 * visible in the bar even while it is closed, so a running job is never
 * hidden. No banner, no large panel, no branding block on load.
 */
export const FreeStudioPanel: React.FC<FreeStudioPanelProps> = (props) => {
  const {
    script, languageMode, activeCharacterVoice, activeCharacterName, engine,
    onEngineChange, onLoadVoice, voiceStatus, voiceProgress, voiceReady,
    mature, onMatureChange, targetMinutes, onTargetMinutesChange,
    job, isGenerating, onGenerateFree, onPauseResume, onCancel, onResumeSaved,
    hasSavedChunks, llmStatus, llmProgress, llmReady, onLoadLlm,
    onAnalyzeFree, isAnalyzing,
  } = props;

  const [open, setOpen] = useState(false);
  const [llmModelId, setLlmModelId] = useState(LOCAL_LLM_MODELS[0].id);
  const [showVoiceMap, setShowVoiceMap] = useState(false);

  const words = useMemo(() => countWords(script), [script]);
  const estSec = useMemo(() => estimateDurationSec(words), [words]);
  const neededWords = wordsNeededForMinutes(targetMinutes);
  const chapters = Math.max(1, Math.ceil(words / 1500));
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

  return (
    <section className="rounded-lg border border-[#262C3A] bg-[#141822] text-[#E2E8F0]">
      {/* Compact bar — always visible, closed by default */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#F4F5F7] hover:text-[#F0AD54]"
        >
          {open ? (
            <ChevronUp className="w-3.5 h-3.5 text-[#E59A3C]" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-[#E59A3C]" />
          )}
          Engine &amp; voices
        </button>
        <span className="text-[11px] text-[#94A3B8]">
          {FREE_ENGINE_LABELS[engine]} · Narrator: {activeCharacterName}
        </span>
        <span className="inline-flex items-center gap-1.5 text-[11px] text-[#94A3B8]">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              voiceReady ? "bg-[#E59A3C]" : "bg-[#5B6478]"
            }`}
          />
          {voiceStateLabel}
        </span>
        <span className="hidden md:inline text-[11px] text-[#94A3B8]">
          {words.toLocaleString()} words · {formatDurationSec(estSec)} ·{" "}
          {chapters} chapter{chapters > 1 ? "s" : ""} · Target {targetMinutes} min
        </span>

        <span className="ml-auto inline-flex items-center gap-1.5">
          {!voiceReady && engine !== "local-speech" && (
            <button
              type="button"
              onClick={() => void onLoadVoice()}
              className="h-7 px-2.5 rounded border border-[#2A3142] bg-[#181D28] text-[11px] font-medium inline-flex items-center gap-1.5 hover:border-[#E59A3C]/60"
            >
              {voiceProgress > 0 && voiceProgress < 100 ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Load voice
            </button>
          )}
          {hasSavedChunks && !isGenerating && (
            <button
              type="button"
              onClick={onResumeSaved}
              className="h-7 px-2.5 rounded border border-[#E59A3C]/40 bg-[#E59A3C]/10 text-[#F0AD54] text-[11px] font-medium inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Resume saved
            </button>
          )}
          {isGenerating && job ? (
            <>
              <button
                type="button"
                onClick={onPauseResume}
                className="h-7 px-2.5 rounded border border-[#2A3142] bg-[#181D28] text-[11px] font-medium inline-flex items-center gap-1.5"
              >
                {job.status === "paused" ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                {job.status === "paused" ? "Resume" : "Pause"}
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="h-7 px-2.5 rounded border border-red-500/40 bg-red-500/10 text-red-300 text-[11px] font-medium inline-flex items-center gap-1.5"
              >
                <Square className="w-3.5 h-3.5" /> Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onGenerateFree}
              disabled={generateDisabled}
              className="h-7 px-3 rounded bg-[#E59A3C] hover:bg-[#F0AD54] disabled:opacity-40 text-[#0C0E12] text-[11px] font-semibold inline-flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Generate ({formatDurationSec(estSec)})
            </button>
          )}
        </span>
      </div>

      {/* Progress stays visible even while closed */}
      {voiceProgress > 0 && voiceProgress < 100 && (
        <div className="mx-3 mb-2 h-1 rounded bg-[#1E2330] overflow-hidden">
          <div className="h-full bg-[#E59A3C]" style={{ width: `${voiceProgress}%` }} />
        </div>
      )}
      {job && (
        <div className="px-3 pb-2.5 space-y-1">
          <p className="text-[11px] font-medium">{job.phase}</p>
          <div className="w-full h-1.5 rounded bg-[#1E2330] overflow-hidden">
            <div className="h-full bg-[#E59A3C]" style={{ width: `${job.percent}%` }} />
          </div>
          <p className="text-[11px] text-[#94A3B8] font-mono">
            {job.completedChunks}/{job.totalChunks} chunks · {job.percent}% ·{" "}
            {job.wordsDone.toLocaleString()}/{job.totalWords.toLocaleString()} words ·{" "}
            {formatDurationSec(job.durationSecSoFar)} audio · elapsed {formatDurationSec(job.elapsedSec)}
            {job.etaSec !== null ? ` · ~${formatDurationSec(job.etaSec)} left` : ""}
            {job.status === "paused" ? " · PAUSED" : ""}
          </p>
          {job.error && <p className="text-[11px] text-red-300">{job.error}</p>}
        </div>
      )}

      {/* Full controls — only when opened */}
      {open && (
        <div className="border-t border-[#262C3A] p-4 space-y-4">
          <p className="text-[11px] leading-relaxed text-[#94A3B8]">
            Narration runs on this device. The Bengali voice downloads once
            (~91 MB) and is then cached, so it works offline afterwards.
            Two local Bengali voices (female + male) are mapped to the 5
            characters with their own pitch and rate (see the voice map below).
          </p>

          {/* Engine picker */}
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-[#94A3B8] mb-1.5">
              Narration engine
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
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

          {/* Voice load / status */}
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
              {voiceReady ? "Voice ready ✓" : "Load voice"}
            </button>
            <span className="text-[11px] text-[#94A3B8] flex-1 min-w-[160px]">
              {voiceStatus}
              {voiceProgress > 0 && voiceProgress < 100 ? ` · ${voiceProgress}%` : ""}
            </span>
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

          {/* Target duration / chapters */}
          <div className="rounded-lg border border-[#262C3A] bg-[#141822] p-3 space-y-2">
            <p className="text-[11px] font-semibold flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-[#E59A3C]" />
              Audiobook length — {words.toLocaleString()} words in script
            </p>
            <p className="text-[11px] text-[#94A3B8]">
              Estimated narration: <strong className="text-[#E2E8F0]">{formatDurationSec(estSec)}</strong> at
              ~{BENGALI_NARRATION_WPM} words/min · {chapters} chapter{chapters > 1 ? "s" : ""} (one per ~1,500 words) ·
              chunks of ~180 words, saved as they finish.
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-[#94A3B8]">Target:</span>
              {([15, 30, 45, 60] as TargetMinutes[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => onTargetMinutesChange(t)}
                  className={`h-7 px-2.5 rounded text-[11px] font-medium border ${
                    targetMinutes === t
                      ? "bg-[#E59A3C]/15 border-[#E59A3C] text-[#F0AD54]"
                      : "bg-[#0C0E12] border-[#262C3A] text-[#CBD5E1]"
                  }`}
                >
                  {t} min (~{wordsNeededForMinutes(t).toLocaleString()} words)
                </button>
              ))}
            </div>
            {words < neededWords && (
              <p className="text-[11px] text-amber-300">
                Your script is {formatDurationSec(estSec)} — add about {(neededWords - words).toLocaleString()} more
                words to reach {targetMinutes} minutes.
              </p>
            )}
            {words >= neededWords && (
              <p className="text-[11px] text-[#F0AD54]">
                ✓ Script already covers {targetMinutes} minutes ({formatDurationSec(estSec)} estimated).
              </p>
            )}
            <label className="flex items-center gap-2 text-[11px] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={mature}
                onChange={(e) => onMatureChange(e.target.checked)}
                className="accent-[#E59A3C]"
              />
              <span>
                <strong>Mature / Deep Cinematic</strong> — slower (0.95×), deeper pitch for
                Arjun/Debraj (−1.5 st), breath pauses at punctuation, Deep Cinematic EQ
              </span>
            </label>
          </div>

          {/* Generation queue */}
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onGenerateFree}
                disabled={generateDisabled}
                className="h-9 px-4 rounded bg-[#E59A3C] hover:bg-[#F0AD54] disabled:opacity-40 text-[#0C0E12] text-[12px] font-semibold inline-flex items-center gap-1.5"
              >
                <Play className="w-4 h-4 fill-current" />
                Generate Audiobook ({formatDurationSec(estSec)})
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
            <p className="text-[10px] text-[#64748B]">
              Narrator for this take: <strong className="text-[#94A3B8]">{activeCharacterName}</strong> — the
              take, player and export filename all follow the selected narrator. Chunks are saved to
              this browser as they finish, so reloading the page never loses work.
            </p>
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
                className="h-8 px-2 rounded bg-[#0C0E12] border border-[#262C3A] text-[11px] text-[#F1F5F9]"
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
        </div>
      )}
    </section>
  );
};
