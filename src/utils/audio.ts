export function base64ToBlobUrl(
  base64: string,
  mimeType = "audio/wav"
): { blobUrl: string; arrayBuffer: ArrayBuffer } {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return {
    blobUrl: URL.createObjectURL(blob),
    arrayBuffer: bytes.buffer,
  };
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return window.btoa(binary);
}

export function extractPeaksFromAudioBuffer(
  decoded: AudioBuffer,
  barCount = 96
): number[] {
  const channelData = decoded.getChannelData(0);
  const blockSize = Math.max(1, Math.floor(channelData.length / barCount));
  const rawPeaks: number[] = [];

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = Math.min(start + blockSize, channelData.length);
    let maxAmp = 0;
    for (let j = start; j < end; j++) {
      const val = Math.abs(channelData[j]);
      if (val > maxAmp) maxAmp = val;
    }
    rawPeaks.push(maxAmp);
  }

  const highest = Math.max(...rawPeaks, 0.01);
  return rawPeaks.map((p) => Math.max(0.06, Math.min(1, p / highest)));
}

export async function decodeAudioBuffer(
  arrayBuffer: ArrayBuffer
): Promise<AudioBuffer> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) {
    throw new Error("Web Audio API is not supported in this browser.");
  }
  const ctx = new AudioCtx();
  try {
    return await ctx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    await ctx.close().catch(() => {});
  }
}

export async function analyzeAudioBufferInfo(
  arrayBuffer: ArrayBuffer,
  barCount = 96
): Promise<{ durationSec: number; peaks: number[]; audioBuffer: AudioBuffer | null }> {
  try {
    const decoded = await decodeAudioBuffer(arrayBuffer);
    return {
      durationSec: decoded.duration,
      peaks: extractPeaksFromAudioBuffer(decoded, barCount),
      audioBuffer: decoded,
    };
  } catch {
    return {
      durationSec: estimateWavDuration(arrayBuffer),
      peaks: new Array(barCount).fill(0.35),
      audioBuffer: null,
    };
  }
}

function estimateWavDuration(arrayBuffer: ArrayBuffer): number {
  const payloadBytes = Math.max(0, arrayBuffer.byteLength - 44);
  return payloadBytes / 48000;
}

export function computePeakNormalizeGainDb(
  audioBuffer: AudioBuffer,
  trimStartSec: number,
  trimEndSec: number
): number {
  const sr = audioBuffer.sampleRate;
  const startIdx = Math.max(0, Math.floor(trimStartSec * sr));
  const endIdx = Math.min(
    audioBuffer.length,
    Math.ceil((trimEndSec > trimStartSec ? trimEndSec : audioBuffer.duration) * sr)
  );
  const channel = audioBuffer.getChannelData(0);
  let maxPeak = 0;
  for (let i = startIdx; i < endIdx; i++) {
    const abs = Math.abs(channel[i]);
    if (abs > maxPeak) maxPeak = abs;
  }
  if (maxPeak < 0.0001) return 0;
  // Normalize peak to -1.0 dBFS (~0.891)
  const targetLinear = 0.89125;
  const gainDb = 20 * Math.log10(targetLinear / maxPeak);
  return Math.round(Math.max(-12, Math.min(12, gainDb)) * 2) / 2;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00.0";
  if (seconds >= 3600) {
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

export function formatDurationHuman(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0s";
  const rounded = Math.round(seconds);
  const hrs = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function sanitizeFileSlug(text: string): string {
  const safe = text
    .toLowerCase()
    .replace(/^bismoytori[-_\s]*/i, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return safe || "audio";
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Keep Blob URL alive 60s so large 30-100 MB MP3/WAV/ZIP files finish handoff to the browser download manager
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Fetches an audio/export URL into memory as a verified Blob and saves it directly
 * to the user's device. Prevents Chrome/iframe from opening an inline media player
 * or downloading an 11 KB HTML/range fragment instead of the real MP3/WAV file.
 */
export async function downloadUrlAsBlob(
  url: string,
  filename: string,
  expectedKind: "mp3" | "wav" | "zip" = "mp3"
): Promise<{ byteLength: number; blob: Blob }> {
  const sep = url.includes("?") ? "&" : "?";
  const downloadUrl = url.startsWith("/api/")
    ? `${url}${sep}download=1&filename=${encodeURIComponent(filename)}`
    : url;

  const res = await fetch(downloadUrl, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const text = await res.text();
      const parsed = JSON.parse(text) as { error?: string };
      if (parsed?.error) detail = parsed.error;
    } catch {
      // Ignore parse error
    }
    throw new Error(`Audio download failed (${detail}).`);
  }

  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  if (
    contentType.includes("text/html") ||
    contentType.includes("application/json")
  ) {
    throw new Error(
      "Server returned a webpage/JSON response instead of audio. Please refresh and retry."
    );
  }

  const rawBlob = await res.blob();
  if (!rawBlob || rawBlob.size < 1024) {
    throw new Error(
      `Downloaded audio file was empty or incomplete (${rawBlob?.size ?? 0} bytes).`
    );
  }

  const forcedMime =
    expectedKind === "mp3"
      ? "audio/mpeg"
      : expectedKind === "wav"
        ? "audio/wav"
        : "application/zip";
  const typedBlob =
    rawBlob.type === forcedMime
      ? rawBlob
      : new Blob([rawBlob], { type: forcedMime });

  triggerBlobDownload(typedBlob, filename);
  return { byteLength: typedBlob.size, blob: typedBlob };
}

/**
 * Fetches an audio URL into a verified Blob without triggering download (for ZIP bundling).
 */
export async function fetchVerifiedAudioBlob(
  url: string,
  expectedKind: "mp3" | "wav" = "mp3"
): Promise<Blob> {
  const sep = url.includes("?") ? "&" : "?";
  const targetUrl = url.startsWith("/api/")
    ? `${url}${sep}download=1`
    : url;

  const res = await fetch(targetUrl, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Could not fetch audio track (HTTP ${res.status}).`);
  }
  const ct = (res.headers.get("content-type") || "").toLowerCase();
  if (ct.includes("text/html") || ct.includes("application/json")) {
    throw new Error("Audio endpoint returned non-audio content.");
  }
  const blob = await res.blob();
  if (!blob || blob.size < 1024) {
    throw new Error(`Audio track is empty (${blob?.size ?? 0} bytes).`);
  }
  const mime = expectedKind === "mp3" ? "audio/mpeg" : "audio/wav";
  return blob.type === mime ? blob : new Blob([blob], { type: mime });
}

export function triggerUrlDownload(url: string, filename: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export function triggerWavDownload(
  audioBase64: string,
  mimeType: string,
  filenameSlug: string
): void {
  const { blobUrl } = base64ToBlobUrl(audioBase64, mimeType);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = `bismoytori-${sanitizeFileSlug(filenameSlug)}.wav`;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}
