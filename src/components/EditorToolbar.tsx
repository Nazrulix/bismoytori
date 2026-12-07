import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  Clock,
  Cpu,
  Download,
  Eraser,
  FileText,
  Languages,
  Loader2,
  Mic,
  MoreHorizontal,
  NotebookPen,
  Plus,
  Redo2,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Users,
  Volume2,
  Wand2,
} from "lucide-react";
import {
  EMOTION_TAGS,
  EXPRESSIVE_VOCAL_CUES,
  MAX_PAUSE_SECONDS,
  PAUSE_PRESETS,
  TTS_MODEL_OPTIONS,
  VOICE_DELIVERY_TAGS,
  getVoiceDepthOption,
} from "../data/presets";
import type {
  EmotionTagName,
  ScriptFontSize,
  StudioCharacter,
  TtsModel,
  VoiceDeliveryTagName,
} from "../types/voice";

type OpenPopover =
  | "model"
  | "character"
  | "emotion"
  | "cues"
  | "delivery"
  | "pause"
  | "more"
  | null;

interface PopoverCoords {
  top: number;
  left: number;
}

interface EditorToolbarProps {
  script: string;
  model: TtsModel;
  onModelChange: (model: TtsModel) => void;
  characters: StudioCharacter[];
  detectedCastCount: number;
  tagCount: number;
  storyCharacterCount?: number;
  storyEstimatedCalls?: number;
  storyCastOpen?: boolean;
  onToggleStoryCast?: () => void;
  isPolishingBangla: boolean;
  isAnalyzingAutoXml?: boolean;
  autoXmlOpen?: boolean;
  onRunAutoXml?: () => void;
  scriptFontSize: ScriptFontSize;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  findBarOpen?: boolean;
  onToggleFindBar?: () => void;
  editorView?: "script" | "notes";
  onChangeEditorView?: (view: "script" | "notes") => void;
  onTriggerImportFile: () => void;
  onPrepareBangla: () => void;
  onClearScript: () => void;
  onInsertCharacterTag: (charName: string) => void;
  onAddCharacter: () => void;
  onInsertEmotionTag: (tag: EmotionTagName) => void;
  onInsertVocalCue: (token: string) => void;
  onInsertDeliveryTag: (tag: VoiceDeliveryTagName) => void;
  onInsertPauseToken: (token: string) => void;
  onInsertRawTag: (tagName: string) => void;
  onStripAllTags: () => void;
  onDownloadScriptTxt: () => void;
  onChangeFontSize: (size: ScriptFontSize) => void;
}

const FREQUENT_CUES = EXPRESSIVE_VOCAL_CUES.filter((c) => c.frequent);
const OTHER_CUES = EXPRESSIVE_VOCAL_CUES.filter((c) => !c.frequent);

const POPOVER_ESTIMATED_WIDTH: Record<Exclude<OpenPopover, null>, number> = {
  model: 320,
  character: 288,
  emotion: 360,
  cues: 320,
  delivery: 310,
  pause: 244,
  more: 244,
};

