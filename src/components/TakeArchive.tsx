import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Download,
  Pause,
  Pencil,
  Play,
  Search,
  Trash2,
  X,
} from "lucide-react";
import type { VoiceTake } from "../types/voice";
import { formatBytes, formatTimecode } from "../utils/audio";

interface TakeArchiveProps {
  takes: VoiceTake[];
  activeTakeId: string | null;
  isPlaying: boolean;
  onSelectTake: (take: VoiceTake, autoPlay?: boolean) => void;
  onLoadIntoEditor: (take: VoiceTake) => void;
  onDownloadTakeMp3: (take: VoiceTake) => void;
  onDownloadTakeWav?: (take: VoiceTake) => void;
  onRenameTake?: (id: string, newTitle: string) => void;
  onDeleteTake: (id: string) => void;
  onQuickRender: () => void;
}

type TakeFilter = "all" | "synthesized" | "edited" | "changer";

export function TakeArchive({
  takes,
  activeTakeId,
  isPlaying,
  onSelectTake,
  onLoadIntoEditor,
  onDownloadTakeMp3,
  onDownloadTakeWav,
  onRenameTake,
  onDeleteTake,
  onQuickRender,
}: TakeArchiveProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<TakeFilter>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");

  const filteredTakes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return takes.filter((t) => {
      if (filter === "synthesized" && t.sourceType !== "synthesized") {
        return false;
      }
      if (filter === "edited" && t.sourceType !== "edited") {
        return false;
      }
      if (
        filter === "changer" &&
        !t.voiceSummary.toLowerCase().includes("re-voice") &&
        !t.voiceSummary.toLowerCase().includes("morph")
      ) {
        return false;
      }
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.scriptPreview.toLowerCase().includes(q) ||
        t.voiceSummary.toLowerCase().includes(q)
      );
    });
  }, [takes, query, filter]);

  const commitRename = (id: string) => {
    const clean = draftTitle.trim();
    if (clean && onRenameTake) {
      onRenameTake(id, clean);
    }
    setEditingId(null);
  };

  return (
    <div id="takes-archive" aria-label="Session take archive" className="px-4 py-3.5 space-y-3">
      {takes.length > 0 && (
        <div className="space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6D7689] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search takes..."
              aria-label="Search takes"
              className="w-full h-8 pl-8 pr-2.5 rounded-md bg-[#0C0E12] border border-[#232836] text-xs text-[#F4F5F7] placeholder:text-[#5E677A] focus:outline-none focus:border-[#E59A3C]"
            />
          </div>

          <div className="grid grid-cols-4 gap-1 p-0.5 rounded-md bg-[#0C0E12] border border-[#202532]">
            {(
              [
                { id: "all", label: `All (${takes.length})` },
                { id: "synthesized", label: "Voice" },
                { id: "edited", label: "Edited" },
                { id: "changer", label: "Changer" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`h-6 rounded text-[10px] font-medium transition-colors whitespace-nowrap ${
                  filter === f.id
                    ? "bg-[#222838] text-[#F0AD54]"
                    : "text-[#8A93A5] hover:text-[#D0D5DF]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {takes.length === 0 ? (
        <div className="py-10 px-3 text-center">
          <p className="text-xs font-semibold text-[#D0D5DF]">
            No voice takes yet
          </p>
          <p className="text-[11px] text-[#8A93A5] mt-1.5 leading-relaxed">
            Generate a Bismoytori voice or save an edited clip to audition,
            compare, and download MP3s or WAVs.
          </p>
          <button
            type="button"
            onClick={onQuickRender}
            className="mt-4 px-3.5 py-2 rounded-lg border border-[#2D3547] bg-[#191E2A] hover:bg-[#222938] text-xs font-medium text-[#F4F5F7] transition-colors"
          >
            Generate First Take
          </button>
        </div>
      ) : filteredTakes.length === 0 ? (
        <p className="py-6 text-center text-xs text-[#8A93A5]">
          No matching takes.
        </p>
      ) : (
        <ul className="divide-y divide-[#1E2330]">
          {filteredTakes.map((take) => {
            const isSelected = take.id === activeTakeId;
            const isThisPlaying = isSelected && isPlaying;
            const isEditing = editingId === take.id;

            return (
              <li
                key={take.id}
                className={`py-2.5 first:pt-0 last:pb-0 transition-colors ${
                  isSelected ? "text-[#F4F5F7]" : "text-[#C5CBD6]"
                }`}
              >
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectTake(take, true)}
                    aria-label={
                      isThisPlaying
                        ? `Pause ${take.title}`
                        : `Play ${take.title}`
                    }
                    className={`mt-0.5 h-8 w-8 rounded-md inline-flex items-center justify-center shrink-0 border transition-colors ${
                      isSelected
                        ? "bg-[#E59A3C] border-[#E59A3C] text-[#0C0E12]"
                        : "bg-[#161A24] border-[#262C3A] text-[#D0D5DF] hover:border-[#3E475C]"
                    }`}
                  >
                    {isThisPlaying ? (
                      <Pause className="w-3 h-3 fill-current" />
                    ) : (
                      <Play className="w-3 h-3 fill-current ml-0.5" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={draftTitle}
                          autoFocus
                          onChange={(e) => setDraftTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") commitRename(take.id);
                            if (e.key === "Escape") setEditingId(null);
                          }}
                          className="flex-1 min-w-0 h-6 px-1.5 rounded bg-[#0C0E12] border border-[#E59A3C] text-xs text-[#F4F5F7] focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => commitRename(take.id)}
                          className="h-6 w-6 rounded bg-[#E59A3C] text-[#0C0E12] inline-flex items-center justify-center"
                          title="Save name"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="h-6 w-6 rounded border border-[#262C3A] text-[#8A93A5] inline-flex items-center justify-center"
                          title="Cancel"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSelectTake(take, false)}
                        className="text-left block w-full group"
                      >
                        <p className="text-xs font-medium text-[#F4F5F7] truncate group-hover:text-[#F0AD54] transition-colors">
                          {take.title || take.scriptPreview}
                        </p>
                        <p className="text-[11px] text-[#8A93A5] mt-0.5 flex items-center gap-1 truncate">
                          <span className="truncate">{take.voiceSummary}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums shrink-0">
                            {formatTimecode(take.durationSec)}
                          </span>
                          {take.byteLength > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums shrink-0 text-[#F0AD54]/85">
                                {formatBytes(take.byteLength)}
                              </span>
                            </>
                          )}
                        </p>
                      </button>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      {onRenameTake && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(take.id);
                            setDraftTitle(take.title || take.scriptPreview);
                          }}
                          title="Rename take"
                          aria-label={`Rename ${take.title}`}
                          className="h-6 w-6 inline-flex items-center justify-center rounded text-[#8A93A5] hover:text-[#F4F5F7] hover:bg-[#1D222F] transition-colors"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onLoadIntoEditor(take)}
                        title="Load into Audio Editor"
                        aria-label={`Load ${take.title} into editor`}
                        className="h-6 w-6 inline-flex items-center justify-center rounded text-[#8A93A5] hover:text-[#F4F5F7] hover:bg-[#1D222F] transition-colors"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                      {onDownloadTakeWav && (
                        <button
                          type="button"
                          onClick={() => onDownloadTakeWav(take)}
                          title="Download WAV"
                          aria-label={`Download ${take.title} as WAV`}
                          className="h-6 px-1 inline-flex items-center justify-center rounded text-[9px] font-mono text-[#8A93A5] hover:text-[#F4F5F7] hover:bg-[#1D222F] transition-colors"
                        >
                          WAV
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDownloadTakeMp3(take)}
                        title="Download MP3"
                        aria-label={`Download ${take.title} as MP3`}
                        className="h-6 w-6 inline-flex items-center justify-center rounded text-[#8A93A5] hover:text-[#F0AD54] hover:bg-[#1D222F] transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteTake(take.id)}
                        title="Delete take"
                        aria-label={`Delete ${take.title}`}
                        className="h-6 w-6 inline-flex items-center justify-center rounded text-[#8A93A5] hover:text-[#F87171] hover:bg-[#1D222F] transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

