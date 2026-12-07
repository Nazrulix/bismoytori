import { Mp3Encoder } from "@breezystack/lamejs";
import { EQ_BANDS } from "../data/presets";
import type { EqBandGains, MasteringSettings } from "../types/voice";
import { arrayBufferToBase64 } from "./audio";

function mixToMono(audioBuffer: AudioBuffer): Float32Array {
  const length = audioBuffer.length;
  const channels = audioBuffer.numberOfChannels;
  if (channels === 1) {
    return new Float32Array(audioBuffer.getChannelData(0));
  }
  const mono = new Float32Array(length);
  for (let ch = 0; ch < channels; ch++) {
    const data = audioBuffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i] += data[i] / channels;
    }
  }
  return mono;
}

function resampleLinear(input: Float32Array, ratio: number): Float32Array {
  if (Math.abs(ratio - 1) < 0.0001) return input;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = input[Math.min(idx, input.length - 1)] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

/**
 * Pitch-preserving WSOLA (Waveform Similarity Overlap-Add) time-stretcher.
 * stretchFactor > 1 slows audio down (longer duration); < 1 speeds audio up.
 */
function wsolaTimeStretch(
  input: Float32Array,
  sampleRate: number,
  stretchFactor: number
): Float32Array {
  if (Math.abs(stretchFactor - 1) < 0.001 || input.length < 256) {
    return input;
  }

  const windowSize = Math.min(
    input.length,
    Math.max(256, Math.round(sampleRate * 0.036) & ~1)
  );
  const halfWin = windowSize >> 1;
  const searchDelta = Math.max(16, Math.round(sampleRate * 0.01));
  const analysisHop = halfWin / stretchFactor;

  const outLength = Math.max(
    windowSize,
    Math.round(input.length * stretchFactor)
  );
  const output = new Float32Array(outLength);
  const norm = new Float32Array(outLength);

  // Precompute Hann window
  const hann = new Float32Array(windowSize);
  for (let i = 0; i < windowSize; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (windowSize - 1)));
  }

  // Copy initial frame
  for (let i = 0; i < windowSize && i < input.length && i < outLength; i++) {
    output[i] = input[i] * hann[i];
    norm[i] = hann[i];
  }

  let outPos = halfWin;
  let frameIndex = 1;
  let prevAnalysisPos = 0;

  while (outPos + windowSize <= outLength) {
    const nominalIn = Math.round(frameIndex * analysisHop);
    if (nominalIn + windowSize >= input.length) break;

    // Cross-correlate against the natural continuation of the previous frame
    const refStart = Math.min(
      input.length - halfWin - 1,
      Math.max(0, prevAnalysisPos + halfWin)
    );
    const minCand = Math.max(0, nominalIn - searchDelta);
    const maxCand = Math.min(
      input.length - windowSize,
      nominalIn + searchDelta
    );

    let bestPos = Math.max(minCand, Math.min(maxCand, nominalIn));
    let bestCorr = -Infinity;

    // Subsample correlation by 2 for snappy performance while preserving phase lock
    for (let cand = minCand; cand <= maxCand; cand += 2) {
      let corr = 0;
      for (let k = 0; k < halfWin; k += 2) {
        corr += input[refStart + k] * input[cand + k];
      }
      if (corr > bestCorr) {
        bestCorr = corr;
        bestPos = cand;
      }
    }

    for (let i = 0; i < windowSize; i++) {
      const w = hann[i];
      output[outPos + i] += input[bestPos + i] * w;
      norm[outPos + i] += w;
    }

    prevAnalysisPos = bestPos;
    outPos += halfWin;
    frameIndex++;
  }

  for (let i = 0; i < outLength; i++) {
    if (norm[i] > 1e-4) {
      output[i] /= norm[i];
    }
  }
  return output;
}

/**
 * Runs the full non-destructive mastering chain offline:
 * Trim -> Pitch Shift + Pitch-Preserving 0.01x Speed -> Gain + Fades -> 6-Band EQ -> Soft Limiter
 */
