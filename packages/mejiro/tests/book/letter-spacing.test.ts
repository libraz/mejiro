/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from 'vitest';
import type { ChapterLayout } from '../../src/book/chapter-layout.js';
import { DEFAULT_BOOK_OPTIONS } from '../../src/book/constants.js';
import { MejiroBook } from '../../src/book/mejiro-book.js';
import type { ChapterLayoutSnapshot } from '../../src/book/snapshot.js';
import type { BookOptions, BookParagraph } from '../../src/book/types.js';
import { layoutText, MejiroBrowser } from '../../src/browser/integration.js';

/**
 * The stub canvas measures every character 10px at any size. At fontSize 16 a
 * letterSpacing of 0.25 is s = 4px, so each advance becomes 14px and a line of
 * width L holds n characters while 14n ≤ L + 4 (the trailing spacing is not
 * counted against the line).
 */
const TEXT = '天地玄黄宇宙洪荒日月盈昃辰宿列張寒来暑往';
const SPACING = 0.25;
const S = 4;

async function layoutOf(
  paragraphs: BookParagraph[],
  lineWidth: number,
  options: Partial<BookOptions> = {},
): Promise<{ book: MejiroBook; layout: ChapterLayout }> {
  const book = new MejiroBook({ fontFamily: 'serif', fontSize: 16, ...options });
  book.setPageSize({ pageWidth: 400, lineWidth });
  const layout = await book.layoutChapter({ paragraphs });
  return { book, layout };
}

function breaks(layout: ChapterLayout): number[][] {
  return layout.snapshot().paragraphs.map((p) => [...p.breakPoints]);
}

function rect(layout: ChapterLayout, charIndex: number, paragraphIndex = 0) {
  const r = layout.coordOfAnchor({ paragraphIndex, charIndex });
  if (!r) throw new Error(`no rect for ${paragraphIndex}:${charIndex}`);
  return r;
}

describe('BookOptions.letterSpacing resolution', () => {
  it.each([
    [0, 0],
    [-0, 0],
    [0.5, 0.5],
    [0.13, 0.13],
    [undefined, 0],
  ])('accepts %s as %s', async (given, expected) => {
    const book = new MejiroBook({ fontFamily: 'serif', fontSize: 16, letterSpacing: given });
    expect(book.getOptions().letterSpacing).toBe(expected);

    const patched = new MejiroBook({ fontFamily: 'serif', fontSize: 16, letterSpacing: 0.1 });
    await patched.updateOptions({ letterSpacing: given });
    // An absent value leaves the option as it was, like every other patch key.
    expect(patched.getOptions().letterSpacing).toBe(given === undefined ? 0.1 : expected);
  });

  it.each([[-0.1], [0.7], [Number.NaN], [Number.POSITIVE_INFINITY], [Number.NEGATIVE_INFINITY]])(
    'throws RangeError for %s from the constructor and rejects from updateOptions',
    async (given) => {
      expect(
        () => new MejiroBook({ fontFamily: 'serif', fontSize: 16, letterSpacing: given }),
      ).toThrow(RangeError);
      const patched = new MejiroBook({ fontFamily: 'serif', fontSize: 16, letterSpacing: 0.1 });
      await expect(patched.updateOptions({ letterSpacing: given })).rejects.toThrow(RangeError);
      expect(patched.getOptions().letterSpacing).toBe(0.1);
    },
  );

  it.each([['0.2'], [true], [null]])('throws TypeError for %s from the constructor', (given) => {
    expect(
      () => new MejiroBook({ fontFamily: 'serif', fontSize: 16, letterSpacing: given as number }),
    ).toThrow(TypeError);
  });

  it('leaves the option unchanged for a null patch', async () => {
    const patched = new MejiroBook({ fontFamily: 'serif', fontSize: 16, letterSpacing: 0.1 });
    await patched.updateOptions({ letterSpacing: null as unknown as number });
    expect(patched.getOptions().letterSpacing).toBe(0.1);
  });

  it('defaults to no spacing', () => {
    expect(DEFAULT_BOOK_OPTIONS.letterSpacing).toBe(0);
  });
});

