// @vitest-environment happy-dom

import type { MejiroReaderFeatures } from '@libraz/mejiro';
import type { EpubBook } from '@libraz/mejiro/epub';
import { render } from '@testing-library/vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { enMessages } from '../src/i18n.js';
import { MejiroReader } from '../src/index.js';
import { giveElementsAClientBox } from './helpers/fixtures.js';

giveElementsAClientBox();

const EPUB: EpubBook = {
  title: 'Book',
  author: 'A',
  chapters: [
    {
      title: 'One',
      paragraphs: Array.from({ length: 4 }, (_, i) => ({
        text: `段落${i}。`.repeat(40),
        inlineAnnotations: [],
      })),
    },
  ],
};

const unmounts: Array<() => void> = [];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const unmount of unmounts.splice(0)) unmount();
  vi.useRealTimers();
});

async function mountWith(features?: MejiroReaderFeatures): Promise<Element> {
  const { container, unmount } = render(MejiroReader, {
    props: { epub: EPUB, title: 'T', features },
  });
  unmounts.push(unmount);
  for (let i = 0; i < 3; i++) {
    await vi.runAllTimersAsync();
    await nextTick();
  }
  return container;
}

function hasButton(container: Element, label: string): boolean {
  return [...container.querySelectorAll('.mejiro-reader-header button')].some(
    (b) => b.textContent === label,
  );
}

function defaultsOf(container: Element) {
  return {
    settings: container.querySelector('.mejiro-reader-settings-panel') !== null,
    pageIndicator: container.querySelector('.mejiro-reader-page-indicator') !== null,
    keyboard: container.querySelector('.mejiro-reader')?.getAttribute('tabindex') === '0',
    bookmarks: hasButton(container, enMessages.bookmarksButton),
    search: hasButton(container, enMessages.searchButton),
    stats: container.querySelector('.mejiro-reader-stats') !== null,
  };
}

describe('MejiroReader (Vue) — features', () => {
  it('keeps every default with features absent or empty', async () => {
    const absent = defaultsOf(await mountWith());
    const empty = defaultsOf(await mountWith({}));
    expect(absent).toEqual({
      settings: true,
      pageIndicator: true,
      keyboard: true,
      bookmarks: false,
      search: false,
      stats: false,
    });
    expect(empty).toEqual(absent);
  });

  it('turns a default-on feature off', async () => {
    const container = await mountWith({ settings: false });
    expect(container.querySelector('.mejiro-reader-settings-panel')).toBeNull();
  });

  it('turns a default-off feature on', async () => {
    const container = await mountWith({ bookmarks: true });
    expect(hasButton(container, enMessages.bookmarksButton)).toBe(true);
    expect(hasButton(container, enMessages.searchButton)).toBe(false);
  });
});
