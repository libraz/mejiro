// @vitest-environment happy-dom

import type { MejiroReaderPreferences } from '@libraz/mejiro';
import { DEFAULT_PAGE_PADDING } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { render } from '@testing-library/vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { enMessages } from '../src/i18n.js';
import {
  MejiroReader,
  type MejiroReaderHandle,
  type MejiroReaderSettingsSlot,
} from '../src/MejiroReader.js';
import { giveElementsAClientBox } from './helpers/fixtures.js';

giveElementsAClientBox();

/** Pages per chapter; each paragraph fills one page in the test DOM. */
const PAGES = 7;
const LAST_SPREAD = Math.ceil(PAGES / 2) - 1;

function pagedChapter(title: string): EpubBook['chapters'][number] {
  return {
    title,
    paragraphs: Array.from({ length: PAGES }, (_, i) => ({
      text: `段落${i}。`.repeat(40),
      inlineAnnotations: [],
    })),
  };
}

function book(overrides: Partial<EpubBook> = {}): EpubBook {
  return {
    title: 'Chrome Book',
    author: 'Author',
    chapters: [pagedChapter('First'), pagedChapter('Second')],
    ...overrides,
  };
}

/** Drains timers and the renders they schedule. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await vi.runAllTimersAsync();
    await nextTick();
  }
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

async function mountReader(props: Record<string, unknown>, slots?: Record<string, unknown>) {
  const reader = ref<MejiroReaderHandle | null>(null);
  const Wrapped = defineComponent({
    setup: () => () => h(MejiroReader, { ref: reader, ...props }, slots),
  });
  const { container, unmount } = render(Wrapped);
  unmounts.push(unmount);
  await settle();
  return {
    container,
    handle: () => reader.value as MejiroReaderHandle,
    root: () => container.querySelector('.mejiro-reader') as HTMLElement,
  };
}

/** Commits `value` into a form control the way a user edit does. */
async function commit(el: Element | null, value: string): Promise<void> {
  expect(el).not.toBeNull();
  const control = el as HTMLInputElement | HTMLSelectElement;
  // Vue drops an event stamped with the millisecond its listener was attached in.
  vi.advanceTimersByTime(1);
  control.value = value;
  control.dispatchEvent(new Event('change', { bubbles: true }));
  await settle();
}

function groupTitles(container: Element): string[] {
  return Array.from(
    container.querySelectorAll('.mejiro-reader-settings-group-title'),
    (el) => el.textContent ?? '',
  );
}

describe('MejiroReader (Vue) — defaults', () => {
  it('keeps the timed turn, the theme paper and no footer when no new prop is given', async () => {
    const { container, root } = await mountReader({ epub: book() });
    expect(container.querySelector('.mejiro-reader-spread')).not.toBeNull();
    expect(container.querySelector('.mejiro-turn')).toBeNull();
    expect(container.querySelector('.mejiro-reader-footer')).toBeNull();
    expect(container.querySelector('.mejiro-reader-page-furniture')).toBeNull();
    expect(root().hasAttribute('data-mejiro-paper-texture')).toBe(false);
    expect(root().hasAttribute('data-mejiro-custom-paper')).toBe(false);
    expect(root().getAttribute('style')).toBeNull();
  });

  it('offers the turn, paper and margin settings in its own panel', async () => {
    const { container } = await mountReader({ epub: book() });
    expect(groupTitles(container)).toEqual([
      enMessages.settingsFont,
      enMessages.settingsLayout,
      enMessages.settingsTurnEffect,
      enMessages.settingsPaper,
      enMessages.settingsMargins,
    ]);
  });

  it('turns through the layer only in paginated mode', async () => {
    const { container } = await mountReader({
      epub: book(),
      mode: 'scroll',
      preferences: { turnEffect: 'curl' },
    });
    expect(container.querySelector('.mejiro-turn')).toBeNull();
  });
});

