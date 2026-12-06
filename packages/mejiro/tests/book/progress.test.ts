import { describe, expect, it } from 'vitest';
import { createReadingProgress } from '../../src/book/progress.js';
import type { ChapterSource } from '../../src/types.js';

function chapter(...texts: string[]): ChapterSource {
  return { paragraphs: texts.map((text) => ({ text })) };
}

function at(chapterIndex: number, paragraphIndex: number, charIndex: number) {
  return { chapterIndex, paragraphIndex, charIndex };
}

// Chapter 0 weighs 3 + 2 = 5, chapter 1 has no text and weighs 1, chapter 2 weighs 5: 11 in all.
const BOOK = [chapter('あいう', 'えお'), chapter(), chapter('かきくけこ')];

describe('createReadingProgress charCount', () => {
  it('sums paragraph lengths and counts an empty chapter as 1', () => {
    expect(createReadingProgress(BOOK).charCount).toBe(11);
  });

  it('counts a chapter of empty paragraphs as 1', () => {
    expect(createReadingProgress([chapter('', '')]).charCount).toBe(1);
  });

  it('is 0 for no chapters', () => {
    expect(createReadingProgress([]).charCount).toBe(0);
  });

  it('counts NFC code points: combining marks and surrogate pairs', () => {
    expect(createReadingProgress([chapter('がき')]).charCount).toBe(2);
    expect(createReadingProgress([chapter('a𠮷b')]).charCount).toBe(3);
  });
});

describe('fractionAt', () => {
  const progress = createReadingProgress(BOOK);

  it.each([
    [at(0, 0, 0), 0],
    [at(0, 0, 2), 2 / 11],
    [at(0, 1, 0), 3 / 11],
    [at(0, 1, 2), 5 / 11],
    [at(1, 0, 0), 5 / 11],
    [at(2, 0, 0), 6 / 11],
    [at(2, 0, 5), 1],
  ])('maps %j to %s', (anchor, expected) => {
    expect(progress.fractionAt(anchor)).toBeCloseTo(expected, 12);
  });

  it.each([
    ['chapter past the end', at(9, 0, 0), 6 / 11],
    ['negative chapter', at(-1, 0, 0), 0],
    ['paragraph past the end', at(0, 99, 0), 3 / 11],
    ['negative paragraph', at(0, -4, 1), 1 / 11],
    ['char past the paragraph end', at(0, 0, 99), 3 / 11],
    ['negative char', at(0, 1, -5), 3 / 11],
    ['paragraph in a chapter without any', at(1, 5, 5), 5 / 11],
    ['fractional char index', at(0, 0, 1.9), 1 / 11],
    ['fractional paragraph index', at(0, 1.9, 0), 3 / 11],
    ['fractional chapter index', at(1.9, 0, 0), 5 / 11],
    ['NaN positions', at(Number.NaN, Number.NaN, Number.NaN), 0],
    ['infinite chapter', at(Number.POSITIVE_INFINITY, 0, 0), 6 / 11],
    ['negative infinite char', at(0, 0, Number.NEGATIVE_INFINITY), 0],
    ['infinite char', at(0, 0, Number.POSITIVE_INFINITY), 3 / 11],
  ])('snaps %s', (_name, anchor, expected) => {
    expect(progress.fractionAt(anchor)).toBeCloseTo(expected, 12);
  });

  it('is 0 for a book without chapters', () => {
    expect(createReadingProgress([]).fractionAt(at(0, 0, 0))).toBe(0);
    expect(createReadingProgress([]).fractionAt(at(3, 2, 1))).toBe(0);
  });

  it('counts a surrogate pair as one position', () => {
    const p = createReadingProgress([chapter('a𠮷b')]);
    expect(p.fractionAt(at(0, 0, 2))).toBeCloseTo(2 / 3, 12);
    expect(p.fractionAt(at(0, 0, 3))).toBe(1);
  });
});

describe('anchorAt', () => {
  const progress = createReadingProgress(BOOK);

  it.each([
    [0, at(0, 0, 0)],
    [0.25, at(0, 0, 2)],
    [0.3, at(0, 1, 0)],
    [0.5, at(1, 0, 0)],
    [0.9, at(2, 0, 3)],
    [1, at(2, 0, 5)],
  ])('maps %s to %j', (fraction, expected) => {
    expect(progress.anchorAt(fraction)).toEqual(expected);
  });

  it.each([
    [-0.5, at(0, 0, 0)],
    [Number.NEGATIVE_INFINITY, at(0, 0, 0)],
    [Number.NaN, at(0, 0, 0)],
    [Number.POSITIVE_INFINITY, at(0, 0, 0)],
    [1.5, at(2, 0, 5)],
  ])('clamps or defaults %s to %j', (fraction, expected) => {
    expect(progress.anchorAt(fraction)).toEqual(expected);
  });

  it('returns the origin for no chapters', () => {
    const empty = createReadingProgress([]);
    expect(empty.anchorAt(0)).toEqual(at(0, 0, 0));
    expect(empty.anchorAt(1)).toEqual(at(0, 0, 0));
  });

  it('reaches a chapter with no text', () => {
    const p = createReadingProgress([chapter('あ'), chapter(), chapter('い')]);
    // Weights 1, 1, 1: the middle third is the empty chapter.
    expect(p.anchorAt(0.5).chapterIndex).toBe(1);
  });

  it('counts a surrogate pair as one position', () => {
    const p = createReadingProgress([chapter('a𠮷b')]);
    expect(p.anchorAt(0.5)).toEqual(at(0, 0, 1));
    expect(p.anchorAt(1)).toEqual(at(0, 0, 3));
  });

  it('round-trips through fractionAt on exact eighths', () => {
    const p = createReadingProgress([chapter('あいう', 'えお'), chapter('かきく')]);
    expect(p.charCount).toBe(8);
    for (let k = 0; k <= 8; k++) {
      expect(p.fractionAt(p.anchorAt(k / 8))).toBe(k / 8);
    }
  });

  it('ends on the last paragraph of the last chapter', () => {
    const p = createReadingProgress([chapter('あ'), chapter('い', 'うえ')]);
    expect(p.anchorAt(1)).toEqual(at(1, 1, 2));
  });
});
