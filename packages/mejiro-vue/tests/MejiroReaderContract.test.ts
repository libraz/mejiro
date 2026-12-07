// @vitest-environment happy-dom

/*
 * Controlled detection of the MejiroReader position props — pairwise model
 * (strength 2, seed 1), 7 rows covering 60/60 tuples:
 *
 *   Model: chapterIndex, onChapterIndexChange, spreadIndex, onSpreadIndexChange,
 *          anchor, onAnchorChange — each absent | given.
 *   Expected per row: a pair is controlled iff its handler is given (Vue: the
 *   vnode carries onUpdate:xxx); when anchor and spreadIndex are both
 *   controlled/given, anchor wins.
 *
 *   | chapterIndex | onChapterIndexChange | spreadIndex | onSpreadIndexChange | anchor | onAnchorChange |
 *   |---|---|---|---|---|---|
 *   | absent | absent | absent | given  | absent | given  |
 *   | given  | given  | given  | given  | given  | absent |
 *   | given  | absent | given  | absent | absent | given  |
 *   | absent | absent | given  | absent | given  | absent |
 *   | absent | given  | absent | absent | absent | absent |
 *   | given  | absent | absent | absent | given  | given  |
 *   | given  | given  | given  | absent | given  | given  |
 *
 * A given anchor is the position the reader opens at and the one a controlled
 * pair holds, so with an anchor and any handler both the chapter and the
 * spread stay where the anchor puts them. The handlers decline every change.
 */

import type { ReadingAnchor } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { render } from '@testing-library/vue';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref, shallowRef } from 'vue';
import { expectTypeErrors } from '../../mejiro/tests/type-probe.js';
import { MejiroReader, type MejiroReaderHandle } from '../src/index.js';
import { giveElementsAClientBox } from './helpers/fixtures.js';

giveElementsAClientBox();

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Two chapters, each long enough for several spreads at the minimum page size. */
function twoLongChapters(): EpubBook {
  const chapter = (title: string) => ({
    title,
    paragraphs: Array.from({ length: 60 }, (_, i) => ({
      text: `${title}段落${i}。`.repeat(40),
      inlineAnnotations: [],
    })),
  });
  return { title: 'Book', author: 'A', chapters: [chapter('一'), chapter('二')] };
}

const EPUB = twoLongChapters();

/** Paragraph of chapter 1 the given anchor points at; it sits several spreads in. */
const ANCHOR: ReadingAnchor = { chapterIndex: 1, paragraphIndex: 20, charIndex: 0 };

async function settle(step?: () => void): Promise<void> {
  step?.();
  for (let i = 0; i < 3; i++) {
    await vi.runAllTimersAsync();
    await nextTick();
  }
}

/** Mounts a reader with `props` and returns its handle. */
function renderReader(props: Record<string, unknown>): {
  handle: () => MejiroReaderHandle;
  container: Element;
  unmount: () => void;
} {
  const reader = ref<MejiroReaderHandle | null>(null);
  const { container, unmount } = render(
    defineComponent({ setup: () => () => h(MejiroReader, { ref: reader, ...props }) }),
  );
  return { handle: () => reader.value as MejiroReaderHandle, container, unmount };
}

/** Layout spread the anchor lands on, read from an uncontrolled reader. */
async function anchorSpread(): Promise<number> {
  const { handle, unmount } = renderReader({ epub: EPUB });
  await settle();
  await settle(() => void handle().goToAnchor(ANCHOR));
  const spread = handle().getSpreadPosition().spreadIndex;
  unmount();
  return spread;
}

type Presence = 'absent' | 'given';

/** One row of the pairwise model. */
interface ControlRow {
  chapterIndex: Presence;
  onChapterIndexChange: Presence;
  spreadIndex: Presence;
  onSpreadIndexChange: Presence;
  anchor: Presence;
  onAnchorChange: Presence;
}

const ROWS: ControlRow[] = (
  [
    ['absent', 'absent', 'absent', 'given', 'absent', 'given'],
    ['given', 'given', 'given', 'given', 'given', 'absent'],
    ['given', 'absent', 'given', 'absent', 'absent', 'given'],
    ['absent', 'absent', 'given', 'absent', 'given', 'absent'],
    ['absent', 'given', 'absent', 'absent', 'absent', 'absent'],
    ['given', 'absent', 'absent', 'absent', 'given', 'given'],
    ['given', 'given', 'given', 'absent', 'given', 'given'],
  ] as const
).map(
  ([
    chapterIndex,
    onChapterIndexChange,
    spreadIndex,
    onSpreadIndexChange,
    anchor,
    onAnchorChange,
  ]) => ({
    chapterIndex,
    onChapterIndexChange,
    spreadIndex,
    onSpreadIndexChange,
    anchor,
    onAnchorChange,
  }),
);

