import type { InChapterAnchor, KinsokuMode } from './types.js';

/** A font choice shown in reader settings UIs. */
export interface FontChoice {
  /** CSS `font-family` value applied to the book. */
  value: string;
  /** Human-readable label shown in the picker. */
  label: string;
}

/** Settings a bundled settings panel edits; each field mirrors the book option of the same name. */
export interface EditableSettings {
  /** CSS font family: a CSS-ready string, or an array of family names. */
  fontFamily: string | readonly string[];
  /** Base font size in pixels. */
  fontSize: number;
  /** Line spacing multiplier. */
  lineSpacing?: number;
  /** Kinsoku processing mode. */
  kinsoku?: KinsokuMode;
  /** Whether hanging punctuation is enabled. */
  enableHanging?: boolean;
  /**
   * Extra space between characters in em, from 0 to {@link LETTER_SPACING_MAX_EM} (0.5); the `MejiroBook`
   * constructor throws `RangeError` / `TypeError` for an invalid value, and `updateOptions` rejects with them.
   * @defaultValue 0
   */
  letterSpacing?: number;
  /** Whether ruby is shown. @defaultValue true */
  showRuby?: boolean;
}

/** Per-page header data used to render the running title and page number. */
export interface PageHeaderData {
  /** Running title. */
  title?: string;
  /** Page number. Hidden when `null`. */
  pageNumber?: number | null;
}

/** How a page turn is animated. `curl` and `slide` overlay the destination page; `fade` and `none` do not. */
export type PageTurnEffect = 'curl' | 'slide' | 'fade' | 'none';

/** Direction in which pages advance: `rtl` for right-bound (vertical) books, `ltr` otherwise. */
export type PageProgressionDirection = 'rtl' | 'ltr';

/** Which way a page turn goes: toward the following page or the preceding one. */
export type TurnDirection = 'next' | 'prev';

/** What starts a text selection: a press-and-drag, or a long press. */
export type SelectionTrigger = 'press' | 'long-press';

/** Shortest interval of automatic page turning, in seconds; a shorter one keeps it off. */
export const AUTO_TURN_MIN_SECONDS = 3;
/** Longest interval of automatic page turning, in seconds; a longer finite one counts as this. */
export const AUTO_TURN_MAX_SECONDS = 120;

/** Slowest speech rate of read-aloud; a lower one counts as this. */
export const READ_ALOUD_RATE_MIN = 0.5;
/** Fastest speech rate of read-aloud; a higher one counts as this. */
export const READ_ALOUD_RATE_MAX = 2;
/** Widest side tap zone, as a fraction of the page surface; a larger ratio counts as this. */
export const TAP_ZONE_SIDE_RATIO_MAX = 0.5;

/** Paper surface texture drawn behind the text. */
export type PaperTexture = 'grain' | 'laid' | 'none';

/**
 * Appearance settings a reader can change. An absent color follows the theme;
 * every other field falls back to its `@defaultValue`.
 */
export interface MejiroReaderPreferences {
  /** Page turn animation. @defaultValue 'fade' */
  turnEffect?: PageTurnEffect;
  /** Paper color as a CSS color. Absent means the theme's paper color. */
  paperColor?: string;
  /** Text color as a CSS color. Absent means the theme's text color. */
  inkColor?: string;
  /** Paper surface texture. @defaultValue 'grain' */
  paperTexture?: PaperTexture;
  /**
   * Seconds between automatic page turns, from {@link AUTO_TURN_MIN_SECONDS} to {@link AUTO_TURN_MAX_SECONDS};
   * larger finite values are treated as the maximum. `null`, absent, a non-finite value or one below the minimum
   * keeps automatic page turning off.
   * @defaultValue null
   */
  autoTurnSeconds?: number | null;
}

/** Page padding in pixels: the space between the page edge and the text. */
export interface PagePadding {
  /** Horizontal padding on each side. */
  paddingX: number;
  /** Padding at the top. */
  paddingY: number;
  /** Padding at the bottom. */
  paddingBottom: number;
}

/** An action a host adds to the text selection menu. */
export interface SelectionMenuItem {
  /** Identifier passed back when the item is chosen. Must not be one of {@link SELECTION_ACTION_IDS}. */
  id: string;
  /** Text shown on the menu item. */
  label: string;
}

/** Rectangle a floating menu points at, in the local coordinates of the element the menu is positioned in. */
export interface MenuAnchorRect {
  /** Distance from the left edge of that element. */
  x: number;
  /** Distance from the top edge of that element. */
  y: number;
  /** Width of the rectangle. */
  width: number;
  /** Height of the rectangle. */
  height: number;
}

/** Half-open range of text inside one chapter, in reading order. */
export interface ReadingAnchorRange {
  /** Zero-based index of the chapter the range lies in. */
  chapterIndex: number;
  /** First position of the range (inclusive). */
  start: InChapterAnchor;
  /** Position just past the last character of the range (exclusive). */
  end: InChapterAnchor;
}

/** The text a reader has selected, with the range it covers. */
export interface ReaderSelection {
  /** The selected text. */
  text: string;
  /** Half-open range of the selection: `end` is the position just past the last selected character. */
  range: ReadingAnchorRange;
}

/** Ids of the built-in selection menu actions; a host action may not reuse them. */
export const SELECTION_ACTION_IDS = Object.freeze([
  'highlight',
  'note',
  'copy',
  'search',
  'remove',
] as const);

/** Highlight colors offered by default, as CSS color strings. */
export const DEFAULT_HIGHLIGHT_COLORS: readonly string[] = Object.freeze([
  'rgba(255, 213, 79, 0.45)',
  'rgba(129, 199, 132, 0.45)',
  'rgba(100, 181, 246, 0.45)',
  'rgba(240, 98, 146, 0.4)',
]);

/**
 * Resolves an EPUB page progression direction to a concrete one.
 *
 * @param pageProgressionDirection - The book's declared direction, if any.
 * @returns `'ltr'` only for `'ltr'`; every other value, including `'default'` and `undefined`, is `'rtl'`.
 */
export function resolvePageProgressionDirection(
  pageProgressionDirection: 'rtl' | 'ltr' | 'default' | undefined,
): PageProgressionDirection {
  return pageProgressionDirection === 'ltr' ? 'ltr' : 'rtl';
}
