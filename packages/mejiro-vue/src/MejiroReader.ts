import {
  type Annotation,
  type AnnotationInput,
  type AnnotationPatch,
  type BinaryInput,
  type Bookmark,
  type BookmarkInput,
  DEFAULT_HIGHLIGHT_COLORS,
  MejiroError,
  type MejiroReaderPreferences,
  type MenuAnchorRect,
  type PagePadding,
  type PageProgressionDirection,
  type PageTurnEffect,
  type ReaderSelection,
  type ReadingAnchorRange,
  resolvePageProgressionDirection,
  SELECTION_ACTION_IDS,
  type SelectionMenuItem,
  toCodepoints,
} from '@libraz/mejiro';
import type {
  AnchorRange,
  BookOptions,
  BookOptionsPatch,
  BookSearchMatch,
  ChapterLayout,
  FitPageSizeOptions,
  InChapterAnchor,
  ManuscriptChapter,
  ReadingAnchor,
  ReadingProgress,
  SpreadPoint,
} from '@libraz/mejiro/book';
import {
  buildSpeechSegments,
  createReadingProgress,
  DEFAULT_BOOK_OPTIONS,
  DEFAULT_PAGE_GEOMETRY,
  DEFAULT_PAGE_PADDING,
  excerptAt,
  orderAnchorRange,
  searchBook,
  textOfRange,
} from '@libraz/mejiro/book';
import { normalizeFontFamily } from '@libraz/mejiro/browser';
import type { EpubBook, EpubParseLimits, ManuscriptDialect } from '@libraz/mejiro/epub';
import { manuscriptToEpubBook } from '@libraz/mejiro/epub';
import {
  COMPACT_VIEWPORT_QUERY,
  type MejiroPageFurniture,
  type MejiroTapZones,
  type PageNumberDisplay,
  pageNumberFor,
  type ResolvedPageFurniture,
  resolvePageFurniture,
  resolveTurnEffect,
  type TurnDirection,
} from '@libraz/mejiro/render';
import {
  computed,
  defineComponent,
  getCurrentInstance,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  type PropType,
  ref,
  type SlotsType,
  shallowRef,
  type VNode,
  watch,
} from 'vue';
import { bookIdentity, resolveLayoutEpub } from './bookIdentity.js';
import { toError } from './errors.js';
import {
  formatMessage,
  MejiroI18nProvider,
  type MejiroLocale,
  type MejiroMessages,
  resolveMessages,
  useI18n,
} from './i18n.js';
import { MejiroAnnotationList } from './MejiroAnnotationList.js';
import { MejiroBookmarkList } from './MejiroBookmarkList.js';
import { MejiroChapterNav } from './MejiroChapterNav.js';
import { MejiroDropZone } from './MejiroDropZone.js';
import { MejiroNoteEditor } from './MejiroNoteEditor.js';
import { MejiroPageIndicator } from './MejiroPageIndicator.js';
import { MejiroPageSlider } from './MejiroPageSlider.js';
import { MejiroPageTurn } from './MejiroPageTurn.js';
import { MejiroScrollView } from './MejiroScrollView.js';
import { MejiroSearchPanel } from './MejiroSearchPanel.js';
import { MejiroSelectionMenu } from './MejiroSelectionMenu.js';
import type { EditableSettings, FontChoice } from './MejiroSettingsPanel.js';
import { MejiroSettingsPanel } from './MejiroSettingsPanel.js';
import { MejiroSpread, type ReaderAnnotation, type SelectionRect } from './MejiroSpread.js';
import { MejiroStats } from './MejiroStats.js';
import { mergeDefined } from './persistence.js';
import { renderCloseButton } from './renderCloseButton.js';
import { resolveIntervalMs, useAutoTurn } from './useAutoTurn.js';
import { useChapterLayout } from './useChapterLayout.js';
import { type FetchEpubOptions, useEpub } from './useEpub.js';
import { useImageOverlay } from './useImageOverlay.js';
import { useMejiroBook } from './useMejiroBook.js';
import { usePageTurn } from './usePageTurn.js';
import { useReadAloud } from './useReadAloud.js';
import {
  firstPageOf,
  ignoreNavigationKey,
  type ResolvedSpreadMode,
  type SpreadView,
  sideOfPage,
  spreadOfPage,
  useSpread,
} from './useSpread.js';
import { hasVnodeListener } from './vnodeListener.js';

/**
 * Where {@link MejiroReader} places its chapter navigation: the header
 * dropdown (`'select'`), the side chapter list (`'panel'`), both, or neither.
 */
export type MejiroChapterNavMode = 'select' | 'panel' | 'both' | 'none';

/**
 * Window (ms) used to coalesce runtime option changes before they reach the
 * book and trigger a re-flow. Continuous controls (font-size / line-spacing)
 * emit one change per step; without this every step would cost a font load,
 * a full re-measurement and a re-layout.
 */
const OPTIONS_DEBOUNCE_MS = 60;

/** Default image x (px, relative to the right page), as `useImageOverlay` places it. */
const IMAGE_DEFAULT_X = 80;

/**
 * Where a new image goes when one page is shown alone: on that page, at the
 * default x — the default cascade walks leftwards, onto the page not shown.
 */
function singlePageImagePlacement(
  side: 'right' | 'left' | null,
  pageWidth: number,
): { x: number } | undefined {
  if (side == null) return undefined;
  return { x: side === 'left' ? IMAGE_DEFAULT_X - pageWidth : IMAGE_DEFAULT_X };
}

/** Book-swap key standing for any manuscript source, whatever its content. */
const MANUSCRIPT_SOURCE = Symbol('manuscript');

/** Owner key a position value takes over: whichever book and chapter are shown first. */
const FIRST_SHOWN = Symbol('first shown');

/**
 * Content key of a manuscript source: equal chapters give an equal key whatever
 * the array identity, and the key parses back into those chapters.
 */
function manuscriptKey(manuscript: readonly ManuscriptChapter[] | undefined): string | undefined {
  if (manuscript === undefined) return undefined;
  return JSON.stringify(manuscript.map(({ id, title, body }) => ({ id, title, body })));
}

/** Key over every option the book re-measures or re-breaks for; a change re-flows the chapter. */
function reflowOptionsKey(o: Readonly<BookOptions>): string {
  return JSON.stringify([
    o.fontFamily,
    o.fontSize,
    o.lineSpacing,
    o.kinsoku,
    o.enableHanging,
    o.headingScale,
    o.headingStyles,
    o.letterSpacing,
    o.showRuby,
  ]);
}

/** A slot's render result as a node list; an empty result gives none. */
function slotNodes(rendered: VNode[] | VNode | null | undefined): VNode[] {
  if (Array.isArray(rendered)) return rendered;
  return rendered ? [rendered] : [];
}

/** Whether the viewport is phone-sized. */
function compactViewport(): boolean {
  return (
    typeof window.matchMedia === 'function' && window.matchMedia(COMPACT_VIEWPORT_QUERY).matches
  );
}

/** Media query whose match drops the overlay turn effects. */
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

const TURN_EFFECTS: readonly PageTurnEffect[] = ['curl', 'slide', 'fade', 'none'];

/** Separator between the parts of the page slider's label. */
const LABEL_SEPARATOR = '\u3000';

/** Delay between the last edit of the search text and the search, in milliseconds. */
const SEARCH_DEBOUNCE_MS = 200;

/** Most positions the back stack keeps; the oldest goes first. */
const BACK_STACK_LIMIT = 20;

/** Fill of the search hit picked last. */
const SEARCH_HIT_COLOR = 'var(--mejiro-search-bg)';

/** Fill of the sentence being read aloud. */
const SPEECH_HIT_COLOR = 'var(--mejiro-speech-bg)';

const NO_RECT: MenuAnchorRect = { left: 0, top: 0, width: 0, height: 0 };

/** Panel shown in the reader's sheet. */
type ReaderSheet = 'bookmarks' | 'search' | 'notes';

/** The selection menu, for the text selected or for a highlight that was tapped. */
type ReaderMenu =
  | { kind: 'selection'; range: AnchorRange; anchorRect: MenuAnchorRect }
  | { kind: 'highlight'; id: string; anchorRect: MenuAnchorRect };

/** The note being written: for a new highlight over `range`, or for highlight `id`. */
type NoteDraft =
  | { kind: 'new'; chapterIndex: number; range: AnchorRange }
  | { kind: 'edit'; id: string; note: string };

/** Highlight colors offered: the string entries of `colors`, else the defaults. */
function usableColors(colors: readonly string[] | undefined): readonly string[] {
  const usable = (colors ?? []).filter((c): c is string => typeof c === 'string');
  return usable.length > 0 ? usable : DEFAULT_HIGHLIGHT_COLORS;
}

/** Host actions whose id and label are strings and whose id no built-in item uses. */
function hostActions(actions: readonly SelectionMenuItem[]): SelectionMenuItem[] {
  const reserved: readonly string[] = SELECTION_ACTION_IDS;
  return actions.filter(
    (a) =>
      a != null &&
      typeof a.id === 'string' &&
      typeof a.label === 'string' &&
      !reserved.includes(a.id),
  );
}

/** The turn effect `preferences` names; an absent or unknown one is `'fade'`. */
function chosenTurnEffect(preferences: MejiroReaderPreferences): PageTurnEffect {
  const effect = preferences.turnEffect;
  return effect !== undefined && TURN_EFFECTS.includes(effect) ? effect : 'fade';
}

/** A preference color usable as a CSS value, or `undefined` for anything else. */
function preferenceColor(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** Whether any line of `furniture` shows the clock. */
function furnitureShowsClock(furniture: MejiroPageFurniture | undefined): boolean {
  if (!furniture) return false;
  return [furniture.header, furniture.footer].some(
    (line) =>
      line != null &&
      [line.left, line.right].some((items) => Array.isArray(items) && items.includes('clock')),
  );
}

/** Anchor just past the last character of chapter `chapterIndex`. */
function chapterEndAnchor(book: EpubBook, chapterIndex: number): ReadingAnchor {
  const paragraphs = book.chapters[chapterIndex]?.paragraphs ?? [];
  const last = paragraphs.length - 1;
  if (last < 0) return { chapterIndex, paragraphIndex: 0, charIndex: 0 };
  return {
    chapterIndex,
    paragraphIndex: last,
    charIndex: toCodepoints(paragraphs[last].text).length,
  };
}

/**
 * A position prop as a usable index: `undefined` when absent, otherwise a
 * non-negative integer. A non-finite value reads as 0 and a fraction is
 * truncated.
 */
function positionValue(value: number | null | undefined): number | undefined {
  if (value == null) return undefined;
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.trunc(value));
}

/**
 * Page a scroll-mode reader asks the view to show: the page a user scroll
 * settled on while it still belongs to the current position, else the first
 * page of that position. The React MejiroReader follows the same algorithm.
 */
function scrollTargetPage(
  spread: { index: number; firstPage: number; indexOfPage: (pageIndex: number) => number },
  userPage: number | null,
): number {
  return userPage != null && spread.indexOfPage(userPage) === spread.index
    ? userPage
    : spread.firstPage;
}

/** Receivers for the lifecycle events {@link createLifecycleTracker} decides to fire. */
interface LifecycleSink {
  spreadIndexChange: (chapterIndex: number, spreadIndex: number) => void;
  chapterFinished: (chapterIndex: number) => void;
  pageRead: (anchor: ReadingAnchor, dwellMs: number) => void;
}

/** A settled reader state as {@link createLifecycleTracker} reads it. */
interface LifecycleView {
  /** Navigation index on screen. */
  index: number;
  /** Number of navigation positions. */
  count: number;
  /** Layout spread on screen. */
  spreadIndex: number;
  /** Start of the first visible page. */
  anchor: InChapterAnchor | null;
}

/**
 * Decides spreadIndexChange / chapterFinished / page-read from successive reader
 * states; the React MejiroReader follows the same algorithm.
 *
 * A state is skipped while `view` is null (it must be null unless the layout
 * was built for `chapterIndex` of `book`) or while `settled` is false (a
 * position the host controls is still being applied). The first settled
 * position of each `book` is the baseline and emits nothing; afterwards each
 * change of navigation position emits one page-read, a change of layout spread
 *  one spreadIndexChange, and reaching the last position one chapterFinished. A
 * re-layout that keeps the position emits nothing.
 */
function createLifecycleTracker(
  sink: LifecycleSink,
): (book: unknown, chapterIndex: number, view: LifecycleView | null, settled: boolean) => void {
  let lastBook: unknown = null;
  let last: { chapterIndex: number; index: number; spreadIndex: number } | null = null;
  let dwell: { anchor: ReadingAnchor; ts: number } | null = null;
  return (book, chapterIndex, view, settled) => {
    if (!(view && settled)) return;
    if (book !== lastBook) {
      lastBook = book;
      last = null;
      dwell = null;
    }
    if (last && last.chapterIndex === chapterIndex && last.index === view.index) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const previous = last;
    if (previous && dwell) sink.pageRead(dwell.anchor, now - dwell.ts);
    dwell = view.anchor ? { anchor: { chapterIndex, ...view.anchor }, ts: now } : null;
    last = { chapterIndex, index: view.index, spreadIndex: view.spreadIndex };
    if (!previous) return;
    if (previous.chapterIndex !== chapterIndex || previous.spreadIndex !== view.spreadIndex) {
      sink.spreadIndexChange(chapterIndex, view.spreadIndex);
    }
    if (view.index === view.count - 1) sink.chapterFinished(chapterIndex);
  };
}

/** Clamps a chapter index into `book`'s chapters; any index stands while no book is shown. */
function clampChapter(index: number, book: EpubBook | null): number {
  if (!book) return index;
  return Math.max(0, Math.min(book.chapters.length - 1, index));
}

/**
 * What a pending anchor resolves against. `book` is null while none is shown or
 * one is loading; `layout` must be null unless built for `chapterIndex` of `book`.
 */
interface AnchorTarget {
  book: EpubBook | null;
  chapterIndex: number;
  layout: ChapterLayout | null;
}

/**
 * Sole owner of the pending `goToAnchor` request; the React MejiroReader follows
 * the same algorithm. Every request settles exactly once: applied, unresolvable
 * (its chapter or position does not exist in the shown book), superseded by a
 * newer request, or disposed. A request made before a book is shown waits for one;
 * one that moves the spread settles on the next update, once the spread is shown.
 */
function createAnchorResolver(nav: {
  goToChapter: (chapterIndex: number) => void;
  /** Shows the position holding `pageIndex`; returns whether that changes the shown position. */
  goToPage: (pageIndex: number) => boolean;
}): {
  request: (anchor: ReadingAnchor, target: AnchorTarget) => Promise<void>;
  update: (target: AnchorTarget) => void;
  dispose: () => void;
} {
  let pending: {
    anchor: ReadingAnchor;
    resolve: () => void;
    chapterRequested: boolean;
    moved: boolean;
  } | null = null;
  const settle = (): void => {
    const settled = pending;
    pending = null;
    settled?.resolve();
  };
  const update = (target: AnchorTarget): void => {
    const current = pending;
    if (!(current && target.book)) return;
    if (current.moved) {
      settle();
      return;
    }
    const { anchor } = current;
    if (!(anchor.chapterIndex >= 0 && anchor.chapterIndex < target.book.chapters.length)) {
      settle();
      return;
    }
    if (anchor.chapterIndex !== target.chapterIndex) {
      // Asked once: a host controlling the chapter may decline.
      if (current.chapterRequested) return;
      current.chapterRequested = true;
      nav.goToChapter(anchor.chapterIndex);
      return;
    }
    if (!target.layout) return;
    const loc = target.layout.locateAnchor({
      paragraphIndex: anchor.paragraphIndex,
      charIndex: anchor.charIndex,
    });
    if (loc && nav.goToPage(loc.pageIndex)) {
      current.moved = true;
      return;
    }
    settle();
  };
  return {
    request: (anchor, target) =>
      new Promise<void>((resolve) => {
        settle();
        pending = { anchor, resolve, chapterRequested: false, moved: false };
        update(target);
      }),
    update,
    dispose: settle,
  };
}

/**
 * Reading-flow mode for {@link MejiroReader}.
 * - `paginated` — two-page spread with page-turn animation (default).
 * - `scroll` — every page in the chapter stacked in a vertical scroll view.
 */
export type MejiroReaderMode = 'paginated' | 'scroll';

/**
 * Two-page vs single-page rendering of a spread.
 * - `double` — always render two pages (default).
 * - `single` — render one page at a time, centered.
 * - `auto` — switch based on the surface aspect ratio (single when portrait),
 *   keeping the page on screen visible.
 */