describe('MejiroReader (Vue) — controlled position props', () => {
  it.each(ROWS)(
    'follows the pairwise row %o: only pairs with a handler hold the position, the anchor winning',
    async (row) => {
      vi.useFakeTimers();
      const atAnchor = await anchorSpread();
      expect(atAnchor).toBeGreaterThan(1);

      const onChapterIndexChange = vi.fn();
      const onSpreadIndexChange = vi.fn();
      const onAnchorChange = vi.fn();
      const props: Record<string, unknown> = { epub: EPUB };
      if (row.chapterIndex === 'given') props.chapterIndex = 1;
      if (row.onChapterIndexChange === 'given')
        props['onUpdate:chapterIndex'] = onChapterIndexChange;
      if (row.spreadIndex === 'given') props.spreadIndex = 1;
      if (row.onSpreadIndexChange === 'given') props['onUpdate:spreadIndex'] = onSpreadIndexChange;
      if (row.anchor === 'given') props.anchor = ANCHOR;
      if (row.onAnchorChange === 'given') props['onUpdate:anchor'] = onAnchorChange;
      const { handle } = renderReader(props);
      await settle();

      const anchorGiven = row.anchor === 'given';
      const startChapter = anchorGiven ? 1 : row.chapterIndex === 'given' ? 1 : 0;
      const startSpread = anchorGiven ? atAnchor : row.spreadIndex === 'given' ? 1 : 0;
      expect(handle().getSpreadPosition()).toMatchObject({
        chapterIndex: startChapter,
        spreadIndex: startSpread,
      });

      // A given anchor is held while any handler is given; otherwise each pair holds itself.
      const anyHandler =
        row.onChapterIndexChange === 'given' ||
        row.onSpreadIndexChange === 'given' ||
        row.onAnchorChange === 'given';
      const anchorHolds = anchorGiven && anyHandler;
      const spreadHeld = row.onSpreadIndexChange === 'given' || anchorHolds;
      await settle(() => handle().next());
      expect(handle().getSpreadPosition().spreadIndex).toBe(
        spreadHeld ? startSpread : startSpread + 1,
      );
      if (row.onSpreadIndexChange === 'given') {
        expect(onSpreadIndexChange).toHaveBeenCalledWith(startSpread + 1);
      }
      if (row.onAnchorChange === 'given') {
        expect(onAnchorChange).toHaveBeenCalledWith(
          expect.objectContaining({ chapterIndex: startChapter }),
        );
      }

      const chapterHeld = row.onChapterIndexChange === 'given' || anchorHolds;
      const otherChapter = 1 - startChapter;
      await settle(() => handle().goToChapter(otherChapter));
      expect(handle().getSpreadPosition().chapterIndex).toBe(
        chapterHeld ? startChapter : otherChapter,
      );
      if (row.onChapterIndexChange === 'given') {
        expect(onChapterIndexChange).toHaveBeenCalledWith(otherChapter);
      }
      if (anchorHolds && row.onAnchorChange === 'given') {
        expect(onAnchorChange).toHaveBeenLastCalledWith({
          chapterIndex: otherChapter,
          paragraphIndex: 0,
          charIndex: 0,
        });
      }
    },
  );

  it('binds v-model:chapter-index and v-model:spread-index to a host that mirrors them', async () => {
    vi.useFakeTimers();
    const chapterIndex = ref(0);
    const spreadIndex = ref(0);
    const reader = ref<MejiroReaderHandle | null>(null);
    render(
      defineComponent({
        setup: () => () =>
          h(MejiroReader, {
            ref: reader,
            epub: EPUB,
            chapterIndex: chapterIndex.value,
            'onUpdate:chapterIndex': (next: number) => {
              chapterIndex.value = next;
            },
            spreadIndex: spreadIndex.value,
            'onUpdate:spreadIndex': (next: number) => {
              spreadIndex.value = next;
            },
          }),
      }),
    );
    await settle();

    await settle(() => reader.value?.next());
    expect(spreadIndex.value).toBe(1);
    expect(reader.value?.getSpreadPosition().spreadIndex).toBe(1);

    await settle(() => reader.value?.goToChapter(1));
    expect(chapterIndex.value).toBe(1);
    expect(spreadIndex.value).toBe(0);
    expect(reader.value?.getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: 0 });

    await settle(() => {
      spreadIndex.value = 2;
    });
    expect(reader.value?.getSpreadPosition().spreadIndex).toBe(2);
  });

  it('declares update events for the position and no notification duplicates', () => {
    const emits = Object.keys(MejiroReader.emits ?? {});
    expect(emits).toEqual(
      expect.arrayContaining(['update:chapterIndex', 'update:spreadIndex', 'update:anchor']),
    );
    for (const removed of [
      'chapter-change',
      'spread-change',
      'spread-idx-change',
      'chapter-completed',
    ]) {
      expect(emits).not.toContain(removed);
    }
  });
});

