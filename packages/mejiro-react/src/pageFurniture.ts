/** @file Page furniture helpers: clock detection, blank-page furniture and the clock text. */
import type { MejiroPageFurniture, ResolvedPageFurniture } from '@libraz/mejiro/render';

/** Whether any line of `furniture` shows the clock. */
export function furnitureShowsClock(furniture: MejiroPageFurniture | undefined): boolean {
  if (!furniture) return false;
  return [furniture.header, furniture.footer].some(
    (line) =>
      line != null &&
      [line.left, line.right].some((items) => Array.isArray(items) && items.includes('clock')),
  );
}

/** Furniture of a page the spread leaves blank: the declared lines, with no text. */
export function blankFurniture(furniture: MejiroPageFurniture): ResolvedPageFurniture {
  const empty = { left: '', right: '' };
  return { header: furniture.header ? empty : null, footer: furniture.footer ? empty : null };
}

/** Hours and minutes of `date` in `locale`, as the clock item shows them. */
export function formatClock(date: Date, locale: string | undefined): string {
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(date);
}
