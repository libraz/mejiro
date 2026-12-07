/** @file Types of the imperative handle and lifecycle events of the Vue `MejiroReader`. */

import type { ReadingAnchorRange } from '@libraz/mejiro';
import type { BookOptionsPatch, ReadingAnchor } from '@libraz/mejiro/book';

/** Spread-level position returned by {@link MejiroReaderHandle.getSpreadPosition}. */
export interface SpreadPosition {
  /** Zero-based index of the current chapter. */
  chapterIndex: number;
  /** Zero-based index of the layout spread on screen, whatever the spread mode. */
  spreadIndex: number;
  /** Number of spreads in the current chapter's layout. */
  spreadCount: number;
  /** Number of pages in the current chapter's layout. */
  pageCount: number;
}

/** Payload of the `spreadIndexChange` reader event. */
export interface MejiroReaderSpreadIndexChangeEvent {
  /** Zero-based index of the chapter shown. */
  chapterIndex: number;
  /** Zero-based index of the layout spread now on screen. */
  spreadIndex: number;
}

/** Payload of the `turnStart` reader event. */
export interface MejiroReaderTurnStartEvent {
  /** Navigation position the turn leaves: a page in single-page mode, a spread otherwise. */
  from: number;
}

/** Payload of the `turnEnd` reader event. */
export interface MejiroReaderTurnEndEvent {
  /** Navigation position the turn landed on: a page in single-page mode, a spread otherwise. */
  to: number;
}

/** Payload of the `chapterFinished` reader event. */
export interface MejiroReaderChapterFinishedEvent {
  /** Zero-based index of the chapter whose last position was reached. */
  chapterIndex: number;
}

/**
 * Event payloads emitted by {@link MejiroReaderHandle.subscribe}.
 *
 * Each property maps an event name to its listener signature. An event that
 * has an emit twin is named after it in camelCase.
 */
export interface MejiroReaderEventMap {
  /** Fires once the reader shows another layout spread or chapter. */
  spreadIndexChange: (payload: MejiroReaderSpreadIndexChangeEvent) => void;
  /** Fires when a turn animation begins (before the new position is shown). */
  turnStart: (payload: MejiroReaderTurnStartEvent) => void;
  /** Fires after a turn animation completes (the new position is now shown). */
  turnEnd: (payload: MejiroReaderTurnEndEvent) => void;
  /** Fires when the reader reaches the last position of the current chapter. */
  chapterFinished: (payload: MejiroReaderChapterFinishedEvent) => void;
}

/** Imperative handle exposed via `ref` on {@link MejiroReader}. */
export interface MejiroReaderHandle {
  /**
   * Turn to a layout spread, clamped to `[0, spreadCount − 1]`. In single-page
   * mode the spread's right page (first in reading order) is shown.
   *
   * @throws RangeError If `spreadIndex` is not a finite integer.
   */
  goToSpread(spreadIndex: number): void;
  /** Advance one position (a page in single-page mode, a spread otherwise). */
  next(): void;
  /** Go back one position. */
  prev(): void;
  /** Jump to a chapter (clamped to the book's chapters), at its first spread. */
  goToChapter(chapterIndex: number): void;
  /** Read the current spread-level position. */
  getSpreadPosition(): SpreadPosition;
  /**
   * Navigate to a {@link ReadingAnchor}. If the chapter differs from the
   * current one, the chapter is switched first; once the new layout is
   * ready the anchor is resolved and the matching spread is opened. A call
   * made before the book has loaded is applied once it has.
   *
   * Returns a promise that resolves once the spread has been applied, or
   * without moving when the anchor's chapter or position does not exist in the
   * book. If another `goToAnchor` is invoked before the previous one settles,
   * the earlier promise resolves immediately (superseded). Resolves on unmount.
   *
   * Not pushed onto the back stack; only the reader's own jumps are (see
   * {@link MejiroReaderHandle.goBack}).
   */
  goToAnchor(anchor: ReadingAnchor): Promise<void>;
  /**
   * Returns the {@link ReadingAnchor} at the start of the text on the current
   * position, or `null` if the layout is not ready. When an image blocks every
   * page shown, the anchor is where the text resumes after it; `null` again if
   * none follows.
   */
  getAnchor(): ReadingAnchor | null;
  /**
   * Returns the half-open range of text visible on the current position, in
   * the chapter `chapterIndex`, or `null` if the layout is not ready. `end`
   * points at the start of the text on the next position that has any (or
   * the end of the chapter when none does).
   */
  getVisibleRange(): ReadingAnchorRange | null;
  /**
   * Merges `patch` into the book options at runtime, like
   * {@link MejiroBook.updateOptions} — font / size changes re-measure and
   * re-layout asynchronously.
   *
   * Successive calls are coalesced into a single application; the returned
   * promise resolves once that application has settled. A failed application
   * (such as a font that measures as a fallback under `strictFontCheck`) is
   * emitted as `error` rather than rejecting the promise.
   *
   * When an `update:options` listener makes `options` controlled, the merged
   * value is only reported through it and the promise resolves at once.
   */
  updateOptions(patch: BookOptionsPatch): Promise<void>;
  /**
   * Subscribes to a reader lifecycle event. Returns a function that
   * detaches the listener.
   */
  subscribe<E extends keyof MejiroReaderEventMap>(
    event: E,
    listener: MejiroReaderEventMap[E],
  ): () => void;
  /**
   * Returns to the position left by the latest jump (from the page slider,
   * a bookmark, a search hit, the highlight list or a chapter switch in the
   * reader's own navigation), dropping it from the back stack. Page turns are
   * not remembered, and neither are {@link MejiroReaderHandle.goToAnchor}
   * calls: the stack holds only the reader's own jumps. Resolves as
   * `goToAnchor` does, and at once when there is nothing to return to.
   */
  goBack(): Promise<void>;
  /**
   * Whether {@link MejiroReaderHandle.goBack} has a position to return to.
   *
   * The value changes when the reader makes a jump of its own, on `goBack`,
   * and when the book changes, which clears the stack. Re-read it on
   * `spreadIndexChange`, e.g.
   * `reader.subscribe('spreadIndexChange', () => { canGoBack.value = reader.canGoBack(); })`.
   * No event fires for a jump or `goBack` that stays on the spread shown, nor
   * for a book change.
   */
  canGoBack(): boolean;
}

export type { ReadingAnchorRange };
