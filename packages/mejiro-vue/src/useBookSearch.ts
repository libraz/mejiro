/** @file Debounced whole-book search. */
import type { BookSearchMatch } from '@libraz/mejiro/book';
import { searchBook } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { onBeforeUnmount, type Ref, ref, type ShallowRef, shallowRef, watch } from 'vue';

/** Delay between the last edit of the search text and the search, in milliseconds. */
const SEARCH_DEBOUNCE_MS = 200;

/** Inputs of {@link useBookSearch}. */
export interface UseBookSearchOptions {
  /** Whether search is on; matches clear while it is not. */
  enabled: () => boolean;
  /** The book to search, or `null` while none is loaded. */
  book: () => EpubBook | null | undefined;
}

/** Return value of {@link useBookSearch}. */
export interface UseBookSearchReturn {
  /** Text being searched for. */
  query: Readonly<Ref<string>>;
  /** Matches of the settled `query` over the whole book. */
  matches: Readonly<ShallowRef<readonly BookSearchMatch[]>>;
  /** Replaces the search text. */
  setQuery: (query: string) => void;
}

/** Searches every chapter once the text settles, and again for another book. */
export function useBookSearch(options: UseBookSearchOptions): UseBookSearchReturn {
  const query = ref('');
  const matches = shallowRef<readonly BookSearchMatch[]>([]);
  let searchTimer: ReturnType<typeof setTimeout> | null = null;
  function setQuery(text: string): void {
    query.value = text;
  }
  watch(
    [query, options.enabled, options.book],
    ([text, shown, book]) => {
      if (searchTimer) clearTimeout(searchTimer);
      searchTimer = null;
      if (!(shown && book && text)) {
        matches.value = [];
        return;
      }
      searchTimer = setTimeout(() => {
        searchTimer = null;
        matches.value = searchBook(book.chapters, text);
      }, SEARCH_DEBOUNCE_MS);
    },
    { flush: 'sync' },
  );
  onBeforeUnmount(() => {
    if (searchTimer) clearTimeout(searchTimer);
  });
  return { query, matches, setQuery };
}