export async function renderMasteredAudioBuffer(
  sourceBuffer: AudioBuffer,
  settings: MasteringSettings,
  targetSampleRate = 44100
): Promise<AudioBuffer> {
  const srcRate = sourceBuffer.sampleRate;
  const fullMono = mixToMono(sourceBuffer);

  // 1. Trim
  const clampedStart = Math.max(
    0,
    Math.min(sourceBuffer.duration, settings.trimStartSec)
  );
  const clampedEnd = Math.max(
    clampedStart + 0.05,
    Math.min(
      sourceBuffer.duration,
      settings.trimEndSec > 0 ? settings.trimEndSec : sourceBuffer.duration
    )
  );
  const startSample = Math.floor(clampedStart * srcRate);
  const endSample = Math.min(fullMono.length, Math.ceil(clampedEnd * srcRate));
  let working = fullMono.subarray(startSample, Math.max(startSample + 64, endSample));

  // 2. Pitch Shift + Pitch-Preserving Speed (0.01x precision)
  const speed = Math.max(0.5, Math.min(2.0, settings.playbackSpeed || 1.0));
  const pitchSemitones = Math.max(
    -6,
    Math.min(6, settings.pitchSemitones || 0)
  );
  const pitchRatio = Math.pow(2, pitchSemitones / 12);

  if (Math.abs(pitchSemitones) > 0.01) {
    working = resampleLinear(working, pitchRatio);
  }

  const netStretch = pitchRatio / speed;
  if (Math.abs(netStretch - 1) > 0.002) {
    working = wsolaTimeStretch(working, srcRate, netStretch);
  }

  // 3. Offline Web Audio Graph: Gain + Fades + 6-Band Biquad EQ + Resampling to targetSampleRate
  const renderedDuration = Math.max(0.05, working.length / srcRate);
  const outSamples = Math.max(1, Math.ceil(renderedDuration * targetSampleRate));
  const offline = new OfflineAudioContext(1, outSamples, targetSampleRate);

  const inputBuffer = offline.createBuffer(1, working.length, srcRate);
  inputBuffer.copyToChannel(new Float32Array(working), 0);

  const source = offline.createBufferSource();
  source.buffer = inputBuffer;

  const gainNode = offline.createGain();
  const linearGain = Math.pow(10, (settings.gainDb || 0) / 20);
  const fadeIn = Math.min(settings.fadeInSec || 0, renderedDuration * 0.48);
  const fadeOut = Math.min(settings.fadeOutSec || 0, renderedDuration * 0.48);

  if (fadeIn > 0.005) {
    gainNode.gain.setValueAtTime(0.0001, 0);
    gainNode.gain.linearRampToValueAtTime(linearGain, fadeIn);
  } else {
    gainNode.gain.setValueAtTime(linearGain, 0);
  }

  if (fadeOut > 0.005) {
    const fadeOutStart = Math.max(fadeIn, renderedDuration - fadeOut);
    gainNode.gain.setValueAtTime(linearGain, fadeOutStart);
    gainNode.gain.linearRampToValueAtTime(0.0001, renderedDuration);
  }

  let tail: AudioNode = source;
  tail.connect(gainNode);
  tail = gainNode;

  if (!settings.eqBypassed) {
    for (let i = 0; i < EQ_BANDS.length; i++) {
      const cfg = EQ_BANDS[i];
      const db = settings.eqBands[i] ?? 0;
      if (Math.abs(db) < 0.01) continue;
      const filter = offline.createBiquadFilter();
      filter.type = cfg.type;
      filter.frequency.value = cfg.frequency;
      filter.Q.value = cfg.q;
      filter.gain.value = db;
      tail.connect(filter);
      tail = filter;
    }
  }

  tail.connect(offline.destination);
  source.start(0);

  const rendered = await offline.startRendering();

  // 4. Gentle soft-limiter to prevent digital clipping on high EQ/gain boosts
  const ch = rendered.getChannelData(0);
  for (let i = 0; i < ch.length; i++) {
    const s = ch[i];
    if (s > 0.96 || s < -0.96) {
      ch[i] = Math.tanh(s);
    }
  }

  return rendered;
}

/**
 * Encodes an AudioBuffer to a genuine 192 kbps MP3 Blob in-browser via @breezystack/lamejs.
 */
