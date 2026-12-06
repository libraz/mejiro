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
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createPendingWrite,
  flushOnPageHide,
  type HydratedValue,
  hydrateStorage,
  mergeDefined,
  removeStorage,
  reportStorageError,
  resolveDefaultStorage,
  storageWriteError,
} from './persistence.js';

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

/** Return value of {@link useBookmarks}. */
export interface UseBookmarksReturn {
  /** Currently saved bookmarks, sorted by chapter / paragraph / charIndex. */
  bookmarks: readonly Bookmark[];
  /** Add a new bookmark. `id` and `createdAt` are filled in. */
  add(input: BookmarkInput): Bookmark;
  /** Remove a bookmark by id. */
  remove(id: string): void;
  /** Patch a bookmark by id. Pass `undefined` on a field to leave it untouched. */
  update(id: string, patch: BookmarkPatch): void;
  /** Remove all bookmarks. */
  clear(): void;
}

/** Debounce delay used when `debounceMs` is missing, negative or not finite. */
const DEFAULT_DEBOUNCE_MS = 250;

/** Resolves the configured debounce delay. */
function resolveDebounce(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value >= 0 ? value : DEFAULT_DEBOUNCE_MS;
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
  const { key } = options;
  const debounceMs = resolveDebounce(options.debounceMs);
  const storage = options.storage ?? resolveDefaultStorage();

  const storageRef = useRef(storage);
  storageRef.current = storage;
  const onErrorRef = useRef(options.onError);
  onErrorRef.current = options.onError;
  const report = useCallback(
    (error: MejiroError) => reportStorageError(onErrorRef.current, error),
    [],
  );

  // The list is kept with the key it was read for, so a key change is
  // re-hydrated in the same render instead of one commit late.
  const [hydrated, setHydrated] = useState<HydratedValue<readonly Bookmark[]>>(() =>
    hydrateStorage(storage, key, parseSorted, []),
  );
  let bookmarks = hydrated.value;

  // Mirrors the latest list so mutations can derive the next one outside the
  // state updater — updaters must stay pure (they run twice in StrictMode).
  const bookmarksRef = useRef(bookmarks);
  if (hydrated.key !== key) {
    const next = hydrateStorage(storage, key, parseSorted, []);
    bookmarks = next.value;
    bookmarksRef.current = bookmarks;
    setHydrated(next);
  }

  // A failed read is reported once, after the render that made it commits.
  const reportedRef = useRef<HydratedValue<readonly Bookmark[]> | null>(null);
  useEffect(() => {
    if (!hydrated.error || reportedRef.current === hydrated) return;
    reportedRef.current = hydrated;
    report(hydrated.error);
  }, [hydrated, report]);

  const applyNext = useCallback(
    (next: readonly Bookmark[]) => {
      bookmarksRef.current = next;
      setHydrated({ key, value: next, error: null });
    },
    [key],
  );

  // Key of the write in flight, so a failure names the slot it targeted.
  const writeKeyRef = useRef(key);
  const pendingRef = useRef<ReturnType<typeof createPendingWrite> | null>(null);
  if (!pendingRef.current) {
    pendingRef.current = createPendingWrite((cause) =>
      report(storageWriteError(writeKeyRef.current, cause)),
    );
  }
  const pending = pendingRef.current;

  // Closing the tab mid-debounce must not lose the last mutation.
  useEffect(() => flushOnPageHide(pending.flush), [pending]);

  // Unmounting or switching book mid-debounce must not lose the last mutation,
  // so the pending write — which targets the key it was scheduled under — is
  // flushed on cleanup.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` is the trigger — each key change runs the previous cleanup.
  useEffect(() => pending.flush, [key, pending]);

  const onChangeRef = useRef(options.onBookmarksChange);
  onChangeRef.current = options.onBookmarksChange;

  const commit = useCallback(
    (next: readonly Bookmark[]) => {
      const currentStorage = storageRef.current;
      if (currentStorage) {
        pending.schedule(() => {
          writeKeyRef.current = key;
          currentStorage.setItem(key, serializeBookmarks(next));
        }, debounceMs);
      }
      onChangeRef.current?.(next);
    },
    [key, debounceMs, pending],
  );

  const add = useCallback<UseBookmarksReturn['add']>(
    (input) => {
      const bookmark: Bookmark = {
        ...input,
        id: createBookmarkId(),
        createdAt: Date.now(),
      };
      const next = toSortedBookmarks([...bookmarksRef.current, bookmark]);
      applyNext(next);
      commit(next);
      return bookmark;
    },
    [commit, applyNext],
  );

  const remove = useCallback(
    (id: string) => {
      const current = bookmarksRef.current;
      const next = current.filter((bookmark) => bookmark.id !== id);
      if (next.length === current.length) return;
      applyNext(next);
      commit(next);
    },
    [commit, applyNext],
  );

  const update = useCallback(
    (id: string, patch: BookmarkPatch) => {
      let changed = false;
      const next = bookmarksRef.current.map((bookmark) => {
        if (bookmark.id !== id) return bookmark;
        changed = true;
        return { ...mergeDefined(bookmark, patch), id };
      });
      if (!changed) return;
      const sorted = toSortedBookmarks(next);
      applyNext(sorted);
      commit(sorted);
    },
    [commit, applyNext],
  );

  const clear = useCallback(() => {
    if (bookmarksRef.current.length === 0) return;
    applyNext([]);
    pending.cancel();
    removeStorage(storageRef.current, key, report);
    onChangeRef.current?.([]);
  }, [key, pending, applyNext, report]);

  return { bookmarks, add, remove, update, clear };
}
