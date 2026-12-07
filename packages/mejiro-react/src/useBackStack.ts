/** @file Positions left by jumps, kept for the book they belong to. */
import type { ReadingAnchor } from '@libraz/mejiro/book';
import { useCallback, useRef, useState } from 'react';

/** Most positions the back stack keeps; a jump past it drops the oldest. */
export const BACK_STACK_LIMIT = 20;

export const NO_ANCHORS: readonly ReadingAnchor[] = [];

/** Inputs of {@link useBackStack}. */
export interface UseBackStackOptions {
  /** Identity of the shown book; the stack is empty for any other book. */
  bookKey: unknown;
  /** The position on screen, or `null` when none can be read. */
  currentAnchor: () => ReadingAnchor | null;
  /** Opens a position. */
  requestAnchor: (anchor: ReadingAnchor) => Promise<void>;
}

/** Return value of {@link useBackStack}. */
export interface UseBackStackReturn {
  /** Positions of the shown book, oldest first. */
  anchors: readonly ReadingAnchor[];
  /** Pushes the position on screen onto the stack. */
  remember: () => void;
  /** Whether a position is waiting; reads the stack as of the last push or pop, not the last render. */
  canGoBack: () => boolean;
  /** Pops the newest position and opens it; resolves at once when the stack is empty. */
  goBack: () => Promise<void>;
}

/** Back stack of jumps, scoped to `bookKey`. */
export function useBackStack(options: UseBackStackOptions): UseBackStackReturn {
  const { bookKey, requestAnchor } = options;
  const [backStack, setBackStack] = useState<{ book: unknown; anchors: readonly ReadingAnchor[] }>({
    book: bookKey,
    anchors: NO_ANCHORS,
  });
  const anchors = backStack.book === bookKey ? backStack.anchors : NO_ANCHORS;
  const anchorsRef = useRef(anchors);
  anchorsRef.current = anchors;
  const bookKeyRef = useRef(bookKey);
  bookKeyRef.current = bookKey;
  const currentAnchorRef = useRef(options.currentAnchor);
  currentAnchorRef.current = options.currentAnchor;

  const remember = useCallback((): void => {
    const current = currentAnchorRef.current();
    if (!current) return;
    const next = [...anchorsRef.current, current].slice(-BACK_STACK_LIMIT);
    anchorsRef.current = next;
    setBackStack({ book: bookKeyRef.current, anchors: next });
  }, []);

  const goBack = useCallback((): Promise<void> => {
    const stack = anchorsRef.current;
    const anchor = stack[stack.length - 1];
    if (!anchor) return Promise.resolve();
    const rest = stack.slice(0, -1);
    anchorsRef.current = rest;
    setBackStack({ book: bookKeyRef.current, anchors: rest });
    return requestAnchor(anchor);
  }, [requestAnchor]);

  const canGoBack = useCallback((): boolean => anchorsRef.current.length > 0, []);

  return { anchors, remember, canGoBack, goBack };
}
