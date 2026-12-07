/** @file Pure navigation helpers of the reader: position values, scroll targets and the pending-anchor resolver. */

import { toCodepoints } from '@libraz/mejiro';
import type { ChapterLayout, ReadingAnchor } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';

/** Anchor just past the last character of chapter `chapterIndex`. */
export function chapterEndAnchor(book: EpubBook, chapterIndex: number): ReadingAnchor {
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
export function positionValue(value: number | null | undefined): number | undefined {
  if (value == null) return undefined;
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.trunc(value));
}

/**
 * Page a scroll-mode reader asks the view to show: the page a user scroll
 * settled on while it still belongs to the current position, else the first
 * page of that position.
 */
export function scrollTargetPage(
  spread: { index: number; firstPage: number; indexOfPage: (pageIndex: number) => number },
  userPage: number | null,
): number {
  return userPage != null && spread.indexOfPage(userPage) === spread.index
    ? userPage
    : spread.firstPage;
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
 * Sole owner of the pending anchor request. Every request settles exactly
 * once: applied, unresolvable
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
  request: (anchor: ReadingAnchor, target: AnchorTarget, report?: boolean) => Promise<void>;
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
    request: (anchor, target, report = true) =>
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
