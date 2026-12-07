// @vitest-environment happy-dom

import type { Bookmark } from '@libraz/mejiro';
import { excerptAt, searchBook } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { COMPACT_VIEWPORT_QUERY } from '@libraz/mejiro/render';
import { render } from '@testing-library/vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref, shallowRef } from 'vue';
import { enMessages } from '../src/i18n.js';
import { MejiroReader, type MejiroReaderHandle } from '../src/MejiroReader.js';
import { giveElementsAClientBox } from './helpers/fixtures.js';

giveElementsAClientBox();

/** Pages per chapter; each paragraph fills one page in the test DOM. */
const PAGES = 7;

function pagedChapter(title: string): EpubBook['chapters'][number] {
  return {
    title,
    paragraphs: Array.from({ length: PAGES }, (_, i) => ({
      text: `段落${i}。`.repeat(40),
      inlineAnnotations: [],
    })),
  };
}

function book(title = 'Navigation Book'): EpubBook {
  return {
    title,
    author: 'Author',
    chapters: [pagedChapter('First'), pagedChapter('Second')],
  };
}

/** Two bookmarks in reading order: chapter 0 page 4 (spread 2), chapter 1 page 2 (spread 1). */
const BOOKMARKS: Bookmark[] = [
  { id: 'c', chapterIndex: 1, paragraphIndex: 2, charIndex: 0 },
  { id: 'b', chapterIndex: 0, paragraphIndex: 4, charIndex: 0 },
];

/** Drains timers and the renders they schedule. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await vi.runAllTimersAsync();
    await nextTick();
  }
}

/** Moves the fake clock on a millisecond, so Vue never drops an event as older than its listener. */
function tick(): void {
  vi.advanceTimersByTime(1);
}

const unmounts: Array<() => void> = [];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const unmount of unmounts.splice(0)) unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function mountReader(props: Record<string, unknown>) {
  const reader = ref<MejiroReaderHandle | null>(null);
  const epub = shallowRef<EpubBook>(book());
  const Wrapped = defineComponent({
    setup: () => () => h(MejiroReader, { ref: reader, epub: epub.value, ...props }),
  });
  const { container, unmount } = render(Wrapped);
  unmounts.push(unmount);
  await settle();
  const handle = () => reader.value as MejiroReaderHandle;
  return {
    container,
    epub,
    handle,
    position: () => {
      const { chapterIndex, spreadIndex } = handle().getSpreadPosition();
      return [chapterIndex, spreadIndex];
    },
    sheet: () => container.querySelector('aside.mejiro-reader-sheet'),
    back: () => container.querySelector<HTMLButtonElement>('button.mejiro-reader-back'),
    headerButton: (label: string) =>
      [...container.querySelectorAll<HTMLButtonElement>('.mejiro-reader-header button')].find(
        (b) => b.textContent === label,
      ) ?? null,
  };
}

type Mounted = Awaited<ReturnType<typeof mountReader>>;

async function press(el: Element | null): Promise<void> {
  expect(el).not.toBeNull();
  tick();
  (el as HTMLElement).click();
  await settle();
}

/** Clicks row `i` of the list shown in the sheet. */
async function pickRow(m: Mounted, i: number): Promise<void> {
  const rows = m.sheet()?.querySelectorAll('.mejiro-reader-list-main') ?? [];
  await press(rows[i] ?? null);
}

async function typeQuery(m: Mounted, query: string): Promise<void> {
  const input = m.sheet()?.querySelector<HTMLInputElement>('.mejiro-reader-search-input');
  expect(input).not.toBeNull();
  tick();
  (input as HTMLInputElement).value = query;
  input?.dispatchEvent(new Event('input', { bubbles: true }));
  await nextTick();
}

