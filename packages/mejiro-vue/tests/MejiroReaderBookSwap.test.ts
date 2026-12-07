// @vitest-environment happy-dom

import { MejiroBook } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { render } from '@testing-library/vue';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref, shallowRef } from 'vue';
import { MejiroReader, type MejiroReaderHandle } from '../src/MejiroReader.js';
import { giveElementsAClientBox } from './helpers/fixtures.js';

giveElementsAClientBox();

function threeChapterEpub(title: string): EpubBook {
  return {
    title,
    author: 'Author',
    chapters: [0, 1, 2].map((i) => ({
      title: `Chapter ${i}`,
      paragraphs: [{ text: `${title}${i}`, inlineAnnotations: [] }],
    })),
  };
}

async function settle(step?: () => void): Promise<void> {
  step?.();
  for (let i = 0; i < 3; i++) {
    await vi.runAllTimersAsync();
    await nextTick();
  }
}

/** Mounts a reader over a swappable book, with a v-model chapter when `controlled`. */
function mountSwappable(controlled: boolean) {
  const chapterIndex = ref(0);
  const onChapterChange = vi.fn((next: number) => {
    chapterIndex.value = next;
  });
  const reader = ref<MejiroReaderHandle | null>(null);
  const epub = shallowRef(threeChapterEpub('A'));
  render(
    defineComponent({
      setup: () => () =>
        h(MejiroReader, {
          ref: reader,
          epub: epub.value,
          ...(controlled
            ? { chapterIndex: chapterIndex.value, 'onUpdate:chapterIndex': onChapterChange }
            : {}),
        }),
    }),
  );
  return { reader, epub, onChapterChange };
}

describe('MejiroReader (Vue) — book swap', () => {
  it('resets an uncontrolled chapter to 0 and lays out only chapter 0 of the new book', async () => {
    vi.useFakeTimers();
    const layoutSpy = vi.spyOn(MejiroBook.prototype, 'layoutChapter');
    try {
      const { reader, epub } = mountSwappable(false);
      await settle();
      await settle(() => reader.value?.goToChapter(2));
      expect(reader.value?.getSpreadPosition().chapterIndex).toBe(2);
      layoutSpy.mockClear();

      const second = threeChapterEpub('B');
      await settle(() => {
        epub.value = second;
      });

      expect(layoutSpy).toHaveBeenCalledTimes(1);
      expect(layoutSpy.mock.calls[0][0]).toBe(second.chapters[0]);
      expect(reader.value?.getSpreadPosition().chapterIndex).toBe(0);
    } finally {
      layoutSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('keeps a controlled chapter, lays out only that chapter of the new book and reports nothing', async () => {
    vi.useFakeTimers();
    const layoutSpy = vi.spyOn(MejiroBook.prototype, 'layoutChapter');
    try {
      const { reader, epub, onChapterChange } = mountSwappable(true);
      await settle();
      await settle(() => reader.value?.goToChapter(2));
      expect(reader.value?.getSpreadPosition().chapterIndex).toBe(2);
      layoutSpy.mockClear();
      onChapterChange.mockClear();

      const second = threeChapterEpub('B');
      await settle(() => {
        epub.value = second;
      });

      expect(layoutSpy).toHaveBeenCalledTimes(1);
      expect(layoutSpy.mock.calls[0][0]).toBe(second.chapters[2]);
      expect(onChapterChange).not.toHaveBeenCalled();
      expect(reader.value?.getSpreadPosition().chapterIndex).toBe(2);
    } finally {
      layoutSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('clamps a controlled chapter to the chapters of the new book', async () => {
    vi.useFakeTimers();
    try {
      const { reader, epub, onChapterChange } = mountSwappable(true);
      await settle();
      await settle(() => reader.value?.goToChapter(2));
      onChapterChange.mockClear();

      const short = threeChapterEpub('C');
      await settle(() => {
        epub.value = { ...short, chapters: short.chapters.slice(0, 2) };
      });

      expect(reader.value?.getSpreadPosition().chapterIndex).toBe(1);
      expect(onChapterChange).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
