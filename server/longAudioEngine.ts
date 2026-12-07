import { execFile, spawn } from "child_process";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { promisify } from "util";
import type { GoogleGenAI } from "@google/genai";

const execFileAsync = promisify(execFile);

const JOBS_ROOT = path.join(os.tmpdir(), "bismoytori-jobs");
const JOB_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours for full-book & 60-min renders
export const SAVED_RENDERS_ROOT = path.resolve(process.cwd(), "saved_renders");
const MAX_SAVED_RENDERS = 12;

export interface SavedRenderMeta {
  id: string;
  title: string;
  scriptPreview: string;
  voiceSummary: string;
  voiceName: string;
  model: string;
  pronouncerAge: number;
  languageMode?: LanguageMode;
  durationSec: number;
  mp3ByteLength: number;
  wavByteLength?: number;
  peaks?: number[];
  createdAt: string;
  updatedAt: number;
  hasTranscript?: boolean;
}

export type LanguageMode = "bangla" | "bilingual" | "english";
export type BanglaDialect = "dhaka" | "kolkata" | "poetic" | "standard";
export type VoiceChangeMode = "ai-revoice" | "studio-morph";

export interface MasteringPayload {
  playbackSpeed?: number;
  eqBands?: number[];
  eqBypassed?: boolean;
  gainDb?: number;
  fadeInSec?: number;
  fadeOutSec?: number;
  pitchSemitones?: number;
  trimStartSec?: number;
  trimEndSec?: number;
}

export interface CastCharacterInput {
  id?: string;
  name: string;
  banglaName?: string;
  voiceName: string;
  age: number;
  depth: number;
  texture?: string;
  deliveryStyle?: string;
  style: string;
  sampleVocalSummary?: string;
}

export interface DialogueSpeakerInput {
  name: string;
  voiceName: string;
  age?: number;
  depth?: number;
  texture?: string;
  deliveryStyle?: string;
  style: string;
  sampleVocalSummary?: string;
}

export interface DialogueLineInput {
  speaker: string;
  text: string;
}

export type JobStatusState =
  | "uploading"
  | "ready"
  | "queued"
  | "processing"
  | "stitching"
  | "completed"
  | "cancelled"
  | "failed";

export interface JobRecord {
  id: string;
  kind: "upload" | "long-tts" | "voice-change";
  status: JobStatusState;
  phase: string;
  completedSegments: number;
  totalSegments: number;
  percent: number;
  createdAt: number;
  startedAt: number;
  finishedAt?: number;
  dirPath: string;
  sourcePath?: string;
  sourceFileName?: string;
  sourceMimeType?: string;
  sourceByteLength?: number;
  sourceDurationSec?: number;
  sourcePeaks?: number[];
  resultWavPath?: string;
  resultMp3Path?: string;
  resultDurationSec?: number;
  resultByteLength?: number;
  resultMp3ByteLength?: number;
  resultPeaks?: number[];
  transcript: string;
  transcriptPath?: string;
  voiceSummary?: string;
  model?: string;
  pronouncerAge?: number;
  voiceName?: string;
  style?: string;
  languageMode?: LanguageMode;
  title?: string;
  error: string | null;
  cancelled: boolean;
}

const jobs = new Map<string, JobRecord>();

function ensureJobsRoot(): void {
  if (!fs.existsSync(JOBS_ROOT)) {
    fs.mkdirSync(JOBS_ROOT, { recursive: true });
  }
}

export function pruneOldJobs(): void {
  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    const isActive =
      job.status === "uploading" ||
      job.status === "queued" ||
      job.status === "processing" ||
      job.status === "stitching";
    if (!isActive && now - job.createdAt > JOB_TTL_MS) {
      jobs.delete(id);
      fs.rm(job.dirPath, { recursive: true, force: true }, () => {});
    }
  }
}

export function isSafeJobId(id: string): boolean {
  return /^[a-z0-9_-]{8,64}$/i.test(id);
}

export function isSafeExportName(name: string): boolean {
  return /^[a-z0-9._-]{4,120}$/i.test(name) && !name.includes("..");
}

export function getJob(jobId: string): JobRecord | undefined {
  if (!isSafeJobId(jobId)) return undefined;
  return jobs.get(jobId);
}

