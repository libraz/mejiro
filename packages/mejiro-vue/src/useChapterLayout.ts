import type {
  ChapterLayout,
  FitPageSizeOptions,
  InChapterAnchor,
  MejiroBook,
} from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { type MaybeRefOrGetter, markRaw, type Ref, toRaw, toValue } from 'vue';
import { useSurfaceLayout } from './useSurfaceLayout.js';

/** Options for {@link useChapterLayout}. */
export interface UseChapterLayoutOptions {
  /** The parsed EPUB to lay out a chapter of. A ref or getter is followed. */
  epub: MaybeRefOrGetter<EpubBook | null>;
  /** Zero-based index of the chapter to lay out. A ref or getter is followed. */
  chapterIndex: MaybeRefOrGetter<number>;
  /**
   * The reading surface the page size is fitted to — usually a template ref.
   * Nothing is laid out while it is absent or measures zero (not attached, or
   * `display: none`); the first positive size its `ResizeObserver` reports
   * starts the layout.
   */
  surface: MaybeRefOrGetter<HTMLElement | null>;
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
   * Page-geometry overrides forwarded to {@link MejiroBook.fitPageSize} — e.g.
   * to shrink the reserved `gutterOffset` / `headerOffset` so the pages fill
   * their frame. Read on every (re)layout; a change alone does not re-flow.
   */
  pageGeometry?: MaybeRefOrGetter<FitPageSizeOptions | undefined>;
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

/** Options for the `recompute` of {@link useChapterLayout} and {@link useManuscriptLayout}. */
export interface ChapterLayoutRecomputeOptions {
  /**
   * Blank the current layout while the new one is computed. Use for content
   * changes (chapter / book swaps); skip for size or option changes so the
   * previous spread stays visible until the re-flow completes (no flicker).
   * @defaultValue true
   */
  blank?: boolean;
}

/** Return value of {@link useChapterLayout}. */
export interface UseChapterLayoutReturn {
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

/**
 * Vue composable that lays out the currently-selected chapter and re-flows when
 * the surface resizes.
 *
 * Whenever `book`, `epub`, or `chapterIndex` change, the chapter is laid out
 * against the dimensions of `surface`. The `surface` element is observed with a
 * {@link ResizeObserver}: the first observation runs immediately (so a reader
 * mounted before its container had a final box is still sized correctly on
 * first paint), and later size changes trigger a debounced **full re-layout**.
 * While the surface measures zero, {@link MejiroBook.fitPageSize} is not called
 * and nothing is laid out.
 *
 * Size and option changes lay the chapter out again rather than calling
 * `ChapterLayout.resize()`, so page geometry is re-derived from the surface and
 * the book's current options. The book replays the line-breaking hints it
 * already derived for the chapter, so a reflow never re-runs the analyzer.
 * Because each re-layout yields a new {@link ChapterLayout} object (resetting
 * any downstream spread index to 0), the reading position is carried across
 * reflows by {@link UseChapterLayoutOptions.capturePosition},
 * {@link UseChapterLayoutOptions.restorePosition} and
 * {@link UseChapterLayoutReturn.pendingRestore}, identically in the React hook.
 *
 * @param book - The book instance to lay out with. Pass a ref or getter to swap
 *   the book (e.g. a different typography profile) at runtime — the chapter is
 *   laid out again with the new instance.
 * @param options - The chapter source, the surface and behavior overrides.
 */
export function useChapterLayout(
  book: MaybeRefOrGetter<MejiroBook>,
  options: UseChapterLayoutOptions,
): UseChapterLayoutReturn {
  return useSurfaceLayout(
    () => {
      const chapter = toValue(options.epub)?.chapters[toValue(options.chapterIndex)] ?? null;
      if (!chapter) return null;
      return {
        measure: (el) => toRaw(toValue(book)).fitPageSize(el, toRaw(toValue(options.pageGeometry))),
        layout: async () => markRaw(await toRaw(toValue(book)).layoutChapter(toRaw(chapter))),
      };
    },
    [() => toValue(book), () => toValue(options.epub), () => toValue(options.chapterIndex)],
    options,
  );
}
