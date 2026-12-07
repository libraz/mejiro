import type { ReadingAnchor } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import {
  type ComponentPropsWithoutRef,
  forwardRef,
  type ReactNode,
  useMemo,
  useState,
} from 'react';
import { chapterTitleOr, formatMessage, type MejiroMessages, useI18n } from './i18n.js';
import { joinClass } from './joinClass.js';

/**
 * Props for {@link MejiroToc}; other `nav` attributes go to the root element,
 * except `title`, which here is the heading text.
 */
export interface MejiroTocProps extends ComponentPropsWithoutRef<'nav'> {
  /** EPUB whose chapter list is rendered. */
  epub: EpubBook;
  /** Current reading anchor; the matching chapter is highlighted. */
  currentAnchor?: ReadingAnchor | null;
  /** Show a search input that filters chapter titles. @defaultValue false */
  showSearch?: boolean;
  /** Heading displayed above the list. Defaults to the active message catalog's `tocTitle`. */
  title?: string;
  /** Placeholder shown in the search input. Defaults to the active message catalog's `tocSearchPlaceholder`. */
  searchPlaceholder?: string;
  /** Called with the zero-based index of the chapter the user picks. */
  onChapterSelect?: (chapterIndex: number) => void;
}

interface ChapterEntry {
  index: number;
  title: string;
  /** Sub-headings, keyed by paragraph index so repeated heading text stays distinct. */
  headings: { paragraph: number; text: string }[];
}

function buildEntries(epub: EpubBook, messages: MejiroMessages): ChapterEntry[] {
  return epub.chapters.map((ch, i) => {
    const title = chapterTitleOr(ch.title, i, messages);
    const headings = ch.paragraphs.flatMap((p, paragraph) => {
      const text = p.text.trim();
      return p.headingLevel && text && text !== title ? [{ paragraph, text }] : [];
    });
    return { index: i, title, headings };
  });
}

/**
 * Searchable table of contents that highlights the chapter of the current
 * reading anchor. For a compact chapter picker, use {@link MejiroChapterNav}.
 */
export const MejiroToc = forwardRef<HTMLElement, MejiroTocProps>(function MejiroToc(
  {
    epub,
    currentAnchor,
    showSearch = false,
    title,
    searchPlaceholder,
    onChapterSelect,
    className,
    ...rest
  },
  ref,
): ReactNode {
  const messages = useI18n();
  const resolvedTitle = title ?? messages.tocTitle;
  const resolvedSearchPlaceholder = searchPlaceholder ?? messages.tocSearchPlaceholder;
  const [query, setQuery] = useState('');
  const entries = useMemo(() => buildEntries(epub, messages), [epub, messages]);
  const filtered = useMemo(() => {
    if (!query) return entries;
    const needle = query.toLowerCase();
    return entries.filter(
      (e) =>
        e.title.toLowerCase().includes(needle) ||
        e.headings.some((h) => h.text.toLowerCase().includes(needle)),
    );
  }, [entries, query]);
  const activeIndex = currentAnchor?.chapterIndex ?? -1;

  return (
    <nav
      aria-label={resolvedTitle}
      {...rest}
      ref={ref}
      className={joinClass('mejiro-toc', className)}
    >
      <header className="mejiro-toc-header">
        <span className="mejiro-toc-title">{resolvedTitle}</span>
        {epub.author && <span className="mejiro-toc-subtitle">{epub.author}</span>}
      </header>
      {showSearch && (
        <div className="mejiro-toc-search">
          <input
            type="search"
            value={query}
            placeholder={resolvedSearchPlaceholder}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={resolvedSearchPlaceholder}
          />
        </div>
      )}
      <ol className="mejiro-toc-list">
        {filtered.map((entry) => (
          <li key={entry.index} className="mejiro-toc-item">
            <button
              type="button"
              className={`mejiro-toc-link${entry.index === activeIndex ? ' is-active' : ''}`}
              aria-current={entry.index === activeIndex ? 'true' : undefined}
              onClick={() => onChapterSelect?.(entry.index)}
            >
              <span className="mejiro-toc-num">{String(entry.index + 1).padStart(2, '0')}</span>
              <span className="mejiro-toc-label">{entry.title}</span>
            </button>
            {entry.headings.length > 0 && (
              <ul className="mejiro-toc-subheads">
                {entry.headings.slice(0, 5).map((h) => (
                  <li key={h.paragraph} className="mejiro-toc-subhead">
                    {h.text}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
      {filtered.length === 0 && (
        <div className="mejiro-toc-empty" role="status">
          {formatMessage(messages.tocEmpty, { query })}
        </div>
      )}
    </nav>
  );
});
