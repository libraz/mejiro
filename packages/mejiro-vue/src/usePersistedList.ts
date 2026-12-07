import type { MejiroError, MejiroStorage } from '@libraz/mejiro';
import {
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
  storageWriteError,
  writeStorage,
} from './persistence.js';

/** Configuration of {@link usePersistedList}. */
export interface PersistedListConfig<T extends { id: string }> {
  key: MaybeRefOrGetter<string>;
  storage?: MejiroStorage;
  debounceMs?: number;
  onError?: (error: MejiroError) => void;
  /** Called after each mutation with the new list; not on hydration or key change. */
  onChange?: (next: readonly T[]) => void;
  /** Parses and sorts a stored list; `null` when it is unreadable. */
  parse: (raw: string | null) => readonly T[] | null;
  serialize: (list: readonly T[]) => string;
  sort: (list: readonly T[]) => readonly T[];
}

/** Return value of {@link usePersistedList}. */
export interface PersistedList<T extends { id: string }> {
  items: Readonly<Ref<readonly T[]>>;
  /** Inserts `item`, replacing any entry with the same id. */
  put(item: T): void;
  remove(id: string): void;
  /** Replaces the entry with `id`, in place, by `change(entry)`; no-op when there is none. */
  update(id: string, change: (item: T) => T): void;
  clear(): void;
}

/**
 * Debounced, key-scoped persistence of a sorted list of `{ id }` records.
 * The list is always replaced wholesale; a shallow ref keeps elements plain
 * (structured-cloneable) for `onChange` and consumers.
 */
export function usePersistedList<T extends { id: string }>(
  config: PersistedListConfig<T>,
): PersistedList<T> {
  const debounceMs = resolveDebounceMs(config.debounceMs, DEFAULT_PERSIST_DEBOUNCE_MS);
  const storage = config.storage ?? resolveDefaultStorage();
  const report = nonFatalReporter(config.onError);

  const items = shallowRef<readonly T[]>(
    readStorage(storage, toValue(config.key), config.parse, [], report),
  );
  // Key of the write in flight, so a failure names the slot it targeted.
  let writeKey = toValue(config.key);
  const pending = createPendingWrite((cause) => report(storageWriteError(writeKey, cause)));

  watch(
    () => toValue(config.key),
    (next) => {
      // A write scheduled under the previous key must land there, not in the new book's slot.
      pending.flush();
      items.value = readStorage(storage, next, config.parse, [], report);
    },
  );

  // Closing the tab or disposing the scope mid-debounce must not lose the last mutation.
  const detachPageHide = flushOnPageHide(pending.flush);
  onScopeDispose(() => {
    detachPageHide();
    pending.flush();
  });

  function commit(next: readonly T[]): void {
    if (storage) {
      const keyAtCommit = toValue(config.key);
      writeKey = keyAtCommit;
      pending.schedule(() => {
        writeStorage(storage, keyAtCommit, config.serialize(next), report);
      }, debounceMs);
    }
    config.onChange?.(next);
  }

  function put(item: T): void {
    const others = items.value.filter((existing) => existing.id !== item.id);
    const next = config.sort([...others, item]);
    items.value = next;
    commit(next);
  }

  function remove(id: string): void {
    const next = items.value.filter((item) => item.id !== id);
    if (next.length !== items.value.length) {
      items.value = next;
      commit(next);
    }
  }

  function update(id: string, change: (item: T) => T): void {
    let changed = false;
    const next = items.value.map((item) => {
      if (item.id !== id) return item;
      changed = true;
      return { ...change(item), id };
    });
    if (changed) {
      const sorted = config.sort(next);
      items.value = sorted;
      commit(sorted);
    }
  }

  function clear(): void {
    if (items.value.length === 0) return;
    items.value = [];
    pending.cancel();
    removeStorage(storage, toValue(config.key), report);
    config.onChange?.([]);
  }

  return { items: shallowReadonly(items), put, remove, update, clear };
}
