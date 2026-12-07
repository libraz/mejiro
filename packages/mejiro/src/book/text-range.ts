import { normalizeText } from '../text.js';
import type { ChapterSource } from '../types.js';
import type { AnchorRange, InChapterAnchor } from './anchor.js';
import { countOption } from './search.js';

/** Default length of {@link excerptAt}, in code points. */
const DEFAULT_EXCERPT_LENGTH = 30;

/** Options of {@link excerptAt}. */
export interface ExcerptOptions {
  /**
   * Code points in the whole excerpt, rounded down; it must be at least `0`,
   * and `Infinity` reaches the paragraph end.
   * @defaultValue 30
   */
  length?: number;
}

/** A position resolved against the chapter's paragraphs. */
interface ResolvedAnchor {
  paragraph: number;
  char: number;
}

function toIndex(value: number): number {
  return Number.isNaN(value) ? 0 : Math.floor(value);
}

/**
 * Clamps an anchor to the chapter: a negative paragraph is the chapter start,
 * one past the last paragraph is the end of the last paragraph.
 */
function resolve(paragraphs: readonly string[][], anchor: InChapterAnchor): ResolvedAnchor {
  const paragraph = toIndex(anchor.paragraphIndex);
  if (paragraph < 0) return { paragraph: 0, char: 0 };
  if (paragraph >= paragraphs.length) {
    const last = paragraphs.length - 1;
    return { paragraph: last, char: paragraphs[last].length };
  }
  const char = Math.min(paragraphs[paragraph].length, Math.max(0, toIndex(anchor.charIndex)));
  return { paragraph, char };
}

function codePointsOf(chapter: ChapterSource): string[][] {
  return chapter.paragraphs.map((p) => [...normalizeText(p.text)]);
}

/**
 * Returns the text of a range within one chapter.
 *
 * Positions are NFC code point offsets, the unit anchors use. Paragraphs the range
 * crosses are joined with `\n`.
 *
 * @param chapter - The chapter the range belongs to.
 * @param range - Half-open range; `start` and `end` may be given in either order, and
 *   positions outside the chapter snap to its nearest edge.
 * @returns The text, or an empty string for an empty range or a chapter without paragraphs.
 */
export function textOfRange(chapter: ChapterSource, range: AnchorRange): string {
  const paragraphs = codePointsOf(chapter);
  if (paragraphs.length === 0) return '';
  let from = resolve(paragraphs, range.start);
  let to = resolve(paragraphs, range.end);
  if (from.paragraph > to.paragraph || (from.paragraph === to.paragraph && from.char > to.char)) {
    [from, to] = [to, from];
  }
  if (from.paragraph === to.paragraph) {
    return paragraphs[from.paragraph].slice(from.char, to.char).join('');
  }
  const parts = [paragraphs[from.paragraph].slice(from.char).join('')];
  for (let i = from.paragraph + 1; i < to.paragraph; i++) parts.push(paragraphs[i].join(''));
  parts.push(paragraphs[to.paragraph].slice(0, to.char).join(''));
  return parts.join('\n');
}

/**
 * Returns the text that starts at an anchor, for showing a bookmark or search hit in a list.
 *
 * The excerpt stops at the end of the anchor's paragraph.
 *
 * @param chapter - The chapter the anchor belongs to.
 * @param anchor - Start position; out-of-range parts snap to the nearest edge of the chapter.
 * @param options - See {@link ExcerptOptions}.
 * @returns The excerpt, or an empty string at the end of a paragraph or in a chapter without paragraphs.
 * @throws RangeError If `length` is below 0 or NaN.
 */
export function excerptAt(
  chapter: ChapterSource,
  anchor: InChapterAnchor,
  options: ExcerptOptions = {},
): string {
  const count = countOption(options.length, 0, DEFAULT_EXCERPT_LENGTH, 'excerptAt: length');
  const paragraphs = codePointsOf(chapter);
  if (paragraphs.length === 0) return '';
  const { paragraph, char } = resolve(paragraphs, anchor);
  return paragraphs[paragraph].slice(char, char + count).join('');
}
