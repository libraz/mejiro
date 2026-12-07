import type { KinsokuMode, ReadingAnchor } from './types.js';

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
  /** Extra space between characters in em, from 0 to 0.5. @defaultValue 0 */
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

/** Paper surface texture drawn behind the text. */
export type PaperTexture = 'grain' | 'laid' | 'none';

/** Appearance settings a reader can change; every field falls back to the theme when absent. */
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
   * Seconds between automatic page turns, from 3 to 120; larger values are treated as 120.
   * `null`, absent, or a value below 3 turns automatic page turning off.
   * @defaultValue null
   */
  autoTurnSeconds?: number | null;
}

/** Page margins in pixels. */
export interface PagePadding {
  /** Left and right margin. */
  paddingX: number;
  /** Top margin. */
  paddingY: number;
  /** Bottom margin. */
  paddingBottom: number;
}

/** An action a host adds to the text selection menu. */
export interface SelectionMenuItem {
  /** Identifier passed back when the item is chosen. Must not be one of {@link SELECTION_ACTION_IDS}. */
  id: string;
  /** Text shown on the menu item. */
  label: string;
}

/** Rectangle a floating menu is anchored to, in the local coordinates of the page element. */
export interface MenuAnchorRect {
  /** Distance from the left edge. */
  left: number;
  /** Distance from the top edge. */
  top: number;
  /** Width of the rectangle. */
  width: number;
  /** Height of the rectangle. */
  height: number;
}

/** Half-open range of reading anchors. */
export interface ReadingAnchorRange {
  /** First position of the range (inclusive). */
  start: ReadingAnchor;
  /** Position just past the last character of the range (exclusive). */
  end: ReadingAnchor;
}

/** The text a reader has selected, with the range it covers. */
export interface ReaderSelection {
  /** The selected text. */
  text: string;
  /** Half-open range of the selection: `end` is the position just past the last selected character. */
  range: ReadingAnchorRange;
}

/** Ids of the built-in selection menu actions; a host action may not reuse them. */
export const SELECTION_ACTION_IDS = ['highlight', 'note', 'copy', 'find', 'remove'] as const;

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
 * @param direction - The book's declared direction, if any.
 * @returns `'ltr'` only for `'ltr'`; every other value, including `'default'` and `undefined`, is `'rtl'`.
 */
export function resolvePageProgressionDirection(
  direction: 'rtl' | 'ltr' | 'default' | undefined,
): PageProgressionDirection {
  return direction === 'ltr' ? 'ltr' : 'rtl';
}
