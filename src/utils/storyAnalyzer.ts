import {
  EMOTION_TAGS,
  EXPRESSIVE_VOCAL_CUES,
  MAX_ECONOMY_WORDS,
  VOICE_DELIVERY_TAGS,
} from "../data/presets";
import type { DialogueLine, StudioCharacter, TtsModel } from "../types/voice";

export interface StoryCharacterEntry {
  key: string;
  name: string;
  banglaName?: string;
  matchedCharacter: StudioCharacter | null;
  turnCount: number;
  wordCount: number;
  emotions: string[];
  isFallbackNarrator: boolean;
}

export interface StoryCastAnalysis {
  entries: StoryCharacterEntry[];
  totalCharacters: number;
  unassignedCount: number;
  totalTurns: number;
  totalChars: number;
  totalWords: number;
  chunkCount: number;
  estimatedApiCalls: number;
  dualSpeakerEligible: boolean;
  usesDualSpeakerShortcut: boolean;
}

function normalizeKey(raw: string): string {
  return raw.trim().replace(/[_\s]+/g, " ").toLowerCase();
}

const KNOWN_EMOTION_CANONICAL = new Map<string, string>();
for (const item of EMOTION_TAGS) {
  KNOWN_EMOTION_CANONICAL.set(normalizeKey(item.tag), item.tag);
  KNOWN_EMOTION_CANONICAL.set(item.tag.toLowerCase(), item.tag);
}
for (const item of VOICE_DELIVERY_TAGS) {
  KNOWN_EMOTION_CANONICAL.set(normalizeKey(item.tag), item.tag);
  KNOWN_EMOTION_CANONICAL.set(item.tag.toLowerCase(), item.tag);
}
// Common aliases & server-supported delivery/emotion tags matching server.ts
const EXTRA_SERVER_TAGS: Array<[string, string]> = [
  ["narrator", "Narrator"],
  ["loud", "Loud"],
  ["shouting", "Shouting"],
  ["robotic", "Robotic"],
  ["joy", "Warm_Joy"],
  ["warm joy", "Warm_Joy"],
  ["warm_joy", "Warm_Joy"],
  ["angry", "Furious"],
  ["sad", "Melancholy"],
  ["storytelling", "Storytelling"],
  ["normal narration", "Normal_Narration"],
  ["normal_narration", "Normal_Narration"],
  ["stage like", "Stage_Like"],
  ["stage_like", "Stage_Like"],
];
for (const [k, v] of EXTRA_SERVER_TAGS) {
  KNOWN_EMOTION_CANONICAL.set(k, v);
  KNOWN_EMOTION_CANONICAL.set(normalizeKey(k), v);
}

const RESERVED_NON_CHAR = new Set<string>([
  ...KNOWN_EMOTION_CANONICAL.keys(),
  "pause",
  "break",
  "silence",
  "breath",
  "laugh",
  "gasp",
  "sigh",
  "chuckle",
  "whisper",
  "sob",
  "giggle",
  "cough",
  "yawn",
  "groan",
  "pant",
  "sniff",
  "cry",
  "hum",
  "throat",
  ...EXPRESSIVE_VOCAL_CUES.map((c) =>
    normalizeKey(c.token.replace(/[<>\[\]|]/g, ""))
  ),
]);

function isPauseTag(tagName: string): boolean {
  return /^(?:pause|break|silence)\s*[:=]?\s*\d*(?:\.\d+)?\s*(?:s|sec|ms)?$/i.test(
    tagName.trim()
  );
}

/**
 * Counts only spoken words (ignores XML/bracket/pipe tags) — mirrors server/longAudioEngine.ts.
 */
export function countSpokenWords(text: string): number {
  const cleaned = text
    .replace(/<\/?[^<>\n]{1,48}>/g, " ")
    .replace(/\[[^\[\]\n]{1,48}\]/g, " ")
    .replace(/\|[a-z]+\|/gi, " ")
    .trim();
  return cleaned ? cleaned.split(/\s+/).length : 0;
}

function extractEmotionsFromText(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const re = /<([^/<>\n]{1,40})>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const raw = (m[1] || "").trim();
    const canonical =
      KNOWN_EMOTION_CANONICAL.get(normalizeKey(raw)) ||
      KNOWN_EMOTION_CANONICAL.get(raw.toLowerCase());
    if (canonical && !seen.has(canonical)) {
      seen.add(canonical);
      found.push(canonical);
    }
  }
  return found;
}

