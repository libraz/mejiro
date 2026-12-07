import { normalizeText } from '../text.js';
import type { ChapterSource } from '../types.js';
import type { AnchorLocation } from './anchor.js';

/**
 * Options for {@link ChapterLayout.findText}.
 */
export interface FindTextOptions {
  /**
   * Match a string query case sensitively. A `RegExp` query keeps its own
   * flags and ignores this option.
   * @defaultValue false
   */
  caseSensitive?: boolean;
  /**
   * Cap on the number of matches returned, rounded down; it must be at least
   * `1`, and `Infinity` means no cap. Useful for incremental UIs that only render
   * the first N hits. Unlimited when omitted.
   */
  maxResults?: number;
}

/**
 * A single match returned by {@link ChapterLayout.findText}.
 *
 * Combines the in-chapter codepoint range with the resolved layout location
 * (spread / page / line / side) so callers can both highlight the match and
 * navigate to it.
 */
export interface SearchMatch extends AnchorLocation {
  /** Zero-based paragraph index containing the match. */
  paragraphIndex: number;
  /** Inclusive codepoint offset of the match start (anchor-compatible). */
  startIndex: number;
  /** Exclusive codepoint offset of the match end. */
  endIndex: number;
  /** The matched substring. */
  match: string;
}

/**
 * Options for {@link searchBook}.
 */
export interface SearchBookOptions {
  /**
   * Distinguish upper and lower case. Width and kana folding is controlled
   * separately by `foldWidthAndKana`.
   * @defaultValue false
   */
  caseSensitive?: boolean;
  /**
   * Treat full-width Latin letters and digits as their ASCII forms and katakana
   * as hiragana, so that `ａｂｃ` finds `abc` and `アイ` finds `あい`.
   * @defaultValue true
   */
  foldWidthAndKana?: boolean;
  /**
   * Cap on the number of matches returned, rounded down; it must be at least
   * `1`, and `Infinity` means no cap. A whole-book scan can return thousands of
   * hits, so unlike {@link ChapterLayout.findText}, which is unlimited, the
   * default is capped.
   * @defaultValue 200
   */
  maxResults?: number;
  /**
   * Code points of context kept on each side of a match, rounded down; it must
   * be at least `0`, and `Infinity` reaches the paragraph edge.
   * @defaultValue 24
   */
  contextLength?: number;
}

/**
 * A single match returned by {@link searchBook}.
 */
export interface BookSearchMatch {
  /** Zero-based index of the chapter in the searched list. */
  chapterIndex: number;
  /** Zero-based paragraph index containing the match. */
  paragraphIndex: number;
  /** Inclusive codepoint offset of the match start (anchor-compatible). */
  startIndex: number;
  /** Exclusive codepoint offset of the match end. */
  endIndex: number;
  /** The matched text as it appears in the book, before any folding. */
  match: string;
  /** Up to `contextLength` code points before the match, within its paragraph. */
  before: string;
  /** Up to `contextLength` code points after the match, within its paragraph. */
  after: string;
}

const DEFAULT_MAX_RESULTS = 200;
const DEFAULT_CONTEXT_LENGTH = 24;

/**
 * Reads a count option: `undefined` is `fallback`, anything not at least `min`
 * throws, and the rest is rounded down (`Infinity` stays unbounded).
 *
 * @throws RangeError `${label} must be at least ${min}` when the value is NaN or below `min`.
 */
export function countOption(
  value: number | undefined,
  min: number,
  fallback: number,
  label: string,
): number {
  if (value === undefined) return fallback;
  if (!(value >= min)) throw new RangeError(`${label} must be at least ${min}`);
  return Math.floor(value);
}

/** Distance from a fullwidth digit or Latin letter to its ASCII counterpart. */
const FULLWIDTH_TO_ASCII_OFFSET = 0xfee0;

/** Distance from a katakana letter to its hiragana counterpart. */
const KATAKANA_TO_HIRAGANA_OFFSET = 0x60;

/** Fullwidth digits, uppercase and lowercase Latin letters. */
function isFullwidthAlnum(code: number): boolean {
  return (
    (code >= 0xff10 && code <= 0xff19) ||
    (code >= 0xff21 && code <= 0xff3a) ||
    (code >= 0xff41 && code <= 0xff5a)
  );
}

