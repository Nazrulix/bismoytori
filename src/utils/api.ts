import type { UploadedLongAudio } from "../types/voice";

interface SafeJsonFailure {
  ok: false;
  looksLikeHtml: boolean;
  redirected: boolean;
  status: number;
  message: string;
}

type SafeJsonResult<T> = { ok: true; data: T } | SafeJsonFailure;

async function parseSafeJsonResponse<T>(
  response: Response
): Promise<SafeJsonResult<T>> {
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  const isFromOurApi = response.headers.get("x-bismoytori-api") === "1";
  const rawText = await response.text();
  const trimmed = rawText.trim();
  const looksLikeHtml =
    contentType.includes("text/html") ||
    trimmed.startsWith("<!") ||
    trimmed.startsWith("<html") ||
    trimmed.startsWith("<HTML");

  if (looksLikeHtml) {
    if (response.status === 413) {
      return {
        ok: false,
        looksLikeHtml: true,
        redirected: response.redirected,
        status: response.status,
        message:
          "The request payload was too large for a single transfer. Retrying with chunked streaming or please try again.",
      };
    }
    if (
      response.status === 502 ||
      response.status === 503 ||
      response.status === 504
    ) {
      return {
        ok: false,
        looksLikeHtml: true,
        redirected: response.redirected,
        status: response.status,
        message: `The voice studio server is waking up or busy (HTTP ${response.status}). Please try again in a few seconds.`,
      };
    }
    return {
      ok: false,
      looksLikeHtml: true,
      redirected: response.redirected,
      status: response.status,
      message:
        response.redirected || (!isFromOurApi && response.status === 200)
          ? "Your studio session refreshed while idle or the server restarted. Please reload this page once and try again."
          : `The voice studio server returned an unexpected response (HTTP ${response.status}). Please reload once and try again.`,
    };
  }

  let parsed: (T & { error?: string }) | null = null;
  try {
    parsed = trimmed ? (JSON.parse(trimmed) as T & { error?: string }) : null;
  } catch {
    return {
      ok: false,
      looksLikeHtml: false,
      redirected: response.redirected,
      status: response.status,
      message: `Received an unreadable response from the voice server (HTTP ${response.status}).`,
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      looksLikeHtml: false,
      redirected: response.redirected,
      status: response.status,
      message:
        parsed?.error ||
        `Voice request failed with status HTTP ${response.status}.`,
    };
  }

  if (!parsed) {
    return {
      ok: false,
      looksLikeHtml: false,
      redirected: response.redirected,
      status: response.status,
      message: "Voice server returned an empty response.",
    };
  }

  return { ok: true, data: parsed };
}

/**
 * Probes /api/health with progressive backoff when an upstream proxy returns
 * an HTML wake-up/splash page during container cold-start or restart.
 */
async function waitForApiHealth(): Promise<boolean> {
  const delaysMs = [600, 1100, 1700, 2400, 3200];
  for (const delay of delaysMs) {
    await new Promise((resolve) => setTimeout(resolve, delay));
    try {
      const res = await fetch(`/api/health?_t=${Date.now()}`, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
      });
      const ct = (res.headers.get("content-type") || "").toLowerCase();
      if (res.ok && ct.includes("application/json")) {
        const body = (await res.json()) as { ok?: boolean };
        if (body?.ok) return true;
      }
    } catch {
      // Keep waiting until server finishes booting
    }
  }
  return false;
}

export async function postApiJson<T>(
  url: string,
  payload: unknown
): Promise<T> {
  const bodyStr = JSON.stringify(payload);
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, {
        method: "POST",
        credentials: "include",
        cache: "no-store",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        body: bodyStr,
      });
    } catch {
      if (attempt < maxAttempts) {
        await waitForApiHealth();
        continue;
      }
      throw new Error(
        "Could not reach the Bismoytori voice server. Please check your connection and try again."
      );
    }

    const result = await parseSafeJsonResponse<T>(response);
    if (result.ok) return result.data;

    if (
      result.status === 429 &&
      attempt < maxAttempts &&
      !/daily limit|billed API key/i.test(result.message)
    ) {
      const waitMs = attempt === 1 ? 3500 : 7500;
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      continue;
    }

    if (
      (result.looksLikeHtml ||
        result.status === 502 ||
        result.status === 503 ||
        result.status === 504) &&
      attempt < maxAttempts
    ) {
      await waitForApiHealth();
      continue;
    }

    throw new Error(result.message);
  }

  throw new Error("Could not reach the voice studio server. Please try again.");
}