/**
 * Mirrors server/longAudioEngine.ts smart-boundary 800-word chunker (0 API calls).
 * Priority near 800 words: line break -> sentence end (। . ? !) -> comma/dash/ellipsis/<pause> -> whitespace.
 */
function splitBlockByWordLimitClient(
  text: string,
  targetWords: number = MAX_ECONOMY_WORDS
): string[] {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  if (countSpokenWords(clean) <= targetWords) return [clean];

  const chunks: string[] = [];
  let remaining = clean;

  while (remaining.length > 0) {
    if (countSpokenWords(remaining) <= targetWords) {
      chunks.push(remaining.trim());
      break;
    }

    const tokenRe =
      /<\/?[^<>\n]{1,48}>|\[[^\[\]\n]{1,48}\]|\|[a-z]+\||\n+|\S+/gi;
    const minSearchWords = Math.max(120, targetWords - 140);
    const maxSearchWords = targetWords + 45;

    type Candidate = { pos: number; priority: number; dist: number };
    let best: Candidate | null = null;
    let fallbackPos = -1;
    let words = 0;
    let match: RegExpExecArray | null;

    while ((match = tokenRe.exec(remaining)) !== null) {
      const tok = match[0];
      const endPos = match.index + tok.length;

      const isTag =
        (tok.startsWith("<") && tok.endsWith(">")) ||
        (tok.startsWith("[") && tok.endsWith("]")) ||
        (tok.startsWith("|") && tok.endsWith("|"));
      const isNewline = tok.startsWith("\n");

      if (!isTag && !isNewline) {
        words += 1;
        if (words === targetWords) {
          fallbackPos = endPos;
        }
      }

      if (words >= minSearchWords && words <= maxSearchWords) {
        let priority = 0;
        if (isNewline) {
          priority = 4;
        } else if (!isTag && /[।.?!]["”’')]*$/.test(tok)) {
          priority = 3;
        } else if (
          /^<(?:pause|break|silence)\b/i.test(tok) ||
          (!isTag && /[,;—–\-…]$|\.{2,}$/.test(tok))
        ) {
          priority = 2;
        }

        if (priority > 0) {
          const dist = Math.abs(words - targetWords);
          if (
            !best ||
            priority > best.priority ||
            (priority === best.priority && dist < best.dist)
          ) {
            best = { pos: endPos, priority, dist };
          }
        }
      }

      if (words > maxSearchWords) break;
    }

    const cutPos = best?.pos ?? (fallbackPos > 0 ? fallbackPos : remaining.length);
    const piece = remaining.slice(0, cutPos).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(cutPos).trim();
  }

  return chunks;
}

function splitScriptIntoEconomyChunks(
  script: string,
  maxWords: number = MAX_ECONOMY_WORDS
): string[] {
  const clean = script.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  if (countSpokenWords(clean) <= maxWords) return [clean];

  const blocks = clean
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";
  let currentWords = 0;
  let activeCharacterTag: string | null = null;

  const trackActiveCharTag = (piece: string) => {
    const tagRe = /<(\/?)([^<>\n]{1,40})>/g;
    let m: RegExpExecArray | null;
    while ((m = tagRe.exec(piece)) !== null) {
      const isClose = m[1] === "/";
      const raw = (m[2] || "").trim();
      const norm = normalizeKey(raw);
      if (
        !raw ||
        isPauseTag(raw) ||
        RESERVED_NON_CHAR.has(norm) ||
        KNOWN_EMOTION_CANONICAL.has(norm) ||
        /[=:!?.,;]/.test(raw)
      ) {
        continue;
      }
      if (isClose) {
        if (activeCharacterTag && normalizeKey(activeCharacterTag) === norm) {
          activeCharacterTag = null;
        }
      } else {
        activeCharacterTag = raw;
      }
    }
  };

  const pushChunk = (body: string) => {
    const trimmed = body.trim();
    if (!trimmed) return;
    chunks.push(trimmed);
  };

  for (const block of blocks) {
    const blockWords = countSpokenWords(block);
    const taggedBlock =
      activeCharacterTag && !/^\s*<[^/<>\n]{1,40}>/.test(block)
        ? `<${activeCharacterTag}>\n${block}`
        : block;

    if (blockWords > maxWords) {
      if (current.trim()) {
        pushChunk(current);
        current = "";
        currentWords = 0;
      }
      const subParts = splitBlockByWordLimitClient(taggedBlock, maxWords);
      for (let i = 0; i < subParts.length; i++) {
        let piece = subParts[i];
        if (
          i > 0 &&
          activeCharacterTag &&
          !/^\s*<[^/<>\n]{1,40}>/.test(piece)
        ) {
          piece = `<${activeCharacterTag}> ${piece}`;
        }
        pushChunk(piece);
        trackActiveCharTag(piece);
      }
      continue;
    }

    if (currentWords > 0 && currentWords + blockWords > maxWords) {
      pushChunk(current);
      current = taggedBlock;
      currentWords = blockWords;
    } else {
      current = current ? `${current}\n\n${block}` : taggedBlock;
      currentWords += blockWords;
    }
    trackActiveCharTag(block);
  }

  if (current.trim()) {
    pushChunk(current);
  }

  return chunks;
}

type ParsedTurn = {
  key: string;
  name: string;
  banglaName?: string;
  matchedCharacter: StudioCharacter | null;
  isFallback: boolean;
  text: string;
};

function parseTurnsForChunk(
  chunkText: string,
  charLookup: Map<string, StudioCharacter>,
  activeCharacter: StudioCharacter
): ParsedTurn[] {
  const trimmed = chunkText.trim();
  if (!trimmed) return [];

  const tagRegex = /<(\/?)([^<>\n]{1,40})>|\[([^\[\]\n]{1,40})\]/g;
  const fallbackKey = `char:${activeCharacter.id}`;
  let currentSpeaker: Omit<ParsedTurn, "text"> = {
    key: fallbackKey,
    name: activeCharacter.name.trim() || "Narrator",
    banglaName: activeCharacter.banglaName?.trim() || undefined,
    matchedCharacter: activeCharacter,
    isFallback: true,
  };

  const rawTurns: ParsedTurn[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(trimmed)) !== null) {
    const isClosing = match[1] === "/";
    const rawTag = (match[2] || match[3] || "").trim();
    const norm = normalizeKey(rawTag);

    if (
      !rawTag ||
      isPauseTag(rawTag) ||
      RESERVED_NON_CHAR.has(norm) ||
      KNOWN_EMOTION_CANONICAL.has(norm)
    ) {
      continue;
    }

    const matchedChar = charLookup.get(norm) ?? null;
    const looksLikeCharTag =
      Boolean(matchedChar) ||
      (!/[=:!?.,;]/.test(rawTag) && rawTag.split(/\s+/).length <= 3);

    if (!looksLikeCharTag) {
      continue;
    }

    const span = trimmed.slice(cursor, match.index).trim();
    if (span && countSpokenWords(span) > 0) {
      rawTurns.push({ ...currentSpeaker, text: span });
    }

    if (isClosing) {
      currentSpeaker = {
        key: fallbackKey,
        name: activeCharacter.name.trim() || "Narrator",
        banglaName: activeCharacter.banglaName?.trim() || undefined,
        matchedCharacter: activeCharacter,
        isFallback: true,
      };
    } else if (matchedChar) {
      currentSpeaker = {
        key: `char:${matchedChar.id}`,
        name: matchedChar.name.trim() || rawTag,
        banglaName: matchedChar.banglaName?.trim() || undefined,
        matchedCharacter: matchedChar,
        isFallback: false,
      };
    } else {
      currentSpeaker = {
        key: `unassigned:${norm}`,
        name: rawTag,
        matchedCharacter: null,
        isFallback: false,
      };
    }

    cursor = match.index + match[0].length;
  }

  const tail = trimmed.slice(cursor).trim();
  if (tail && countSpokenWords(tail) > 0) {
    rawTurns.push({ ...currentSpeaker, text: tail });
  }

  const mergedTurns: ParsedTurn[] = [];
  for (const t of rawTurns) {
    const prev = mergedTurns[mergedTurns.length - 1];
    if (prev && prev.key === t.key) {
      prev.text = `${prev.text}\n${t.text}`;
    } else {
      mergedTurns.push({ ...t });
    }
  }

  if (mergedTurns.length === 0 && countSpokenWords(trimmed) > 0) {
    mergedTurns.push({
      key: fallbackKey,
      name: activeCharacter.name.trim() || "Narrator",
      banglaName: activeCharacter.banglaName?.trim() || undefined,
      matchedCharacter: activeCharacter,
      isFallback: true,
      text: trimmed,
    });
  }

  return mergedTurns;
}

