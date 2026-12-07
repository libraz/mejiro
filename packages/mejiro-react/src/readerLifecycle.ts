/** @file Decides the reader lifecycle events (spread change, chapter finished, page read) from successive reader states. */

import type { InChapterAnchor, ReadingAnchor } from '@libraz/mejiro/book';

/** Receivers for the lifecycle events {@link createLifecycleTracker} decides to fire. */
export interface LifecycleSink {
  spreadIndexChange: (chapterIndex: number, spreadIndex: number) => void;
  chapterFinished: (chapterIndex: number) => void;
  pageRead: (anchor: ReadingAnchor, dwellMs: number) => void;
}

/** What the tracker reads from a settled reader state. */
export interface LifecycleView {
  /** Number of navigation positions. */
  count: number;
  /** Layout spread holding the first visible page. */
  spreadIndex: number;
  /** Start of the first visible page. */
  anchor: InChapterAnchor | null;
}

/**
 * Decides spreadIndexChange / chapterFinished / page-read from successive
 * reader states; the Vue MejiroReader carries an identical copy.
 *
 * A state is skipped while `view` is null (it must be null unless the layout
 * was built for `chapterIndex` of `book`) or while `hold` is set (a position
 * still being applied). The first settled position of each `book` is the
 * baseline and emits nothing; afterwards each change of navigation position
 * reports the page read, a change of (chapter, layout spread) emits
 * spreadIndexChange, and reaching the last position emits chapterFinished. A
 * re-layout that keeps the position emits nothing.
 */
export function createLifecycleTracker(
  sink: LifecycleSink,
): (
  book: unknown,
  chapterIndex: number,
  index: number,
  view: LifecycleView | null,
  hold: boolean,
) => void {
  let lastBook: unknown = null;
  let last: { chapterIndex: number; index: number; spreadIndex: number } | null = null;
  let dwell: { anchor: ReadingAnchor; ts: number } | null = null;
  return (book, chapterIndex, index, view, hold) => {
    if (!view || hold) return;
    if (book !== lastBook) {
      lastBook = book;
      last = null;
      dwell = null;
    }
    if (last && last.chapterIndex === chapterIndex && last.index === index) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const previous = last;
    if (previous && dwell) sink.pageRead(dwell.anchor, now - dwell.ts);
    const inCh = view.anchor;
    dwell = inCh ? { anchor: { chapterIndex, ...inCh }, ts: now } : null;
    last = { chapterIndex, index, spreadIndex: view.spreadIndex };
    if (!previous) return;
    if (previous.chapterIndex !== chapterIndex || previous.spreadIndex !== view.spreadIndex) {
      sink.spreadIndexChange(chapterIndex, view.spreadIndex);
    }
    if (index === view.count - 1) sink.chapterFinished(chapterIndex);
  };
}