describe('MejiroReader (Vue) — anchor binding', () => {
  it('starts at an anchor given without a listener and turns pages on its own', async () => {
    vi.useFakeTimers();
    const atAnchor = await anchorSpread();
    const { handle } = renderReader({ epub: EPUB, anchor: ANCHOR });
    await settle();
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: atAnchor });
    await settle(() => handle().next());
    expect(handle().getSpreadPosition().spreadIndex).toBe(atAnchor + 1);
  });

  it('reports the first page now shown through v-model:anchor and follows the host', async () => {
    vi.useFakeTimers();
    const atAnchor = await anchorSpread();
    const anchor = ref<ReadingAnchor | null>(ANCHOR);
    const reports: ReadingAnchor[] = [];
    const reader = ref<MejiroReaderHandle | null>(null);
    render(
      defineComponent({
        setup: () => () =>
          h(MejiroReader, {
            ref: reader,
            epub: EPUB,
            anchor: anchor.value,
            'onUpdate:anchor': (next: ReadingAnchor) => {
              reports.push(next);
              anchor.value = next;
            },
          }),
      }),
    );
    await settle();
    expect(reports).toEqual([]);

    await settle(() => reader.value?.next());
    expect(reports).toHaveLength(1);
    expect(reports[0]).toEqual(reader.value?.getAnchor());
    expect(reader.value?.getSpreadPosition().spreadIndex).toBe(atAnchor + 1);

    await settle(() => {
      anchor.value = { chapterIndex: 0, paragraphIndex: 0, charIndex: 0 };
    });
    expect(reader.value?.getSpreadPosition()).toMatchObject({ chapterIndex: 0, spreadIndex: 0 });
  });
});

describe('MejiroReader (Vue) — uncontrolled position props', () => {
  it('keeps its chapter when chapterIndex changes without an update:chapterIndex listener', async () => {
    vi.useFakeTimers();
    const chapterIndex = ref(0);
    const { handle } = renderReader({
      epub: EPUB,
      get chapterIndex() {
        return chapterIndex.value;
      },
    });
    await settle();
    await settle(() => {
      chapterIndex.value = 1;
    });
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 0, spreadIndex: 0 });
  });

  it('moves to the chapter chapterIndex names while update:chapterIndex is listened to', async () => {
    vi.useFakeTimers();
    const chapterIndex = ref(0);
    const { handle } = renderReader({
      epub: EPUB,
      get chapterIndex() {
        return chapterIndex.value;
      },
      'onUpdate:chapterIndex': (next: number) => {
        chapterIndex.value = next;
      },
    });
    await settle();
    await settle(() => {
      chapterIndex.value = 1;
    });
    expect(handle().getSpreadPosition().chapterIndex).toBe(1);
  });

  it('keeps its spread when spreadIndex changes without an update:spreadIndex listener', async () => {
    vi.useFakeTimers();
    const spreadIndex = ref(1);
    const { handle } = renderReader({
      epub: EPUB,
      get spreadIndex() {
        return spreadIndex.value;
      },
    });
    await settle();
    expect(handle().getSpreadPosition().spreadIndex).toBe(1);
    await settle(() => {
      spreadIndex.value = 3;
    });
    expect(handle().getSpreadPosition().spreadIndex).toBe(1);
  });

  it('keeps its position when anchor changes without an update:anchor listener', async () => {
    vi.useFakeTimers();
    const atAnchor = await anchorSpread();
    const anchor = ref<ReadingAnchor | null>(ANCHOR);
    const { handle } = renderReader({
      epub: EPUB,
      get anchor() {
        return anchor.value;
      },
    });
    await settle();
    await settle(() => {
      anchor.value = { chapterIndex: 0, paragraphIndex: 0, charIndex: 0 };
    });
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: atAnchor });
    await settle(() => {
      anchor.value = null;
    });
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: atAnchor });
  });

  it('starts at the anchor given at mount when it changes before the first layout', async () => {
    vi.useFakeTimers();
    const atAnchor = await anchorSpread();
    const anchor = ref<ReadingAnchor | null>(ANCHOR);
    const { handle } = renderReader({
      epub: EPUB,
      get anchor() {
        return anchor.value;
      },
    });
    anchor.value = { chapterIndex: 1, paragraphIndex: 0, charIndex: 0 };
    await settle();
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: atAnchor });
  });
});

