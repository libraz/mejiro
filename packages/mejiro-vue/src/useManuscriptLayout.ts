import type { ManuscriptChapter } from '@libraz/mejiro';
import type { ChapterLayout, InChapterAnchor, MejiroBook } from '@libraz/mejiro/book';
import type { ManuscriptDialect } from '@libraz/mejiro/epub';
import { type MaybeRefOrGetter, markRaw, type Ref, toRaw, toValue } from 'vue';
import type { ChapterLayoutRecomputeOptions } from './useChapterLayout.js';
import { useSurfaceLayout } from './useSurfaceLayout.js';

/** Options for {@link useManuscriptLayout}. */
export interface UseManuscriptLayoutOptions {
  /**
   * The manuscript chapter to lay out, or `null` for none. A ref or getter is
   * followed, including in-place changes to its id, title or body.
   */
  chapter: MaybeRefOrGetter<ManuscriptChapter | null>;
  /**
   * The reading surface the page size is fitted to — usually a template ref.
   * Nothing is laid out while it is absent or measures zero (not attached, or
   * `display: none`); the first positive size its `ResizeObserver` reports
   * starts the layout.
   */
  surface: MaybeRefOrGetter<HTMLElement | null>;
  /** Manuscript notation dialect. A ref or getter is followed. @defaultValue `'mejiro'` */
  dialect?: MaybeRefOrGetter<ManuscriptDialect>;
  /**
   * Whether to observe the surface element for size changes and re-flow.
   * Read once during setup — later changes are not picked up.
   * @defaultValue true
   */
  enableResize?: boolean;
  /**
   * Debounce window (ms) applied to size-triggered re-flows. Negative and non-finite values fall back to the
   * default. Read once during setup — later changes are not picked up.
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
   * reports nothing. The failure also lands in `error`. When supplied,
   * `recompute` resolves instead of rejecting. A `MejiroError` arrives as
   * thrown.
   */
  onError?: (error: Error) => void;
}

/** Return value of {@link useManuscriptLayout}. */
export interface UseManuscriptLayoutReturn {
  /** Current {@link ChapterLayout}, or `null` before the first computation. */
  layout: Readonly<Ref<ChapterLayout | null>>;
  /** Page width in pixels, as {@link MejiroBook.fitPageSize} measured it; `0` before the first fit. */
  pageWidth: Readonly<Ref<number>>;
  /** Page height in pixels; `0` before the first fit. */
  pageHeight: Readonly<Ref<number>>;
  /** Height of the text area inside a page, in pixels; `0` before the first fit. */
  contentHeight: Readonly<Ref<number>>;
  /** Elapsed layout time in milliseconds for the most recent computation. */
  elapsedMs: Readonly<Ref<number>>;
  /**
   * Failure of the most recent layout of the current source, or `null`. Set
   * whichever path started the layout; cleared when the next one starts.
   */
  error: Readonly<Ref<Error | null>>;
  /**
   * Force a fresh layout computation. A failure goes to `onError` when one is
   * supplied; otherwise the returned promise rejects.
   */
  recompute: (options?: ChapterLayoutRecomputeOptions) => Promise<void>;
  /**
   * Anchor captured by `capturePosition` before the most recent reflow,
   * awaiting restoration into the new layout. `restorePosition`, when given,
   * consumes it; otherwise read it once the new layout is in place and set it
   * back to `null`.
   */
  pendingRestore: Ref<InChapterAnchor | null>;
}

/** Content key of a chapter: changes exactly when its id, title or body does. */
function chapterSignature(chapter: ManuscriptChapter | null): string | null {
  return chapter ? JSON.stringify([chapter.id, chapter.title, chapter.body]) : null;
}

/**
 * Vue composable that lays out a single manuscript chapter directly, skipping
 * the EPUB ZIP round-trip used by {@link useChapterLayout}.
 *
 * Intended for live preview in custom manuscript editors: pair with the
 * chapter array from your own draft store and feed the resulting
 * {@link ChapterLayout} into {@link MejiroSpread} or {@link MejiroScrollView}.
 *
 * Re-layouts whenever `book`, `dialect`, or the chapter's id, title or body
 * change — by replacing the chapter or by mutating it in place. The `surface`
 * element is observed with a {@link ResizeObserver}: the first observation runs
 * immediately (so a preview mounted before its container had a final box is
 * still sized correctly on first paint), and later size changes trigger a
 * debounced **full re-layout**. While the surface measures zero,
 * {@link MejiroBook.fitPageSize} is not called and nothing is laid out.
 *
 * Size changes lay the chapter out again rather than calling
 * `ChapterLayout.resize()`, so page geometry is re-derived from the surface.
 * The book reuses the paragraphs and line-breaking hints it already derived for
 * an unchanged chapter, so a reflow never re-runs the analyzer. Because each
 * re-layout yields a new {@link ChapterLayout} object (resetting any downstream
 * spread index to 0), the reading position is carried across reflows by
 * {@link UseManuscriptLayoutOptions.capturePosition},
 * {@link UseManuscriptLayoutOptions.restorePosition} and
 * {@link UseManuscriptLayoutReturn.pendingRestore}, identically in the React
 * hook.
 *
 * @param book - The book instance to lay out with. Pass a ref or getter to swap
 *   the book (e.g. a different typography profile) at runtime — the chapter is
 *   laid out again with the new instance.
 * @param options - The chapter, the surface and behavior overrides.
 */
export function useManuscriptLayout(
  book: MaybeRefOrGetter<MejiroBook>,
  options: UseManuscriptLayoutOptions,
): UseManuscriptLayoutReturn {
  return useSurfaceLayout(
    () => {
      const current = toValue(options.chapter);
      if (!current) return null;
      return {
        measure: (el) => toRaw(toValue(book)).fitPageSize(el),
        layout: async () => {
          const dialect = toValue(options.dialect) ?? 'mejiro';
          const [laidOut = null] = await toRaw(toValue(book)).layoutManuscript({
            chapters: [toRaw(current)],
            dialect,
          });
          return laidOut && markRaw(laidOut);
        },
      };
    },
    [
      () => toValue(book),
      () => chapterSignature(toValue(options.chapter)),
      () => toValue(options.dialect),
    ],
    options,
  );
}
