import { useEffect, useRef, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Loader2,
  Mic,
  Pause,
  Play,
  Sliders,
  Square,
  Trash2,
  Upload,
  Wand2,
} from "lucide-react";
import type { MatchReport, ReferenceSample } from "../types/voice";
import { uploadLargeAudioFile } from "../utils/api";
import {
  analyzeAudioBufferInfo,
  arrayBufferToBase64,
  formatBytes,
  formatTimecode,
} from "../utils/audio";

interface ReferenceMatcherPanelProps {
  referenceSample: ReferenceSample | null;
  isEditingReference: boolean;
  isAnalyzingReference: boolean;
  isComparingMatch: boolean;
  matchReport: MatchReport | null;
  isMatchStale: boolean;
  hasActiveAudio: boolean;
  onSetReferenceSample: (sample: ReferenceSample | null) => void;
  onEditReferenceAudio: () => void;
  onAnalyzeReference: () => void;
  onCheckMatch: () => void;
  onApplyMatchTips: () => void;
  onError: (message: string) => void;
}

export function ReferenceMatcherPanel({
  referenceSample,
  isEditingReference,
  isAnalyzingReference,
  isComparingMatch,
  matchReport,
  isMatchStale,
  hasActiveAudio,
  onSetReferenceSample,
  onEditReferenceAudio,
  onAnalyzeReference,
  onCheckMatch,
  onApplyMatchTips,
  onError,
}: ReferenceMatcherPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const loadAudioBlobAsReference = async (
    blob: Blob,
    name: string,
    origin: "upload" | "mic"
  ) => {
    if (blob.size > 600 * 1024 * 1024) {
      onError("Audio file must be under 600 MB.");
      return;
    }

    if (blob.size > 8 * 1024 * 1024) {
      setUploadPercent(2);
      try {
        const uploaded = await uploadLargeAudioFile(blob, name, (pct) => {
          setUploadPercent(pct);
        });
        onSetReferenceSample({
          id: `ref-${uploaded.jobId}`,
          name: uploaded.fileName,
          origin,
          audioUrl: uploaded.sourceUrl,
          audioBase64: "",
          mimeType: uploaded.mimeType,
          byteLength: uploaded.byteLength,
          durationSec: uploaded.durationSec,
          peaks: uploaded.peaks,
          profile: null,
          serverJobId: uploaded.jobId,
          serverAssetKind: "source",
        });
      } catch (err: unknown) {
        onError(
          err instanceof Error
            ? `Could not upload audio sample: ${err.message}`
            : "Could not upload the selected audio file."
        );
      } finally {
        setUploadPercent(null);
      }
      return;
    }

    try {
      const arrayBuffer = await blob.arrayBuffer();
      const base64 = arrayBufferToBase64(arrayBuffer);
      const mimeType = blob.type || "audio/wav";
      const blobUrl = URL.createObjectURL(blob);
      const { durationSec, peaks } = await analyzeAudioBufferInfo(
        arrayBuffer,
        96
      );

      onSetReferenceSample({
        id: `ref-${Date.now()}`,
        name,
        origin,
        audioUrl: blobUrl,
        audioBase64: base64,
        mimeType,
        byteLength: blob.size,
        durationSec,
        peaks,
        profile: null,
      });
    } catch (err: unknown) {
      onError(
        err instanceof Error
          ? `Could not load audio sample: ${err.message}`
          : "Could not decode the selected audio file."
      );
    }
  };

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    if (
      !file.type.startsWith("audio/") &&
      !/\.(mp3|wav|m4a|ogg|webm|flac)$/i.test(file.name)
    ) {
      onError("Please select an audio file (MP3, WAV, M4A, WebM, or OGG).");
      return;
    }
    await loadAudioBlobAsReference(file, file.name, "upload");
  };

  const handleStartRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      onError("Microphone recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported(
        "audio/webm;codecs=opus"
      )
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";

      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setIsRecording(false);
        const finalMime = recorder.mimeType || "audio/webm";
        const recordedBlob = new Blob(chunksRef.current, { type: finalMime });
        if (recordedBlob.size > 0) {
          await loadAudioBlobAsReference(
            recordedBlob,
            `Mic Sample (${formatTimecode(recordSeconds)})`,
            "mic"
          );
        }
        setRecordSeconds(0);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      setRecordSeconds(0);

      timerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => {
          if (prev >= 29.9) {
            recorder.stop();
            return 30;
          }
          return prev + 0.1;
        });
      }, 100);
    } catch (err: unknown) {
      onError(
        err instanceof Error
          ? `Microphone access failed: ${err.message}`
          : "Microphone access was denied."
      );
    }
  };

  const handleStopRecording = () => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
  };

  const toggleReferencePreview = () => {
    const el = previewAudioRef.current;
    if (!el || !referenceSample) return;
    if (isPreviewPlaying) {
      el.pause();
      setIsPreviewPlaying(false);
    } else {
      el.currentTime = 0;
      void el
        .play()
        .then(() => setIsPreviewPlaying(true))
        .catch(() => setIsPreviewPlaying(false));
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 80) return "text-[#4ADE80]";
    if (score >= 60) return "text-[#F0AD54]";
    return "text-[#F87171]";
  };

  const getBarColor = (score: number) => {
    if (score >= 80) return "bg-[#22C55E]";
    if (score >= 60) return "bg-[#E59A3C]";
    return "bg-[#EF4444]";
  };

  return (
    <div
      aria-label="Reference voice matcher and similarity check"
      className="px-4 py-4 space-y-4"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.webm,.flac"
        className="hidden"
        onChange={(e) => {
          void handleFileSelected(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {uploadPercent !== null ? (
        <div className="rounded-lg border border-[#252B3B] bg-[#0C0E12] p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-2 text-[#F4F5F7]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E59A3C]" />
              <span>Uploading reference...</span>
            </span>
            <span className="font-mono tabular-nums text-[#F0AD54]">
              {uploadPercent}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[#181C26] overflow-hidden">
            <div
              className="h-full bg-[#E59A3C] transition-all duration-200"
              style={{ width: `${uploadPercent}%` }}
            />
          </div>
        </div>
      ) : !referenceSample ? (
        <div className="space-y-3">
          <p className="text-xs text-[#9AA3B2] leading-relaxed">
            Upload any voice clip or record your mic to auto-match character
            age, 6-band EQ, and pacing—or edit the audio directly.
          </p>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={isRecording}
              onClick={() => fileInputRef.current?.click()}
              className="h-10 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#262C3A] bg-[#161A24] hover:bg-[#1E2433] hover:border-[#3A4358] text-xs font-medium text-[#F4F5F7] disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#E59A3C]" />
              <span>Upload Audio</span>
            </button>

            {isRecording ? (
              <button
                type="button"
                onClick={handleStopRecording}
                className="h-10 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#7F1D1D] bg-[#2D1418] hover:bg-[#3A191F] text-xs font-medium text-[#FCA5A5] transition-colors whitespace-nowrap"
              >
                <Square className="w-3 h-3 fill-current text-[#F87171]" />
                <span className="font-mono tabular-nums">
                  {formatTimecode(recordSeconds)}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartRecording}
                className="h-10 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#262C3A] bg-[#161A24] hover:bg-[#1E2433] hover:border-[#3A4358] text-xs font-medium text-[#F4F5F7] transition-colors whitespace-nowrap"
              >
                <Mic className="w-3.5 h-3.5 text-[#E59A3C]" />
                <span>Record Mic</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <audio
            ref={previewAudioRef}
            src={referenceSample.audioUrl}
            onEnded={() => setIsPreviewPlaying(false)}
          />

          <div className="bg-[#0C0E12] border border-[#202532] rounded-lg p-3 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={toggleReferencePreview}
                  aria-label={
                    isPreviewPlaying
                      ? "Pause reference sample"
                      : "Play reference sample"
                  }
                  className="h-8 w-8 rounded-md border border-[#262C3A] bg-[#161A24] text-[#F4F5F7] hover:border-[#E59A3C]/70 inline-flex items-center justify-center shrink-0 transition-colors"
                >
                  {isPreviewPlaying ? (
                    <Pause className="w-3.5 h-3.5 fill-current" />
                  ) : (
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  )}
                </button>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#F4F5F7] truncate">
                    {referenceSample.name}
                  </p>
                  <p className="text-[11px] text-[#8A93A5] font-mono tabular-nums mt-0.5">
                    {formatTimecode(referenceSample.durationSec)} ·{" "}
                    {formatBytes(referenceSample.byteLength)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Replace audio"
                  aria-label="Replace reference sample"
                  className="h-7 w-7 inline-flex items-center justify-center rounded text-[#8A93A5] hover:text-[#F4F5F7] hover:bg-[#1B202C] transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (previewAudioRef.current) previewAudioRef.current.pause();
                    setIsPreviewPlaying(false);
                    onSetReferenceSample(null);
                  }}
                  title="Remove sample"
                  aria-label="Remove reference sample"
                  className="h-7 w-7 inline-flex items-center justify-center rounded text-[#8A93A5] hover:text-[#F87171] hover:bg-[#1B202C] transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={onEditReferenceAudio}
                className={`h-8 px-2 inline-flex items-center justify-center gap-1.5 rounded-md border text-[11px] font-medium transition-colors whitespace-nowrap ${
                  isEditingReference
                    ? "border-[#E59A3C] bg-[#E59A3C]/16 text-[#F0AD54]"
                    : "border-[#262C3A] bg-[#161A24] text-[#F4F5F7] hover:border-[#3A4256]"
                }`}
              >
                <Sliders className="w-3 h-3 text-[#E59A3C]" />
                <span>{isEditingReference ? "Editing Now" : "Direct Edit"}</span>
              </button>

              <button
                type="button"
                disabled={isAnalyzingReference}
                onClick={onAnalyzeReference}
                className="h-8 px-2 inline-flex items-center justify-center gap-1.5 rounded-md border border-[#262C3A] bg-[#161A24] hover:bg-[#1F2533] text-[11px] font-medium text-[#F4F5F7] disabled:opacity-45 transition-colors whitespace-nowrap"
              >
                {isAnalyzingReference ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin text-[#E59A3C]" />
                    <span>Analyzing...</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-3 h-3 text-[#E59A3C]" />
                    <span>Match Profile</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {referenceSample.profile && (
            <div className="pt-3 border-t border-[#1E2330] space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-[#D0D5DF]">
                  Extracted Profile
                </span>
                <span className="font-mono tabular-nums text-[#F0AD54]">
                  {referenceSample.profile.recommendedVoice} ·{" "}
                  {referenceSample.profile.estimatedAge}y ·{" "}
                  {referenceSample.profile.suggestedSpeed.toFixed(2)}×
                </span>
              </div>
              <p className="text-[11px] text-[#9AA3B2] leading-relaxed">
                {referenceSample.profile.vocalSummary}
              </p>
            </div>
          )}

          {/* Similarity Check */}
          <div className="pt-3 border-t border-[#1E2330] space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#8A93A5]">
                Similarity Match
              </span>
              <button
                type="button"
                disabled={!hasActiveAudio || isComparingMatch}
                onClick={onCheckMatch}
                className="h-7 px-2.5 inline-flex items-center justify-center gap-1.5 rounded-md bg-[#E59A3C] text-[#0C0E12] text-[11px] font-semibold hover:bg-[#F0AD54] disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                {isComparingMatch ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>Scoring...</span>
                  </>
                ) : (
                  <>
                    <Activity className="w-3 h-3" />
                    <span>Check Match</span>
                  </>
                )}
              </button>
            </div>

            {!matchReport ? (
              <p className="text-[11px] text-[#8A93A5] leading-relaxed">
                Generate a take or adjust EQ/speed, then run{" "}
                <span className="text-[#D0D5DF]">Check Match</span> to compare
                against your sample.
              </p>
            ) : (
              <div className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className={`text-2xl font-bold font-mono tabular-nums leading-none ${getScoreColor(
                      matchReport.overallMatchPercent
                    )}`}
                  >
                    {matchReport.overallMatchPercent}%
                  </span>
                  <span className="text-[11px] text-[#8A93A5]">
                    {matchReport.checkedAt}
                    {isMatchStale ? " · Outdated" : ""}
                  </span>
                </div>

                <p className="text-[11px] text-[#C5CBD6] leading-relaxed">
                  {matchReport.summary}
                </p>

                <div className="space-y-2">
                  {[
                    {
                      label: "Timbre",
                      score: matchReport.timbreMatch,
                      note: matchReport.breakdownNotes.timbre,
                    },
                    {
                      label: "Age",
                      score: matchReport.ageMatch,
                      note: matchReport.breakdownNotes.age,
                    },
                    {
                      label: "Pacing",
                      score: matchReport.pacingMatch,
                      note: matchReport.breakdownNotes.pacing,
                    },
                    {
                      label: "Warmth",
                      score: matchReport.toneWarmthMatch,
                      note: matchReport.breakdownNotes.warmth,
                    },
                  ].map((metric) => (
                    <div key={metric.label} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[#D0D5DF]">{metric.label}</span>
                        <span className="font-mono tabular-nums text-[#F4F5F7]">
                          {metric.score}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-[#0C0E12] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${getBarColor(
                            metric.score
                          )}`}
                          style={{ width: `${metric.score}%` }}
                        />
                      </div>
                      <p className="text-[10px] text-[#8A93A5]">{metric.note}</p>
                    </div>
                  ))}
                </div>

                {(matchReport.eqTips.length > 0 ||
                  Math.abs(matchReport.speedAdjustment) >= 0.01) && (
                  <div className="pt-2.5 border-t border-[#1E2330] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#F4F5F7]">
                        EQ &amp; Speed Tips
                      </span>
                      <button
                        type="button"
                        onClick={onApplyMatchTips}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#F0AD54] hover:text-[#F7C278]"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Apply All</span>
                      </button>
                    </div>
                    <ul className="space-y-1 text-[11px] text-[#9AA3B2]">
                      {matchReport.eqTips.map((tip, i) => (
                        <li key={`${tip.bandIndex}-${i}`}>
                          <span className="font-mono tabular-nums text-[#F0AD54]">
                            {tip.deltaDb > 0 ? "+" : ""}
                            {tip.deltaDb.toFixed(1)} dB
                          </span>{" "}
                          {tip.frequencyLabel} — {tip.reason}
                        </li>
                      ))}
                      {matchReport.speedTip && (
                        <li>
                          <span className="font-mono tabular-nums text-[#F0AD54]">
                            {matchReport.speedAdjustment > 0 ? "+" : ""}
                            {matchReport.speedAdjustment.toFixed(2)}×
                          </span>{" "}
                          Speed — {matchReport.speedTip}
                        </li>
                      )}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
