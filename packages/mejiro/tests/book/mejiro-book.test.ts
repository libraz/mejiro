/**
 * @vitest-environment happy-dom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_HEADING_STYLES } from '../../src/book/constants.js';
import { MejiroBook } from '../../src/book/mejiro-book.js';
import type { BookOptions } from '../../src/book/types.js';
import { toFontSpec } from '../../src/browser/types.js';
import { manuscriptParagraphs, parseInlineImageMarker } from '../../src/epub/manuscript-source.js';
import { parseManuscript } from '../../src/manuscript.js';

const breakCalls = vi.hoisted(() => ({ count: 0 }));

vi.mock('../../src/layout.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/layout.js')>();
  return {
    ...actual,
    computeBreaks: (input: Parameters<typeof actual.computeBreaks>[0]) => {
      breakCalls.count++;
      return actual.computeBreaks(input);
    },
  };
});

const baseOptions: BookOptions = {
  fontFamily: 'serif',
  fontSize: 16,
};

describe('MejiroBook', () => {
  let book: MejiroBook;
  beforeEach(() => {
    book = new MejiroBook(baseOptions);
  });

  it('layoutChapter rejects when no page size has been given', async () => {
    await expect(book.layoutChapter({ paragraphs: [] })).rejects.toMatchObject({
      name: 'MejiroError',
      code: 'page-size-unset',
    });
  });

  it('getOptions returns defaults filled in for omitted fields', () => {
    const opts = book.getOptions();
    expect(opts.fontFamily).toBe('serif');
    expect(opts.fontSize).toBe(16);
    expect(opts.lineSpacing).toBe(1.8);
    expect(opts.kinsoku).toBe('strict');
    expect(opts.enableHanging).toBe(true);
    expect(opts.headingScale).toBe(1.4);
  });

  it('getOptions reports construction-time options and updateOptions leaves them as built', async () => {
    const analyzer = { identity: { name: 'a', version: '1' }, analyze: () => ({ morphemes: [] }) };
    const built = new MejiroBook({
      ...baseOptions,
      analyzer: analyzer as unknown as BookOptions['analyzer'],
      wordAwareBreaking: 'clusters',
      keepWholePos: ['名詞'],
      keepWholePenalty: 3,
      breakCost: { shortfallWeight: 2 },
    });
    expect(built.getOptions()).toMatchObject({
      analyzer,
      wordAwareBreaking: 'clusters',
      keepWholePos: ['名詞'],
      keepWholePenalty: 3,
      breakCost: { shortfallWeight: 2 },
    });

    await built.updateOptions({
      analyzer: undefined,
      wordAwareBreaking: 'full',
      keepWholePos: ['動詞'],
      keepWholePenalty: 1,
      breakCost: { shortfallWeight: 9 },
    } as never);
    expect(built.getOptions()).toMatchObject({
      analyzer,
      wordAwareBreaking: 'clusters',
      keepWholePos: ['名詞'],
      keepWholePenalty: 3,
      breakCost: { shortfallWeight: 2 },
    });
    expect(new MejiroBook(baseOptions).getOptions().wordAwareBreaking).toBe('off');
  });

  it('provides default heading styles for h1 through h6', () => {
    expect(DEFAULT_HEADING_STYLES[1]).toEqual({ scale: 1.6, gapAfterEm: 1.4 });
    expect(DEFAULT_HEADING_STYLES[5]).toEqual({ scale: 1.0, gapAfterEm: 0.6 });
    expect(DEFAULT_HEADING_STYLES[6]).toEqual({ scale: 1.0, gapAfterEm: 0.6 });
  });

  it('updateOptions patches only provided fields', async () => {
    // fontSize needs re-measurement, so the patch lands once the font resolves.
    await book.updateOptions({ fontSize: 24, kinsoku: 'loose' });
    const opts = book.getOptions();
    expect(opts.fontSize).toBe(24);
    expect(opts.kinsoku).toBe('loose');
    // Untouched fields keep their previous value
    expect(opts.fontFamily).toBe('serif');
    expect(opts.enableHanging).toBe(true);
  });

  it('setPageSize fills paddingX/Y with zero when omitted', async () => {
    book.setPageSize({ pageWidth: 400, lineWidth: 600 });
    // Empty chapter still resolves now that the page is sized
    const layout = await book.layoutChapter({ paragraphs: [] });
    expect(layout).toBeDefined();
  });

  /** A container measuring `width` × `height`; happy-dom lays nothing out. */
  function sized(width: number, height: number): HTMLElement {
    const container = document.createElement('div');
    Object.defineProperty(container, 'clientWidth', { value: width, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: height, configurable: true });
    return container;
  }

  it('fitPageSize keeps the page shape in a container with room for it', () => {
    const dims = book.fitPageSize(sized(1440, 850));
    expect(dims.pageHeight).toBe(780);
    expect(dims.pageWidth).toBe(Math.round(780 / 1.45));
  });

  it('fitPageSize fills the height of a container too narrow for the page shape', () => {
    // A phone held upright: the width bounds the page, the height stays in use.
    const dims = book.fitPageSize(sized(390, 795), { columns: 1 });
    expect(dims.pageWidth).toBe(390 - 48);
    expect(dims.pageHeight).toBe(795 - 56);
  });

  it('fitPageSize never fits a page larger than the room the container has', () => {
    // A phone held sideways: shorter than the minimum page height.
    const dims = book.fitPageSize(sized(844, 341));
    expect(dims.pageHeight).toBe(285);
    // Widened to the area of the minimum page, which the container has room for.
    expect(dims.pageWidth).toBe(Math.round((280 * 400) / 285));
  });

  it('fitPageSize bounds a widened page by the container width', () => {
    const dims = book.fitPageSize(sized(667, 326));
    expect(dims.pageHeight).toBe(270);
    expect(dims.pageWidth).toBe(Math.floor((667 - 48) / 2));
  });

  it('fitPageSize keeps the minimum page in a container too small to read in', () => {
    // Fitted, the page would hold a few characters and the chapter thousands of pages.
    for (const container of [sized(1, 1), sized(100, 100), sized(300, 200)]) {
      const dims = book.fitPageSize(container);
      expect(dims.pageWidth).toBe(280);
      expect(dims.pageHeight).toBe(400);
    }
  });

  it('fitPageSize honours custom min/max overrides', () => {
    const dims = book.fitPageSize(sized(1000, 1000), {
      minWidth: 700,
      minHeight: 900,
      maxHeight: 600,
    });
    expect(dims.pageWidth).toBe(476);
    expect(dims.pageHeight).toBe(900);
  });

  it('fitPageSize gives a single-page reader the full container width', () => {
    const container = sized(600, 900);
    const double = book.fitPageSize(container); // columns defaults to 2
    const single = book.fitPageSize(container, { columns: 1 });

    // A two-page spread shares the width; a single page is height-bound.
    expect(double.pageWidth).toBe(276);
    expect(single.pageWidth).toBe(538);
  });

  describe('fitPageSize fullBleed', () => {
    function surface(width: number, height: number, fit: string): HTMLElement {
      const element = sized(width, height);
      element.style.setProperty('--mejiro-page-fit', fit);
      document.body.append(element);
      return element;
    }

    it('gives the page the whole container', () => {
      const dims = book.fitPageSize(sized(390, 844), { columns: 1, fullBleed: true });
      expect(dims.pageWidth).toBe(390);
      expect(dims.pageHeight).toBe(844);
    });

    it('splits the container across a two-page spread', () => {
      const dims = book.fitPageSize(sized(844, 390), { fullBleed: true });
      expect(dims.pageWidth).toBe(422);
      expect(dims.pageHeight).toBe(390);
    });

    it('follows the fit the reader stylesheet asks for', () => {
      const dims = book.fitPageSize(surface(390, 844, 'full-bleed'), { columns: 1 });
      expect(dims.pageWidth).toBe(390);
      expect(dims.pageHeight).toBe(844);
    });

    it('prefers options over the stylesheet', () => {
      const container = surface(390, 844, 'full-bleed');
      const shaped = book.fitPageSize(container, { columns: 1, fullBleed: false });
      expect(shaped.pageWidth).toBe(390 - 48);
      expect(shaped.pageHeight).toBe(780);

      const capped = book.fitPageSize(container, { columns: 1, maxHeight: 600, gutterOffset: 10 });
      expect(capped.pageWidth).toBe(380);
      expect(capped.pageHeight).toBe(600);
    });

    it('keeps the minimum page in a container too small to read in', () => {
      const dims = book.fitPageSize(sized(100, 100), { fullBleed: true });
      expect(dims.pageWidth).toBe(280);
      expect(dims.pageHeight).toBe(400);
    });
  });

  describe('fitPageSize padding', () => {
    /**
     * A surface whose computed style carries the reader's page-padding
     * properties. They are set on the surface itself because happy-dom does
     * not inherit custom properties into computed style; browsers do.
     */
    function surfaceWithin(vars: Record<string, string>): HTMLElement {
      const surface = document.createElement('div');
      for (const [name, value] of Object.entries(vars)) surface.style.setProperty(name, value);
      Object.defineProperty(surface, 'clientWidth', { value: 1200, configurable: true });
      Object.defineProperty(surface, 'clientHeight', { value: 700, configurable: true });
      document.body.append(surface);
      return surface;
    }

    async function laidOutPadding(): Promise<{ x: number; y: number }> {
      const { size } = (await book.layoutChapter({ paragraphs: [] })).snapshot();
      return { x: size.paddingX, y: size.paddingY };
    }

    it('lays out for the padding the reader stylesheet draws', async () => {
      const surface = surfaceWithin({
        '--mejiro-page-pad-x': '28px',
        '--mejiro-page-pad-y': '40px',
        '--mejiro-page-pad-bottom': '30px',
      });
      const dims = book.fitPageSize(surface);

      expect(dims.contentHeight).toBe(dims.pageHeight - 40 - 30);
      expect(await laidOutPadding()).toEqual({ x: 28, y: 40 });
    });

    it('prefers padding passed in options over the stylesheet', async () => {
      const surface = surfaceWithin({
        '--mejiro-page-pad-x': '28px',
        '--mejiro-page-pad-y': '40px',
      });
      book.fitPageSize(surface, { paddingX: 12, paddingY: 16 });

      expect(await laidOutPadding()).toEqual({ x: 12, y: 16 });
    });

    it('falls back to the default padding without the stylesheet', async () => {
      const dims = book.fitPageSize(surfaceWithin({}));

      expect(dims.contentHeight).toBe(dims.pageHeight - 56 - 40);
      expect(await laidOutPadding()).toEqual({ x: 52, y: 56 });
    });
  });

  it('clearCache(spec) drops that font only and clearCache() drops all', async () => {
    book.setPageSize({ pageWidth: 400, lineWidth: 600 });
    await book.layoutChapter({ paragraphs: [{ text: 'あいうえお' }] });
    await book.updateOptions({ fontSize: 32 });
    const before = book.cacheStats();
    expect(before.fonts).toBe(2);

    book.clearCache(toFontSpec('serif', 16));
    const after = book.cacheStats();
    expect(after.fonts).toBe(1);
    expect(after.codepoints).toBeLessThan(before.codepoints);
    expect(after.codepoints).toBeGreaterThan(0);

    book.clearCache();
    expect(book.cacheStats()).toEqual({ fonts: 0, codepoints: 0 });
  });

  it('cacheStats reports zero on a fresh book and grows with layouts', async () => {
    expect(book.cacheStats()).toEqual({ fonts: 0, codepoints: 0 });
    book.setPageSize({ pageWidth: 400, lineWidth: 600 });
    await book.layoutChapter({ paragraphs: [{ text: 'あいうえお' }] });
    const stats = book.cacheStats();
    expect(stats.fonts).toBeGreaterThan(0);
    expect(stats.codepoints).toBeGreaterThan(0);
    book.clearCache();
    expect(book.cacheStats()).toEqual({ fonts: 0, codepoints: 0 });
  });

  it('carries paragraph kinds through to the render page', async () => {
    book.setPageSize({ pageWidth: 400, lineWidth: 600 });
    const layout = await book.layoutChapter({
      paragraphs: [
        { text: '見出し', kind: 'heading', headingLevel: 2 },
        { text: '引用文です', kind: 'blockquote' },
        { text: '＊＊＊', kind: 'sceneBreak' },
        { text: 'const x = 1;', kind: 'pre' },
        { text: '図版キャプション', kind: 'figure' },
      ],
    });

    const { page } = layout.getSpread(0).right;
    expect(page.paragraphs.map((p) => p.kind)).toEqual([
      'heading',
      'blockquote',
      'sceneBreak',
      'pre',
      'figure',
    ]);
  });

  it('updateOptions propagates lineSpacing changes to live layouts', async () => {
    book.setPageSize({ pageWidth: 400, lineWidth: 600 });
    const layout = await book.layoutChapter({
      paragraphs: [{ text: 'あいうえお' }, { text: 'かきくけこ' }],
    });
    const beforeSlots = layout.getSpread(0).right.slots.map((s) => s.xPos);
    expect(layout.snapshot().config.lineSpacing).toBe(1.8);

    await book.updateOptions({ lineSpacing: 3.0 });

    expect(layout.snapshot().config.lineSpacing).toBe(3);
    const afterSlots = layout.getSpread(0).right.slots.map((s) => s.xPos);
    expect(afterSlots).toHaveLength(beforeSlots.length);
    expect(afterSlots).not.toEqual(beforeSlots);
  });

  it('updateOptions propagates fontSize changes by re-measuring live layouts', async () => {
    book.setPageSize({ pageWidth: 400, lineWidth: 600 });
    const layout = await book.layoutChapter({ paragraphs: [{ text: 'あいうえお' }] });
    const beforeStats = book.cacheStats();
    await book.updateOptions({ fontSize: 32 });
    const afterStats = book.cacheStats();
    // A new font size means a new fontSpec key in the cache.
    expect(afterStats.fonts).toBeGreaterThan(beforeStats.fonts);
    // Layout still serves data after the propagation completes.
    expect(layout.getSpread(0)).toBeDefined();
  });

  it('updateOptions re-breaks a live layout once, on its next read', async () => {
    book.setPageSize({ pageWidth: 400, lineWidth: 600 });
    const layout = await book.layoutChapter({ paragraphs: [{ text: 'あいうえお' }] });
    // biome-ignore lint/suspicious/noExplicitAny: private method spy verifies an internal regression.
    const rebreak = vi.spyOn(layout as any, 'breakEntries');

    await book.updateOptions({ fontSize: 32 });
    expect(rebreak).not.toHaveBeenCalled();

    layout.getSpread(0);
    layout.getSpread(0);
    expect(rebreak).toHaveBeenCalledTimes(1);
  });

  it('breaks each paragraph once when an option change is followed by a fresh layout', async () => {
    const paragraphs = [{ text: 'あいうえおかきくけこ' }, { text: '夏目漱石は東京で生まれた。' }];
    book.setPageSize({ pageWidth: 400, lineWidth: 600 });
    const outgoing = await book.layoutChapter({ paragraphs });
    outgoing.getSpread(0);

    // The reflow the framework hooks run: change options, then lay the chapter
    // out again and render only the replacement.
    breakCalls.count = 0;
    await book.updateOptions({ fontSize: 32, kinsoku: 'loose' });
    const replacement = await book.layoutChapter({ paragraphs });
    replacement.getSpread(0);

    expect(breakCalls.count).toBe(paragraphs.length);
  });

  it('updateOptions re-measures live heading paragraphs when headingScale changes', async () => {
    const headed = new MejiroBook({ ...baseOptions, headingScale: 1 });
    headed.setPageSize({ pageWidth: 400, lineWidth: 600 });
    const layout = await headed.layoutChapter({
      paragraphs: [{ text: '見出し', headingLevel: 1 }],
    });
    // biome-ignore lint/suspicious/noExplicitAny: private method spy verifies an internal regression.
    const recompute = vi.spyOn(layout as any, 'recomputeAfterMeasurement');

    await headed.updateOptions({ headingScale: 2 });

    expect(recompute).toHaveBeenCalledTimes(1);
  });

  it('snapshot ↔ layoutFromSnapshot round-trips a layout without re-measuring', async () => {
    book.setPageSize({ pageWidth: 400, lineWidth: 600 });
    const layout = await book.layoutChapter({
      paragraphs: [
        { text: 'あいうえおかきくけこ' },
        { text: '夏目漱石は、東京で生まれ育った作家である。' },
      ],
    });
    const snapshot = layout.snapshot();
    expect(snapshot.version).toBe(3);
    expect(snapshot.paragraphs).toHaveLength(2);
    expect(snapshot.paragraphs[0].text).toBe('あいうえおかきくけこ');
    expect(snapshot.paragraphs[0].advances.length).toBeGreaterThan(0);

    const fresh = new MejiroBook(baseOptions);
    const before = fresh.cacheStats();
    const restored = fresh.layoutFromSnapshot(snapshot);
    const after = fresh.cacheStats();
    // No measurement happened — the cache should not have grown.
    expect(after.fonts).toBe(before.fonts);
    expect(after.codepoints).toBe(before.codepoints);
    // The restored layout serves data identical to the original.
    expect(restored.pageCount).toBe(layout.pageCount);
    expect(restored.getSpread(0)).toBeDefined();
  });

  it('snapshot ↔ layoutFromSnapshot round-trips the structural kind of each paragraph', async () => {
    book.setPageSize({ pageWidth: 400, lineWidth: 600 });
    const layout = await book.layoutChapter({
      paragraphs: [
        { text: '第一章', kind: 'heading', headingLevel: 1 },
        { text: '本文です。' },
        { text: '引用です。', kind: 'blockquote' },
        { text: '＊', kind: 'sceneBreak' },
      ],
    });

    const restored = new MejiroBook(baseOptions).layoutFromSnapshot(layout.snapshot());

    const kinds = restored.getPage(0).page.paragraphs.map((p) => p.kind);
    expect(kinds).toEqual(layout.getPage(0).page.paragraphs.map((p) => p.kind));
    expect(kinds).toEqual(['heading', undefined, 'blockquote', 'sceneBreak']);
  });

  it('snapshot ↔ layoutFromSnapshot preserves image exclusions', async () => {
    book.setPageSize({ pageWidth: 180, lineWidth: 120 });
    const layout = await book.layoutChapter({
      paragraphs: [{ text: 'あ'.repeat(240) }],
    });
    layout.setImages(0, [{ x: 20, y: 10, width: 40, height: 60, margin: 0 }]);
    const originalSpread = layout.getSpread(0);
    const snapshot = layout.snapshot();

    expect(snapshot.images).toEqual([
      { spreadIndex: 0, images: [{ x: 20, y: 10, width: 40, height: 60, margin: 0 }] },
    ]);

    const fresh = new MejiroBook(baseOptions);
    const restored = fresh.layoutFromSnapshot(snapshot);
    const restoredSpread = restored.getSpread(0);

    expect(restored.hasImages).toBe(true);
    expect(restored.pageCount).toBe(layout.pageCount);
    expect(restoredSpread.right.hasImages).toBe(originalSpread.right.hasImages);
    expect(restoredSpread.right.slots).toEqual(originalSpread.right.slots);
  });

  it('layoutFromSnapshot rejects an unsupported version', () => {
    expect(() =>
      book.layoutFromSnapshot({
        // biome-ignore lint/suspicious/noExplicitAny: forcing an invalid version
        version: 99 as any,
        config: {
          fontSize: 16,
          lineSpacing: 1.8,
          headingScale: 1.4,
          kinsoku: 'strict',
          enableHanging: true,
        },
        size: { pageWidth: 400, lineWidth: 600, paddingX: 0, paddingY: 0 },
        paragraphs: [],
      }),
    ).toThrow(expect.objectContaining({ name: 'MejiroError', code: 'snapshot-invalid' }));
  });

  it('layoutManuscript lays out the paragraphs the EPUB export path yields', async () => {
    book.setPageSize({ pageWidth: 400, lineWidth: 600 });
    const body = [
      '　一段目の字下げ。',
      '　',
      '[[mejiro-image:fig.png|図]]',
      '　 \t\n  二行目だけ字下げ。\n続き。',
      '',
      '',
      '末尾の段落。',
    ].join('\n\n');
    const layouts = await book.layoutManuscript({ chapters: [{ title: '題', body }] });
    const texts = layouts[0].snapshot().paragraphs.map((p) => p.text);

    const expected = manuscriptParagraphs(body)
      .filter((block) => parseInlineImageMarker(block) === null)
      .map((block) => parseManuscript(block, { dialect: 'mejiro' }).text);
    expect(texts).toEqual(['題', ...expected]);
    // Indents and the lone ideographic-space divider survive; the marker is dropped.
    expect(texts).toContain('　一段目の字下げ。');
    expect(texts).toContain('　');
    expect(texts.some((t) => t.includes('mejiro-image'))).toBe(false);
  });

  it('layoutManuscript parses manuscript markup and returns the layouts in chapter order', async () => {
    book.setPageSize({ pageWidth: 400, lineWidth: 600 });
    const layouts = await book.layoutManuscript({
      chapters: [
        { id: 'ch-1', title: '第一話', body: '漢字《かんじ》です。\n\n次の段落です。' },
        { title: '第二話', body: '本文。' },
      ],
    });
    expect(layouts).toHaveLength(2);
    expect(layouts[0].snapshot().paragraphs.map((p) => p.text)).toEqual([
      '第一話',
      '漢字です。',
      '次の段落です。',
    ]);
    expect(layouts[1].snapshot().paragraphs.map((p) => p.text)).toEqual(['第二話', '本文。']);
  });
});
