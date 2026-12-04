import { describe, expect, it } from 'vitest';
import { getLineRanges, paginate } from '../src/paginate.js';

describe('paginate', () => {
  it('fits all lines on one page when content is small', () => {
    const pages = paginate(100, [{ lineCount: 3, linePitch: 20, gapBefore: 0 }]);
    expect(pages).toEqual([[{ paragraphIndex: 0, lineStart: 0, lineEnd: 3 }]]);
  });

  it('splits across pages when content exceeds page size', () => {
    const pages = paginate(100, [{ lineCount: 8, linePitch: 20, gapBefore: 0 }]);
    // 5 lines × 20 = 100 fits, 6th would exceed
    expect(pages).toEqual([
      [{ paragraphIndex: 0, lineStart: 0, lineEnd: 5 }],
      [{ paragraphIndex: 0, lineStart: 5, lineEnd: 8 }],
    ]);
  });

  it('accounts for paragraph gaps', () => {
    const pages = paginate(100, [
      { lineCount: 3, linePitch: 20, gapBefore: 0 },
      { lineCount: 3, linePitch: 20, gapBefore: 10 },
    ]);
    // Para 0: 3 × 20 = 60
    // Para 1: 10 (gap) + 20 = 90. Next: 90 + 20 = 110 > 100
    expect(pages).toEqual([
      [
        { paragraphIndex: 0, lineStart: 0, lineEnd: 3 },
        { paragraphIndex: 1, lineStart: 0, lineEnd: 1 },
      ],
      [{ paragraphIndex: 1, lineStart: 1, lineEnd: 3 }],
    ]);
  });

  it('skips gap at page start', () => {
    const pages = paginate(60, [
      { lineCount: 3, linePitch: 20, gapBefore: 0 },
      { lineCount: 3, linePitch: 20, gapBefore: 10 },
    ]);
    // Page 1: 3 × 20 = 60 (full)
    // Page 2: gap skipped at start, 3 × 20 = 60
    expect(pages).toEqual([
      [{ paragraphIndex: 0, lineStart: 0, lineEnd: 3 }],
      [{ paragraphIndex: 1, lineStart: 0, lineEnd: 3 }],
    ]);
  });

  it('handles heading with different linePitch', () => {
    const pages = paginate(100, [
      { lineCount: 1, linePitch: 30, gapBefore: 0 },
      { lineCount: 5, linePitch: 20, gapBefore: 15 },
    ]);
    // Heading: 30
    // Body: 15 (gap) + 20 = 65. Next: 65 + 20 = 85. Next: 85 + 20 = 105 > 100
    expect(pages).toEqual([
      [
        { paragraphIndex: 0, lineStart: 0, lineEnd: 1 },
        { paragraphIndex: 1, lineStart: 0, lineEnd: 2 },
      ],
      [{ paragraphIndex: 1, lineStart: 2, lineEnd: 5 }],
    ]);
  });

  it('returns one empty page for no paragraphs', () => {
    expect(paginate(100, [])).toEqual([[]]);
  });

  it('returns one empty page when no paragraph has lines', () => {
    expect(paginate(100, [{ lineCount: 0, linePitch: 20, gapBefore: 10 }])).toEqual([[]]);
  });

  it('consumes the gap of a zero-line paragraph', () => {
    // 100px page, 20px pitch. Without the spacer's 30px gap the two body
    // paragraphs (4 lines + 10px gap = 90px) share one page.
    const withoutSpacer = paginate(100, [
      { lineCount: 2, linePitch: 20, gapBefore: 10 },
      { lineCount: 2, linePitch: 20, gapBefore: 10 },
    ]);
    expect(withoutSpacer).toHaveLength(1);

    const withSpacer = paginate(100, [
      { lineCount: 2, linePitch: 20, gapBefore: 10 },
      { lineCount: 0, linePitch: 20, gapBefore: 30 },
      { lineCount: 2, linePitch: 20, gapBefore: 10 },
    ]);
    expect(withSpacer).toEqual([
      [
        { paragraphIndex: 0, lineStart: 0, lineEnd: 2 },
        { paragraphIndex: 2, lineStart: 0, lineEnd: 1 },
      ],
      [{ paragraphIndex: 2, lineStart: 1, lineEnd: 2 }],
    ]);
  });
});

describe('paginate keepWithNext', () => {
  const body = (lineCount: number) => ({ lineCount, linePitch: 20, gapBefore: 10 });
  const heading = { lineCount: 1, linePitch: 30, gapBefore: 10, keepWithNext: true };

  /** Paragraph indices on each page. */
  const layout = (pages: ReturnType<typeof paginate>) =>
    pages.map((page) => page.map((slice) => slice.paragraphIndex));

  it('leaves a heading in place when the next first line fits after it', () => {
    // 60 + 10 + 30 + 10 + 20 = 130 <= 130
    expect(layout(paginate(130, [body(3), heading, body(2)]))).toEqual([[0, 1, 2], [2]]);
  });

  it('moves a heading that would be the last column of a page', () => {
    // 60 + 10 + 30 = 100 fits, but the body's first line would need 130.
    const pages = paginate(110, [body(3), heading, body(2)]);
    expect(layout(pages)).toEqual([[0], [1, 2]]);
    expect(pages[1][1]).toEqual({ paragraphIndex: 2, lineStart: 0, lineEnd: 2 });
  });

  it('moves a run of headings together', () => {
    // h1 and h3 fit (60 + 10 + 30 + 10 + 30 = 140); the body line does not.
    expect(layout(paginate(150, [body(3), heading, heading, body(2)]))).toEqual([[0], [1, 2, 3]]);
  });

  it('counts a zero-line paragraph between a heading and its text', () => {
    // The spacer's 30px gap pushes the body line from 130 to 160.
    const spacer = { lineCount: 0, linePitch: 20, gapBefore: 30 };
    expect(layout(paginate(150, [body(3), heading, spacer, body(1)]))).toEqual([[0], [1, 3]]);
  });

  it('never opens an empty page for a heading already at the page start', () => {
    expect(layout(paginate(40, [heading, body(2)]))).toEqual([[0], [1]]);
  });

  it('places a run that cannot share a page with its text even after a move', () => {
    // The two-line heading and the body line need 90 even on an empty page.
    const tall = { lineCount: 2, linePitch: 30, gapBefore: 10, keepWithNext: true };
    expect(layout(paginate(80, [body(1), tall, body(1)]))).toEqual([
      [0, 1],
      [1, 2],
    ]);
  });

  it('does not move a heading that nothing follows', () => {
    expect(layout(paginate(100, [body(3), heading]))).toEqual([[0, 1]]);
  });
});

describe('getLineRanges', () => {
  it('returns a single range for no break points', () => {
    expect(getLineRanges(new Uint32Array([]), 5)).toEqual([[0, 5]]);
  });

  it('splits at break points', () => {
    expect(getLineRanges(new Uint32Array([3, 7]), 10)).toEqual([
      [0, 4],
      [4, 8],
      [8, 10],
    ]);
  });

  it('returns empty array for zero characters', () => {
    expect(getLineRanges(new Uint32Array([]), 0)).toEqual([]);
  });
});
