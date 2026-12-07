/** @file Tracker that turns successive reader states into lifecycle events for the Vue `MejiroReader`. */

import type { InChapterAnchor, ReadingAnchor } from '@libraz/mejiro/book';

/** Receivers for the lifecycle events {@link createLifecycleTracker} decides to fire. */
export interface LifecycleSink {
  spreadIndexChange: (chapterIndex: number, spreadIndex: number) => void;
  chapterFinished: (chapterIndex: number) => void;
  pageRead: (anchor: ReadingAnchor, dwellMs: number) => void;
}

/** A settled reader state as {@link createLifecycleTracker} reads it. */
export interface LifecycleView {
  /** Navigation index on screen. */
  index: number;
  /** Number of navigation positions. */
  count: number;
  /** Layout spread on screen. */
  spreadIndex: number;
  /** Start of the first visible page. */
  anchor: InChapterAnchor | null;
}

/**
 * Decides spreadIndexChange / chapterFinished / page-read from successive reader
 * states; the React MejiroReader follows the same algorithm.
 *
 * A state is skipped while `view` is null (it must be null unless the layout
 * was built for `chapterIndex` of `book`) or while `settled` is false (a
 * position the host controls is still being applied). The first settled
 * position of each `book` is the baseline and emits nothing; afterwards each
 * change of navigation position emits one page-read, a change of layout spread
 *  one spreadIndexChange, and reaching the last position one chapterFinished. A
 * re-layout that keeps the position emits nothing.
 */
export function createLifecycleTracker(
  sink: LifecycleSink,
): (book: unknown, chapterIndex: number, view: LifecycleView | null, settled: boolean) => void {
  let lastBook: unknown = null;
  let last: { chapterIndex: number; index: number; spreadIndex: number } | null = null;
  let dwell: { anchor: ReadingAnchor; ts: number } | null = null;
  return (book, chapterIndex, view, settled) => {
    if (!(view && settled)) return;
    if (book !== lastBook) {
      lastBook = book;
      last = null;
      dwell = null;
    }
    if (last && last.chapterIndex === chapterIndex && last.index === view.index) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const previous = last;
    if (previous && dwell) sink.pageRead(dwell.anchor, now - dwell.ts);
    dwell = view.anchor ? { anchor: { chapterIndex, ...view.anchor }, ts: now } : null;
    last = { chapterIndex, index: view.index, spreadIndex: view.spreadIndex };
    if (!previous) return;
    if (previous.chapterIndex !== chapterIndex || previous.spreadIndex !== view.spreadIndex) {
      sink.spreadIndexChange(chapterIndex, view.spreadIndex);
    }
    if (view.index === view.count - 1) sink.chapterFinished(chapterIndex);
  };
}
