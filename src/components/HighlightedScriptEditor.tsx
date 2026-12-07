import { useMemo, useRef } from "react";
import type { RefObject } from "react";
import { Check } from "lucide-react";

const EMOTION_TAG_SET = new Set([
  "nostalgic",
  "suspense",
  "melancholy",
  "warm_joy",
  "sarcastic",
  "urgent",
  "furious",
  "awe",
  "tender",
  "romantic",
  "fearful",
  "confident",
  "disgust",
  "playful",
]);

const DELIVERY_TAG_SET = new Set([
  "normal_narration",
  "whisper",
  "soft",
  "dramatic",
  "slow",
  "fast",
  "deliberate",
  "conversational",
  "storytelling",
  "monologue",
  "stage_like",
  "intimate",
  "firm",
  "loud",
  "shouting",
  "robotic",
]);

const EXTRA_CUE_TAG_SET = new Set([
  "breath",
  "laugh",
  "gasp",
  "sigh",
  "chuckle",
  "sob",
  "giggle",
  "cough",
  "yawn",
  "groan",
  "pant",
  "sniff",
]);

type TokenKind =
  | "text"
  | "emotion"
  | "delivery"
  | "character"
  | "extra";

interface HighlightToken {
  text: string;
  kind: TokenKind;
}

const TOKEN_SPLIT_REGEX =
  /(<\/?[^<>\n]{1,64}>|\|(?:mhm|yeah)\||\[[^\[\]\n]{1,48}\])/gi;

function classifyBracketToken(token: string): TokenKind {
  // |mhm|, |yeah| vocal cues -> emerald green (extra added cues)
  if (token.startsWith("|") && token.endsWith("|")) {
    return "extra";
  }
  // [Character] tag -> violet
  if (token.startsWith("[") && token.endsWith("]")) {
    return "character";
  }
  // <pause:0.5s> -> emerald green (extra added pause)
  if (/^<pause\s*[:=]\s*\d+(?:\.\d+)?\s*s?\s*\/?>$/i.test(token)) {
    return "extra";
  }
  const tagMatch = token.match(/^<\/?\s*([^<>\s/]+)\s*>$/);
  if (!tagMatch) return "extra";

  const key = tagMatch[1].toLowerCase();
  if (EMOTION_TAG_SET.has(key)) return "emotion";
  if (DELIVERY_TAG_SET.has(key)) return "delivery";
  if (EXTRA_CUE_TAG_SET.has(key)) return "extra";
  if (key === "narrator") return "character";
  // Any custom character tag like <Arjun>, <রহিম>, </Ananya>
  return "character";
}