describe('MejiroReader (Vue) — header and sheet', () => {
  it('draws no header and no sheet when no panel is enabled', async () => {
    const m = await mountReader({});
    expect(m.container.querySelector('.mejiro-reader-header')).toBeNull();
    expect(m.sheet()).toBeNull();
    expect(m.back()).toBeNull();
  });

  it('draws the header with one button per enabled panel, without a title', async () => {
    const m = await mountReader({
      features: { bookmarks: true, search: true, annotationList: true },
    });
    expect(m.container.querySelector('.mejiro-reader-header')).not.toBeNull();
    expect(m.container.querySelector('.mejiro-reader-logo')).toBeNull();
    for (const label of [
      enMessages.bookmarksButton,
      enMessages.searchButton,
      enMessages.annotationsButton,
    ]) {
      expect(m.headerButton(label)).not.toBeNull();
    }
  });

  it('shows one panel at a time, switched by the header buttons', async () => {
    const m = await mountReader({ features: { bookmarks: true, search: true } });
    await press(m.headerButton(enMessages.bookmarksButton));
    expect(m.container.querySelectorAll('aside.mejiro-reader-sheet')).toHaveLength(1);
    expect(m.sheet()?.querySelector('.mejiro-reader-list')).not.toBeNull();
    expect(m.sheet()?.querySelector('.mejiro-reader-search-input')).toBeNull();

    await press(m.headerButton(enMessages.searchButton));
    expect(m.container.querySelectorAll('aside.mejiro-reader-sheet')).toHaveLength(1);
    expect(m.sheet()?.querySelector('.mejiro-reader-search-input')).not.toBeNull();
  });

  it('closes the panel with its close button, its header button, and Escape', async () => {
    const m = await mountReader({ features: { bookmarks: true } });
    await press(m.headerButton(enMessages.bookmarksButton));
    await press(m.sheet()?.querySelector(`button[aria-label="${enMessages.closePanel}"]`) ?? null);
    expect(m.sheet()).toBeNull();

    await press(m.headerButton(enMessages.bookmarksButton));
    await press(m.headerButton(enMessages.bookmarksButton));
    expect(m.sheet()).toBeNull();

    await press(m.headerButton(enMessages.bookmarksButton));
    tick();
    m.container
      .querySelector('.mejiro-reader')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(m.sheet()).toBeNull();
  });
});