export async function getApiJson<T>(url: string): Promise<T> {
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const sep = url.includes("?") ? "&" : "?";
    const freshUrl = `${url}${sep}_t=${Date.now()}`;

    let response: Response;
    try {
      response = await fetch(freshUrl, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
        headers: {
          Accept: "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
      });
    } catch {
      if (attempt < maxAttempts) {
        await waitForApiHealth();
        continue;
      }
      throw new Error(
        "Could not reach the Bismoytori voice server. Please try again."
      );
    }

    const result = await parseSafeJsonResponse<T>(response);
    if (result.ok) return result.data;

    if (
      (result.looksLikeHtml ||
        result.status === 502 ||
        result.status === 503 ||
        result.status === 504) &&
      attempt < maxAttempts
    ) {
      await waitForApiHealth();
      continue;
    }

    throw new Error(result.message);
  }

  throw new Error("Could not reach the voice studio server.");
}

/**
 * Streams a full book or long manuscript (up to 25 MB / 5,000,000+ Bangla chars)
 * in 512 KB UTF-8 chunks so full-book generation never hits proxy body limits.
 */
export async function uploadLargeScriptText(
  text: string,
  onProgress?: (percent: number, phase: string) => void
): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  onProgress?.(5, "Initializing full-book script stream...");

  const initRes = await postApiJson<{ scriptJobId: string }>(
    "/api/voice/script-upload/init",
    { totalBytes: bytes.byteLength }
  );

  const chunkSize = 512 * 1024; // 512 KB chunks
  const totalChunks = Math.max(1, Math.ceil(bytes.byteLength / chunkSize));

  for (let idx = 0; idx < totalChunks; idx++) {
    const start = idx * chunkSize;
    const end = Math.min(bytes.byteLength, start + chunkSize);
    const slice = bytes.subarray(start, end);

    let uploaded = false;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(
          `/api/voice/script-upload/chunk?scriptJobId=${encodeURIComponent(
            initRes.scriptJobId
          )}&index=${idx}`,
          {
            method: "POST",
            credentials: "include",
            cache: "no-store",
            headers: {
              "Content-Type": "application/octet-stream",
              Accept: "application/json",
              "X-Requested-With": "XMLHttpRequest",
            },
            body: slice,
          }
        );
        const parsed = await parseSafeJsonResponse<{ ok: boolean }>(res);
        if (parsed.ok) {
          uploaded = true;
          break;
        }
        if (attempt === 3) {
          throw new Error(parsed.message);
        }
        await waitForApiHealth();
      } catch (err) {
        if (attempt === 3) throw err;
        await waitForApiHealth();
      }
    }

    if (!uploaded) {
      throw new Error("Failed to transfer a section of the book script.");
    }

    const pct = Math.min(98, Math.round(((idx + 1) / totalChunks) * 95));
    onProgress?.(
      pct,
      `Uploading manuscript (${idx + 1}/${totalChunks} blocks)...`
    );
  }

  onProgress?.(100, "Full book manuscript received");
  return initRes.scriptJobId;
}

/**
 * Streams any audio file (up to 60+ minutes / 600 MB) to the server in 4 MB binary
 * chunks so it never hits proxy body limits or browser memory ceilings.
 */
export async function uploadLargeAudioFile(
  file: Blob,
  fileName: string,
  onProgress?: (percent: number, phase: string) => void
): Promise<UploadedLongAudio> {
  onProgress?.(2, "Initializing long-audio upload...");
  const initRes = await postApiJson<{ jobId: string }>(
    "/api/voice/upload/init",
    {
      fileName,
      mimeType: file.type || "audio/mpeg",
      totalBytes: file.size,
    }
  );

  const chunkSize = 4 * 1024 * 1024; // 4 MB chunks
  const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));

  for (let idx = 0; idx < totalChunks; idx++) {
    const start = idx * chunkSize;
    const end = Math.min(file.size, start + chunkSize);
    const slice = file.slice(start, end);

    let uploaded = false;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetch(
          `/api/voice/upload/chunk?jobId=${encodeURIComponent(initRes.jobId)}&index=${idx}`,
          {
            method: "POST",
            credentials: "include",
            cache: "no-store",
            headers: {
              "Content-Type": "application/octet-stream",
              Accept: "application/json",
              "X-Requested-With": "XMLHttpRequest",
            },
            body: slice,
          }
        );

        const parsed = await parseSafeJsonResponse<{ ok: boolean }>(res);
        if (parsed.ok) {
          uploaded = true;
          break;
        }
        if (attempt === 3) {
          throw new Error(parsed.message);
        }
        await waitForApiHealth();
      } catch (err) {
        if (attempt === 3) throw err;
        await waitForApiHealth();
      }
    }

    if (!uploaded) {
      throw new Error("Upload chunk failed.");
    }

    const pct = Math.min(90, Math.round(((idx + 1) / totalChunks) * 90));
    onProgress?.(pct, `Uploading audio (${idx + 1}/${totalChunks} chunks)...`);
  }

  onProgress?.(94, "Analyzing waveform & duration...");
  const completed = await postApiJson<UploadedLongAudio>(
    "/api/voice/upload/complete",
    { jobId: initRes.jobId }
  );
  onProgress?.(100, "Upload ready");
  return completed;
}