export function EditorToolbar({
  script,
  model,
  onModelChange,
  characters,
  detectedCastCount,
  tagCount,
  storyCharacterCount = 0,
  storyEstimatedCalls = 0,
  storyCastOpen = false,
  onToggleStoryCast,
  isPolishingBangla,
  isAnalyzingAutoXml = false,
  autoXmlOpen = false,
  onRunAutoXml,
  scriptFontSize,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  findBarOpen = false,
  onToggleFindBar,
  editorView = "script",
  onChangeEditorView,
  onTriggerImportFile,
  onPrepareBangla,
  onClearScript,
  onInsertCharacterTag,
  onAddCharacter,
  onInsertEmotionTag,
  onInsertVocalCue,
  onInsertDeliveryTag,
  onInsertPauseToken,
  onInsertRawTag,
  onStripAllTags,
  onDownloadScriptTxt,
  onChangeFontSize,
}: EditorToolbarProps) {
  const [openMenu, setOpenMenu] = useState<OpenPopover>(null);
  const [popoverCoords, setPopoverCoords] = useState<PopoverCoords>({
    top: 96,
    left: 12,
  });
  const [charSearch, setCharSearch] = useState("");
  const [emotionSearch, setEmotionSearch] = useState("");
  const [customPauseSec, setCustomPauseSec] = useState("1.0");

  const activeModelOption =
    TTS_MODEL_OPTIONS.find((m) => m.id === model) ?? TTS_MODEL_OPTIONS[0];

  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inToolbar = toolbarRef.current?.contains(target);
      const inPopover = popoverRef.current?.contains(target);
      if (!inToolbar && !inPopover) {
        setOpenMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenu(null);
      }
    };
    const onWindowResize = () => setOpenMenu(null);

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onWindowResize);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onWindowResize);
    };
  }, [openMenu]);

  const toggleMenu = (
    target: Exclude<OpenPopover, null>,
    btnEl: HTMLButtonElement
  ) => {
    if (openMenu === target) {
      setOpenMenu(null);
      return;
    }
    const rect = btnEl.getBoundingClientRect();
    const estWidth = Math.min(
      POPOVER_ESTIMATED_WIDTH[target],
      window.innerWidth - 16
    );
    const clampedLeft = Math.max(
      8,
      Math.min(rect.left, window.innerWidth - estWidth - 8)
    );
    setPopoverCoords({
      top: Math.min(rect.bottom + 6, window.innerHeight - 120),
      left: clampedLeft,
    });
    if (target === "character") setCharSearch("");
    if (target === "emotion") setEmotionSearch("");
    setOpenMenu(target);
  };

  const filteredCharacters = useMemo(() => {
    const q = charSearch.trim().toLowerCase();
    if (!q) return characters;
    return characters.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.banglaName.toLowerCase().includes(q) ||
        c.register.toLowerCase().includes(q)
    );
  }, [characters, charSearch]);

  const filteredEmotions = useMemo(() => {
    const q = emotionSearch.trim().toLowerCase();
    if (!q) return EMOTION_TAGS;
    return EMOTION_TAGS.filter(
      (em) =>
        em.tag.toLowerCase().includes(q) ||
        em.banglaHint.toLowerCase().includes(q) ||
        em.direction.toLowerCase().includes(q)
    );
  }, [emotionSearch]);

  const handleInsertCustomPause = () => {
    const parsed = Number.parseFloat(customPauseSec);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const clamped = Math.max(
      0.1,
      Math.min(MAX_PAUSE_SECONDS, Math.round(parsed * 100) / 100)
    );
    setCustomPauseSec(String(clamped));
    onInsertPauseToken(` <pause:${clamped}s> `);
    setOpenMenu(null);
  };

  const triggerBtnClass = (active: boolean) =>
    `h-7 px-2 inline-flex items-center gap-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#E59A3C] ${
      active
        ? "border-[#E59A3C]/70 bg-[#E59A3C]/12 text-[#F0AD54]"
        : "border-[#232836] bg-[#141822] text-[#C5CBD6] hover:text-[#F4F5F7] hover:border-[#343C50]"
    }`;

  // Prevent toolbar clicks from blurring the script editor so cursor/scroll stays locked in place
  const preserveEditorFocus = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  return (
    <div ref={toolbarRef} className="shrink-0 select-none relative">
      {/* ALWAYS Single Compact Responsive Horizontal Row (scrolls smoothly on small screens, zero 4-row vertical bloat!) */}
      <div className="h-[42px] px-2.5 sm:px-4 border-b border-[#1E2330] bg-[#10131A] flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        {/* Left: All Tagging & Direction Tools in Exact Single-Row Order */}
        <div className="flex items-center flex-nowrap gap-1 shrink-0">
          {/* 1. MODEL SELECTOR */}
          <button
            type="button"
            onMouseDown={preserveEditorFocus}
            aria-haspopup="listbox"
            aria-expanded={openMenu === "model"}
            onClick={(e) => toggleMenu("model", e.currentTarget)}
            title={`Select TTS AI Model (${activeModelOption.label} — ${activeModelOption.quotaHint})`}
            className={`h-7 px-2 inline-flex items-center gap-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-1 focus-visible:ring-[#E59A3C] ${
              openMenu === "model"
                ? "border-[#E59A3C]/70 bg-[#E59A3C]/12 text-[#F0AD54]"
                : "border-[#252B3B] bg-[#141822] text-[#E6EAF2] hover:border-[#E59A3C]/60"
            }`}
          >
            <Cpu className="w-3.5 h-3.5 text-[#E59A3C] shrink-0" />
            <span className="text-[#F0AD54] font-semibold">
              {activeModelOption.shortLabel}
            </span>
            <ChevronDown className="w-3 h-3 text-[#8A93A5] shrink-0" />
          </button>

          {/* 2. STORY CAST */}
          {onToggleStoryCast && (
            <button
              type="button"
              onMouseDown={preserveEditorFocus}
              onClick={onToggleStoryCast}
              aria-pressed={storyCastOpen}
              title="View all characters in this story, words, chunks, and estimated API calls"
              className={`h-7 px-2 inline-flex items-center gap-1 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                storyCastOpen
                  ? "border-[#E59A3C]/70 bg-[#E59A3C]/12 text-[#F0AD54]"
                  : "border-[#232836] bg-[#141822] text-[#C5CBD6] hover:text-[#F4F5F7] hover:border-[#343C50]"
              }`}
            >
              <Users className="w-3.5 h-3.5 text-[#E59A3C]" />
              <span>
                Story Cast ({storyCharacterCount || detectedCastCount})
              </span>
              {storyEstimatedCalls > 0 && (
                <span className="hidden 2xl:inline font-mono text-[10px] text-[#8A93A5] tabular-nums">
                  · ~{storyEstimatedCalls}c
                </span>
              )}
            </button>
          )}

          {/* 3. CHARACTER */}
          <button
            type="button"
            onMouseDown={preserveEditorFocus}
            aria-haspopup="menu"
            aria-expanded={openMenu === "character"}
            onClick={(e) => toggleMenu("character", e.currentTarget)}
            title="Insert <CharacterName> tag at cursor without moving your scroll position"
            className={triggerBtnClass(openMenu === "character")}
          >
            <Users className="w-3.5 h-3.5 text-[#E59A3C]" />
            <span>Character</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          {/* 4. EMOTION */}
          <button
            type="button"
            onMouseDown={preserveEditorFocus}
            aria-haspopup="menu"
            aria-expanded={openMenu === "emotion"}
            onClick={(e) => toggleMenu("emotion", e.currentTarget)}
            title="Insert one of the 14 expressive emotion tags at cursor"
            className={triggerBtnClass(openMenu === "emotion")}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#E59A3C]" />
            <span>Emotion</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          {/* 5. VOCAL CUES (Breath, Laugh, Sigh, Whisper, Pause, Chuckle + 10 more ONLY open inside this popover) */}
          <button
            type="button"
            onMouseDown={preserveEditorFocus}
            aria-haspopup="menu"
            aria-expanded={openMenu === "cues"}
            onClick={(e) => toggleMenu("cues", e.currentTarget)}
            title="Open Vocal Cues (Breath, Laugh, Sigh, Whisper, Chuckle & 10 more)"
            className={triggerBtnClass(openMenu === "cues")}
          >
            <Volume2 className="w-3.5 h-3.5 text-[#E59A3C]" />
            <span>Vocal Cues</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          {/* 6. VOICE DELIVERY */}
          <button
            type="button"
            onMouseDown={preserveEditorFocus}
            aria-haspopup="menu"
            aria-expanded={openMenu === "delivery"}
            onClick={(e) => toggleMenu("delivery", e.currentTarget)}
            title="Apply voice delivery style (Whisper, Soft, Dramatic, Slow, Fast, Storytelling, etc.)"
            className={triggerBtnClass(openMenu === "delivery")}
          >
            <Mic className="w-3.5 h-3.5 text-[#E59A3C]" />
            <span>Voice Delivery</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          {/* 7. PAUSE (STRICT 2.0s MAX) */}
          <button
            type="button"
            onMouseDown={preserveEditorFocus}
            aria-haspopup="menu"
            aria-expanded={openMenu === "pause"}
            onClick={(e) => toggleMenu("pause", e.currentTarget)}
            title="Insert timed silence pause at cursor (max 2.0s)"
            className={triggerBtnClass(openMenu === "pause")}
          >
            <Clock className="w-3.5 h-3.5 text-[#E59A3C]" />
            <span>Pause</span>
            <ChevronDown className="w-3 h-3 opacity-70" />
          </button>

          {/* 8. MORE MENU */}
          <button
            type="button"
            onMouseDown={preserveEditorFocus}
            aria-haspopup="menu"
            aria-expanded={openMenu === "more"}
            onClick={(e) => toggleMenu("more", e.currentTarget)}
            title="Additional script editing tools & Director Notes"
            className={triggerBtnClass(openMenu === "more")}
          >
            <MoreHorizontal className="w-3.5 h-3.5 text-[#9AA3B2]" />
            <span>More</span>
          </button>

          {/* 9. AUTO XML */}
          {onRunAutoXml && (
            <button
              type="button"
              disabled={isAnalyzingAutoXml || !script.trim()}
              onMouseDown={preserveEditorFocus}
              onClick={onRunAutoXml}
              title="Analyze the story's literary meaning & suggest Emotion, Vocal Cue, Voice Delivery, and Pause tags (never touches Character tags)"
              className={`h-7 px-2.5 inline-flex items-center gap-1 rounded-md border text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
                autoXmlOpen || isAnalyzingAutoXml
                  ? "border-[#E59A3C] bg-[#E59A3C]/20 text-[#F0AD54]"
                  : "border-[#E59A3C]/45 bg-[#E59A3C]/10 text-[#F0AD54] hover:bg-[#E59A3C]/20"
              }`}
            >
              {isAnalyzingAutoXml ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Wand2 className="w-3 h-3" />
              )}
              <span>Auto XML</span>
            </button>
          )}
        </div>

        {/* Right: Compact File + Productivity Actions on the SAME Single Row */}
        <div className="flex items-center flex-nowrap gap-1 shrink-0 pl-1 border-l border-[#1E2330]">
          {onUndo && onRedo && (
            <div className="inline-flex items-center gap-0.5">
              <button
                type="button"
                disabled={!canUndo}
                onMouseDown={preserveEditorFocus}
                onClick={onUndo}
                title="Undo script edit (Ctrl+Z)"
                aria-label="Undo script edit"
                className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-[#252B3B] bg-[#141822] text-[#9AA3B2] hover:text-[#F4F5F7] disabled:opacity-30 transition-colors shrink-0"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                disabled={!canRedo}
                onMouseDown={preserveEditorFocus}
                onClick={onRedo}
                title="Redo script edit (Ctrl+Y)"
                aria-label="Redo script edit"
                className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-[#252B3B] bg-[#141822] text-[#9AA3B2] hover:text-[#F4F5F7] disabled:opacity-30 transition-colors shrink-0"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {onToggleFindBar && (
            <button
              type="button"
              onClick={onToggleFindBar}
              title="Find & Replace in script (Ctrl+F)"
              aria-label="Find and replace"
              aria-pressed={findBarOpen}
              className={`h-7 w-7 inline-flex items-center justify-center rounded-md border transition-colors shrink-0 ${
                findBarOpen
                  ? "border-[#E59A3C]/70 bg-[#E59A3C]/12 text-[#F0AD54]"
                  : "border-[#252B3B] bg-[#141822] text-[#9AA3B2] hover:text-[#F4F5F7]"
              }`}
            >
              <Search className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onTriggerImportFile}
            title="Import full Bengali book or .TXT manuscript (up to 25 MB)"
            className="h-7 px-2 inline-flex items-center gap-1 rounded-md border border-[#252B3B] bg-[#141822] hover:border-[#3A4358] text-[11px] font-medium text-[#D0D5DF] hover:text-[#F4F5F7] transition-colors whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5 text-[#E59A3C]" />
            <span>.TXT</span>
          </button>

          <button
            type="button"
            disabled={isPolishingBangla || !script.trim()}
            onClick={onPrepareBangla}
            title="Convert Banglish to Bangla or polish Shuddho Bangla spelling"
            className="h-7 px-2 inline-flex items-center gap-1 rounded-md border border-[#252B3B] bg-[#141822] hover:border-[#E59A3C]/60 text-[11px] font-medium text-[#D0D5DF] hover:text-[#F0AD54] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
          >
            {isPolishingBangla ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E59A3C]" />
            ) : (
              <Languages className="w-3.5 h-3.5 text-[#E59A3C]" />
            )}
            <span>বাংলা</span>
          </button>

          <button
            type="button"
            disabled={!script}
            onClick={onClearScript}
            title="Clear script editor"
            aria-label="Clear script editor"
            className="h-7 w-7 inline-flex items-center justify-center rounded-md border border-[#252B3B] bg-[#141822] hover:border-[#5B2127] text-[#8A93A5] hover:text-[#FCA5A5] disabled:opacity-35 transition-colors shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Viewport-Clamped Fixed Dropdown Popover Layer (NEVER clipped by horizontal scroll!) */}
      {openMenu && (
        <div
          ref={popoverRef}
          style={{
            position: "fixed",
            top: `${popoverCoords.top}px`,
            left: `${popoverCoords.left}px`,
            maxWidth: "calc(100vw - 16px)",
          }}
          className="z-[90]"
        >
          {openMenu === "model" && (
            <div
              role="listbox"
              aria-label="TTS synthesis model selector"
              className="w-80 max-w-[calc(100vw-16px)] rounded-xl border border-[#262C3A] bg-[#141822] shadow-2xl p-1.5 space-y-1"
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
                    onMouseDown={preserveEditorFocus}
                    onClick={() => {
                      onModelChange(opt.id);
                      setOpenMenu(null);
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

          {openMenu === "character" && (
            <div className="w-72 max-w-[calc(100vw-16px)] rounded-xl border border-[#262C3A] bg-[#141822] shadow-2xl p-2 space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#6D7689] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={charSearch}
                  onChange={(e) => setCharSearch(e.target.value)}
                  placeholder="Search characters..."
                  aria-label="Search characters to insert tag"
                  className="w-full h-7 pl-8 pr-2.5 rounded-md bg-[#0C0E12] border border-[#232836] text-xs text-[#F4F5F7] placeholder:text-[#5E677A] focus:outline-none focus:border-[#E59A3C]"
                />
              </div>

              <div className="max-h-60 overflow-y-auto studio-scroll space-y-0.5">
                {filteredCharacters.length === 0 ? (
                  <p className="py-4 text-center text-[11px] text-[#7E879A]">
                    No matching characters.
                  </p>
                ) : (
                  filteredCharacters.map((c) => {
                    const depthOpt = getVoiceDepthOption(c.depth);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onMouseDown={preserveEditorFocus}
                        onClick={() => {
                          onInsertCharacterTag(c.name);
                          setOpenMenu(null);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-md text-left hover:bg-[#1E2433] transition-colors flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-xs text-[#C084FC] font-medium truncate">
                              &lt;{c.name}&gt;
                            </span>
                            {c.banglaName && (
                              <span className="text-[10px] text-[#8A93A5] truncate">
                                {c.banglaName}
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-[#6F788C] font-mono tabular-nums">
                            {c.register} · {c.age}y · {depthOpt.shortLabel}
                            {c.sampleVocalSummary ? " · Sample" : ""}
                          </p>
                        </div>
                        <span className="text-[10px] text-[#7E879A] shrink-0">
                          Insert
                        </span>
                      </button>
                    );
                  })
                )}
              </div>

              <div className="pt-1.5 border-t border-[#1E2330]">
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onAddCharacter();
                  }}
                  className="w-full h-7 px-2.5 rounded-md bg-[#E59A3C]/12 hover:bg-[#E59A3C]/20 text-[#F0AD54] text-[11px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add New Character</span>
                </button>
              </div>
            </div>
          )}

          {openMenu === "emotion" && (
            <div className="w-[360px] max-w-[calc(100vw-16px)] rounded-xl border border-[#262C3A] bg-[#141822] shadow-2xl p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#FBBF24]">
                  Emotion Tags (14)
                </span>
                <span className="text-[10px] text-[#6E778B]">
                  Silent director cues
                </span>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#6D7689] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={emotionSearch}
                  onChange={(e) => setEmotionSearch(e.target.value)}
                  placeholder="Filter emotions (English or বাংলা)..."
                  aria-label="Search emotion tags"
                  className="w-full h-7 pl-8 pr-2.5 rounded-md bg-[#0C0E12] border border-[#232836] text-xs text-[#F4F5F7] placeholder:text-[#5E677A] focus:outline-none focus:border-[#E59A3C]"
                />
              </div>

              {filteredEmotions.length === 0 ? (
                <p className="py-5 text-center text-[11px] text-[#7E879A]">
                  No matching emotions.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-1 max-h-72 overflow-y-auto studio-scroll pr-0.5">
                  {filteredEmotions.map((em) => (
                    <button
                      key={em.tag}
                      type="button"
                      onMouseDown={preserveEditorFocus}
                      title={`${em.tag} — ${em.banglaHint}: ${em.direction}`}
                      onClick={() => {
                        onInsertEmotionTag(em.tag);
                        setOpenMenu(null);
                      }}
                      className="px-2 py-1.5 rounded-md border border-[#1E2432] bg-[#10131B] hover:border-[#343E54] hover:bg-[#1A202D] text-left transition-colors flex items-start gap-2 group"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full mt-1.5 shrink-0"
                        style={{ backgroundColor: em.accentColor }}
                      />
                      <div className="min-w-0">
                        <p className="font-mono text-[11px] font-medium text-[#E6EBF4] group-hover:text-[#FBBF24] truncate">
                          {em.label}
                        </p>
                        <p className="text-[10px] text-[#8A93A5] truncate mt-0.5">
                          {em.banglaHint}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {openMenu === "cues" && (
            <div className="w-[320px] max-w-[calc(100vw-16px)] rounded-xl border border-[#262C3A] bg-[#141822] shadow-2xl p-2.5 space-y-2.5">
              <div className="space-y-1.5">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#4ADE80] px-0.5">
                  Quick Vocal Cues (6)
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {FREQUENT_CUES.map((cue) => (
                    <button
                      key={cue.id}
                      type="button"
                      onMouseDown={preserveEditorFocus}
                      title={cue.hint}
                      onClick={() => {
                        onInsertVocalCue(cue.token);
                        setOpenMenu(null);
                      }}
                      className="px-2 py-1.5 rounded-md border border-[#222838] bg-[#10131B] hover:border-[#4ADE80]/60 hover:bg-[#1B202E] text-left transition-colors flex items-center justify-between gap-1.5 group"
                    >
                      <span className="text-xs font-medium text-[#E2E7F0] group-hover:text-[#4ADE80]">
                        {cue.label}
                      </span>
                      <span className="text-[10px] text-[#7E879A] truncate">
                        {cue.banglaHint}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2 border-t border-[#1E2330] space-y-1.5">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-[#7E879A] px-0.5">
                  More Speech Events (10)
                </span>
                <div className="grid grid-cols-2 gap-1 max-h-48 overflow-y-auto studio-scroll">
                  {OTHER_CUES.map((cue) => (
                    <button
                      key={cue.id}
                      type="button"
                      onMouseDown={preserveEditorFocus}
                      title={cue.hint}
                      onClick={() => {
                        onInsertVocalCue(cue.token);
                        setOpenMenu(null);
                      }}
                      className="px-2 py-1.5 rounded-md border border-[#1E2330] bg-[#0F1219] hover:border-[#4ADE80]/50 hover:bg-[#1A202D] text-left transition-colors flex items-center justify-between gap-1.5 group"
                    >
                      <span className="text-xs text-[#C5CBD6] group-hover:text-[#4ADE80]">
                        {cue.label}
                      </span>
                      <span className="text-[10px] text-[#737C90] truncate">
                        {cue.banglaHint}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {openMenu === "delivery" && (
            <div className="w-[310px] max-w-[calc(100vw-16px)] rounded-xl border border-[#262C3A] bg-[#141822] shadow-2xl p-2.5 space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#38BDF8]">
                  Voice Delivery Styles
                </span>
                <span className="text-[10px] text-[#6E778B]">
                  Wraps selection
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1 max-h-72 overflow-y-auto studio-scroll pr-0.5">
                {VOICE_DELIVERY_TAGS.map((item) => (
                  <button
                    key={item.tag}
                    type="button"
                    onMouseDown={preserveEditorFocus}
                    title={`${item.label} — ${item.direction}`}
                    onClick={() => {
                      onInsertDeliveryTag(item.tag);
                      setOpenMenu(null);
                    }}
                    className="px-2.5 py-1.5 rounded-md border border-[#1E2432] bg-[#10131B] hover:border-[#38BDF8]/60 hover:bg-[#1A202D] text-left transition-colors group"
                  >
                    <p className="font-mono text-[11px] font-medium text-[#E6EBF4] group-hover:text-[#38BDF8]">
                      {item.label}
                    </p>
                    <p className="text-[10px] text-[#8A93A5] mt-0.5 truncate">
                      {item.banglaHint}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {openMenu === "pause" && (
            <div className="w-60 max-w-[calc(100vw-16px)] rounded-xl border border-[#262C3A] bg-[#141822] shadow-2xl p-2.5 space-y-2.5">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#4ADE80]">
                  Insert Timed Pause
                </span>
                <span className="text-[10px] font-mono text-[#86EFAC]">
                  Max 2s
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {PAUSE_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onMouseDown={preserveEditorFocus}
                    title={p.hint}
                    onClick={() => {
                      onInsertPauseToken(p.token);
                      setOpenMenu(null);
                    }}
                    className="h-8 px-2.5 rounded-md border border-[#222838] bg-[#10131B] hover:border-[#4ADE80]/70 hover:bg-[#1B202E] text-xs font-mono tabular-nums text-[#E6EBF4] hover:text-[#4ADE80] transition-colors"
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              <div className="pt-2 border-t border-[#1E2330] space-y-1.5">
                <label
                  htmlFor="custom-pause-sec"
                  className="block text-[10px] text-[#8A93A5]"
                >
                  Custom duration (0.1–{MAX_PAUSE_SECONDS.toFixed(1)}s max)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="custom-pause-sec"
                    type="number"
                    min={0.1}
                    max={MAX_PAUSE_SECONDS}
                    step={0.1}
                    value={customPauseSec}
                    onChange={(e) => {
                      const raw = e.target.value;
                      const num = Number.parseFloat(raw);
                      if (Number.isFinite(num) && num > MAX_PAUSE_SECONDS) {
                        setCustomPauseSec(String(MAX_PAUSE_SECONDS));
                      } else {
                        setCustomPauseSec(raw);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleInsertCustomPause();
                      }
                    }}
                    className="flex-1 min-w-0 h-7 px-2 rounded-md bg-[#0C0E12] border border-[#252B3B] font-mono text-xs tabular-nums text-[#F4F5F7] focus:outline-none focus:border-[#E59A3C]"
                  />
                  <button
                    type="button"
                    onMouseDown={preserveEditorFocus}
                    onClick={handleInsertCustomPause}
                    className="h-7 px-2.5 rounded-md bg-[#E59A3C] hover:bg-[#F0AD54] text-[#0C0E12] text-[11px] font-semibold transition-colors whitespace-nowrap"
                  >
                    Insert
                  </button>
                </div>
                <p className="text-[10px] text-[#6E778B]">
                  All pauses ≤ 2s stay inside 1 API call.
                </p>
              </div>
            </div>
          )}

          {openMenu === "more" && (
            <div className="w-60 max-w-[calc(100vw-16px)] rounded-xl border border-[#262C3A] bg-[#141822] shadow-2xl p-1.5 space-y-0.5">
              {onChangeEditorView && (
                <button
                  type="button"
                  onClick={() => {
                    onChangeEditorView(
                      editorView === "script" ? "notes" : "script"
                    );
                    setOpenMenu(null);
                  }}
                  className="w-full h-8 px-2.5 rounded-md text-left text-xs text-[#F0AD54] hover:bg-[#1E2433] flex items-center justify-between transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <NotebookPen className="w-3.5 h-3.5" />
                    <span>
                      {editorView === "script"
                        ? "Open Director Notes"
                        : "Back to Script Editor"}
                    </span>
                  </span>
                  {tagCount > 0 && (
                    <span className="font-mono text-[10px] text-[#8A93A5]">
                      {tagCount} tags
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onMouseDown={preserveEditorFocus}
                onClick={() => {
                  onInsertRawTag("Narrator");
                  setOpenMenu(null);
                }}
                className="w-full h-8 px-2.5 rounded-md text-left text-xs text-[#D5DBE5] hover:bg-[#1E2433] hover:text-[#F0AD54] flex items-center justify-between transition-colors"
              >
                <span>Insert &lt;Narrator&gt; block</span>
                <span className="text-[10px] text-[#7E879A]">কথক</span>
              </button>

              <button
                type="button"
                onMouseDown={preserveEditorFocus}
                onClick={() => {
                  onInsertPauseToken(" ... ");
                  setOpenMenu(null);
                }}
                className="w-full h-8 px-2.5 rounded-md text-left text-xs text-[#D5DBE5] hover:bg-[#1E2433] hover:text-[#F0AD54] flex items-center justify-between transition-colors"
              >
                <span>Insert Ellipsis Pause</span>
                <span className="font-mono text-[10px] text-[#7E879A]">
                  ...
                </span>
              </button>

              <button
                type="button"
                disabled={!script.trim()}
                onClick={() => {
                  onStripAllTags();
                  setOpenMenu(null);
                }}
                className="w-full h-8 px-2.5 rounded-md text-left text-xs text-[#D5DBE5] hover:bg-[#1E2433] hover:text-[#FCA5A5] disabled:opacity-40 flex items-center gap-2 transition-colors"
              >
                <Eraser className="w-3.5 h-3.5 text-[#8A93A5]" />
                <span>Strip All Tags from Script</span>
              </button>

              <button
                type="button"
                disabled={!script.trim()}
                onClick={() => {
                  onDownloadScriptTxt();
                  setOpenMenu(null);
                }}
                className="w-full h-8 px-2.5 rounded-md text-left text-xs text-[#D5DBE5] hover:bg-[#1E2433] disabled:opacity-40 flex items-center justify-between transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <Download className="w-3.5 h-3.5 text-[#8A93A5]" />
                  <span>Download Script</span>
                </span>
                <span className="font-mono text-[10px] text-[#7E879A]">
                  .TXT
                </span>
              </button>

              <div className="pt-1.5 mt-1 border-t border-[#1E2330] px-2 py-1 flex items-center justify-between">
                <span className="text-[11px] text-[#8A93A5]">Editor Font</span>
                <div className="inline-flex p-0.5 rounded bg-[#0C0E12] border border-[#232836]">
                  {(["sm", "md", "lg"] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => onChangeFontSize(sz)}
                      className={`px-2 py-0.5 text-[10px] font-medium rounded uppercase ${
                        scriptFontSize === sz
                          ? "bg-[#222838] text-[#F0AD54]"
                          : "text-[#8A93A5] hover:text-[#F4F5F7]"
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