describe('letter spacing in the book layout', () => {
  it('adds the spacing to every advance and fits n characters while Σa + n·s ≤ L + s', async () => {
    const plain = await layoutOf([{ text: TEXT }], 100);
    const spaced = await layoutOf([{ text: TEXT }], 100, { letterSpacing: SPACING });

    // 10n ≤ 100 → 10 per line; 14n ≤ 104 → 7 per line.
    expect(breaks(plain.layout)).toEqual([[9]]);
    expect(breaks(spaced.layout)).toEqual([[6, 13]]);
    expect(spaced.layout.typography.letterSpacing).toBe(SPACING);
    expect(plain.layout.typography.letterSpacing).toBe(0);
  });

  it('accepts a line whose last glyph ends exactly at the line width', async () => {
    // 14·7 = 98 = 94 + 4: seven characters, the last glyph ending at 94.
    const exact = await layoutOf([{ text: TEXT }], 94, { letterSpacing: SPACING });
    expect(breaks(exact.layout)).toEqual([[6, 13]]);
    // 98 > 93.9 + 4: six characters.
    const short = await layoutOf([{ text: TEXT }], 93.9, { letterSpacing: SPACING });
    expect(breaks(short.layout)).toEqual([[5, 11, 17]]);
  });

  it('never lets the far edge of a line’s last glyph pass the line width', async () => {
    const lineWidth = 94;
    const { layout } = await layoutOf([{ text: TEXT }], lineWidth, { letterSpacing: SPACING });
    const lineStarts = [0, 7, 14];
    const lineEnds = [6, 13, 19];
    for (let line = 0; line < lineStarts.length; line++) {
      const first = rect(layout, lineStarts[line]);
      const last = rect(layout, lineEnds[line]);
      const farEdge = last.y + last.height - S - first.y;
      expect(farEdge).toBeLessThanOrEqual(lineWidth);
    }
    // A full line ends exactly at the line width: 7·10 + 6·4.
    const full = rect(layout, 6).y + rect(layout, 6).height - S - rect(layout, 0).y;
    expect(full).toBe(94);
  });

  it('moves anchor coordinates by the spacing', async () => {
    const plain = await layoutOf([{ text: TEXT }], 200);
    const spaced = await layoutOf([{ text: TEXT }], 200, { letterSpacing: SPACING });

    expect(rect(plain.layout, 3).y - rect(plain.layout, 0).y).toBe(30);
    expect(rect(plain.layout, 3).height).toBe(10);
    expect(rect(spaced.layout, 3).y - rect(spaced.layout, 0).y).toBe(42);
    expect(rect(spaced.layout, 3).height).toBe(14);
  });

  it('adds the spacing once per tate-chu-yoko box, after its last character', async () => {
    const paragraph: BookParagraph = {
      text: '昭和56年に',
      inlineAnnotations: [{ type: 'tcy', startIndex: 2, endIndex: 4 }],
    };
    const plain = await layoutOf([paragraph], 200);
    const spaced = await layoutOf([paragraph], 200, { letterSpacing: SPACING });

    // One em (16) spread over two 10px characters: 8 + 8.
    expect([2, 3].map((i) => rect(plain.layout, i).height)).toEqual([8, 8]);
    expect(rect(plain.layout, 4).y - rect(plain.layout, 0).y).toBe(10 + 10 + 16);
    // The box takes s once, on its last character: 8 and 8 + 4.
    expect([2, 3].map((i) => rect(spaced.layout, i).height)).toEqual([8, 12]);
    expect(rect(spaced.layout, 4).y - rect(spaced.layout, 0).y).toBe(14 + 14 + 16 + S);
  });

  it('re-lays out live layouts when the spacing changes', async () => {
    const { book, layout } = await layoutOf([{ text: TEXT }], 100);
    await book.updateOptions({ letterSpacing: SPACING });
    expect(breaks(layout)).toEqual([[6, 13]]);
    expect(layout.typography.letterSpacing).toBe(SPACING);
    await book.updateOptions({ letterSpacing: 0 });
    expect(breaks(layout)).toEqual([[9]]);
    expect(layout.typography.letterSpacing).toBe(0);
  });

  it('breaks a re-break the same as the initial layout, headings included', async () => {
    // Heading at 24px: s = 6, advance 16, 16n ≤ 113 → 7 per line. Taking the
    // body's s = 4 instead would give 6 per line.
    // Body at 16px: s = 4, advance 14, 14n ≤ 111 → 7 per line. Taking the
    // heading's s = 6 instead would give 8 per line.
    const paragraphs: BookParagraph[] = [{ text: TEXT, headingLevel: 1 }, { text: TEXT }];
    const options = { letterSpacing: SPACING, headingStyles: { 1: { scale: 1.5 } } };
    const { layout } = await layoutOf(paragraphs, 107, options);
    const expected = [
      [6, 13],
      [6, 13],
    ];
    expect(breaks(layout)).toEqual(expected);

    const lineOf = () =>
      paragraphs.flatMap((p, paragraphIndex) =>
        [...p.text].map(
          (_, charIndex) => layout.locateAnchor({ paragraphIndex, charIndex })?.lineIndex,
        ),
      );
    const initialLines = lineOf();

    layout.resize({ lineWidth: 300 });
    layout.resize({ lineWidth: 107 });
    expect(breaks(layout)).toEqual(expected);

    // Exclusion flow: an image on a spread the chapter never reaches leaves every
    // column at full width, so each paragraph breaks where it did.
    layout.setImages(5, [{ x: 0, y: 0, width: 20, height: 20 }]);
    expect(lineOf()).toEqual(initialLines);
  });
});