describe('MejiroReader (Vue) — preferences', () => {
  it('keeps preferences itself and applies an edit from its settings panel', async () => {
    const { container, root } = await mountReader({
      epub: book(),
      preferences: { paperColor: '#eeddcc' },
    });
    expect(root().style.getPropertyValue('--mejiro-bg-paper')).toBe('#eeddcc');
    expect(root().hasAttribute('data-mejiro-custom-paper')).toBe(true);

    await commit(
      container.querySelector(`select[aria-label="${enMessages.settingsTurnEffect}"]`),
      'curl',
    );
    const layer = container.querySelector('.mejiro-turn');
    expect(layer?.getAttribute('data-mejiro-turn-effect')).toBe('curl');

    await commit(container.querySelector('input[id$="-inkColor"]'), '#112233');
    expect(root().style.getPropertyValue('--mejiro-ink')).toBe('#112233');
    expect(root().style.getPropertyValue('--mejiro-bg-paper')).toBe('#eeddcc');

    await commit(container.querySelector('select[id$="-texture"]'), 'laid');
    expect(root().getAttribute('data-mejiro-paper-texture')).toBe('laid');
    // Later edits keep the effect chosen first.
    expect(container.querySelector('.mejiro-turn')?.getAttribute('data-mejiro-turn-effect')).toBe(
      'curl',
    );
  });

  it('reports an edit and follows the prop while update:preferences is listened to', async () => {
    const reported: MejiroReaderPreferences[] = [];
    const prefs = ref<MejiroReaderPreferences>({});
    const Wrapped = defineComponent({
      setup: () => () =>
        h(MejiroReader, {
          epub: book(),
          preferences: prefs.value,
          'onUpdate:preferences': (next: MejiroReaderPreferences) => reported.push(next),
        }),
    });
    const { container, unmount } = render(Wrapped);
    unmounts.push(unmount);
    await settle();

    await commit(
      container.querySelector(`select[aria-label="${enMessages.settingsTurnEffect}"]`),
      'slide',
    );
    expect(reported).toEqual([{ turnEffect: 'slide' }]);
    expect(container.querySelector('.mejiro-turn')).toBeNull();

    prefs.value = reported[0];
    await settle();
    expect(container.querySelector('.mejiro-turn')?.getAttribute('data-mejiro-turn-effect')).toBe(
      'slide',
    );
  });

  it('lays the paper colors over the theme override and ignores values that are not strings', async () => {
    const { root } = await mountReader({
      epub: book(),
      theme: { name: 'light', override: { '--mejiro-bg-paper': 'red', '--mejiro-ink': 'blue' } },
      preferences: { paperColor: '#fafafa', inkColor: 7 as unknown as string },
    });
    expect(root().style.getPropertyValue('--mejiro-bg-paper')).toBe('#fafafa');
    expect(root().style.getPropertyValue('--mejiro-ink')).toBe('blue');
    expect(root().hasAttribute('data-mejiro-custom-paper')).toBe(true);

    const plain = await mountReader({
      epub: book(),
      preferences: { paperColor: 5 as unknown as string, paperTexture: 'none' },
    });
    expect(plain.root().hasAttribute('data-mejiro-custom-paper')).toBe(false);
    expect(plain.root().style.getPropertyValue('--mejiro-bg-paper')).toBe('');
    expect(plain.root().getAttribute('data-mejiro-paper-texture')).toBe('none');
  });

  it('hands the preferences and margins to a settings slot', async () => {
    let slot: MejiroReaderSettingsSlot | null = null;
    const { container, root } = await mountReader(
      { epub: book() },
      {
        settings: (props: MejiroReaderSettingsSlot) => {
          slot = props;
          return h('div');
        },
      },
    );
    const live = () => slot as unknown as MejiroReaderSettingsSlot;
    expect(live().preferences).toEqual({});
    expect(live().pagePadding).toEqual({ ...DEFAULT_PAGE_PADDING });

    live().updatePreferences({ turnEffect: 'slide' });
    await settle();
    expect(container.querySelector('.mejiro-turn')?.getAttribute('data-mejiro-turn-effect')).toBe(
      'slide',
    );
    expect(live().preferences).toEqual({ turnEffect: 'slide' });

    live().updatePagePadding({ paddingX: 24 });
    await settle();
    expect(root().style.getPropertyValue('--mejiro-page-pad-x')).toBe('24px');
    expect(live().pagePadding.paddingX).toBe(24);
  });
});

