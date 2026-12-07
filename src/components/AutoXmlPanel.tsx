import {
  BookOpen,
  Check,
  Clock,
  Eye,
  Loader2,
  Mic,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import type { AutoXmlCategory, AutoXmlResult } from "../types/voice";
import type { AutoXmlTextCheck } from "../utils/localLlm";

interface AutoXmlPanelProps {
  result: AutoXmlResult | null;
  isAnalyzing: boolean;
  /** Live safety check of the result against the current script (v7). */
  textCheck?: AutoXmlTextCheck | null;
  onApplyToScript: () => void;
  onReAnalyze: () => void;
  onClose: () => void;
}

const CATEGORY_META: Record<
  AutoXmlCategory,
  { label: string; colorClass: string; icon: typeof Sparkles }
> = {
  emotion: {
    label: "Emotion",
    colorClass: "text-[#F0AD54] border-[#E59A3C]/35 bg-[#E59A3C]/10",
    icon: Sparkles,
  },
  delivery: {
    label: "Voice Delivery",
    colorClass: "text-[#93C5FD] border-[#60A5FA]/35 bg-[#3B82F6]/10",
    icon: Mic,
  },
  cue: {
    label: "Vocal Cue",
    colorClass: "text-[#86EFAC] border-[#4ADE80]/35 bg-[#22C55E]/10",
    icon: Volume2,
  },
  pause: {
    label: "Pause",
    colorClass: "text-[#D8B4FE] border-[#C084FC]/35 bg-[#A855F7]/10",
    icon: Clock,
  },
};

export function AutoXmlPanel({
  result,
  isAnalyzing,
  textCheck,
  onApplyToScript,
  onReAnalyze,
  onClose,
}: AutoXmlPanelProps) {
  return (
    <div className="shrink-0 border-b border-[#242B3A] bg-[#11151F] max-h-[320px] flex flex-col overflow-hidden">
      {/* Header */}
      <div className="shrink-0 px-4 sm:px-5 py-2 border-b border-[#1E2432] flex flex-wrap items-center justify-between gap-2 bg-[#141925]">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-[#E59A3C] shrink-0" />
          <span className="text-xs font-semibold text-[#F4F5F7]">
            Auto XML Literary Director
          </span>
          <span className="text-[10.5px] text-[#8A93A5] hidden sm:inline">
            · Emotion, Vocal Cues, Voice Delivery &amp; Pauses (≤2s) · Character tags untouched
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={isAnalyzing}
            onClick={onReAnalyze}
            className="h-7 px-2.5 inline-flex items-center gap-1.5 rounded-md border border-[#252B3B] bg-[#161B26] hover:border-[#3A4358] text-[11px] font-medium text-[#D0D5DF] hover:text-[#F4F5F7] disabled:opacity-40 transition-colors"
          >
            {isAnalyzing ? (
              <Loader2 className="w-3 h-3 animate-spin text-[#E59A3C]" />
            ) : (
              <RefreshCw className="w-3 h-3 text-[#8A93A5]" />
            )}
            <span>{isAnalyzing ? "Reading story..." : "Re-Analyze"}</span>
          </button>

          {result && (
            <button
              type="button"
              disabled={isAnalyzing || (textCheck != null && !textCheck.identical)}
              onClick={onApplyToScript}
              className="h-7 px-3 inline-flex items-center gap-1.5 rounded-md bg-[#E59A3C] hover:bg-[#F0AD54] text-[#0C0E12] text-[11px] font-semibold disabled:opacity-40 transition-colors"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Apply to Script</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Auto XML Director"
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#8A93A5] hover:text-[#F4F5F7] hover:bg-[#1E2433] transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-scroll px-4 sm:px-5 py-3 space-y-3">
        {isAnalyzing && !result ? (
          <div className="py-6 flex flex-col items-center justify-center gap-2 text-center">
            <Loader2 className="w-5 h-5 animate-spin text-[#E59A3C]" />
            <p className="text-xs font-medium text-[#E6EAF2]">
              Reading the writer&apos;s narrative arc, mood, and visual imagery…
            </p>
            <p className="text-[11px] text-[#7E879A] max-w-md">
              Carefully placing Emotion, Voice Delivery, Vocal Cue, and Pause notations while keeping every spoken word and existing character tag intact.
            </p>
          </div>
        ) : result ? (
          <>
            {/* Text-safety check (v7): what Apply will — and will not — do */}
            {textCheck && (
              <div
                className={`px-2.5 py-2 rounded-lg border text-[11.5px] leading-snug flex items-start gap-2 ${
                  textCheck.identical
                    ? "border-[#22C55E]/30 bg-[#22C55E]/8 text-[#BBF7D0]"
                    : "border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FECACA]"
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>
                  {textCheck.identical
                    ? `Text check passed: ${textCheck.tagsAdded} tags will be added inline — 0 lines moved, 0 words changed, nothing lost. Your story stays exactly as written; Undo (Ctrl+Z) still restores it.`
                    : `Text check FAILED: this result would change ${textCheck.wordsChanged} words and lose ${textCheck.linesLost} of ${textCheck.lineCount} lines. Apply is disabled — your script is untouched. Press Re-Analyze to try again.`}
                </span>
              </div>
            )}

            {/* Literary Understanding Summary */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <div className="p-2.5 rounded-lg border border-[#222838] bg-[#0D1017] space-y-1">
                <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#F0AD54]">
                  <BookOpen className="w-3 h-3" />
                  <span>Story &amp; Emotional Arc</span>
                </div>
                <p className="text-xs text-[#D8DEE9] leading-relaxed">
                  {result.literaryReading}
                </p>
                {result.storyTheme && (
                  <p className="text-[11px] text-[#8A93A5] pt-0.5">
                    Theme: <span className="text-[#C5CBD6]">{result.storyTheme}</span>
                  </p>
                )}
              </div>

              <div className="p-2.5 rounded-lg border border-[#222838] bg-[#0D1017] space-y-1">
                <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#93C5FD]">
                  <Eye className="w-3 h-3" />
                  <span>Picture the Writer Wants to Share</span>
                </div>
                <p className="text-xs text-[#D8DEE9] leading-relaxed">
                  {result.visualImagery}
                </p>
              </div>
            </div>

            {/* Suggested Notations Breakdown */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#7E879A]">
                  Recommended Notations ({result.suggestions.length})
                </span>
                <span className="text-[10.5px] text-[#8A93A5]">
                  Click &quot;Apply to Script&quot; to insert all notations (Undo supported)
                </span>
              </div>

              {result.suggestions.length === 0 ? (
                <p className="text-xs text-[#8A93A5] py-2">
                  The prose already reads cleanly without requiring additional tags.
                </p>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-1.5">
                  {result.suggestions.map((item, idx) => {
                    const meta =
                      CATEGORY_META[item.category] ?? CATEGORY_META.emotion;
                    const Icon = meta.icon;
                    return (
                      <div
                        key={`${item.tag}-${idx}`}
                        className="px-2.5 py-2 rounded-md border border-[#1E2432] bg-[#0E1119] flex items-start gap-2.5"
                      >
                        <span
                          className={`mt-0.5 px-1.5 py-0.5 rounded border text-[10px] font-mono font-medium inline-flex items-center gap-1 shrink-0 ${meta.colorClass}`}
                        >
                          <Icon className="w-2.5 h-2.5" />
                          <span>{item.tag}</span>
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[11.5px] text-[#E6EAF2] truncate">
                            “{item.excerpt}”
                          </p>
                          <p className="text-[10.5px] text-[#8A93A5] leading-snug mt-0.5">
                            {item.reason}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
