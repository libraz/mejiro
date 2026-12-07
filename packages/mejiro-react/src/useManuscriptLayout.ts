import type {
  ChapterLayout,
  InChapterAnchor,
  ManuscriptChapter,
  MejiroBook,
} from '@libraz/mejiro/book';
import type { ManuscriptDialect } from '@libraz/mejiro/epub';
import { type MutableRefObject, type RefObject, useMemo, useRef } from 'react';
import { DEFAULT_RESIZE_DEBOUNCE_MS, resolveDebounceMs } from './persistence.js';
import type { ChapterLayoutRecomputeOptions } from './useChapterLayout.js';
import { type SurfaceLayoutSource, useSurfaceLayout } from './useSurfaceLayout.js';

/** Options for {@link useManuscriptLayout}. */
export interface UseManuscriptLayoutOptions {
  /** The chapter to lay out; `null` lays nothing out. */
  chapter: ManuscriptChapter | null;
  /** The reading surface the pages are sized against. */
  surface: RefObject<HTMLElement | null>;
  /** Manuscript notation dialect. @defaultValue `'mejiro'` */
  dialect?: ManuscriptDialect;
  /** Observe the surface element for size changes and re-flow. @defaultValue true */
  enableResize?: boolean;
  /**
   * Debounce window (ms) applied to size-triggered re-flows. Negative and non-finite values fall back to the
   * default.
   * @defaultValue 120
   */
  resizeDebounceMs?: number;
  /**
   * Capture the reading position from the outgoing layout, just before a
   * **reflow** (non-blank) re-layout replaces it. The anchor is held in
   * `pendingRestore` until the new layout is in place, then handed to
   * `restorePosition` when one is given. Return `null` to skip preservation.
   * Never called for blank (content-change) re-layouts, which start at spread 0.
   */
  capturePosition?: (layout: ChapterLayout) => InChapterAnchor | null;
  /**
   * Apply an anchor captured by `capturePosition` to the new layout, e.g. by
   * locating it and jumping to its spread. Called once the new layout is in
   * place — after it commits, before paint — and `pendingRestore` is cleared
   * first. Without it, consume `pendingRestore` yourself.
   */
  restorePosition?: (layout: ChapterLayout, position: InChapterAnchor) => void;
  /**
   * Called once when a layout of the current source fails, whichever path
   * started it (source change, resize or `recompute`); a superseded layout
   * reports nothing. When supplied, `recompute` resolves instead of rejecting.
   */
  onError?: (error: Error) => void;
}

/** Return value of {@link useManuscriptLayout}. */
export interface UseManuscriptLayoutReturn {
  /** Current layout, or `null` before the first computation. */
  layout: ChapterLayout | null;
  /** Page width in pixels, as {@link MejiroBook.fitPageSize} measured it. */
  pageWidth: number;
  /** Page height in pixels. */
  pageHeight: number;
  /** Content height in pixels. */
  contentHeight: number;
  /** Most recent layout time (ms). */
  elapsedMs: number;
  /**
   * Failure of the most recent layout of the current source, whichever path
   * started it; `null` once a layout succeeds or the source changes.
   */
  error: Error | null;
  /**
   * Force a fresh layout computation. A failure goes to `onError` when one is
   * supplied; otherwise the returned promise rejects.
   */
  recompute: (opts?: ChapterLayoutRecomputeOptions) => Promise<void>;
  /**
   * Anchor captured by `capturePosition` before the most recent reflow,
   * awaiting restoration into the new layout. `restorePosition`, when given,
   * consumes it; otherwise read it once the new layout is in place and set it
   * back to `null`.
   */
  pendingRestore: MutableRefObject<InChapterAnchor | null>;
}

/** Content key of a chapter: changes exactly when its id, title or body does. */
function chapterSignature(chapter: ManuscriptChapter | null): string | null {
  return chapter ? JSON.stringify([chapter.id, chapter.title, chapter.body]) : null;
}

/**
 * React hook that lays out a single manuscript chapter directly, skipping the
 * EPUB ZIP round-trip used by {@link useChapterLayout}.
 *
 * Intended for live preview in custom manuscript editors: pair with
 * {@link useManuscriptDraft} for the chapter array and feed the resulting
 * {@link ChapterLayout} into {@link MejiroSpread} or {@link MejiroScrollView}.
 *
 * Re-layouts whenever the chapter's id, title or body, `dialect`, or `book`
 * change; a new chapter object with the same content does not. The surface is
 * observed with {@link ResizeObserver}; size changes trigger a full re-layout
 * so pagination stays correct after non-trivial container changes. While the
 * surface measures zero wide or high, nothing is measured or laid out.
 *
 * A size-driven re-layout keeps the previous layout on screen while the new one
 * is computed (no blank flash) and yields a new {@link ChapterLayout} object,
 * which resets any downstream spread index to 0; the reading position is
 * preserved across such reflows via
 * {@link UseManuscriptLayoutOptions.capturePosition},
 * {@link UseManuscriptLayoutOptions.restorePosition} and
 * {@link UseManuscriptLayoutReturn.pendingRestore}, identically in the Vue
 * composable.
 *
 * @param book - The book instance to lay out with.
 * @param options - The chapter and surface to lay out, plus behavior overrides.
 */
export function useManuscriptLayout(
  book: MejiroBook,
  options: UseManuscriptLayoutOptions,
): UseManuscriptLayoutReturn {
  const { chapter, surface } = options;
  const dialect = options.dialect ?? 'mejiro';

  // The source is keyed on content, so a freshly built but equal chapter object
  // does not start another layout.
  const signature = chapterSignature(chapter);
  const chapterRef = useRef(chapter);
  chapterRef.current = chapter;

  const source = useMemo<SurfaceLayoutSource | null>(() => {
    if (signature === null) return null;
    return {
      measure: (el) => book.fitPageSize(el),
      layout: async () => {
        const current = chapterRef.current;
        if (!current) return null;
        const [layout] = await book.layoutManuscript({ chapters: [current], dialect });
        return layout ?? null;
      },
    };
  }, [book, signature, dialect]);

  return useSurfaceLayout(source, surface, {
    ...options,
    enableResize: options.enableResize ?? true,
    resizeDebounceMs: resolveDebounceMs(options.resizeDebounceMs, DEFAULT_RESIZE_DEBOUNCE_MS),
  });
}
