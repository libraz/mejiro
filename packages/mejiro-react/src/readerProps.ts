/** @file Public prop, mode and theme types of the React reader. */

import type {
  AnnotationInput,
  AnnotationPatch,
  BinaryInput,
  Bookmark,
  BookmarkInput,
  MejiroReaderFeatures,
  MejiroReaderPreferences,
  PagePadding,
  ReaderSelection,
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
import type { ReactNode } from 'react';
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

/**
 * Context passed to a {@link MejiroReaderCommonProps.renderSettings} render prop.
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
  /**
   * Merges a settings change into the book options and re-flows the chapter.
   * When the host controls `options`, the merged value is only reported through
   * the change callback.
   */
  update: (patch: BookOptionsPatch) => void;
  /** Whether the settings panel is currently open. */
  open: boolean;
  /** Toggles the settings panel open/closed (same as the header button). */
  toggle: () => void;
  /** Current reader preferences (page turn, auto turn, paper and ink colors, paper texture). */
  preferences: MejiroReaderPreferences;
  /**
   * Merges the patch into the reader preferences. When the host controls
   * `preferences`, the merged value is only reported through the change
   * callback.
   */
  updatePreferences: (patch: Partial<MejiroReaderPreferences>) => void;
  /** Page padding in effect, in pixels. */
  pagePadding: PagePadding;
  /**
   * Merges the patch into the page padding and re-lays out the chapter. When
   * the host controls `pageGeometry`, the merged value, `pageGeometry` with the
   * patch applied, is only reported through the change callback.
   */
  updatePagePadding: (patch: Partial<PagePadding>) => void;
}

/**
 * Props shared across every {@link MejiroReader} source mode.
 *
 * A `showXxx` prop adds a visible control; an `enableXxx` prop turns on an
 * input behaviour.
 *
 * The position props come in value / handler pairs (`chapterIndex` /
 * `onChapterIndexChange`, `spreadIndex` / `onSpreadIndexChange`, `anchor` /
 * `onAnchorChange`). A value without its handler is the initial position; with
 * its handler the pair is controlled: the reader reports each navigation
 * through the handler and shows the value it is given, returning to it when
 * the host keeps it unchanged (an absent index reads as 0). When `anchor` is
 * given it decides the chapter and spread, and `chapterIndex` / `spreadIndex`
 * are not read.
 */