describe('MejiroReader (Vue) — chapter switch reports', () => {
  it('reports a chapter switch it makes through each listener: chapter, first spread, first anchor', async () => {
    vi.useFakeTimers();
    const onSpreadIndexChange = vi.fn();
    const onAnchorChange = vi.fn();
    const spreadIndex = ref(0);
    const { handle } = renderReader({
      epub: EPUB,
      get spreadIndex() {
        return spreadIndex.value;
      },
      'onUpdate:spreadIndex': (next: number) => {
        onSpreadIndexChange(next);
        spreadIndex.value = next;
      },
      'onUpdate:anchor': onAnchorChange,
    });
    await settle();
    await settle(() => handle().goToSpread(2));
    expect(handle().getSpreadPosition().spreadIndex).toBe(2);
    onSpreadIndexChange.mockClear();
    onAnchorChange.mockClear();

    await settle(() => handle().goToChapter(1));
    expect(onSpreadIndexChange.mock.calls).toEqual([[0]]);
    expect(onAnchorChange.mock.calls).toEqual([
      [{ chapterIndex: 1, paragraphIndex: 0, charIndex: 0 }],
    ]);
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: 0 });
  });

  it('reports a chapter switch a declining host holds through each listener and stays put', async () => {
    vi.useFakeTimers();
    const onChapterIndexChange = vi.fn();
    const onSpreadIndexChange = vi.fn();
    const onAnchorChange = vi.fn();
    const { handle } = renderReader({
      epub: EPUB,
      chapterIndex: 0,
      'onUpdate:chapterIndex': onChapterIndexChange,
      spreadIndex: 2,
      'onUpdate:spreadIndex': onSpreadIndexChange,
      'onUpdate:anchor': onAnchorChange,
    });
    await settle();
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 0, spreadIndex: 2 });

    await settle(() => handle().goToChapter(1));
    expect(onChapterIndexChange.mock.calls).toEqual([[1]]);
    expect(onSpreadIndexChange.mock.calls).toEqual([[0]]);
    expect(onAnchorChange.mock.calls).toEqual([
      [{ chapterIndex: 1, paragraphIndex: 0, charIndex: 0 }],
    ]);
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 0, spreadIndex: 2 });
  });
});

/** Reader whose controlled position props come from refs; `mirror` lists the events the host follows. */
function renderHost(options: {
  spreadIndex?: number;
  chapterIndex?: number;
  anchor?: ReadingAnchor;
  mirror?: readonly ('spreadIndex' | 'chapterIndex' | 'anchor')[];
}) {
  const mirror = new Set(options.mirror ?? []);
  const book = shallowRef<EpubBook>(EPUB);
  const spreadIndex = ref(options.spreadIndex ?? 0);
  const chapterIndex = ref(options.chapterIndex ?? 0);
  const anchor = ref<ReadingAnchor | undefined>(options.anchor);
  const reports = {
    spreadIndex: [] as number[],
    chapterIndex: [] as number[],
    anchor: [] as ReadingAnchor[],
  };
  const props = (): Record<string, unknown> => ({
    epub: book.value,
    ...('spreadIndex' in options
      ? {
          spreadIndex: spreadIndex.value,
          'onUpdate:spreadIndex': (next: number) => {
            reports.spreadIndex.push(next);
            if (mirror.has('spreadIndex')) spreadIndex.value = next;
          },
        }
      : {}),
    ...('chapterIndex' in options
      ? {
          chapterIndex: chapterIndex.value,
          'onUpdate:chapterIndex': (next: number) => {
            reports.chapterIndex.push(next);
            if (mirror.has('chapterIndex')) chapterIndex.value = next;
          },
        }
      : {}),
    ...('anchor' in options ? { anchor: anchor.value } : {}),
    'onUpdate:anchor': (next: ReadingAnchor) => {
      reports.anchor.push(next);
      if (mirror.has('anchor')) anchor.value = next;
    },
  });
  const reader = ref<MejiroReaderHandle | null>(null);
  render(defineComponent({ setup: () => () => h(MejiroReader, { ref: reader, ...props() }) }));
  const handle = (): MejiroReaderHandle => reader.value as MejiroReaderHandle;
  const clearReports = (): void => {
    reports.spreadIndex.length = 0;
    reports.chapterIndex.length = 0;
    reports.anchor.length = 0;
  };
  return { handle, book, spreadIndex, chapterIndex, anchor, reports, clearReports };
}