export type MejiroSpreadMode = 'double' | 'single' | 'auto';

/** Which page of a spread prints its page number (`'both'`, `'right'`, `'left'` or `'none'`). */
export type { PageNumberDisplay };

/**
 * How the reader sizes itself inside its container.
 * - `fill` — fill the container's given height; the spread is fitted inside it,
 *   letterboxing if the box aspect doesn't match the spread (the default; the
 *   host must give the reader a height).
 * - `width` — self-size from width: the reader derives its own height from its
 *   measured width and the page aspect ratio, so the spread fills exactly with
 *   no letterbox and the host needs no height/aspect magic numbers. The host
 *   only constrains the width.
 */
export type MejiroReaderFit = 'fill' | 'width';

/** Built-in reader theme presets. */
export type MejiroThemeName = 'light' | 'dark' | 'sepia' | 'high-contrast' | 'auto';

/**
 * Theme configuration for the reader. Either a preset name, or an object
 * with a preset and an `override` map of CSS custom properties that take
 * precedence over the preset values.
 */
export type MejiroTheme =
  | MejiroThemeName
  | {
      name: MejiroThemeName;
      override?: Record<string, string>;
    };

/** Spread-level position returned by {@link MejiroReaderHandle.getSpreadPosition}. */
export interface SpreadPosition {
  /** Zero-based index of the current chapter. */
  chapterIndex: number;
  /** Zero-based index of the layout spread on screen, whatever the spread mode. */
  spreadIndex: number;
  /** Number of spreads in the current chapter's layout. */
  spreadCount: number;
  /** Number of pages in the current chapter's layout. */
  pageCount: number;
}

/** Payload of the `spreadIndexChange` reader event. */
export interface MejiroReaderSpreadIndexChangeEvent {
  /** Zero-based index of the chapter shown. */
  chapterIndex: number;
  /** Zero-based index of the layout spread now on screen. */
  spreadIndex: number;
}

/** Payload of the `turnStart` reader event. */
export interface MejiroReaderTurnStartEvent {
  /** Navigation position the turn leaves: a page in single-page mode, a spread otherwise. */
  from: number;
}

/** Payload of the `turnEnd` reader event. */
export interface MejiroReaderTurnEndEvent {
  /** Navigation position the turn landed on: a page in single-page mode, a spread otherwise. */
  to: number;
}

/** Payload of the `chapterFinished` reader event. */
export interface MejiroReaderChapterFinishedEvent {
  /** Zero-based index of the chapter whose last position was reached. */
  chapterIndex: number;
}

/**
 * Event payloads emitted by {@link MejiroReaderHandle.subscribe}.
 *
 * Each property maps an event name to its listener signature. An event that
 * has an emit twin is named after it in camelCase.
 */
export interface MejiroReaderEventMap {
  /** Fires once the reader shows another layout spread or chapter. */
  spreadIndexChange: (payload: MejiroReaderSpreadIndexChangeEvent) => void;
  /** Fires when a turn animation begins (before the new position is shown). */
  turnStart: (payload: MejiroReaderTurnStartEvent) => void;
  /** Fires after a turn animation completes (the new position is now shown). */
  turnEnd: (payload: MejiroReaderTurnEndEvent) => void;
  /** Fires when the reader reaches the last position of the current chapter. */
  chapterFinished: (payload: MejiroReaderChapterFinishedEvent) => void;
}

/** Slot payload passed to the `dropZone` slot of {@link MejiroReader}. */
export interface MejiroReaderDropZoneSlot {
  /** Opens a picked file as the reader's book; resolves `null` when it cannot be read (the error is emitted as `error`) or when a later load replaces it. */
  load: (file: File) => Promise<EpubBook | null>;
}

/**
 * Slot payload passed to the `settings` slot.
 *
 * Lets a host replace the built-in settings controls with its own UI while
 * keeping the panel chrome and its open/close accordion. All fields are wired
 * to the live reader.
 */
export interface MejiroReaderSettingsSlot {
  /**
   * Current effective type settings: font, size, line spacing, letter spacing,
   * ruby, kinsoku and hanging punctuation. Page turn, auto turn and paper are
   * in `preferences`, margins in `pagePadding`.
   */
  settings: EditableSettings;
  /** Merges a settings change into the book options and re-flows the chapter. */
  update: (patch: BookOptionsPatch) => void;
  /** Whether the settings panel is currently open. */
  open: boolean;
  /** Toggles the settings panel open/closed. */
  toggle: () => void;
  /** Current reader preferences (page turn, auto turn, paper and ink colors, paper texture). */
  preferences: MejiroReaderPreferences;
  /**
   * Merges the patch into the reader preferences. When the host controls
   * `preferences`, the merged value is only reported through the change
   * event.
   */
  updatePreferences: (patch: Partial<MejiroReaderPreferences>) => void;
  /** Page padding in effect, in pixels. */
  pagePadding: PagePadding;
  /**
   * Merges the patch into the page padding and re-lays out the chapter. When
   * the host controls `pageGeometry`, the merged value, `pageGeometry` with the
   * patch applied, is only reported through the change event.
   */
  updatePagePadding: (patch: Partial<PagePadding>) => void;
}

/** Imperative handle exposed via `ref` on {@link MejiroReader}. */
export interface MejiroReaderHandle {
  /**
   * Turn to a layout spread, clamped to `[0, spreadCount − 1]`. In single-page
   * mode the spread's right page (first in reading order) is shown.
   *
   * @throws RangeError If `spreadIndex` is not a finite integer.
   */
  goToSpread(spreadIndex: number): void;
  /** Advance one position (a page in single-page mode, a spread otherwise). */
  next(): void;
  /** Go back one position. */
  prev(): void;
  /** Jump to a chapter (clamped to the book's chapters), at its first spread. */
  goToChapter(chapterIndex: number): void;
  /** Read the current spread-level position. */
  getSpreadPosition(): SpreadPosition;
  /**
   * Navigate to a {@link ReadingAnchor}. If the chapter differs from the
   * current one, the chapter is switched first; once the new layout is
   * ready the anchor is resolved and the matching spread is opened. A call
   * made before the book has loaded is applied once it has.
   *
   * Returns a promise that resolves once the spread has been applied, or
   * without moving when the anchor's chapter or position does not exist in the
   * book. If another `goToAnchor` is invoked before the previous one settles,
   * the earlier promise resolves immediately (superseded). Resolves on unmount.
   *
   * Not pushed onto the back stack; only the reader's own jumps are (see
   * {@link MejiroReaderHandle.goBack}).
   */
  goToAnchor(anchor: ReadingAnchor): Promise<void>;
  /**
   * Returns the {@link ReadingAnchor} at the start of the text on the current
   * position, or `null` if the layout is not ready. When an image blocks every
   * page shown, the anchor is where the text resumes after it; `null` again if
   * none follows.
   */
  getAnchor(): ReadingAnchor | null;
  /**
   * Returns the half-open range of {@link ReadingAnchor}s visible at the
   * current position. `end` points at the start of the text on the next
   * position that has any (or the end of the chapter when none does).
   */
  getVisibleRange(): ReadingAnchorRange | null;
  /**
   * Merges `patch` into the book options at runtime, like
   * {@link MejiroBook.updateOptions} — font / size changes re-measure and
   * re-layout asynchronously.
   *
   * Successive calls are coalesced into a single application; the returned
   * promise resolves once that application has settled. A failed application
   * (such as a font that measures as a fallback under `strictFontCheck`) is
   * emitted as `error` rather than rejecting the promise.
   */
  updateOptions(patch: BookOptionsPatch): Promise<void>;
  /**
   * Subscribes to a reader lifecycle event. Returns a function that
   * detaches the listener.
   */
  subscribe<E extends keyof MejiroReaderEventMap>(
    event: E,
    listener: MejiroReaderEventMap[E],
  ): () => void;
  /**
   * Returns to the position left by the latest jump (from the page slider,
   * a bookmark, a search hit, the highlight list or a chapter switch in the
   * reader's own navigation), dropping it from the back stack. Page turns are
   * not remembered, and neither are {@link MejiroReaderHandle.goToAnchor}
   * calls: the stack holds only the reader's own jumps. Resolves as
   * `goToAnchor` does, and at once when there is nothing to return to.
   */
  goBack(): Promise<void>;
  /**
   * Whether {@link MejiroReaderHandle.goBack} has a position to return to.
   *
   * The value changes when the reader makes a jump of its own, on `goBack`,
   * and when the book changes, which clears the stack. Re-read it on
   * `spreadIndexChange`, e.g.
   * `reader.subscribe('spreadIndexChange', () => { canGoBack.value = reader.canGoBack(); })`.
   * No event fires for a jump or `goBack` that stays on the spread shown, nor
   * for a book change.
   */
  canGoBack(): boolean;
}

export type { ReadingAnchorRange };

/**
 * Props {@link MejiroReader} takes whatever the book source is.
 *
 * A `showXxx` prop adds a visible control; an `enableXxx` prop turns on an
 * input behaviour.
 *
 * A position pair (`chapterIndex`, `spreadIndex`, `anchor`) is controlled only
 * while its `update:` event is listened to (`v-model:chapter-index`,
 * `v-model:spread-index`, `v-model:anchor`): the reader then shows the prop
 * value and reports navigation through the event instead of moving on its
 * own. Without a listener the value is where the reader starts, and a later
 * change moves it there.
 */
export interface MejiroReaderCommonProps {
  /**
   * Book options. Any omitted field falls back to {@link DEFAULT_BOOK_OPTIONS},
   * shallowly (a supplied `headingStyles` replaces the default map).
   * Construction-time keys such as `strictFontCheck` are read once, at mount;
   * remount with `:key` to change them. Page turn, auto turn and paper are
   * `preferences`; page padding is `pageGeometry`.
   */
  options?: Partial<BookOptions>;
  /**
   * Page-geometry overrides forwarded to `MejiroBook.fitPageSize`. Margins
   * edited in the settings panel are laid over it, unless `update:pageGeometry`
   * is listened to: the edit is then reported and the prop stays in charge.
   * Type settings are `options`; page turn, auto turn and paper are
   * `preferences`.
   */
  pageGeometry?: FitPageSizeOptions;
  /** Font choices displayed in the settings panel. */
  fonts?: readonly FontChoice[];
  /**
   * Chapter shown (zero-based). Clamped to the book's chapters. A value counts
   * for the book it was set on: a book swap starts the new book at chapter 0
   * and reports it through `update:chapterIndex`.
   */
  chapterIndex?: number;
  /**
   * Layout spread shown (zero-based), whatever the spread mode. With one page
   * shown at a time, a spread index alone shows that spread's right page, and
   * turning to its left page keeps the spread index, so `update:spreadIndex`
   * does not fire; follow `anchor` for page granularity. A value counts for
   * the chapter it was set on.
   */
  spreadIndex?: number;
  /**
   * Reading position shown. When set it decides the position, and
   * `chapterIndex` / `spreadIndex` are not read; their events still fire.
   * Reported at page granularity: `update:anchor` carries the start of the
   * first page now on screen.
   */
  anchor?: ReadingAnchor | null;
  /** Visual theme preset, or `{ name, override }`. @defaultValue 'light' */
  theme?: MejiroTheme;
  /** Reading-flow mode. @defaultValue 'paginated' */
  mode?: MejiroReaderMode;
  /** Two pages, one page, or one page on a portrait surface. @defaultValue 'double' */
  spreadMode?: MejiroSpreadMode;
  /** How the reader sizes itself in its container. @defaultValue 'fill' */
  fit?: MejiroReaderFit;
  /** Toggle the chrome by tapping the spread center. @defaultValue true */
  enableSurfaceTap?: boolean;
  /**
   * Give a phone-sized viewport wholly to the page: the header and settings
   * panel float over the page instead of taking room above it, and start
   * hidden; a tap on the center of the spread shows them. Larger viewports
   * are unaffected. Ignored without
   * {@link MejiroReaderProps.enableSurfaceTap}, since nothing could then bring
   * the chrome back. @defaultValue false
   */
  immersive?: boolean;
  /** Built-in locale for UI strings; defaults to the nearest provider's, else `'en'`. */
  locale?: MejiroLocale;
  /** Extra options merged into the EPUB `fetch` call in URL mode. */
  fetchOptions?: RequestInit;
  /** Resource limits applied while parsing an EPUB the reader loads itself. */
  limits?: Partial<EpubParseLimits>;
  /** Custom EPUB loader used in place of the global `fetch`; overrides `fetchOptions`. */
  fetchEpub?: (url: string, options: FetchEpubOptions) => Promise<BinaryInput>;
  /** Partial override of the message catalog, merged over the one `locale` selects. */
  messages?: Partial<MejiroMessages>;
  /** Header title. The header is drawn only when this or a `header` / `logo` slot is given. */
  title?: string;
  /** Header subtitle. @defaultValue `messages.logoSubtitle` */
  subtitle?: string;
  /** Offer the open-file button and drop zone while no book is shown. @defaultValue false */
  enableDropZone?: boolean;
  /** Where the chapter navigation goes; `'none'` removes it. @defaultValue 'select' */
  chapterNavMode?: MejiroChapterNavMode;
  /** Show the settings panel and its header toggle. @defaultValue true */
  showSettings?: boolean;
  /** Show the header button that adds an image overlay. @defaultValue false */
  showImageOverlayButton?: boolean;
  /** Show the layout statistics in the header. @defaultValue false */
  showStats?: boolean;
  /** Turn pages with ArrowLeft / ArrowRight while the reader has focus. @defaultValue true */
  enableKeyboard?: boolean;
  /** Show the "n / count" indicator below the book. @defaultValue true */
  showPageIndicator?: boolean;
  /**
   * Which page of a spread prints its page number. A declared
   * {@link MejiroReaderCommonProps.pageFurniture} header replaces the default
   * running head, these numbers with it. @defaultValue 'both'
   */
  pageNumbers?: PageNumberDisplay;
  /**
   * Reader-side annotations to render as highlights. Each annotation whose
   * `chapterIndex` matches the current chapter is converted to spread-local
   * rectangles via `ChapterLayout.selectionRects`; the rectangles landing on
   * the spread on screen are drawn on top of the page content. Pair with
   * {@link useAnnotations} for persistence. An annotation without an `id` is
   * drawn but cannot be tapped and is not listed.
   */
  annotations?: readonly ReaderAnnotation[];
  /**
   * Reader preferences: page-turn effect, auto-turn interval, paper and ink
   * colors, paper texture. Without an `update:preferences` listener it is read
   * once, at mount, as the initial value; with one (`v-model:preferences`) it
   * is controlled. The built-in settings panel edits them. The `curl`,
   * `slide` and `none` effects apply in `paginated` mode; under
   * `prefers-reduced-motion: reduce`, `curl` and `slide` turn without motion.
   * Type settings are `options`; page padding is `pageGeometry`.
   * @defaultValue `{}`
   */
  preferences?: MejiroReaderPreferences;
  /**
   * Width and actions of the left, right and center tap zones of the page.
   * Omitted fields follow the book's page progression: the left zone turns to
   * the next page in a right-to-left book, the center toggles the chrome.
   */
  tapZones?: MejiroTapZones;
  /**
   * Items printed in the header and footer margins of each page (book title,
   * chapter title, page number, pages left, percent read, clock). A declared
   * header replaces the default running head; without it the default running
   * head is drawn.
   */
  pageFurniture?: MejiroPageFurniture;
  /**
   * Show a reading-position slider over the whole book in a bar under the
   * pages. Releasing it opens the chosen position. @defaultValue false
   */
  showPageSlider?: boolean;
  /**
   * Let page turns cross chapters: a next turn on the last page opens the next
   * chapter at its start, a previous turn on the first page opens the previous
   * chapter at its end. Without it a turn stops at the chapter edge.
   * @defaultValue false
   */
  enableChapterAdvance?: boolean;
  /**
   * Show a header button that opens the bookmarks panel: the listed `bookmarks`,
   * and a button that bookmarks the current page when `bookmark-add` has a
   * listener. Draws the header even without a `title` or `logo`.
   * @defaultValue false
   */
  showBookmarks?: boolean;
  /** Bookmarks listed in the bookmarks panel. Pair with `useBookmarks`. @defaultValue `[]` */
  bookmarks?: readonly Bookmark[];
  /**
   * Show a header button opening the whole-book search panel, which searches
   * every chapter of the book and opens the hit the user picks, marking it with
   * `--mejiro-search-bg` until the next move. Draws the header even without a
   * `title` or `logo`. @defaultValue false
   */
  showSearch?: boolean;
  /**
   * Show a header button opening the list of highlights and notes in
   * `annotations`; only annotations with an `id` are listed. Draws the header
   * even without a `title` or `logo`. Named `…List` because `annotations`
   * already names the highlights being drawn. @defaultValue false
   */
  showAnnotationList?: boolean;
  /**
   * Let the reader select text in `paginated` mode: a touch or pen held still
   * on the page, or a mouse press, starts a selection whose menu offers
   * highlight, note, copy, search (with `showSearch`) and `selectionActions`.
   * A press that moves first still turns the page. Tapping a highlight that has
   * an `id` opens its menu when an `annotation-update` or `annotation-remove`
   * listener is given. @defaultValue false
   */
  enableSelection?: boolean;
  /**
   * Host-defined items appended to the selection menu, reported through
   * `selection-action`. Items reusing a built-in id or an earlier id are dropped.
   * @defaultValue []
   */
  selectionActions?: readonly SelectionMenuItem[];
  /**
   * Highlight colors offered in the selection and highlight menus; the first is
   * used when no swatch is picked. An empty array means the defaults.
   * @defaultValue `DEFAULT_HIGHLIGHT_COLORS`
   */
  highlightColors?: readonly string[];
  /**
   * Show read-aloud buttons (start, pause, stop) in a bar under the pages.
   * Reading starts at the top of the page on screen, marks the sentence being
   * spoken with `--mejiro-speech-bg`, follows it across pages and continues
   * into the next chapter. Where the browser cannot speak, the start button is
   * disabled. @defaultValue false
   */
  showReadAloud?: boolean;
}

