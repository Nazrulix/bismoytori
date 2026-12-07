import { useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  Loader2,
  Play,
  Plus,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import { getVoiceDepthOption, MAX_ECONOMY_WORDS } from "../data/presets";
import type { StudioCharacter, TtsModel } from "../types/voice";
import type { StoryCastAnalysis } from "../utils/storyAnalyzer";
import type { ScriptSection } from "../utils/scriptSections";

interface StoryCastPanelProps {
  analysis: StoryCastAnalysis;
  model: TtsModel;
  onModelChange: (model: TtsModel) => void;
  activeCharacterId: string;
  auditioningCharId: string | null;
  isBusy: boolean;
  onSelectCharacter: (char: StudioCharacter) => void;
  onEditCharacter: (charId: string) => void;
  onAuditionCharacter: (char: StudioCharacter) => void;
  onCreateCharacterForName: (rawName: string) => void;
  onClose: () => void;
  /** Per-part character assignment (v7): one entry per paragraph block. */
  sections?: ScriptSection[];
  characters?: StudioCharacter[];
  defaultNarratorName?: string;
  onAssignSection?: (sectionIndex: number, characterTag: string | null) => void;
}

export function StoryCastPanel({
  analysis,
  model,
  onModelChange,
  activeCharacterId,
  auditioningCharId,
  isBusy,
  onSelectCharacter,
  onEditCharacter,
  onAuditionCharacter,
  onCreateCharacterForName,
  onClose,
  sections,
  characters,
  defaultNarratorName,
  onAssignSection,
}: StoryCastPanelProps) {
  const [sectionsOpen, setSectionsOpen] = useState(false);
  return (
    <div className="shrink-0 bg-[#11151E] border-b border-[#1E2330]">
      {/* Panel header */}
      <div className="px-4 sm:px-5 py-2 border-b border-[#1A202D] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#F4F5F7]">
            <Users className="w-3.5 h-3.5 text-[#E59A3C]" />
            <span>Story Cast &amp; Estimate</span>
          </span>
          <span className="text-[11px] font-mono tabular-nums text-[#86EFAC]">
            {analysis.totalCharacters}{" "}
            {analysis.totalCharacters === 1 ? "char" : "chars"}
          </span>
          <span className="text-[#3C4456]">·</span>
          <span className="text-[11px] font-mono tabular-nums text-[#C5CBD6]">
            {analysis.totalWords.toLocaleString()}w ·{" "}
            {analysis.totalChars.toLocaleString()}c · {analysis.chunkCount}{" "}
            {analysis.chunkCount === 1 ? "chunk" : "chunks"} (≤{MAX_ECONOMY_WORDS}w)
          </span>
          <span className="text-[#3C4456]">·</span>
          <span className="text-[11px] font-mono tabular-nums text-[#F0AD54] font-semibold">
            ~{analysis.estimatedApiCalls}{" "}
            {analysis.estimatedApiCalls === 1 ? "API call" : "API calls"}
          </span>

          {analysis.usesDualSpeakerShortcut ? (
            <span className="text-[10.5px] text-[#86EFAC]">
              (2-Speaker 1-Call Economy Active)
            </span>
          ) : analysis.dualSpeakerEligible &&
            model !== "gemini-3.8-flash-tts" ? (
            <button
              type="button"
              onClick={() => onModelChange("gemini-3.8-flash-tts")}
              className="h-5 px-2 rounded border border-[#E59A3C]/50 bg-[#E59A3C]/12 hover:bg-[#E59A3C]/22 text-[10.5px] font-medium text-[#F0AD54] transition-colors whitespace-nowrap"
            >
              Switch to Voice Design (1 call for 2 speakers)
            </button>
          ) : (
            <span className="hidden xl:inline text-[11px] text-[#7E879A]">
              — Emotions &amp; pauses ≤2s add 0 extra calls.
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Hide Story Cast list"
          aria-label="Hide Story Cast list"
          className="h-6 w-6 inline-flex items-center justify-center rounded text-[#7E879A] hover:text-[#F4F5F7] hover:bg-[#1B2130] transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Character rows */}
      {analysis.entries.length === 0 ? (
        <div className="px-5 py-3 text-xs text-[#7E879A]">
          No story text detected yet. Paste a script or insert{" "}
          <span className="font-mono text-[#C5CBD6]">&lt;CharacterName&gt;</span>{" "}
          tags to list every character automatically.
        </div>
      ) : (
        <div className="max-h-48 overflow-y-auto studio-scroll divide-y divide-[#181D29]">
          {analysis.entries.map((entry, idx) => {
            const char = entry.matchedCharacter;
            const isSelected = Boolean(char && char.id === activeCharacterId);
            const isAuditioning = Boolean(
              char && auditioningCharId === char.id
            );
            const depthShort = char
              ? getVoiceDepthOption(char.depth).shortLabel
              : null;

            return (
              <div
                key={entry.key}
                className={`px-4 sm:px-5 py-2 flex items-center justify-between gap-3 text-xs transition-colors ${
                  isSelected ? "bg-[#181D2B]" : "hover:bg-[#151A26]"
                }`}
              >
                {/* Left: index + name + voice profile */}
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <span className="font-mono text-[10px] tabular-nums text-[#5D667A] w-4 shrink-0">
                    {String(idx + 1).padStart(2, "0")}
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      {char ? (
                        <button
                          type="button"
                          onClick={() => onSelectCharacter(char)}
                          className={`font-semibold truncate text-left hover:text-[#F0AD54] transition-colors ${
                            isSelected ? "text-[#F0AD54]" : "text-[#F4F5F7]"
                          }`}
                        >
                          {entry.name}
                        </button>
                      ) : (
                        <span className="font-semibold text-[#FCD34D] truncate">
                          {entry.name}
                        </span>
                      )}

                      {entry.banglaName && entry.banglaName !== entry.name && (
                        <span className="text-[11px] text-[#8A93A5] truncate shrink-0">
                          ({entry.banglaName})
                        </span>
                      )}

                      {entry.isFallbackNarrator && (
                        <span className="text-[10px] text-[#7E879A] shrink-0">
                          · Default narrator
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#8A93A5] mt-0.5">
                      {char ? (
                        <span className="text-[#9AA3B2]">
                          {char.baseVoice} · {char.age}y · {depthShort}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#FBBF24]">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          <span>No voice assigned yet</span>
                        </span>
                      )}

                      <span className="text-[#3C4456]">·</span>
                      <span className="text-[#B8C0CF] truncate max-w-[280px]">
                        {entry.emotions.length > 0
                          ? `Emotions: ${entry.emotions.join(", ")}`
                          : "Emotions: Default tone"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right: turns + words + quick action */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className="hidden sm:inline font-mono text-[10.5px] tabular-nums text-[#8A93A5]">
                    {entry.turnCount} {entry.turnCount === 1 ? "turn" : "turns"}{" "}
                    · {entry.wordCount}w
                  </span>

                  {char ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          onSelectCharacter(char);
                          onEditCharacter(char.id);
                        }}
                        title={`Edit voice settings for ${entry.name}`}
                        aria-label={`Edit voice for ${entry.name}`}
                        className="h-6 px-2 inline-flex items-center gap-1 rounded border border-[#252B3B] bg-[#141822] hover:border-[#3A4358] text-[10.5px] text-[#C5CBD6] hover:text-[#F4F5F7] transition-colors"
                      >
                        <SlidersHorizontal className="w-3 h-3" />
                        <span className="hidden md:inline">Voice</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onAuditionCharacter(char)}
                        title={`Audition ${entry.name}`}
                        aria-label={`Audition ${entry.name}`}
                        className="h-6 w-6 inline-flex items-center justify-center rounded border border-[#252B3B] bg-[#141822] hover:border-[#E59A3C]/60 text-[#9AA3B2] hover:text-[#F0AD54] disabled:opacity-40 transition-colors"
                      >
                        {isAuditioning ? (
                          <Loader2 className="w-3 h-3 animate-spin text-[#E59A3C]" />
                        ) : (
                          <Play className="w-2.5 h-2.5 fill-current" />
                        )}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onCreateCharacterForName(entry.name)}
                      className="h-6 px-2 inline-flex items-center gap-1 rounded border border-[#E59A3C]/50 bg-[#E59A3C]/12 hover:bg-[#E59A3C]/22 text-[10.5px] font-medium text-[#F0AD54] transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Assign Voice</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Who speaks each part (v7): per-section character assignment */}
      {sections && sections.length > 0 && characters && onAssignSection && (
        <div className="border-t border-[#1A202D]">
          <button
            type="button"
            onClick={() => setSectionsOpen((v) => !v)}
            className="w-full px-4 sm:px-5 py-2 flex items-center justify-between gap-2 text-left hover:bg-[#151A26] transition-colors"
            aria-expanded={sectionsOpen}
          >
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#F4F5F7]">
              <Users className="w-3.5 h-3.5 text-[#E59A3C]" />
              <span>Who speaks each part</span>
              <span className="text-[10.5px] font-normal text-[#8A93A5]">
                — pick a character per section; generation uses that voice
              </span>
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 text-[#8A93A5] transition-transform ${
                sectionsOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {sectionsOpen && (
            <div className="max-h-56 overflow-y-auto studio-scroll divide-y divide-[#181D29]">
              {sections.map((section) => {
                const assigned = section.characterTag ?? "";
                return (
                  <div
                    key={section.index}
                    className="px-4 sm:px-5 py-2 flex items-center gap-3 text-xs"
                  >
                    <span className="font-mono text-[10px] tabular-nums text-[#5D667A] w-4 shrink-0">
                      {String(section.index + 1).padStart(2, "0")}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[#C5CBD6]">
                      {section.preview || "—"}
                      <span className="text-[#5D667A]"> · {section.words}w</span>
                    </span>
                    <select
                      value={assigned}
                      onChange={(e) =>
                        onAssignSection(
                          section.index,
                          e.target.value || null
                        )
                      }
                      aria-label={`Character for section ${section.index + 1}`}
                      className="h-6 shrink-0 rounded border border-[#252B3B] bg-[#141822] text-[11px] text-[#D0D5DF] px-1.5 outline-none focus:border-[#E59A3C]/60"
                    >
                      <option value="">
                        {defaultNarratorName
                          ? `Default (${defaultNarratorName})`
                          : "Default narrator"}
                      </option>
                      {characters.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name}
                          {c.banglaName ? ` (${c.banglaName})` : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