export function encodeAudioBufferToMp3Blob(
  audioBuffer: AudioBuffer,
  kbps = 192
): Blob {
  const sampleRate = audioBuffer.sampleRate;
  const mono = mixToMono(audioBuffer);
  const pcm16 = new Int16Array(mono.length);

  for (let i = 0; i < mono.length; i++) {
    const clamped = Math.max(-1, Math.min(1, mono[i]));
    pcm16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }

  const encoder = new Mp3Encoder(1, sampleRate, kbps);
  const mp3Chunks: Uint8Array[] = [];
  const blockSize = 1152;

  for (let i = 0; i < pcm16.length; i += blockSize) {
    const slice = pcm16.subarray(i, i + blockSize);
    const encoded = encoder.encodeBuffer(slice);
    if (encoded.length > 0) {
      mp3Chunks.push(new Uint8Array(encoded));
    }
  }

  const flushed = encoder.flush();
  if (flushed.length > 0) {
    mp3Chunks.push(new Uint8Array(flushed));
  }

  const blobParts = mp3Chunks.map(
    (chunk) => chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength) as ArrayBuffer
  );
  return new Blob(blobParts, { type: "audio/mpeg" });
}

/**
 * Encodes an AudioBuffer into a standard 16-bit mono PCM WAV buffer + base64.
 */
export function encodeAudioBufferToWav(audioBuffer: AudioBuffer): {
  arrayBuffer: ArrayBuffer;
  base64: string;
  blobUrl: string;
  byteLength: number;
} {
  const sampleRate = audioBuffer.sampleRate;
  const mono = mixToMono(audioBuffer);
  const dataLength = mono.length * 2;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataLength, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeString(36, "data");
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < mono.length; i++) {
    const clamped = Math.max(-1, Math.min(1, mono[i]));
    const intSample = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(offset, intSample, true);
    offset += 2;
  }

  const blob = new Blob([buffer], { type: "audio/wav" });
  return {
    arrayBuffer: buffer,
    base64: arrayBufferToBase64(buffer),
    blobUrl: URL.createObjectURL(blob),
    byteLength: buffer.byteLength,
  };
}

/**
 * Downsamples an AudioBuffer to compact 16 kHz mono WAV capped to maxDurationSec
 * so reference analysis and match comparison requests stay well under payload limits.
 */
export async function encodeCompactAnalysisWav(
  sourceBuffer: AudioBuffer,
  maxDurationSec = 25
): Promise<{ base64: string; mimeType: string }> {
  const targetRate = 16000;
  const clampedDuration = Math.max(
    0.05,
    Math.min(sourceBuffer.duration, maxDurationSec)
  );
  const srcRate = sourceBuffer.sampleRate;
  const srcMono = mixToMono(sourceBuffer);
  const srcFrames = Math.min(
    srcMono.length,
    Math.max(64, Math.ceil(clampedDuration * srcRate))
  );
  const slice = srcMono.subarray(0, srcFrames);

  const outSamples = Math.max(1, Math.ceil((slice.length / srcRate) * targetRate));
  const offline = new OfflineAudioContext(1, outSamples, targetRate);
  const inputBuffer = offline.createBuffer(1, slice.length, srcRate);
  inputBuffer.copyToChannel(new Float32Array(slice), 0);

  const source = offline.createBufferSource();
  source.buffer = inputBuffer;
  source.connect(offline.destination);
  source.start(0);

  const resampled = await offline.startRendering();
  const wav = encodeAudioBufferToWav(resampled);
  URL.revokeObjectURL(wav.blobUrl);
  return {
    base64: wav.base64,
    mimeType: "audio/wav",
  };
}

/**
 * Generates smooth SVG path points (x in [0..width], y in [0..height]) representing
 * the combined 6-band EQ magnitude response across 30 Hz - 16 kHz.
 */
export function computeEqCurvePath(
  gains: EqBandGains,
  bypassed: boolean,
  width: number,
  height: number
): string {
  const minLog = Math.log10(30);
  const maxLog = Math.log10(16000);
  const steps = 64;
  const midY = height / 2;
  const maxDb = 12;

  const points: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const freq = Math.pow(10, minLog + t * (maxLog - minLog));
    let totalDb = 0;

    if (!bypassed) {
      for (let b = 0; b < EQ_BANDS.length; b++) {
        const band = EQ_BANDS[b];
        const g = gains[b] ?? 0;
        if (Math.abs(g) < 0.01) continue;
        const octaveDist = Math.log2(freq / band.frequency);

        if (band.type === "lowshelf") {
          const weight = 1 / (1 + Math.exp(octaveDist * 2.2));
          totalDb += g * weight;
        } else if (band.type === "highshelf") {
          const weight = 1 / (1 + Math.exp(-octaveDist * 2.2));
          totalDb += g * weight;
        } else {
          const sigma = 0.72 / band.q;
          const weight = Math.exp(-(octaveDist * octaveDist) / (2 * sigma * sigma));
          totalDb += g * weight;
        }
      }
    }

    const clampedDb = Math.max(-maxDb, Math.min(maxDb, totalDb));
    const x = (t * width).toFixed(1);
    const y = (midY - (clampedDb / maxDb) * (height * 0.42)).toFixed(1);
    points.push(`${i === 0 ? "M" : "L"}${x},${y}`);
  }

  return points.join(" ");
}