function tokenizeScriptWithBaseline(
  script: string,
  baselineText: string | null
): { tokens: HighlightToken[]; hasTags: boolean; hasExtraText: boolean } {
  let hasTags = false;
  let hasExtraText = false;

  const hasBaseline =
    baselineText !== null &&
    baselineText.trim().length > 0 &&
    script !== baselineText &&
    script.length <= 180000;

  const baselinePlain = hasBaseline
    ? baselineText
        .replace(TOKEN_SPLIT_REGEX, " ")
        .replace(/\s+/g, " ")
        .trim()
    : "";

  let baseCursor = 0;
  const rawTokens: HighlightToken[] = [];

  const pushToken = (text: string, kind: TokenKind) => {
    if (!text) return;
    const prev = rawTokens[rawTokens.length - 1];
    if (prev && prev.kind === kind) {
      prev.text += text;
    } else {
      rawTokens.push({ text, kind });
    }
  };

  const processPlainChunk = (chunk: string) => {
    if (!chunk) return;
    if (!hasBaseline || !baselinePlain) {
      pushToken(chunk, "text");
      return;
    }

    const parts = chunk.split(/(\s+)/);
    const nonEmptyWordIndices: number[] = [];
    for (let i = 0; i < parts.length; i++) {
      if (parts[i] && !/^\s+$/.test(parts[i])) {
        nonEmptyWordIndices.push(i);
      }
    }

    const partKinds: TokenKind[] = new Array(parts.length).fill("text");
    let wordPosPtr = 0;

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part || /^\s+$/.test(part)) continue;

      // Advance pointer to current word index
      while (
        wordPosPtr < nonEmptyWordIndices.length &&
        nonEmptyWordIndices[wordPosPtr] < i
      ) {
        wordPosPtr++;
      }

      // 1. Fast local match near current baseline cursor
      const localIdx = baselinePlain.indexOf(part, baseCursor);
      if (localIdx !== -1 && localIdx <= baseCursor + 90) {
        baseCursor = localIdx + part.length;
        partKinds[i] = "text";
        continue;
      }

      // 2. Resync after deletion/reorder using a 2-word anchor phrase
      const nextWordPartIdx =
        wordPosPtr + 1 < nonEmptyWordIndices.length
          ? nonEmptyWordIndices[wordPosPtr + 1]
          : -1;
      if (nextWordPartIdx !== -1) {
        const pairQuery = `${part} ${parts[nextWordPartIdx]}`;
        const pairIdx = baselinePlain.indexOf(pairQuery, baseCursor);
        if (pairIdx !== -1) {
          baseCursor = pairIdx + part.length;
          partKinds[i] = "text";
          continue;
        }
      }

      // 3. Single-word match if near end of baseline or very long word (>= 5 chars)
      if (part.length >= 5 && localIdx !== -1 && localIdx <= baseCursor + 600) {
        baseCursor = localIdx + part.length;
        partKinds[i] = "text";
        continue;
      }

      // Otherwise this is newly added extra prose -> emerald green
      partKinds[i] = "extra";
      hasExtraText = true;
    }

    // Color spaces between two "extra" words as "extra" so highlights look continuous
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        const prevKind = i > 0 ? partKinds[i - 1] : "text";
        const nextKind = i + 1 < parts.length ? partKinds[i + 1] : "text";
        const spaceKind: TokenKind =
          prevKind === "extra" && nextKind === "extra" && !part.includes("\n")
            ? "extra"
            : "text";
        pushToken(part, spaceKind);
      } else {
        pushToken(part, partKinds[i]);
      }
    }
  };

  TOKEN_SPLIT_REGEX.lastIndex = 0;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = TOKEN_SPLIT_REGEX.exec(script)) !== null) {
    if (match.index > lastIdx) {
      processPlainChunk(script.slice(lastIdx, match.index));
    }
    const raw = match[0];
    const kind = classifyBracketToken(raw);
    hasTags = true;
    pushToken(raw, kind);
    lastIdx = match.index + raw.length;
  }

  if (lastIdx < script.length) {
    processPlainChunk(script.slice(lastIdx));
  }

  return { tokens: rawTokens, hasTags, hasExtraText };
}

// CRITICAL: Never change font-weight, font-family, padding, or margins in highlighted spans!
// Changing glyph width would drift the caret from the rendered characters. Color + background ONLY.
const TOKEN_COLOR_CLASS: Record<TokenKind, string> = {
  text: "text-[#F4F5F7]",
  emotion: "text-[#FBBF24] bg-[#F59E0B]/15 rounded-[3px]",
  delivery: "text-[#38BDF8] bg-[#0EA5E9]/15 rounded-[3px]",
  character: "text-[#C084FC] bg-[#A855F7]/15 rounded-[3px]",
  extra: "text-[#4ADE80] bg-[#22C55E]/15 rounded-[3px]",
};

interface HighlightedScriptEditorProps {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  baselineText: string | null;
  scriptFontClass: string;
  placeholder: string;
  onChange: (nextValue: string, selectionStart: number, selectionEnd: number, scrollTop: number) => void;
  onCaptureSelection: () => void;
  onPasteBaselineCapture: (pastedFullValue: string) => void;
  onCommitBaseline: () => void;
}

