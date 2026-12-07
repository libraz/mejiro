// @vitest-environment happy-dom

import {
  type Bookmark,
  type BookmarkInput,
  type MejiroStorage,
  parseBookmarks,
  serializeBookmarks,
} from '@libraz/mejiro';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type App, createApp, defineComponent, nextTick, ref } from 'vue';
import { useBookmarks } from '../src/useBookmarks.js';

function memoryStorage(): MejiroStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

function withSetup<T>(setup: () => T): { result: T; app: App; unmount: () => void } {
  let result!: T;
  const app = createApp(
    defineComponent({
      setup() {
        result = setup();
        return () => null;
      },
    }),
  );
  app.mount(document.createElement('div'));
  return { result, app, unmount: () => app.unmount() };
}

function bm(id: string, chapterIndex: number, paragraphIndex = 0, charIndex = 0): Bookmark {
  return { id, chapterIndex, paragraphIndex, charIndex };
}

/** Input of a new bookmark at the start of `chapterIndex`, leaving the id to the composable. */
function at(chapterIndex: number): BookmarkInput {
  return { chapterIndex, paragraphIndex: 0, charIndex: 0 };
}

function stored(...bookmarks: Bookmark[]): string {
  return JSON.stringify({ version: 1, bookmarks });
}

function ids(list: readonly Bookmark[]): string[] {
  return list.map((b) => b.id);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useBookmarks (Vue)', () => {
  it('hydrates the stored list sorted by position', () => {
    const storage = memoryStorage();
    storage.setItem('k', stored(bm('b', 2), bm('a', 0, 3), bm('c', 0, 1)));
    const { result, unmount } = withSetup(() => useBookmarks({ key: 'k', storage }));
    expect(ids(result.bookmarks.value)).toEqual(['c', 'a', 'b']);
    unmount();
  });

  it('starts empty without storage content and does not notify on hydration', () => {
    const onBookmarksChange = vi.fn();
    const { result, unmount } = withSetup(() =>
      useBookmarks({ key: 'k', storage: memoryStorage(), onBookmarksChange }),
    );
    expect(result.bookmarks.value).toEqual([]);
    expect(onBookmarksChange).not.toHaveBeenCalled();
    unmount();
  });

  it('add() fills id and createdAt, keeps the list sorted and notifies once', () => {
    vi.setSystemTime(new Date(1_700_000_000_000));
    const onBookmarksChange = vi.fn();
    const { result, unmount } = withSetup(() =>
      useBookmarks({ key: 'k', storage: memoryStorage(), onBookmarksChange }),
    );
    result.add({ chapterIndex: 2, paragraphIndex: 0, charIndex: 0 });
    const first = result.add({
      chapterIndex: 1,
      paragraphIndex: 4,
      charIndex: 2,
      excerpt: 'text',
    });
    expect(first.id).toBeTruthy();
    expect(first.createdAt).toBe(1_700_000_000_000);
    expect(first).toMatchObject({ chapterIndex: 1, paragraphIndex: 4, excerpt: 'text' });
    expect(result.bookmarks.value.map((b) => b.chapterIndex)).toEqual([1, 2]);
    expect(onBookmarksChange).toHaveBeenCalledTimes(2);
    expect(onBookmarksChange.mock.calls[1][0]).toEqual(result.bookmarks.value);
    unmount();
  });

  it('writes the latest list once, 250 ms after the last change', () => {
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() => useBookmarks({ key: 'k', storage }));
    result.add(at(0));
    vi.advanceTimersByTime(249);
    expect(storage.data.has('k')).toBe(false);
    result.add(at(1));
    vi.advanceTimersByTime(249);
    expect(storage.data.has('k')).toBe(false);
    vi.advanceTimersByTime(1);
    expect(parseBookmarks(storage.data.get('k') ?? null)).toHaveLength(2);
    unmount();
  });

  it.each([
    ['0 writes on the next tick', 0, 0],
    ['a negative value falls back to 250', -5, 250],
    ['NaN falls back to 250', Number.NaN, 250],
    ['Infinity falls back to 250', Number.POSITIVE_INFINITY, 250],
  ])('debounceMs: %s', (_name, debounceMs, delay) => {
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() => useBookmarks({ key: 'k', storage, debounceMs }));
    result.add(at(0));
    if (delay > 0) {
      vi.advanceTimersByTime(delay - 1);
      expect(storage.data.has('k')).toBe(false);
    }
    vi.advanceTimersByTime(delay > 0 ? 1 : 0);
    expect(storage.data.has('k')).toBe(true);
    unmount();
  });

  it('remove(id) drops the entry; an unknown id is a silent no-op', () => {
    const storage = memoryStorage();
    storage.setItem('k', stored(bm('a', 0), bm('b', 1)));
    const onBookmarksChange = vi.fn();
    const { result, unmount } = withSetup(() =>
      useBookmarks({ key: 'k', storage, onBookmarksChange }),
    );
    result.remove('zzz');
    expect(onBookmarksChange).not.toHaveBeenCalled();
    result.remove('a');
    expect(ids(result.bookmarks.value)).toEqual(['b']);
    expect(onBookmarksChange).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('update(id, patch) merges, re-sorts and ignores undefined fields and the id', () => {
    const storage = memoryStorage();
    storage.setItem('k', stored({ ...bm('a', 0), label: 'keep' }, bm('b', 1)));
    const onBookmarksChange = vi.fn();
    const { result, unmount } = withSetup(() =>
      useBookmarks({ key: 'k', storage, onBookmarksChange }),
    );
    result.update('a', { chapterIndex: 5, label: undefined });
    expect(ids(result.bookmarks.value)).toEqual(['b', 'a']);
    expect(result.bookmarks.value[1]).toMatchObject({ chapterIndex: 5, label: 'keep' });
    result.update('zzz', { chapterIndex: 9 });
    expect(onBookmarksChange).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('clear() removes the stored entry at once and notifies with an empty list', () => {
    const storage = memoryStorage();
    storage.setItem('k', stored(bm('a', 0)));
    const onBookmarksChange = vi.fn();
    const { result, unmount } = withSetup(() =>
      useBookmarks({ key: 'k', storage, onBookmarksChange }),
    );
    result.clear();
    expect(result.bookmarks.value).toEqual([]);
    expect(storage.data.has('k')).toBe(false);
    expect(onBookmarksChange).toHaveBeenCalledWith([]);
    unmount();
  });

  it('re-hydrates on a key change and lands a pending write under the old key', async () => {
    const storage = memoryStorage();
    storage.setItem('b', stored(bm('b1', 0)));
    const key = ref('a');
    const { result, unmount } = withSetup(() => useBookmarks({ key, storage }));
    result.add(at(3));
    key.value = 'b';
    await nextTick();
    expect(ids(result.bookmarks.value)).toEqual(['b1']);
    vi.advanceTimersByTime(250);
    expect(parseBookmarks(storage.data.get('a') ?? null)).toHaveLength(1);
    expect(ids(parseBookmarks(storage.data.get('b') ?? null) ?? [])).toEqual(['b1']);
    unmount();
  });

  it('flushes a pending write when the scope is disposed', () => {
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() => useBookmarks({ key: 'k', storage }));
    result.add(at(0));
    unmount();
    expect(parseBookmarks(storage.data.get('k') ?? null)).toHaveLength(1);
  });

  it('reports unreadable stored data as storage-corrupt and leaves it in place', () => {
    const storage = memoryStorage();
    storage.setItem('k', '{not json');
    const onError = vi.fn();
    const { result, unmount } = withSetup(() => useBookmarks({ key: 'k', storage, onError }));
    expect(result.bookmarks.value).toEqual([]);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toMatchObject({ code: 'storage-corrupt' });
    vi.runAllTimers();
    expect(storage.data.get('k')).toBe('{not json');
    unmount();
  });

  it('reports a throwing setItem as storage-write-failed and keeps the list in memory', () => {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new Error('quota');
    };
    const onError = vi.fn();
    const { result, unmount } = withSetup(() => useBookmarks({ key: 'k', storage, onError }));
    result.add(at(0));
    vi.runAllTimers();
    expect(onError.mock.calls[0][0]).toMatchObject({ code: 'storage-write-failed' });
    expect(result.bookmarks.value).toHaveLength(1);
    unmount();
  });

  it('reports an entry that cannot be serialised as storage-write-failed instead of throwing', () => {
    const storage = memoryStorage();
    const onError = vi.fn();
    const { result, unmount } = withSetup(() => useBookmarks({ key: 'k', storage, onError }));
    result.add({ ...at(0), note: 1n as never });
    expect(() => vi.runAllTimers()).not.toThrow();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toMatchObject({ code: 'storage-write-failed' });
    expect(result.bookmarks.value).toHaveLength(1);
    expect(storage.data.has('k')).toBe(false);
    unmount();
  });

  it('add() stores only what the parser keeps: empty id, bad createdAt and fractional positions are normalised', () => {
    vi.setSystemTime(new Date(1_700_000_000_000));
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() => useBookmarks({ key: 'k', storage }));
    const a = result.add({ id: '', chapterIndex: 0, paragraphIndex: 2.7, charIndex: -1 });
    const b = result.add({
      id: 'b',
      createdAt: Number.NaN,
      chapterIndex: Number.NaN,
      paragraphIndex: 0,
      charIndex: 3.9,
    });
    expect(a.id).not.toBe('');
    expect(a).toMatchObject({ paragraphIndex: 2, charIndex: 0 });
    expect(b).toMatchObject({ createdAt: 1_700_000_000_000, chapterIndex: 0, charIndex: 3 });
    vi.runAllTimers();
    expect(ids(parseBookmarks(storage.data.get('k') ?? null) ?? []).sort()).toEqual(
      [a.id, 'b'].sort(),
    );
    unmount();
  });

  it('update() floors and clamps positions so the entry survives a reload', () => {
    const storage = memoryStorage();
    storage.setItem('k', stored(bm('a', 1, 1, 1)));
    const { result, unmount } = withSetup(() => useBookmarks({ key: 'k', storage }));
    result.update('a', { chapterIndex: 2.5, paragraphIndex: -4, charIndex: Number.NaN });
    expect(result.bookmarks.value[0]).toMatchObject({
      chapterIndex: 2,
      paragraphIndex: 0,
      charIndex: 0,
    });
    vi.runAllTimers();
    expect(parseBookmarks(storage.data.get('k') ?? null)).toEqual(result.bookmarks.value);
    unmount();
  });

  it('update() keeps the previous createdAt when given a non-finite one', () => {
    const { result, unmount } = withSetup(() =>
      useBookmarks({ key: 'k', storage: memoryStorage() }),
    );
    result.add({ id: 'a', createdAt: 1234, ...at(1) });
    for (const createdAt of [Number.NaN, Number.POSITIVE_INFINITY]) {
      result.update('a', { createdAt });
      expect(result.bookmarks.value[0]?.createdAt).toBe(1234);
      expect(parseBookmarks(serializeBookmarks(result.bookmarks.value))).toEqual(
        result.bookmarks.value,
      );
    }
    unmount();
  });
});

describe('useBookmarks (Vue) — readerProps', () => {
  it('binds the list and routes the reader events to add and remove', () => {
    const { result, unmount } = withSetup(() =>
      useBookmarks({ key: 'k', storage: memoryStorage() }),
    );
    expect(result.readerProps.value.bookmarks).toEqual([]);
    result.readerProps.value.onBookmarkAdd(at(2));
    expect(result.bookmarks.value).toHaveLength(1);
    expect(result.readerProps.value.bookmarks).toEqual(result.bookmarks.value);
    result.readerProps.value.onBookmarkRemove(result.bookmarks.value[0].id);
    expect(result.bookmarks.value).toEqual([]);
    expect(result.readerProps.value.bookmarks).toEqual([]);
    unmount();
  });
});
