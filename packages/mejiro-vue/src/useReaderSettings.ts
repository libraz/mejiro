import {
  type EditableSettings,
  type MejiroError,
  type MejiroReaderPreferences,
  type MejiroStorage,
  type PagePadding,
  parseReaderSettings,
  type ReaderSettings,
  serializeReaderSettings,
} from '@libraz/mejiro';
import type { BookOptions, FitPageSizeOptions } from '@libraz/mejiro/book';
import {
  type ComputedRef,
  computed,
  type MaybeRefOrGetter,
  onScopeDispose,
  type Ref,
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
  sameSettingValue,
  storageWriteError,
  writeStorage,
} from './persistence.js';

/** Options for {@link useReaderSettings}. */
export interface UseReaderSettingsOptions {
  /**
   * Storage key, e.g. `mejiro:settings`; one key usually serves every book. A
   * ref or getter re-hydrates the settings when the key changes; a plain string
   * is read once.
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
   * Settings in effect for every key the reader has not changed. Read
   * reactively and never stored, so a default that changes — a larger
   * `fontSize` on a phone, say — applies at once wherever the reader kept the
   * default.
   */
  defaults?: MaybeRefOrGetter<Partial<ReaderSettings> | undefined>;
  /**
   * Called with the stored settings after `update()` or `clear()`. Not invoked
   * on initial hydration or `key` changes.
   */
  onSettingsChange?: (next: ReaderSettings) => void;
  /**
   * Receives a storage failure: `storage-read-failed` or `storage-corrupt` when
   * hydrating (nothing is stored, and the stored value is left alone until the
   * next change), `storage-write-failed` when a write or removal throws (the
   * in-memory settings are kept). Without it the error goes to `console.warn`.
   */
  onError?: (error: MejiroError) => void;
}

/** Props to bind on `MejiroReader`: `<MejiroReader v-bind="settings.readerProps.value" />`. */
export interface ReaderSettingsReaderProps {
  /** The type settings in effect. */
  options: Partial<BookOptions>;
  /** Stores the type settings the reader changed. */
  'onUpdate:options': (options: Partial<BookOptions>) => void;
  /** The appearance preferences in effect. */
  preferences: MejiroReaderPreferences;
  /** Stores the preferences the reader changed. */
  'onUpdate:preferences': (preferences: MejiroReaderPreferences) => void;
  /** The page margins in effect. */
  pageGeometry: FitPageSizeOptions;
  /** Stores the margins the reader changed. */
  'onUpdate:pageGeometry': (pageGeometry: FitPageSizeOptions) => void;
}

/** Return value of {@link useReaderSettings}. */
export interface UseReaderSettingsReturn {
  /** Settings in effect: `defaults` with the stored settings laid over them, group by group and key by key. */
  settings: Readonly<Ref<ReaderSettings>>;
  /**
   * Stores the given keys, group by group, over the stored settings (debounced
   * by `debounceMs`). A key whose value is `undefined` is removed, so it
   * follows `defaults` again.
   */
  update(patch: Partial<ReaderSettings>): void;
  /** Removes the stored settings; every key follows `defaults` again. */
  clear(): void;
  /** Props to bind on `MejiroReader`: `<MejiroReader v-bind="settings.readerProps.value" />`. */
  readerProps: Readonly<Ref<ReaderSettingsReaderProps>>;
}

const OPTION_KEYS: readonly (keyof EditableSettings)[] = [
  'fontFamily',
  'fontSize',
  'lineSpacing',
  'kinsoku',
  'enableHanging',
  'letterSpacing',
  'showRuby',
];
const PREFERENCE_KEYS: readonly (keyof MejiroReaderPreferences)[] = [
  'turnEffect',
  'paperColor',
  'inkColor',
  'paperTexture',
  'autoTurnSeconds',
];
const PADDING_KEYS: readonly (keyof PagePadding)[] = ['paddingX', 'paddingY', 'paddingBottom'];

function emptySettings(): ReaderSettings {
  return { options: {}, preferences: {}, pagePadding: {} };
}

/** Content of a flat group as a string, independent of key order. */
function contentKey(group: object): string {
  const entries = Object.entries(group).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return JSON.stringify(entries);
}

/** A computed that keeps its previous value while the new one has the same content. */
function stableComputed<T extends object>(get: () => T): ComputedRef<T> {
  let last: T | undefined;
  let lastKey = '';
  return computed(() => {
    const next = get();
    const key = contentKey(next);
    if (last === undefined || key !== lastKey) {
      last = next;
      lastKey = key;
    }
    return last;
  });
}

/**
 * The `keys` of `next` that differ from `current`, as a patch for the stored
 * group. A key `next` lacks while `stored` holds it maps to `undefined` (removal).
 */
function groupPatch<T extends object>(
  keys: readonly (keyof T)[],
  next: Partial<T>,
  current: Partial<T>,
  stored: Partial<T>,
): Partial<T> {
  const patch: Partial<T> = {};
  for (const key of keys) {
    const value = next[key];
    if (value === undefined) {
      if (stored[key] !== undefined) patch[key] = undefined;
    } else if (!sameSettingValue(value, current[key])) {
      patch[key] = value;
    }
  }
  return patch;
}