export function HighlightedScriptEditor({
  textareaRef,
  value,
  baselineText,
  scriptFontClass,
  placeholder,
  onChange,
  onCaptureSelection,
  onPasteBaselineCapture,
  onCommitBaseline,
}: HighlightedScriptEditorProps) {
  const backdropRef = useRef<HTMLDivElement | null>(null);

  const { tokens, hasTags, hasExtraText } = useMemo(
    () => tokenizeScriptWithBaseline(value, baselineText),
    [value, baselineText]
  );

  const syncScroll = () => {
    const ta = textareaRef.current;
    const bd = backdropRef.current;
    if (ta && bd) {
      bd.scrollTop = ta.scrollTop;
      bd.scrollLeft = ta.scrollLeft;
    }
    onCaptureSelection();
  };

  // Shared typography & spacing metrics (MUST match 100% between backdrop and textarea)
  const sharedMetricsClass = `w-full h-full px-4 sm:px-6 py-4 sm:py-5 font-sans whitespace-pre-wrap break-words overflow-y-scroll studio-scroll ${scriptFontClass}`;

  return (
    <div className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
      {/* Compact Color Key Bar when XML tags or extra additions exist */}
      {(hasTags || hasExtraText) && (
        <div className="shrink-0 px-4 sm:px-6 py-1 border-b border-[#181D29] bg-[#0E1118] flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#8A93A5]">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#FBBF24]" />
              <span className="text-[#FBBF24]">Emotion XML</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#38BDF8]" />
              <span className="text-[#38BDF8]">Voice Delivery</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#4ADE80]" />
              <span className="text-[#4ADE80]">Extra / Cues / Pauses</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-[#C084FC]" />
              <span className="text-[#C084FC]">Character</span>
            </span>
          </div>

          {hasExtraText && (
            <button
              type="button"
              onClick={onCommitBaseline}
              title="Accept newly added green text as normal white story text"
              className="inline-flex items-center gap-1 text-[10px] font-medium text-[#4ADE80] hover:text-[#86EFAC] transition-colors"
            >
              <Check className="w-3 h-3" />
              <span>Keep Additions as Story Text</span>
            </button>
          )}
        </div>
      )}

      {/* Synchronized Highlight Backdrop + Native Transparent Textarea */}
      <div className="flex-1 min-h-0 relative overflow-hidden">
        <div
          ref={backdropRef}
          aria-hidden="true"
          className={`absolute inset-0 pointer-events-none select-none ${sharedMetricsClass}`}
        >
          {tokens.map((tok, idx) => (
            <span key={idx} className={TOKEN_COLOR_CLASS[tok.kind]}>
              {tok.text}
            </span>
          ))}
          {/* Trailing newline spacer so bottom scroll height matches textarea exactly */}
          {value.endsWith("\n") ? "\n " : " "}
        </div>

        <textarea
          ref={textareaRef}
          value={value}
          spellCheck={false}
          onChange={(e) => {
            onChange(
              e.target.value,
              e.target.selectionStart ?? 0,
              e.target.selectionEnd ?? 0,
              e.target.scrollTop
            );
            requestAnimationFrame(syncScroll);
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData?.getData("text") || "";
            if (!value.trim() && pasted.trim().length > 20) {
              requestAnimationFrame(() => {
                if (textareaRef.current) {
                  onPasteBaselineCapture(textareaRef.current.value);
                }
              });
            }
          }}
          onSelect={onCaptureSelection}
          onKeyUp={onCaptureSelection}
          onMouseUp={onCaptureSelection}
          onScroll={syncScroll}
          onBlur={onCaptureSelection}
          placeholder={placeholder}
          aria-label="Voice studio script editor"
          className={`relative z-10 bg-transparent focus:outline-none resize-none highlighted-script-textarea ${sharedMetricsClass}`}
        />
      </div>
    </div>
  );
}