describe('MejiroReader (Vue) — margins', () => {
  it('shows the margins the page was fitted with, else the page geometry', async () => {
    const fitted = await mountReader({ epub: book() });
    const x = fitted.container.querySelector<HTMLInputElement>('input[id$="-paddingX"]');
    expect(x?.value).toBe(String(DEFAULT_PAGE_PADDING.paddingX));
    expect(
      fitted.container.querySelector<HTMLInputElement>('input[id$="-paddingBottom"]')?.value,
    ).toBe(String(DEFAULT_PAGE_PADDING.paddingBottom));

    const given = await mountReader({ epub: book(), pageGeometry: { paddingX: 20 } });
    expect(given.container.querySelector<HTMLInputElement>('input[id$="-paddingX"]')?.value).toBe(
      '20',
    );
  });

  it('lays an edited margin over the page geometry and re-flows', async () => {
    const { container, root } = await mountReader({
      epub: book(),
      pageGeometry: { gutterOffset: 10 },
    });
    const clipHeight = () =>
      Number.parseFloat(
        container.querySelector<HTMLElement>('.mejiro-reader-page-clip')?.style.height ?? '',
      );
    const before = clipHeight();

    await commit(container.querySelector('input[id$="-paddingY"]'), '20');

    expect(root().style.getPropertyValue('--mejiro-page-pad-y')).toBe('20px');
    expect(container.querySelector<HTMLInputElement>('input[id$="-paddingY"]')?.value).toBe('20');
    // The re-flowed page gives the text the top margin it no longer reserves.
    expect(clipHeight()).toBe(before + DEFAULT_PAGE_PADDING.paddingY - 20);
  });

  it('reports the edit and keeps the prop while update:pageGeometry is listened to', async () => {
    const reported: unknown[] = [];
    const { container, root } = await mountReader({
      epub: book(),
      pageGeometry: { gutterOffset: 10 },
      'onUpdate:pageGeometry': (next: unknown) => reported.push(next),
    });

    await commit(container.querySelector('input[id$="-paddingX"]'), '30');

    expect(reported).toEqual([
      {
        gutterOffset: 10,
        paddingX: 30,
        paddingY: DEFAULT_PAGE_PADDING.paddingY,
        paddingBottom: DEFAULT_PAGE_PADDING.paddingBottom,
      },
    ]);
    expect(root().style.getPropertyValue('--mejiro-page-pad-x')).toBe('');
  });
});

describe('MejiroReader (Vue) — page furniture', () => {
  it('draws the declared items per page in place of the running heads', async () => {
    const { container, handle } = await mountReader({
      epub: book(),
      pageFurniture: {
        header: { left: ['pageNumber', 'bookTitle'] },
        footer: { right: ['percent', 'remainingPageCount'], left: ['chapterTitle'] },
      },
    });
    const header = () =>
      Array.from(
        container.querySelectorAll(
          '.mejiro-reader-page-furniture--header .mejiro-reader-page-furniture-left',
        ),
        (el) => el.textContent,
      );
    const footer = (side: 'left' | 'right') =>
      Array.from(
        container.querySelectorAll(
          `.mejiro-reader-page-furniture--footer .mejiro-reader-page-furniture-${side}`,
        ),
        (el) => el.textContent,
      );
    expect(header()).toEqual(['1　Chrome Book', '2　Chrome Book']);
    expect(container.querySelector('.mejiro-reader-page-header')).toBeNull();
    expect(footer('left')).toEqual(['First', 'First']);
    const right = footer('right');
    expect(right[0]).toBe('0%　Pages left: 6');
    expect(right[1]).toMatch(/^\d+%　Pages left: 5$/);

    handle().goToChapter(1);
    await settle();
    // Half the book lies before the second chapter.
    expect(footer('right')[0]).toBe('50%　Pages left: 6');
    expect(footer('left')[0]).toBe('Second');
  });

  it('draws an empty header and footer, not the running head, on the blank trailing page', async () => {
    const { container } = await mountReader({
      epub: book(),
      spreadIndex: LAST_SPREAD,
      pageFurniture: { header: { left: ['pageNumber'] }, footer: { left: ['pageNumber'] } },
    });
    const texts = (kind: 'header' | 'footer') =>
      Array.from(
        container.querySelectorAll(
          `.mejiro-reader-page-furniture--${kind} .mejiro-reader-page-furniture-left`,
        ),
        (el) => el.textContent,
      );
    expect(container.querySelector('.mejiro-reader-page-header')).toBeNull();
    expect(texts('header')).toEqual(['7', '']);
    expect(texts('footer')).toEqual(['7', '']);
  });

  it('shows the clock once mounted and moves it on at each minute', async () => {
    vi.setSystemTime(new Date(2026, 0, 1, 9, 59, 30));
    const { container } = await mountReaderWithoutSettle({
      epub: book(),
      locale: 'en',
      pageFurniture: { footer: { left: ['clock'] } },
    });
    const clock = () =>
      container.querySelector(
        '.mejiro-reader-page-furniture--footer .mejiro-reader-page-furniture-left',
      )?.textContent;
    await vi.advanceTimersByTimeAsync(1000);
    await nextTick();
    expect(clock()).toContain('09:59');

    await vi.advanceTimersByTimeAsync(30_000);
    await nextTick();
    expect(clock()).toContain('10:00');
  });
});