export interface MejiroReaderCommonProps {
  /**
   * Book options. Optional — defaults to {@link DEFAULT_BOOK_OPTIONS}
   * (`serif` 16px, line spacing 1.8, strict kinsoku, hanging punctuation on);
   * the keys given here override those defaults.
   *
   * The keys `MejiroBook.updateOptions` accepts follow this prop by content;
   * the construction-only keys (`strictFontCheck`, `analyzer`, …) are read
   * once, when the reader mounts. Page turn, auto turn and paper are
   * `preferences`; page padding is `pageGeometry`. With
   * {@link MejiroReaderCommonProps.onOptionsChange} it is controlled.
   */
  options?: Partial<BookOptions>;
  /**
   * Called with the whole next options value — `options` with the change laid
   * over it — when the reader changes the type settings: from the settings panel,
   * the settings slot's `update`, or the handle's `updateOptions`. Passing it
   * makes {@link MejiroReaderCommonProps.options} controlled: the change is only
   * reported, and the reader lays out what `options` holds.
   */
  onOptionsChange?: (options: Partial<BookOptions>) => void;
  /**
   * Which controls and input behaviours are on; see {@link MejiroReaderFeatures}
   * for each key and its default. A key left out keeps its default, e.g.
   * `features={{ bookmarks: true, search: true }}`.
   */
  features?: MejiroReaderFeatures;
  /**
   * Page-geometry overrides forwarded to `MejiroBook.fitPageSize`. Use to
   * tune how the spread is sized inside the surface — most usefully to shrink
   * the reserved margins so the pages fill their frame, e.g.
   * `pageGeometry={{ gutterOffset: 0, headerOffset: 0 }}`. Also accepts
   * `aspect`, `minWidth`, `minHeight`, `maxHeight`, and the page padding;
   * omitted fields fall back to the built-in defaults. Type settings are
   * `options`; page turn, auto turn and paper are `preferences`.
   */
  pageGeometry?: FitPageSizeOptions;
  /** Font choices for the settings panel. */
  fonts?: readonly FontChoice[];
  /**
   * Chapter to show. The initial chapter unless
   * {@link MejiroReaderCommonProps.onChapterIndexChange} is given, which
   * makes it controlled. An uncontrolled chapter resets to 0 when the book
   * changes. @defaultValue 0
   */
  chapterIndex?: number;
  /**
   * Called with the chapter the reader moves to. Passing it makes
   * {@link MejiroReaderCommonProps.chapterIndex} controlled.
   */
  onChapterIndexChange?: (chapterIndex: number) => void;
  /**
   * Layout spread to show — always a spread of the chapter layout, also in
   * single-page mode, where the spread opens on its right page (the first in
   * reading order). The initial spread unless
   * {@link MejiroReaderCommonProps.onSpreadIndexChange} is given, which makes
   * it controlled. A spread index does not survive a re-layout; use `anchor`
   * to keep a reading position. @defaultValue 0
   */
  spreadIndex?: number;
  /**
   * Called with the layout spread the reader moves to. Turning from the right
   * to the left page of one spread in single-page mode keeps the spread, so it
   * does not fire; follow `onAnchorChange` for page-level changes. Passing it
   * makes {@link MejiroReaderCommonProps.spreadIndex} controlled.
   */
  onSpreadIndexChange?: (spreadIndex: number) => void;
  /**
   * Reading position to show. When given, it decides the chapter and spread
   * and `chapterIndex` / `spreadIndex` are not read. The initial position
   * unless one of the three position handlers is given: any of them makes the
   * reader hold the anchor.
   */
  anchor?: ReadingAnchor | null;
  /**
   * Called with the anchor at the start of the text the reader moves to, on
   * each move of the visible page(s) or chapter. Passing it makes
   * {@link MejiroReaderCommonProps.anchor} controlled. Pair with
   * `useReadingPosition` to persist the position.
   */
  onAnchorChange?: (anchor: ReadingAnchor) => void;
  /**
   * Visual theme preset, or `{ name, override }` to layer custom
   * CSS variables on top of a preset. The selected name is reflected as
   * `data-mejiro-theme` on the reader root, which the bundled CSS uses to swap
   * palettes.
   * @defaultValue 'light'
   */
  theme?: MejiroTheme;
  /**
   * Reading-flow mode. `paginated` (default) shows one spread at a time;
   * `scroll` stacks every page in the chapter inside a vertical scroller.
   * @defaultValue 'paginated'
   */
  mode?: MejiroReaderMode;
  /**
   * Spread layout. `double` (default) renders two pages; `single` renders one
   * page at a time; `auto` flips to `single` for portrait viewports, keeping
   * the page on screen visible.
   * @defaultValue 'double'
   */
  spreadMode?: MejiroSpreadMode;
  /**
   * How the reader sizes itself in its container. `fill` (default) fills the
   * container height and letterboxes the spread; `width` makes the reader
   * self-size — it derives its height from its width and the page aspect, so an
   * embedding host only has to constrain the width (no height/aspect magic
   * numbers, no letterbox). In `width` mode the reserved `gutterOffset` /
   * `headerOffset` default to 0 so the spread fills edge-to-edge; override via
   * {@link MejiroReaderCommonProps.pageGeometry} if you still want them. @defaultValue 'fill'
   */
  fit?: MejiroReaderFit;
  /**
   * Give a phone-sized viewport wholly to the page: the header and settings
   * panel float over the page instead of taking room above it, and start
   * hidden; a tap on the center of the spread shows them. Larger viewports
   * are unaffected. Ignored without
   * `features.surfaceTap`, since nothing could then bring
   * the chrome back. @defaultValue false
   */
  immersive?: boolean;
  /**
   * Static fallback rendered while the layout is still hydrating. Pair with
   * {@link renderEpubStatic} to ship server-rendered vertical text that
   * search engines and slow connections can see before the client reader
   * is ready.
   */
  fallback?: ReactNode;
  /**
   * Extra options merged into the EPUB `fetch` call (URL mode). Useful for
   * sending bearer tokens or cookies.
   */
  fetchOptions?: RequestInit;
  /**
   * Resource limits applied while parsing an EPUB the reader loads itself
   * (URL mode and the drop zone / file picker). Untrusted files reach this
   * component directly, so hosts that accept them should tighten the
   * defaults here.
   */
  limits?: Partial<EpubParseLimits>;
  /**
   * Custom EPUB fetcher used in place of the global `fetch`; resolves to the
   * raw bytes. `options.signal` aborts when the load is superseded or the
   * reader unmounts. Overrides {@link MejiroReaderCommonProps.fetchOptions}
   * when set.
   */
  fetchEpub?: (url: string, options: FetchEpubOptions) => Promise<BinaryInput>;
  /**
   * Built-in locale for UI strings (`'en'` / `'ja'`). Pair with `messages`
   * to override individual strings. Defaults to the nearest `MejiroI18nProvider`
   * locale, or `'en'` without one.
   */
  locale?: MejiroLocale;
  /**
   * Partial override of the message catalog. Merged on top of the catalog
   * selected by `locale`. Useful for projects that ship their own UI strings
   * without re-implementing every label.
   */
  messages?: Partial<MejiroMessages>;
  /**
   * Header title text. The header — chapter select, stats, Open / Image /
   * Settings buttons — is drawn only when a title or a
   * {@link MejiroReaderCommonProps.logo} is given.
   */
  title?: string;
  /** Header subtitle, shown under the title. @defaultValue `messages.logoSubtitle` */
  subtitle?: string;
  /**
   * Header slot replacing the default logo block (title + subtitle). Giving
   * it draws the header; pass `null` to draw the header without a logo.
   */
  logo?: ReactNode;
  /**
   * Where to render the built-in chapter navigation; `'none'` renders
   * neither. The `'select'` dropdown sits in the header.
   * @defaultValue 'select'
   */
  chapterNavMode?: MejiroChapterNavMode;
  /**
   * Replaces the built-in settings controls with custom UI while keeping the
   * panel chrome and its open/close accordion. Receives a
   * {@link MejiroReaderSettingsSlot} wired to the live reader, so a host can
   * build its own settings form without a parallel `options` shadow. The header
   * "Settings" button still toggles the panel. `features.settings` remains the
   * on/off switch.
   */
  renderSettings?: (slot: MejiroReaderSettingsSlot) => ReactNode;
  /**
   * Which page of a spread shows its page number in the running head.
   * `'both'` numbers each page (right = odd, left = even), `'right'` /
   * `'left'` number only that side, `'none'` hides them (the
   * `features.pageIndicator` "n / total" badge is
   * independent). A declared {@link MejiroReaderCommonProps.pageFurniture}
   * header replaces the default running head, these numbers with it.
   * @defaultValue 'both'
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
   * colors, paper texture. Without a
   * {@link MejiroReaderCommonProps.onPreferencesChange} listener it is read
   * once, at mount, as the initial value; with one it is controlled. The
   * built-in settings panel edits them. The `curl`, `slide` and `none` effects
   * apply in `paginated` mode; under `prefers-reduced-motion: reduce`, `curl`
   * and `slide` turn without motion. Type settings are `options`; page padding
   * is `pageGeometry`.
   * @defaultValue `{}`
   */
  preferences?: MejiroReaderPreferences;
  /**
   * Called with the whole next preferences value when the reader changes it.
   * Passing it makes {@link MejiroReaderCommonProps.preferences} controlled.
   */
  onPreferencesChange?: (preferences: MejiroReaderPreferences) => void;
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
   * Called with the next page geometry when the settings panel edits a margin:
   * {@link MejiroReaderCommonProps.pageGeometry} with the edited padding
   * merged in. Passing it leaves the margins to the host, which applies an
   * edit by passing that geometry back; without it the reader keeps the edits
   * itself, on top of `pageGeometry`.
   */
  onPageGeometryChange?: (pageGeometry: FitPageSizeOptions) => void;
  /** Bookmarks listed in the bookmark sheet. Pair with `useBookmarks`. @defaultValue `[]` */
  bookmarks?: readonly Bookmark[];
  /** Called with the current position and the text there when the user bookmarks the page. */
  onBookmarkAdd?: (input: BookmarkInput) => void;
  /** Called with the id of the bookmark the user removes; without it the list has no remove control. */
  onBookmarkRemove?: (id: string) => void;
  /**
   * Host-defined items appended to the selection menu (a dictionary, a web
   * search, …). Items reusing a built-in id or an earlier id are dropped.
   * @defaultValue `[]`
   */
  selectionActions?: readonly SelectionMenuItem[];
  /** Called with the id of the chosen host item and the selection it applies to. */
  onSelectionAction?: (id: string, selection: ReaderSelection) => void;
  /**
   * Highlight colors offered in the selection and highlight menus; the first is
   * used when no swatch is picked. An empty array means the defaults.
   * @defaultValue `DEFAULT_HIGHLIGHT_COLORS`
   */
  highlightColors?: readonly string[];
  /**
   * Called with a new highlight (with a note when made through the note
   * editor). Without it the selection menu offers no highlight or note.
   */
  onAnnotationAdd?: (input: AnnotationInput) => void;
  /**
   * Called with the id of a highlight and its new color or note, from the
   * highlight menu. The menu's note item and color swatches are drawn only when
   * this is given.
   */
  onAnnotationUpdate?: (id: string, patch: AnnotationPatch) => void;
  /**
   * Called with the id of the highlight the user deletes, from its menu or the
   * highlight list. The menu's delete item, the list's delete controls and the
   * note editor's delete button are drawn only when this is given.
   */
  onAnnotationRemove?: (id: string) => void;