describe('MejiroReader (Vue) — moves the host makes', () => {
  it('reports nothing for a move the host makes through spreadIndex', async () => {
    vi.useFakeTimers();
    const host = renderHost({ spreadIndex: 0, mirror: ['spreadIndex'] });
    await settle();
    await settle(() => {
      host.spreadIndex.value = 3;
    });
    expect(host.handle().getSpreadPosition().spreadIndex).toBe(3);
    expect(host.reports).toEqual({ spreadIndex: [], chapterIndex: [], anchor: [] });
  });

  it('reports nothing for a move the host makes through anchor', async () => {
    vi.useFakeTimers();
    const atAnchor = await anchorSpread();
    const host = renderHost({
      anchor: { chapterIndex: 0, paragraphIndex: 0, charIndex: 0 },
      mirror: ['anchor'],
    });
    await settle();
    await settle(() => {
      host.anchor.value = ANCHOR;
    });
    expect(host.handle().getSpreadPosition()).toMatchObject({
      chapterIndex: 1,
      spreadIndex: atAnchor,
    });
    expect(host.reports).toEqual({ spreadIndex: [], chapterIndex: [], anchor: [] });
  });

  it('keeps a controlled spread through a chapter change the host makes and reports nothing', async () => {
    vi.useFakeTimers();
    const host = renderHost({
      spreadIndex: 2,
      chapterIndex: 0,
      mirror: ['spreadIndex', 'chapterIndex'],
    });
    await settle();
    await settle(() => {
      host.chapterIndex.value = 1;
    });
    expect(host.handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: 2 });
    expect(host.reports).toEqual({ spreadIndex: [], chapterIndex: [], anchor: [] });
  });

  it('still reports a page turn the reader makes', async () => {
    vi.useFakeTimers();
    const host = renderHost({ spreadIndex: 2, mirror: ['spreadIndex'] });
    await settle();
    await settle(() => host.handle().next());
    expect(host.reports.spreadIndex).toEqual([3]);
    expect(host.reports.anchor).toEqual([host.handle().getAnchor()]);
  });
});

describe('MejiroReader (Vue) — controlled spread across chapters and books', () => {
  it('returns to the controlled spread in the new chapter when the host declines spread 0', async () => {
    vi.useFakeTimers();
    const host = renderHost({ spreadIndex: 2 });
    await settle();
    await settle(() => host.handle().goToChapter(1));
    expect(host.reports.spreadIndex).toEqual([0]);
    expect(host.reports.anchor).toEqual([{ chapterIndex: 1, paragraphIndex: 0, charIndex: 0 }]);
    expect(host.handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: 2 });
  });

  it.each([
    ['declines every change', [] as const],
    ['mirrors spreadIndex', ['spreadIndex'] as const],
  ])(
    'keeps a controlled spread across a book swap and reports nothing when the host %s',
    async (_name, mirror) => {
      vi.useFakeTimers();
      const host = renderHost({ spreadIndex: 2, mirror });
      await settle();
      host.clearReports();
      await settle(() => {
        host.book.value = twoLongChapters();
      });
      expect(host.handle().getSpreadPosition()).toMatchObject({ chapterIndex: 0, spreadIndex: 2 });
      expect(host.reports).toEqual({ spreadIndex: [], chapterIndex: [], anchor: [] });
    },
  );

  it('clamps a controlled spread to the last spread of a shorter new book', async () => {
    vi.useFakeTimers();
    const host = renderHost({ spreadIndex: 20 });
    await settle();
    host.clearReports();
    const short = twoLongChapters();
    await settle(() => {
      host.book.value = {
        ...short,
        chapters: short.chapters.map((c) => ({ ...c, paragraphs: c.paragraphs.slice(0, 3) })),
      };
    });
    const position = host.handle().getSpreadPosition();
    expect(position.spreadCount).toBeLessThan(20);
    expect(position.spreadIndex).toBe(position.spreadCount - 1);
    expect(host.reports).toEqual({ spreadIndex: [], chapterIndex: [], anchor: [] });
  });
});

describe('MejiroReader (Vue) — anchor held by another pair', () => {
  it('holds a given anchor while only update:chapterIndex is listened to and follows its change', async () => {
    vi.useFakeTimers();
    const atAnchor = await anchorSpread();
    const anchor = ref<ReadingAnchor>(ANCHOR);
    const onChapterIndexChange = vi.fn();
    const { handle } = renderReader({
      epub: EPUB,
      get anchor() {
        return anchor.value;
      },
      'onUpdate:chapterIndex': onChapterIndexChange,
    });
    await settle();
    await settle(() => handle().next());
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: atAnchor });

    await settle(() => handle().goToChapter(0));
    expect(onChapterIndexChange).toHaveBeenCalledWith(0);
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: atAnchor });

    await settle(() => {
      anchor.value = { chapterIndex: 0, paragraphIndex: 0, charIndex: 0 };
    });
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 0, spreadIndex: 0 });
  });

  it('holds a given anchor over spreadIndex while only update:spreadIndex is listened to', async () => {
    vi.useFakeTimers();
    const atAnchor = await anchorSpread();
    const onSpreadIndexChange = vi.fn();
    const { handle } = renderReader({
      epub: EPUB,
      anchor: ANCHOR,
      spreadIndex: 1,
      'onUpdate:spreadIndex': onSpreadIndexChange,
    });
    await settle();
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: atAnchor });
    await settle(() => handle().next());
    expect(onSpreadIndexChange).toHaveBeenCalledWith(atAnchor + 1);
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: atAnchor });
  });
});