/** Lays `patch` over `base`; a key whose value is `undefined` is removed. */
function overlay<T extends object>(base: T, patch: Partial<T> | undefined): T {
  const next = { ...base };
  if (!patch) return next;
  for (const key of Object.keys(patch) as (keyof T)[]) {
    if (patch[key] === undefined) delete next[key];
    else next[key] = patch[key] as T[keyof T];
  }
  return next;
}

/**
 * Persistence helper for what a reader changes about itself: type settings,
 * appearance preferences and page margins. Only the keys the reader changed are
 * stored; every other key follows `defaults`. Bind `readerProps` on
 * `MejiroReader` to wire it up.
 *
 * ```ts
 * const settings = useReaderSettings({ key: 'mejiro:settings' });
 * // <MejiroReader v-bind="settings.readerProps.value" />
 * ```
 */
export function useReaderSettings(options: UseReaderSettingsOptions): UseReaderSettingsReturn {
  const debounceMs = resolveDebounceMs(options.debounceMs, DEFAULT_PERSIST_DEBOUNCE_MS);
  const storage = options.storage ?? resolveDefaultStorage();
  const report = nonFatalReporter(options.onError);
  let key = toValue(options.key);

  const stored = shallowRef<ReaderSettings>(
    readStorage(storage, key, parseReaderSettings, emptySettings(), report),
  );
  // Key of the write in flight, so a failure names the slot it targeted.
  let writeKey = key;
  const pending = createPendingWrite((cause) => report(storageWriteError(writeKey, cause)));

  watch(
    () => toValue(options.key),
    (next) => {
      // A write scheduled under the previous key must land there, not in the new slot.
      pending.flush();
      key = next;
      stored.value = readStorage(storage, next, parseReaderSettings, emptySettings(), report);
    },
  );

  const effectiveOptions = stableComputed<Partial<EditableSettings>>(() => ({
    ...toValue(options.defaults)?.options,
    ...stored.value.options,
  }));
  const effectivePreferences = stableComputed<MejiroReaderPreferences>(() => ({
    ...toValue(options.defaults)?.preferences,
    ...stored.value.preferences,
  }));
  const effectivePadding = stableComputed<Partial<PagePadding>>(() => ({
    ...toValue(options.defaults)?.pagePadding,
    ...stored.value.pagePadding,
  }));

  const settings = computed<ReaderSettings>(() => ({
    options: effectiveOptions.value,
    preferences: effectivePreferences.value,
    pagePadding: effectivePadding.value,
  }));

  function update(patch: Partial<ReaderSettings>): void {
    const current = stored.value;
    const next: ReaderSettings = {
      options: overlay(current.options, patch.options),
      preferences: overlay(current.preferences, patch.preferences),
      pagePadding: overlay(current.pagePadding, patch.pagePadding),
    };
    stored.value = next;
    if (storage) {
      const keyAtSave = key;
      writeKey = keyAtSave;
      pending.schedule(() => {
        writeStorage(storage, keyAtSave, serializeReaderSettings(next), report);
      }, debounceMs);
    }
    options.onSettingsChange?.(next);
  }

  function clear(): void {
    const next = emptySettings();
    stored.value = next;
    pending.cancel();
    removeStorage(storage, key, report);
    options.onSettingsChange?.(next);
  }

  function reportGroup<K extends keyof ReaderSettings>(
    group: K,
    keys: readonly (keyof ReaderSettings[K])[],
    next: Partial<ReaderSettings[K]>,
    current: Partial<ReaderSettings[K]>,
    dropMissing = false,
  ): void {
    const patch = groupPatch(keys, next, current, stored.value[group]);
    // A key `next` lacks is not a removal for options: the reader reports whole options, not edits.
    if (dropMissing) for (const k of keys) if (next[k] === undefined) delete patch[k];
    if (Object.keys(patch).length > 0) update({ [group]: patch });
  }

  const readerProps = computed<ReaderSettingsReaderProps>(() => ({
    options: effectiveOptions.value,
    'onUpdate:options': (next) =>
      reportGroup('options', OPTION_KEYS, next, effectiveOptions.value, true),
    preferences: effectivePreferences.value,
    'onUpdate:preferences': (next) =>
      reportGroup('preferences', PREFERENCE_KEYS, next, effectivePreferences.value),
    pageGeometry: effectivePadding.value,
    'onUpdate:pageGeometry': (next) =>
      reportGroup('pagePadding', PADDING_KEYS, next, effectivePadding.value),
  }));

  // Closing the tab or disposing the scope mid-debounce must not lose the last change.
  const detachPageHide = flushOnPageHide(pending.flush);
  onScopeDispose(() => {
    detachPageHide();
    pending.flush();
  });

  return { settings, update, clear, readerProps };
}