  /** Called after a successful EPUB load. */
  onLoad?: (epub: EpubBook) => void;
  /**
   * Called when loading or parsing an EPUB fails, and when applying an option
   * change fails (such as a font that measures as a fallback under
   * `strictFontCheck`; without it, a font that fails to load is not an error).
   * Also called with a `MejiroError` when the copy action fails
   * (`environment-unsupported` without the Clipboard API, `clipboard-failed`
   * when the write is refused) and when read aloud fails
   * (`environment-unsupported` without speech synthesis, `speech-failed`).
   * Without it these failures are dropped.
   */
  onError?: (error: Error) => void;
  /**
   * Called when the reader moves from one position to another within the
   * shown book (a change of chapter or navigation position). Receives the
   * anchor of the position that was just left and the dwell time in
   * milliseconds (computed via `performance.now()`). A book swap and unmount
   * do not report the position being left. Useful for engagement analytics.
   */
  onPageRead?: (anchor: ReadingAnchor, dwellMs: number) => void;
  /**
   * Called with the chapter index when the reader reaches the last position
   * of a chapter. Same trigger as the `chapterFinished` event on
   * {@link MejiroReaderHandle.subscribe}.
   */
  onChapterFinished?: (chapterIndex: number) => void;
}

/**
 * Parsed-source variant: render a pre-parsed `EpubBook`. Pass `null` to
 * render an empty reader (e.g. while the book is still loading on the host).
 */
