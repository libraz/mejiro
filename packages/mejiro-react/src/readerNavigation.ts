/** @file Pure navigation helpers of the React reader: position indices, scroll targets and the pending-anchor resolver. */

import { normalizeText } from '@libraz/mejiro';
import type { ChapterLayout, ReadingAnchor } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import type { UseSpreadReturn } from './useSpread.js';

/** A position prop read as an index: non-finite values read as 0, fractions truncate, negatives clamp to 0. */
export function positionIndex(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.trunc(value));
}

/** Navigation index that opens layout spread `spreadIndex`: its right page in single mode. */
export function navigationIndexOfSpread(spreadIndex: number, single: boolean): number {
  return single ? spreadIndex * 2 : spreadIndex;
}

/** Layout spread shown at navigation index `index`. */
export function spreadIndexOfNavigation(index: number, single: boolean): number {
  return single ? Math.floor(index / 2) : index;
}

/**
 * Page a scroll-mode reader asks the view to show: the page a user scroll
 * settled on while it still belongs to the current position, else the first
 * page of that position. The Vue MejiroReader carries an identical copy.
 */
export function scrollTargetPage(
  spread: Pick<UseSpreadReturn, 'index' | 'firstPage' | 'indexOfPage'>,
  userPage: number | null,
): number {
  return userPage != null && spread.indexOfPage(userPage) === spread.index
    ? userPage
    : spread.firstPage;
}

/** Anchor just past the last character of `chapter`, counted in NFC code points as anchors are. */
export function chapterEndAnchor(
  chapter: EpubBook['chapters'][number],
  chapterIndex: number,
): ReadingAnchor {
  const last = chapter.paragraphs.length - 1;
  if (last < 0) return { chapterIndex, paragraphIndex: 0, charIndex: 0 };
  const length = [...normalizeText(chapter.paragraphs[last].text)].length;
  return { chapterIndex, paragraphIndex: last, charIndex: length };
}

/** Clamps a chapter index into `book`'s chapters; any index stands while no book is shown. */
export function clampChapter(index: number, book: EpubBook | null): number {
  if (!book) return index;
  return Math.max(0, Math.min(book.chapters.length - 1, index));
}

/**
 * What a pending anchor resolves against. `book` is null while none is shown or
 * one is loading; `layout` must be null unless built for `chapterIndex` of `book`.
 */
export interface AnchorTarget {
  book: EpubBook | null;
  chapterIndex: number;
  layout: ChapterLayout | null;
}

/**
 * Sole owner of the pending anchor request; the Vue MejiroReader carries an
 * identical copy. Every request settles exactly once: applied, unresolvable
 * (its chapter or position does not exist in the shown book), superseded by a
 * newer request, or disposed. A request made before a book is shown waits for
 * one; one that moves the spread settles on the next update, once the spread
 * is shown. `report` says whether the move counts as navigation the host is
 * told about, or as the reader applying a position it was given.
 */
export function createAnchorResolver(nav: {
  goToChapter: (chapterIndex: number) => void;
  /** Shows the position holding `pageIndex`; returns whether that changes the shown position. */
  goToPage: (pageIndex: number, report: boolean) => boolean;
}): {
  request: (anchor: ReadingAnchor, target: AnchorTarget, report: boolean) => Promise<void>;
  update: (target: AnchorTarget) => void;
  pending: () => boolean;
  dispose: () => void;
} {
  let pending: {
    anchor: ReadingAnchor;
    resolve: () => void;
    report: boolean;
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
      // Asked once: a host driving a controlled chapter may decline.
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
    if (loc && nav.goToPage(loc.pageIndex, current.report)) {
      current.moved = true;
      return;
    }
    settle();
  };
  return {
    request: (anchor, target, report) =>
      new Promise<void>((resolve) => {
        settle();
        pending = { anchor, resolve, report, chapterRequested: false, moved: false };
        update(target);
      }),
    update,
    pending: () => pending !== null,
    dispose: settle,
  };
}