/** {@link MejiroReader} showing a book the host has already parsed. */
export interface MejiroReaderParsedProps extends MejiroReaderCommonProps {
  /** The parsed book, or `null` while the host has none. Wins over `epubUrl`. */
  epub: EpubBook | null;
  /** Not combined with `epub`; when both are given, `epub` wins. */
  epubUrl?: never;
  /** Not combined with `epub`. */
  manuscript?: never;
  /** Only read with `manuscript`. */
  dialect?: never;
}

/** {@link MejiroReader} fetching and parsing a book from a URL. */
export interface MejiroReaderUrlProps extends MejiroReaderCommonProps {
  /** URL fetched and parsed once mounted, and again whenever it changes. */
  epubUrl: string;
  /** Not combined with `epubUrl`. */
  epub?: never;
  /** Not combined with `epubUrl`. */
  manuscript?: never;
  /** Only read with `manuscript`. */
  dialect?: never;
}

/** {@link MejiroReader} waiting for the user to pick a book (`enableDropZone`). */
export interface MejiroReaderPickerProps extends MejiroReaderCommonProps {
  /** No book source: the user opens one. */
  epub?: never;
  /** No book source: the user opens one. */
  epubUrl?: never;
  /** No book source: the user opens one. */
  manuscript?: never;
  /** Only read with `manuscript`. */
  dialect?: never;
}

/** {@link MejiroReader} rendering manuscript chapters without an EPUB round-trip. */
export interface MejiroReaderManuscriptProps extends MejiroReaderCommonProps {
  /** Chapters whose bodies are parsed as manuscript notation. */
  manuscript: readonly ManuscriptChapter[];
  /** Manuscript notation dialect. @defaultValue 'mejiro' */
  dialect?: ManuscriptDialect;
  /** Not combined with `manuscript`. */
  epub?: never;
  /** Not combined with `manuscript`. */
  epubUrl?: never;
}

/**
 * Full-page EPUB reader component. Composes the rest of the
 * `@libraz/mejiro-vue` building blocks into a working reader.
 *
 * The shortest call shows the book with a page indicator and a settings panel;
 * the header appears once a `title` or a `header` / `logo` slot is given, and
 * arrow keys turn pages while the reader has focus. Bind the position with
 * `v-model:chapter-index`, `v-model:spread-index` or `v-model:anchor`; see
 * {@link MejiroReaderCommonProps} for when each is controlled.
 *
 * Until the client layout is ready the `fallback` slot is shown — for
 * example the static HTML `renderEpubStatic` produced on the server:
 *
 * ```vue
 * <MejiroReader :epub="epub">
 *   <template #fallback><div v-html="staticHtml" /></template>
 * </MejiroReader>
 * ```
 *
 * Imperative navigation is available via `ref` (see
 * {@link MejiroReaderHandle}):
 *
 * ```vue
 * <script setup lang="ts">
 * import { ref } from 'vue';
 * import type { MejiroReaderHandle } from '@libraz/mejiro-vue';
 * const reader = ref<MejiroReaderHandle | null>(null);
 * // reader.value?.goToSpread(12);
 * </script>
 * <template>
 *   <MejiroReader ref="reader" epub-url="/book.epub" />
 * </template>
 * ```
 */
