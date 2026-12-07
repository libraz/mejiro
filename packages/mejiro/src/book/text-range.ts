import { normalizeText } from '../text.js';
import type { ChapterSource } from '../types.js';
import { type AnchorRange, type InChapterAnchor, orderAnchorRange } from './anchor.js';
import { countOption } from './search.js';
import { toIndex } from './to-index.js';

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

/** Normalized code points of a chapter's paragraphs, read on first use. */
function codePointReader(chapter: ChapterSource): (index: number) => string[] {
  const cache = new Map<number, string[]>();
  return (index) => {
    let cps = cache.get(index);
    if (!cps) {
      cps = [...normalizeText(chapter.paragraphs[index].text)];
      cache.set(index, cps);
    }
    return cps;
  };
}

/**
 * Clamps an anchor to the chapter: a negative paragraph is the chapter start,
 * one past the last paragraph is the end of the last paragraph.
 */
function resolve(
  count: number,
  codePoints: (index: number) => string[],
  anchor: InChapterAnchor,
): InChapterAnchor {
  const paragraphIndex = toIndex(anchor.paragraphIndex);
  if (paragraphIndex < 0) return { paragraphIndex: 0, charIndex: 0 };
  if (paragraphIndex >= count) {
    const last = count - 1;
    return { paragraphIndex: last, charIndex: codePoints(last).length };
  }
  const charIndex = Math.min(
    codePoints(paragraphIndex).length,
    Math.max(0, toIndex(anchor.charIndex)),
  );
  return { paragraphIndex, charIndex };
}

/**
 * Returns the text of a range within one chapter.
 *
 * Positions are NFC code point offsets, the unit anchors use. Paragraphs the range
 * crosses are joined with `\n`.
 *
 * @param chapter - The chapter the range belongs to.
 * @param range - Half-open range; `start` and `end` may be given in either order, and
 *   positions outside the chapter snap to its nearest edge, and a `NaN` part counts as 0.
 * @returns The text, or an empty string for an empty range or a chapter without paragraphs.
 */
export function textOfRange(chapter: ChapterSource, range: AnchorRange): string {
  const count = chapter.paragraphs.length;
  if (count === 0) return '';
  const codePoints = codePointReader(chapter);
  const { start: from, end: to } = orderAnchorRange({
    start: resolve(count, codePoints, range.start),
    end: resolve(count, codePoints, range.end),
  });
  if (from.paragraphIndex === to.paragraphIndex) {
    return codePoints(from.paragraphIndex).slice(from.charIndex, to.charIndex).join('');
  }
  const parts = [codePoints(from.paragraphIndex).slice(from.charIndex).join('')];
  for (let i = from.paragraphIndex + 1; i < to.paragraphIndex; i++) {
    parts.push(codePoints(i).join(''));
  }
  parts.push(codePoints(to.paragraphIndex).slice(0, to.charIndex).join(''));
  return parts.join('\n');
}

/**
 * Returns the text that starts at an anchor, for showing a bookmark or search hit in a list.
 *
 * The excerpt stops at the end of the anchor's paragraph.
 *
 * @param chapter - The chapter the anchor belongs to.
 * @param anchor - Start position; out-of-range parts snap to the nearest edge of the chapter, and a `NaN` part counts as 0.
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
  const total = chapter.paragraphs.length;
  if (total === 0) return '';
  const codePoints = codePointReader(chapter);
  const { paragraphIndex, charIndex } = resolve(total, codePoints, anchor);
  return codePoints(paragraphIndex)
    .slice(charIndex, charIndex + count)
    .join('');
}
