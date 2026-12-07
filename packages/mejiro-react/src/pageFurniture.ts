/** @file Page furniture helpers: clock detection, blank-page furniture and the clock text. */
import type { MejiroPageFurniture, ResolvedPageFurniture } from '@libraz/mejiro/render';

/** Whether a furniture declaration shows the clock on any line. */
export function furnitureShowsClock(furniture: MejiroPageFurniture): boolean {
  return [furniture.header, furniture.footer].some((line) =>
    [line?.left, line?.right].some((items) => Array.isArray(items) && items.includes('clock')),
  );
}

/** Furniture of a page the spread leaves blank: the declared lines, with no text. */
export function blankFurniture(furniture: MejiroPageFurniture): ResolvedPageFurniture {
  const empty = { left: '', right: '' };
  return { header: furniture.header ? empty : null, footer: furniture.footer ? empty : null };
}

/** The current time as the page furniture prints it. */
export function formatClock(locale: string | undefined): string {
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' }).format(new Date());
}