/** Katakana letters ァ..ヶ and the iteration marks ヽヾ, which all have a hiragana pair. */
function isFoldableKatakana(code: number): boolean {
  return (code >= 0x30a1 && code <= 0x30f6) || code === 0x30fd || code === 0x30fe;
}

/** Maps one code point to one code point; never changes the length of the text. */
function foldCodePoint(char: string, caseSensitive: boolean, foldWidthAndKana: boolean): string {
  let folded = char;
  if (foldWidthAndKana) {
    const code = char.codePointAt(0) as number;
    if (isFullwidthAlnum(code)) {
      folded = String.fromCodePoint(code - FULLWIDTH_TO_ASCII_OFFSET);
    } else if (isFoldableKatakana(code)) {
      folded = String.fromCodePoint(code - KATAKANA_TO_HIRAGANA_OFFSET);
    }
  }
  if (!caseSensitive) {
    const lower = folded.toLowerCase();
    if (lower.length === folded.length) folded = lower;
  }
  return folded;
}

/**
 * Searches the text of every chapter for a plain string.
 *
 * Only paragraph text is searched: ruby readings are not part of it, and a match
 * never spans two paragraphs. Positions are NFC code point offsets, the unit anchors
 * use, so `{ paragraphIndex, charIndex: startIndex }` of a hit can be passed to the
 * layout's `locateAnchor` once its chapter is laid out. Matches do not overlap and come in reading order.
 *
 * @param chapters - Chapters in reading order.
 * @param query - Text to find; normalized to NFC. An empty query finds nothing.
 * @param options - See {@link SearchBookOptions}.
 * @returns At most `maxResults` matches.
 * @throws RangeError If `maxResults` is below 1 or `contextLength` is below 0, or either is NaN.
 */
export function searchBook(
  chapters: readonly ChapterSource[],
  query: string,
  options: SearchBookOptions = {},
): BookSearchMatch[] {
  const { caseSensitive = false, foldWidthAndKana = true } = options;
  const limit = countOption(options.maxResults, 1, DEFAULT_MAX_RESULTS, 'searchBook: maxResults');
  const contextLength = countOption(
    options.contextLength,
    0,
    DEFAULT_CONTEXT_LENGTH,
    'searchBook: contextLength',
  );
  const fold = (chars: readonly string[]): string =>
    chars.map((c) => foldCodePoint(c, caseSensitive, foldWidthAndKana)).join('');

  const needleChars = [...normalizeText(query)];
  if (needleChars.length === 0) return [];
  const needle = fold(needleChars);

  const results: BookSearchMatch[] = [];
  for (let chapterIndex = 0; chapterIndex < chapters.length; chapterIndex++) {
    const { paragraphs } = chapters[chapterIndex];
    for (let paragraphIndex = 0; paragraphIndex < paragraphs.length; paragraphIndex++) {
      const chars = [...normalizeText(paragraphs[paragraphIndex].text)];
      if (chars.length < needleChars.length) continue;
      const haystack = fold(chars);
      // Surrogate pairs make UTF-16 offsets differ from code point offsets.
      const offsets = haystack.length === chars.length ? null : codePointOffsets(chars);
      let from = haystack.indexOf(needle);
      while (from !== -1) {
        const startIndex = offsets ? offsets.get(from) : from;
        if (startIndex === undefined) {
          from = haystack.indexOf(needle, from + 1);
          continue;
        }
        const endIndex = startIndex + needleChars.length;
        results.push({
          chapterIndex,
          paragraphIndex,
          startIndex,
          endIndex,
          match: chars.slice(startIndex, endIndex).join(''),
          before: chars.slice(Math.max(0, startIndex - contextLength), startIndex).join(''),
          after: chars.slice(endIndex, endIndex + contextLength).join(''),
        });
        if (results.length >= limit) return results;
        from = haystack.indexOf(needle, from + needle.length);
      }
    }
  }
  return results;
}

/** Maps the UTF-16 offset where each code point starts to its code point index. */
function codePointOffsets(chars: readonly string[]): Map<number, number> {
  const offsets = new Map<number, number>();
  let position = 0;
  for (let i = 0; i < chars.length; i++) {
    offsets.set(position, i);
    position += chars[i].length;
  }
  return offsets;
}
