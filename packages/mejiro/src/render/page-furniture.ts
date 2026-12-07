import { formatMessage, type MejiroMessages } from '../i18n.js';

/** A piece of information shown in the page header or footer. */
export type PageFurnitureItem =
  | 'bookTitle'
  | 'chapterTitle'
  | 'pageNumber'
  | 'remainingPageCount'
  | 'percent'
  | 'clock';

/**
 * Items of one header or footer line, by physical side. Both pages of a spread draw the same line; it is not
 * mirrored.
 */
export interface PageFurnitureLine {
  /** Items on the left side, in order. */
  left?: readonly PageFurnitureItem[];
  /** Items on the right side, in order. */
  right?: readonly PageFurnitureItem[];
}

/**
 * Declares the header and footer content of a page. An undefined header keeps the default running head; an
 * undefined footer draws nothing. Pass `header: {}` for an empty header.
 */
export interface MejiroPageFurniture {
  /** Header line. */
  header?: PageFurnitureLine;
  /** Footer line. */
  footer?: PageFurnitureLine;
}

/** The text of one resolved line. */
export interface PageFurnitureText {
  /** Text of the left side; empty when it has no items. */
  left: string;
  /** Text of the right side; empty when it has no items. */
  right: string;
}

/** Resolved header and footer; a line is `null` when it was not declared. */
export interface ResolvedPageFurniture {
  /** Header text; `null` means the default running head is used. */
  header: PageFurnitureText | null;
  /** Footer text. */
  footer: PageFurnitureText | null;
}

/** Values the furniture items are drawn from. */
export interface PageFurnitureContext {
  /** Book title. */
  bookTitle: string;
  /** Title of the current chapter. */
  chapterTitle: string;
  /** Page number within the current chapter, one-based. A non-finite value skips the item; others are floored and raised to at least 1. */
  pageNumber: number;
  /** Pages remaining in the current chapter. A non-finite value skips the item; others are floored and raised to at least 0. */
  remainingPageCount: number;
  /** Progress through the whole book; clamped to 0..100. `null` or a non-finite value means it cannot be computed. */
  percent: number | null;
  /** Formatted time of day. */
  clock: string;
  /** Catalog used to format `remainingPageCount` and `percent`. */
  messages: MejiroMessages;
}

const ITEM_SEPARATOR = '\u3000';

function itemText(item: unknown, context: PageFurnitureContext): string {
  switch (item) {
    case 'bookTitle':
      return context.bookTitle;
    case 'chapterTitle':
      return context.chapterTitle;
    case 'pageNumber':
      return Number.isFinite(context.pageNumber)
        ? String(Math.max(1, Math.floor(context.pageNumber)))
        : '';
    case 'remainingPageCount':
      return Number.isFinite(context.remainingPageCount)
        ? formatMessage(context.messages.remainingPages, {
            count: Math.max(0, Math.floor(context.remainingPageCount)),
          })
        : '';
    case 'percent':
      return context.percent === null || !Number.isFinite(context.percent)
        ? ''
        : formatMessage(context.messages.progressPercent, {
            percent: Math.round(Math.min(100, Math.max(0, context.percent))),
          });
    case 'clock':
      return context.clock;
    default:
      return '';
  }
}

function sideText(items: unknown, context: PageFurnitureContext): string {
  if (!Array.isArray(items)) return '';
  return items
    .map((item) => itemText(item, context))
    .filter((text) => text !== '')
    .join(ITEM_SEPARATOR);
}

function lineText(
  line: PageFurnitureLine | undefined,
  context: PageFurnitureContext,
): PageFurnitureText | null {
  if (line === undefined || line === null) return null;
  return { left: sideText(line.left, context), right: sideText(line.right, context) };
}

/**
 * Turns a furniture declaration into header and footer text.
 *
 * Items are joined with an ideographic space. An item whose text is empty, a `percent` of `null` or non-finite
 * and an unknown item are skipped; a repeated item is kept.
 *
 * @param furniture - The declaration.
 * @param context - Values to draw the items from.
 * @returns Resolved lines; an undeclared line is `null`, and a declared line with no content has empty sides.
 */
export function resolvePageFurniture(
  furniture: MejiroPageFurniture,
  context: PageFurnitureContext,
): ResolvedPageFurniture {
  return {
    header: lineText(furniture.header, context),
    footer: lineText(furniture.footer, context),
  };
}