describe('MejiroReader (Vue) — position prop values', () => {
  it('shows the right page of the spread a spread index names in single-page mode', async () => {
    vi.useFakeTimers();
    const onSpreadIndexChange = vi.fn();
    const spreadIndex = ref(1);
    const { container, handle } = renderReader({
      epub: EPUB,
      spreadMode: 'single',
      get spreadIndex() {
        return spreadIndex.value;
      },
      'onUpdate:spreadIndex': (next: number) => {
        onSpreadIndexChange(next);
        spreadIndex.value = next;
      },
    });
    await settle();
    expect(container.querySelector('.mejiro-reader-page--right')).not.toBeNull();
    expect(container.querySelector('.mejiro-reader-page--left')).toBeNull();

    // Turning to the left page stays inside spread 1, so nothing is reported.
    await settle(() => handle().next());
    expect(container.querySelector('.mejiro-reader-page--left')).not.toBeNull();
    expect(handle().getSpreadPosition().spreadIndex).toBe(1);
    expect(onSpreadIndexChange).not.toHaveBeenCalled();

    await settle(() => handle().next());
    expect(onSpreadIndexChange).toHaveBeenCalledWith(2);
  });

  it.each([
    [-3, 0],
    [1.7, 1],
    [Number.NaN, 0],
    [10_000, 'last'],
  ] as const)('reads a spread index of %s as %s', async (value, expected) => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { handle } = renderReader({ epub: EPUB, spreadIndex: value });
    await settle();
    const position = handle().getSpreadPosition();
    expect(position.spreadIndex).toBe(expected === 'last' ? position.spreadCount - 1 : expected);
    expect(warn).not.toHaveBeenCalled();
  });

  it('rejects a spread index that is not an integer in goToSpread', async () => {
    vi.useFakeTimers();
    const { handle } = renderReader({ epub: EPUB });
    await settle();
    expect(() => handle().goToSpread(1.5)).toThrow(RangeError);
    expect(() => handle().goToSpread(Number.NaN)).toThrow(RangeError);
  });
});

describe('MejiroReader (Vue) — position and lifecycle names', () => {
  it('reports SpreadPosition through getSpreadPosition', async () => {
    vi.useFakeTimers();
    const { handle } = renderReader({ epub: EPUB, spreadMode: 'single' });
    await settle();
    const position = handle().getSpreadPosition();
    expect(Object.keys(position).sort()).toEqual([
      'chapterIndex',
      'pageCount',
      'spreadCount',
      'spreadIndex',
    ]);
    expect(position.spreadCount).toBe(Math.ceil(position.pageCount / 2));
    expectTypeErrors(
      `import type { MejiroReaderHandle, SpreadPosition } from '@libraz/mejiro-vue';
declare const handle: MejiroReaderHandle;
const position: SpreadPosition = handle.getSpreadPosition();
void position;
handle.getReadingPosition();`,
      { fails: ['handle.getReadingPosition'] },
    );
  });

  it('names the chapter-end event chapter-finished and the bus payloads with indices', async () => {
    vi.useFakeTimers();
    const finished = vi.fn();
    const { handle } = renderReader({ epub: EPUB, 'onChapter-finished': finished });
    await settle();
    const bus: string[] = [];
    handle().subscribe('spreadIndexChange', (p) =>
      bus.push(`spread:${p.chapterIndex}:${p.spreadIndex}`),
    );
    handle().subscribe('chapterFinished', (p) => bus.push(`finished:${p.chapterIndex}`));
    const last = handle().getSpreadPosition().spreadCount - 1;

    await settle(() => handle().goToSpread(last));

    expect(bus).toEqual([`spread:0:${last}`, 'finished:0']);
    expect(finished).toHaveBeenCalledWith(0);
  });

  it('types the payload of every reader event', () => {
    expectTypeErrors(
      `import type { ReadingAnchor } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import type { MejiroReaderProps } from '@libraz/mejiro-vue';
const ok: MejiroReaderProps = {
  onLoad: (epub: EpubBook) => void epub,
  onError: (error: Error) => void error,
  'onUpdate:chapterIndex': (chapterIndex: number) => void chapterIndex,
  'onUpdate:spreadIndex': (spreadIndex: number) => void spreadIndex,
  'onUpdate:anchor': (anchor: ReadingAnchor) => void anchor,
  'onPage-read': (anchor: ReadingAnchor, dwellMs: number) => void [anchor, dwellMs],
  'onChapter-finished': (chapterIndex: number) => void chapterIndex,
};
void ok;
const p1: MejiroReaderProps = { onLoad: (epub: string) => void epub };
const p2: MejiroReaderProps = { 'onUpdate:spreadIndex': (index: string) => void index };
const p3: MejiroReaderProps = { 'onPage-read': (anchor: number) => void anchor };`,
      { fails: ['const p1', 'const p2', 'const p3'] },
    );
  });
});

