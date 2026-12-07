import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Cpu,
  Loader2,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UserPlus,
} from "lucide-react";
import {
  EMOTION_TAGS,
  EXPRESSIVE_VOCAL_CUES,
  MAX_ECONOMY_WORDS,
  TTS_MODEL_OPTIONS,
  getVoiceDepthOption,
} from "../data/presets";
import type { DialogueLine, StudioCharacter, TtsModel } from "../types/voice";
import { analyzeDialogueCast } from "../utils/storyAnalyzer";

interface DialogueComposerProps {
  characters: StudioCharacter[];
  lines: DialogueLine[];
  model: TtsModel;
  onModelChange: (model: TtsModel) => void;
  isGenerating: boolean;
  onUpdateLine: (id: string, patch: Partial<DialogueLine>) => void;
  onAddLine: () => void;
  onRemoveLine: (id: string) => void;
  onAddCharacter: () => void;
  onEditCharacter: (charId: string) => void;
  onGenerateDialogue: () => void;
}

const TOP_CUES = EXPRESSIVE_VOCAL_CUES.slice(0, 6);
const EXTRA_CUES = EXPRESSIVE_VOCAL_CUES.slice(6);

export function DialogueComposer({
  characters,
  lines,
  model,
  onModelChange,
  isGenerating,
  onUpdateLine,
  onAddLine,
  onRemoveLine,
  onAddCharacter,
  onEditCharacter,
  onGenerateDialogue,
}: DialogueComposerProps) {
  const [openMenu, setOpenMenu] = useState<{
    lineId: string;
    kind: "cues" | "emotions";
  } | null>(null);
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const modelMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!modelMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (
        modelMenuRef.current &&
        !modelMenuRef.current.contains(e.target as Node)
      ) {
        setModelMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [modelMenuOpen]);

  const activeModelOption =
    TTS_MODEL_OPTIONS.find((m) => m.id === model) ?? TTS_MODEL_OPTIONS[0];

  const appendToken = (line: DialogueLine, token: string) => {
    const next = `${line.text.trimEnd()}${token}`;
    onUpdateLine(line.id, { text: next });
  };

  const wrapLineWithEmotion = (line: DialogueLine, tag: string) => {
    const trimmed = line.text.trim();
    const next = trimmed ? `<${tag}>${trimmed}</${tag}>` : `<${tag}></${tag}>`;
    onUpdateLine(line.id, { text: next });
    setOpenMenu(null);
  };

  const resolveLineCharacter = (line: DialogueLine): StudioCharacter => {
    if (line.characterId) {
      const byId = characters.find((c) => c.id === line.characterId);
      if (byId) return byId;
    }
    const byName = characters.find(
      (c) =>
        c.name.trim().toLowerCase() === line.speaker.trim().toLowerCase() ||
        c.banglaName.trim().toLowerCase() === line.speaker.trim().toLowerCase()
    );
    return byName ?? characters[0];
  };

  const dialogueAnalysis = useMemo(
    () => analyzeDialogueCast(lines, characters, model),
    [lines, characters, model]
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Top toolbar */}
      <div className="h-11 shrink-0 px-5 border-b border-[#1E2330] bg-[#10131A] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xs font-semibold text-[#F4F5F7] truncate">
            Multi-Character Dialogue Studio
          </span>

          {/* Model Selector Dropdown */}
          <div ref={modelMenuRef} className="relative shrink-0">
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={modelMenuOpen}
              onClick={() => setModelMenuOpen((v) => !v)}
              title={`Select TTS AI Model (${activeModelOption.label})`}
              className={`h-7 px-2.5 inline-flex items-center gap-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap ${
                modelMenuOpen
                  ? "border-[#E59A3C]/70 bg-[#E59A3C]/12 text-[#F0AD54]"
                  : "border-[#252B3B] bg-[#141822] text-[#E6EAF2] hover:border-[#E59A3C]/60"
              }`}
            >
              <Cpu className="w-3.5 h-3.5 text-[#E59A3C] shrink-0" />
              <span className="hidden sm:inline text-[#8A93A5] text-[10.5px]">
                Model:
              </span>
              <span className="text-[#F0AD54] font-semibold">
                {activeModelOption.shortLabel}
              </span>
              <ChevronDown className="w-3 h-3 text-[#8A93A5] shrink-0" />
            </button>

            {modelMenuOpen && (
              <div
                role="listbox"
                aria-label="Dialogue TTS model selector"
                className="absolute left-0 top-full mt-1.5 w-80 max-w-[92vw] rounded-xl border border-[#262C3A] bg-[#141822] shadow-2xl p-1.5 z-50 space-y-1"
              >
                <div className="px-2.5 py-1.5 border-b border-[#1E2330] flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7E879A]">
                    Select AI Voice Model
                  </span>
                  <span className="text-[10px] font-mono text-[#86EFAC]">
                    800w Max Economy
                  </span>
                </div>
                {TTS_MODEL_OPTIONS.map((opt) => {
                  const isSelected = opt.id === model;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onModelChange(opt.id);
                        setModelMenuOpen(false);
                      }}
                      className={`w-full px-2.5 py-2 rounded-lg text-left transition-colors flex items-start justify-between gap-2 ${
                        isSelected
                          ? "bg-[#E59A3C]/12 border border-[#E59A3C]/45"
                          : "border border-transparent hover:bg-[#1C212E]"
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-xs font-semibold ${
                              isSelected ? "text-[#F0AD54]" : "text-[#F4F5F7]"
                            }`}
                          >
                            {opt.shortLabel}
                          </span>
                          <span className="text-[10px] font-mono text-[#86EFAC]">
                            {opt.quotaHint}
                          </span>
                        </div>
                        <p className="text-[10px] font-mono text-[#6F788C] truncate">
                          {opt.id}
                        </p>
                        <p className="text-[11px] text-[#9AA3B2] leading-snug">
                          {opt.description}
                        </p>
                      </div>
                      {isSelected && (
                        <Check className="w-3.5 h-3.5 text-[#E59A3C] shrink-0 mt-0.5" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onAddCharacter}
            className="h-7 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-[#E59A3C]/50 bg-[#E59A3C]/10 hover:bg-[#E59A3C]/18 text-xs font-medium text-[#F0AD54] transition-colors whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add Character</span>
          </button>

          <button
            type="button"
            onClick={onAddLine}
            className="h-7 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-[#262C3A] bg-[#161A24] hover:bg-[#1F2533] text-xs font-medium text-[#F4F5F7] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-[#E59A3C]" />
            <span>Add Line</span>
          </button>
        </div>
      </div>

      {/* Scrollable dialogue turns */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-scroll px-5 py-4 space-y-3">
        {lines.map((line, index) => {
          const cuesOpen =
            openMenu?.lineId === line.id && openMenu.kind === "cues";
          const emotionsOpen =
            openMenu?.lineId === line.id && openMenu.kind === "emotions";
          const lineChar = resolveLineCharacter(line);
          const depthShort = lineChar
            ? getVoiceDepthOption(lineChar.depth).shortLabel
            : "Balanced";

          return (
            <div
              key={line.id}
              className="rounded-lg border border-[#1F2432] bg-[#11141C] p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-[11px] font-mono tabular-nums text-[#6B7487] w-5 shrink-0">
                    {String(index + 1).padStart(2, "0")}
                  </span>

                  {/* Unlimited Cast Picker */}
                  <select
                    value={lineChar?.id || ""}
                    aria-label={`Character for line ${index + 1}`}
                    onChange={(e) => {
                      const picked = characters.find(
                        (c) => c.id === e.target.value
                      );
                      if (picked) {
                        onUpdateLine(line.id, {
                          characterId: picked.id,
                          speaker: picked.name.trim() || "Character",
                        });
                      }
                    }}
                    className="h-8 max-w-[240px] px-2.5 rounded-md bg-[#0C0E12] border border-[#252B3B] text-xs font-medium text-[#F0AD54] focus:outline-none focus:border-[#E59A3C]"
                  >
                    {characters.map((ch) => (
                      <option
                        key={ch.id}
                        value={ch.id}
                        className="bg-[#11141C] text-[#F4F5F7]"
                      >
                        {ch.name || "Character"}
                        {ch.banglaName && ch.banglaName !== ch.name
                          ? ` (${ch.banglaName})`
                          : ""}{" "}
                        · {ch.age}y · {getVoiceDepthOption(ch.depth).shortLabel}
                      </option>
                    ))}
                  </select>

                  {lineChar && (
                    <button
                      type="button"
                      onClick={() => onEditCharacter(lineChar.id)}
                      title={`Customize ${lineChar.name}'s voice, age (${lineChar.age}y), depth (${depthShort}) or sample`}
                      className="h-7 px-2 rounded-md border border-[#232836] bg-[#141822] hover:border-[#E59A3C]/50 text-[11px] text-[#8A93A5] hover:text-[#F0AD54] inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      <span className="hidden md:inline font-mono tabular-nums">
                        {lineChar.age}y · {depthShort}
                      </span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1 relative">
                  {TOP_CUES.slice(0, 4).map((cue) => (
                    <button
                      key={cue.id}
                      type="button"
                      title={cue.hint}
                      onClick={() => appendToken(line, cue.token)}
                      className="px-1.5 py-0.5 text-[11px] text-[#9AA3B2] hover:text-[#F0AD54] hover:bg-[#1B202C] rounded transition-colors whitespace-nowrap"
                    >
                      + {cue.label}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() =>
                      setOpenMenu(
                        cuesOpen ? null : { lineId: line.id, kind: "cues" }
                      )
                    }
                    className={`px-1.5 py-0.5 inline-flex items-center gap-0.5 text-[11px] rounded transition-colors whitespace-nowrap ${
                      cuesOpen
                        ? "bg-[#E59A3C]/16 text-[#F0AD54]"
                        : "text-[#8A93A5] hover:text-[#D0D5DF] hover:bg-[#1B202C]"
                    }`}
                  >
                    <span>+ Cues</span>
                    <ChevronDown className="w-3 h-3" />
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setOpenMenu(
                        emotionsOpen
                          ? null
                          : { lineId: line.id, kind: "emotions" }
                      )
                    }
                    className={`px-1.5 py-0.5 inline-flex items-center gap-0.5 text-[11px] rounded transition-colors whitespace-nowrap ${
                      emotionsOpen
                        ? "bg-[#E59A3C]/16 text-[#F0AD54]"
                        : "text-[#8A93A5] hover:text-[#F0AD54] hover:bg-[#1B202C]"
                    }`}
                  >
                    <span>&lt;Emotion&gt;</span>
                  </button>

                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveLine(line.id)}
                      aria-label={`Remove line ${index + 1}`}
                      className="p-1 text-[#7A8396] hover:text-[#F87171] transition-colors rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {cuesOpen && (
                <div className="flex flex-wrap gap-1 p-2 rounded-md bg-[#0C0E12] border border-[#232836]">
                  {[...TOP_CUES.slice(4), ...EXTRA_CUES].map((cue) => (
                    <button
                      key={cue.id}
                      type="button"
                      title={cue.hint}
                      onClick={() => {
                        appendToken(line, cue.token);
                        setOpenMenu(null);
                      }}
                      className="px-2 py-0.5 text-[11px] text-[#A9B2C2] hover:text-[#F0AD54] hover:bg-[#1B202C] rounded transition-colors whitespace-nowrap"
                    >
                      + {cue.label}
                    </button>
                  ))}
                </div>
              )}

              {emotionsOpen && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1 p-2 rounded-md bg-[#0C0E12] border border-[#232836]">
                  {EMOTION_TAGS.map((em) => (
                    <button
                      key={em.tag}
                      type="button"
                      title={em.direction}
                      onClick={() => wrapLineWithEmotion(line, em.tag)}
                      className="px-2 py-1 text-left text-[11px] text-[#D5DBE5] hover:text-[#F0AD54] hover:bg-[#1B202C] rounded transition-colors flex items-center gap-1.5 min-w-0"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: em.accentColor }}
                      />
                      <span className="truncate font-mono text-[10.5px]">
                        {em.tag}
                      </span>
                      <span className="text-[#7E879A] text-[10px] truncate ml-auto">
                        {em.banglaHint}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              <textarea
                rows={2}
                value={line.text}
                onChange={(e) =>
                  onUpdateLine(line.id, { text: e.target.value })
                }
                placeholder="বাংলা বা English সংলাপ লিখুন..."
                className="w-full px-3 py-2 rounded-md bg-[#0C0E12] border border-[#242A3A] text-sm text-[#F4F5F7] placeholder:text-[#5B6476] leading-relaxed focus:outline-none focus:border-[#E59A3C] resize-y"
              />
            </div>
          );
        })}

        <button
          type="button"
          onClick={onAddLine}
          className="w-full h-10 rounded-lg border border-dashed border-[#2A3142] hover:border-[#E59A3C]/60 bg-[#0E1117] hover:bg-[#141822] text-xs font-medium text-[#9AA3B2] hover:text-[#F4F5F7] inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <Plus className="w-3.5 h-3.5 text-[#E59A3C]" />
          <span>Add Dialogue Line</span>
        </button>
      </div>

      {/* Editor Footer Bar — Live Zero-API-Call Pre-Generation Estimate */}
      <div className="h-14 shrink-0 px-5 border-t border-[#1E2330] bg-[#10131A] flex items-center justify-between gap-3">
        <div className="text-xs text-[#8A93A5] font-mono tabular-nums flex items-center gap-2 truncate">
          <span>{dialogueAnalysis.totalWords.toLocaleString()} words</span>
          <span className="text-[#454D60]">·</span>
          <span>{dialogueAnalysis.totalChars.toLocaleString()} chars</span>
          <span className="text-[#454D60] hidden sm:inline">·</span>
          <span
            className="hidden sm:inline text-[#C5CBD6]"
            title={`Batched into max ${MAX_ECONOMY_WORDS} spoken words per chunk (0 API calls used to estimate)`}
          >
            {dialogueAnalysis.chunkCount}{" "}
            {dialogueAnalysis.chunkCount === 1 ? "chunk" : "chunks"} (≤{MAX_ECONOMY_WORDS}w)
          </span>
          <span className="text-[#454D60]">·</span>
          <span
            className="text-[#F0AD54] font-semibold"
            title="Estimated API calls before generating (0 API calls spent yet)"
          >
            ~{dialogueAnalysis.estimatedApiCalls}{" "}
            {dialogueAnalysis.estimatedApiCalls === 1 ? "API call" : "API calls"}
          </span>
          {dialogueAnalysis.usesDualSpeakerShortcut ? (
            <span className="hidden lg:inline font-sans text-[11px] text-[#86EFAC]">
              (2-Speaker 1-Call)
            </span>
          ) : (
            dialogueAnalysis.dualSpeakerEligible &&
            model !== "gemini-3.8-flash-tts" && (
              <button
                type="button"
                onClick={() => onModelChange("gemini-3.8-flash-tts")}
                title="Switch to Voice Design so both alternating speakers run in 1 single API call"
                className="hidden md:inline-flex items-center h-6 px-2 rounded border border-[#E59A3C]/50 bg-[#E59A3C]/12 hover:bg-[#E59A3C]/22 font-sans text-[10.5px] font-medium text-[#F0AD54] transition-colors whitespace-nowrap"
              >
                Use Voice Design (1 call)
              </button>
            )
          )}
        </div>

        <button
          type="button"
          disabled={isGenerating}
          onClick={onGenerateDialogue}
          className="h-9 px-4 inline-flex items-center gap-2 rounded-lg bg-[#E59A3C] text-[#0C0E12] text-xs font-semibold hover:bg-[#F0AD54] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
        >
          {isGenerating ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Generating Dialogue...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              <span>Generate Multi-Cast Dialogue</span>
              <kbd className="hidden sm:inline-block ml-1 px-1.5 py-0.5 rounded bg-[#0C0E12]/15 text-[10px] font-mono">
                Ctrl + Enter
              </kbd>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