/** Mounts without draining timers, so the clock is not run forward. */
async function mountReaderWithoutSettle(props: Record<string, unknown>) {
  const { container, unmount } = render(
    defineComponent({ setup: () => () => h(MejiroReader, props) }),
  );
  unmounts.push(unmount);
  await nextTick();
  return { container };
}

describe('MejiroReader (Vue) — page slider', () => {
  it('draws a footer bar after the body with the position and its label', async () => {
    const { container } = await mountReader({ epub: book(), features: { pageSlider: true } });
    const body = container.querySelector('.mejiro-reader-body');
    const footer = body?.nextElementSibling;
    expect(footer?.tagName).toBe('FOOTER');
    expect(footer?.classList.contains('mejiro-reader-footer')).toBe(true);
    const input = footer?.querySelector<HTMLInputElement>('.mejiro-reader-page-slider-input');
    expect(input?.getAttribute('dir')).toBe('rtl');
    expect(input?.value).toBe('0');
    expect(footer?.querySelector('.mejiro-reader-page-slider-label')?.textContent).toBe(
      `0%　1 / ${LAST_SPREAD + 1}`,
    );
  });

  it('moves to the committed position, across chapters', async () => {
    const { container, handle } = await mountReader({
      epub: book(),
      features: { pageSlider: true },
    });
    await commit(container.querySelector('.mejiro-reader-page-slider-input'), '500');
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: 0 });
    expect(container.querySelector('.mejiro-reader-page-slider-label')?.textContent).toBe(
      `50%　1 / ${LAST_SPREAD + 1}`,
    );
  });
});

describe('MejiroReader (Vue) — tap zones and progression', () => {
  it('passes the tap zones to the spread', async () => {
    const { container, handle } = await mountReader({
      epub: book(),
      spreadIndex: 1,
      tapZones: { sideRatio: 0.3, left: 'prev', right: 'next' },
    });
    const left = container.querySelector<HTMLElement>('.mejiro-reader-nav-zone--left');
    expect(left?.classList.contains('mejiro-reader-nav-zone--prev')).toBe(true);
    expect(left?.style.getPropertyValue('--mejiro-tap-zone-width')).toBe('30%');

    // Vue drops an event stamped with the millisecond its listener was attached in.
    vi.advanceTimersByTime(1);
    left?.click();
    await settle();
    expect(handle().getSpreadPosition().spreadIndex).toBe(0);
  });

  it('follows a left-to-right book for zones, keys and the slider', async () => {
    const { container, handle, root } = await mountReader({
      epub: book({ pageProgressionDirection: 'ltr' }),
      features: { pageSlider: true },
    });
    const left = container.querySelector<HTMLElement>('.mejiro-reader-nav-zone--left');
    expect(left?.classList.contains('mejiro-reader-nav-zone--prev')).toBe(true);
    expect(container.querySelector('.mejiro-reader-page-slider-input')?.hasAttribute('dir')).toBe(
      false,
    );

    vi.advanceTimersByTime(1);
    root().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await settle();
    expect(handle().getSpreadPosition().spreadIndex).toBe(1);
  });
});

describe('MejiroReader (Vue) — chapter advance', () => {
  it('stays at the chapter end without features.chapterAdvance', async () => {
    const { handle } = await mountReader({ epub: book(), spreadIndex: LAST_SPREAD });
    handle().next();
    await settle();
    expect(handle().getSpreadPosition()).toMatchObject({
      chapterIndex: 0,
      spreadIndex: LAST_SPREAD,
    });
  });

  it('turns into the neighbouring chapter with the timed turn', async () => {
    const { handle } = await mountReader({
      epub: book(),
      spreadIndex: LAST_SPREAD,
      features: { chapterAdvance: true },
    });
    handle().next();
    await settle();
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: 0 });

    handle().prev();
    await settle();
    expect(handle().getSpreadPosition()).toMatchObject({
      chapterIndex: 0,
      spreadIndex: LAST_SPREAD,
    });
  });

  it('stops at either end of the book', async () => {
    const { handle } = await mountReader({ epub: book(), features: { chapterAdvance: true } });
    handle().prev();
    await settle();
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 0, spreadIndex: 0 });

    handle().goToChapter(1);
    await settle();
    handle().goToSpread(LAST_SPREAD);
    await settle();
    handle().next();
    await settle();
    expect(handle().getSpreadPosition()).toMatchObject({
      chapterIndex: 1,
      spreadIndex: LAST_SPREAD,
    });
  });
});