describe('MejiroReader (Vue) — default chrome and keyboard', () => {
  it('shows only the book, the settings panel and the page indicator for the shortest call', async () => {
    vi.useFakeTimers();
    const { container } = renderReader({ epub: EPUB });
    await settle();
    expect(container.querySelector('.mejiro-reader-header')).toBeNull();
    expect(container.querySelector('.mejiro-reader-stats')).toBeNull();
    expect(container.querySelector('.mejiro-reader-page-indicator')).not.toBeNull();
    expect(container.querySelector('.mejiro-reader-settings-panel')).not.toBeNull();
    expect(container.querySelector('.mejiro-reader-spread')).not.toBeNull();
  });

  it('turns pages only from keys pressed on its own root, so two readers do not collide', async () => {
    vi.useFakeTimers();
    const first = renderReader({ epub: EPUB });
    const second = renderReader({ epub: EPUB });
    await settle();
    const roots = document.querySelectorAll<HTMLElement>('.mejiro-reader');
    const firstRoot = roots[roots.length - 2];
    expect(firstRoot.tabIndex).toBe(0);

    firstRoot.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await settle();
    expect(first.handle().getSpreadPosition().spreadIndex).toBe(1);
    expect(second.handle().getSpreadPosition().spreadIndex).toBe(0);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
    await settle();
    expect(first.handle().getSpreadPosition().spreadIndex).toBe(1);
    expect(second.handle().getSpreadPosition().spreadIndex).toBe(0);
  });

  it("removes the chapter navigation with chapterNavMode='none'", () => {
    const { container } = renderReader({ epub: EPUB, title: 'T', chapterNavMode: 'none' });
    expect(container.querySelector('.mejiro-reader-chapter-nav')).toBeNull();
    expect(container.querySelector('.mejiro-reader-chapter-panel')).toBeNull();
  });

  it('takes the chrome switches in `features` and drops the old flat props and bare ones', () => {
    expectTypeErrors(
      `import type { MejiroReaderProps } from '@libraz/mejiro-vue';
const ok: MejiroReaderProps = {
  features: {
    settings: false,
    stats: true,
    pageIndicator: false,
    imageOverlayButton: true,
    keyboard: false,
    dropZone: true,
    surfaceTap: false,
  },
  chapterNavMode: 'none',
};
void ok;
const p1: MejiroReaderProps = { bare: true };
const p2: MejiroReaderProps = { enableHeader: false };
const p3: MejiroReaderProps = { enableStats: false };
const p4: MejiroReaderProps = { enableSettings: false };
const p5: MejiroReaderProps = { enablePageIndicator: false };
const p6: MejiroReaderProps = { enableImageOverlay: true };
const p7: MejiroReaderProps = { enableChapterNav: false };
const p8: MejiroReaderProps = { showSettings: false };
const p9: MejiroReaderProps = { features: { showStats: true } };`,
      {
        fails: [
          'const p1',
          'const p2',
          'const p3',
          'const p4',
          'const p5',
          'const p6',
          'const p7',
          'const p8',
          'const p9',
        ],
      },
    );
  });
});

