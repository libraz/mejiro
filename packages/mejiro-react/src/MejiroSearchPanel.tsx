import type { BookSearchMatch } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import {
  type ChangeEvent,
  type ComponentPropsWithoutRef,
  forwardRef,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { formatMessage, useI18n } from './i18n.js';

/** Props for {@link MejiroSearchPanel}; other `div` attributes go to the root element. */
export interface MejiroSearchPanelProps extends ComponentPropsWithoutRef<'div'> {
  /** Current search text. The panel shows it and reports edits; it runs no search itself. */
  query: string;
  /** Called with the new search text; not called while an IME composition is in progress. */
  onQueryChange: (query: string) => void;
  /** Hits to list, in the order given (typically from `searchBook`). */
  matches: readonly BookSearchMatch[];
  /** EPUB the matches belong to; supplies the chapter titles. */
  epub: EpubBook;
  /** Called with the hit the user picks. */
  onMatchSelect: (match: BookSearchMatch) => void;
}

/**
 * In-book search panel: a search field, the result count and one button per
 * hit showing its chapter and an excerpt with the match wrapped in `<mark>`.
 */
export const MejiroSearchPanel = forwardRef<HTMLDivElement, MejiroSearchPanelProps>(
  function MejiroSearchPanel(
    { query, onQueryChange, matches, epub, onMatchSelect, className, ...rest },
    ref,
  ): ReactNode {
    const messages = useI18n();
    const [draft, setDraft] = useState(query);
    const composing = useRef(false);
    const reported = useRef(query);

    useEffect(() => {
      setDraft(query);
      reported.current = query;
    }, [query]);

    const report = (value: string) => {
      if (value === reported.current) return;
      reported.current = value;
      onQueryChange(value);
    };

    const onChange = (e: ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      setDraft(value);
      if (!(composing.current || (e.nativeEvent as InputEvent).isComposing)) report(value);
    };

    return (
      <div
        {...rest}
        ref={ref}
        className={className ? `mejiro-reader-search ${className}` : 'mejiro-reader-search'}
      >
        <input
          type="search"
          className="mejiro-reader-search-input"
          value={draft}
          placeholder={messages.searchPlaceholder}
          aria-label={messages.searchTitle}
          autoComplete="off"
          enterKeyHint="search"
          onChange={onChange}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={(e) => {
            composing.current = false;
            report(e.currentTarget.value);
          }}
        />
        {query && matches.length > 0 && (
          <div className="mejiro-reader-search-count" role="status">
            {formatMessage(messages.searchResultCount, { count: matches.length })}
          </div>
        )}
        {query && matches.length === 0 && (
          <div className="mejiro-reader-list-empty" role="status">
            {formatMessage(messages.searchEmpty, { query })}
          </div>
        )}
        {matches.length > 0 && (
          <ul className="mejiro-reader-list">
            {matches.map((m, i) => (
              // Hits have no id; order is the identity.
              // biome-ignore lint/suspicious/noArrayIndexKey: see above
              <li key={i} className="mejiro-reader-list-item">
                <button
                  type="button"
                  className="mejiro-reader-list-main"
                  onClick={() => onMatchSelect(m)}
                >
                  <span className="mejiro-reader-list-chapter">
                    {epub.chapters[m.chapterIndex]?.title ??
                      formatMessage(messages.chapterN, { n: m.chapterIndex + 1 })}
                  </span>
                  <span className="mejiro-reader-list-excerpt">
                    {m.before}
                    <mark className="mejiro-reader-search-hit">{m.match}</mark>
                    {m.after}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  },
);