/**
 * Analyzes a script locally with ZERO API calls to show:
 * - Total characters, total words, 800-word Max Economy chunk count
 * - Every character in the story, their turns & emotions
 * - Exact estimated API call count (including 2-speaker 1-call shortcut on Voice Design & zero pause splits)
 */
export function analyzeStoryCast(
  script: string,
  characters: StudioCharacter[],
  activeCharacter: StudioCharacter,
  selectedModel: TtsModel = "gemini-3.8-flash-lite-tts"
): StoryCastAnalysis {
  const trimmed = script.trim();
  if (!trimmed) {
    return {
      entries: [],
      totalCharacters: 0,
      unassignedCount: 0,
      totalTurns: 0,
      totalChars: 0,
      totalWords: 0,
      chunkCount: 0,
      estimatedApiCalls: 0,
      dualSpeakerEligible: false,
      usesDualSpeakerShortcut: false,
    };
  }

  const charLookup = new Map<string, StudioCharacter>();
  for (const c of characters) {
    for (const alias of [c.name, c.banglaName]) {
      const clean = (alias || "").trim();
      if (!clean) continue;
      const norm = normalizeKey(clean);
      if (norm && !RESERVED_NON_CHAR.has(norm) && !charLookup.has(norm)) {
        charLookup.set(norm, c);
      }
    }
  }

  const totalChars = script.length;
  const totalWords = countSpokenWords(trimmed);
  const chunks = splitScriptIntoEconomyChunks(trimmed, MAX_ECONOMY_WORDS);

  // Full-script character & turn aggregation
  const fullTurns = parseTurnsForChunk(trimmed, charLookup, activeCharacter);
  const entryMap = new Map<string, StoryCharacterEntry>();

  for (const turn of fullTurns) {
    const words = countSpokenWords(turn.text);
    const turnEmotions = extractEmotionsFromText(turn.text);
    const existing = entryMap.get(turn.key);
    if (existing) {
      existing.turnCount += 1;
      existing.wordCount += words;
      for (const em of turnEmotions) {
        if (!existing.emotions.includes(em)) {
          existing.emotions.push(em);
        }
      }
      if (!turn.isFallback) existing.isFallbackNarrator = false;
    } else {
      entryMap.set(turn.key, {
        key: turn.key,
        name: turn.name,
        banglaName: turn.banglaName,
        matchedCharacter: turn.matchedCharacter,
        turnCount: 1,
        wordCount: words,
        emotions: [...turnEmotions],
        isFallbackNarrator: turn.isFallback,
      });
    }
  }

  // Exact per-800-word-chunk API call estimation (pauses <= 2s NEVER split calls!)
  let estimatedApiCalls = 0;
  let anyChunkDualEligible = false;
  let anyChunkUsedDual = false;

  for (const chunk of chunks) {
    const chunkTurns = parseTurnsForChunk(chunk, charLookup, activeCharacter);
    if (chunkTurns.length === 0) continue;
    const distinctKeys = new Set(chunkTurns.map((t) => t.key));
    if (distinctKeys.size === 2 && chunkTurns.length >= 2) {
      anyChunkDualEligible = true;
      if (selectedModel === "gemini-3.8-flash-tts") {
        anyChunkUsedDual = true;
        estimatedApiCalls += 1;
        continue;
      }
    }
    estimatedApiCalls += chunkTurns.length;
  }

  const entries = Array.from(entryMap.values());
  const unassignedCount = entries.filter((e) => !e.matchedCharacter).length;

  return {
    entries,
    totalCharacters: entries.length,
    unassignedCount,
    totalTurns: fullTurns.length,
    totalChars,
    totalWords,
    chunkCount: chunks.length,
    estimatedApiCalls: Math.max(totalWords > 0 ? 1 : 0, estimatedApiCalls),
    dualSpeakerEligible: anyChunkDualEligible,
    usesDualSpeakerShortcut: anyChunkUsedDual,
  };
}