/**
 * Removes deleted cut ranges from an AudioBuffer cleanly with short 8ms crossfades
 * at splice boundaries so there are zero audible clicks.
 */
export async function renderCutAudioBuffer(
  sourceBuffer: AudioBuffer,
  cutRanges: Array<{ startSec: number; endSec: number }>
): Promise<AudioBuffer> {
  if (!cutRanges || cutRanges.length === 0) return sourceBuffer;

  const duration = sourceBuffer.duration;
  const sampleRate = sourceBuffer.sampleRate;
  const sorted = cutRanges
    .map((r) => ({
      startSec: Math.max(0, Math.min(duration, r.startSec)),
      endSec: Math.max(0, Math.min(duration, r.endSec)),
    }))
    .filter((r) => r.endSec - r.startSec > 0.02)
    .sort((a, b) => a.startSec - b.startSec);

  if (sorted.length === 0) return sourceBuffer;

  // Merge overlapping cuts
  const merged: Array<{ startSec: number; endSec: number }> = [];
  for (const r of sorted) {
    const prev = merged[merged.length - 1];
    if (prev && r.startSec <= prev.endSec) {
      prev.endSec = Math.max(prev.endSec, r.endSec);
    } else {
      merged.push({ ...r });
    }
  }

  // Build kept intervals
  const kept: Array<{ start: number; end: number }> = [];
  let cursor = 0;
  for (const cut of merged) {
    if (cut.startSec > cursor + 0.01) {
      kept.push({
        start: Math.floor(cursor * sampleRate),
        end: Math.min(sourceBuffer.length, Math.floor(cut.startSec * sampleRate)),
      });
    }
    cursor = Math.max(cursor, cut.endSec);
  }
  if (cursor < duration - 0.01) {
    kept.push({
      start: Math.floor(cursor * sampleRate),
      end: sourceBuffer.length,
    });
  }

  if (kept.length === 0) {
    const tiny = new OfflineAudioContext(1, Math.max(64, Math.floor(sampleRate * 0.1)), sampleRate);
    return tiny.createBuffer(1, Math.max(64, Math.floor(sampleRate * 0.1)), sampleRate);
  }

  const mono = mixToMono(sourceBuffer);
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.008), 350);
  let totalLen = 0;
  for (const k of kept) totalLen += Math.max(0, k.end - k.start);

  const out = new Float32Array(Math.max(64, totalLen));
  let writePos = 0;
  for (let idx = 0; idx < kept.length; idx++) {
    const k = kept[idx];
    const len = Math.max(0, k.end - k.start);
    for (let i = 0; i < len; i++) {
      let s = mono[k.start + i] ?? 0;
      if (idx > 0 && i < fadeSamples) {
        s *= i / fadeSamples;
      }
      if (idx < kept.length - 1 && i >= len - fadeSamples) {
        s *= Math.max(0, (len - 1 - i) / fadeSamples);
      }
      out[writePos + i] = s;
    }
    writePos += len;
  }

  const ctx = new OfflineAudioContext(1, out.length, sampleRate);
  const buf = ctx.createBuffer(1, out.length, sampleRate);
  buf.copyToChannel(out, 0);
  return buf;
}

