import { describe, expect, it } from 'vitest';
import { excerptAt, textOfRange } from '../../src/book/text-range.js';
import type { ChapterSource } from '../../src/types.js';

function chapter(...texts: string[]): ChapterSource {
  return { paragraphs: texts.map((text) => ({ text })) };
}

function at(paragraphIndex: number, charIndex: number) {
  return { paragraphIndex, charIndex };
}

const BOOK = chapter('あいうえお', 'かきく', '', 'さしすせそ');

describe('textOfRange', () => {
  it.each([
    ['inside a paragraph', at(0, 1), at(0, 4), 'いうえ'],
    ['the whole paragraph', at(0, 0), at(0, 5), 'あいうえお'],
    ['an empty range', at(0, 2), at(0, 2), ''],
    ['across two paragraphs', at(0, 3), at(1, 2), 'えお\nかき'],
    ['across an empty paragraph', at(1, 1), at(3, 2), 'きく\n\nさし'],
    ['from the end of a paragraph', at(0, 5), at(1, 1), '\nか'],
    ['to the start of a paragraph', at(0, 4), at(1, 0), 'お\n'],
    ['the whole chapter', at(0, 0), at(3, 5), 'あいうえお\nかきく\n\nさしすせそ'],
  ])('%s', (_name, start, end, expected) => {
    expect(textOfRange(BOOK, { start, end })).toBe(expected);
  });

  it('accepts the anchors in either order', () => {
    expect(textOfRange(BOOK, { start: at(1, 2), end: at(0, 3) })).toBe('えお\nかき');
    expect(textOfRange(BOOK, { start: at(0, 4), end: at(0, 1) })).toBe('いうえ');
  });

  it.each([
    ['a char past the paragraph end', at(0, 1), at(0, 99), 'いうえお'],
    ['a negative char', at(0, -4), at(0, 2), 'あい'],
    ['a fractional char', at(0, 1.9), at(0, 3.9), 'いう'],
    ['a NaN char', at(0, Number.NaN), at(0, 2), 'あい'],
    ['an infinite char', at(1, 1), at(1, Number.POSITIVE_INFINITY), 'きく'],
    ['a negative paragraph', at(-2, 3), at(0, 2), 'あい'],
    ['a paragraph past the end', at(3, 3), at(99, 0), 'せそ'],
    ['both past the end', at(7, 0), at(9, 0), ''],
  ])('snaps %s', (_name, start, end, expected) => {
    expect(textOfRange(BOOK, { start, end })).toBe(expected);
  });

  it('returns an empty string for a chapter without paragraphs', () => {
    expect(textOfRange(chapter(), { start: at(0, 0), end: at(1, 1) })).toBe('');
  });

  it('counts code points on NFC text, not UTF-16 units', () => {
    const c = chapter('a𠮷bがc');
    expect(textOfRange(c, { start: at(0, 1), end: at(0, 3) })).toBe('𠮷b');
    expect(textOfRange(c, { start: at(0, 3), end: at(0, 5) })).toBe('がc');
  });
});

describe('excerptAt', () => {
  it('takes the default 30 code points', () => {
    const c = chapter('あ'.repeat(40));
    expect([...excerptAt(c, at(0, 0))]).toHaveLength(30);
    expect([...excerptAt(c, at(0, 25))]).toHaveLength(15);
  });

  it.each([
    [3, 'いうえ'],
    [0, ''],
    [0.5, ''],
    [2.9, 'いう'],
    [1, 'い'],
    [99, 'いうえお'],
    [Number.POSITIVE_INFINITY, 'いうえお'],
  ])('length %s', (length, expected) => {
    expect(excerptAt(BOOK, at(0, 1), { length })).toBe(expected);
  });

  it.each([[-2], [Number.NaN], [Number.NEGATIVE_INFINITY]])(
    'throws RangeError for length %s',
    (length) => {
      expect(() => excerptAt(BOOK, at(0, 1), { length })).toThrow(
        new RangeError('excerptAt: length must be at least 0'),
      );
    },
  );

  it('stops at the end of the paragraph', () => {
    expect(excerptAt(BOOK, at(1, 1), { length: 10 })).toBe('きく');
  });

  it('is empty at the end of a paragraph, on an empty paragraph and in an empty chapter', () => {
    expect(excerptAt(BOOK, at(0, 5), { length: 5 })).toBe('');
    expect(excerptAt(BOOK, at(2, 0), { length: 5 })).toBe('');
    expect(excerptAt(chapter(), at(0, 0), { length: 5 })).toBe('');
  });

  it('snaps out-of-range anchors', () => {
    expect(excerptAt(BOOK, at(0, -3), { length: 2 })).toBe('あい');
    expect(excerptAt(BOOK, at(0, 99), { length: 2 })).toBe('');
    expect(excerptAt(BOOK, at(-1, 4), { length: 2 })).toBe('あい');
    expect(excerptAt(BOOK, at(9, 0), { length: 2 })).toBe('');
    expect(excerptAt(BOOK, at(0, 1.9), { length: 2 })).toBe('いう');
  });

  it('counts code points on NFC text', () => {
    expect(excerptAt(chapter('a𠮷b'), at(0, 1), { length: 2 })).toBe('𠮷b');
  });
});

describe('paragraph reads', () => {
  function counted(texts: string[]) {
    const reads = new Array<number>(texts.length).fill(0);
    const source: ChapterSource = {
      paragraphs: texts.map((text, i) => ({
        get text() {
          reads[i]++;
          return text;
        },
      })),
    };
    return { source, total: () => reads.reduce((a, b) => a + b, 0) };
  }

  const TEXTS = ['あいうえお', 'かきく', 'さしすせそ', 'たちつ', 'なにぬねの', 'はひふ'];

  it('textOfRange reads only the paragraphs it returns', () => {
    const { source, total } = counted(TEXTS);
    expect(textOfRange(source, { start: at(1, 1), end: at(2, 2) })).toBe('きく\nさし');
    expect(total()).toBe(2);
  });

  it('excerptAt reads only the anchor paragraph', () => {
    const { source, total } = counted(TEXTS);
    expect(excerptAt(source, at(4, 1), { length: 3 })).toBe('にぬね');
    expect(total()).toBe(1);
  });
});
