/**
 * Per-part character assignment (v7).
 *
 * A "section" is one paragraph block of the script (blocks are separated
 * by blank lines — the same unit the story chunker works with). Each
 * section can be assigned to one of the 5 studio characters, so the
 * generated audio has a clearly audible difference between parts.
 *
 * Storage: the assignment lives IN the script text itself, as a character
 * wrapper tag around the block, e.g.
 *
 *   <Ananya>
 *   ভয় পেয়ো না, আমি আছি।
 *   </Ananya>
 *
 * That means it needs no separate state: it is saved with the project
 * (the script is what gets saved), it is visible in the editor (the
 * character tag is highlighted violet), Story Cast already lists it as a
 * turn, and — since v7 — the free generation engine switches voice per
 * section (see freeEngine.ts: splitScriptIntoChunks keeps the character
 * on each chunk, and synthesizeChunkFree switches voice per segment).
 * Sections with no wrapper are spoken by the default narrator.
 */

export interface ScriptSection {
  /** 0-based section number, in script order. */
  index: number;
  /** Character offset of the block in the script (start of the block). */
  start: number;
  /** Character offset just past the block (before the blank-line separator). */
  end: number;
  /** The block text exactly as written (may include its wrapper tags). */
  text: string;
  /** First ~60 characters of spoken text, for the picker preview. */
  preview: string;
  /** Spoken word count (tags ignored). */
  words: number;
  /** Tag name wrapping this section, e.g. "Ananya", or null = default narrator. */
  characterTag: string | null;
}

const WRAPPER_RE = /^\s*<([^<>\s/][^<>\n]{0,40})>\s*\n?([\s\S]*?)\n?\s*<\/\1>\s*$/;

function stripTagsForCount(text: string): string {
  return text
    .replace(/<[^>\n]{1,64}>/g, " ")
    .replace(/\[[^\]\n]{1,48}\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Split the script into paragraph blocks, keeping exact offsets. */
export function splitScriptIntoSections(script: string): ScriptSection[] {
  const sections: ScriptSection[] = [];
  const sepRe = /\n[ \t]*\n/g;
  let start = 0;
  let index = 0;
  let m: RegExpExecArray | null;
  const push = (text: string, s: number, e: number) => {
    if (!text.trim()) return;
    const wrapped = text.match(WRAPPER_RE);
    const spoken = wrapped ? wrapped[2] : text;
    const plain = stripTagsForCount(spoken);
    sections.push({
      index: index++,
      start: s,
      end: e,
      text,
      preview: plain.slice(0, 60),
      words: plain ? plain.split(/\s+/).length : 0,
      characterTag: wrapped ? wrapped[1].trim() : null,
    });
  };
  while ((m = sepRe.exec(script)) !== null) {
    push(script.slice(start, m.index), start, m.index);
    start = m.index + m[0].length;
  }
  push(script.slice(start), start, script.length);
  return sections;
}

/**
 * Assign a character to one section (or null to remove the assignment and
 * go back to the default narrator). Only that section's wrapper tags
 * change — every other character of the script is byte-identical.
 */
export function setSectionCharacter(
  script: string,
  sectionIndex: number,
  characterTag: string | null
): string {
  const sections = splitScriptIntoSections(script);
  const section = sections[sectionIndex];
  if (!section) return script;
  if ((section.characterTag ?? null) === (characterTag ?? null)) return script;

  // Unwrap the existing wrapper, if any, keeping the inner text exact.
  let inner = section.text;
  const wrapped = section.text.match(WRAPPER_RE);
  if (wrapped) inner = wrapped[2];

  const replacement = characterTag
    ? `<${characterTag}>\n${inner.trim()}\n</${characterTag}>`
    : inner;

  return script.slice(0, section.start) + replacement + script.slice(section.end);
}