export interface MultitrackMixOptions {
  voiceBuffer: AudioBuffer | null;
  voiceMastering: MasteringSettings;
  voiceCutRanges?: Array<{ startSec: number; endSec: number }>;
  voiceVolume?: number; // 0..1.5
  voiceMuted?: boolean;
  musicTrack?: {
    buffer: AudioBuffer;
    enabled: boolean;
    muted: boolean;
    volume: number;
    fadeInSec: number;
    fadeOutSec: number;
    loop: boolean;
    trimStartSec: number;
    trimEndSec: number;
    startOffsetSec: number;
  } | null;
  sfxTrack?: {
    buffer: AudioBuffer;
    enabled: boolean;
    muted: boolean;
    volume: number;
    fadeInSec: number;
    fadeOutSec: number;
    loop: boolean;
    trimStartSec: number;
    trimEndSec: number;
    startOffsetSec: number;
  } | null;
  duckingEnabled?: boolean;
  duckingReductionDb?: number; // e.g. -8
  includeVoice: boolean;
  includeMusic: boolean;
  includeSfx: boolean;
  targetSampleRate?: number;
}

/**
 * Renders any combination of Voice + Music + SFX tracks offline into a single
 * mastered AudioBuffer with genuine voice-activity RMS Auto-Ducking on the music bed.
 */
