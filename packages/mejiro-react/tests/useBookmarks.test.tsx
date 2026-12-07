// @vitest-environment happy-dom
/** @jsxImportSource react */

import {
  type Bookmark,
  type BookmarkInput,
  type MejiroStorage,
  parseBookmarks,
  serializeBookmarks,
} from '@libraz/mejiro';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

function bm(id: string, chapterIndex: number, paragraphIndex = 0, charIndex = 0): Bookmark {
  return { id, chapterIndex, paragraphIndex, charIndex };
}

/** Input of a new bookmark at the start of `chapterIndex`, leaving the id to the hook. */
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

describe('useBookmarks (React)', () => {
  it('hydrates the stored list sorted by position', () => {
    const storage = memoryStorage();
    storage.setItem('k', stored(bm('b', 2), bm('a', 0, 3), bm('c', 0, 1)));
    const { result } = renderHook(() => useBookmarks({ key: 'k', storage }));
    expect(ids(result.current.bookmarks)).toEqual(['c', 'a', 'b']);
  });

  it('starts empty without storage content and does not notify on hydration', () => {
    const onBookmarksChange = vi.fn();
    const { result } = renderHook(() =>
      useBookmarks({ key: 'k', storage: memoryStorage(), onBookmarksChange }),
    );
    expect(result.current.bookmarks).toEqual([]);
    expect(onBookmarksChange).not.toHaveBeenCalled();
  });

  it('add() fills id and createdAt, keeps the list sorted and notifies once', () => {
    vi.setSystemTime(new Date(1_700_000_000_000));
    const onBookmarksChange = vi.fn();
    const { result } = renderHook(() =>
      useBookmarks({ key: 'k', storage: memoryStorage(), onBookmarksChange }),
    );
    let first: Bookmark | undefined;
    act(() => {
      result.current.add({ chapterIndex: 2, paragraphIndex: 0, charIndex: 0 });
      first = result.current.add({
        chapterIndex: 1,
        paragraphIndex: 4,
        charIndex: 2,
        excerpt: 'text',
      });
    });
    expect(first?.id).toBeTruthy();
    expect(first?.createdAt).toBe(1_700_000_000_000);
    expect(first).toMatchObject({ chapterIndex: 1, paragraphIndex: 4, excerpt: 'text' });
    expect(result.current.bookmarks.map((b) => b.chapterIndex)).toEqual([1, 2]);
    expect(onBookmarksChange).toHaveBeenCalledTimes(2);
    expect(onBookmarksChange.mock.calls[1][0]).toEqual(result.current.bookmarks);
  });

  it('writes the latest list once, 250 ms after the last change', () => {
    const storage = memoryStorage();
    const { result } = renderHook(() => useBookmarks({ key: 'k', storage }));
    act(() => {
      result.current.add(at(0));
    });
    act(() => {
      vi.advanceTimersByTime(249);
    });
    expect(storage.data.has('k')).toBe(false);
    act(() => {
      result.current.add(at(1));
      vi.advanceTimersByTime(249);
    });
    expect(storage.data.has('k')).toBe(false);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(parseBookmarks(storage.data.get('k') ?? null)).toHaveLength(2);
  });

  it.each([
    ['0 writes on the next tick', 0, 0],
    ['a negative value falls back to 250', -5, 250],
    ['NaN falls back to 250', Number.NaN, 250],
    ['Infinity falls back to 250', Number.POSITIVE_INFINITY, 250],
  ])('debounceMs: %s', (_name, debounceMs, delay) => {
    const storage = memoryStorage();
    const { result } = renderHook(() => useBookmarks({ key: 'k', storage, debounceMs }));
    act(() => {
      result.current.add(at(0));
    });
    if (delay > 0) {
      act(() => {
        vi.advanceTimersByTime(delay - 1);
      });
      expect(storage.data.has('k')).toBe(false);
    }
    act(() => {
      vi.advanceTimersByTime(delay > 0 ? 1 : 0);
    });
    expect(storage.data.has('k')).toBe(true);
  });

  it('remove(id) drops the entry; an unknown id is a silent no-op', () => {
    const storage = memoryStorage();
    storage.setItem('k', stored(bm('a', 0), bm('b', 1)));
    const onBookmarksChange = vi.fn();
    const { result } = renderHook(() => useBookmarks({ key: 'k', storage, onBookmarksChange }));
    act(() => result.current.remove('zzz'));
    expect(onBookmarksChange).not.toHaveBeenCalled();
    act(() => result.current.remove('a'));
    expect(ids(result.current.bookmarks)).toEqual(['b']);
    expect(onBookmarksChange).toHaveBeenCalledTimes(1);
  });

  it('update(id, patch) merges, re-sorts and ignores undefined fields and the id', () => {
    const storage = memoryStorage();
    storage.setItem('k', stored({ ...bm('a', 0), label: 'keep' }, bm('b', 1)));
    const onBookmarksChange = vi.fn();
    const { result } = renderHook(() => useBookmarks({ key: 'k', storage, onBookmarksChange }));
    act(() => result.current.update('a', { chapterIndex: 5, label: undefined }));
    expect(ids(result.current.bookmarks)).toEqual(['b', 'a']);
    expect(result.current.bookmarks[1]).toMatchObject({ chapterIndex: 5, label: 'keep' });
    act(() => result.current.update('zzz', { chapterIndex: 9 }));
    expect(onBookmarksChange).toHaveBeenCalledTimes(1);
  });

  it('clear() removes the stored entry at once and notifies with an empty list', () => {
    const storage = memoryStorage();
    storage.setItem('k', stored(bm('a', 0)));
    const onBookmarksChange = vi.fn();
    const { result } = renderHook(() => useBookmarks({ key: 'k', storage, onBookmarksChange }));
    act(() => result.current.clear());
    expect(result.current.bookmarks).toEqual([]);
    expect(storage.data.has('k')).toBe(false);
    expect(onBookmarksChange).toHaveBeenCalledWith([]);
  });

  it('re-hydrates on a key change and lands a pending write under the old key', () => {
    const storage = memoryStorage();
    storage.setItem('b', stored(bm('b1', 0)));
    const { result, rerender } = renderHook(({ key }) => useBookmarks({ key, storage }), {
      initialProps: { key: 'a' },
    });
    act(() => {
      result.current.add(at(3));
    });
    rerender({ key: 'b' });
    expect(ids(result.current.bookmarks)).toEqual(['b1']);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(parseBookmarks(storage.data.get('a') ?? null)).toHaveLength(1);
    expect(ids(parseBookmarks(storage.data.get('b') ?? null) ?? [])).toEqual(['b1']);
  });

  it('flushes a pending write on unmount', () => {
    const storage = memoryStorage();
    const { result, unmount } = renderHook(() => useBookmarks({ key: 'k', storage }));
    act(() => {
      result.current.add(at(0));
    });
    unmount();
    expect(parseBookmarks(storage.data.get('k') ?? null)).toHaveLength(1);
  });

  it('reports unreadable stored data as storage-corrupt and leaves it in place', () => {
    const storage = memoryStorage();
    storage.setItem('k', '{not json');
    const onError = vi.fn();
    const { result } = renderHook(() => useBookmarks({ key: 'k', storage, onError }));
    expect(result.current.bookmarks).toEqual([]);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toMatchObject({ code: 'storage-corrupt' });
    act(() => {
      vi.runAllTimers();
    });
    expect(storage.data.get('k')).toBe('{not json');
  });

  it('reports a throwing setItem as storage-write-failed and keeps the list in memory', () => {
    const storage = memoryStorage();
    storage.setItem = () => {
      throw new Error('quota');
    };
    const onError = vi.fn();
    const { result } = renderHook(() => useBookmarks({ key: 'k', storage, onError }));
    act(() => {
      result.current.add(at(0));
    });
    act(() => {
      vi.runAllTimers();
    });
    expect(onError.mock.calls[0][0]).toMatchObject({ code: 'storage-write-failed' });
    expect(result.current.bookmarks).toHaveLength(1);
  });

  describe('stored shape', () => {
    function mount() {
      const storage = memoryStorage();
      const hook = renderHook(() => useBookmarks({ key: 'k', storage }));
      return hook;
    }

    it('generates an id and a timestamp for an empty id and a non-finite createdAt', () => {
      const { result } = mount();
      let added: Bookmark | undefined;
      act(() => {
        added = result.current.add({ ...at(0), id: '', createdAt: Number.NaN });
      });
      expect(added?.id).not.toBe('');
      expect(Number.isFinite(added?.createdAt)).toBe(true);
      expect(parseBookmarks(serializeBookmarks(result.current.bookmarks))).toEqual([added]);
    });

    it('floors and clamps positions on add', () => {
      const { result } = mount();
      act(() => {
        result.current.add({
          id: 'a',
          chapterIndex: Number.NaN,
          paragraphIndex: 2.7,
          charIndex: -1,
        });
      });
      expect(result.current.bookmarks).toEqual([
        expect.objectContaining({ id: 'a', chapterIndex: 0, paragraphIndex: 2, charIndex: 0 }),
      ]);
      expect(parseBookmarks(serializeBookmarks(result.current.bookmarks))).toHaveLength(1);
    });

    it('floors and clamps positions on update', () => {
      const { result } = mount();
      act(() => {
        result.current.add({ id: 'a', ...at(1) });
      });
      act(() => {
        result.current.update('a', {
          chapterIndex: 3.9,
          paragraphIndex: -4,
          charIndex: Number.NaN,
        });
      });
      expect(result.current.bookmarks).toEqual([
        expect.objectContaining({ id: 'a', chapterIndex: 3, paragraphIndex: 0, charIndex: 0 }),
      ]);
      expect(parseBookmarks(serializeBookmarks(result.current.bookmarks))).toHaveLength(1);
    });

    it('keeps the previous createdAt when update gets a non-finite one', () => {
      const { result } = mount();
      act(() => {
        result.current.add({ id: 'a', createdAt: 1234, ...at(1) });
      });
      for (const createdAt of [Number.NaN, Number.POSITIVE_INFINITY]) {
        act(() => {
          result.current.update('a', { createdAt });
        });
        expect(result.current.bookmarks[0]?.createdAt).toBe(1234);
        expect(parseBookmarks(serializeBookmarks(result.current.bookmarks))).toEqual(
          result.current.bookmarks,
        );
      }
    });
  });

  it('readerProps wires the list and its mutations for MejiroReader', () => {
    const storage = memoryStorage();
    const { result, rerender } = renderHook(() => useBookmarks({ key: 'k', storage }));
    const first = result.current.readerProps;
    act(() => {
      first.onBookmarkAdd(at(2));
    });
    expect(result.current.readerProps.bookmarks).toBe(result.current.bookmarks);
    expect(result.current.readerProps.bookmarks).toHaveLength(1);
    act(() => {
      result.current.readerProps.onBookmarkRemove(result.current.bookmarks[0].id);
    });
    expect(result.current.readerProps.bookmarks).toEqual([]);
    rerender();
    expect(result.current.readerProps.onBookmarkAdd).toBe(first.onBookmarkAdd);
    expect(result.current.readerProps.onBookmarkRemove).toBe(first.onBookmarkRemove);
  });
});
