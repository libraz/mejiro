import {
  type Bookmark,
  type BookmarkInput,
  type BookmarkPatch,
  createBookmarkId,
  type MejiroError,
  type MejiroStorage,
  parseBookmarks,
  serializeBookmarks,
  toSortedBookmarks,
} from '@libraz/mejiro';
import { useCallback, useMemo } from 'react';
import { mergeDefined, snapBookmark, withoutBadCreatedAt } from './persistence.js';
import { usePersistedList } from './usePersistedList.js';

/**
 * A user-placed bookmark: one reflow-independent position in a book (chapter,
 * paragraph and code point offset) plus an optional label and excerpt.
 */
export type { Bookmark };

/** Options for {@link useBookmarks}. */
export interface UseBookmarksOptions {
  /** Storage key — usually scoped per-book (e.g. `mejiro:bookmarks:${bookId}`). */
  key: string;
  /**
   * Storage backend. Defaults to `window.localStorage` when available.
   * SSR consumers can omit this and the hook will fall back to in-memory.
   * The latest reference is always used, so an object literal recreated on
   * every render is safe — only `key` triggers a re-hydration.
   */
  storage?: MejiroStorage;
  /**
   * Debounce delay (ms): the latest value is written this long after the last
   * change. A pending write is flushed on page hide, key change and unmount.
   * Negative and non-finite values fall back to the default.
   * @defaultValue 250
   */
  debounceMs?: number;
  /**
   * Called immediately after each mutation (`add` / `remove` / `update` /
   * `clear`) with the new bookmark list. Use to mirror state to a server
   * — `storage` only covers the local persistence side. Not invoked on
   * initial hydration or when the `key` changes.
   */
  onBookmarksChange?: (next: readonly Bookmark[]) => void;
  /**
   * Receives a storage failure: `storage-read-failed` or `storage-corrupt` when
   * hydrating (the list starts empty, and the stored value is left alone until
   * the next mutation), `storage-write-failed` when a write or removal throws
   * (the in-memory list is kept). Without it the error goes to `console.warn`.
   */
  onError?: (error: MejiroError) => void;
}

/** Props {@link useBookmarks} hands to `MejiroReader`. */
export interface BookmarksReaderProps {
  /** The saved bookmarks. */
  bookmarks: readonly Bookmark[];
  /** Adds the bookmark the reader's bookmark button creates. */
  onBookmarkAdd: (input: BookmarkInput) => void;
  /** Removes the bookmark the reader's bookmark sheet deletes. */
  onBookmarkRemove: (id: string) => void;
}

/** Return value of {@link useBookmarks}. */
export interface UseBookmarksReturn {
  /** Currently saved bookmarks, sorted by chapter / paragraph / charIndex. */
  bookmarks: readonly Bookmark[];
  /**
   * Add a bookmark. `id` and `createdAt` are auto-filled when omitted (an
   * empty `id` or a non-finite `createdAt` counts as omitted); an existing
   * bookmark with the same `id` is replaced. Positions are floored and
   * clamped to 0..`Number.MAX_SAFE_INTEGER` (`NaN` counts as 0), so a stored
   * entry always parses back.
   */
  add(input: BookmarkInput): Bookmark;
  /** Remove a bookmark by id. */
  remove(id: string): void;
  /**
   * Patch a bookmark by id. Pass `undefined` on a field to leave it untouched.
   * Positions are floored and clamped to 0..`Number.MAX_SAFE_INTEGER` (`NaN`
   * counts as 0) and a non-finite `createdAt` is ignored, so a stored entry
   * always parses back.
   */
  update(id: string, patch: BookmarkPatch): void;
  /** Remove all bookmarks. */
  clear(): void;
  /** Props to spread on `MejiroReader`: `<MejiroReader {...bookmarks.readerProps} />`. */
  readerProps: BookmarksReaderProps;
}

/** Parses and sorts a stored bookmark list; `null` when it cannot be read. */
function parseSorted(raw: string | null): readonly Bookmark[] | null {
  const parsed = parseBookmarks(raw);
  return parsed && toSortedBookmarks(parsed);
}

/**
 * Persistence helper for reader bookmarks. Returns the saved bookmark list
 * plus add / update / remove helpers.
 *
 * ```tsx
 * const { bookmarks, add, remove } = useBookmarks({ key: `mejiro:bm:${bookId}` });
 * add({ chapterIndex: 0, paragraphIndex: 3, charIndex: 0, excerpt: '…' });
 * ```
 */
export function useBookmarks(options: UseBookmarksOptions): UseBookmarksReturn {
  const {
    items: bookmarks,
    getItems,
    applyNext,
    commit,
    remove,
    clear,
  } = usePersistedList<Bookmark>({
    key: options.key,
    storage: options.storage,
    debounceMs: options.debounceMs,
    parse: parseSorted,
    serialize: serializeBookmarks,
    onChange: options.onBookmarksChange,
    onError: options.onError,
  });

  const add = useCallback<UseBookmarksReturn['add']>(
    (input) => {
      const bookmark = snapBookmark({
        ...input,
        id: input.id || createBookmarkId(),
        createdAt: Number.isFinite(input.createdAt) ? input.createdAt : Date.now(),
      } as Bookmark);
      const others = getItems().filter((existing) => existing.id !== bookmark.id);
      const next = toSortedBookmarks([...others, bookmark]);
      applyNext(next);
      commit(next);
      return bookmark;
    },
    [commit, applyNext, getItems],
  );

  const update = useCallback(
    (id: string, patch: BookmarkPatch) => {
      let changed = false;
      const next = getItems().map((bookmark) => {
        if (bookmark.id !== id) return bookmark;
        changed = true;
        return {
          ...snapBookmark(mergeDefined<Bookmark>(bookmark, withoutBadCreatedAt(patch))),
          id,
        };
      });
      if (!changed) return;
      const sorted = toSortedBookmarks(next);
      applyNext(sorted);
      commit(sorted);
    },
    [commit, applyNext, getItems],
  );

  const readerProps = useMemo<BookmarksReaderProps>(
    () => ({ bookmarks, onBookmarkAdd: add, onBookmarkRemove: remove }),
    [bookmarks, add, remove],
  );

  return { bookmarks, add, remove, update, clear, readerProps };
}