export async function renderMultitrackMixBuffer(
  opts: MultitrackMixOptions
): Promise<AudioBuffer> {
  const sampleRate = opts.targetSampleRate ?? 44100;

  let processedVoice: AudioBuffer | null = null;
  if (opts.includeVoice && opts.voiceBuffer && !opts.voiceMuted) {
    const cutVoice =
      opts.voiceCutRanges && opts.voiceCutRanges.length > 0
        ? await renderCutAudioBuffer(opts.voiceBuffer, opts.voiceCutRanges)
        : opts.voiceBuffer;
    processedVoice = await renderMasteredAudioBuffer(
      cutVoice,
      opts.voiceMastering,
      sampleRate
    );
  }

  const useMusic =
    opts.includeMusic &&
    Boolean(opts.musicTrack?.buffer) &&
    opts.musicTrack!.enabled &&
    !opts.musicTrack!.muted;
  const useSfx =
    opts.includeSfx &&
    Boolean(opts.sfxTrack?.buffer) &&
    opts.sfxTrack!.enabled &&
    !opts.sfxTrack!.muted;

  const computeTrackEffectiveDur = (
    track: NonNullable<MultitrackMixOptions["musicTrack"]>
  ): number => {
    const start = Math.max(0, Math.min(track.buffer.duration, track.trimStartSec || 0));
    const end = Math.max(
      start + 0.05,
      Math.min(
        track.buffer.duration,
        track.trimEndSec > 0 ? track.trimEndSec : track.buffer.duration
      )
    );
    return Math.max(0.05, end - start);
  };

  let totalDuration = processedVoice ? processedVoice.duration : 0;
  if (!processedVoice) {
    if (useMusic && opts.musicTrack) {
      totalDuration = Math.max(
        totalDuration,
        (opts.musicTrack.startOffsetSec || 0) + computeTrackEffectiveDur(opts.musicTrack)
      );
    }
    if (useSfx && opts.sfxTrack) {
      totalDuration = Math.max(
        totalDuration,
        (opts.sfxTrack.startOffsetSec || 0) + computeTrackEffectiveDur(opts.sfxTrack)
      );
    }
  } else {
    if (useSfx && opts.sfxTrack && !opts.sfxTrack.loop) {
      totalDuration = Math.max(
        totalDuration,
        (opts.sfxTrack.startOffsetSec || 0) + computeTrackEffectiveDur(opts.sfxTrack)
      );
    }
  }

  totalDuration = Math.max(0.25, totalDuration);
  const totalSamples = Math.max(64, Math.ceil(totalDuration * sampleRate));

  const renderAuxMono = async (
    track: NonNullable<MultitrackMixOptions["musicTrack"]>
  ): Promise<Float32Array> => {
    const srcRate = track.buffer.sampleRate;
    const monoSrc = mixToMono(track.buffer);
    const startSec = Math.max(0, Math.min(track.buffer.duration, track.trimStartSec || 0));
    const endSec = Math.max(
      startSec + 0.05,
      Math.min(
        track.buffer.duration,
        track.trimEndSec > 0 ? track.trimEndSec : track.buffer.duration
      )
    );
    const sStart = Math.floor(startSec * srcRate);
    const sEnd = Math.min(monoSrc.length, Math.ceil(endSec * srcRate));
    const trimmed = monoSrc.subarray(sStart, Math.max(sStart + 64, sEnd));

    const offline = new OfflineAudioContext(1, totalSamples, sampleRate);
    const clipBuf = offline.createBuffer(1, trimmed.length, srcRate);
    clipBuf.copyToChannel(new Float32Array(trimmed), 0);

    const src = offline.createBufferSource();
    src.buffer = clipBuf;
    src.loop = Boolean(track.loop);

    const gain = offline.createGain();
    const vol = Math.max(0, Math.min(1.5, track.volume ?? 0.35));
    const offset = Math.max(0, Math.min(totalDuration - 0.05, track.startOffsetSec || 0));
    const playDur = track.loop
      ? Math.max(0.05, totalDuration - offset)
      : Math.min(Math.max(0.05, totalDuration - offset), trimmed.length / srcRate);
    const fIn = Math.min(track.fadeInSec || 0, playDur * 0.45);
    const fOut = Math.min(track.fadeOutSec || 0, playDur * 0.45);

    if (fIn > 0.01) {
      gain.gain.setValueAtTime(0.0001, offset);
      gain.gain.linearRampToValueAtTime(vol, offset + fIn);
    } else {
      gain.gain.setValueAtTime(vol, offset);
    }

    if (fOut > 0.01) {
      const fOutStart = Math.max(offset + fIn, offset + playDur - fOut);
      gain.gain.setValueAtTime(vol, fOutStart);
      gain.gain.linearRampToValueAtTime(0.0001, offset + playDur);
    }

    src.connect(gain);
    gain.connect(offline.destination);
    src.start(offset, 0, playDur);

    const rendered = await offline.startRendering();
    return new Float32Array(rendered.getChannelData(0));
  };

  const outData = new Float32Array(totalSamples);
  const voiceData = processedVoice ? mixToMono(processedVoice) : null;
  const voiceVol = Math.max(0, Math.min(1.5, opts.voiceVolume ?? 1.0));

  if (voiceData) {
    const len = Math.min(totalSamples, voiceData.length);
    for (let i = 0; i < len; i++) {
      outData[i] += voiceData[i] * voiceVol;
    }
  }

  if (useMusic && opts.musicTrack) {
    const musicData = await renderAuxMono(opts.musicTrack);
    const applyDucking = Boolean(opts.duckingEnabled) && Boolean(voiceData);
    const duckLinear = Math.pow(
      10,
      Math.max(-24, Math.min(-1, opts.duckingReductionDb ?? -8)) / 20
    );

    if (applyDucking && voiceData) {
      // Real RMS envelope follower with smooth attack (35ms) and release (260ms)
      const attackCoeff = Math.exp(-1 / (sampleRate * 0.035));
      const releaseCoeff = Math.exp(-1 / (sampleRate * 0.26));
      let env = 0;
      let duckGain = 1.0;
      const threshold = 0.022;

      for (let i = 0; i < totalSamples; i++) {
        const vAbs = i < voiceData.length ? Math.abs(voiceData[i] * voiceVol) : 0;
        const coeff = vAbs > env ? attackCoeff : releaseCoeff;
        env = coeff * env + (1 - coeff) * vAbs;
        const targetDuck = env > threshold ? duckLinear : 1.0;
        const gainCoeff = targetDuck < duckGain ? attackCoeff : releaseCoeff;
        duckGain = gainCoeff * duckGain + (1 - gainCoeff) * targetDuck;
        outData[i] += musicData[i] * duckGain;
      }
    } else {
      for (let i = 0; i < totalSamples; i++) {
        outData[i] += musicData[i];
      }
    }
  }

  if (useSfx && opts.sfxTrack) {
    const sfxData = await renderAuxMono(opts.sfxTrack);
    for (let i = 0; i < totalSamples; i++) {
      outData[i] += sfxData[i];
    }
  }

  // Gentle broadcast soft-limiter to guarantee zero digital clipping
  for (let i = 0; i < totalSamples; i++) {
    const s = outData[i];
    if (s > 0.94 || s < -0.94) {
      outData[i] = Math.tanh(s);
    }
  }

  const outCtx = new OfflineAudioContext(1, totalSamples, sampleRate);
  const outBuf = outCtx.createBuffer(1, totalSamples, sampleRate);
  outBuf.copyToChannel(outData, 0);
  return outBuf;
}

export type ProceduralAmbientKind =
  | "rain"
  | "wind"
  | "river"
  | "room"
  | "thunder"
  | "soft-pad"
  | "melancholy-pad"
  | "dark-drone"
  | "warm-strings";