export const MejiroReader = defineComponent({
  name: 'MejiroReader',
  props: {
    /** Book options; omitted fields fall back to `DEFAULT_BOOK_OPTIONS`. */
    options: {
      type: Object as PropType<Partial<BookOptions>>,
      default: () => ({}),
    },
    /** Page-geometry overrides forwarded to `MejiroBook.fitPageSize`. */
    pageGeometry: {
      type: Object as PropType<FitPageSizeOptions>,
      default: undefined,
    },
    /** Font choices displayed in the settings panel. */
    fonts: { type: Array as PropType<readonly FontChoice[]>, default: undefined },
    /** Pre-parsed EPUB to display. Wins over `manuscript` and `epubUrl`. */
    epub: { type: Object as PropType<EpubBook | null>, default: undefined },
    /** URL fetched and parsed once mounted, and again whenever it changes. */
    epubUrl: { type: String, default: undefined },
    /** Manuscript chapters rendered without an EPUB round-trip. */
    manuscript: {
      type: Array as PropType<readonly ManuscriptChapter[]>,
      default: undefined,
    },
    /** Manuscript notation dialect, read with `manuscript`. @defaultValue 'mejiro' */
    dialect: { type: String as PropType<ManuscriptDialect>, default: undefined },
    /** Chapter shown; controlled while `update:chapterIndex` is listened to. */
    chapterIndex: { type: Number, default: undefined },
    /** Layout spread shown; controlled while `update:spreadIndex` is listened to. */
    spreadIndex: { type: Number, default: undefined },
    /** Reading position shown; controlled while `update:anchor` is listened to. */
    anchor: { type: Object as PropType<ReadingAnchor | null>, default: undefined },
    /** Visual theme preset, or `{ name, override }`. @defaultValue 'light' */
    theme: {
      type: [String, Object] as PropType<MejiroTheme>,
      default: 'light',
    },
    /** Reading-flow mode. @defaultValue 'paginated' */
    mode: {
      type: String as PropType<MejiroReaderMode>,
      default: 'paginated',
    },
    /** Two pages, one page, or one page on a portrait surface. @defaultValue 'double' */
    spreadMode: {
      type: String as PropType<MejiroSpreadMode>,
      default: 'double',
    },
    /** How the reader sizes itself in its container. @defaultValue 'fill' */
    fit: {
      type: String as PropType<MejiroReaderFit>,
      default: 'fill',
    },
    /** Toggle the chrome by tapping the spread center. @defaultValue true */
    enableSurfaceTap: { type: Boolean, default: true },
    /**
     * Give a phone-sized viewport wholly to the page: the header and settings
     * panel float over the page instead of taking room above it, and start
     * hidden; a tap on the center of the spread shows them. Larger viewports
     * are unaffected. Ignored without
     * {@link MejiroReaderProps.enableSurfaceTap}, since nothing could then bring
     * the chrome back. @defaultValue false
     */
    immersive: { type: Boolean, default: false },
    /** Built-in locale for UI strings; defaults to the nearest provider's, else `'en'`. */
    locale: { type: String as PropType<MejiroLocale>, default: undefined },
    /** Extra options merged into the EPUB `fetch` call in URL mode. */
    fetchOptions: { type: Object as PropType<RequestInit>, default: undefined },
    /** Resource limits applied while parsing an EPUB the reader loads itself. */
    limits: { type: Object as PropType<Partial<EpubParseLimits>>, default: undefined },
    /** Custom EPUB loader used in place of the global `fetch`; overrides `fetchOptions`. */
    fetchEpub: {
      type: Function as PropType<(url: string, options: FetchEpubOptions) => Promise<BinaryInput>>,
      default: undefined,
    },
    /** Partial override of the message catalog, merged over the one `locale` selects. */
    messages: { type: Object as PropType<Partial<MejiroMessages>>, default: undefined },
    /** Header title; the header is drawn only when this or a `header` / `logo` slot is given. */
    title: { type: String, default: undefined },
    /** Header subtitle. @defaultValue `messages.logoSubtitle` */
    subtitle: { type: String, default: undefined },
    /** Offer the open-file button and drop zone while no book is shown. @defaultValue false */
    enableDropZone: { type: Boolean, default: false },
    /** Where the chapter navigation goes; `'none'` removes it. @defaultValue 'select' */
    chapterNavMode: {
      type: String as PropType<MejiroChapterNavMode>,
      default: 'select',
    },
    /** Show the settings panel and its header toggle. @defaultValue true */
    showSettings: { type: Boolean, default: true },
    /** Show the header button that adds an image overlay. @defaultValue false */
    showImageOverlayButton: { type: Boolean, default: false },
    /** Show the layout statistics in the header. @defaultValue false */
    showStats: { type: Boolean, default: false },
    /** Turn pages with ArrowLeft / ArrowRight while the reader has focus. @defaultValue true */
    enableKeyboard: { type: Boolean, default: true },
    /** Show the "n / count" indicator below the book. @defaultValue true */
    showPageIndicator: { type: Boolean, default: true },
    /** Which page of a spread prints its page number. @defaultValue 'both' */
    pageNumbers: { type: String as PropType<PageNumberDisplay>, default: 'both' },
    /**
     * Annotations drawn as highlights over the text; those of other chapters
     * are skipped. One without an `id` is drawn but cannot be tapped and is
     * not listed.
     */
    annotations: {
      type: Array as PropType<readonly ReaderAnnotation[]>,
      default: undefined,
    },
    /**
     * Reader preferences: page-turn effect, auto-turn interval, paper and ink
     * colors, paper texture. Without an `update:preferences` listener it is read
     * once, at mount, as the initial value; with one (`v-model:preferences`) it
     * is controlled. The built-in settings panel edits them. The `curl`,
     * `slide` and `none` effects apply in `paginated` mode; under
     * `prefers-reduced-motion: reduce`, `curl` and `slide` turn without motion.
     * Type settings are `options`; page padding is `pageGeometry`.
     * @defaultValue `{}`
     */
    preferences: {
      type: Object as PropType<MejiroReaderPreferences>,
      default: undefined,
    },
    /**
     * Width and actions of the left, right and center tap zones of the page.
     * Omitted fields follow the book's page progression: the left zone turns to
     * the next page in a right-to-left book, the center toggles the chrome.
     */
    tapZones: { type: Object as PropType<MejiroTapZones>, default: undefined },
    /**
     * Items printed in the header and footer margins of each page (book title,
     * chapter title, page number, pages left, percent read, clock). A declared
     * header replaces the default running head; without it the default running
     * head is drawn.
     */
    pageFurniture: { type: Object as PropType<MejiroPageFurniture>, default: undefined },
    /**
     * Show a reading-position slider over the whole book in a bar under the
     * pages. Releasing it opens the chosen position. @defaultValue false
     */
    showPageSlider: { type: Boolean, default: false },
    /**
     * Let page turns cross chapters: a next turn on the last page opens the next
     * chapter at its start, a previous turn on the first page opens the previous
     * chapter at its end. Without it a turn stops at the chapter edge.
     * @defaultValue false
     */
    enableChapterAdvance: { type: Boolean, default: false },
    /**
     * Show a header button that opens the bookmarks panel: the listed
     * `bookmarks`, and a button that bookmarks the current page when
     * `bookmark-add` has a listener. Draws the header even without a `title` or
     * `logo`. @defaultValue false
     */
    showBookmarks: { type: Boolean, default: false },
    /** Bookmarks listed in the bookmarks panel. Pair with `useBookmarks`. @defaultValue `[]` */
    bookmarks: { type: Array as PropType<readonly Bookmark[]>, default: () => [] },
    /**
     * Show a header button opening the whole-book search panel, which searches
     * every chapter of the book and opens the hit the user picks, marking it with
     * `--mejiro-search-bg` until the next move. Draws the header even without a
     * `title` or `logo`. @defaultValue false
     */
    showSearch: { type: Boolean, default: false },
    /**
     * Show the highlights-and-notes button and panel; only annotations with an
     * `id` are listed. Draws the header even without a `title` or `logo`.
     * Named `…List` because `annotations` already names the highlights being
     * drawn. @defaultValue false
     */
    showAnnotationList: { type: Boolean, default: false },
    /**
     * Let the reader select text in `paginated` mode: a touch or pen held still
     * on the page, or a mouse press, starts a selection whose menu offers
     * highlight, note, copy, search (with `showSearch`) and `selectionActions`.
     * A press that moves first still turns the page. Tapping a highlight that has an `id`
     * opens its menu when an `annotation-update` or `annotation-remove`
     * listener is given. @defaultValue false
     */
    enableSelection: { type: Boolean, default: false },
    /**
     * Host-defined items appended to the selection menu, reported through
     * `selection-action`. Items reusing a built-in id or an earlier id are dropped.
     * @defaultValue []
     */
    selectionActions: {
      type: Array as PropType<readonly SelectionMenuItem[]>,
      default: () => [],
    },
    /**
     * Highlight colors offered in the selection and highlight menus; the first
     * is used when no swatch is picked. An empty array means the defaults.
     * @defaultValue `DEFAULT_HIGHLIGHT_COLORS`
     */
    highlightColors: { type: Array as PropType<readonly string[]>, default: undefined },
    /**
     * Show read-aloud buttons (start, pause, stop) in a bar under the pages.
     * Reading starts at the top of the page on screen, marks the sentence being
     * spoken with `--mejiro-speech-bg`, follows it across pages and continues
     * into the next chapter. Where the browser cannot speak, the start button is
     * disabled. @defaultValue false
     */
    showReadAloud: { type: Boolean, default: false },
  },
  emits: {
    /** A book was shown: loaded, supplied through `epub`, or synthesized from `manuscript`. */
    load: (_epub: EpubBook) => true,
    /**
     * Loading, laying out or applying options failed. Also emitted with a
     * `MejiroError` when the copy action fails (`environment-unsupported`
     * without the Clipboard API, `clipboard-failed` when the write is refused)
     * and when read aloud fails (`environment-unsupported` without speech
     * synthesis, `speech-failed`). Without a listener these failures are
     * dropped.
     */
    error: (_error: Error) => true,
    /** The chapter changed, or would have under a controlled `chapterIndex`. */
    'update:chapterIndex': (_chapterIndex: number) => true,
    /** The layout spread changed, or would have under a controlled `spreadIndex`. */
    'update:spreadIndex': (_spreadIndex: number) => true,
    /** The first page on screen changed, or would have under a controlled `anchor`. */
    'update:anchor': (_anchor: ReadingAnchor) => true,
    /** The reader left a position after showing it for `dwellMs` milliseconds. */
    'page-read': (_anchor: ReadingAnchor, _dwellMs: number) => true,
    /** The reader reached the last position of a chapter. */
    'chapter-finished': (_chapterIndex: number) => true,
    /** The preferences changed, or would have under a controlled `preferences`. */
    'update:preferences': (_preferences: MejiroReaderPreferences) => true,
    /** The settings panel edited a margin; carries the page geometry with the edit applied. */
    'update:pageGeometry': (_pageGeometry: FitPageSizeOptions) => true,
    /** The add button of the bookmarks panel was chosen; carries the page on screen. */
    'bookmark-add': (_input: BookmarkInput) => true,
    /** A bookmark was removed from the panel; its remove button renders only with a listener. */
    'bookmark-remove': (_id: string) => true,
    /** A host-defined selection menu item was chosen; carries its id and the selection. */
    'selection-action': (_id: string, _selection: ReaderSelection) => true,
    /** A highlight was made from the selection; the highlight and note items need a listener. */
    'annotation-add': (_input: AnnotationInput) => true,
    /** The color or note of a tapped highlight was changed; its menu items need a listener. */
    'annotation-update': (_id: string, _patch: AnnotationPatch) => true,
    /** A highlight was deleted from its menu or the list; the delete controls need a listener. */
    'annotation-remove': (_id: string) => true,
  },
  slots: Object as SlotsType<{
    /** Replaces the built-in settings controls; the panel chrome stays. */
    settings?: (slot: MejiroReaderSettingsSlot) => VNode[];
    /** Replaces the whole header. */
    header?: () => VNode[];
    /** Replaces the logo in the header. */
    logo?: () => VNode[];
    /** Replaces the file drop zone; `load` opens a picked file. */
    dropZone?: (slot: MejiroReaderDropZoneSlot) => VNode[];
    /** Shown while the layout is not ready. */
    fallback?: () => VNode[];
    /** Replaces the loading message. */
    loading?: () => VNode[];
  }>,
  setup(props, { emit, slots, expose }) {
    const instance = getCurrentInstance();
    const rootEl = ref<HTMLElement | null>(null);
    const surfaceEl = ref<HTMLElement | null>(null);
    const settingsOpen = ref(false);
    const chromeHidden = ref(false);
    const autoSingle = ref(false);
    // Page a user scroll settled on, scoped to the layout it was reported against.
    const userScroll = shallowRef<{ layout: ChapterLayout; page: number } | null>(null);

    /**
     * A position pair is controlled while the parent listens to its `update:`
     * event. Declared emits are stripped from `attrs`, so the raw vnode props
     * are the only place the listener is observable.
     */
    function listens(event: string): boolean {
      const vnodeProps = instance?.vnode.props as Record<string, unknown> | null | undefined;
      if (!vnodeProps) return false;
      const kebab = event.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
      return vnodeProps[`onUpdate:${event}`] != null || vnodeProps[`onUpdate:${kebab}`] != null;
    }
    const chapterControlled = (): boolean => listens('chapterIndex');
    const spreadControlled = (): boolean => listens('spreadIndex');
    const anchorControlled = (): boolean => listens('anchor');
    const preferencesControlled = (): boolean => listens('preferences');
    const geometryControlled = (): boolean => listens('pageGeometry');

    /** Whether the parent listens to the kebab-case `event`; read off the vnode for the same reason. */
    function hasListener(event: string): boolean {
      return hasVnodeListener(instance, event);
    }

    // Uncontrolled preferences are read from the prop once, at mount.
    const preferencesState = shallowRef<MejiroReaderPreferences>(props.preferences ?? {});
    const preferences = computed<MejiroReaderPreferences>(() =>
      preferencesControlled() ? (props.preferences ?? {}) : preferencesState.value,
    );
    function setPreferences(next: MejiroReaderPreferences): void {
      if (!preferencesControlled()) preferencesState.value = next;
      emit('update:preferences', next);
    }
    function updatePreferences(patch: Partial<MejiroReaderPreferences>): void {
      setPreferences({ ...preferences.value, ...patch });
    }

    // Margins edited in the settings panel, laid over `pageGeometry` unless the host owns it.
    const paddingEdits = shallowRef<Partial<PagePadding>>({});
    const effectiveGeometry = computed<FitPageSizeOptions | undefined>(() => {
      const edits = paddingEdits.value;
      if (geometryControlled() || Object.keys(edits).length === 0) return props.pageGeometry;
      return { ...props.pageGeometry, ...edits };
    });
    function updatePagePadding(patch: Partial<PagePadding>): void {
      if (geometryControlled()) {
        emit('update:pageGeometry', { ...props.pageGeometry, ...patch });
        return;
      }
      paddingEdits.value = { ...paddingEdits.value, ...patch };
      emit('update:pageGeometry', { ...props.pageGeometry, ...paddingEdits.value });
    }

    const chapterProp = computed(() => positionValue(props.chapterIndex));
    const spreadProp = computed(() => positionValue(props.spreadIndex));
    const anchorProp = computed<ReadingAnchor | null>(() => props.anchor ?? null);

    function toggleSettings(): void {
      settingsOpen.value = !settingsOpen.value;
    }

    let resizeObserver: ResizeObserver | null = null;
    function updateAutoSingle(): void {
      const surface = surfaceEl.value;
      if (!surface) return;
      const rect = surface.getBoundingClientRect();
      // A `fit="width"` surface derives its height from the current mode, so
      // its width is judged against the viewport height the host supplies.
      autoSingle.value = rect.width < (props.fit === 'width' ? window.innerHeight : rect.height);
    }

    function stopAutoSingleObserver(): void {
      resizeObserver?.disconnect();
      resizeObserver = null;
      window.removeEventListener('resize', updateAutoSingle);
    }
    function startAutoSingleObserver(): void {
      stopAutoSingleObserver();
      if (props.spreadMode !== 'auto') return;
      updateAutoSingle();
      window.addEventListener('resize', updateAutoSingle);
      if (typeof ResizeObserver === 'undefined') return;
      const surface = surfaceEl.value;
      if (!surface) return;
      resizeObserver = new ResizeObserver(updateAutoSingle);
      resizeObserver.observe(surface);
    }
    onMounted(() => startAutoSingleObserver());

    const floatingChrome = computed(() => props.immersive && props.enableSurfaceTap);
    onMounted(() => {
      if (floatingChrome.value && compactViewport()) {
        chromeHidden.value = true;
      }
    });
    onBeforeUnmount(() => {
      stopAutoSingleObserver();
    });
    watch(
      () => props.spreadMode,
      (next) => {
        if (next === 'auto') startAutoSingleObserver();
        else stopAutoSingleObserver();
      },
    );
    watch(
      () => props.fit,
      () => {
        if (props.spreadMode === 'auto') updateAutoSingle();
      },
    );
    const resolvedSpreadMode = computed<ResolvedSpreadMode>(() =>
      props.spreadMode === 'single' || (props.spreadMode === 'auto' && autoSingle.value)
        ? 'single'
        : 'double',
    );
    const effectiveSingle = computed(() => resolvedSpreadMode.value === 'single');

    // Page geometry forwarded to `fitPageSize`. In `fit="width"` mode the
    // surface self-sizes its height from its width via `aspect-ratio`, and the
    // book must exactly fill it, so the fill-mode safety rails (reserved
    // offsets, the height cap and the size floors) default off there. The host
    // can still override any field via `pageGeometry`.
    const resolvedGeometry = computed<FitPageSizeOptions | undefined>(() => {
      // A single-page reader derives its page width from the full container
      // width instead of halving it for a two-page spread.
      const columns: 1 | 2 = effectiveSingle.value ? 1 : 2;
      const geometry = effectiveGeometry.value ?? {};
      if (props.fit !== 'width') return mergeDefined<FitPageSizeOptions>({ columns }, geometry);
      return mergeDefined<FitPageSizeOptions>(
        {
          columns,
          gutterOffset: 0,
          headerOffset: 0,
          maxHeight: Number.POSITIVE_INFINITY,
          minWidth: 0,
          minHeight: 0,
        },
        geometry,
      );
    });

    // The spread aspect (width / height) used to self-size the surface in
    // `fit="width"` mode, as a CSS `aspect-ratio` value so the browser derives
    // the surface height from its width with no JS measurement feedback loop.
    const surfaceAspect = computed(() => {
      const columns = effectiveSingle.value ? 1 : 2;
      const aspect = resolvedGeometry.value?.aspect ?? DEFAULT_PAGE_GEOMETRY.aspect;
      return `${columns} / ${aspect}`;
    });
    const inheritedMessages = useI18n();
    const resolvedMessages = computed(() => {
      if (props.locale == null && props.messages == null) return inheritedMessages.value;
      const base =
        props.locale != null ? resolveMessages(props.locale, undefined) : inheritedMessages.value;
      return props.messages ? mergeDefined(base, props.messages) : base;
    });

    const pageIndicator = (): VNode =>
      h(MejiroPageIndicator, {
        index: spreadCtx.index.value,
        count: spreadCtx.count.value,
      });

    // Fill any omitted option from the defaults so a host can pass just the
    // fields it cares about. Shallow by design — a supplied nested map (e.g.
    // `headingStyles`) replaces, not merges.
    const resolvedOptions = computed<BookOptions>(() =>
      mergeDefined<BookOptions>(DEFAULT_BOOK_OPTIONS, props.options ?? {}),
    );
    // The book follows the `options` prop only when its *value* changes: a
    // parent re-render that hands over a new but equal object must not roll
    // back runtime changes made through `updateOptions` or the settings panel.
    const bookOptionsSource = shallowRef<BookOptions>(resolvedOptions.value);
    watch(
      () => JSON.stringify(resolvedOptions.value),
      () => {
        bookOptionsSource.value = resolvedOptions.value;
      },
    );
    // Option changes are coalesced before they reach the book: the settings
    // panel emits one per keystroke / slider step, and every metric change
    // costs a font load plus a full re-measurement. Failures are emitted as
    // `error` instead of an unhandled rejection.
    const {
      book,
      options,
      updateOptions: applyBookOptions,
    } = useMejiroBook(bookOptionsSource, {
      debounceMs: OPTIONS_DEBOUNCE_MS,
      onError: (err) => emit('error', err),
    });
    // Settles with the latest application (never rejects: failures are emitted).
    let lastApply: Promise<void> = Promise.resolve();
    function updateOptions(patch: BookOptionsPatch): Promise<void> {
      lastApply = applyBookOptions(patch);
      return lastApply;
    }

    // Keyed on content, not array identity: a host re-render may hand over a
    // fresh `manuscript` array with the same chapters.
    const manuscriptSourceKey = computed(() => manuscriptKey(props.manuscript));
    const synthesizedEpub = computed<EpubBook | null>(() => {
      const key = manuscriptSourceKey.value;
      if (key === undefined) return null;
      const chapters = JSON.parse(key) as ManuscriptChapter[];
      return manuscriptToEpubBook(chapters, { dialect: props.dialect });
    });

    const epub = useEpub({
      // `epub` / `manuscript` take precedence: skip the URL fetch when a parsed
      // book (or a synthesized manuscript book) is supplied.
      url: () =>
        props.epub !== undefined || props.manuscript !== undefined ? undefined : props.epubUrl,
      get fetchOptions() {
        return props.fetchOptions;
      },
      get limits() {
        return props.limits;
      },
      get fetchEpub() {
        return props.fetchEpub;
      },
      onLoad: (loaded) => {
        imageCtx.clearOverlays();
        emit('load', loaded);
      },
    });
    watch(
      epub.error,
      (next) => {
        if (next) emit('error', next);
      },
      { flush: 'sync' },
    );

    // Book identity: changes on a swap, not on a manuscript content edit.
    const bookKey = computed<unknown>(() =>
      props.manuscript !== undefined ? MANUSCRIPT_SOURCE : bookIdentity(epub.epub.value),
    );

    // ── Chapter ──
    // The chapter the reader keeps itself; the starting value prefers the anchor.
    const chapterState = ref(positionValue(props.anchor?.chapterIndex) ?? chapterProp.value ?? 0);
    // A chapter value only counts for the book it was set on, so a swap reads
    // as chapter 0 in the same step the new book is published: one layout, for it.
    const chapterBook = shallowRef<unknown>(FIRST_SHOWN);
    watch(
      bookKey,
      (key) => {
        if (chapterBook.value === FIRST_SHOWN && key != null) chapterBook.value = key;
      },
      { immediate: true, flush: 'sync' },
    );
    const activeChapter = computed(() => {
      const anchor = anchorProp.value;
      if (anchor && anchorControlled()) {
        return clampChapter(positionValue(anchor.chapterIndex) ?? 0, epub.epub.value);
      }
      const value = !anchor && chapterControlled() ? (chapterProp.value ?? 0) : chapterState.value;
      const owns = chapterBook.value === FIRST_SHOWN || chapterBook.value === bookKey.value;
      return clampChapter(owns ? value : 0, epub.epub.value);
    });
    // A new chapter value moves the reader there and binds it to the book shown.
    watch(
      chapterProp,
      (next) => {
        if (next === undefined || anchorProp.value) return;
        chapterState.value = next;
        if (bookKey.value != null) chapterBook.value = bookKey.value;
      },
      { flush: 'sync' },
    );
    // The reset on a book swap is a chapter change the host has not been told about yet.
    watch([bookKey, activeChapter], ([nextBook, next], [prevBook, prev]) => {
      if (nextBook !== prevBook && next !== prev) emit('update:chapterIndex', next);
    });
    // A controlled source owns the book, so the reader offers no file of its own.
    const filePicker = computed(
      () => props.enableDropZone && props.epub === undefined && props.manuscript === undefined,
    );

    // Bridge between the layout and spread composables: a reflow re-layout
    // produces a new layout object (which resets the navigation index to 0), so
    // capture the reading anchor beforehand and restore it afterwards — unless
    // the host controls the position, which the landing step re-applies.
    const positionBridge = {
      capture(layout: ChapterLayout): InChapterAnchor | null {
        if (hostTarget() !== null) return null;
        if (visibleAnchor?.layout === layout) return visibleAnchor.anchor;
        // Same anchor resolution as `getAnchor`: skips image-blocked pages and
        // handles single mode.
        return spreadCtx.anchorAt(spreadCtx.index.value);
      },
      restore(layout: ChapterLayout, anchor: InChapterAnchor): void {
        const loc = layout.locateAnchor(anchor);
        spreadCtx.goTo(loc ? spreadCtx.indexOfPage(loc.pageIndex) : 0, { animate: false });
        // A capture that runs before the restored index settles must see this anchor.
        visibleAnchor = { layout, anchor };
      },
    };

    // An edit outside the shown chapter keeps the layout source as it was.
    let layoutMemo: ReturnType<typeof resolveLayoutEpub> | null = null;
    const layoutEpub = computed(() => {
      layoutMemo = resolveLayoutEpub(
        layoutMemo,
        epub.epub.value,
        bookKey.value,
        activeChapter.value,
      );
      return layoutMemo.epub;
    });
    const layoutCtx = useChapterLayout(book, {
      epub: layoutEpub,
      chapterIndex: activeChapter,
      surface: surfaceEl,
      pageGeometry: () => resolvedGeometry.value,
      capturePosition: (layout) => positionBridge.capture(layout),
      restorePosition: (layout, anchor) => positionBridge.restore(layout, anchor),
      onError: (err) => emit('error', err),
    });

    // Re-flow when the resolved page geometry changes at runtime (covers both
    // host `pageGeometry` edits and `fit`-driven offset changes). Keyed on the
    // value: an inline geometry literal is a new object on every parent render.
    watch(
      () => JSON.stringify(resolvedGeometry.value ?? null),
      () => void layoutCtx.recompute({ blank: false }),
    );

    // Re-flow when metric-affecting options change at runtime: an option change
    // does not otherwise re-run layout. Debounced so dragging a continuous
    // control coalesces into a single re-flow; the pending option change is
    // awaited first so the re-layout sees the metrics it will be measured with.
    let optionsReflowTimer: ReturnType<typeof setTimeout> | null = null;
    watch(
      () => reflowOptionsKey(options.value),
      () => {
        if (optionsReflowTimer) clearTimeout(optionsReflowTimer);
        optionsReflowTimer = setTimeout(() => {
          optionsReflowTimer = null;
          void (async () => {
            try {
              await lastApply;
              await layoutCtx.recompute({ blank: false });
            } catch (err) {
              emit('error', toError(err));
            }
          })();
        }, OPTIONS_DEBOUNCE_MS);
      },
    );
    onBeforeUnmount(() => {
      if (optionsReflowTimer) clearTimeout(optionsReflowTimer);
    });

    // Layout spread and anchor last reported to the host; nothing is reported
    // for the position the reader settles on when it mounts.
    let reportedSpread: number | null = null;
    let reportedAnchor: ReadingAnchor | null = anchorProp.value;

    /** Whether `anchor` lies on the navigation position on screen. */
    function anchorOnScreen(anchor: ReadingAnchor | null): boolean {
      const layout = chapterLayout.value;
      if (!(anchor && layout) || anchor.chapterIndex !== activeChapter.value) return false;
      const loc = layout.locateAnchor(anchor);
      return loc != null && spreadCtx.indexOfPage(loc.pageIndex) === spreadCtx.index.value;
    }

    /** Reports the anchor of `chapterIndex` at `anchor` unless it is the one last reported. */
    function reportAnchor(anchor: ReadingAnchor): void {
      const last = reportedAnchor;
      if (
        last &&
        last.chapterIndex === anchor.chapterIndex &&
        last.paragraphIndex === anchor.paragraphIndex &&
        last.charIndex === anchor.charIndex
      ) {
        return;
      }
      reportedAnchor = anchor;
      emit('update:anchor', anchor);
    }

    /** Reports a committed navigation move: the layout spread and the first page now shown. */
    function reportNavigation(): void {
      if (reportedSpread === null) return;
      // A chapter or book change blanks the layout, which is the new start at spread 0.
      const spreadIndex = spreadCtx.spreadIndex.value;
      if (spreadIndex !== reportedSpread) {
        reportedSpread = spreadIndex;
        emit('update:spreadIndex', spreadIndex);
      }
      if (!chapterLayout.value || anchorOnScreen(reportedAnchor)) return;
      const here = spreadCtx.anchorAt(spreadCtx.index.value);
      if (here) reportAnchor({ chapterIndex: activeChapter.value, ...here });
    }

    const spreadCtx = useSpread(layoutCtx.layout, {
      // The reader binds the arrow keys on its own root element.
      enableKeyboard: false,
      spreadMode: resolvedSpreadMode,
      onIndexChange: () => reportNavigation(),
    });

    /** Layout spread a spread value names, clamped to the layout's spreads. */
    function clampSpread(spreadIndex: number): number {
      return Math.max(0, Math.min(spreadCtx.spreadCount.value - 1, spreadIndex));
    }

    /** Navigation index showing the first page of layout spread `spreadIndex`. */
    function indexOfSpread(spreadIndex: number): number {
      return spreadCtx.indexOfPage(clampSpread(spreadIndex) * 2);
    }

    // Owner of the spread value: the book and chapter it was set for. A value
    // set for another chapter is not re-applied after a chapter or book change.
    let spreadOwner: { book: unknown; chapterIndex: number } | typeof FIRST_SHOWN = FIRST_SHOWN;
    const ownsSpread = (): boolean =>
      spreadOwner !== FIRST_SHOWN &&
      spreadOwner.book === bookKey.value &&
      spreadOwner.chapterIndex === activeChapter.value;

    /**
     * Where the host keeps the reader: a navigation index that must stay on
     * screen, a layout spread, or `null` when no controlled position applies
     * (the reader then moves on its own).
     */
    function hostTarget(): { index: number } | { spreadIndex: number } | null {
      const anchor = anchorProp.value;
      if (anchor) {
        if (!anchorControlled()) return null;
        const layout = chapterLayout.value;
        if (!layout) return null;
        const loc = layout.locateAnchor(anchor);
        return loc ? { index: spreadCtx.indexOfPage(loc.pageIndex) } : null;
      }
      const value = spreadProp.value;
      if (!(spreadControlled() && ownsSpread())) return null;
      return { spreadIndex: value ?? 0 };
    }

    /** Whether the reader is where the host keeps it. */
    function atHostTarget(): boolean {
      const target = hostTarget();
      if (!target || spreadCtx.count.value === 0) return true;
      if ('index' in target) return spreadCtx.index.value === target.index;
      return spreadCtx.spreadIndex.value === clampSpread(target.spreadIndex);
    }

    /** Moves the reader to where the host keeps it, without a turn animation. */
    function enforceHostTarget(): void {
      if (atHostTarget()) return;
      const target = hostTarget();
      if (!target) return;
      reportedAnchor = anchorProp.value;
      spreadCtx.goTo('index' in target ? target.index : indexOfSpread(target.spreadIndex), {
        animate: false,
      });
    }

    // Anchor at the start of the position on screen, taken when it settled: an
    // option change re-paginates the live layout in place before the reflow
    // captures from it, so reading the layout at capture time drifts. A
    // single/double flip keeps the anchor of the page that was on screen.
    let visibleAnchor: { layout: ChapterLayout; anchor: InChapterAnchor | null } | null = null;
    watch(
      [() => layoutCtx.layout.value, () => spreadCtx.index.value, effectiveSingle],
      ([layout, index, single], previous) => {
        const flipped = previous != null && previous[2] !== single;
        if (flipped && layout && visibleAnchor?.layout === layout) return;
        visibleAnchor = layout ? { layout, anchor: spreadCtx.anchorAt(index) } : null;
      },
      { immediate: true },
    );

    const imageCtx = useImageOverlay(layoutCtx.layout, {
      spreadIndex: spreadCtx.spreadIndex,
      defaultX: IMAGE_DEFAULT_X,
      onReflow: () => spreadCtx.refresh(),
    });

    const annotationRects = computed<SelectionRect[]>(() => {
      const layout = layoutCtx.layout.value;
      // The layout reflows in place when images change, so the image state keys this too.
      void imageCtx.currentImages.value;
      const list = props.annotations;
      if (!(list && layout)) return [];
      const result: SelectionRect[] = [];
      for (const annotation of list) {
        if (annotation.chapterIndex !== activeChapter.value) continue;
        const rects = layout.selectionRects({
          start: annotation.start,
          end: annotation.end,
        });
        // Carry the annotation's color onto every rectangle it produced — the
        // selection layer paints each rectangle from its own `color`. The id makes it tappable.
        const id = annotation.id !== undefined ? { id: annotation.id } : {};
        for (const rect of rects) result.push({ ...rect, color: annotation.color, ...id });
      }
      return result;
    });

    // Manuscript source: re-synthesize the EpubBook whenever `manuscript` /
    // `dialect` changes and feed it into the useEpub state. The chapter is
    // *not* reset on content edits.
    watch(
      () => synthesizedEpub.value,
      (next) => {
        if (props.manuscript === undefined || props.epub !== undefined) return;
        epub.setEpub(next);
      },
      { immediate: true },
    );

    // Switching away from manuscript source clears the synthesized book so the
    // EPUB / URL path can take over without lingering manuscript data.
    watch(
      () => props.manuscript,
      (next, prev) => {
        if (next === undefined && prev !== undefined && props.epub === undefined) {
          epub.setEpub(null);
        }
      },
    );

    // Keep the internal EPUB ref in sync with the `epub` prop. Switching books
    // invalidates the overlay state and the font-width cache — both grow
    // per-book, and the cache is keyed by font so old entries are not reusable
    // once the book changes.
    watch(
      () => props.epub,
      (next, prev) => {
        if (next === undefined) {
          if (prev !== undefined) epub.setEpub(null);
          return;
        }
        epub.setEpub(next);
      },
      { immediate: true },
    );
    watch(
      () => (props.epub ? bookIdentity(props.epub) : props.epub),
      (next, prev) => {
        if (next === prev) return;
        imageCtx.clearOverlays();
        book.clearCache();
        if (props.epub) emit('load', props.epub);
      },
      { immediate: true },
    );

    // Entering manuscript source is a book swap, as for a new `epub`; content
    // edits within it are not.
    watch(
      () => props.manuscript !== undefined && props.epub === undefined,
      (isManuscript) => {
        if (!isManuscript) return;
        imageCtx.clearOverlays();
        book.clearCache();
        if (synthesizedEpub.value) emit('load', synthesizedEpub.value);
      },
      { immediate: true },
    );

    // Images belong to the chapter they were placed on; another chapter starts bare.
    watch(activeChapter, () => imageCtx.clearOverlays());

    // A new spread value moves the reader there, turning the page like a
    // navigation request, and binds it to the chapter shown.
    watch(spreadProp, (next) => {
      if (next === undefined || anchorProp.value) return;
      spreadOwner = { book: bookKey.value, chapterIndex: activeChapter.value };
      if (!chapterLayout.value || spreadCtx.spreadIndex.value === clampSpread(next)) return;
      spreadCtx.goTo(indexOfSpread(next));
    });

    // A new anchor moves the reader there: through the chapter it names, then
    // straight to its page.
    watch(
      () => {
        const a = anchorProp.value;
        return a ? `${a.chapterIndex}:${a.paragraphIndex}:${a.charIndex}` : null;
      },
      (key) => {
        const anchor = anchorProp.value;
        reportedAnchor = anchor;
        if (!(key && anchor)) return;
        if (anchorControlled()) enforceHostTarget();
        else void anchorResolver.request(anchor, anchorTarget());
      },
    );

    // A host that declines a navigation keeps its prop where it was, so a
    // position that no longer matches it is snapped back without a turn.
    watch(
      () => spreadCtx.index.value,
      () => enforceHostTarget(),
    );

    function setChapter(index: number): void {
      const next = clampChapter(index, epub.epub.value);
      if (next === activeChapter.value) return;
      const anchor = anchorProp.value;
      if (!(anchor ? anchorControlled() : chapterControlled())) {
        chapterState.value = next;
        chapterBook.value = bookKey.value;
      }
      emit('update:chapterIndex', next);
      if (anchor && anchorControlled()) {
        reportAnchor({ chapterIndex: next, paragraphIndex: 0, charIndex: 0 });
      }
    }

    // ── Event bus + anchor handling ──
    type EventName = keyof MejiroReaderEventMap;
    const listeners = new Map<EventName, Set<(payload: never) => void>>();
    function emitReaderEvent<E extends EventName>(
      event: E,
      payload: Parameters<MejiroReaderEventMap[E]>[0],
    ): void {
      const set = listeners.get(event);
      if (!set) return;
      for (const cb of set) (cb as (value: typeof payload) => void)(payload);
    }

    // The layout only counts for the active chapter of the shown book once it
    // was built for them: after a chapter switch or a book swap the previous
    // layout survives until the re-layout replaces it. Recorded synchronously,
    // as each layout lands.
    const layoutOwner = shallowRef<{ chapterIndex: number; book: unknown } | null>(null);
    let initialPending = true;
    watch(
      () => layoutCtx.layout.value,
      (next) => {
        const owner = next ? { chapterIndex: activeChapter.value, book: bookKey.value } : null;
        layoutOwner.value = owner;
        if (!(next && owner)) return;
        if (initialPending) {
          initialPending = false;
          applyInitialPosition(next);
          spreadOwner = owner;
          reportedSpread = spreadCtx.spreadIndex.value;
          const here = spreadCtx.anchorAt(spreadCtx.index.value);
          reportedAnchor =
            anchorProp.value ?? (here ? { chapterIndex: owner.chapterIndex, ...here } : null);
          return;
        }
        enforceHostTarget();
      },
      { flush: 'sync' },
    );
    const chapterLayout = computed(() => {
      const owner = layoutOwner.value;
      return owner && owner.chapterIndex === activeChapter.value && owner.book === bookKey.value
        ? layoutCtx.layout.value
        : null;
    });

    /** Shows the position the props name on the first layout: the anchor, else the spread. */
    function applyInitialPosition(layout: ChapterLayout): void {
      const anchor = anchorProp.value;
      if (anchor) {
        if (anchor.chapterIndex !== activeChapter.value) return;
        const loc = layout.locateAnchor(anchor);
        if (loc) spreadCtx.goTo(spreadCtx.indexOfPage(loc.pageIndex), { animate: false });
        return;
      }
      const value = spreadProp.value;
      if (value !== undefined) spreadCtx.goTo(indexOfSpread(value), { animate: false });
    }

    const shownBook = computed(() => (epub.loading.value ? null : epub.epub.value));
    const anchorTarget = (): AnchorTarget => ({
      book: shownBook.value,
      chapterIndex: activeChapter.value,
      layout: chapterLayout.value,
    });
    const anchorResolver = createAnchorResolver({
      goToChapter: setChapter,
      goToPage: (pageIndex) => {
        const target = spreadCtx.indexOfPage(pageIndex);
        if (target === spreadCtx.index.value) return false;
        spreadCtx.goTo(target, { animate: false });
        return true;
      },
    });
    watch([shownBook, activeChapter, chapterLayout, spreadCtx.index], () =>
      anchorResolver.update(anchorTarget()),
    );
    // Settle any in-flight anchor so awaiting callers never hang.
    onBeforeUnmount(() => anchorResolver.dispose());

    // spreadIndexChange / chapter-finished / page-read are all decided by the tracker.
    const trackLifecycle = createLifecycleTracker({
      spreadIndexChange: (chapterIndex, spreadIndex) =>
        emitReaderEvent('spreadIndexChange', { chapterIndex, spreadIndex }),
      chapterFinished: (chapterIndex) => {
        emitReaderEvent('chapterFinished', { chapterIndex });
        emit('chapter-finished', chapterIndex);
      },
      pageRead: (anchor, dwellMs) => emit('page-read', anchor, dwellMs),
    });
    watch(
      [() => spreadCtx.index.value, activeChapter, chapterLayout, bookKey, spreadProp, anchorProp],
      ([index, chapterIndex, layout, key]) =>
        trackLifecycle(
          key,
          chapterIndex,
          layout
            ? {
                index,
                count: spreadCtx.count.value,
                spreadIndex: spreadCtx.spreadIndex.value,
                anchor: spreadCtx.anchorAt(index),
              }
            : null,
          atHostTarget(),
        ),
      { immediate: true },
    );

    // Emit turnStart / turnEnd on the `turning` transition.
    watch(
      () => spreadCtx.turning.value,
      (next, prev) => {
        if (next && !prev) emitReaderEvent('turnStart', { from: spreadCtx.index.value });
        else if (!next && prev) emitReaderEvent('turnEnd', { to: spreadCtx.index.value });
      },
    );

    // ── Page turn ──
    const progression = computed<PageProgressionDirection>(() =>
      resolvePageProgressionDirection(epub.epub.value?.pageProgressionDirection),
    );
    const turnEffect = computed(() => chosenTurnEffect(preferences.value));
    // Read after mount and only for an overlay effect, the only ones it changes.
    const reducedMotion = ref(false);
    let motionQuery: MediaQueryList | null = null;
    function onMotionChange(e: MediaQueryListEvent): void {
      reducedMotion.value = e.matches;
    }
    function stopMotionQuery(): void {
      motionQuery?.removeEventListener('change', onMotionChange);
      motionQuery = null;
    }
    onMounted(() => {
      watch(
        () => turnEffect.value === 'curl' || turnEffect.value === 'slide',
        (overlay) => {
          stopMotionQuery();
          if (!overlay) return;
          motionQuery = window.matchMedia(REDUCED_MOTION_QUERY);
          reducedMotion.value = motionQuery.matches;
          motionQuery.addEventListener('change', onMotionChange);
        },
        { immediate: true },
      );
    });
    onBeforeUnmount(stopMotionQuery);
    const resolvedEffect = computed(() =>
      resolveTurnEffect(turnEffect.value, { reducedMotion: reducedMotion.value }),
    );
    // `fade` keeps the timed turn of `useSpread`; the other effects turn through the layer.
    const turnLayer = computed(() => turnEffect.value !== 'fade' && props.mode === 'paginated');

    const step = (direction: TurnDirection): number => (direction === 'next' ? 1 : -1);
    function canTurn(direction: TurnDirection): boolean {
      const target = spreadCtx.index.value + step(direction);
      return target >= 0 && target < spreadCtx.count.value;
    }

    /** A turn past either end of the chapter: into the neighbouring chapter when enabled. */
    function turnPastChapter(direction: TurnDirection): void {
      const book = epub.epub.value;
      if (!(props.enableChapterAdvance && book && chapterLayout.value)) return;
      const target = activeChapter.value + step(direction);
      if (target < 0 || target >= book.chapters.length) return;
      if (direction === 'next') setChapter(target);
      else void anchorResolver.request(chapterEndAnchor(book, target), anchorTarget());
    }

    // Navigation index the turn in flight started from; its destination and flap are read from it.
    let turnOrigin = 0;
    // Up from a selection session's start to its end; a press it owns is never a turn drag.
    let selecting = false;
    const pageTurn = usePageTurn({
      canStartDrag: () => !selecting,
      effect: resolvedEffect,
      pageProgressionDirection: progression,
      pageWidth: () => layoutCtx.pageWidth.value,
      canTurn,
      onTurn: (direction) =>
        spreadCtx.goTo(spreadCtx.index.value + step(direction), { animate: false }),
      onBoundary: turnPastChapter,
      onTurnStart: () => {
        turnOrigin = spreadCtx.index.value;
        emitReaderEvent('turnStart', { from: spreadCtx.index.value });
      },
      onTurnEnd: () => emitReaderEvent('turnEnd', { to: spreadCtx.index.value }),
    });

    /** Turns one position in `direction`, or runs the chapter-boundary handling. */
    function turn(direction: TurnDirection): void {
      if (turnLayer.value) {
        pageTurn.start(direction);
        return;
      }
      if (!(spreadCtx.turning.value || canTurn(direction))) {
        turnPastChapter(direction);
        return;
      }
      if (direction === 'next') spreadCtx.next();
      else spreadCtx.prev();
    }

    // ── Reading progress ──
    const progress = computed<ReadingProgress | null>(() => {
      const book = epub.epub.value;
      return book ? createReadingProgress(book.chapters) : null;
    });
    /** Fraction of the book before the start of the position on screen, 0..1. */
    function currentFraction(): number {
      const model = progress.value;
      if (!(model && chapterLayout.value)) return 0;
      const anchor = spreadCtx.anchorAt(spreadCtx.index.value);
      return anchor ? model.fractionAt({ chapterIndex: activeChapter.value, ...anchor }) : 0;
    }

    // Clock text for the page furniture: empty until mounted, then refreshed on each minute.
    const clockText = ref('');
    let clockTimer: ReturnType<typeof setTimeout> | null = null;
    function stopClock(): void {
      if (clockTimer) clearTimeout(clockTimer);
      clockTimer = null;
    }
    function tickClock(): void {
      const now = new Date();
      clockText.value = new Intl.DateTimeFormat(props.locale, {
        hour: '2-digit',
        minute: '2-digit',
      }).format(now);
      clockTimer = setTimeout(tickClock, 60_000 - (now.getTime() % 60_000));
    }
    onMounted(() => {
      watch(
        () => furnitureShowsClock(props.pageFurniture),
        (shows) => {
          stopClock();
          if (shows) tickClock();
          else clockText.value = '';
        },
        { immediate: true },
      );
    });
    onBeforeUnmount(stopClock);

    /** Furniture of a page the spread leaves blank: the declared lines, with no text. */
    function blankFurniture(furniture: MejiroPageFurniture): ResolvedPageFurniture {
      const empty = { left: '', right: '' };
      return { header: furniture.header ? empty : null, footer: furniture.footer ? empty : null };
    }

    /** Header and footer text of page `pageIndex` of the layout, when `pageFurniture` is given. */
    function furnitureOf(pageIndex: number): ResolvedPageFurniture | undefined {
      const furniture = props.pageFurniture;
      const layout = layoutCtx.layout.value;
      const book = epub.epub.value;
      const pageCount = spreadCtx.pageCount.value;
      if (!(furniture && layout && book)) return undefined;
      if (pageIndex >= pageCount) return blankFurniture(furniture);
      const anchor = layout.anchorAt(spreadOfPage(pageIndex), { side: sideOfPage(pageIndex) });
      const model = progress.value;
      return resolvePageFurniture(furniture, {
        bookTitle: book.title,
        chapterTitle: runningTitleLeft.value,
        pageNumber: pageIndex + 1,
        remainingPageCount: pageCount - pageIndex - 1,
        percent:
          anchor && model
            ? model.fractionAt({ chapterIndex: activeChapter.value, ...anchor }) * 100
            : null,
        clock: clockText.value,
        messages: resolvedMessages.value,
      });
    }

    /** Start of the text on the position shown, or `null` while no layout is ready. */
    function currentAnchor(): ReadingAnchor | null {
      if (!chapterLayout.value) return null;
      const inChapter = spreadCtx.anchorAt(spreadCtx.index.value);
      return inChapter ? { chapterIndex: activeChapter.value, ...inChapter } : null;
    }

    // ── Back stack ──
    const backStack = shallowRef<readonly ReadingAnchor[]>([]);
    watch(bookKey, () => {
      backStack.value = [];
    });
    function rememberPosition(): void {
      const here = currentAnchor();
      if (here) backStack.value = [...backStack.value, here].slice(-BACK_STACK_LIMIT);
    }
    /** A jump the back stack records: from the slider, a list, a search hit or the chapter navigation. */
    function jumpTo(anchor: ReadingAnchor): Promise<void> {
      rememberPosition();
      return anchorResolver.request(anchor, anchorTarget());
    }
    function jumpToChapter(index: number): void {
      if (clampChapter(index, epub.epub.value) !== activeChapter.value) rememberPosition();
      setChapter(index);
    }
    function goBack(): Promise<void> {
      const stack = backStack.value;
      const last = stack[stack.length - 1];
      if (!last) return Promise.resolve();
      backStack.value = stack.slice(0, -1);
      return anchorResolver.request(last, anchorTarget());
    }

    // ── Sheet: bookmarks, search, highlights ──
    const sheet = ref<ReaderSheet | null>(null);
    function sheetEnabled(kind: ReaderSheet): boolean {
      if (kind === 'bookmarks') return props.showBookmarks;
      if (kind === 'search') return props.showSearch;
      return props.showAnnotationList;
    }
    const openSheet = computed(() =>
      sheet.value && sheetEnabled(sheet.value) && epub.epub.value ? sheet.value : null,
    );
    function toggleSheet(kind: ReaderSheet): void {
      sheet.value = openSheet.value === kind ? null : kind;
    }
    /** After a jump from a sheet: a phone-sized sheet covers the page, so it closes. */
    function leaveSheet(): void {
      if (compactViewport()) sheet.value = null;
    }

    function addBookmark(): void {
      const anchor = currentAnchor();
      const chapter = anchor ? epub.epub.value?.chapters[anchor.chapterIndex] : undefined;
      if (!(anchor && chapter)) return;
      emit('bookmark-add', { ...anchor, excerpt: excerptAt(chapter, anchor) });
    }

    const searchQuery = ref('');
    const searchMatches = shallowRef<readonly BookSearchMatch[]>([]);
    let searchTimer: ReturnType<typeof setTimeout> | null = null;
    function setSearchQuery(query: string): void {
      searchQuery.value = query;
    }
    // Every chapter is searched once the text settles, and again for another book.
    watch(
      [searchQuery, () => props.showSearch, () => epub.epub.value],
      ([query, shown, book]) => {
        if (searchTimer) clearTimeout(searchTimer);
        searchTimer = null;
        if (!(shown && book && query)) {
          searchMatches.value = [];
          return;
        }
        searchTimer = setTimeout(() => {
          searchTimer = null;
          searchMatches.value = searchBook(book.chapters, query);
        }, SEARCH_DEBOUNCE_MS);
      },
      { flush: 'sync' },
    );
    onBeforeUnmount(() => {
      if (searchTimer) clearTimeout(searchTimer);
    });

    // The hit opened last stays marked until the reader leaves the position, or the book, it landed on.
    const searchHit = shallowRef<{
      match: BookSearchMatch;
      book: unknown;
      at: { chapterIndex: number; index: number };
    } | null>(null);
    let searchRequest = 0;
    async function selectMatch(match: BookSearchMatch): Promise<void> {
      const request = ++searchRequest;
      searchHit.value = null;
      const { chapterIndex, paragraphIndex, startIndex: charIndex } = match;
      const landed = jumpTo({ chapterIndex, paragraphIndex, charIndex });
      leaveSheet();
      await landed;
      if (request !== searchRequest) return;
      searchHit.value = {
        match,
        book: bookKey.value,
        at: { chapterIndex: activeChapter.value, index: spreadCtx.index.value },
      };
    }
    watch([activeChapter, () => spreadCtx.index.value, bookKey], ([chapterIndex, index, key]) => {
      const hit = searchHit.value;
      if (!hit) return;
      const { at } = hit;
      if (at.chapterIndex !== chapterIndex || at.index !== index || hit.book !== key) {
        searchHit.value = null;
      }
    });
    const searchHitRects = computed<SelectionRect[]>(() => {
      const hit = searchHit.value?.match;
      const layout = layoutCtx.layout.value;
      void imageCtx.currentImages.value;
      if (!(hit && layout) || hit.chapterIndex !== activeChapter.value) return [];
      const { paragraphIndex } = hit;
      return layout
        .selectionRects({
          start: { paragraphIndex, charIndex: hit.startIndex },
          end: { paragraphIndex, charIndex: hit.endIndex },
        })
        .map((rect) => ({ ...rect, color: SEARCH_HIT_COLOR }));
    });

    // The sentence read aloud stays marked until the next one starts or the reading stops.
    const speechHit = shallowRef<{
      chapterIndex: number;
      start: InChapterAnchor;
      end: InChapterAnchor;
    } | null>(null);
    const speechHitRects = computed<SelectionRect[]>(() => {
      const hit = speechHit.value;
      const layout = chapterLayout.value;
      void imageCtx.currentImages.value;
      if (!(hit && layout) || hit.chapterIndex !== activeChapter.value) return [];
      return layout
        .selectionRects({ start: hit.start, end: hit.end })
        .map((rect) => ({ ...rect, color: SPEECH_HIT_COLOR }));
    });

    /** Highlights that can be listed: those with an id. */
    const listedAnnotations = computed<Annotation[]>(() =>
      (props.annotations ?? []).flatMap((a) =>
        typeof a.id === 'string' ? [{ ...a, id: a.id }] : [],
      ),
    );

    // ── Selection ──
    const selectionOn = computed(() => props.enableSelection && props.mode === 'paginated');
    const selection = shallowRef<AnchorRange | null>(null);
    const menu = shallowRef<ReaderMenu | null>(null);
    const noteDraft = shallowRef<NoteDraft | null>(null);
    // Remount counters: the menu takes focus and the editor reads its note on mount.
    let menuSeq = 0;
    let noteSeq = 0;
    // Where the latest click on the surface landed, in client coordinates.
    let tapPoint: { x: number; y: number } | null = null;
    const highlightColors = computed(() => usableColors(props.highlightColors));

    function closeSelection(): void {
      selecting = false;
      selection.value = null;
      menu.value = null;
    }
    // A move to another page, chapter or layout ends the selection, its menu and the note editor.
    watch([activeChapter, () => spreadCtx.index.value, chapterLayout, selectionOn], () => {
      closeSelection();
      noteDraft.value = null;
    });

    const liveRects = computed<SelectionRect[]>(() => {
      const range = selection.value;
      const layout = layoutCtx.layout.value;
      void imageCtx.currentImages.value;
      if (!(range && layout)) return [];
      return layout.selectionRects(range).map((rect) => ({ ...rect, live: true }));
    });
    const scrollRects = computed(() => [
      ...annotationRects.value,
      ...searchHitRects.value,
      ...speechHitRects.value,
    ]);
    const spreadRects = computed(() => [...scrollRects.value, ...liveRects.value]);

    /** Union of the live selection's rectangles, relative to the surface. */
    function liveSelectionRect(): MenuAnchorRect {
      const surface = surfaceEl.value;
      if (!surface) return NO_RECT;
      let box: { left: number; top: number; right: number; bottom: number } | null = null;
      for (const el of surface.querySelectorAll('[data-mejiro-selection="live"]')) {
        const r = el.getBoundingClientRect();
        box = box
          ? {
              left: Math.min(box.left, r.left),
              top: Math.min(box.top, r.top),
              right: Math.max(box.right, r.right),
              bottom: Math.max(box.bottom, r.bottom),
            }
          : { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
      }
      if (!box) return NO_RECT;
      const origin = surface.getBoundingClientRect();
      return {
        left: box.left - origin.left,
        top: box.top - origin.top,
        width: box.right - box.left,
        height: box.bottom - box.top,
      };
    }

    function onSelectionStart(): void {
      selecting = true;
      menu.value = null;
    }
    function onSelectionEnd(reported: AnchorRange | null): void {
      selecting = false;
      const range = reported && orderAnchorRange(reported);
      selection.value = range;
      if (!range) {
        menu.value = null;
        return;
      }
      // Measured once the live rectangles of the final range are drawn.
      void nextTick().then(() => {
        if (selection.value !== range) return;
        menuSeq += 1;
        menu.value = { kind: 'selection', range, anchorRect: liveSelectionRect() };
      });
    }

    const highlightEditable = (): boolean => hasListener('annotation-update');
    const highlightRemovable = (): boolean => hasListener('annotation-remove');
    // A highlight tap reports only its id; the menu opens where the tap landed.
    function onHighlightSelect(id: string): void {
      const surface = surfaceEl.value;
      const tap = tapPoint;
      if (!(surface && tap)) return;
      const origin = surface.getBoundingClientRect();
      closeSelection();
      menuSeq += 1;
      menu.value = {
        kind: 'highlight',
        id,
        anchorRect: { left: tap.x - origin.left, top: tap.y - origin.top, width: 0, height: 0 },
      };
    }

    /** The selected text and its range in the chapter shown. */
    function readerSelection(range: AnchorRange): ReaderSelection {
      const chapterIndex = activeChapter.value;
      const { start, end } = range;
      const chapter = epub.epub.value?.chapters[chapterIndex];
      return {
        text: chapter ? textOfRange(chapter, { start, end }) : '',
        range: { start: { chapterIndex, ...start }, end: { chapterIndex, ...end } },
      };
    }

    function copyText(text: string): void {
      const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
      if (typeof clipboard?.writeText !== 'function') {
        emit('error', new MejiroError('environment-unsupported', 'The clipboard is not available'));
        return;
      }
      const refused = (cause: unknown): void => {
        emit('error', new MejiroError('clipboard-failed', toError(cause).message, { cause }));
      };
      // Called within the tap, which some browsers require for clipboard access.
      try {
        clipboard.writeText(text).then(undefined, refused);
      } catch (err) {
        refused(err);
      }
    }

    function addHighlight(range: AnchorRange, color: string, note?: string): void {
      const { start, end } = range;
      const input: AnnotationInput = { chapterIndex: activeChapter.value, start, end, color };
      emit('annotation-add', note === undefined ? input : { ...input, note });
    }

    function onSelectionItem(id: string, range: AnchorRange): void {
      closeSelection();
      if (id === 'highlight') {
        addHighlight(range, highlightColors.value[0]);
      } else if (id === 'note') {
        noteSeq += 1;
        noteDraft.value = { kind: 'new', chapterIndex: activeChapter.value, range };
      } else if (id === 'copy') {
        copyText(readerSelection(range).text);
      } else if (id === 'search') {
        sheet.value = 'search';
        setSearchQuery(readerSelection(range).text);
      } else {
        emit('selection-action', id, readerSelection(range));
      }
    }

    function onHighlightItem(id: string, annotationId: string): void {
      closeSelection();
      if (id === 'remove') {
        emit('annotation-remove', annotationId);
        return;
      }
      const annotation = props.annotations?.find((a) => a.id === annotationId);
      noteSeq += 1;
      noteDraft.value = { kind: 'edit', id: annotationId, note: annotation?.note ?? '' };
    }

    function saveNote(draft: NoteDraft, note: string): void {
      noteDraft.value = null;
      if (draft.kind === 'edit') {
        emit('annotation-update', draft.id, { note });
        return;
      }
      const { start, end } = draft.range;
      emit('annotation-add', {
        chapterIndex: draft.chapterIndex,
        start,
        end,
        color: highlightColors.value[0],
        note,
      });
    }

    function renderMenu(state: ReaderMenu): VNode | null {
      const m = resolvedMessages.value;
      const key = `menu-${menuSeq}`;
      if (state.kind === 'selection') {
        const addable = hasListener('annotation-add');
        const items: SelectionMenuItem[] = [
          ...(addable
            ? [
                { id: 'highlight', label: m.selectionHighlight },
                { id: 'note', label: m.selectionNote },
              ]
            : []),
          { id: 'copy', label: m.selectionCopy },
          ...(props.showSearch ? [{ id: 'search', label: m.selectionSearch }] : []),
          ...hostActions(props.selectionActions),
        ];
        return h(MejiroSelectionMenu, {
          key,
          anchorRect: state.anchorRect,
          items,
          colors: addable ? highlightColors.value : undefined,
          onItemSelect: (id: string) => onSelectionItem(id, state.range),
          onColorSelect: (color: string) => {
            closeSelection();
            addHighlight(state.range, color);
          },
          onDismiss: closeSelection,
        });
      }
      const editable = highlightEditable();
      const items: SelectionMenuItem[] = [
        ...(editable ? [{ id: 'note', label: m.selectionNote }] : []),
        ...(highlightRemovable() ? [{ id: 'remove', label: m.annotationRemove }] : []),
      ];
      if (items.length === 0) return null;
      return h(MejiroSelectionMenu, {
        key,
        anchorRect: state.anchorRect,
        items,
        colors: editable ? highlightColors.value : undefined,
        onItemSelect: (id: string) => onHighlightItem(id, state.id),
        onColorSelect: (color: string) => {
          closeSelection();
          emit('annotation-update', state.id, { color });
        },
        onDismiss: closeSelection,
      });
    }

    function renderNoteEditor(draft: NoteDraft): VNode {
      const removeId = draft.kind === 'edit' && highlightRemovable() ? draft.id : null;
      return h(MejiroNoteEditor, {
        key: `note-${noteSeq}`,
        note: draft.kind === 'edit' ? draft.note : '',
        annotationId: draft.kind === 'edit' ? draft.id : undefined,
        onNoteSave: (note: string) => saveNote(draft, note),
        onCancel: () => {
          noteDraft.value = null;
        },
        ...(removeId === null
          ? {}
          : {
              onAnnotationRemove: (id: string) => {
                noteDraft.value = null;
                emit('annotation-remove', id);
              },
            }),
      });
    }

    /** Props that make the live spread selectable. */
    function selectionProps(): Record<string, unknown> {
      if (!selectionOn.value) return {};
      const layout = chapterLayout.value;
      return {
        layout: layout ?? undefined,
        anchorAtCoord: (point: SpreadPoint) =>
          layout?.anchorAtCoord(spreadCtx.spreadIndex.value, point) ?? null,
        selectionTrigger: 'long-press',
        selection: selection.value,
        'onUpdate:selection': (range: AnchorRange | null) => {
          selection.value = range && orderAnchorRange(range);
        },
        onSelectionStart,
        onSelectionEnd,
        ...(highlightEditable() || highlightRemovable() ? { onHighlightSelect } : {}),
      };
    }

    // ── Read aloud ──
    // Chapter the segments being spoken were built from.
    let speechChapter = 0;
    // Chapter a finished reading asked to go on into; any other chapter change stops the reading.
    let speechAdvance: number | null = null;
    const readAloud = useReadAloud({
      onSegmentStart: (segment) => {
        const chapterIndex = speechChapter;
        speechHit.value = { chapterIndex, start: segment.start, end: segment.end };
        const anchor = { chapterIndex, ...segment.start };
        if (!anchorOnScreen(anchor)) void anchorResolver.request(anchor, anchorTarget());
      },
      onEnd: continueReading,
      onError: (err) => {
        speechHit.value = null;
        emit('error', err);
      },
    });

    function speakChapter(chapterIndex: number, from?: InChapterAnchor): void {
      const chapter = epub.epub.value?.chapters[chapterIndex];
      if (!chapter) return;
      speechChapter = chapterIndex;
      readAloud.speak(buildSpeechSegments(chapter, from ? { from } : undefined));
    }
    function startReading(): void {
      if (readAloud.paused.value) {
        readAloud.resume();
        return;
      }
      const from = chapterLayout.value ? spreadCtx.anchorAt(spreadCtx.index.value) : null;
      if (from) speakChapter(activeChapter.value, from);
    }
    function stopReading(): void {
      speechAdvance = null;
      speechHit.value = null;
      readAloud.stop();
    }
    /** After the last sentence of a chapter: on into the next one, unless the book or the host ends it. */
    function continueReading(): void {
      speechHit.value = null;
      const book = epub.epub.value;
      const target = speechChapter + 1;
      if (!book || target >= book.chapters.length) return;
      speechAdvance = target;
      setChapter(target);
      void nextTick().then(() => {
        if (speechAdvance === target && activeChapter.value !== target) speechAdvance = null;
      });
    }
    watch([activeChapter, bookKey], ([next, key], [, prevKey]) => {
      if (key === prevKey && speechAdvance !== null && next === speechAdvance) return;
      stopReading();
    });
    // The advanced chapter is read from its start once its layout exists.
    watch(chapterLayout, (layout) => {
      const target = speechAdvance;
      if (!(layout && target !== null && target === activeChapter.value)) return;
      speechAdvance = null;
      speakChapter(target);
    });

    // ── Auto turn ──
    const autoTurnSeconds = computed(() => preferences.value.autoTurnSeconds ?? null);
    const autoTurnOn = computed(() => resolveIntervalMs(autoTurnSeconds.value) !== null);
    const pointerDown = ref(false);
    const documentHidden = ref(false);
    function pressPointer(): void {
      pointerDown.value = true;
    }
    function releasePointer(): void {
      pointerDown.value = false;
    }
    function readVisibility(): void {
      documentHidden.value = document.visibilityState === 'hidden';
    }
    // Press and visibility are watched only while auto turn is on.
    onMounted(() => {
      watch(
        [autoTurnOn, surfaceEl],
        ([on, surface], _previous, onCleanup) => {
          if (!on) return;
          readVisibility();
          surface?.addEventListener('pointerdown', pressPointer);
          window.addEventListener('pointerup', releasePointer);
          window.addEventListener('pointercancel', releasePointer);
          document.addEventListener('visibilitychange', readVisibility);
          onCleanup(() => {
            surface?.removeEventListener('pointerdown', pressPointer);
            window.removeEventListener('pointerup', releasePointer);
            window.removeEventListener('pointercancel', releasePointer);
            document.removeEventListener('visibilitychange', readVisibility);
            pointerDown.value = false;
          });
        },
        { immediate: true },
      );
    });

    const atBookEnd = computed(() => {
      const book = epub.epub.value;
      return (
        book != null &&
        chapterLayout.value != null &&
        activeChapter.value === book.chapters.length - 1 &&
        !canTurn('next')
      );
    });
    // Chapter auto turn asked to leave; still shown on the next tick, the host declined.
    let autoTurnLeaving: number | null = null;
    watch(activeChapter, () => {
      autoTurnLeaving = null;
    });
    function stopAutoTurn(): void {
      autoTurnLeaving = null;
      updatePreferences({ autoTurnSeconds: null });
    }
    function autoTurnStep(): void {
      const book = epub.epub.value;
      if (!(book && chapterLayout.value)) return;
      if (spreadCtx.turning.value || canTurn('next')) {
        turn('next');
        return;
      }
      const from = activeChapter.value;
      if (autoTurnLeaving === from || from + 1 >= book.chapters.length) {
        stopAutoTurn();
        return;
      }
      autoTurnLeaving = from;
      setChapter(from + 1);
    }
    useAutoTurn({
      intervalSeconds: autoTurnSeconds,
      paused: () =>
        pointerDown.value ||
        settingsOpen.value ||
        openSheet.value !== null ||
        menu.value !== null ||
        noteDraft.value !== null ||
        documentHidden.value ||
        readAloud.speaking.value ||
        readAloud.paused.value ||
        atBookEnd.value,
      onTurn: autoTurnStep,
    });
    watch(
      () => atBookEnd.value && autoTurnOn.value,
      (ended) => {
        if (ended) stopAutoTurn();
      },
    );

    expose({
      goToSpread: (spreadIndex: number) => {
        if (!Number.isInteger(spreadIndex)) {
          throw new RangeError(
            `MejiroReader.goToSpread: spreadIndex must be a finite integer, got ${spreadIndex}`,
          );
        }
        spreadCtx.goTo(indexOfSpread(spreadIndex));
      },
      next: () => turn('next'),
      prev: () => turn('prev'),
      goToChapter: setChapter,
      getSpreadPosition: (): SpreadPosition => ({
        chapterIndex: activeChapter.value,
        spreadIndex: spreadCtx.spreadIndex.value,
        spreadCount: spreadCtx.spreadCount.value,
        pageCount: spreadCtx.pageCount.value,
      }),
      goToAnchor: (anchor: ReadingAnchor) => anchorResolver.request(anchor, anchorTarget()),
      getAnchor: currentAnchor,
      getVisibleRange: () => {
        const layout = chapterLayout.value;
        if (!layout) return null;
        const start = spreadCtx.anchorAt(spreadCtx.index.value);
        if (!start) return null;
        const end = spreadCtx.anchorAt(spreadCtx.index.value + 1) ?? layout.endAnchor() ?? start;
        return {
          start: { chapterIndex: activeChapter.value, ...start },
          end: { chapterIndex: activeChapter.value, ...end },
        };
      },
      updateOptions,
      subscribe: <E extends EventName>(event: E, listener: MejiroReaderEventMap[E]) => {
        let set = listeners.get(event);
        if (!set) {
          set = new Set();
          listeners.set(event, set);
        }
        set.add(listener);
        return () => {
          listeners.get(event)?.delete(listener);
        };
      },
      goBack,
      canGoBack: () => backStack.value.length > 0,
    } satisfies MejiroReaderHandle);

    function applySettings(next: BookOptionsPatch): void {
      // Fire-and-forget: the application is coalesced and a failure is emitted
      // as `error` by `useMejiroBook`, so this promise never rejects.
      void updateOptions(next);
    }

    const editable = computed<EditableSettings>(() => ({
      fontFamily: options.value.fontFamily,
      fontSize: options.value.fontSize,
      lineSpacing: options.value.lineSpacing ?? DEFAULT_BOOK_OPTIONS.lineSpacing,
      kinsoku: options.value.kinsoku ?? DEFAULT_BOOK_OPTIONS.kinsoku,
      enableHanging: options.value.enableHanging ?? DEFAULT_BOOK_OPTIONS.enableHanging,
      letterSpacing: options.value.letterSpacing ?? DEFAULT_BOOK_OPTIONS.letterSpacing,
      showRuby: options.value.showRuby ?? DEFAULT_BOOK_OPTIONS.showRuby,
    }));

    /**
     * Settings region. A host can fully replace the built-in controls with the
     * `settings` slot while keeping the panel chrome and its open/close
     * accordion — the slot receives the live `settings`, an `update(patch)`
     * that re-flows the book, and the `open` / `toggle` panel state. With no
     * slot, the built-in {@link MejiroSettingsPanel} is rendered. Either way the
     * header "Settings" button toggles it.
     */
    function renderSettings(): VNode {
      if (slots.settings) {
        return h(
          'div',
          { class: ['mejiro-reader-settings-panel', { 'is-open': settingsOpen.value }] },
          h(
            'div',
            { class: 'mejiro-reader-settings-inner' },
            h(
              'div',
              { class: 'mejiro-reader-settings-content' },
              slots.settings({
                settings: editable.value,
                update: applySettings,
                open: settingsOpen.value,
                toggle: toggleSettings,
                preferences: preferences.value,
                updatePreferences,
                pagePadding: pagePadding(),
                updatePagePadding,
              } satisfies MejiroReaderSettingsSlot),
            ),
          ),
        );
      }
      return h(MejiroSettingsPanel, {
        open: settingsOpen.value,
        settings: editable.value,
        fonts: props.fonts ?? undefined,
        'onUpdate:settings': applySettings,
        preferences: preferences.value,
        'onUpdate:preferences': setPreferences,
        pagePadding: pagePadding(),
        'onUpdate:pagePadding': updatePagePadding,
      });
    }

    /**
     * Margins in effect: the geometry's own values, else those the layout was
     * fitted with (the stylesheet's, read when the page was sized).
     */
    function pagePadding(): PagePadding {
      const geometry = effectiveGeometry.value;
      const laid = layoutCtx.layout.value?.geometry;
      return {
        paddingX: geometry?.paddingX ?? laid?.paddingX ?? DEFAULT_PAGE_PADDING.paddingX,
        paddingY: geometry?.paddingY ?? laid?.paddingY ?? DEFAULT_PAGE_PADDING.paddingY,
        paddingBottom:
          geometry?.paddingBottom ??
          (laid
            ? laid.pageHeight - laid.paddingY - laid.contentHeight
            : DEFAULT_PAGE_PADDING.paddingBottom),
      };
    }

    const fontLabel = computed(() => {
      const css = normalizeFontFamily(options.value.fontFamily);
      const f = props.fonts?.find((x) => x.value === css);
      const name = f?.label ?? css;
      return `${name} ${options.value.fontSize}px`;
    });

    const runningTitleRight = computed(() => {
      const b = epub.epub.value;
      if (!b) return '';
      return b.author ? `${b.author}  ${b.title}` : b.title;
    });

    const runningTitleLeft = computed(
      () => epub.epub.value?.chapters[activeChapter.value]?.title ?? '',
    );

    const showChapterSelect = computed(
      () =>
        epub.epub.value != null &&
        (props.chapterNavMode === 'select' || props.chapterNavMode === 'both'),
    );
    const showChapterPanel = computed(
      () =>
        epub.epub.value != null &&
        (props.chapterNavMode === 'panel' || props.chapterNavMode === 'both'),
    );

    /** Header toggle of panel `kind`, when that panel is enabled. */
    function sheetButton(kind: ReaderSheet, label: string): VNode | null {
      if (!sheetEnabled(kind)) return null;
      return h(
        'button',
        {
          key: `sheet-${kind}`,
          type: 'button',
          class: ['mejiro-reader-btn', { 'is-active': openSheet.value === kind }],
          'aria-expanded': openSheet.value === kind ? 'true' : 'false',
          onClick: () => toggleSheet(kind),
        },
        label,
      );
    }

    function renderHeader(): VNode | VNode[] | null {
      if (slots.header) return slots.header() as VNode | VNode[];
      const panels = props.showBookmarks || props.showSearch || props.showAnnotationList;
      if (props.title === undefined && !slots.logo && !panels) return null;

      const subtitleText = props.subtitle ?? resolvedMessages.value.logoSubtitle;
      const defaultLogo =
        props.title === undefined
          ? null
          : h('div', { class: 'mejiro-reader-logo' }, [
              h('span', { class: 'mejiro-reader-logo-mark' }, props.title),
              subtitleText ? h('span', { class: 'mejiro-reader-logo-sub' }, subtitleText) : null,
            ]);
      const leftChildren: (VNode | VNode[] | null)[] = [
        slots.logo ? (slots.logo() as VNode | VNode[]) : defaultLogo,
        showChapterSelect.value && epub.epub.value
          ? h(MejiroChapterNav, {
              epub: epub.epub.value,
              chapterIndex: activeChapter.value,
              'onUpdate:chapterIndex': jumpToChapter,
            })
          : null,
      ];

      const actionChildren: (VNode | null)[] = [
        sheetButton('bookmarks', resolvedMessages.value.bookmarksButton),
        sheetButton('search', resolvedMessages.value.searchButton),
        sheetButton('notes', resolvedMessages.value.annotationsButton),
        props.showStats
          ? h(MejiroStats, {
              chapter: epub.epub.value?.chapters[activeChapter.value] ?? null,
              pageCount: spreadCtx.pageCount.value,
              elapsedMs: layoutCtx.elapsedMs.value,
              fontLabel: fontLabel.value,
            })
          : null,
        filePicker.value
          ? h(
              'button',
              {
                type: 'button',
                class: 'mejiro-reader-btn',
                onClick: () => fileInputEl.value?.click(),
              },
              resolvedMessages.value.openButton,
            )
          : null,
        props.showImageOverlayButton && epub.epub.value
          ? h(
              'button',
              {
                type: 'button',
                class: ['mejiro-reader-btn', { 'is-active': imageCtx.hasOverlays.value }],
                onClick: () =>
                  imageCtx.addOverlay(
                    singlePageImagePlacement(
                      props.mode === 'paginated' ? spreadCtx.singleSide.value : null,
                      layoutCtx.pageWidth.value,
                    ),
                  ),
              },
              resolvedMessages.value.imageButton,
            )
          : null,
        props.showSettings
          ? h(
              'button',
              {
                type: 'button',
                class: ['mejiro-reader-btn', { 'is-active': settingsOpen.value }],
                onClick: toggleSettings,
              },
              [
                resolvedMessages.value.settingsButton,
                h('span', { class: 'mejiro-reader-btn-arrow' }, '▾'),
              ],
            )
          : null,
      ];

      return h('header', { class: 'mejiro-reader-header' }, [
        h('div', { class: 'mejiro-reader-header-left' }, leftChildren),
        h('div', { class: 'mejiro-reader-header-actions' }, actionChildren),
      ]);
    }

    function renderBody(): VNode {
      const e = epub.epub.value;
      const layoutReady =
        e && layoutCtx.layout.value && spreadCtx.spread.value && layoutCtx.pageWidth.value > 0;

      const imageHandlers = {
        onImagePointerDown: imageCtx.onOverlayPointerDown,
        onImageResizePointerDown: imageCtx.onResizePointerDown,
        onImageClose: imageCtx.removeOverlay,
      };

      const children: (VNode | null)[] = [];

      if (!(e || epub.loading.value) && filePicker.value) {
        if (slots.dropZone) {
          children.push(...slotNodes(slots.dropZone({ load: epub.loadFile })));
        } else {
          children.push(h(MejiroDropZone, { onFile: (f: File) => void epub.loadFile(f) }));
        }
      }
      if (!layoutReady && slots.fallback) {
        const rendered = slots.fallback();
        if (Array.isArray(rendered) || rendered) {
          children.push(h('div', { class: 'mejiro-reader-fallback' }, slotNodes(rendered)));
        }
      }
      if (epub.loading.value) {
        if (slots.loading) {
          children.push(...slotNodes(slots.loading()));
        } else {
          children.push(
            h('div', { class: 'mejiro-reader-loading' }, resolvedMessages.value.loading),
          );
        }
      }
      if (layoutReady && props.mode === 'scroll' && layoutCtx.layout.value) {
        children.push(
          h(MejiroScrollView, {
            layout: layoutCtx.layout.value,
            pageWidth: layoutCtx.pageWidth.value,
            pageHeight: layoutCtx.pageHeight.value,
            contentHeight: layoutCtx.contentHeight.value,
            fontFamily: options.value.fontFamily,
            fontSize: options.value.fontSize,
            lineSpacing: options.value.lineSpacing,
            scrollToPage: scrollTargetPage(
              {
                index: spreadCtx.index.value,
                firstPage: spreadCtx.firstPage.value,
                indexOfPage: spreadCtx.indexOfPage,
              },
              userScroll.value?.layout === layoutCtx.layout.value ? userScroll.value.page : null,
            ),
            'onUpdate:visiblePage': (pageIndex: number, source: 'user' | 'programmatic') => {
              // Ignore the scroll the view performed on our behalf, otherwise
              // it feeds straight back into another `scrollToPage` request.
              if (source === 'programmatic') return;
              const layout = layoutCtx.layout.value;
              if (layout) userScroll.value = { layout, page: pageIndex };
              const target = spreadCtx.indexOfPage(pageIndex);
              if (target !== spreadCtx.index.value) spreadCtx.goTo(target, { animate: false });
            },
            selectionRects: scrollRects.value.length ? scrollRects.value : undefined,
            spreadIndex: spreadCtx.spreadIndex.value,
            images: imageCtx.currentImages.value,
            pageNumbers: props.pageNumbers,
            ...imageHandlers,
          }),
        );
        if (props.showPageIndicator) children.push(pageIndicator());
      } else if (layoutReady && spreadCtx.spread.value) {
        // `curl` and `slide` turn by dragging the layer, so a swipe turns only without them.
        const dragTurns = turnLayer.value && resolvedEffect.value !== 'none';
        const live = h(
          MejiroSpread,
          {
            key: `${activeChapter.value}-${spreadCtx.index.value}-${layoutCtx.pageWidth.value}x${layoutCtx.pageHeight.value}`,
            ...spreadViewProps(
              { spread: spreadCtx.spread.value, singleSide: spreadCtx.singleSide.value },
              spreadCtx.spreadIndex.value,
            ),
            turning: spreadCtx.turning.value,
            tapZones: props.tapZones,
            images: imageCtx.currentImages.value,
            ...selectionProps(),
            onPrev: () => turn('prev'),
            onNext: () => turn('next'),
            onSwipe: dragTurns ? undefined : (dir: TurnDirection) => turn(dir),
            onSurfaceTap: props.enableSurfaceTap
              ? () => {
                  chromeHidden.value = !chromeHidden.value;
                }
              : undefined,
            ...imageHandlers,
          },
          {
            indicator: () => (props.showPageIndicator ? pageIndicator() : null),
          },
        );
        children.push(turnLayer.value ? renderTurnLayer(live) : live);
        const menuNode = menu.value ? renderMenu(menu.value) : null;
        if (menuNode) children.push(menuNode);
        if (noteDraft.value) children.push(renderNoteEditor(noteDraft.value));
      }

      return h(
        'div',
        {
          class: 'mejiro-reader-surface',
          ref: surfaceEl,
          ...(selectionOn.value
            ? {
                onClickCapture: (e: MouseEvent) => {
                  tapPoint = { x: e.clientX, y: e.clientY };
                },
              }
            : {}),
        },
        children,
      );
    }

    /** Panel area holding the open panel, with a close button. */
    function renderSheet(): VNode | null {
      const kind = openSheet.value;
      const book = epub.epub.value;
      if (!(kind && book)) return null;
      const m = resolvedMessages.value;
      const title =
        kind === 'bookmarks'
          ? m.bookmarksTitle
          : kind === 'search'
            ? m.searchTitle
            : m.annotationsTitle;
      return h('aside', { key: 'sheet', class: 'mejiro-reader-sheet', 'aria-label': title }, [
        h('div', { key: 'head', class: 'mejiro-reader-sheet-header' }, [
          h('span', { class: 'mejiro-reader-sheet-title' }, title),
          renderCloseButton('mejiro-reader-sheet-close', m.closePanel, () => {
            sheet.value = null;
          }),
        ]),
        ...sheetBody(kind, book),
      ]);
    }

    function sheetBody(kind: ReaderSheet, book: EpubBook): VNode[] {
      if (kind === 'search') {
        return [
          h(MejiroSearchPanel, {
            key: 'search',
            query: searchQuery.value,
            matches: searchMatches.value,
            epub: book,
            'onUpdate:query': setSearchQuery,
            onMatchSelect: (match: BookSearchMatch) => void selectMatch(match),
          }),
        ];
      }
      if (kind === 'notes') {
        return [
          h(MejiroAnnotationList, {
            key: 'notes',
            annotations: listedAnnotations.value,
            epub: book,
            onAnnotationSelect: (a: Annotation) => {
              void jumpTo({ chapterIndex: a.chapterIndex, ...a.start });
              leaveSheet();
            },
            ...(hasListener('annotation-remove')
              ? { onAnnotationRemove: (id: string) => emit('annotation-remove', id) }
              : {}),
          }),
        ];
      }
      return [
        ...(hasListener('bookmark-add')
          ? [
              h(
                'button',
                {
                  key: 'add',
                  type: 'button',
                  class: 'mejiro-reader-btn',
                  disabled: !chapterLayout.value,
                  onClick: addBookmark,
                },
                resolvedMessages.value.bookmarkAdd,
              ),
            ]
          : []),
        h(MejiroBookmarkList, {
          key: 'bookmarks',
          bookmarks: props.bookmarks,
          epub: book,
          onBookmarkSelect: (b: Bookmark) => {
            const { chapterIndex, paragraphIndex, charIndex } = b;
            void jumpTo({ chapterIndex, paragraphIndex, charIndex });
            leaveSheet();
          },
          ...(hasListener('bookmark-remove')
            ? { onBookmarkRemove: (id: string) => emit('bookmark-remove', id) }
            : {}),
        }),
      ];
    }

    /** Presentational props of a spread view at layout spread `spreadIndex`, live or copied. */
    function spreadViewProps(view: SpreadView, spreadIndex: number) {
      const showLeft = spreadIndex * 2 + 2 <= view.spread.pageCount;
      return {
        spread: view.spread,
        pageWidth: layoutCtx.pageWidth.value,
        pageHeight: layoutCtx.pageHeight.value,
        contentHeight: layoutCtx.contentHeight.value,
        fontFamily: options.value.fontFamily,
        fontSize: options.value.fontSize,
        lineSpacing: options.value.lineSpacing,
        letterSpacing: options.value.letterSpacing,
        spreadMode: resolvedSpreadMode.value,
        singleSide: view.singleSide,
        pageProgressionDirection: progression.value,
        rightHeader: {
          title: runningTitleRight.value,
          pageNumber: pageNumberFor(props.pageNumbers, spreadIndex * 2),
        },
        leftHeader: {
          title: runningTitleLeft.value,
          pageNumber: showLeft ? pageNumberFor(props.pageNumbers, spreadIndex * 2 + 1) : null,
        },
        rightFurniture: furnitureOf(spreadIndex * 2),
        leftFurniture: furnitureOf(spreadIndex * 2 + 1),
        spreadIndex,
        selectionRects: spreadRects.value.length ? spreadRects.value : undefined,
      };
    }

    /** A non-interactive copy of navigation position `index`, for the turn layer. */
    function renderSpreadCopy(index: number): VNode | null {
      const view = spreadCtx.viewAt(index);
      if (!view) return null;
      return h(MejiroSpread, {
        key: `copy-${index}`,
        ...spreadViewProps(view, spreadOfPage(firstPageOf(index, effectiveSingle.value))),
        interactive: false,
      });
    }

    /**
     * Wraps the live spread in the turn layer. The destination is the position
     * the turn lands on; a two-page curl's flap shows the spread under the
     * turning sheet (the destination going forward, the current one going back).
     */
    function renderTurnLayer(live: VNode): VNode {
      const inFlight = pageTurn.turn.value;
      const destination = inFlight ? turnOrigin + step(inFlight.direction) : turnOrigin;
      const flap = inFlight?.direction === 'next' ? destination : turnOrigin;
      return h(
        MejiroPageTurn,
        { key: 'turn', ...pageTurn.layerProps.value },
        {
          default: () => [live],
          destination: () => (inFlight ? renderSpreadCopy(destination) : null),
          ...(effectiveSingle.value
            ? {}
            : { flap: () => (inFlight ? renderSpreadCopy(flap) : null) }),
        },
      );
    }

    const fileInputEl = ref<HTMLInputElement | null>(null);

    /** Keys handled on the reader root: arrows turn pages, Escape closes the settings or the panel. */
    function onKeydown(e: KeyboardEvent): void {
      if (e.key === 'Escape' && settingsOpen.value) {
        settingsOpen.value = false;
        return;
      }
      // An open menu or note editor takes Escape for itself.
      if (e.key === 'Escape' && openSheet.value && !(menu.value || e.defaultPrevented)) {
        sheet.value = null;
        return;
      }
      if (!(props.enableKeyboard && layoutCtx.layout.value) || ignoreNavigationKey(e)) return;
      // The arrow pointing where the next page lies turns forward.
      const forward = progression.value === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
      const back = progression.value === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
      if (e.key === forward) turn('next');
      else if (e.key === back) turn('prev');
      else return;
      e.preventDefault();
    }

    const themeName = computed<MejiroThemeName>(() =>
      typeof props.theme === 'string' ? props.theme : props.theme.name,
    );
    const themeStyle = computed<Record<string, string> | undefined>(() => {
      const override = typeof props.theme === 'string' ? undefined : props.theme.override;
      // Keep the page's *visual* padding (CSS vars) in sync with the *layout*
      // padding (`pageGeometry.padding*`). Without this the text is laid out for
      // one inset but clipped at another, so a custom padding overflows the page.
      const geometry = effectiveGeometry.value;
      const padVars: Record<string, string> = {};
      if (geometry?.paddingX != null) padVars['--mejiro-page-pad-x'] = `${geometry.paddingX}px`;
      if (geometry?.paddingY != null) padVars['--mejiro-page-pad-y'] = `${geometry.paddingY}px`;
      if (geometry?.paddingBottom != null) {
        padVars['--mejiro-page-pad-bottom'] = `${geometry.paddingBottom}px`;
      }
      // In `fit="width"` the surface self-sizes from this aspect ratio.
      if (props.fit === 'width') padVars['--mejiro-surface-aspect'] = surfaceAspect.value;
      // The reader's paper and ink colors win over the theme override.
      const paperColor = preferenceColor(preferences.value.paperColor);
      const inkColor = preferenceColor(preferences.value.inkColor);
      if (paperColor) padVars['--mejiro-bg-paper'] = paperColor;
      if (inkColor) padVars['--mejiro-ink'] = inkColor;
      const hasPad = Object.keys(padVars).length > 0;
      if (!(override || hasPad)) return undefined;
      return { ...override, ...padVars };
    });
    const customPaper = computed(
      () =>
        preferenceColor(preferences.value.paperColor) !== undefined ||
        preferenceColor(preferences.value.inkColor) !== undefined,
    );
    const paperTexture = computed(() => {
      const texture = preferences.value.paperTexture;
      return typeof texture === 'string' ? texture : undefined;
    });

    /** A bottom-bar button of the reading aids; `name` gives its second class. */
    function aidButton(
      name: string,
      label: string,
      onClick: () => void,
      extra: Record<string, unknown> = {},
    ): VNode {
      return h(
        'button',
        {
          key: name,
          type: 'button',
          class: ['mejiro-reader-aid', `mejiro-reader-${name}`],
          onClick,
          ...extra,
        },
        label,
      );
    }

    /** Start (which resumes a paused reading), pause and stop, each shown only when it applies. */
    function readAloudButtons(): VNode[] {
      const m = resolvedMessages.value;
      if (!readAloud.supported.value) {
        return [
          aidButton('read-aloud-start', m.readAloudStart, startReading, {
            disabled: true,
            title: m.readAloudUnsupported,
          }),
        ];
      }
      const speaking = readAloud.speaking.value;
      const paused = readAloud.paused.value;
      const buttons: VNode[] = [];
      if (!speaking) {
        buttons.push(
          aidButton('read-aloud-start', m.readAloudStart, startReading, {
            disabled: !(paused || chapterLayout.value),
          }),
        );
      }
      if (speaking) buttons.push(aidButton('read-aloud-pause', m.readAloudPause, readAloud.pause));
      if (speaking || paused) {
        buttons.push(aidButton('read-aloud-stop', m.readAloudStop, stopReading));
      }
      return buttons;
    }

    /** Bar below the book holding the back button, the reading aids and the reading-position slider. */
    function renderFooter(): VNode | null {
      const canGoBack = backStack.value.length > 0;
      const autoTurnShown = autoTurnOn.value;
      if (!(props.showPageSlider || canGoBack || autoTurnShown || props.showReadAloud)) return null;
      const children: VNode[] = [];
      if (canGoBack) {
        children.push(
          h(
            'button',
            {
              key: 'back',
              type: 'button',
              class: 'mejiro-reader-back',
              onClick: () => void goBack(),
            },
            resolvedMessages.value.goBack,
          ),
        );
      }
      if (autoTurnShown) {
        children.push(
          aidButton('autoturn-stop', resolvedMessages.value.autoTurnStop, stopAutoTurn),
        );
      }
      if (props.showReadAloud) children.push(...readAloudButtons());
      if (props.showPageSlider) children.push(renderSlider());
      return h('footer', { class: 'mejiro-reader-footer' }, children);
    }

    function renderSlider(): VNode {
      const fraction = currentFraction();
      const count = spreadCtx.count.value;
      const percent = formatMessage(resolvedMessages.value.progressPercent, {
        percent: Math.round(fraction * 100),
      });
      const label =
        count > 0 ? `${percent}${LABEL_SEPARATOR}${spreadCtx.index.value + 1} / ${count}` : percent;
      return h(MejiroPageSlider, {
        key: 'slider',
        fraction,
        label,
        pageProgressionDirection: progression.value,
        disabled: !(progress.value && chapterLayout.value),
        onFractionCommit: (next: number) => {
          const model = progress.value;
          if (model) void jumpTo(model.anchorAt(next));
        },
      });
    }

    return () => {
      return h(
        MejiroI18nProvider,
        { messages: resolvedMessages.value },
        {
          default: () =>
            h(
              'div',
              {
                ref: rootEl,
                class: [
                  'mejiro-reader',
                  {
                    'mejiro-reader--chrome-hidden': chromeHidden.value,
                    'mejiro-reader--fit-width': props.fit === 'width',
                    'mejiro-reader--immersive': floatingChrome.value,
                  },
                ],
                'data-mejiro-theme': themeName.value,
                'data-mejiro-paper-texture': paperTexture.value,
                'data-mejiro-custom-paper': customPaper.value ? '' : undefined,
                style: themeStyle.value,
                tabindex: props.enableKeyboard ? 0 : undefined,
                onKeydown,
              },
              [
                renderHeader(),
                props.showSettings ? renderSettings() : null,
                h(
                  'div',
                  {
                    class: ['mejiro-reader-body', { 'has-chapter-panel': showChapterPanel.value }],
                  },
                  [
                    showChapterPanel.value && epub.epub.value
                      ? h(MejiroChapterNav, {
                          epub: epub.epub.value,
                          chapterIndex: activeChapter.value,
                          variant: 'panel',
                          'onUpdate:chapterIndex': jumpToChapter,
                        })
                      : null,
                    renderBody(),
                    renderSheet(),
                  ],
                ),
                renderFooter(),
                // Hidden file input for the header "Open" button.
                h('input', {
                  ref: fileInputEl,
                  type: 'file',
                  accept: '.epub',
                  hidden: true,
                  onChange: (e: Event) => {
                    const target = e.target as HTMLInputElement;
                    const file = target.files?.[0];
                    // Cleared so picking the same file again still fires `change`.
                    target.value = '';
                    if (file) void epub.loadFile(file);
                  },
                }),
                h(
                  'div',
                  { class: 'mejiro-reader-sr-only', role: 'status', 'aria-live': 'polite' },
                  spreadCtx.count.value > 0
                    ? formatMessage(resolvedMessages.value.spreadAnnouncement, {
                        spread: spreadCtx.index.value + 1,
                        total: spreadCtx.count.value,
                      })
                    : '',
                ),
              ],
            ),
        },
      );
    };
  },
});

/** Props accepted by {@link MejiroReader}. */
export type MejiroReaderProps = InstanceType<typeof MejiroReader>['$props'];