describe('letter spacing in snapshots', () => {
  it('omits the field at its default', async () => {
    const { layout } = await layoutOf([{ text: TEXT }], 100);
    expect('letterSpacing' in layout.snapshot().config).toBe(false);
  });

  it('records the spacing and restores it', async () => {
    const { layout } = await layoutOf([{ text: TEXT }], 100, { letterSpacing: SPACING });
    const snapshot = layout.snapshot();
    expect(snapshot.config.letterSpacing).toBe(SPACING);

    const restoring = new MejiroBook({ fontFamily: 'serif', fontSize: 16 });
    const restored = restoring.layoutFromSnapshot(JSON.parse(JSON.stringify(snapshot)));
    expect(restored.typography.letterSpacing).toBe(SPACING);
    expect(breaks(restored)).toEqual([[6, 13]]);
    expect(rect(restored, 3).y - rect(restored, 0).y).toBe(42);
  });

  it.each([
    [0.9, 0.5],
    [-1, 0],
    [0.5, 0.5],
  ])('clamps a recorded spacing of %s to %s', async (recorded, expected) => {
    const { layout } = await layoutOf([{ text: TEXT }], 100);
    const snapshot: ChapterLayoutSnapshot = {
      ...layout.snapshot(),
      config: { ...layout.snapshot().config, letterSpacing: recorded },
    };
    const book = new MejiroBook({ fontFamily: 'serif', fontSize: 16 });
    expect(book.layoutFromSnapshot(snapshot).typography.letterSpacing).toBe(expected);
  });

  it.each([['0.2'], [Number.NaN], [Number.POSITIVE_INFINITY], [null], [true]])(
    'rejects a recorded spacing of %s',
    async (recorded) => {
      const { layout } = await layoutOf([{ text: TEXT }], 100);
      const snapshot = {
        ...layout.snapshot(),
        config: { ...layout.snapshot().config, letterSpacing: recorded },
      };
      const book = new MejiroBook({ fontFamily: 'serif', fontSize: 16 });
      expect(() => book.layoutFromSnapshot(snapshot as unknown as ChapterLayoutSnapshot)).toThrow(
        expect.objectContaining({ code: 'snapshot-invalid' }),
      );
    },
  );
});

describe('letter spacing in the browser layer', () => {
  const base = { text: TEXT, fontFamily: 'serif', fontSize: 16 } as const;

  it('applies the same rule to MejiroBrowser.layout and layoutText', async () => {
    const browser = new MejiroBrowser();
    for (const run of [
      (o: Parameters<MejiroBrowser['layout']>[0]) => browser.layout(o),
      (o: Parameters<MejiroBrowser['layout']>[0]) => layoutText({ ...base, ...o }),
    ]) {
      const exact = await run({ ...base, lineWidth: 94, letterSpacing: SPACING });
      expect([...exact.breakPoints]).toEqual([6, 13]);
      const short = await run({ ...base, lineWidth: 93.9, letterSpacing: SPACING });
      expect([...short.breakPoints]).toEqual([5, 11, 17]);
    }
  });

  it.each([
    [-1, RangeError],
    [Number.NaN, RangeError],
    [Number.POSITIVE_INFINITY, RangeError],
    [0.9, RangeError],
    ['0.2', TypeError],
  ])('rejects letterSpacing %s like the book does', async (given, error) => {
    const browser = new MejiroBrowser();
    const options = { ...base, lineWidth: 100, letterSpacing: given as number };
    await expect(browser.layout(options)).rejects.toThrow(error);
    await expect(layoutText(options)).rejects.toThrow(error);
  });

  it.each([
    [0, null],
    [-0, null],
    [undefined, null],
    [0.5, null],
    [0.25, null],
    [Number.NaN, RangeError],
    [Number.NEGATIVE_INFINITY, RangeError],
    [Number.POSITIVE_INFINITY, RangeError],
    [-1, RangeError],
    [0.51, RangeError],
    [2.5, RangeError],
    [1, RangeError],
    [2 ** 31, RangeError],
    [null, TypeError],
    [true, TypeError],
    ['0.2', TypeError],
  ])('layoutText takes letterSpacing %s with %s', async (given, error) => {
    const result = layoutText({ ...base, lineWidth: 100, letterSpacing: given as number });
    if (error) await expect(result).rejects.toThrow(error);
    else await expect(result).resolves.toBeDefined();
  });

  it('scales the spacing by each paragraph’s own font size', async () => {
    const browser = new MejiroBrowser();
    const result = await browser.layoutParagraphs({
      paragraphs: [{ text: TEXT, fontSize: 24 }, { text: TEXT }],
      fontFamily: 'serif',
      fontSize: 16,
      lineWidth: 107,
      letterSpacing: SPACING,
    });
    expect(result.paragraphs.map((p) => [...p.breakResult.breakPoints])).toEqual([
      [6, 13],
      [6, 13],
    ]);
  });
});
