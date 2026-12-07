import { useMemo, useState } from "react";
import {
  Check,
  Loader2,
  Play,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Volume2,
  Wand2,
  X,
} from "lucide-react";
import {
  AGE_MAX,
  AGE_MIN,
  AGE_STEP,
  AGE_TICKS,
  BANGLA_DIALECTS,
  STYLE_PRESETS,
  VOCAL_TEXTURE_OPTIONS,
  VOICE_DELIVERY_TAGS,
  VOICE_DEPTH_OPTIONS,
  getAgeStageLabel,
  getVoiceDepthOption,
  getVoiceProfile,
  isCharacterModified,
} from "../data/presets";
import type {
  BanglaDialect,
  LanguageMode,
  NavSection,
  StudioCharacter,
  TtsModel,
  VocalTexture,
  VoiceChangeMode,
  VoiceDeliveryTagName,
  VoiceDepth,
} from "../types/voice";

interface LeftInspectorProps {
  activeNav: NavSection;
  characters: StudioCharacter[];
  activeCharacter: StudioCharacter;
  storyCharacterIds?: Set<string>;
  model: TtsModel;
  languageMode: LanguageMode;
  banglaDialect: BanglaDialect;
  autoTransliterateBanglish: boolean;
  isBusy: boolean;
  auditioningCharId: string | null;
  // Voice Changer props
  voiceChangeMode: VoiceChangeMode;
  applyMasteringInChanger: boolean;
  onVoiceChangeModeSelect: (mode: VoiceChangeMode) => void;
  onToggleApplyMasteringInChanger: (val: boolean) => void;
  // Character Cast handlers
  onSelectCharacter: (char: StudioCharacter) => void;
  onAddCharacter: () => void;
  onEditCharacter: (charId: string) => void;
  onUpdateCharacter: (charId: string, patch: Partial<StudioCharacter>) => void;
  onResetCharacter: (charId: string) => void;
  onResetAllCharacters: () => void;
  onAuditionCharacter: (char: StudioCharacter) => void;
  onInsertCharacterTag?: (charName: string) => void;
  onResetDialogue?: () => void;
  // Engine & Language handlers
  onModelChange: (model: TtsModel) => void;
  onLanguageModeChange: (mode: LanguageMode) => void;
  onBanglaDialectChange: (dialect: BanglaDialect) => void;
  onAutoTransliterateChange: (val: boolean) => void;
}