describe('MejiroReader (Vue) — bookmarks', () => {
  it('adds a bookmark at the position on screen with its excerpt', async () => {
    const onBookmarkAdd = vi.fn();
    const m = await mountReader({ features: { bookmarks: true }, spreadIndex: 1, onBookmarkAdd });
    await press(m.headerButton(enMessages.bookmarksButton));
    const add = [...(m.sheet()?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === enMessages.bookmarkAdd,
    );
    await press(add ?? null);
    const anchor = m.handle().getAnchor();
    expect(anchor).not.toBeNull();
    const { chapterIndex, paragraphIndex, charIndex } = anchor as NonNullable<typeof anchor>;
    expect(onBookmarkAdd.mock.calls).toEqual([
      [
        {
          chapterIndex,
          paragraphIndex,
          charIndex,
          excerpt: excerptAt(book().chapters[chapterIndex], { paragraphIndex, charIndex }),
        },
      ],
    ]);
  });

  it('jumps to a picked bookmark and goes back to where it was', async () => {
    const m = await mountReader({ features: { bookmarks: true }, bookmarks: BOOKMARKS });
    expect(m.handle().canGoBack()).toBe(false);
    await press(m.headerButton(enMessages.bookmarksButton));
    await pickRow(m, 1);
    expect(m.position()).toEqual([1, 1]);
    expect(m.handle().canGoBack()).toBe(true);
    expect(m.back()?.getAttribute('aria-label') ?? m.back()?.textContent).toBe(enMessages.goBack);
    expect(m.container.querySelector('.mejiro-reader-footer')?.contains(m.back())).toBe(true);

    await press(m.back());
    expect(m.position()).toEqual([0, 0]);
    expect(m.handle().canGoBack()).toBe(false);
    expect(m.back()).toBeNull();
    expect(m.container.querySelector('.mejiro-reader-footer')).toBeNull();
  });

  it('offers removal only to a host that listens for it', async () => {
    const plain = await mountReader({ features: { bookmarks: true }, bookmarks: BOOKMARKS });
    await press(plain.headerButton(enMessages.bookmarksButton));
    expect(plain.sheet()?.querySelector('.mejiro-reader-list-remove')).toBeNull();

    const onBookmarkRemove = vi.fn();
    const m = await mountReader({
      features: { bookmarks: true },
      bookmarks: BOOKMARKS,
      onBookmarkRemove,
    });
    await press(m.headerButton(enMessages.bookmarksButton));
    await press(m.sheet()?.querySelectorAll('.mejiro-reader-list-remove')[1] ?? null);
    expect(onBookmarkRemove.mock.calls).toEqual([['c']]);
  });
});

describe('MejiroReader (Vue) — back stack', () => {
  it('keeps the latest 20 positions, dropping the oldest', async () => {
    const m = await mountReader({ features: { bookmarks: true }, bookmarks: BOOKMARKS });
    await press(m.headerButton(enMessages.bookmarksButton));
    // 21 jumps alternating b (chapter 0, spread 2) and c (chapter 1, spread 1).
    for (let i = 0; i < 21; i++) await pickRow(m, i % 2);
    expect(m.position()).toEqual([0, 2]);
    for (let i = 0; i < 20; i++) {
      expect(m.handle().canGoBack()).toBe(true);
      await m.handle().goBack();
      await settle();
    }
    // The start position was the 21st entry back, and was dropped.
    expect(m.position()).toEqual([0, 2]);
    expect(m.handle().canGoBack()).toBe(false);
  });

  it('goes back in last-in first-out order', async () => {
    const m = await mountReader({ features: { bookmarks: true }, bookmarks: BOOKMARKS });
    await press(m.headerButton(enMessages.bookmarksButton));
    await pickRow(m, 0);
    await pickRow(m, 1);
    expect(m.position()).toEqual([1, 1]);
    await press(m.back());
    expect(m.position()).toEqual([0, 2]);
    await press(m.back());
    expect(m.position()).toEqual([0, 0]);
    expect(m.back()).toBeNull();
  });

  it('resolves goBack without moving when the stack is empty', async () => {
    const m = await mountReader({});
    await m.handle().goBack();
    await settle();
    expect(m.position()).toEqual([0, 0]);
  });

  it('does not stack page turns or chapter advance', async () => {
    const m = await mountReader({ features: { chapterAdvance: true } });
    for (let i = 0; i < 4; i++) {
      m.handle().next();
      await settle();
    }
    expect(m.position()).toEqual([1, 0]);
    expect(m.handle().canGoBack()).toBe(false);
    expect(m.back()).toBeNull();
  });

  it('stacks a chapter switch from the chapter navigation', async () => {
    const m = await mountReader({ title: 'T', spreadIndex: 1 });
    const select = m.container.querySelector<HTMLSelectElement>('.mejiro-reader-header select');
    expect(select).not.toBeNull();
    tick();
    (select as HTMLSelectElement).value = '1';
    select?.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(m.position()).toEqual([1, 0]);
    await press(m.back());
    expect(m.position()).toEqual([0, 1]);
  });

  it('stacks a slider jump', async () => {
    const m = await mountReader({ features: { pageSlider: true } });
    const slider = m.container.querySelector<HTMLInputElement>(
      '.mejiro-reader-footer input[type="range"]',
    );
    expect(slider).not.toBeNull();
    tick();
    (slider as HTMLInputElement).value = slider?.max ?? '1000';
    slider?.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(m.position()[0]).toBe(1);
    expect(m.handle().canGoBack()).toBe(true);
    await press(m.back());
    expect(m.position()).toEqual([0, 0]);
  });

  it('empties the stack when the book changes', async () => {
    const m = await mountReader({ features: { bookmarks: true }, bookmarks: BOOKMARKS });
    await press(m.headerButton(enMessages.bookmarksButton));
    await pickRow(m, 0);
    expect(m.handle().canGoBack()).toBe(true);
    m.epub.value = book('Another Book');
    await settle();
    expect(m.handle().canGoBack()).toBe(false);
    expect(m.back()).toBeNull();
  });
});

describe('MejiroReader (Vue) — search', () => {
  it('searches the whole book 200 ms after the query changes', async () => {
    const m = await mountReader({ features: { search: true } });
    await press(m.headerButton(enMessages.searchButton));
    await typeQuery(m, '段落3');
    vi.advanceTimersByTime(199);
    await nextTick();
    expect(m.sheet()?.querySelectorAll('.mejiro-reader-list-item')).toHaveLength(0);
    vi.advanceTimersByTime(1);
    await nextTick();
    const expected = searchBook(book().chapters, '段落3');
    expect(expected.length).toBeGreaterThan(0);
    expect(m.sheet()?.querySelectorAll('.mejiro-reader-list-item')).toHaveLength(expected.length);
  });

  it('jumps to a picked match, highlights it until the next move, and stacks the jump', async () => {
    const m = await mountReader({ features: { search: true } });
    await press(m.headerButton(enMessages.searchButton));
    await typeQuery(m, '段落3');
    await settle();
    const matches = searchBook(book().chapters, '段落3');
    const target = matches.findIndex((match) => match.chapterIndex === 1);
    await pickRow(m, target);
    expect(m.position()).toEqual([1, 1]);
    expect(m.handle().canGoBack()).toBe(true);
    const hit = () =>
      [...m.container.querySelectorAll('.mejiro-selection-rect')].filter((el) =>
        (el.getAttribute('style') ?? '').includes('--mejiro-search-bg'),
      );
    expect(hit().length).toBeGreaterThan(0);

    m.handle().next();
    await settle();
    expect(hit()).toHaveLength(0);
  });
});

describe('MejiroReader (Vue) — annotation list', () => {
  const ANNOTATIONS = [
    {
      id: 'a1',
      chapterIndex: 1,
      start: { paragraphIndex: 2, charIndex: 0 },
      end: { paragraphIndex: 2, charIndex: 4 },
      note: 'memo',
    },
    {
      chapterIndex: 0,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 4 },
    },
  ];

  it('lists only annotations with an id, jumps to one, and stacks the jump', async () => {
    const m = await mountReader({ features: { annotationList: true }, annotations: ANNOTATIONS });
    await press(m.headerButton(enMessages.annotationsButton));
    expect(m.sheet()?.querySelectorAll('.mejiro-reader-list-item')).toHaveLength(1);
    expect(m.sheet()?.querySelector('.mejiro-reader-list-note')?.textContent).toBe('memo');
    await pickRow(m, 0);
    expect(m.position()).toEqual([1, 1]);
    expect(m.handle().canGoBack()).toBe(true);
  });

  it('reports a removal by id to a host that listens for it', async () => {
    const onAnnotationRemove = vi.fn();
    const m = await mountReader({
      features: { annotationList: true },
      annotations: ANNOTATIONS,
      onAnnotationRemove,
    });
    await press(m.headerButton(enMessages.annotationsButton));
    await press(m.sheet()?.querySelector('.mejiro-reader-list-remove') ?? null);
    expect(onAnnotationRemove.mock.calls).toEqual([['a1']]);
  });
});

