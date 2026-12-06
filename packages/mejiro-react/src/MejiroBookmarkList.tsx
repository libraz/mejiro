import { type Bookmark, toSortedBookmarks } from '@libraz/mejiro';
import { excerptAt } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { type ComponentPropsWithoutRef, forwardRef, type ReactNode, useMemo } from 'react';
import { formatMessage, useI18n } from './i18n.js';

/** Props for {@link MejiroBookmarkList}; other `div` attributes go to the root element. */
export interface MejiroBookmarkListProps extends ComponentPropsWithoutRef<'div'> {
  /** Bookmarks to list. Shown in reading order whatever the input order. */
  bookmarks: readonly Bookmark[];
  /** Book the bookmarks belong to; supplies chapter titles and fallback excerpts. */
  epub: EpubBook;
  /** Called with the bookmark whose row the user activates. */
  onBookmarkSelect: (bookmark: Bookmark) => void;
  /**
   * Called with the id of the bookmark the user removes. The remove control
   * renders only when this is set; pass `remove` from `useBookmarks` to wire it.
   */
  onBookmarkRemove?: (id: string) => void;
}

/**
 * List of bookmarks in reading order. Each row is a button showing the chapter
 * title and an excerpt (the stored one, else the text at the position); an
 * optional second button removes the bookmark.
 */
export const MejiroBookmarkList = forwardRef<HTMLDivElement, MejiroBookmarkListProps>(
  function MejiroBookmarkList(
    { bookmarks, epub, onBookmarkSelect, onBookmarkRemove, className, ...rest },
    ref,
  ): ReactNode {
    const messages = useI18n();
    const sorted = useMemo(() => toSortedBookmarks(bookmarks), [bookmarks]);

    return (
      <div
        {...rest}
        ref={ref}
        className={className ? `mejiro-reader-list ${className}` : 'mejiro-reader-list'}
      >
        {sorted.length > 0 && (
          <ul aria-label={messages.bookmarksTitle}>
            {sorted.map((bookmark) => {
              const chapter = epub.chapters[bookmark.chapterIndex];
              const title =
                chapter?.title ??
                formatMessage(messages.chapterN, { n: bookmark.chapterIndex + 1 });
              const excerpt =
                bookmark.excerpt ??
                (chapter
                  ? excerptAt(chapter, {
                      paragraphIndex: bookmark.paragraphIndex,
                      charIndex: bookmark.charIndex,
                    })
                  : '');
              return (
                <li key={bookmark.id} className="mejiro-reader-list-item">
                  <button
                    type="button"
                    className="mejiro-reader-list-main"
                    onClick={() => onBookmarkSelect(bookmark)}
                  >
                    <span className="mejiro-reader-list-chapter">{title}</span>
                    <span className="mejiro-reader-list-excerpt">{excerpt}</span>
                  </button>
                  {onBookmarkRemove && (
                    <button
                      type="button"
                      className="mejiro-reader-list-remove"
                      aria-label={messages.bookmarkRemove}
                      onClick={() => onBookmarkRemove(bookmark.id)}
                    >
                      <span aria-hidden="true">×</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {sorted.length === 0 && (
          <div className="mejiro-reader-list-empty" role="status">
            {messages.bookmarksEmpty}
          </div>
        )}
      </div>
    );
  },
);