export function LeftInspector({
  activeNav,
  characters,
  activeCharacter,
  storyCharacterIds,
  model,
  languageMode,
  banglaDialect,
  autoTransliterateBanglish,
  isBusy,
  auditioningCharId,
  voiceChangeMode,
  applyMasteringInChanger,
  onVoiceChangeModeSelect,
  onToggleApplyMasteringInChanger,
  onSelectCharacter,
  onAddCharacter,
  onEditCharacter,
  onUpdateCharacter,
  onResetCharacter,
  onResetAllCharacters,
  onAuditionCharacter,
  onInsertCharacterTag,
  onResetDialogue,
  onModelChange,
  onLanguageModeChange,
  onBanglaDialectChange,
  onAutoTransliterateChange,
}: LeftInspectorProps) {
  const [charSearch, setCharSearch] = useState("");
  const [showCharSearch, setShowCharSearch] = useState(false);
  const [charScope, setCharScope] = useState<"all" | "story">("all");
  const [confirmResetAll, setConfirmResetAll] = useState(false);

  const activeDepthInfo = getVoiceDepthOption(activeCharacter.depth);
  const activeDefaultProfile = activeCharacter.defaultVoiceKey
    ? getVoiceProfile(activeCharacter.defaultVoiceKey)
    : null;

  const storyCount = useMemo(() => {
    if (!storyCharacterIds || storyCharacterIds.size === 0) return 0;
    return characters.filter((c) => storyCharacterIds.has(c.id)).length;
  }, [characters, storyCharacterIds]);

  const visibleCharacters = useMemo(() => {
    const base =
      charScope === "story" && storyCharacterIds && storyCharacterIds.size > 0
        ? characters.filter((c) => storyCharacterIds.has(c.id))
        : characters;
    const q = charSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.banglaName.toLowerCase().includes(q) ||
        c.register.toLowerCase().includes(q)
    );
  }, [characters, charSearch, charScope, storyCharacterIds]);

  const renderBanglaEngine = (showAutoConvert: boolean) => (
    <div className="px-4 py-3.5 border-b border-[#1E2330] space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold tracking-wide text-[#8A93A5]">
          Native Bangla Engine
        </span>
        <span className="text-[10px] font-mono text-[#6E778B]">
          {languageMode === "bangla"
            ? "বাংলা"
            : languageMode === "bilingual"
              ? "BN+EN"
              : "EN"}
        </span>
      </div>

      {/* Language mode segmented control */}
      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#0C0E12] border border-[#222736]">
        {(
          [
            { id: "bangla", label: "Native বাংলা" },
            { id: "bilingual", label: "বাংলা + EN" },
            { id: "english", label: "English" },
          ] as const
        ).map((item) => {
          const active = languageMode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onLanguageModeChange(item.id)}
              className={`h-7 px-1.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap truncate ${
                active
                  ? "bg-[#222838] text-[#F0AD54]"
                  : "text-[#8A93A5] hover:text-[#D0D5DF]"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Dialect / style chips */}
      {languageMode !== "english" && (
        <div className="flex flex-wrap gap-1.5">
          {BANGLA_DIALECTS.map((d) => {
            const active = banglaDialect === d.id;
            return (
              <button
                key={d.id}
                type="button"
                title={d.description}
                onClick={() => onBanglaDialectChange(d.id)}
                className={`px-2 py-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                  active
                    ? "border-[#E59A3C]/70 bg-[#E59A3C]/12 text-[#F0AD54]"
                    : "border-[#232836] bg-[#14171F] text-[#9AA3B2] hover:text-[#F4F5F7] hover:border-[#343C50]"
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      )}

      {showAutoConvert && languageMode === "bangla" && (
        <label className="flex items-center gap-2 text-[11px] text-[#C5CBD6] cursor-pointer select-none pt-0.5">
          <input
            type="checkbox"
            checked={autoTransliterateBanglish}
            onChange={(e) => onAutoTransliterateChange(e.target.checked)}
            className="accent-[#E59A3C] rounded cursor-pointer"
          />
          <span>Auto-convert Banglish → বাংলা</span>
        </label>
      )}
    </div>
  );

  const renderCharacterList = (heading: string, showInsertTag: boolean) => (
    <div className="px-3.5 py-3 border-b border-[#1E2330] space-y-2">
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-baseline gap-1.5 min-w-0">
          <span className="text-[11px] font-semibold tracking-wide text-[#8A93A5] truncate">
            {heading}
          </span>
          <span className="text-[10px] font-mono tabular-nums text-[#6E778B] shrink-0">
            {characters.length}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowCharSearch((v) => {
                if (v) setCharSearch("");
                return !v;
              });
            }}
            title="Search characters"
            aria-label="Search characters"
            aria-pressed={showCharSearch}
            className={`h-6 w-6 inline-flex items-center justify-center rounded-md border transition-colors ${
              showCharSearch || charSearch
                ? "border-[#E59A3C]/60 bg-[#E59A3C]/12 text-[#F0AD54]"
                : "border-[#252B3B] bg-[#14171F] text-[#8A93A5] hover:text-[#F4F5F7] hover:border-[#3A4358]"
            }`}
          >
            <Search className="w-3 h-3" />
          </button>

          <button
            type="button"
            onClick={onAddCharacter}
            title="Add custom character with custom voice design or sample"
            className="h-6 px-2 inline-flex items-center gap-1 rounded-md border border-[#E59A3C]/50 bg-[#E59A3C]/10 hover:bg-[#E59A3C]/20 text-[11px] font-medium text-[#F0AD54] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3 h-3" />
            <span>Add</span>
          </button>

          {!confirmResetAll ? (
            <button
              type="button"
              onClick={() => setConfirmResetAll(true)}
              title="Reset all characters & restore original default names"
              className="h-6 px-1.5 inline-flex items-center gap-1 rounded-md border border-[#252B3B] bg-[#14171F] hover:border-[#3A4358] text-[10px] text-[#8A93A5] hover:text-[#F4F5F7] transition-colors whitespace-nowrap"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Reset</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-0.5 rounded-md border border-[#5B2127] bg-[#211114] px-1 h-6">
              <button
                type="button"
                onClick={() => {
                  setConfirmResetAll(false);
                  setCharSearch("");
                  onResetAllCharacters();
                }}
                title="Confirm reset all characters to defaults"
                className="inline-flex items-center gap-0.5 px-1 text-[10px] font-medium text-[#FCA5A5] hover:text-white"
              >
                <Check className="w-2.5 h-2.5" />
                <span>Confirm</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmResetAll(false)}
                title="Cancel reset"
                aria-label="Cancel reset all"
                className="p-0.5 text-[#8A93A5] hover:text-white"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {storyCount > 0 && (
        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-md bg-[#0C0E12] border border-[#222736]">
          <button
            type="button"
            onClick={() => setCharScope("all")}
            className={`h-6 px-2 rounded text-[10.5px] font-medium transition-colors whitespace-nowrap ${
              charScope === "all"
                ? "bg-[#222838] text-[#F0AD54]"
                : "text-[#8A93A5] hover:text-[#D0D5DF]"
            }`}
          >
            All Cast ({characters.length})
          </button>
          <button
            type="button"
            onClick={() => setCharScope("story")}
            className={`h-6 px-2 rounded text-[10.5px] font-medium transition-colors whitespace-nowrap ${
              charScope === "story"
                ? "bg-[#222838] text-[#86EFAC]"
                : "text-[#8A93A5] hover:text-[#D0D5DF]"
            }`}
          >
            In This Story ({storyCount})
          </button>
        </div>
      )}

      {(showCharSearch || characters.length > 6) && (
        <div className="relative">
          <Search className="w-3 h-3 text-[#687185] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={charSearch}
            onChange={(e) => setCharSearch(e.target.value)}
            placeholder="Filter voice characters..."
            aria-label="Filter voice characters"
            className="w-full h-7 pl-7 pr-2 rounded-md bg-[#0C0E12] border border-[#222736] text-[11px] text-[#F4F5F7] placeholder:text-[#5B6476] focus:outline-none focus:border-[#E59A3C]"
          />
        </div>
      )}

      <div className="space-y-1 max-h-[256px] overflow-y-auto studio-scroll pr-0.5">
        {visibleCharacters.length === 0 ? (
          <p className="py-4 text-center text-[11px] text-[#7E879A]">
            No matching characters.
          </p>
        ) : (
          visibleCharacters.map((char) => {
            const isSelected = char.id === activeCharacter.id;
            const isAuditioning = auditioningCharId === char.id;
            const modified = isCharacterModified(char);
            const depthShort = getVoiceDepthOption(char.depth).shortLabel;
            const displayName = char.name.trim() || "Character";

            return (
              <div
                key={char.id}
                className={`group flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border transition-colors ${
                  isSelected
                    ? "border-[#E59A3C]/75 bg-[#1B1F2B]"
                    : "border-[#1D2230] bg-[#12151D] hover:border-[#2E364A] hover:bg-[#161A25]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectCharacter(char)}
                  className="flex-1 min-w-0 text-left focus:outline-none"
                >
                  <div className="flex items-baseline gap-1 min-w-0">
                    <span
                      className={`text-[12.5px] font-semibold truncate ${
                        isSelected ? "text-[#F4F5F7]" : "text-[#D5DBE5]"
                      }`}
                    >
                      {displayName}
                    </span>
                    {char.banglaName &&
                      char.banglaName.trim() !== displayName && (
                        <span className="text-[10.5px] text-[#8E97A8] truncate shrink-0 max-w-[78px]">
                          ({char.banglaName})
                        </span>
                      )}
                  </div>
                  <p className="text-[10px] text-[#7B8498] truncate mt-0.5 flex items-center gap-1">
                    <span className="truncate">{char.register}</span>
                    <span className="text-[#4B5366]">·</span>
                    <span className="font-mono tabular-nums shrink-0">
                      {char.age}y
                    </span>
                    <span className="text-[#4B5366]">·</span>
                    <span className="shrink-0">{depthShort}</span>
                    {char.sampleVocalSummary && (
                      <>
                        <span className="text-[#4B5366]">·</span>
                        <span className="text-[#F0AD54] inline-flex items-center gap-0.5 shrink-0">
                          <Volume2 className="w-2.5 h-2.5" />
                          Sample
                        </span>
                      </>
                    )}
                  </p>
                </button>

                <div className="flex items-center gap-0.5 shrink-0">
                  {showInsertTag && onInsertCharacterTag && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onInsertCharacterTag(displayName);
                      }}
                      title={`Insert <${displayName}> tag into script`}
                      aria-label={`Insert ${displayName} tag`}
                      className="h-6 w-6 rounded inline-flex items-center justify-center text-[#7E879A] hover:text-[#F0AD54] hover:bg-[#0E1117] transition-colors"
                    >
                      <Tag className="w-3 h-3" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectCharacter(char);
                      onEditCharacter(char.id);
                    }}
                    title={`Configure voice design or sample for ${displayName}`}
                    aria-label={`Configure voice for ${displayName}`}
                    className="h-6 w-6 rounded inline-flex items-center justify-center text-[#7E879A] hover:text-[#F0AD54] hover:bg-[#0E1117] transition-colors"
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                  </button>

                  {modified && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onResetCharacter(char.id);
                      }}
                      title={`Reset ${displayName} to default settings`}
                      aria-label={`Reset ${displayName}`}
                      className="h-6 w-6 rounded inline-flex items-center justify-center text-[#7E879A] hover:text-[#FCA5A5] hover:bg-[#0E1117] transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAuditionCharacter(char);
                    }}
                    title={`Play voice preview for ${displayName}`}
                    aria-label={`Play voice preview for ${displayName}`}
                    className={`h-6 w-6 ml-0.5 rounded-md inline-flex items-center justify-center border transition-colors disabled:opacity-40 ${
                      isAuditioning
                        ? "border-[#E59A3C] bg-[#E59A3C]/20 text-[#F0AD54]"
                        : isSelected
                          ? "border-[#E59A3C]/50 bg-[#0E1117] text-[#F0AD54] hover:bg-[#E59A3C] hover:text-[#0C0E12]"
                          : "border-[#252B3B] bg-[#0E1117] text-[#8A93A5] hover:text-[#F0AD54] hover:border-[#E59A3C]/60"
                    }`}
                  >
                    {isAuditioning ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Play className="w-2.5 h-2.5 fill-current ml-0.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Active Character Quick Rename + Voice Designer / Sample trigger */}
      <div className="pt-1.5 space-y-1.5">
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={activeCharacter.name}
            onChange={(e) =>
              onUpdateCharacter(activeCharacter.id, { name: e.target.value })
            }
            placeholder="Rename character..."
            aria-label="Active character name"
            className="flex-1 min-w-0 h-8 px-2.5 rounded-md bg-[#0C0E12] border border-[#242A3A] text-xs text-[#F4F5F7] placeholder:text-[#5B6476] focus:outline-none focus:border-[#E59A3C]"
          />

          <button
            type="button"
            onClick={() => {
              if (activeDefaultProfile) {
                onUpdateCharacter(activeCharacter.id, {
                  name: activeDefaultProfile.characterName,
                  banglaName: activeDefaultProfile.banglaName,
                });
              } else {
                onResetCharacter(activeCharacter.id);
              }
            }}
            title="Reset character name"
            aria-label="Reset character name"
            className="h-8 w-8 shrink-0 rounded-md border border-[#242A3A] bg-[#14171F] hover:border-[#E59A3C]/60 inline-flex items-center justify-center text-[#8A93A5] hover:text-[#F0AD54] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onEditCharacter(activeCharacter.id)}
            title="Open full Voice Designer & Voice Sample Matcher"
            className="h-8 px-2.5 shrink-0 rounded-md border border-[#E59A3C]/50 bg-[#E59A3C]/10 hover:bg-[#E59A3C]/20 text-[11px] font-medium text-[#F0AD54] transition-colors whitespace-nowrap"
          >
            Design / Sample
          </button>
        </div>
      </div>
    </div>
  );

  const renderAgeAndDepth = (ageLabel: string) => (
    <div className="px-4 py-3.5 border-b border-[#1E2330] space-y-3.5">
      {/* Pronouncer Age (10–85, 5 stages) */}
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <label
              htmlFor="inspector-age-slider"
              className="text-[11px] font-semibold tracking-wide text-[#8A93A5] whitespace-nowrap"
            >
              {ageLabel}
            </label>
            <button
              type="button"
              onClick={() => onEditCharacter(activeCharacter.id)}
              title="Open Age & Voice Comparison (20y · 35y · 50y · 70y)"
              className="text-[10px] text-[#E59A3C] hover:text-[#F0AD54] underline underline-offset-2 whitespace-nowrap"
            >
              Compare
            </button>
          </div>
          <span className="text-xs font-mono tabular-nums text-[#F0AD54] whitespace-nowrap">
            {activeCharacter.age}y ·{" "}
            <span className="font-sans text-[11px] text-[#B8C0CE]">
              {getAgeStageLabel(activeCharacter.age)}
            </span>
          </span>
        </div>

        <input
          id="inspector-age-slider"
          type="range"
          min={AGE_MIN}
          max={AGE_MAX}
          step={AGE_STEP}
          value={activeCharacter.age}
          onChange={(e) =>
            onUpdateCharacter(activeCharacter.id, {
              age: Number(e.target.value),
            })
          }
          className="w-full accent-[#E59A3C] cursor-pointer"
        />

        <div className="grid grid-cols-6 gap-1 text-center">
          {AGE_TICKS.map((tick) => {
            const active = activeCharacter.age === tick;
            return (
              <button
                key={tick}
                type="button"
                onClick={() =>
                  onUpdateCharacter(activeCharacter.id, { age: tick })
                }
                className={`py-0.5 rounded text-[10px] font-mono tabular-nums transition-colors ${
                  active
                    ? "bg-[#E59A3C]/18 text-[#F0AD54] font-semibold"
                    : "text-[#6F788C] hover:text-[#D0D5DF]"
                }`}
              >
                {tick}
              </button>
            );
          })}
        </div>
      </div>

      {/* Voice Depth */}
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-wide text-[#8A93A5]">
            Voice Depth
          </span>
          <span className="text-[11px] text-[#F0AD54] truncate">
            {activeDepthInfo.label} · {activeDepthInfo.banglaLabel}
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1 p-0.5 rounded-lg bg-[#0C0E12] border border-[#222736]">
          {VOICE_DEPTH_OPTIONS.map((opt) => {
            const active = activeCharacter.depth === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                title={opt.description}
                onClick={() =>
                  onUpdateCharacter(activeCharacter.id, {
                    depth: opt.value as VoiceDepth,
                  })
                }
                className={`h-7 rounded-md text-[10px] font-medium transition-colors whitespace-nowrap truncate ${
                  active
                    ? "bg-[#222838] text-[#F0AD54] font-semibold"
                    : "text-[#8A93A5] hover:text-[#D0D5DF]"
                }`}
              >
                {opt.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      {/* Vocal Texture & Default Delivery Style */}
      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <label
            htmlFor="inspector-texture-select"
            className="block text-[10px] font-semibold tracking-wide text-[#8A93A5]"
          >
            Vocal Texture
          </label>
          <select
            id="inspector-texture-select"
            value={activeCharacter.texture || "natural"}
            onChange={(e) =>
              onUpdateCharacter(activeCharacter.id, {
                texture: e.target.value as VocalTexture,
              })
            }
            className="w-full h-7 px-2 rounded-md bg-[#0C0E12] border border-[#222736] text-[11px] text-[#E2E8F0] focus:outline-none focus:border-[#E59A3C]"
          >
            {VOCAL_TEXTURE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="inspector-delivery-select"
            className="block text-[10px] font-semibold tracking-wide text-[#8A93A5]"
          >
            Delivery Style
          </label>
          <select
            id="inspector-delivery-select"
            value={activeCharacter.deliveryStyle || "Storytelling"}
            onChange={(e) =>
              onUpdateCharacter(activeCharacter.id, {
                deliveryStyle: e.target.value as VoiceDeliveryTagName,
              })
            }
            className="w-full h-7 px-2 rounded-md bg-[#0C0E12] border border-[#222736] text-[11px] text-[#E2E8F0] focus:outline-none focus:border-[#E59A3C]"
          >
            {VOICE_DELIVERY_TAGS.map((opt) => (
              <option key={opt.tag} value={opt.tag}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );

  const renderEngineModeToggle = () => (
    <div className="px-4 py-3 border-b border-[#1E2330] space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold tracking-wide text-[#8A93A5]">
          Synthesis Model
        </span>
        <span className="text-[10px] font-mono text-[#86EFAC]">
          800w/call
        </span>
      </div>
      <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#0C0E12] border border-[#222736]">
        <button
          type="button"
          onClick={() => onModelChange("gemini-3.8-flash-lite-tts")}
          title="Flash Lite — 10 free calls/day, fastest solo audiobook narration"
          className={`h-7 px-2 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
            model === "gemini-3.8-flash-lite-tts"
              ? "bg-[#222838] text-[#F0AD54]"
              : "text-[#8A93A5] hover:text-[#D0D5DF]"
          }`}
        >
          Flash Lite
        </button>
        <button
          type="button"
          onClick={() => onModelChange("gemini-3.8-flash-tts")}
          title="Voice Design — 10 free calls/day, supports 2 alternating speakers in 1 single API call"
          className={`h-7 px-2 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
            model === "gemini-3.8-flash-tts"
              ? "bg-[#222838] text-[#F0AD54]"
              : "text-[#8A93A5] hover:text-[#D0D5DF]"
          }`}
        >
          Voice Design
        </button>
      </div>
    </div>
  );

  const renderEmotionDirection = () => (
    <div className="px-4 py-3.5 space-y-2.5">
      <label
        htmlFor="inspector-style-input"
        className="block text-[11px] font-semibold tracking-wide text-[#8A93A5]"
      >
        Emotion &amp; Delivery Direction
      </label>

      <textarea
        id="inspector-style-input"
        rows={2}
        value={activeCharacter.style}
        onChange={(e) =>
          onUpdateCharacter(activeCharacter.id, { style: e.target.value })
        }
        placeholder="e.g. Cinematic Bengali Golpokothon with warm resonance..."
        className="w-full px-2.5 py-2 rounded-lg bg-[#0C0E12] border border-[#242A3A] text-xs text-[#F4F5F7] placeholder:text-[#5B6476] leading-relaxed focus:outline-none focus:border-[#E59A3C] resize-none"
      />

      <div className="flex flex-wrap gap-1.5">
        {STYLE_PRESETS.map((preset) => {
          const active =
            activeCharacter.style.trim() === preset.direction.trim();
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() =>
                onUpdateCharacter(activeCharacter.id, {
                  style: preset.direction,
                })
              }
              className={`px-2 py-1 rounded-md border text-[11px] transition-colors whitespace-nowrap ${
                active
                  ? "border-[#E59A3C]/70 bg-[#E59A3C]/12 text-[#F0AD54]"
                  : "border-[#232836] bg-[#14171F] text-[#9AA3B2] hover:text-[#F4F5F7] hover:border-[#343C50]"
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  if (activeNav === "dialogue") {
    return (
      <div className="h-full overflow-y-auto studio-scroll">
        {renderCharacterList("Unlimited Dialogue Cast", false)}
        {renderAgeAndDepth("Character Age")}
        {renderBanglaEngine(false)}
        {renderEmotionDirection()}
        {onResetDialogue && (
          <div className="px-4 pb-4">
            <button
              type="button"
              onClick={onResetDialogue}
              className="w-full h-8 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#252B3B] bg-[#14171F] hover:border-[#3A4358] text-xs text-[#9AA3B2] hover:text-[#F4F5F7] transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Dialogue Script</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  if (activeNav === "changer") {
    return (
      <div className="h-full overflow-y-auto studio-scroll">
        {renderCharacterList("Target Voice Character", false)}

        <div className="px-4 py-3.5 border-b border-[#1E2330] space-y-2.5">
          <span className="block text-[11px] font-semibold tracking-wide text-[#8A93A5]">
            Conversion Engine
          </span>

          <div className="space-y-1.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onVoiceChangeModeSelect("ai-revoice")}
              className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                voiceChangeMode === "ai-revoice"
                  ? "border-[#E59A3C] bg-[#1C202C]"
                  : "border-[#222736] bg-[#10131A] hover:border-[#343C50]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#F4F5F7] inline-flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#E59A3C]" />
                  <span>AI Character Re-Voice</span>
                </span>
                <span className="text-[10px] font-mono text-[#F0AD54]">
                  Full Swap
                </span>
              </div>
              <p className="text-[11px] text-[#8A93A5] mt-1 leading-snug">
                Transcribes &amp; re-speaks up to 60+ min cleanly in character.
              </p>
            </button>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => onVoiceChangeModeSelect("studio-morph")}
              className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                voiceChangeMode === "studio-morph"
                  ? "border-[#E59A3C] bg-[#1C202C]"
                  : "border-[#222736] bg-[#10131A] hover:border-[#343C50]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#F4F5F7] inline-flex items-center gap-1.5">
                  <Wand2 className="w-3.5 h-3.5 text-[#E59A3C]" />
                  <span>Fast Acoustic Morph</span>
                </span>
                <span className="text-[10px] font-mono text-[#4ADE80]">
                  10–20s/hr
                </span>
              </div>
              <p className="text-[11px] text-[#8A93A5] mt-1 leading-snug">
                Instant pitch, age, depth &amp; EQ morph keeping exact timing.
              </p>
            </button>
          </div>

          <label className="flex items-center gap-2 text-[11px] text-[#C5CBD6] cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={applyMasteringInChanger}
              onChange={(e) => onToggleApplyMasteringInChanger(e.target.checked)}
              className="accent-[#E59A3C] rounded cursor-pointer"
            />
            <span>Bake current 6-Band EQ &amp; Speed into output</span>
          </label>
        </div>

        {voiceChangeMode === "ai-revoice" && renderEngineModeToggle()}
        {renderAgeAndDepth("Target Age")}
        {voiceChangeMode === "ai-revoice" && renderBanglaEngine(false)}
        {voiceChangeMode === "ai-revoice" && renderEmotionDirection()}
      </div>
    );
  }

  // Default: Voice Studio Inspector
  return (
    <div className="h-full overflow-y-auto studio-scroll">
      {renderCharacterList("Voice Characters", true)}
      {renderEngineModeToggle()}
      {renderAgeAndDepth("Pronouncer Age")}
      {renderBanglaEngine(true)}
      {renderEmotionDirection()}
    </div>
  );
}