/**
 * Zero-API-call pre-generation estimator for Multi-Character Dialogue mode.
 * Mirrors server/longAudioEngine.ts 800-word dialogue batching and 2-speaker 1-call shortcut.
 */
export function analyzeDialogueCast(
  lines: DialogueLine[],
  characters: StudioCharacter[],
  selectedModel: TtsModel = "gemini-3.8-flash-lite-tts"
): StoryCastAnalysis {
  const activeLines = lines.filter((l) => l.text.trim().length > 0);
  if (activeLines.length === 0) {
    return {
      entries: [],
      totalCharacters: 0,
      unassignedCount: 0,
      totalTurns: 0,
      totalChars: 0,
      totalWords: 0,
      chunkCount: 0,
      estimatedApiCalls: 0,
      dualSpeakerEligible: false,
      usesDualSpeakerShortcut: false,
    };
  }

  const resolveChar = (line: DialogueLine): StudioCharacter | null => {
    if (line.characterId) {
      const byId = characters.find((c) => c.id === line.characterId);
      if (byId) return byId;
    }
    const norm = normalizeKey(line.speaker);
    return (
      characters.find(
        (c) =>
          normalizeKey(c.name) === norm ||
          (c.banglaName && normalizeKey(c.banglaName) === norm)
      ) ??
      characters[0] ??
      null
    );
  };

  // Batch into <= 800-word chunks (mirrors splitDialogueIntoChunks)
  const batches: Array<Array<{ key: string; text: string }>> = [];
  let currentBatch: Array<{ key: string; text: string }> = [];
  let currentWords = 0;

  let totalChars = 0;
  let totalWords = 0;
  const entryMap = new Map<string, StoryCharacterEntry>();
  let mergedTurnCount = 0;
  let prevSpeakerKey: string | null = null;

  for (const line of activeLines) {
    const text = line.text.trim();
    const matched = resolveChar(line);
    const key = matched ? `char:${matched.id}` : `unassigned:${normalizeKey(line.speaker)}`;
    const words = countSpokenWords(text);
    const emotions = extractEmotionsFromText(text);

    totalChars += text.length;
    totalWords += words;

    if (key !== prevSpeakerKey) {
      mergedTurnCount += 1;
      prevSpeakerKey = key;
    }

    const existing = entryMap.get(key);
    if (existing) {
      existing.turnCount += 1;
      existing.wordCount += words;
      for (const em of emotions) {
        if (!existing.emotions.includes(em)) existing.emotions.push(em);
      }
    } else {
      entryMap.set(key, {
        key,
        name: matched?.name.trim() || line.speaker || "Character",
        banglaName: matched?.banglaName?.trim() || undefined,
        matchedCharacter: matched,
        turnCount: 1,
        wordCount: words,
        emotions: [...emotions],
        isFallbackNarrator: false,
      });
    }

    if (currentBatch.length > 0 && currentWords + words > MAX_ECONOMY_WORDS) {
      batches.push(currentBatch);
      currentBatch = [];
      currentWords = 0;
    }
    currentBatch.push({ key, text });
    currentWords += words;
  }
  if (currentBatch.length > 0) batches.push(currentBatch);

  let estimatedApiCalls = 0;
  let anyDualEligible = false;
  let anyUsedDual = false;

  for (const batch of batches) {
    // Merge adjacent lines by same speaker inside batch
    const mergedKeys: string[] = [];
    for (const item of batch) {
      if (mergedKeys[mergedKeys.length - 1] !== item.key) {
        mergedKeys.push(item.key);
      }
    }
    const distinctKeys = new Set(mergedKeys);
    if (distinctKeys.size === 2 && mergedKeys.length >= 2) {
      anyDualEligible = true;
      if (selectedModel === "gemini-3.8-flash-tts") {
        anyUsedDual = true;
        estimatedApiCalls += 1;
        continue;
      }
    }
    estimatedApiCalls += mergedKeys.length;
  }

  const entries = Array.from(entryMap.values());
  return {
    entries,
    totalCharacters: entries.length,
    unassignedCount: entries.filter((e) => !e.matchedCharacter).length,
    totalTurns: mergedTurnCount,
    totalChars,
    totalWords,
    chunkCount: batches.length,
    estimatedApiCalls: Math.max(1, estimatedApiCalls),
    dualSpeakerEligible: anyDualEligible,
    usesDualSpeakerShortcut: anyUsedDual,
  };
}
