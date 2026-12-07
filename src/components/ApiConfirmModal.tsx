import { AlertTriangle, Cpu, Image as ImageIcon, ShieldCheck, Sparkles, Volume2, X } from "lucide-react";

export type ApiCreditPool = "voice-tts" | "text-ai" | "image-ai";

export interface PendingApiAction {
  title: string;
  description: string;
  creditPool: ApiCreditPool;
  modelName: string;
  estimatedCalls: number;
  callUnit?: string;
  onConfirm: () => void | Promise<void>;
}

interface ApiConfirmModalProps {
  pending: PendingApiAction | null;
  onCancel: () => void;
  onProceed: () => void;
}

export function ApiConfirmModal({
  pending,
  onCancel,
  onProceed,
}: ApiConfirmModalProps) {
  if (!pending) return null;

  const isVoiceTts = pending.creditPool === "voice-tts";
  const isImage = pending.creditPool === "image-ai";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-confirm-title"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4"
    >
      <div
        className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
        onClick={onCancel}
      />

      <div className="relative z-10 w-full max-w-md rounded-xl border border-[#2A3142] bg-[#131722] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#1E2432] bg-[#161B28] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {isVoiceTts ? (
              <AlertTriangle className="w-4 h-4 text-[#F0AD54] shrink-0" />
            ) : isImage ? (
              <ImageIcon className="w-4 h-4 text-[#38BDF8] shrink-0" />
            ) : (
              <ShieldCheck className="w-4 h-4 text-[#4ADE80] shrink-0" />
            )}
            <h2
              id="api-confirm-title"
              className="text-sm font-semibold text-[#F4F5F7] truncate"
            >
              Confirm API Call — {pending.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel API call"
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-[#8A93A5] hover:text-[#F4F5F7] hover:bg-[#222838]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-3.5">
          {/* Credit Pool Clarity Banner */}
          <div
            className={`p-3 rounded-lg border text-xs leading-relaxed ${
              isVoiceTts
                ? "border-[#E59A3C]/45 bg-[#E59A3C]/10 text-[#FDE68A]"
                : isImage
                  ? "border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#BAE6FD]"
                  : "border-[#22C55E]/40 bg-[#22C55E]/10 text-[#BBF7D0]"
            }`}
          >
            {isVoiceTts ? (
              <div className="flex items-start gap-2">
                <Volume2 className="w-4 h-4 text-[#F0AD54] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#F0AD54]">
                    Uses Voice Generation (TTS) Quota
                  </p>
                  <p className="text-[11px] text-[#E6D5B8] mt-0.5">
                    This action will spend approximately{" "}
                    <strong className="font-mono text-[#F4F5F7]">
                      {pending.estimatedCalls}{" "}
                      {pending.callUnit ||
                        (pending.estimatedCalls === 1 ? "TTS call" : "TTS calls")}
                    </strong>{" "}
                    from your voice generation limit.
                  </p>
                </div>
              </div>
            ) : isImage ? (
              <div className="flex items-start gap-2">
                <ImageIcon className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#38BDF8]">
                    Uses Image AI Quota (0 Voice TTS Credits Used)
                  </p>
                  <p className="text-[11px] text-[#C8E4F7] mt-0.5">
                    This will NOT use your voice generation TTS quota. It uses{" "}
                    <strong className="font-mono text-[#F4F5F7]">
                      ~{pending.estimatedCalls}{" "}
                      {pending.callUnit ||
                        (pending.estimatedCalls === 1 ? "image call" : "image calls")}
                    </strong>
                    .
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2">
                <Sparkles className="w-4 h-4 text-[#4ADE80] shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold text-[#4ADE80]">
                    Separate Text AI Quota (0 Voice TTS Credits Used)
                  </p>
                  <p className="text-[11px] text-[#CBEAD5] mt-0.5">
                    This will NOT spend your Voice Generation (TTS) daily quota.
                    It uses{" "}
                    <strong className="font-mono text-[#F4F5F7]">
                      ~{pending.estimatedCalls}{" "}
                      {pending.callUnit ||
                        (pending.estimatedCalls === 1 ? "text call" : "text calls")}
                    </strong>
                    .
                  </p>
                </div>
              </div>
            )}
          </div>

          <p className="text-xs text-[#C5CBD6] leading-relaxed">
            {pending.description}
          </p>

          {/* Exact Model & Call Breakdown */}
          <div className="rounded-lg border border-[#1E2432] bg-[#0D1017] px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 text-[#8A93A5]">
              <Cpu className="w-3.5 h-3.5 text-[#E59A3C]" />
              <span>Model:</span>
              <span className="font-mono text-[#E6EAF2]">
                {pending.modelName}
              </span>
            </span>
            <span className="font-mono font-semibold text-[#F0AD54] tabular-nums shrink-0">
              ~{pending.estimatedCalls} {pending.estimatedCalls === 1 ? "call" : "calls"}
            </span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-4 py-3 border-t border-[#1E2432] bg-[#10131C] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-8 px-3.5 rounded-md border border-[#2A3142] bg-[#161B26] hover:bg-[#1E2433] text-xs font-medium text-[#D0D5DF] transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onProceed}
            className={`h-8 px-4 rounded-md text-xs font-semibold transition-colors ${
              isVoiceTts
                ? "bg-[#E59A3C] hover:bg-[#F0AD54] text-[#0C0E12]"
                : isImage
                  ? "bg-[#38BDF8] hover:bg-[#7DD3FC] text-[#0C0E12]"
                  : "bg-[#4ADE80] hover:bg-[#86EFAC] text-[#0C0E12]"
            }`}
          >
            {isVoiceTts ? "Use Voice Credit & Proceed" : "Proceed"}
          </button>
        </div>
      </div>
    </div>
  );
}
