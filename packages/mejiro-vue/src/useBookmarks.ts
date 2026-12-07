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
import {
  type MaybeRefOrGetter,
  onScopeDispose,
  type Ref,
  shallowReadonly,
  shallowRef,
  toValue,
  watch,
} from 'vue';
import { nonFatalReporter } from './errors.js';
import {
  createPendingWrite,
  flushOnPageHide,
  mergeDefined,
  readStorage,
  removeStorage,
  resolveDebounceMs,
  resolveDefaultStorage,
  writeStorage,
} from './persistence.js';

/**
 * A user-placed bookmark: one reflow-independent position in a book (chapter,
 * paragraph and code point offset) plus an optional label and excerpt.
 */
export type { Bookmark };

/** Options for {@link useBookmarks}. */
export interface UseBookmarksOptions {
  /**
   * Storage key — usually scoped per-book. A ref or getter re-hydrates the list
   * when the key changes; a plain string is read once.
   */
  key: MaybeRefOrGetter<string>;
  /** Storage backend. Defaults to `window.localStorage`. */
  storage?: MejiroStorage;
  /**
   * Debounce delay (ms): the latest value is written this long after the last
   * change. A pending write is flushed on page hide, key change and scope
   * dispose. Negative and non-finite values fall back to the default.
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
   * Called when the storage throws (`storage-read-failed` /
   * `storage-write-failed`) or holds data that cannot be read back
   * (`storage-corrupt`). The list stays usable in memory; unreadable data is
   * left in place until the first mutation overwrites it. Without it the
   * failure goes to `console.warn`.
   */
  onError?: (error: MejiroError) => void;
}

/** Return value of {@link useBookmarks}. */
export interface UseBookmarksReturn {
  /** Currently saved bookmarks. Change them through the methods below. */
  bookmarks: Readonly<Ref<readonly Bookmark[]>>;
  /**
   * Add a bookmark. `id` and `createdAt` are auto-filled when omitted; an
   * existing bookmark with the same `id` is replaced.
   */
  add(input: BookmarkInput): Bookmark;
  /** Remove a bookmark by id. */
  remove(id: string): void;
  /** Patch a bookmark by id. Pass `undefined` on a field to leave it untouched. */
  update(id: string, patch: BookmarkPatch): void;
  /** Remove all bookmarks. */
  clear(): void;
}

/** Parses and sorts a stored bookmark list; `null` when it is unreadable. */
function parseSorted(raw: string | null): readonly Bookmark[] | null {
  const parsed = parseBookmarks(raw);
  return parsed ? toSortedBookmarks(parsed) : null;
}

/**
 * Persistence helper for reader bookmarks. Returns the saved bookmark list
 * plus add / update / remove helpers.
 *
 * ```ts
 * const { bookmarks, add, remove } = useBookmarks({ key: () => `mejiro:bm:${bookId.value}` });
 * add({ chapterIndex: 0, paragraphIndex: 3, charIndex: 0, excerpt: '…' });
 * ```
 */
export function useBookmarks(options: UseBookmarksOptions): UseBookmarksReturn {
  const debounceMs = resolveDebounceMs(options.debounceMs, 250);
  const storage = options.storage ?? resolveDefaultStorage();
  const report = nonFatalReporter(options.onError);

  // The list is always replaced wholesale; a shallow ref keeps elements plain
  // (structured-cloneable) for `onBookmarksChange` and consumers.
  const bookmarks = shallowRef<readonly Bookmark[]>(
    readStorage(storage, toValue(options.key), parseSorted, [], report),
  );
  const pending = createPendingWrite();

  watch(
    () => toValue(options.key),
    (next) => {
      // A write scheduled under the previous key must land there, not in the new book's slot.
      pending.flush();
      bookmarks.value = readStorage(storage, next, parseSorted, [], report);
    },
  );

  // Closing the tab or disposing the scope mid-debounce must not lose the last mutation.
  const detachPageHide = flushOnPageHide(pending.flush);
  onScopeDispose(() => {
    detachPageHide();
    pending.flush();
  });

  function commit(next: readonly Bookmark[]): void {
    if (storage) {
      const keyAtCommit = toValue(options.key);
      pending.schedule(() => {
        writeStorage(storage, keyAtCommit, serializeBookmarks(next), report);
      }, debounceMs);
    }
    options.onBookmarksChange?.(next);
  }

  function add(input: BookmarkInput): Bookmark {
    const bookmark: Bookmark = {
      ...input,
      id: input.id ?? createBookmarkId(),
      createdAt: input.createdAt ?? Date.now(),
    };
    const others = bookmarks.value.filter((existing) => existing.id !== bookmark.id);
    const next = toSortedBookmarks([...others, bookmark]);
    bookmarks.value = next;
    commit(next);
    return bookmark;
  }

  function remove(id: string): void {
    const next = bookmarks.value.filter((bookmark) => bookmark.id !== id);
    if (next.length !== bookmarks.value.length) {
      bookmarks.value = next;
      commit(next);
    }
  }

  function update(id: string, patch: BookmarkPatch): void {
    let changed = false;
    const next = bookmarks.value.map((bookmark) => {
      if (bookmark.id !== id) return bookmark;
      changed = true;
      return { ...mergeDefined(bookmark, patch), id };
    });
    if (changed) {
      const sorted = toSortedBookmarks(next);
      bookmarks.value = sorted;
      commit(sorted);
    }
  }

  function clear(): void {
    if (bookmarks.value.length === 0) return;
    bookmarks.value = [];
    pending.cancel();
    removeStorage(storage, toValue(options.key), report);
    options.onBookmarksChange?.([]);
  }

  return { bookmarks: shallowReadonly(bookmarks), add, remove, update, clear };
}
