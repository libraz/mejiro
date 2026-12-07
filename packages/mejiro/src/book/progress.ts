import { normalizeText } from '../text.js';
import type { ChapterSource } from '../types.js';
import type { ReadingAnchor } from './anchor.js';

/** Maps reading positions to a fraction of the whole book, by character count. */
export interface ReadingProgress {
  /** Denominator of the fractions: NFC code points, with each empty chapter counted as 1. */
  readonly weight: number;
  /**
   * Converts an anchor to a fraction.
   *
   * @param anchor - Reading position; out-of-range parts snap to the nearest valid position, fractions are floored and a `NaN` part counts as 0.
   * @returns Fraction of the book before the anchor, 0..1; 0 for a book with no chapters.
   */
  fractionAt(anchor: ReadingAnchor): number;
  /**
   * Converts a fraction to an anchor.
   *
   * @param fraction - Fraction of the book, clamped to 0..1; non-finite is 0.
   * @returns The anchor at that point; 1 is the end of the last paragraph.
   */
  anchorAt(fraction: number): ReadingAnchor;
}

function codePointCount(text: string): number {
  return [...normalizeText(text)].length;
}

function clampIndex(value: number, max: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.min(max, Math.max(0, Math.floor(value)));
}

/**
 * Builds a character-count progress model of a book.
 *
 * Paragraph lengths are NFC code point counts, the unit anchors use. A chapter with no characters weighs 1 so that
 * it has a position of its own.
 *
 * @param chapters - Chapters in reading order.
 * @returns The progress model. It reads the chapters once and does not track later changes.
 */
export function createReadingProgress(chapters: readonly ChapterSource[]): ReadingProgress {
  const lengths = chapters.map((chapter) => chapter.paragraphs.map((p) => codePointCount(p.text)));
  const weights = lengths.map((paragraphs) => paragraphs.reduce((sum, n) => sum + n, 0) || 1);
  const starts: number[] = [];
  let weight = 0;
  for (const chapterWeight of weights) {
    starts.push(weight);
    weight += chapterWeight;
  }

  return {
    weight,
    fractionAt(anchor) {
      if (chapters.length === 0) return 0;
      const chapter = clampIndex(anchor.chapterIndex, chapters.length - 1);
      const paragraphs = lengths[chapter];
      const paragraph = clampIndex(anchor.paragraphIndex, Math.max(0, paragraphs.length - 1));
      let offset = starts[chapter];
      for (let i = 0; i < paragraph; i++) offset += paragraphs[i];
      offset += clampIndex(anchor.charIndex, paragraphs[paragraph] ?? 0);
      return Math.min(1, offset / weight);
    },
    anchorAt(fraction) {
      if (chapters.length === 0) return { chapterIndex: 0, paragraphIndex: 0, charIndex: 0 };
      const f = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
      const target = Math.floor(f * weight);
      let chapter = chapters.length - 1;
      for (let i = 0; i < chapters.length; i++) {
        if (target < starts[i] + weights[i]) {
          chapter = i;
          break;
        }
      }
      const paragraphs = lengths[chapter];
      let remaining = Math.min(target - starts[chapter], weights[chapter]);
      for (let i = 0; i < paragraphs.length; i++) {
        if (remaining < paragraphs[i] || i === paragraphs.length - 1) {
          return {
            chapterIndex: chapter,
            paragraphIndex: i,
            charIndex: Math.min(remaining, paragraphs[i]),
          };
        }
        remaining -= paragraphs[i];
      }
      return { chapterIndex: chapter, paragraphIndex: 0, charIndex: 0 };
    },
  };
}