/** Answers the compact-viewport query with `compact`. */
function stubCompactViewport(compact: boolean): void {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        media: query,
        matches: compact && query === COMPACT_VIEWPORT_QUERY,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
}

describe('MejiroReader (Vue) — sheet markup and placement', () => {
  it('places the sheet in the body right after the surface', async () => {
    const m = await mountReader({ features: { bookmarks: true } });
    await press(m.headerButton(enMessages.bookmarksButton));
    const surface = m.container.querySelector('.mejiro-reader-surface');
    expect(surface?.nextElementSibling).toBe(m.sheet());
    expect(m.sheet()?.parentElement?.classList.contains('mejiro-reader-body')).toBe(true);
    expect(m.sheet()?.querySelector('span.mejiro-reader-sheet-title')?.textContent).toBe(
      enMessages.bookmarksTitle,
    );
  });

  it('marks the open panel on its header button with aria-expanded', async () => {
    const m = await mountReader({ features: { bookmarks: true, search: true } });
    await press(m.headerButton(enMessages.bookmarksButton));
    expect(m.headerButton(enMessages.bookmarksButton)?.getAttribute('aria-expanded')).toBe('true');
    expect(m.headerButton(enMessages.searchButton)?.getAttribute('aria-expanded')).toBe('false');
    const actions = m.container.querySelector('.mejiro-reader-header-actions');
    expect(actions?.firstElementChild?.textContent).toBe(enMessages.bookmarksButton);
  });

  it('draws the add button with the plain button class, and none without a listener', async () => {
    const m = await mountReader({ features: { bookmarks: true }, onBookmarkAdd: vi.fn() });
    await press(m.headerButton(enMessages.bookmarksButton));
    const add = [...(m.sheet()?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === enMessages.bookmarkAdd,
    );
    expect(add?.className).toBe('mejiro-reader-btn');
    expect(add?.disabled).toBe(false);

    const bare = await mountReader({ features: { bookmarks: true } });
    await press(bare.headerButton(enMessages.bookmarksButton));
    const none = [...(bare.sheet()?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === enMessages.bookmarkAdd,
    );
    expect(none).toBeUndefined();
  });

  it.each([
    [true, false],
    [false, true],
  ])('after a jump from a row, compact=%s leaves the sheet open=%s', async (compact, open) => {
    stubCompactViewport(compact);
    const m = await mountReader({
      features: { bookmarks: true, search: true, annotationList: true },
      bookmarks: BOOKMARKS,
      annotations: [
        {
          id: 'a1',
          chapterIndex: 1,
          start: { paragraphIndex: 2, charIndex: 0 },
          end: { paragraphIndex: 2, charIndex: 4 },
        },
      ],
    });
    await press(m.headerButton(enMessages.bookmarksButton));
    await pickRow(m, 1);
    expect(m.position()).toEqual([1, 1]);
    expect(m.sheet() !== null).toBe(open);

    await press(m.headerButton(enMessages.annotationsButton));
    await pickRow(m, 0);
    expect(m.sheet() !== null).toBe(open);

    await press(m.headerButton(enMessages.searchButton));
    await typeQuery(m, '段落3');
    await settle();
    await pickRow(m, 0);
    expect(m.position()).toEqual([0, 1]);
    expect(m.sheet() !== null).toBe(open);
  });
});

describe('MejiroReader (Vue) — search hit lifetime', () => {
  it('drops the hit mark when the book changes, even on the same position', async () => {
    const m = await mountReader({ features: { search: true } });
    await press(m.headerButton(enMessages.searchButton));
    await typeQuery(m, '段落0');
    await settle();
    await pickRow(m, 0);
    expect(m.position()).toEqual([0, 0]);
    const hit = () =>
      [...m.container.querySelectorAll('.mejiro-selection-rect')].filter((el) =>
        (el.getAttribute('style') ?? '').includes('--mejiro-search-bg'),
      );
    expect(hit().length).toBeGreaterThan(0);

    m.epub.value = book('Another Book');
    await settle();
    expect(m.position()).toEqual([0, 0]);
    expect(hit()).toHaveLength(0);
  });
});
