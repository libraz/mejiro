import { type Annotation, DEFAULT_HIGHLIGHT_COLORS, toSortedAnnotations } from '@libraz/mejiro';
import { textOfRange } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { type ComponentPropsWithoutRef, forwardRef, type ReactNode, useMemo } from 'react';
import { formatMessage, useI18n } from './i18n.js';

/** Length of the highlighted-text excerpt, in code points. */
const EXCERPT_LENGTH = 40;

/** Props for {@link MejiroAnnotationList}; other `div` attributes go to the root element. */
export interface MejiroAnnotationListProps extends ComponentPropsWithoutRef<'div'> {
  /** Highlights and notes to list; shown in reading order. */
  annotations: readonly Annotation[];
  /** EPUB the annotations belong to; supplies chapter titles and the highlighted text. */
  epub: EpubBook;
  /** Called with the annotation whose row the user picks, to jump to it. */
  onAnnotationSelect: (annotation: Annotation) => void;
  /** Called with the id of the annotation to delete. Without it rows have no remove button. */
  onAnnotationRemove?: (id: string) => void;
}

/**
 * List of highlights and notes: colour, chapter, highlighted text and note per
 * row, with a jump button and an optional remove button. Text is rendered as
 * plain text; clipping long text is left to CSS.
 */
export const MejiroAnnotationList = forwardRef<HTMLDivElement, MejiroAnnotationListProps>(
  function MejiroAnnotationList(
    { annotations, epub, onAnnotationSelect, onAnnotationRemove, className, ...rest },
    ref,
  ): ReactNode {
    const messages = useI18n();
    const rows = useMemo(
      () =>
        toSortedAnnotations(annotations).map((annotation) => {
          const chapter = epub.chapters[annotation.chapterIndex];
          const excerpt = chapter
            ? [...textOfRange(chapter, { start: annotation.start, end: annotation.end })]
                .slice(0, EXCERPT_LENGTH)
                .join('')
            : '';
          const title =
            chapter?.title ?? formatMessage(messages.chapterN, { n: annotation.chapterIndex + 1 });
          return { annotation, title, excerpt };
        }),
      [annotations, epub, messages],
    );

    return (
      <div
        {...rest}
        ref={ref}
        className={className ? `mejiro-reader-list ${className}` : 'mejiro-reader-list'}
      >
        {rows.length === 0 ? (
          <div className="mejiro-reader-list-empty" role="status">
            {messages.annotationsEmpty}
          </div>
        ) : (
          <ul aria-label={messages.annotationsTitle}>
            {rows.map(({ annotation, title, excerpt }) => (
              <li key={annotation.id} className="mejiro-reader-list-item">
                <button
                  type="button"
                  className="mejiro-reader-list-main"
                  onClick={() => onAnnotationSelect(annotation)}
                >
                  <span
                    className="mejiro-reader-list-swatch"
                    aria-hidden="true"
                    style={{ backgroundColor: annotation.color ?? DEFAULT_HIGHLIGHT_COLORS[0] }}
                  />
                  <span className="mejiro-reader-list-chapter">{title}</span>
                  <span className="mejiro-reader-list-excerpt">{excerpt}</span>
                  {annotation.note && (
                    <span className="mejiro-reader-list-note">{annotation.note}</span>
                  )}
                </button>
                {onAnnotationRemove && (
                  <button
                    type="button"
                    className="mejiro-reader-list-remove"
                    aria-label={messages.annotationRemove}
                    onClick={() => onAnnotationRemove(annotation.id)}
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  },
);