describe('MejiroReader (Vue) — props types', () => {
  it('exports one props type per book source, with the sources exclusive', () => {
    expectTypeErrors(
      `import type { ManuscriptChapter } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import type {
  MejiroReaderCommonProps,
  MejiroReaderManuscriptProps,
  MejiroReaderParsedProps,
  MejiroReaderPickerProps,
  MejiroReaderUrlProps,
} from '@libraz/mejiro-vue';
declare const epub: EpubBook;
declare const chapters: readonly ManuscriptChapter[];
const parsed: MejiroReaderParsedProps = { epub };
const url: MejiroReaderUrlProps = { epubUrl: '/book.epub' };
const picker: MejiroReaderPickerProps = { features: { dropZone: true } };
const manuscript: MejiroReaderManuscriptProps = { manuscript: chapters, dialect: 'narou' };
const common: MejiroReaderCommonProps = { chapterIndex: 1, spreadIndex: 2, anchor: null };
void [parsed, url, picker, manuscript, common];
const p1: MejiroReaderParsedProps = { epub, epubUrl: '/book.epub' };
const p2: MejiroReaderUrlProps = { epubUrl: '/book.epub', manuscript: chapters };
const p3: MejiroReaderManuscriptProps = { manuscript: chapters, epub };
const p4: MejiroReaderCommonProps = { chapter: 1 };
const p5: MejiroReaderCommonProps = { spreadIdx: 1 };
const p6: MejiroReaderCommonProps = { fallbackHtml: '<p></p>' };`,
      { fails: ['const p1', 'const p2', 'const p3', 'const p4', 'const p5', 'const p6'] },
    );
  });

  it('shows the epub without logging when epub and epubUrl are both given', async () => {
    vi.useFakeTimers();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const onLoad = vi.fn();
    renderReader({ epub: EPUB, epubUrl: '/other.epub', onLoad });
    await settle();
    expect(warn).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(onLoad).toHaveBeenCalledWith(EPUB);
  });

  it('takes partial BookOptions, readonly lists and the shared annotation type', () => {
    expectTypeErrors(
      `import type { FontChoice } from '@libraz/mejiro';
import type { MejiroReaderProps, ReaderAnnotation } from '@libraz/mejiro-vue';
const fonts: readonly FontChoice[] = [{ value: 'serif', label: 'Serif' }] as const;
const annotations: readonly ReaderAnnotation[] = [
  { chapterIndex: 0, start: { paragraphIndex: 0, charIndex: 0 }, end: { paragraphIndex: 0, charIndex: 2 } },
];
const ok: MejiroReaderProps = { options: { kinsoku: 'loose', fontSize: 18 }, fonts, annotations };
void ok;
const p1: MejiroReaderProps = { options: { mode: 'loose' } };
const p2: MejiroReaderProps = { annotations: [{ chapter: 0, start: { paragraphIndex: 0, charIndex: 0 }, end: { paragraphIndex: 0, charIndex: 1 } }] };`,
      { fails: ['const p1', 'const p2'] },
    );
  });

  it('resolves the auto spread mode itself and hands the spread a resolved one', async () => {
    vi.useFakeTimers();
    const { container } = renderReader({ epub: EPUB, spreadMode: 'single' });
    await settle();
    expect(container.querySelector('.mejiro-reader-spread--single')).not.toBeNull();
    expectTypeErrors(
      `import type { MejiroReaderProps, MejiroSpreadMode, ResolvedSpreadMode } from '@libraz/mejiro-vue';
const mode: MejiroSpreadMode = 'auto';
const ok: MejiroReaderProps = { spreadMode: mode };
void ok;
const resolved: ResolvedSpreadMode = 'auto';`,
      { fails: ['const resolved'] },
    );
  });
});

describe('MejiroReader (Vue) — fetchEpub', () => {
  it('hands fetchEpub the URL and a signal, takes Uint8Array bytes, and aborts it on a new URL', async () => {
    const signals: AbortSignal[] = [];
    const fetchEpub = vi.fn((_url: string, options: { signal: AbortSignal }) => {
      signals.push(options.signal);
      return new Promise<Uint8Array>(() => {});
    });
    const url = ref('/a.epub');
    render(
      defineComponent({
        setup: () => () => h(MejiroReader, { epubUrl: url.value, fetchEpub }),
      }),
    );
    await flushPromises();
    expect(fetchEpub).toHaveBeenCalledWith('/a.epub', { signal: expect.any(AbortSignal) });

    url.value = '/b.epub';
    await flushPromises();
    expect(fetchEpub).toHaveBeenLastCalledWith('/b.epub', { signal: expect.any(AbortSignal) });
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);
    expectTypeErrors(
      `import type { MejiroReaderProps } from '@libraz/mejiro-vue';
const ok: MejiroReaderProps = {
  fetchEpub: async (url: string, { signal }: { signal: AbortSignal }) =>
    new Uint8Array(await (await fetch(url, { signal })).arrayBuffer()),
};
void ok;
const p1: MejiroReaderProps = { fetchEpub: async (url: string) => url };`,
      { fails: ['const p1'] },
    );
  });

  it('aborts the fetch in flight when the reader unmounts', async () => {
    let signal: AbortSignal | undefined;
    const wrapper = mount(MejiroReader, {
      props: {
        epubUrl: '/a.epub',
        fetchEpub: (_url: string, options: { signal: AbortSignal }) => {
          signal = options.signal;
          return new Promise<Uint8Array>(() => {});
        },
      },
    });
    await flushPromises();
    expect(signal?.aborted).toBe(false);
    wrapper.unmount();
    expect(signal?.aborted).toBe(true);
  });
});