export interface MejiroReaderParsedProps extends MejiroReaderCommonProps {
  /** Pre-parsed EPUB. Cannot be combined with `epubUrl` / `manuscript`. */
  epub: EpubBook | null;
  /** Not accepted alongside `epub`. */
  epubUrl?: never;
  /** Not accepted alongside `epub`. */
  manuscript?: never;
}

/**
 * URL-source variant: the reader fetches and parses the EPUB itself.
 * Use this for "just open this book" scenarios.
 */
export interface MejiroReaderUrlProps extends MejiroReaderCommonProps {
  /** EPUB URL, fetched on mount and whenever it changes. Cannot be combined with `epub` / `manuscript`. */
  epubUrl: string;
  /** Not accepted alongside `epubUrl`. */
  epub?: never;
  /** Not accepted alongside `epubUrl`. */
  manuscript?: never;
}

/**
 * Picker-source variant: the reader exposes its drop zone / file picker.
 * Neither `epub` nor `epubUrl` is supplied — useful for free-form viewers
 * that accept user-supplied books.
 */
export interface MejiroReaderPickerProps extends MejiroReaderCommonProps {
  /** Not accepted by the picker source. */
  epub?: never;
  /** Not accepted by the picker source. */
  epubUrl?: never;
  /** Not accepted by the picker source. */
  manuscript?: never;
}

/**
 * Manuscript-source variant: render manuscript chapters directly without an
 * EPUB ZIP round-trip. Designed for live preview in custom manuscript editors;
 * each chapter body is split into paragraphs on blank lines and run through
 * {@link parseManuscript} before layout.
 */
export interface MejiroReaderManuscriptProps extends MejiroReaderCommonProps {
  /** Manuscript chapters to render. Cannot be combined with `epub` / `epubUrl`. */
  manuscript: readonly ManuscriptChapter[];
  /** Manuscript notation dialect. @defaultValue `'mejiro'` */
  dialect?: ManuscriptDialect;
  /** Not accepted alongside `manuscript`. */
  epub?: never;
  /** Not accepted alongside `manuscript`. */
  epubUrl?: never;
}

/**
 * Props for {@link MejiroReader}. Discriminated union of the four source
 * modes — TypeScript prevents passing more than one source at once.
 */
export type MejiroReaderProps =
  | MejiroReaderParsedProps
  | MejiroReaderUrlProps
  | MejiroReaderPickerProps
  | MejiroReaderManuscriptProps;