export function createJobDir(
  kind: JobRecord["kind"],
  initialStatus: JobStatusState,
  phase: string
): JobRecord {
  ensureJobsRoot();
  pruneOldJobs();
  const id = `job_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
  const dirPath = path.join(JOBS_ROOT, id);
  fs.mkdirSync(dirPath, { recursive: true });

  const now = Date.now();
  const record: JobRecord = {
    id,
    kind,
    status: initialStatus,
    phase,
    completedSegments: 0,
    totalSegments: 0,
    percent: 0,
    createdAt: now,
    startedAt: now,
    dirPath,
    transcript: "",
    error: null,
    cancelled: false,
  };
  jobs.set(id, record);
  return record;
}

export function serializeJobStatus(job: JobRecord) {
  const now = job.finishedAt ?? Date.now();
  const elapsedSec = Math.max(0, (now - job.startedAt) / 1000);
  let etaSec: number | null = null;
  if (
    (job.status === "processing" || job.status === "stitching") &&
    job.completedSegments > 0 &&
    job.totalSegments > job.completedSegments
  ) {
    const secPerSeg = elapsedSec / job.completedSegments;
    etaSec = Math.max(1, Math.round(secPerSeg * (job.totalSegments - job.completedSegments)));
  }

  return {
    jobId: job.id,
    kind: job.kind,
    status: job.status,
    phase: job.phase,
    completedSegments: job.completedSegments,
    totalSegments: job.totalSegments,
    percent: Math.max(0, Math.min(100, Math.round(job.percent))),
    elapsedSec: Math.round(elapsedSec),
    etaSec,
    sourceFileName: job.sourceFileName,
    sourceDurationSec: job.sourceDurationSec,
    sourceByteLength: job.sourceByteLength,
    sourcePeaks: job.sourcePeaks,
    sourceUrl: job.sourcePath ? `/api/voice/jobs/${job.id}/source` : undefined,
    resultDurationSec: job.resultDurationSec,
    resultByteLength: job.resultByteLength,
    resultMp3ByteLength: job.resultMp3ByteLength,
    resultPeaks: job.resultPeaks,
    resultWavUrl: job.resultWavPath
      ? `/api/voice/jobs/${job.id}/result.wav`
      : undefined,
    resultMp3Url: job.resultMp3Path
      ? `/api/voice/jobs/${job.id}/result.mp3`
      : undefined,
    transcript:
      job.transcript.length > 4000
        ? `${job.transcript.slice(0, 4000)}\n… [Full manuscript transcript ready to download]`
        : job.transcript,
    transcriptUrl: job.transcriptPath
      ? `/api/voice/jobs/${job.id}/transcript.txt`
      : undefined,
    voiceSummary: job.voiceSummary,
    model: job.model,
    pronouncerAge: job.pronouncerAge,
    voiceName: job.voiceName,
    style: job.style,
    languageMode: job.languageMode,
    title: job.title,
    error: job.error,
  };
}

export function cancelJob(jobId: string): boolean {
  const job = getJob(jobId);
  if (!job) return false;
  job.cancelled = true;
  if (
    job.status === "queued" ||
    job.status === "processing" ||
    job.status === "stitching"
  ) {
    job.status = "cancelled";
    job.phase = "Cancelled by user";
    job.finishedAt = Date.now();
  }
  return true;
}

export async function probeAudioFile(filePath: string): Promise<{
  durationSec: number;
  sampleRate: number;
  channels: number;
}> {
  const { stdout } = await execFileAsync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "format=duration:stream=sample_rate,channels",
      "-of",
      "json",
      filePath,
    ],
    { maxBuffer: 4 * 1024 * 1024 }
  );

  const parsed = JSON.parse(stdout || "{}") as {
    format?: { duration?: string };
    streams?: Array<{ sample_rate?: string; channels?: number }>;
  };

  const durationSec = Math.max(
    0.1,
    Number(parsed.format?.duration) || 0.1
  );
  const audioStream = parsed.streams?.find((s) => Number(s.sample_rate) > 0);
  const sampleRate = Math.max(8000, Number(audioStream?.sample_rate) || 24000);
  const channels = Math.max(1, Number(audioStream?.channels) || 1);

  return { durationSec, sampleRate, channels };
}

/**
 * Extracts normalized waveform peaks for any duration audio (even 60+ minutes)
 * by downsampling to 100 Hz mono float PCM in a fast streaming pass.
 */
export async function extractWaveformPeaks(
  filePath: string,
  barCount = 96
): Promise<number[]> {
  return new Promise((resolve) => {
    const proc = spawn("ffmpeg", [
      "-v",
      "error",
      "-i",
      filePath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "100",
      "-f",
      "f32le",
      "pipe:1",
    ]);

    const chunks: Buffer[] = [];
    proc.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    proc.on("error", () => {
      resolve(new Array(barCount).fill(0.35));
    });
    proc.on("close", () => {
      const buf = Buffer.concat(chunks);
      const totalFloats = Math.floor(buf.byteLength / 4);
      if (totalFloats < barCount) {
        resolve(new Array(barCount).fill(0.35));
        return;
      }

      const floats = new Float32Array(
        buf.buffer,
        buf.byteOffset,
        totalFloats
      );
      const blockSize = Math.max(1, Math.floor(totalFloats / barCount));
      const rawPeaks: number[] = [];

      for (let i = 0; i < barCount; i++) {
        const start = i * blockSize;
        const end = Math.min(start + blockSize, totalFloats);
        let maxAmp = 0;
        for (let j = start; j < end; j++) {
          const val = Math.abs(floats[j]);
          if (val > maxAmp) maxAmp = val;
        }
        rawPeaks.push(maxAmp);
      }

      const highest = Math.max(...rawPeaks, 0.01);
      resolve(rawPeaks.map((p) => Math.max(0.06, Math.min(1, p / highest))));
    });
  });
}

/**
 * Extracts a compact 16 kHz mono WAV excerpt (<= maxSec) from a long audio file
 * for fast Gemini multimodal profile analysis or similarity comparison.
 */
export async function extractRepresentativeExcerptBase64(
  filePath: string,
  maxSec = 22
): Promise<{ base64: string; mimeType: string }> {
  const outPath = path.join(
    path.dirname(filePath),
    `excerpt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.wav`
  );
  try {
    await execFileAsync(
      "ffmpeg",
      [
        "-v",
        "error",
        "-y",
        "-i",
        filePath,
        "-vn",
        "-af",
        "silenceremove=start_periods=1:start_silence=0.25:start_threshold=-42dB",
        "-t",
        String(maxSec),
        "-ac",
        "1",
        "-ar",
        "16000",
        "-c:a",
        "pcm_s16le",
        outPath,
      ],
      { maxBuffer: 4 * 1024 * 1024 }
    );

    let finalPath = outPath;
    const stats = fs.existsSync(outPath) ? fs.statSync(outPath) : null;
    if (!stats || stats.size < 2000) {
      // Fallback without silence removal if entire clip is quiet
      await execFileAsync(
        "ffmpeg",
        [
          "-v",
          "error",
          "-y",
          "-i",
          filePath,
          "-vn",
          "-t",
          String(maxSec),
          "-ac",
          "1",
          "-ar",
          "16000",
          "-c:a",
          "pcm_s16le",
          outPath,
        ],
        { maxBuffer: 4 * 1024 * 1024 }
      );
      finalPath = outPath;
    }

    const bytes = fs.readFileSync(finalPath);
    return {
      base64: bytes.toString("base64"),
      mimeType: "audio/wav",
    };
  } finally {
    fs.rm(outPath, { force: true }, () => {});
  }
}

/**
 * Builds an ffmpeg atempo filter chain supporting any positive factor (0.25x to 4.0x).
 */
function buildAtempoChain(targetTempo: number): string[] {
  const filters: string[] = [];
  let remaining = Math.max(0.25, Math.min(4.0, targetTempo));
  while (remaining > 2.0) {
    filters.push("atempo=2.0");
    remaining /= 2.0;
  }
  while (remaining < 0.5) {
    filters.push("atempo=0.5");
    remaining /= 0.5;
  }
  if (Math.abs(remaining - 1.0) > 0.002) {
    filters.push(`atempo=${remaining.toFixed(4)}`);
  }
  return filters;
}

const EQ_FFMPEG_BANDS = [
  { freq: 60, type: "lowshelf", q: 0.7 },
  { freq: 160, type: "peaking", q: 1.0 },
  { freq: 400, type: "peaking", q: 1.1 },
  { freq: 1200, type: "peaking", q: 1.0 },
  { freq: 4000, type: "peaking", q: 1.1 },
  { freq: 10000, type: "highshelf", q: 0.7 },
] as const;

export function buildFfmpegMasteringFilter(
  settings: MasteringPayload | undefined,
  sampleRate: number,
  totalDurationSec: number,
  extraPitchSemitones = 0,
  extraEqDeltas?: number[]
): string {
  const filters: string[] = [];
  const trimStart = Math.max(0, Number(settings?.trimStartSec) || 0);
  const rawTrimEnd = Number(settings?.trimEndSec) || 0;
  const trimEnd =
    rawTrimEnd > trimStart + 0.05 && rawTrimEnd < totalDurationSec - 0.05
      ? Math.min(totalDurationSec, rawTrimEnd)
      : totalDurationSec;

  if (trimStart > 0.02 || trimEnd < totalDurationSec - 0.05) {
    filters.push(
      `atrim=start=${trimStart.toFixed(3)}:end=${trimEnd.toFixed(3)}`,
      "asetpts=PTS-STARTPTS"
    );
  }

  const trimmedDuration = Math.max(0.1, trimEnd - trimStart);
  const speed = Math.max(
    0.5,
    Math.min(2.0, Number(settings?.playbackSpeed) || 1.0)
  );
  const totalPitch = Math.max(
    -10,
    Math.min(10, (Number(settings?.pitchSemitones) || 0) + extraPitchSemitones)
  );

  if (Math.abs(totalPitch) > 0.05) {
    const pitchRatio = Math.pow(2, totalPitch / 12);
    const shiftedRate = Math.max(8000, Math.round(sampleRate * pitchRatio));
    filters.push(`asetrate=${shiftedRate}`, `aresample=${sampleRate}`);
    filters.push(...buildAtempoChain(speed / pitchRatio));
  } else if (Math.abs(speed - 1.0) > 0.002) {
    filters.push(...buildAtempoChain(speed));
  }

  const outDuration = Math.max(0.1, trimmedDuration / speed);
  const eqBypassed = Boolean(settings?.eqBypassed);
  const userEq = Array.isArray(settings?.eqBands) ? settings.eqBands : [0, 0, 0, 0, 0, 0];

  for (let i = 0; i < EQ_FFMPEG_BANDS.length; i++) {
    const band = EQ_FFMPEG_BANDS[i];
    const baseDb = eqBypassed ? 0 : Number(userEq[i]) || 0;
    const extraDb = extraEqDeltas ? Number(extraEqDeltas[i]) || 0 : 0;
    const db = Math.max(-12, Math.min(12, baseDb + extraDb));
    if (Math.abs(db) < 0.05) continue;

    if (band.type === "lowshelf") {
      filters.push(`lowshelf=f=${band.freq}:g=${db.toFixed(2)}:t=q:w=${band.q}`);
    } else if (band.type === "highshelf") {
      filters.push(`highshelf=f=${band.freq}:g=${db.toFixed(2)}:t=q:w=${band.q}`);
    } else {
      filters.push(
        `equalizer=f=${band.freq}:t=q:w=${band.q}:g=${db.toFixed(2)}`
      );
    }
  }

  const gainDb = Math.max(-12, Math.min(12, Number(settings?.gainDb) || 0));
  if (Math.abs(gainDb) > 0.05) {
    filters.push(`volume=${gainDb.toFixed(2)}dB`);
  }

  const fadeIn = Math.min(
    Math.max(0, Number(settings?.fadeInSec) || 0),
    outDuration * 0.45
  );
  const fadeOut = Math.min(
    Math.max(0, Number(settings?.fadeOutSec) || 0),
    outDuration * 0.45
  );

  if (fadeIn > 0.02) {
    filters.push(`afade=t=in:st=0:d=${fadeIn.toFixed(3)}`);
  }
  if (fadeOut > 0.02) {
    const fadeStart = Math.max(0, outDuration - fadeOut);
    filters.push(
      `afade=t=out:st=${fadeStart.toFixed(3)}:d=${fadeOut.toFixed(3)}`
    );
  }

  filters.push("alimiter=limit=0.95");
  return filters.join(",");
}

export async function renderMasteredAudioFile(
  inputPath: string,
  outputPath: string,
  settings: MasteringPayload | undefined,
  format: "mp3" | "wav",
  extraPitchSemitones = 0,
  extraEqDeltas?: number[]
): Promise<{ byteLength: number; durationSec: number }> {
  const probe = await probeAudioFile(inputPath);
  const af = buildFfmpegMasteringFilter(
    settings,
    probe.sampleRate,
    probe.durationSec,
    extraPitchSemitones,
    extraEqDeltas
  );

  const args = [
    "-v",
    "error",
    "-y",
    "-i",
    inputPath,
    "-vn",
    "-af",
    af,
    "-ac",
    "1",
  ];

  if (format === "mp3") {
    args.push("-ar", "44100", "-c:a", "libmp3lame", "-b:a", "192k", outputPath);
  } else {
    args.push("-ar", "24000", "-c:a", "pcm_s16le", outputPath);
  }

  await execFileAsync("ffmpeg", args, { maxBuffer: 8 * 1024 * 1024 });
  const stat = fs.statSync(outputPath);
  const outProbe = await probeAudioFile(outputPath);
  return {
    byteLength: stat.size,
    durationSec: outProbe.durationSec,
  };
}

const XML_EMOTION_BLOCK_REGEX =
  /<(Narrator|Nostalgic|Suspense|Whisper|Melancholy|Warm_Joy|Sarcastic|Urgent|Furious|Awe)>([\s\S]*?)<\/\1>/gi;

function splitPlainScriptIntoChunks(
  rawText: string,
  maxChars = 1100
): string[] {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const paragraphs = normalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  const flushCurrent = () => {
    const trimmed = current.trim();
    if (trimmed) chunks.push(trimmed);
    current = "";
  };

  const chapterHeadingPattern =
    /^(অধ্যায়|পরিচ্ছেদ|পর্ব|ভূমিকা|উপসংহার|প্রথম|দ্বিতীয়|তৃতীয়|chapter\s+\d+|part\s+\d+)/i;

  for (const para of paragraphs) {
    const startsNewChapter = chapterHeadingPattern.test(para);
    if (
      !startsNewChapter &&
      current &&
      current.length + para.length + 2 <= maxChars
    ) {
      current = `${current}\n\n${para}`;
      continue;
    }

    if (para.length <= maxChars) {
      flushCurrent();
      current = para;
      continue;
    }

    // Split long paragraph on Bangla (।) and English sentence endings
    flushCurrent();
    const sentences = para
      .split(/(?<=[।.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    for (const sentence of sentences) {
      if (sentence.length <= maxChars) {
        if (!current) {
          current = sentence;
        } else if (current.length + sentence.length + 1 <= maxChars) {
          current = `${current} ${sentence}`;
        } else {
          flushCurrent();
          current = sentence;
        }
      } else {
        // Hard-wrap very long punctuation-free spans by words
        flushCurrent();
        const words = sentence.split(/\s+/);
        let line = "";
        for (const word of words) {
          if (!line) {
            line = word;
          } else if (line.length + word.length + 1 <= maxChars) {
            line = `${line} ${word}`;
          } else {
            chunks.push(line.trim());
            line = word;
          }
        }
        if (line.trim()) current = line.trim();
      }
    }
    flushCurrent();
  }

  flushCurrent();
  return chunks;
}

function escapeRegexChars(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Splits a script containing <Emotion_Name>...</Emotion_Name> XML tags without slicing inside tags.
 */
function splitEmotionAwareScript(rawText: string, maxChars = 1100): string[] {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  XML_EMOTION_BLOCK_REGEX.lastIndex = 0;
  if (!XML_EMOTION_BLOCK_REGEX.test(normalized)) {
    return splitPlainScriptIntoChunks(normalized, maxChars);
  }

  XML_EMOTION_BLOCK_REGEX.lastIndex = 0;
  const units: string[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = XML_EMOTION_BLOCK_REGEX.exec(normalized)) !== null) {
    const before = normalized.slice(lastIndex, match.index).trim();
    if (before) {
      units.push(...splitPlainScriptIntoChunks(before, maxChars));
    }

    const fullBlock = match[0].trim();
    const tagName = match[1];
    const innerText = match[2].trim();
    const tagOverhead = tagName.length * 2 + 5;

    if (fullBlock.length <= maxChars) {
      units.push(fullBlock);
    } else if (innerText) {
      const innerMax = Math.max(200, maxChars - tagOverhead);
      const innerChunks = splitPlainScriptIntoChunks(innerText, innerMax);
      for (const piece of innerChunks) {
        units.push(`<${tagName}>${piece}</${tagName}>`);
      }
    }
    lastIndex = match.index + match[0].length;
  }

  const tail = normalized.slice(lastIndex).trim();
  if (tail) {
    units.push(...splitPlainScriptIntoChunks(tail, maxChars));
  }

  const packed: string[] = [];
  let current = "";
  for (const unit of units) {
    if (!current) {
      current = unit;
    } else if (current.length + unit.length + 1 <= maxChars) {
      current = `${current}\n${unit}`;
    } else {
      packed.push(current.trim());
      current = unit;
    }
  }
  if (current.trim()) {
    packed.push(current.trim());
  }
  return packed;
}

export const MAX_ECONOMY_WORDS = 800;

export function countSpokenWords(text: string): number {
  const cleaned = text
    .replace(/<\/?[^<>\n]{1,48}>/g, " ")
    .replace(/\[[^\[\]\n]{1,48}\]/g, " ")
    .replace(/\|[a-z]+\|/gi, " ")
    .trim();
  return cleaned ? cleaned.split(/\s+/).length : 0;
}

/**
 * Splits a block of text into Max Economy chunks targeting ~800 spoken words each,
 * picking the nearest natural boundary around targetWords in strict priority:
 * 1) Line / paragraph end (\n)
 * 2) Sentence end (। . ? !)
 * 3) Comma, hyphen/dash, ellipsis, or <pause:...> beat
 * 4) Nearest whitespace boundary
 */
function splitBlockByWordLimit(rawText: string, maxWords = MAX_ECONOMY_WORDS): string[] {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  if (countSpokenWords(normalized) <= maxWords) return [normalized];

  // Tokenize into tags (<...>, [...], |...|), whitespace/newlines, and spoken words
  const tokenRegex = /(<\/?[^<>\n]{1,48}>|\[[^\[\]\n]{1,48}\]|\|[a-z]+\||\r?\n|[ \t]+|[^\s<>\[\]|]+)/gi;
  const tokens: Array<{
    text: string;
    isTag: boolean;
    isPauseTag: boolean;
    isWord: boolean;
    isNewline: boolean;
    cumWords: number;
  }> = [];

  let cumWords = 0;
  let m: RegExpExecArray | null;
  while ((m = tokenRegex.exec(normalized)) !== null) {
    const t = m[0];
    const isTag =
      (t.startsWith("<") && t.endsWith(">")) ||
      (t.startsWith("[") && t.endsWith("]")) ||
      (t.startsWith("|") && t.endsWith("|"));
    const isPauseTag = isTag && /^<(?:pause|break|silence)\b/i.test(t);
    const isNewline = /^\r?\n$/.test(t);
    const isSpace = /^[ \t]+$/.test(t);
    const isWord = !isTag && !isNewline && !isSpace && /[\p{L}\p{N}\u0980-\u09FF]/u.test(t);
    if (isWord) cumWords += 1;
    tokens.push({
      text: t,
      isTag,
      isPauseTag,
      isWord,
      isNewline,
      cumWords,
    });
  }

  const chunks: string[] = [];
  let startIdx = 0;
  let wordsConsumed = 0;

  while (startIdx < tokens.length) {
    const remainingWords = cumWords - wordsConsumed;
    if (remainingWords <= maxWords) {
      const rest = tokens
        .slice(startIdx)
        .map((tk) => tk.text)
        .join("")
        .trim();
      if (rest) chunks.push(rest);
      break;
    }

    const targetWords = wordsConsumed + maxWords;
    // Search window around 800 words: [target - 140 .. target + 45] so we snap cleanly to nearest line/sentence/pause
    const minWindow = wordsConsumed + Math.max(200, maxWords - 140);
    const maxWindow = Math.min(cumWords, targetWords + 45);

    let bestLineIdx = -1;
    let bestLineDist = Infinity;
    let bestSentenceIdx = -1;
    let bestSentenceDist = Infinity;
    let bestPauseIdx = -1;
    let bestPauseDist = Infinity;
    let fallbackIdx = -1;

    for (let i = startIdx; i < tokens.length; i++) {
      const tk = tokens[i];
      if (tk.cumWords > maxWindow) break;

      if (tk.cumWords >= targetWords && fallbackIdx === -1) {
        fallbackIdx = i;
      }

      if (tk.cumWords < minWindow) continue;
      const dist = Math.abs(tk.cumWords - targetWords);

      // Avoid cutting right after an opening XML tag like <Suspense>
      const isOpeningTag =
        tk.isTag && tk.text.startsWith("<") && !tk.text.startsWith("</") && !tk.isPauseTag;
      if (isOpeningTag) continue;

      if (tk.isNewline) {
        if (dist < bestLineDist) {
          bestLineDist = dist;
          bestLineIdx = i;
        }
      } else if (tk.isWord && /[।.!?]["'”’)]*$/.test(tk.text)) {
        if (dist < bestSentenceDist) {
          bestSentenceDist = dist;
          bestSentenceIdx = i;
        }
      } else if (
        tk.isPauseTag ||
        (tk.isWord && /(?:,|;|—|–|-|\.\.\.|…)$/.test(tk.text))
      ) {
        if (dist < bestPauseDist) {
          bestPauseDist = dist;
          bestPauseIdx = i;
        }
      }
    }

    // Priority: nearest line break -> nearest sentence end -> nearest comma/dash/ellipsis/pause -> exact 800th word
    let splitIdx =
      bestLineIdx !== -1
        ? bestLineIdx
        : bestSentenceIdx !== -1
          ? bestSentenceIdx
          : bestPauseIdx !== -1
            ? bestPauseIdx
            : fallbackIdx !== -1
              ? fallbackIdx
              : tokens.length - 1;

    // Include any immediately trailing closing tag (e.g. </Suspense>) so we don't strand it on the next chunk
    while (
      splitIdx + 1 < tokens.length &&
      tokens[splitIdx + 1].isTag &&
      tokens[splitIdx + 1].text.startsWith("</")
    ) {
      splitIdx += 1;
    }

    const piece = tokens
      .slice(startIdx, splitIdx + 1)
      .map((tk) => tk.text)
      .join("")
      .trim();
    if (piece) {
      chunks.push(piece);
    }

    wordsConsumed = tokens[splitIdx].cumWords;
    startIdx = splitIdx + 1;
    // Skip leading whitespace/newlines for next chunk
    while (
      startIdx < tokens.length &&
      (tokens[startIdx].isNewline || /^[ \t]+$/.test(tokens[startIdx].text))
    ) {
      startIdx += 1;
    }
  }

  return chunks;
}

/**
 * Max Economy 800-Word Script Chunker:
 * Splits arbitrarily long scripts cleanly at ~800 spoken words per call (snapping to the
 * nearest line break, sentence end, comma, dash, ellipsis, or pause) while preserving
 * active <Character> tags across boundaries.
 */
export function splitScriptByWordLimit(
  rawText: string,
  maxWords = MAX_ECONOMY_WORDS,
  castNames?: string[]
): string[] {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  if (countSpokenWords(normalized) <= maxWords) return [normalized];

  const validNames = (castNames || [])
    .map((n) => n.trim())
    .filter((n) => n.length >= 1)
    .sort((a, b) => b.length - a.length);

  if (validNames.length === 0) {
    return splitBlockByWordLimit(normalized, maxWords);
  }

  const nameAlts = validNames
    .map((n) => escapeRegexChars(n).replace(/\\ /g, "[\\s_]+"))
    .join("|");
  const charTagRegex = new RegExp(
    `<(/?)(${nameAlts})>|\\[(${nameAlts})\\]`,
    "gi"
  );

  charTagRegex.lastIndex = 0;
  if (!charTagRegex.test(normalized)) {
    return splitBlockByWordLimit(normalized, maxWords);
  }

  charTagRegex.lastIndex = 0;
  const turns: Array<{ charTag: string | null; content: string }> = [];
  let activeChar: string | null = null;
  let cursor = 0;
  let m: RegExpExecArray | null;

  while ((m = charTagRegex.exec(normalized)) !== null) {
    const span = normalized.slice(cursor, m.index).trim();
    if (span) {
      turns.push({ charTag: activeChar, content: span });
    }
    const isClosing = m[1] === "/";
    const tagLabel = (m[2] || m[3] || "").trim();
    if (isClosing) {
      activeChar = null;
    } else if (tagLabel) {
      activeChar = tagLabel;
    }
    cursor = m.index + m[0].length;
  }

  const tail = normalized.slice(cursor).trim();
  if (tail) {
    turns.push({ charTag: activeChar, content: tail });
  }

  const units: Array<{ text: string; words: number }> = [];
  for (const turn of turns) {
    const subChunks = splitBlockByWordLimit(turn.content, maxWords);
    for (const piece of subChunks) {
      const wrapped = turn.charTag
        ? `<${turn.charTag}>${piece}</${turn.charTag}>`
        : piece;
      units.push({ text: wrapped, words: countSpokenWords(piece) });
    }
  }

  const packed: string[] = [];
  let current = "";
  let currentWords = 0;
  for (const unit of units) {
    if (!current) {
      current = unit.text;
      currentWords = unit.words;
    } else if (currentWords + unit.words <= maxWords) {
      current = `${current}\n${unit.text}`;
      currentWords += unit.words;
    } else {
      packed.push(current.trim());
      current = unit.text;
      currentWords = unit.words;
    }
  }
  if (current.trim()) {
    packed.push(current.trim());
  }
  return packed;
}

/**
 * Character-based chunker (kept for Banglish transliteration helper).
 */
export function splitScriptIntoChunks(
  rawText: string,
  maxChars = 3000,
  castNames?: string[]
): string[] {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const validNames = (castNames || [])
    .map((n) => n.trim())
    .filter((n) => n.length >= 1)
    .sort((a, b) => b.length - a.length);

  if (validNames.length === 0) {
    return splitEmotionAwareScript(normalized, maxChars);
  }

  const nameAlts = validNames
    .map((n) => escapeRegexChars(n).replace(/\\ /g, "[\\s_]+"))
    .join("|");
  const charTagRegex = new RegExp(
    `<(/?)(${nameAlts})>|\\[(${nameAlts})\\]`,
    "gi"
  );

  charTagRegex.lastIndex = 0;
  if (!charTagRegex.test(normalized)) {
    return splitEmotionAwareScript(normalized, maxChars);
  }

  charTagRegex.lastIndex = 0;
  const turns: Array<{ charTag: string | null; content: string }> = [];
  let activeChar: string | null = null;
  let cursor = 0;
  let m: RegExpExecArray | null;

  while ((m = charTagRegex.exec(normalized)) !== null) {
    const span = normalized.slice(cursor, m.index).trim();
    if (span) {
      turns.push({ charTag: activeChar, content: span });
    }
    const isClosing = m[1] === "/";
    const tagLabel = (m[2] || m[3] || "").trim();
    if (isClosing) {
      activeChar = null;
    } else if (tagLabel) {
      activeChar = tagLabel;
    }
    cursor = m.index + m[0].length;
  }

  const tail = normalized.slice(cursor).trim();
  if (tail) {
    turns.push({ charTag: activeChar, content: tail });
  }

  const units: string[] = [];
  for (const turn of turns) {
    if (!turn.charTag) {
      units.push(...splitEmotionAwareScript(turn.content, maxChars));
    } else {
      const overhead = turn.charTag.length * 2 + 5;
      const innerMax = Math.max(220, maxChars - overhead);
      const subChunks = splitEmotionAwareScript(turn.content, innerMax);
      for (const piece of subChunks) {
        units.push(`<${turn.charTag}>${piece}</${turn.charTag}>`);
      }
    }
  }

  const packed: string[] = [];
  let current = "";
  for (const unit of units) {
    if (!current) {
      current = unit;
    } else if (current.length + unit.length + 1 <= maxChars) {
      current = `${current}\n${unit}`;
    } else {
      packed.push(current.trim());
      current = unit;
    }
  }
  if (current.trim()) {
    packed.push(current.trim());
  }
  return packed;
}

/**
 * Max Economy Dialogue Batcher: packs dialogue lines up to ~800 spoken words per batch
 * (no arbitrary 10-line split cap!) so 2-speaker alternating conversations stay in 1 API call.
 */
export function splitDialogueIntoChunks(
  lines: DialogueLineInput[],
  maxWords = MAX_ECONOMY_WORDS
): DialogueLineInput[][] {
  const batches: DialogueLineInput[][] = [];
  let current: DialogueLineInput[] = [];
  let currentWords = 0;

  for (const line of lines) {
    const lineWords = Math.max(1, countSpokenWords(line.text));
    if (current.length > 0 && currentWords + lineWords > maxWords) {
      batches.push(current);
      current = [];
      currentWords = 0;
    }

    if (lineWords > maxWords) {
      if (current.length > 0) {
        batches.push(current);
        current = [];
        currentWords = 0;
      }
      const pieces = splitBlockByWordLimit(line.text, maxWords);
      for (const piece of pieces) {
        batches.push([{ speaker: line.speaker, text: piece }]);
      }
      continue;
    }

    current.push(line);
    currentWords += lineWords;
  }

  if (current.length > 0) {
    batches.push(current);
  }
  return batches;
}

/**
 * Detects natural silences across a long audio file and splits it into clean
 * ~45-second 16 kHz mono WAV segments without slicing mid-word.
 */
async function splitLongAudioOnSilences(
  inputPath: string,
  segmentsDir: string,
  totalDurationSec: number,
  targetSec = 45,
  minSec = 28,
  maxSec = 58
): Promise<Array<{ index: number; startSec: number; durationSec: number; filePath: string }>> {
  fs.mkdirSync(segmentsDir, { recursive: true });

  // For short audio (< 60s), keep as a single segment
  if (totalDurationSec <= maxSec) {
    const segPath = path.join(segmentsDir, "src_0000.wav");
    await execFileAsync("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-i",
      inputPath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-c:a",
      "pcm_s16le",
      segPath,
    ]);
    return [
      {
        index: 0,
        startSec: 0,
        durationSec: totalDurationSec,
        filePath: segPath,
      },
    ];
  }

  // Detect silence midpoints with ffmpeg silencedetect
  const silencePoints: number[] = [];
  try {
    const { stderr } = await execFileAsync(
      "ffmpeg",
      [
        "-i",
        inputPath,
        "-vn",
        "-af",
        "silencedetect=noise=-34dB:d=0.4",
        "-f",
        "null",
        "-",
      ],
      { maxBuffer: 16 * 1024 * 1024 }
    );
    const regex = /silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(stderr)) !== null) {
      const end = Number(match[1]);
      const dur = Number(match[2]);
      if (Number.isFinite(end) && Number.isFinite(dur)) {
        const midpoint = Math.max(0, end - dur / 2);
        silencePoints.push(midpoint);
      }
    }
  } catch {
    // Fall back to regular intervals if silencedetect fails
  }

  // Plan split boundaries
  const boundaries: number[] = [0];
  let cursor = 0;
  while (cursor + maxSec < totalDurationSec) {
    const ideal = cursor + targetSec;
    const minBound = cursor + minSec;
    const maxBound = cursor + maxSec;

    let bestCut = ideal;
    let bestDist = Infinity;
    for (const sp of silencePoints) {
      if (sp >= minBound && sp <= maxBound) {
        const dist = Math.abs(sp - ideal);
        if (dist < bestDist) {
          bestDist = dist;
          bestCut = sp;
        }
      }
    }
    boundaries.push(bestCut);
    cursor = bestCut;
  }
  boundaries.push(totalDurationSec);

  const segments: Array<{
    index: number;
    startSec: number;
    durationSec: number;
    filePath: string;
  }> = [];

  for (let i = 0; i < boundaries.length - 1; i++) {
    const startSec = boundaries[i];
    const endSec = boundaries[i + 1];
    const durationSec = Math.max(0.2, endSec - startSec);
    const segPath = path.join(
      segmentsDir,
      `src_${String(i).padStart(4, "0")}.wav`
    );

    await execFileAsync("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-ss",
      startSec.toFixed(3),
      "-t",
      durationSec.toFixed(3),
      "-i",
      inputPath,
      "-vn",
      "-ac",
      "1",
      "-ar",
      "16000",
      "-c:a",
      "pcm_s16le",
      segPath,
    ]);

    segments.push({ index: i, startSec, durationSec, filePath: segPath });
  }

  return segments;
}

async function createSilenceWav(
  outPath: string,
  durationSec: number,
  sampleRate = 24000
): Promise<void> {
  const safeDur = Math.max(0.1, Math.min(10, durationSec));
  await execFileAsync("ffmpeg", [
    "-v",
    "error",
    "-y",
    "-f",
    "lavfi",
    "-i",
    `anullsrc=r=${sampleRate}:cl=mono`,
    "-t",
    safeDur.toFixed(3),
    "-c:a",
    "pcm_s16le",
    outPath,
  ]);
}

async function concatWavSegments(
  segmentPaths: string[],
  outWavPath: string,
  pauseBetweenSec = 0.14
): Promise<void> {
  const dir = path.dirname(outWavPath);
  const pausePath = path.join(dir, "_pause.wav");
  const listPath = path.join(dir, "_concat.txt");

  if (pauseBetweenSec > 0.01 && segmentPaths.length > 1) {
    await createSilenceWav(pausePath, pauseBetweenSec, 24000);
  }

  const lines: string[] = [];
  for (let i = 0; i < segmentPaths.length; i++) {
    const escaped = segmentPaths[i].replace(/'/g, "'\\''");
    lines.push(`file '${escaped}'`);
    if (pauseBetweenSec > 0.01 && i < segmentPaths.length - 1) {
      const escapedPause = pausePath.replace(/'/g, "'\\''");
      lines.push(`file '${escapedPause}'`);
    }
  }
  fs.writeFileSync(listPath, lines.join("\n"), "utf8");

  await execFileAsync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-y",
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      listPath,
      "-ac",
      "1",
      "-ar",
      "24000",
      "-c:a",
      "pcm_s16le",
      outWavPath,
    ],
    { maxBuffer: 8 * 1024 * 1024 }
  );

  fs.rm(pausePath, { force: true }, () => {});
  fs.rm(listPath, { force: true }, () => {});
}

async function runWithConcurrency<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
  shouldStop: () => boolean
): Promise<void> {
  let cursor = 0;
  let firstErr: unknown = null;

  const runWorker = async () => {
    while (!shouldStop() && !firstErr) {
      const idx = cursor++;
      if (idx >= items.length) break;
      try {
        await worker(items[idx], idx);
      } catch (err) {
        firstErr = err;
        break;
      }
    }
  };

  const workers = Array.from(
    { length: Math.min(concurrency, Math.max(1, items.length)) },
    () => runWorker()
  );
  await Promise.all(workers);
  if (firstErr && !shouldStop()) {
    throw firstErr;
  }
}

async function transcribeSegmentAudio(
  ai: GoogleGenAI,
  wavPath: string,
  languageMode: LanguageMode,
  withRetryFn: <T>(fn: () => Promise<T>, maxAttempts?: number) => Promise<T>
): Promise<string> {
  const bytes = fs.readFileSync(wavPath);
  const base64 = bytes.toString("base64");

  const instruction =
    languageMode === "bangla"
      ? "Transcribe every spoken word in this audio faithfully in accurate native Bengali Unicode script (বাংলা লিপি) with proper punctuation (।, ?, !). If there is only silence or background noise with no speech, return an empty string. Return ONLY the spoken transcript text with no timestamps, speaker labels, or commentary."
      : languageMode === "bilingual"
        ? "Transcribe every spoken word faithfully. Write Bengali speech in native Bengali Unicode script (বাংলা লিপি) and English speech in standard English. If there is no speech, return an empty string. Return ONLY the spoken transcript text with no timestamps or commentary."
        : "Transcribe every spoken word faithfully with natural punctuation. If there is only silence or no speech, return an empty string. Return ONLY the spoken transcript text with no timestamps or commentary.";

  const response = await withRetryFn(
    () =>
      ai.models.generateContent({
        model: "gemini-3.5-transcribe",
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: "audio/wav",
                data: base64,
              },
            },
            { text: instruction },
          ],
        },
      }),
    4
  );

  const raw = (response.text ?? "").trim();
  // Clean common non-speech bracket markers if model emits them for silence
  if (/^\[?(silence|no speech|music|inaudible|background noise)\]?\.?$/i.test(raw)) {
    return "";
  }
  return raw;
}

/**
 * Character acoustic profile used by Fast Studio Morph mode (seconds for 60-min audio).
 */
function getStudioMorphProfile(
  voiceName: string,
  pronouncerAge: number,
  voiceDepth = 3
): { pitchSemitones: number; eqDeltas: number[] } {
  const baseMap: Record<string, { pitch: number; eq: number[] }> = {
    Kore: { pitch: 1.5, eq: [-1.5, 0.5, 0, 2.0, 2.5, 1.5] },
    Charon: { pitch: -3.0, eq: [3.0, 2.5, -1.0, 1.0, 1.0, -0.5] },
    Puck: { pitch: 1.0, eq: [-1.0, -0.5, 0.5, 2.5, 2.0, 2.0] },
    Fenrir: { pitch: -4.5, eq: [4.5, 3.0, -1.5, 0.5, 1.5, -1.0] },
    Zephyr: { pitch: 3.5, eq: [-2.5, -1.0, 0, 1.5, 3.0, 3.0] },
  };
  const chosen = baseMap[voiceName] ?? baseMap.Kore;

  const ageDelta = (35 - pronouncerAge) / 22;
  const depthDelta = Math.max(1, Math.min(5, voiceDepth)) - 3; // -2 (light) to +2 (deep bass)
  const pitchSemitones = Math.max(
    -7,
    Math.min(7, chosen.pitch + ageDelta * 1.1 - depthDelta * 0.85)
  );
  const eqDeltas = chosen.eq.map((db, idx) => {
    if (idx === 0 || idx === 1) {
      return Math.max(-6, Math.min(6, db - ageDelta * 0.8 + depthDelta * 1.4));
    }
    if (idx === 4 || idx === 5) {
      return Math.max(-6, Math.min(6, db + ageDelta * 0.7 - depthDelta * 0.8));
    }
    return db;
  });

  return { pitchSemitones, eqDeltas };
}

export interface LongSynthesizeCallbacks {
  createAiClient: () => GoogleGenAI;
  withRetry: <T>(fn: () => Promise<T>, maxAttempts?: number) => Promise<T>;
  synthesizeSingleChunk: (
    ai: GoogleGenAI,
    text: string,
    opts: {
      model: string;
      voiceName: string;
      pronouncerAge: number;
      voiceDepth?: number;
      vocalTexture?: string;
      deliveryStyle?: string;
      style: string;
      sampleVocalSummary?: string;
      cast?: CastCharacterInput[];
      languageMode: LanguageMode;
      banglaDialect: BanglaDialect;
      autoTransliterateBanglish: boolean;
      allowLongBackoff?: boolean;
    }
  ) => Promise<{ wavBuffer: Buffer; spokenText: string }>;
  synthesizeDialogueChunk: (
    ai: GoogleGenAI,
    speakers: DialogueSpeakerInput[],
    lines: DialogueLineInput[],
    opts: {
      model?: string;
      languageMode: LanguageMode;
      banglaDialect: BanglaDialect;
      allowLongBackoff?: boolean;
    }
  ) => Promise<{ wavBuffer: Buffer }>;
  formatApiError: (err: unknown) => { status: number; message: string };
}

export function startLongSynthesizeJob(
  params: {
    mode: "single" | "dialogue";
    text?: string;
    scriptPath?: string;
    model: string;
    voiceName: string;
    pronouncerAge: number;
    voiceDepth?: number;
    vocalTexture?: string;
    deliveryStyle?: string;
    style: string;
    sampleVocalSummary?: string;
    cast?: CastCharacterInput[];
    languageMode: LanguageMode;
    banglaDialect: BanglaDialect;
    autoTransliterateBanglish: boolean;
    speakers?: DialogueSpeakerInput[];
    lines?: DialogueLineInput[];
    title: string;
    voiceSummary: string;
  },
  callbacks: LongSynthesizeCallbacks
): JobRecord {
  const job = createJobDir("long-tts", "queued", "Preparing full-book script segments...");
  job.model = params.model;
  job.voiceName = params.voiceName;
  job.pronouncerAge = params.pronouncerAge;
  job.style = params.style;
  job.languageMode = params.languageMode;
  job.title = params.title;
  job.voiceSummary = params.voiceSummary;

  void (async () => {
    try {
      const ai = callbacks.createAiClient();
      const segDir = path.join(job.dirPath, "tts_segments");
      fs.mkdirSync(segDir, { recursive: true });

      job.status = "processing";
      job.startedAt = Date.now();

      if (params.mode === "single") {
        const fullScriptText =
          params.scriptPath && fs.existsSync(params.scriptPath)
            ? fs.readFileSync(params.scriptPath, "utf8")
            : params.text || "";
        const castNames = (params.cast || []).flatMap((c) =>
          [c.name, c.banglaName].filter((s): s is string => Boolean(s && s.trim()))
        );
        const textChunks = splitScriptByWordLimit(
          fullScriptText,
          MAX_ECONOMY_WORDS,
          castNames
        );
        if (textChunks.length === 0) {
          throw new Error("Script is empty.");
        }
        job.totalSegments = textChunks.length;
        job.phase = `Synthesizing segment 1 of ${textChunks.length}...`;

        const outPaths = new Array<string>(textChunks.length);
        const spokenParts = new Array<string>(textChunks.length);

        await runWithConcurrency(
          textChunks,
          1,
          async (chunkText, idx) => {
            if (job.cancelled) return;
            const { wavBuffer, spokenText } = await callbacks.synthesizeSingleChunk(
              ai,
              chunkText,
              {
                model: params.model,
                voiceName: params.voiceName,
                pronouncerAge: params.pronouncerAge,
                voiceDepth: params.voiceDepth,
                vocalTexture: params.vocalTexture,
                deliveryStyle: params.deliveryStyle,
                style: params.style,
                sampleVocalSummary: params.sampleVocalSummary,
                cast: params.cast,
                languageMode: params.languageMode,
                banglaDialect: params.banglaDialect,
                autoTransliterateBanglish: params.autoTransliterateBanglish,
                allowLongBackoff: true,
              }
            );
            if (job.cancelled) return;
            const segPath = path.join(
              segDir,
              `out_${String(idx).padStart(5, "0")}.wav`
            );
            fs.writeFileSync(segPath, wavBuffer);
            outPaths[idx] = segPath;
            spokenParts[idx] = spokenText;

            job.completedSegments += 1;
            job.percent = Math.round(
              (job.completedSegments / job.totalSegments) * 90
            );
            job.phase = `Synthesized segment ${job.completedSegments} of ${job.totalSegments}`;
            if (job.transcript.length < 4500) {
              job.transcript = spokenParts.filter(Boolean).join("\n\n").slice(0, 4500);
            }
          },
          () => job.cancelled
        );

        if (job.cancelled) return;
        const fullTranscript = spokenParts.filter(Boolean).join("\n\n");
        const transcriptPath = path.join(job.dirPath, "transcript.txt");
        fs.writeFileSync(transcriptPath, fullTranscript, "utf8");
        job.transcriptPath = transcriptPath;
        job.transcript = fullTranscript.slice(0, 4000);
        await finalizeJobAudio(job, outPaths.filter(Boolean), 0.14);
      } else {
        const batches = splitDialogueIntoChunks(params.lines || [], MAX_ECONOMY_WORDS);
        if (batches.length === 0) {
          throw new Error("Dialogue has no spoken lines.");
        }
        job.totalSegments = batches.length;
        job.phase = `Synthesizing dialogue section 1 of ${batches.length}...`;

        const outPaths = new Array<string>(batches.length);

        await runWithConcurrency(
          batches,
          1,
          async (batchLines, idx) => {
            if (job.cancelled) return;
            const { wavBuffer } = await callbacks.synthesizeDialogueChunk(
              ai,
              params.speakers || [],
              batchLines,
              {
                model: params.model,
                languageMode: params.languageMode,
                banglaDialect: params.banglaDialect,
                allowLongBackoff: true,
              }
            );
            if (job.cancelled) return;
            const segPath = path.join(
              segDir,
              `out_${String(idx).padStart(4, "0")}.wav`
            );
            fs.writeFileSync(segPath, wavBuffer);
            outPaths[idx] = segPath;

            job.completedSegments += 1;
            job.percent = Math.round(
              (job.completedSegments / job.totalSegments) * 90
            );
            job.phase = `Synthesized dialogue section ${job.completedSegments} of ${job.totalSegments}`;
          },
          () => job.cancelled
        );

        if (job.cancelled) return;
        await finalizeJobAudio(job, outPaths.filter(Boolean), 0.12);
      }
    } catch (err: unknown) {
      if (!job.cancelled) {
        const formatted = callbacks.formatApiError(err);
        job.status = "failed";
        job.error = formatted.message;
        job.phase = "Synthesis failed";
        job.finishedAt = Date.now();
      }
    }
  })();

  return job;
}

export function startVoiceChangeJob(
  params: {
    sourceJobId: string;
    changeMode: VoiceChangeMode;
    model: string;
    voiceName: string;
    pronouncerAge: number;
    voiceDepth?: number;
    vocalTexture?: string;
    deliveryStyle?: string;
    style: string;
    sampleVocalSummary?: string;
    languageMode: LanguageMode;
    banglaDialect: BanglaDialect;
    mastering?: MasteringPayload;
    voiceSummary: string;
    title: string;
  },
  callbacks: LongSynthesizeCallbacks
): JobRecord {
  const sourceJob = getJob(params.sourceJobId);
  if (!sourceJob || !sourceJob.sourcePath || !fs.existsSync(sourceJob.sourcePath)) {
    throw Object.assign(new Error("Uploaded source audio could not be found. Please upload the file again."), {
      statusCode: 404,
    });
  }

  const job = createJobDir(
    "voice-change",
    "queued",
    params.changeMode === "ai-revoice"
      ? "Analyzing audio and detecting natural speech pauses..."
      : "Applying studio acoustic voice transformation..."
  );
  job.sourcePath = sourceJob.sourcePath;
  job.sourceFileName = sourceJob.sourceFileName;
  job.sourceDurationSec = sourceJob.sourceDurationSec;
  job.sourceByteLength = sourceJob.sourceByteLength;
  job.model = params.model;
  job.voiceName = params.voiceName;
  job.pronouncerAge = params.pronouncerAge;
  job.style = params.style;
  job.languageMode = params.languageMode;
  job.voiceSummary = params.voiceSummary;
  job.title = params.title;

  void (async () => {
    try {
      job.status = "processing";
      job.startedAt = Date.now();

      if (params.changeMode === "studio-morph") {
        job.totalSegments = 2;
        job.percent = 18;
        job.phase = "Transforming vocal pitch, age resonance, speed & 6-band EQ...";

        const morph = getStudioMorphProfile(
          params.voiceName,
          params.pronouncerAge,
          params.voiceDepth ?? 3
        );
        const wavPath = path.join(job.dirPath, "result.wav");
        const mp3Path = path.join(job.dirPath, "result.mp3");

        const wavRes = await renderMasteredAudioFile(
          sourceJob.sourcePath!,
          wavPath,
          params.mastering,
          "wav",
          morph.pitchSemitones,
          morph.eqDeltas
        );
        if (job.cancelled) return;

        job.completedSegments = 1;
        job.percent = 65;
        job.phase = "Encoding 192 kbps studio MP3 and waveform peaks...";

        const mp3Res = await renderMasteredAudioFile(
          wavPath,
          mp3Path,
          undefined,
          "mp3"
        );
        if (job.cancelled) return;

        const peaks = await extractWaveformPeaks(wavPath, 96);
        job.resultWavPath = wavPath;
        job.resultMp3Path = mp3Path;
        job.resultDurationSec = wavRes.durationSec;
        job.resultByteLength = wavRes.byteLength;
        job.resultMp3ByteLength = mp3Res.byteLength;
        job.resultPeaks = peaks;
        job.completedSegments = 2;
        job.percent = 100;
        job.status = "completed";
        job.phase = "Voice transformation complete";
        job.finishedAt = Date.now();
        return;
      }

      // Full AI Character Voice Replacement (supports 60+ minutes cleanly!)
      const ai = callbacks.createAiClient();
      const probe = await probeAudioFile(sourceJob.sourcePath!);
      const segInDir = path.join(job.dirPath, "in_segments");
      const segOutDir = path.join(job.dirPath, "out_segments");
      fs.mkdirSync(segOutDir, { recursive: true });

      job.phase = "Splitting audio on natural speech boundaries...";
      const segments = await splitLongAudioOnSilences(
        sourceJob.sourcePath!,
        segInDir,
        probe.durationSec,
        45,
        28,
        58
      );
      if (job.cancelled) return;

      job.totalSegments = segments.length;
      job.phase = `Converting segment 1 of ${segments.length} (transcribe + re-voice)...`;

      const outPaths = new Array<string>(segments.length);
      const transcripts = new Array<string>(segments.length);

      await runWithConcurrency(
        segments,
        2,
        async (seg, idx) => {
          if (job.cancelled) return;

          const text = await transcribeSegmentAudio(
            ai,
            seg.filePath,
            params.languageMode,
            callbacks.withRetry
          );
          if (job.cancelled) return;

          const outPath = path.join(
            segOutDir,
            `conv_${String(idx).padStart(4, "0")}.wav`
          );

          if (!text.trim()) {
            // Preserve short proportional pause for silent intervals
            await createSilenceWav(outPath, Math.min(2.0, seg.durationSec), 24000);
            outPaths[idx] = outPath;
            transcripts[idx] = "";
          } else {
            // If a single 45s segment contains dense speech (> 800 words), sub-chunk cleanly
            const subChunks = splitScriptByWordLimit(text, MAX_ECONOMY_WORDS);
            const subPaths: string[] = [];
            const spokenPieces: string[] = [];

            for (let sIdx = 0; sIdx < subChunks.length; sIdx++) {
              if (job.cancelled) return;
              const { wavBuffer, spokenText } = await callbacks.synthesizeSingleChunk(
                ai,
                subChunks[sIdx],
                {
                  model: params.model,
                  voiceName: params.voiceName,
                  pronouncerAge: params.pronouncerAge,
                  voiceDepth: params.voiceDepth,
                  vocalTexture: params.vocalTexture,
                  deliveryStyle: params.deliveryStyle,
                  style: params.style,
                  sampleVocalSummary: params.sampleVocalSummary,
                  languageMode: params.languageMode,
                  banglaDialect: params.banglaDialect,
                  autoTransliterateBanglish: params.languageMode === "bangla",
                }
              );
              spokenPieces.push(spokenText);
              if (subChunks.length === 1) {
                fs.writeFileSync(outPath, wavBuffer);
              } else {
                const subPath = path.join(
                  segOutDir,
                  `conv_${String(idx).padStart(4, "0")}_${sIdx}.wav`
                );
                fs.writeFileSync(subPath, wavBuffer);
                subPaths.push(subPath);
              }
            }

            if (subChunks.length > 1) {
              await concatWavSegments(subPaths, outPath, 0.08);
            }
            outPaths[idx] = outPath;
            transcripts[idx] = spokenPieces.join(" ");
          }

          // Clean up processed source slice immediately to save disk space
          fs.rm(seg.filePath, { force: true }, () => {});

          job.completedSegments += 1;
          job.percent = Math.round(
            (job.completedSegments / job.totalSegments) * 90
          );
          job.phase = `Converted segment ${job.completedSegments} of ${job.totalSegments}`;
          job.transcript = transcripts.filter(Boolean).join("\n\n");
        },
        () => job.cancelled
      );

      if (job.cancelled) return;
      const fullVcTranscript = transcripts.filter(Boolean).join("\n\n");
      const vcTranscriptPath = path.join(job.dirPath, "transcript.txt");
      fs.writeFileSync(vcTranscriptPath, fullVcTranscript, "utf8");
      job.transcriptPath = vcTranscriptPath;
      job.transcript = fullVcTranscript.slice(0, 4000);
      await finalizeJobAudio(job, outPaths.filter(Boolean), 0.12, params.mastering);
    } catch (err: unknown) {
      if (!job.cancelled) {
        const formatted = callbacks.formatApiError(err);
        job.status = "failed";
        job.error = formatted.message;
        job.phase = "Voice conversion failed";
        job.finishedAt = Date.now();
      }
    }
  })();

  return job;
}

async function finalizeJobAudio(
  job: JobRecord,
  segmentPaths: string[],
  pauseSec: number,
  mastering?: MasteringPayload
): Promise<void> {
  if (segmentPaths.length === 0) {
    throw new Error("No audio segments were produced.");
  }

  job.status = "stitching";
  job.percent = 92;
  job.phase = "Stitching audio segments seamlessly...";

  const stitchedPath = path.join(job.dirPath, "stitched.wav");
  const finalWavPath = path.join(job.dirPath, "result.wav");
  const finalMp3Path = path.join(job.dirPath, "result.mp3");

  await concatWavSegments(segmentPaths, stitchedPath, pauseSec);
  if (job.cancelled) return;

  const hasMastering =
    mastering &&
    (Math.abs((mastering.playbackSpeed ?? 1) - 1) > 0.005 ||
      Math.abs(mastering.pitchSemitones ?? 0) > 0.05 ||
      Math.abs(mastering.gainDb ?? 0) > 0.05 ||
      (!mastering.eqBypassed &&
        Array.isArray(mastering.eqBands) &&
        mastering.eqBands.some((b) => Math.abs(b) > 0.05)));

  if (hasMastering) {
    job.phase = "Applying studio EQ, speed & mastering chain...";
    await renderMasteredAudioFile(stitchedPath, finalWavPath, mastering, "wav");
    fs.rm(stitchedPath, { force: true }, () => {});
  } else {
    fs.renameSync(stitchedPath, finalWavPath);
  }
  if (job.cancelled) return;

  job.percent = 96;
  job.phase = "Encoding 192 kbps MP3 and extracting waveform...";

  const mp3Res = await renderMasteredAudioFile(
    finalWavPath,
    finalMp3Path,
    undefined,
    "mp3"
  );
  const wavStat = fs.statSync(finalWavPath);
  const peaks = await extractWaveformPeaks(finalWavPath, 96);

  // Clean up individual segment wavs to keep disk lean
  for (const seg of segmentPaths) {
    fs.rm(seg, { force: true }, () => {});
  }

  job.resultWavPath = finalWavPath;
  job.resultMp3Path = finalMp3Path;
  job.resultDurationSec = mp3Res.durationSec;
  job.resultByteLength = wavStat.size;
  job.resultMp3ByteLength = mp3Res.byteLength;
  job.resultPeaks = peaks;
  job.percent = 100;
  job.status = "completed";
  job.phase = "Completed";
  job.finishedAt = Date.now();

  // Persist a durable studio-quality 192 kbps MP3 copy so restarts/refreshes never lose generated audiobooks
  saveCompletedJobPersistently(job);
}

function ensureSavedRendersRoot(): void {
  if (!fs.existsSync(SAVED_RENDERS_ROOT)) {
    fs.mkdirSync(SAVED_RENDERS_ROOT, { recursive: true });
  }
}

export function isSafeSavedRenderId(id: string): boolean {
  return /^[a-z0-9_-]{3,80}$/i.test(id);
}

export function getSavedRenderDir(id: string): string | null {
  if (!isSafeSavedRenderId(id)) return null;
  const dir = path.join(SAVED_RENDERS_ROOT, id);
  if (!fs.existsSync(dir)) return null;
  return dir;
}

export function saveCompletedJobPersistently(job: JobRecord): void {
  try {
    if (!job.resultMp3Path || !fs.existsSync(job.resultMp3Path)) return;
    ensureSavedRendersRoot();
    const targetDir = path.join(SAVED_RENDERS_ROOT, job.id);
    fs.mkdirSync(targetDir, { recursive: true });

    const destMp3 = path.join(targetDir, "result.mp3");
    fs.copyFileSync(job.resultMp3Path, destMp3);

    let hasTranscript = false;
    if (job.transcriptPath && fs.existsSync(job.transcriptPath)) {
      fs.copyFileSync(job.transcriptPath, path.join(targetDir, "transcript.txt"));
      hasTranscript = true;
    } else if (job.transcript && job.transcript.trim()) {
      fs.writeFileSync(
        path.join(targetDir, "transcript.txt"),
        job.transcript,
        "utf-8"
      );
      hasTranscript = true;
    }

    const now = new Date();
    const createdAt = `${String(now.getHours()).padStart(2, "0")}:${String(
      now.getMinutes()
    ).padStart(2, "0")}`;
    const mp3Stat = fs.statSync(destMp3);

    const meta: SavedRenderMeta = {
      id: job.id,
      title: job.title || "Bismoytori Audiobook",
      scriptPreview:
        (job.transcript || job.title || "Generated Bismoytori Audio")
          .replace(/\s+/g, " ")
          .slice(0, 140),
      voiceSummary: job.voiceSummary || "Studio Voice · 192 kbps MP3",
      voiceName: job.voiceName || "Kore",
      model: job.model || "gemini-3.8-flash-lite-tts",
      pronouncerAge: job.pronouncerAge || 28,
      languageMode: job.languageMode || "bangla",
      durationSec: job.resultDurationSec || 0,
      mp3ByteLength: mp3Stat.size,
      wavByteLength: job.resultByteLength,
      peaks: job.resultPeaks,
      createdAt,
      updatedAt: Date.now(),
      hasTranscript,
    };

    fs.writeFileSync(
      path.join(targetDir, "meta.json"),
      JSON.stringify(meta, null, 2),
      "utf-8"
    );

    pruneOldSavedRenders();
  } catch (err) {
    console.warn("Could not persist completed render:", err);
  }
}

function pruneOldSavedRenders(): void {
  try {
    if (!fs.existsSync(SAVED_RENDERS_ROOT)) return;
    const entries = fs
      .readdirSync(SAVED_RENDERS_ROOT, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => {
        const dir = path.join(SAVED_RENDERS_ROOT, d.name);
        const metaPath = path.join(dir, "meta.json");
        let updatedAt = 0;
        try {
          if (fs.existsSync(metaPath)) {
            const parsed = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as {
              updatedAt?: number;
            };
            updatedAt = parsed.updatedAt || 0;
          }
          if (!updatedAt) {
            updatedAt = fs.statSync(dir).mtimeMs;
          }
        } catch {
          updatedAt = 0;
        }
        return { name: d.name, dir, updatedAt };
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);

    for (const stale of entries.slice(MAX_SAVED_RENDERS)) {
      fs.rmSync(stale.dir, { recursive: true, force: true });
    }
  } catch {
    // Non-fatal
  }
}

export async function listSavedRenders(): Promise<SavedRenderMeta[]> {
  try {
    if (!fs.existsSync(SAVED_RENDERS_ROOT)) return [];
    const dirs = fs
      .readdirSync(SAVED_RENDERS_ROOT, { withFileTypes: true })
      .filter((d) => d.isDirectory() && isSafeSavedRenderId(d.name));

    const results: SavedRenderMeta[] = [];

    for (const d of dirs) {
      const dir = path.join(SAVED_RENDERS_ROOT, d.name);
      const mp3Path = path.join(dir, "result.mp3");
      if (!fs.existsSync(mp3Path)) continue;

      const mp3Stat = fs.statSync(mp3Path);
      if (mp3Stat.size < 1024) continue;

      const metaPath = path.join(dir, "meta.json");
      let meta: Partial<SavedRenderMeta> = {};
      if (fs.existsSync(metaPath)) {
        try {
          meta = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as Partial<SavedRenderMeta>;
        } catch {
          meta = {};
        }
      }

      let durationSec = Number(meta.durationSec) || 0;
      if (durationSec <= 0) {
        try {
          const probe = await probeAudioFile(mp3Path);
          durationSec = probe.durationSec;
        } catch {
          durationSec = Math.max(1, mp3Stat.size / 24000);
        }
      }

      let peaks = Array.isArray(meta.peaks) && meta.peaks.length >= 16 ? meta.peaks : undefined;
      if (!peaks) {
        try {
          peaks = await extractWaveformPeaks(mp3Path, 96);
          // Cache peaks back into meta.json so future startups are instant
          if (fs.existsSync(metaPath)) {
            fs.writeFileSync(
              metaPath,
              JSON.stringify({ ...meta, durationSec, peaks, mp3ByteLength: mp3Stat.size }, null, 2),
              "utf-8"
            );
          }
        } catch {
          peaks = new Array(96).fill(0.45);
        }
      }

      const wavPath = path.join(dir, "result.wav");
      const wavByteLength = fs.existsSync(wavPath)
        ? fs.statSync(wavPath).size
        : meta.wavByteLength;

      results.push({
        id: d.name,
        title: meta.title || d.name,
        scriptPreview: meta.scriptPreview || meta.title || d.name,
        voiceSummary: meta.voiceSummary || "Studio Voice · 192 kbps MP3",
        voiceName: meta.voiceName || "Kore",
        model: meta.model || "gemini-3.8-flash-lite-tts",
        pronouncerAge: Number(meta.pronouncerAge) || 28,
        languageMode: meta.languageMode || "bangla",
        durationSec,
        mp3ByteLength: mp3Stat.size,
        wavByteLength,
        peaks,
        createdAt: meta.createdAt || "Saved",
        updatedAt: meta.updatedAt || mp3Stat.mtimeMs,
        hasTranscript: fs.existsSync(path.join(dir, "transcript.txt")),
      });
    }

    return results.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (err) {
    console.warn("listSavedRenders error:", err);
    return [];
  }
}

export function deleteSavedRender(id: string): boolean {
  const dir = getSavedRenderDir(id);
  if (!dir) return false;
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}
