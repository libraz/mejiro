import type { MejiroError, MejiroStorage } from '@libraz/mejiro';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createPendingWrite,
  DEFAULT_PERSIST_DEBOUNCE_MS,
  flushOnPageHide,
  type HydratedValue,
  hydrateStorage,
  removeStorage,
  reportStorageError,
  resolveDebounceMs,
  resolveDefaultStorage,
  type StorageErrorHandler,
  storageWriteError,
} from './persistence.js';

/** What {@link usePersistedList} needs from the hook that owns the list. */
interface PersistedListOptions<T extends { id: string }> {
  key: string;
  storage?: MejiroStorage;
  debounceMs?: number;
  /** Parses and sorts a stored value; `null` when it cannot be read. Must be a stable reference. */
  parse(raw: string | null): readonly T[] | null;
  /** Must be a stable reference. */
  serialize(items: readonly T[]): string;
  onChange?: (next: readonly T[]) => void;
  onError?: StorageErrorHandler;
}

/** The list and the mutation plumbing the owning hook builds `add` / `update` on. */
interface PersistedList<T extends { id: string }> {
  items: readonly T[];
  /** Latest list, readable from mutations without waiting for a render. */
  getItems(): readonly T[];
  /** Replaces the in-memory list. */
  applyNext(next: readonly T[]): void;
  /** Schedules the debounced write of `next` and reports it to `onChange`. */
  commit(next: readonly T[]): void;
  remove(id: string): void;
  clear(): void;
}

/**
 * Key-scoped, debounced persistence of an id-keyed list, shared by the
 * bookmark and annotation hooks. Internal: not re-exported from the package entry.
 */
export function usePersistedList<T extends { id: string }>(
  options: PersistedListOptions<T>,
): PersistedList<T> {
  const { key, parse, serialize } = options;
  const debounceMs = resolveDebounceMs(options.debounceMs, DEFAULT_PERSIST_DEBOUNCE_MS);
  const storage = options.storage ?? resolveDefaultStorage();

  const storageRef = useRef(storage);
  storageRef.current = storage;
  const onErrorRef = useRef(options.onError);
  onErrorRef.current = options.onError;
  const report = useCallback(
    (error: MejiroError) => reportStorageError(onErrorRef.current, error),
    [],
  );

  // The list is kept with the key it was read for, so a key change is
  // re-hydrated in the same render instead of one commit late.
  const [hydrated, setHydrated] = useState<HydratedValue<readonly T[]>>(() =>
    hydrateStorage(storage, key, parse, []),
  );
  let items = hydrated.value;

  // Mirrors the latest list so mutations can derive the next one outside the
  // state updater — updaters must stay pure (they run twice in StrictMode).
  const itemsRef = useRef(items);
  if (hydrated.key !== key) {
    const next = hydrateStorage(storage, key, parse, []);
    items = next.value;
    itemsRef.current = items;
    setHydrated(next);
  }

  // A failed read is reported once, after the render that made it commits.
  const reportedRef = useRef<HydratedValue<readonly T[]> | null>(null);
  useEffect(() => {
    if (!hydrated.error || reportedRef.current === hydrated) return;
    reportedRef.current = hydrated;
    report(hydrated.error);
  }, [hydrated, report]);

  const applyNext = useCallback(
    (next: readonly T[]) => {
      itemsRef.current = next;
      setHydrated({ key, value: next, error: null });
    },
    [key],
  );

  // Key of the write in flight, so a failure names the slot it targeted.
  const writeKeyRef = useRef(key);
  const pendingRef = useRef<ReturnType<typeof createPendingWrite> | null>(null);
  if (!pendingRef.current) {
    pendingRef.current = createPendingWrite((cause) =>
      report(storageWriteError(writeKeyRef.current, cause)),
    );
  }
  const pending = pendingRef.current;

  // Closing the tab mid-debounce must not lose the last mutation.
  useEffect(() => flushOnPageHide(pending.flush), [pending]);

  // Unmounting or switching book mid-debounce must not lose the last mutation,
  // so the pending write — which targets the key it was scheduled under — is
  // flushed on cleanup.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` is the trigger — each key change runs the previous cleanup.
  useEffect(() => pending.flush, [key, pending]);

  const onChangeRef = useRef(options.onChange);
  onChangeRef.current = options.onChange;

  const commit = useCallback(
    (next: readonly T[]) => {
      const currentStorage = storageRef.current;
      if (currentStorage) {
        pending.schedule(() => {
          writeKeyRef.current = key;
          currentStorage.setItem(key, serialize(next));
        }, debounceMs);
      }
      onChangeRef.current?.(next);
    },
    [key, debounceMs, pending, serialize],
  );

  const getItems = useCallback(() => itemsRef.current, []);

  const remove = useCallback(
    (id: string) => {
      const current = itemsRef.current;
      const next = current.filter((item) => item.id !== id);
      if (next.length === current.length) return;
      applyNext(next);
      commit(next);
    },
    [commit, applyNext],
  );

  const clear = useCallback(() => {
    if (itemsRef.current.length === 0) return;
    applyNext([]);
    pending.cancel();
    removeStorage(storageRef.current, key, report);
    onChangeRef.current?.([]);
  }, [key, pending, applyNext, report]);

  return { items, getItems, applyNext, commit, remove, clear };
}
