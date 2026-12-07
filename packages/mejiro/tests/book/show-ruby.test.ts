/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from 'vitest';
import type { ChapterLayout } from '../../src/book/chapter-layout.js';
import { DEFAULT_BOOK_OPTIONS } from '../../src/book/constants.js';
import { MejiroBook } from '../../src/book/mejiro-book.js';
import type { ChapterLayoutSnapshot } from '../../src/book/snapshot.js';
import type { BookOptions, BookParagraph } from '../../src/book/types.js';
import type { RenderSegment } from '../../src/render/types.js';

/**
 * The stub canvas measures every character 10px at any size, ruby included.
 * A four-character reading over one base character is 40px against 10px, so
 * the base reserves 40px. With line spacing 1.2 at 16px the body pitch is
 * 19.2px; a paragraph carrying ruby or emphasis is drawn at least 1.5em, 24px.
 */
const TEXT = '天地玄黄宇宙洪荒日月盈昃辰宿列張寒来暑往';
const RUBY: BookParagraph = {
  text: TEXT,
  inlineAnnotations: [{ type: 'ruby', startIndex: 0, endIndex: 1, rubyText: 'あいうえ' }],
};

async function layoutOf(
  paragraphs: BookParagraph[],
  options: Partial<BookOptions> = {},
): Promise<{ book: MejiroBook; layout: ChapterLayout }> {
  const book = new MejiroBook({ fontFamily: 'serif', fontSize: 16, lineSpacing: 1.2, ...options });
  book.setPageSize({ pageWidth: 400, lineWidth: 100 });
  const layout = await book.layoutChapter({ paragraphs });
  return { book, layout };
}

function breaks(layout: ChapterLayout): number[][] {
  return layout.snapshot().paragraphs.map((p) => [...p.breakPoints]);
}

function pitch(layout: ChapterLayout): number {
  const { slots } = layout.getPage(0);
  return slots[1].xPos - slots[0].xPos;
}

function segmentsOf(layout: ChapterLayout): RenderSegment[] {
  const walk = (segments: readonly RenderSegment[]): RenderSegment[] =>
    segments.flatMap((s) => [s, ...walk(('children' in s && s.children) || [])]);
  return layout
    .getPage(0)
    .page.paragraphs.flatMap((p) => p.lines.flatMap((line) => walk(line.segments)));
}

function rubyTexts(layout: ChapterLayout): string[] {
  return segmentsOf(layout).flatMap((s) => (s.type === 'ruby' ? [s.rubyText] : []));
}

function yOf(layout: ChapterLayout, charIndex: number): number {
  const r = layout.coordOfAnchor({ paragraphIndex: 0, charIndex });
  if (!r) throw new Error(`no rect for ${charIndex}`);
  return r.y;
}

