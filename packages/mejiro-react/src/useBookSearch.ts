/** @file Debounced whole-book search state. */
import { type BookSearchMatch, searchBook } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { useEffect, useState } from 'react';

/** Delay (ms) between the last edit of the search text and the search. */
export const SEARCH_DEBOUNCE_MS = 200;

/** Search text and the matches of `book` for it; matches stay empty while `enabled` is false. */
export function useBookSearch({
  enabled,
  book,
}: {
  enabled: boolean;
  book: EpubBook | null | undefined;
}): {
  query: string;
  setQuery: (query: string) => void;
  matches: readonly BookSearchMatch[];
} {
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<readonly BookSearchMatch[]>([]);
  useEffect(() => {
    if (!(enabled && book && query)) {
      setMatches([]);
      return;
    }
    const chapters = book.chapters;
    const timer = setTimeout(() => setMatches(searchBook(chapters, query)), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [enabled, book, query]);
  return { query, setQuery, matches };
}
