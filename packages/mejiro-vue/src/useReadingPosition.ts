import {
  type MejiroError,
  type MejiroStorage,
  parseReadingPosition,
  type ReadingAnchor,
  serializeReadingPosition,
} from '@libraz/mejiro';
import {
  computed,
  type MaybeRefOrGetter,
  onScopeDispose,
  type Ref,
  shallowReadonly,
  shallowRef,
  toValue,
  watch,
} from 'vue';
import { nonFatalReporter } from './errors.js';
import {
  createPendingWrite,
  DEFAULT_PERSIST_DEBOUNCE_MS,
  flushOnPageHide,
  readStorage,
  removeStorage,
  resolveDebounceMs,
  resolveDefaultStorage,
  snapAnchor,
  storageWriteError,
  writeStorage,
} from './persistence.js';

/** Options for {@link useReadingPosition}. */
export interface UseReadingPositionOptions {
  /**
   * Storage key — usually scoped per-book (e.g. `mejiro:position:${bookId}`).
   * A ref or getter re-hydrates the position when the key changes; a plain
   * string is read once.
   */
  key: MaybeRefOrGetter<string>;
  /**
   * Storage backend. Defaults to `window.localStorage` when available.
   * SSR consumers can omit this and the composable will fall back to in-memory.
   * It is read once at setup.
   */
  storage?: MejiroStorage;
  /**
   * Debounce delay (ms): the latest value is written this long after the last
   * change. A pending write is flushed on page hide, key change and scope
   * dispose. Negative and non-finite values fall back to the default.
   * @defaultValue 250
   */
  debounceMs?: number;
  /**
   * Called immediately after `save()` (with the new anchor) or `clear()`
   * (with `null`). Use to mirror the position to a server alongside the
   * local `storage`. Not invoked on initial hydration or `key` changes.
   */
  onPositionChange?: (next: ReadingAnchor | null) => void;
  /**
   * Receives a storage failure: `storage-read-failed` or `storage-corrupt` when
   * hydrating (the position starts as `null`, and the stored value is left
   * alone until the next `save()`), `storage-write-failed` when a write or
   * removal throws (the in-memory position is kept). Without it the error goes
   * to `console.warn`.
   */
  onError?: (error: MejiroError) => void;
}

/** Return value of {@link useReadingPosition}. */
export interface UseReadingPositionReturn {
  /** Most recently persisted position, or `null` if none. Change it through `save` / `clear`. */
  position: Readonly<Ref<ReadingAnchor | null>>;
  /**
   * Persist a new position (debounced by `debounceMs`). Positions are floored
   * and clamped to 0..`Number.MAX_SAFE_INTEGER` (`NaN` counts as 0), so the
   * stored position always parses back; `position` reports the snapped value.
   */
  save(next: ReadingAnchor): void;
  /** Remove the persisted position. */
  clear(): void;
  /** Props to bind on `MejiroReader`: `<MejiroReader v-bind="reading.readerProps.value" />`. */
  readerProps: Readonly<Ref<ReadingPositionReaderProps>>;
}

/** Props to bind on `MejiroReader`: `<MejiroReader v-bind="reading.readerProps.value" />`. */
export interface ReadingPositionReaderProps {
  /** The saved position the reader opens at. */
  anchor: ReadingAnchor | null;
  /** Saves the first page on screen as it changes. */
  'onUpdate:anchor': (anchor: ReadingAnchor) => void;
}

/**
 * Persistence helper for reader state. Returns the saved anchor and a
 * debounced saver. Pair with {@link MejiroReaderHandle.goToAnchor} and
 * {@link MejiroReaderHandle.subscribe} (`spreadIndexChange`) for exact
 * reflow-safe restore.
 *
 * Every stored layout {@link parseReadingPosition} reads is accepted; a stored
 * position that only names a chapter resumes at the start of that chapter.
 */
export function useReadingPosition(options: UseReadingPositionOptions): UseReadingPositionReturn {
  const debounceMs = resolveDebounceMs(options.debounceMs, DEFAULT_PERSIST_DEBOUNCE_MS);
  const storage = options.storage ?? resolveDefaultStorage();
  const report = nonFatalReporter(options.onError);
  let key = toValue(options.key);

  const position = shallowRef<ReadingAnchor | null>(
    readStorage(storage, key, parseReadingPosition, null, report),
  );
  // Key of the write in flight, so a failure names the slot it targeted.
  let writeKey = key;
  const pending = createPendingWrite((cause) => report(storageWriteError(writeKey, cause)));

  watch(
    () => toValue(options.key),
    (next) => {
      // A write scheduled under the previous key must land there, not in the new book's slot.
      pending.flush();
      key = next;
      position.value = readStorage(storage, next, parseReadingPosition, null, report);
    },
  );

  function save(anchor: ReadingAnchor): void {
    const next = snapAnchor(anchor);
    position.value = next;
    if (storage) {
      const keyAtSave = key;
      writeKey = keyAtSave;
      pending.schedule(() => {
        writeStorage(storage, keyAtSave, serializeReadingPosition(next), report);
      }, debounceMs);
    }
    options.onPositionChange?.(next);
  }

  function clear(): void {
    position.value = null;
    pending.cancel();
    removeStorage(storage, key, report);
    options.onPositionChange?.(null);
  }

  // Closing the tab or disposing the scope mid-debounce must not lose the last save().
  const detachPageHide = flushOnPageHide(pending.flush);
  onScopeDispose(() => {
    detachPageHide();
    pending.flush();
  });

  const readerProps = computed<ReadingPositionReaderProps>(() => ({
    anchor: position.value,
    'onUpdate:anchor': save,
  }));

  return { position: shallowReadonly(position), save, clear, readerProps };
}
