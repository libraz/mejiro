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
import { computed, type MaybeRefOrGetter, type Ref } from 'vue';
import { mergeDefined, snapBookmark, withoutBadCreatedAt } from './persistence.js';
import { usePersistedList } from './usePersistedList.js';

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
  /**
   * Storage backend. Defaults to `window.localStorage` when available.
   * SSR consumers can omit this and the composable will fall back to in-memory.
   * It is read once at setup; only `key` triggers a re-hydration.
   */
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
  bookmarks: Readonly<Ref<readonly Bookmark[]>>;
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
  /** Props to bind on `MejiroReader`: `<MejiroReader v-bind="bookmarks.readerProps.value" />`. */
  readerProps: Readonly<Ref<BookmarksReaderProps>>;
}

/** Props to bind on `MejiroReader`: `<MejiroReader v-bind="bookmarks.readerProps.value" />`. */
export interface BookmarksReaderProps {
  /** The saved bookmarks, listed in the reader's bookmarks panel. */
  bookmarks: readonly Bookmark[];
  /** Saves the bookmark the panel's add button made. */
  onBookmarkAdd: (input: BookmarkInput) => void;
  /** Removes the bookmark the panel's remove button chose. */
  onBookmarkRemove: (id: string) => void;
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
  const list = usePersistedList<Bookmark>({
    key: options.key,
    storage: options.storage,
    debounceMs: options.debounceMs,
    onError: options.onError,
    onChange: (next) => options.onBookmarksChange?.(next),
    parse: parseSorted,
    serialize: serializeBookmarks,
    sort: toSortedBookmarks,
  });

  function add(input: BookmarkInput): Bookmark {
    const bookmark = snapBookmark({
      ...input,
      id: input.id || createBookmarkId(),
      createdAt: Number.isFinite(input.createdAt) ? input.createdAt : Date.now(),
    } as Bookmark);
    list.put(bookmark);
    return bookmark;
  }

  function update(id: string, patch: BookmarkPatch): void {
    list.update(id, (bookmark) =>
      snapBookmark(mergeDefined<Bookmark>(bookmark, withoutBadCreatedAt(patch))),
    );
  }

  const readerProps = computed<BookmarksReaderProps>(() => ({
    bookmarks: list.items.value,
    onBookmarkAdd: (input) => {
      add(input);
    },
    onBookmarkRemove: list.remove,
  }));

  return {
    bookmarks: list.items,
    add,
    remove: list.remove,
    update,
    clear: list.clear,
    readerProps,
  };
}
