import { describe, expect, it } from 'vitest';
import { enMessages, jaMessages } from '../../src/i18n.js';
import {
  type MejiroPageFurniture,
  type PageFurnitureContext,
  type PageFurnitureItem,
  resolvePageFurniture,
} from '../../src/render/page-furniture.js';

const SEP = '　';

function context(patch: Partial<PageFurnitureContext> = {}): PageFurnitureContext {
  return {
    bookTitle: '銀河英雄伝説',
    chapterTitle: '第一章',
    pageNumber: 12,
    remainingPageCount: 3,
    percent: 41.6,
    clock: '9:05',
    messages: enMessages,
    ...patch,
  };
}

describe('resolvePageFurniture', () => {
  it('returns null for undeclared lines', () => {
    expect(resolvePageFurniture({}, context())).toEqual({ header: null, footer: null });
    expect(resolvePageFurniture({ header: { left: ['pageNumber'] } }, context()).footer).toBeNull();
    expect(resolvePageFurniture({ footer: { left: ['pageNumber'] } }, context()).header).toBeNull();
  });

  it.each([
    ['bookTitle', '銀河英雄伝説'],
    ['chapterTitle', '第一章'],
    ['pageNumber', '12'],
    ['remainingPageCount', 'Pages left: 3'],
    ['percent', '42%'],
    ['clock', '9:05'],
  ] as const)('renders %s', (item, expected) => {
    const resolved = resolvePageFurniture({ header: { left: [item] } }, context());
    expect(resolved.header).toEqual({ left: expected, right: '' });
  });

  it('formats remainingPageCount and percent through the catalog', () => {
    const resolved = resolvePageFurniture(
      { footer: { left: ['remainingPageCount'], right: ['percent'] } },
      context({ messages: jaMessages }),
    );
    expect(resolved.footer).toEqual({ left: '残り3ページ', right: '42%' });
  });

  it('skips pageNumber and remainingPageCount that are not finite', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      const resolved = resolvePageFurniture(
        { footer: { left: ['pageNumber'], right: ['remainingPageCount'] } },
        context({ pageNumber: bad, remainingPageCount: bad }),
      );
      expect(resolved.footer).toEqual({ left: '', right: '' });
    }
  });

  it('floors pageNumber and remainingPageCount and clamps them to their minimum', () => {
    const footer = (patch: Partial<PageFurnitureContext>) =>
      resolvePageFurniture(
        { footer: { left: ['pageNumber'], right: ['remainingPageCount'] } },
        context(patch),
      ).footer;
    expect(footer({ pageNumber: 2.7, remainingPageCount: 2.5 })).toEqual({
      left: '2',
      right: 'Pages left: 2',
    });
    expect(footer({ pageNumber: -3, remainingPageCount: -1 })).toEqual({
      left: '1',
      right: 'Pages left: 0',
    });
    expect(footer({ pageNumber: 0.4, remainingPageCount: 0 })).toEqual({
      left: '1',
      right: 'Pages left: 0',
    });
  });

  it('joins items on a side with one ideographic space, in order', () => {
    const resolved = resolvePageFurniture(
      { header: { left: ['pageNumber', 'bookTitle'], right: ['clock', 'chapterTitle'] } },
      context(),
    );
    expect(resolved.header).toEqual({
      left: `12${SEP}銀河英雄伝説`,
      right: `9:05${SEP}第一章`,
    });
  });

  it('resolves header and footer independently', () => {
    const resolved = resolvePageFurniture(
      { header: { left: ['bookTitle'] }, footer: { right: ['pageNumber'] } },
      context(),
    );
    expect(resolved).toEqual({
      header: { left: '銀河英雄伝説', right: '' },
      footer: { left: '', right: '12' },
    });
  });

  it('skips items whose text is empty', () => {
    const resolved = resolvePageFurniture(
      { header: { left: ['bookTitle', 'chapterTitle', 'clock'] } },
      context({ bookTitle: '', clock: '' }),
    );
    expect(resolved.header).toEqual({ left: '第一章', right: '' });
  });

  it('skips percent when it is null', () => {
    const resolved = resolvePageFurniture(
      { header: { left: ['pageNumber', 'percent'] } },
      context({ percent: null }),
    );
    expect(resolved.header).toEqual({ left: '12', right: '' });
  });

  it.each([
    [0, '0%'],
    [100, '100%'],
    [41.4, '41%'],
    [41.5, '42%'],
  ])('rounds percent %s to %s', (percent, expected) => {
    const resolved = resolvePageFurniture({ header: { left: ['percent'] } }, context({ percent }));
    expect(resolved.header?.left).toBe(expected);
  });

  it('skips unknown items', () => {
    const line = {
      left: ['bogus', 'pageNumber', 7, null],
    } as unknown as MejiroPageFurniture['header'];
    expect(resolvePageFurniture({ header: line }, context()).header).toEqual({
      left: '12',
      right: '',
    });
  });

  it('keeps duplicate items on both sides and lines', () => {
    const resolved = resolvePageFurniture(
      {
        header: { left: ['pageNumber', 'pageNumber'], right: ['pageNumber'] },
        footer: { left: ['pageNumber'] },
      },
      context(),
    );
    expect(resolved.header).toEqual({ left: `12${SEP}12`, right: '12' });
    expect(resolved.footer).toEqual({ left: '12', right: '' });
  });

  it('gives empty sides for a declared line with no items', () => {
    const empty: readonly PageFurnitureItem[] = [];
    expect(resolvePageFurniture({ header: {} }, context()).header).toEqual({ left: '', right: '' });
    expect(
      resolvePageFurniture({ footer: { left: empty, right: empty } }, context()).footer,
    ).toEqual({ left: '', right: '' });
  });

  it('treats a non-array side as empty', () => {
    const line = {
      left: 'pageNumber',
      right: { 0: 'clock' },
    } as unknown as MejiroPageFurniture['header'];
    expect(resolvePageFurniture({ header: line }, context()).header).toEqual({
      left: '',
      right: '',
    });
  });

  it('passes titles through untouched', () => {
    const title = '「吾輩は猫である」 <b>&';
    const resolved = resolvePageFurniture(
      { header: { left: ['bookTitle'] } },
      context({ bookTitle: title }),
    );
    expect(resolved.header?.left).toBe(title);
  });
});

describe('resolvePageFurniture percent', () => {
  const footer = (patch: Partial<PageFurnitureContext>) =>
    resolvePageFurniture({ footer: { left: ['percent'] } }, context(patch)).footer?.left;

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'skips a non-finite percent (%s)',
    (percent) => {
      expect(footer({ percent })).toBe('');
    },
  );

  it('clamps a finite percent to 0..100', () => {
    expect(footer({ percent: 150 })).toBe('100%');
    expect(footer({ percent: -5 })).toBe('0%');
    expect(footer({ percent: 41.6 })).toBe('42%');
  });
});