describe('BookOptions.showRuby', () => {
  it('defaults to shown', () => {
    expect(DEFAULT_BOOK_OPTIONS.showRuby).toBe(true);
    expect(new MejiroBook({ fontFamily: 'serif', fontSize: 16 }).getOptions().showRuby).toBe(true);
  });

  it('lays out the overhanging ruby when shown', async () => {
    const { layout } = await layoutOf([RUBY]);
    // 40 + 10·6 = 100: seven characters, then ten, then three.
    expect(breaks(layout)).toEqual([[6, 16]]);
    expect(pitch(layout)).toBe(24);
    expect(rubyTexts(layout)).toEqual(['あいうえ']);
    expect(yOf(layout, 3) - yOf(layout, 0)).toBe(40 + 10 + 10);
  });

  it('drops the ruby from breaking, pitch and render data when hidden', async () => {
    const { book, layout } = await layoutOf([RUBY], { showRuby: false });
    expect(book.getOptions().showRuby).toBe(false);
    expect(breaks(layout)).toEqual([[9]]);
    expect(pitch(layout)).toBeCloseTo(16 * 1.2, 10);
    expect(rubyTexts(layout)).toEqual([]);
    // The base text is all still there.
    const text = segmentsOf(layout)
      .filter((s) => s.type === 'text')
      .map((s) => s.text)
      .join('');
    expect(text).toBe(TEXT);
    expect(yOf(layout, 3) - yOf(layout, 0)).toBe(30);
  });

  it('keeps every other annotation when the ruby is hidden', async () => {
    const paragraph: BookParagraph = {
      text: TEXT,
      inlineAnnotations: [
        ...(RUBY.inlineAnnotations ?? []),
        { type: 'emphasis', startIndex: 5, endIndex: 7, style: 'sesame' },
      ],
    };
    const { layout } = await layoutOf([paragraph], { showRuby: false });
    expect(rubyTexts(layout)).toEqual([]);
    expect(segmentsOf(layout).some((s) => s.type === 'emphasis')).toBe(true);
    // Emphasis alone still holds the paragraph at 1.5em.
    expect(pitch(layout)).toBe(24);
  });

  it('restores the ruby when it is shown again', async () => {
    const { book, layout } = await layoutOf([RUBY]);
    const original = layout.getSpread(0);

    await book.updateOptions({ showRuby: false });
    expect(book.getOptions().showRuby).toBe(false);
    expect(breaks(layout)).toEqual([[9]]);
    expect(rubyTexts(layout)).toEqual([]);

    await book.updateOptions({ showRuby: true });
    expect(breaks(layout)).toEqual([[6, 16]]);
    expect(pitch(layout)).toBe(24);
    expect(rubyTexts(layout)).toEqual(['あいうえ']);
    expect(layout.getSpread(0)).toEqual(original);
  });

  it('combines with letter spacing', async () => {
    // s = 4: the base takes max(14, 40) = 40, then 14 per character while
    // 40 + 14k ≤ 104 → five characters, then seven per line.
    const shown = await layoutOf([RUBY], { letterSpacing: 0.25 });
    expect(breaks(shown.layout)).toEqual([[4, 11, 18]]);
    // Without the ruby: 14n ≤ 104 → seven per line.
    const hidden = await layoutOf([RUBY], { letterSpacing: 0.25, showRuby: false });
    expect(breaks(hidden.layout)).toEqual([[6, 13]]);
  });
});

describe('showRuby in snapshots', () => {
  it('omits the field at its default', async () => {
    const { layout } = await layoutOf([RUBY]);
    expect('showRuby' in layout.snapshot().config).toBe(false);
  });

  it('keeps the source ruby in a hidden snapshot so a restore can show it again', async () => {
    const { layout } = await layoutOf([RUBY], { showRuby: false });
    const snapshot = layout.snapshot();
    expect(snapshot.config.showRuby).toBe(false);
    expect(snapshot.paragraphs[0].inlineAnnotations).toEqual(RUBY.inlineAnnotations);

    const book = new MejiroBook({ fontFamily: 'serif', fontSize: 16, lineSpacing: 1.2 });
    const restored = book.layoutFromSnapshot(JSON.parse(JSON.stringify(snapshot)));
    expect(breaks(restored)).toEqual([[9]]);
    expect(rubyTexts(restored)).toEqual([]);

    // The restoring book shows ruby, so its next option change re-measures.
    await book.updateOptions({ showRuby: true });
    expect(breaks(restored)).toEqual([[6, 16]]);
    expect(rubyTexts(restored)).toEqual(['あいうえ']);
  });

  it.each([['yes'], [0], [null]])('rejects a recorded showRuby of %s', async (recorded) => {
    const { layout } = await layoutOf([RUBY]);
    const snapshot = {
      ...layout.snapshot(),
      config: { ...layout.snapshot().config, showRuby: recorded },
    };
    const book = new MejiroBook({ fontFamily: 'serif', fontSize: 16 });
    expect(() => book.layoutFromSnapshot(snapshot as unknown as ChapterLayoutSnapshot)).toThrow(
      expect.objectContaining({ code: 'snapshot-invalid' }),
    );
  });

  it.each([['false'], [0], [null]])(
    'throws TypeError for a showRuby of %s from the constructor',
    (given) => {
      expect(
        () => new MejiroBook({ fontFamily: 'serif', fontSize: 16, showRuby: given as boolean }),
      ).toThrow(TypeError);
    },
  );

  it.each([['false'], [0]])('rejects a showRuby of %s from updateOptions', async (given) => {
    const book = new MejiroBook({ fontFamily: 'serif', fontSize: 16, showRuby: false });
    await expect(book.updateOptions({ showRuby: given as boolean })).rejects.toThrow(TypeError);
    expect(book.getOptions().showRuby).toBe(false);
  });
});
