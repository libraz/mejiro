/** @file The reader's own stack of earlier positions, cleared when the book changes. */
import type { ReadingAnchor } from '@libraz/mejiro/book';
import { shallowRef, type WatchSource, watch } from 'vue';

/** Most positions the back stack keeps; the oldest goes first. */
const BACK_STACK_LIMIT = 20;

/** Inputs of {@link useBackStack}. */
export interface UseBackStackOptions {
  /** Start of the text on the position shown, or `null` while none is known. */
  current: () => ReadingAnchor | null;
  /** Moves the reader to `anchor`. */
  request: (anchor: ReadingAnchor) => Promise<void>;
  /** The stack is emptied whenever this changes. */
  reset: WatchSource<unknown>;
}

/** Return value of {@link useBackStack}. */
export interface UseBackStackReturn {
  /** Whether a position is recorded to return to. */
  canGoBack: () => boolean;
  /** Records the position shown. */
  remember: () => void;
  /** Records the position shown, then moves to `anchor`. */
  jumpTo: (anchor: ReadingAnchor) => Promise<void>;
  /** Returns to the last recorded position; does nothing when there is none. */
  goBack: () => Promise<void>;
}

/** Keeps the positions a jump left, so the reader can return to them. */
export function useBackStack(options: UseBackStackOptions): UseBackStackReturn {
  const stack = shallowRef<readonly ReadingAnchor[]>([]);
  watch(options.reset, () => {
    stack.value = [];
  });
  function remember(): void {
    const here = options.current();
    if (here) stack.value = [...stack.value, here].slice(-BACK_STACK_LIMIT);
  }
  function jumpTo(anchor: ReadingAnchor): Promise<void> {
    remember();
    return options.request(anchor);
  }
  function goBack(): Promise<void> {
    const entries = stack.value;
    const last = entries[entries.length - 1];
    if (!last) return Promise.resolve();
    stack.value = entries.slice(0, -1);
    return options.request(last);
  }
  return { canGoBack: () => stack.value.length > 0, remember, jumpTo, goBack };
}
