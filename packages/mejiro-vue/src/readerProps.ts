/** @file Prop, slot and option types of the Vue `MejiroReader`. */

import type {
  BinaryInput,
  Bookmark,
  MejiroReaderPreferences,
  PagePadding,
  SelectionMenuItem,
} from '@libraz/mejiro';
import type {
  BookOptions,
  BookOptionsPatch,
  FitPageSizeOptions,
  ManuscriptChapter,
  ReadingAnchor,
} from '@libraz/mejiro/book';
import type { EpubBook, EpubParseLimits, ManuscriptDialect } from '@libraz/mejiro/epub';
import type { MejiroPageFurniture, MejiroTapZones, PageNumberDisplay } from '@libraz/mejiro/render';
import type { MejiroLocale, MejiroMessages } from './i18n.js';
import type { EditableSettings, FontChoice } from './MejiroSettingsPanel.js';
import type { ReaderAnnotation } from './MejiroSpread.js';
import type { FetchEpubOptions } from './useEpub.js';

/**
 * Where {@link MejiroReader} places its chapter navigation: the header
 * dropdown (`'select'`), the side chapter list (`'panel'`), both, or neither.
 */
export type MejiroChapterNavMode = 'select' | 'panel' | 'both' | 'none';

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

/**
 * Props {@link MejiroReader} takes whatever the book source is.
 *
 * A `showXxx` prop adds a visible control; an `enableXxx` prop turns on an
 * input behaviour.
 *
 * The position props come in value / event pairs (`chapterIndex` /
 * `update:chapterIndex`, `spreadIndex` / `update:spreadIndex`, `anchor` /
 * `update:anchor`, bound with `v-model:chapter-index`, `v-model:spread-index`
 * and `v-model:anchor`). A value without a listener on its event is the
 * initial position; with one the pair is controlled: the reader reports each
 * navigation through the event and shows the value it is given, returning to
 * it when the host keeps it unchanged (an absent index reads as 0). When
 * `anchor` is given it decides the chapter and spread, and `chapterIndex` /
 * `spreadIndex` are not read.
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
   * Chapter to show. The initial chapter unless `update:chapterIndex` is
   * listened to (`v-model:chapter-index`), which makes it controlled. An
   * uncontrolled chapter resets to 0 when the book changes. @defaultValue 0
   */
  chapterIndex?: number;
  /**
   * Layout spread to show — always a spread of the chapter layout, also in
   * single-page mode, where the spread opens on its right page (the first in
   * reading order). The initial spread unless `update:spreadIndex` is listened
   * to (`v-model:spread-index`), which makes it controlled. Turning from the
   * right to the left page of one spread in single-page mode keeps the spread,
   * so `update:spreadIndex` does not fire; follow `anchor` for page-level
   * changes. A spread index does not survive a re-layout; use `anchor` to keep a
   * reading position. @defaultValue 0
   */
  spreadIndex?: number;
  /**
   * Reading position to show. When given, it decides the chapter and spread
   * and `chapterIndex` / `spreadIndex` are not read. The initial position
   * unless one of the three position events is listened to: any of them makes
   * the reader hold the anchor. `update:anchor` carries the anchor at the start of the text the
   * reader moves to, on each move of the visible page(s) or chapter.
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