/**
 * Real Web Audio offline synthesis of clean, loopable ambient music pads & atmospheric SFX beds.
 */
export async function generateAmbientBedBuffer(
  kind: ProceduralAmbientKind,
  durationSec = 14
): Promise<AudioBuffer> {
  const sampleRate = 44100;
  // Free Mode: beds are generated up to 60 s and looped seamlessly in the mix
  // (renderMultitrackMixBuffer loops music tracks), so a bed covers a full
  // narration. The old 30 s cap made every bed look "only 14 s" in the UI.
  const clampedDur = Math.max(4, Math.min(60, durationSec));
  const length = Math.floor(sampleRate * clampedDur);
  const offline = new OfflineAudioContext(1, length, sampleRate);

  const createNoiseBuffer = () => {
    const buf = offline.createBuffer(1, length, sampleRate);
    const ch = buf.getChannelData(0);
    // Pink-ish noise via Paul Kellet's filter
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      ch[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
      b6 = white * 0.115926;
    }
    return buf;
  };

  const master = offline.createGain();
  master.gain.setValueAtTime(0.001, 0);
  master.gain.linearRampToValueAtTime(0.85, 0.9);
  master.gain.setValueAtTime(0.85, clampedDur - 0.9);
  master.gain.linearRampToValueAtTime(0.001, clampedDur);
  master.connect(offline.destination);

  if (
    kind === "rain" ||
    kind === "wind" ||
    kind === "river" ||
    kind === "room" ||
    kind === "thunder"
  ) {
    const src = offline.createBufferSource();
    src.buffer = createNoiseBuffer();

    const filter = offline.createBiquadFilter();
    if (kind === "rain") {
      filter.type = "bandpass";
      filter.frequency.value = 1850;
      filter.Q.value = 0.55;
    } else if (kind === "wind") {
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(360, 0);
      filter.frequency.linearRampToValueAtTime(680, clampedDur * 0.4);
      filter.frequency.linearRampToValueAtTime(290, clampedDur * 0.8);
      filter.frequency.linearRampToValueAtTime(420, clampedDur);
      filter.Q.value = 2.4;
    } else if (kind === "river") {
      filter.type = "lowpass";
      filter.frequency.value = 1100;
      filter.Q.value = 0.7;
    } else if (kind === "thunder") {
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(175, 0);
      filter.frequency.linearRampToValueAtTime(95, clampedDur * 0.65);
      filter.Q.value = 1.6;
    } else {
      // room ambience
      filter.type = "lowpass";
      filter.frequency.value = 520;
      filter.Q.value = 0.5;
    }

    const trimGain = offline.createGain();
    trimGain.gain.value = kind === "room" ? 0.35 : kind === "thunder" ? 1.25 : 0.95;

    src.connect(filter);
    filter.connect(trimGain);
    trimGain.connect(master);
    src.start(0);
  } else {
    // Musical ambient pads / drones
    const chords: Record<string, number[]> = {
      "soft-pad": [130.81, 196.0, 246.94, 293.66], // Cmaj9
      "warm-strings": [146.83, 220.0, 277.18, 329.63], // Dmaj7
      "melancholy-pad": [110.0, 164.81, 220.0, 261.63], // Am
      "dark-drone": [65.41, 98.0, 130.81, 155.56], // Cm dark low drone
    };
    const freqs = chords[kind] ?? chords["soft-pad"];

    const lpf = offline.createBiquadFilter();
    lpf.type = "lowpass";
    lpf.frequency.value = kind === "dark-drone" ? 420 : 950;
    lpf.Q.value = 0.8;
    lpf.connect(master);

    freqs.forEach((f, idx) => {
      const osc = offline.createOscillator();
      osc.type = idx % 2 === 0 ? "sine" : "triangle";
      osc.frequency.value = f;

      const lfo = offline.createOscillator();
      lfo.type = "sine";
      lfo.frequency.value = 0.14 + idx * 0.05;
      const lfoGain = offline.createGain();
      lfoGain.gain.value = f * 0.004;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      const g = offline.createGain();
      g.gain.value = (kind === "dark-drone" ? 0.22 : 0.16) / freqs.length;

      osc.connect(g);
      g.connect(lpf);
      osc.start(0);
      lfo.start(0);
    });
  }

  return offline.startRendering();
}

