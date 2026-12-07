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
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  sameSettingValue,
  storageWriteError,
} from './persistence.js';

const EMPTY_SETTINGS: ReaderSettings = { options: {}, preferences: {}, pagePadding: {} };

const OPTION_KEYS = [
  'fontFamily',
  'fontSize',
  'lineSpacing',
  'kinsoku',
  'enableHanging',
  'letterSpacing',
  'showRuby',
] as const satisfies readonly (keyof EditableSettings)[];
const PREFERENCE_KEYS = [
  'turnEffect',
  'paperColor',
  'inkColor',
  'paperTexture',
  'autoTurnSeconds',
] as const satisfies readonly (keyof MejiroReaderPreferences)[];
const PADDING_KEYS = [
  'paddingX',
  'paddingY',
  'paddingBottom',
] as const satisfies readonly (keyof PagePadding)[];

type Group = Record<string, unknown>;

/** `base` with the `patch` keys laid over it; a key whose value is `undefined` is removed. */
function overlay<T extends object>(base: T, patch: Partial<T>): T {
  const next = { ...base } as Group;
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) delete next[key];
    else next[key] = value;
  }
  return next as T;
}

/**
 * The `keys` of `next` that differ from `current`, as a patch for the stored
 * group. A key `next` lacks while `stored` holds it maps to `undefined` (removal).
 */
function groupPatch<T extends object>(
  keys: readonly (keyof T & string)[],
  next: Partial<T>,
  current: Partial<T>,
  stored: Partial<T>,
): Partial<T> {
  const patch: Group = {};
  for (const key of keys) {
    const value = next[key];
    if (value === undefined) {
      if (stored[key] !== undefined) patch[key] = undefined;
    } else if (!sameSettingValue(value, current[key])) {
      patch[key] = value;
    }
  }
  return patch as Partial<T>;
}

/** Returns `value`, or the previous object when `value` has the same content. */
function useStableByContent<T>(value: T): T {
  const json = JSON.stringify(value);
  const ref = useRef({ json, value });
  if (ref.current.json !== json) ref.current = { json, value };
  return ref.current.value;
}

/** Options for {@link useReaderSettings}. */
export interface UseReaderSettingsOptions {
  /** Storage key, e.g. `mejiro:settings`; one key usually serves every book. */
  key: string;
  /**
   * Storage backend. Defaults to `window.localStorage` when available.
   * SSR consumers can omit this and the hook will fall back to in-memory.
   * The latest reference is always used, so an object literal recreated on
   * every render is safe — only `key` triggers a re-hydration.
   */
  storage?: MejiroStorage;
  /**
   * Debounce delay (ms): the latest value is written this long after the last
   * change. A pending write is flushed on page hide, key change and unmount.
   * Negative and non-finite values fall back to the default.
   * @defaultValue 250
   */
  debounceMs?: number;
  /**
   * Settings in effect for every key the reader has not changed. Read on every
   * render and never stored, so a default that changes — a larger `fontSize`
   * on a phone, say — applies at once wherever the reader kept the default.
   */
  defaults?: Partial<ReaderSettings>;
  /**
   * Called with the stored settings after `update()` or `clear()`. Use to
   * mirror them to a server alongside the local `storage`. Not invoked on
   * initial hydration or when the `key` changes.
   */
  onSettingsChange?: (next: ReaderSettings) => void;
  /**
   * Receives a storage failure: `storage-read-failed` or `storage-corrupt` when
   * hydrating (the settings start empty, and the stored value is left alone
   * until the next `update()`), `storage-write-failed` when a write or removal
   * throws (the in-memory settings are kept). Without it the error goes to
   * `console.warn`.
   */
  onError?: (error: MejiroError) => void;
}

/** Props {@link useReaderSettings} hands to `MejiroReader`. */
export interface ReaderSettingsReaderProps {
  /** The effective type settings. */
  options: Partial<BookOptions>;
  /** Stores the type settings the reader changed. */
  onOptionsChange: (options: Partial<BookOptions>) => void;
  /** The effective appearance preferences. */
  preferences: MejiroReaderPreferences;
  /** Stores the preferences the reader changed. */
  onPreferencesChange: (preferences: MejiroReaderPreferences) => void;
  /** The effective page margins. */
  pageGeometry: FitPageSizeOptions;
  /** Stores the margins the reader changed. */
  onPageGeometryChange: (pageGeometry: FitPageSizeOptions) => void;
}

/** Return value of {@link useReaderSettings}. */
export interface UseReaderSettingsReturn {
  /** Settings in effect: `defaults` with the stored settings laid over them, group by group and key by key. */
  settings: ReaderSettings;
  /**
   * Stores the given keys, group by group, over the stored settings (debounced).
   * A key whose value is `undefined` is removed, so it follows `defaults` again.
   */
  update(patch: Partial<ReaderSettings>): void;
  /** Removes the stored settings; every key follows `defaults` again. */
  clear(): void;
  /** Props to spread on `MejiroReader`: `<MejiroReader {...settings.readerProps} />`. */
  readerProps: ReaderSettingsReaderProps;
}

/**
 * Persistence helper for the reader's settings: type settings, appearance
 * preferences and page margins. Stores only the keys the reader changed, so
 * every other key follows `defaults`. Group objects and `readerProps` keep
 * their identity while their content is unchanged, so an inline `defaults`
 * is safe.
 *
 * ```tsx
 * const compact = useCompactViewport();
 * const settings = useReaderSettings({
 *   key: 'mejiro:settings',
 *   defaults: { options: { fontSize: compact ? 18 : 16 } },
 * });
 *
 * <MejiroReader epub={book} {...settings.readerProps} />
 * ```
 */
export function useReaderSettings(options: UseReaderSettingsOptions): UseReaderSettingsReturn {
  const { key } = options;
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

  // The value is kept with the key it was read for, so a key change is
  // re-hydrated in the same render instead of one commit late.
  const [hydrated, setHydrated] = useState<HydratedValue<ReaderSettings>>(() =>
    hydrateStorage(storage, key, parseReaderSettings, EMPTY_SETTINGS),
  );
  let stored = hydrated.value;
  // Mirrors the latest stored settings so callbacks can derive the next ones
  // outside a state updater.
  const storedRef = useRef(stored);
  if (hydrated.key !== key) {
    const next = hydrateStorage(storage, key, parseReaderSettings, EMPTY_SETTINGS);
    stored = next.value;
    setHydrated(next);
  }
  storedRef.current = stored;

  // A failed read is reported once, after the render that made it commits.
  const reportedRef = useRef<HydratedValue<ReaderSettings> | null>(null);
  useEffect(() => {
    if (!hydrated.error || reportedRef.current === hydrated) return;
    reportedRef.current = hydrated;
    report(hydrated.error);
  }, [hydrated, report]);

  // Key of the write in flight, so a failure names the slot it targeted.
  const writeKeyRef = useRef(key);
  const pendingRef = useRef<ReturnType<typeof createPendingWrite> | null>(null);
  if (!pendingRef.current) {
    pendingRef.current = createPendingWrite((cause) =>
      report(storageWriteError(writeKeyRef.current, cause)),
    );
  }
  const pending = pendingRef.current;

  // Closing the tab mid-debounce must not lose the last update().
  useEffect(() => flushOnPageHide(pending.flush), [pending]);

  // Unmounting or switching key mid-debounce must not lose the last update(),
  // so the pending write — which targets the key it was scheduled under — is
  // flushed on cleanup.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` is the trigger — each key change runs the previous cleanup.
  useEffect(() => pending.flush, [key, pending]);

  const onChangeRef = useRef(options.onSettingsChange);
  onChangeRef.current = options.onSettingsChange;
  const defaultsRef = useRef(options.defaults);
  defaultsRef.current = options.defaults;

  const effectiveOf = useCallback(
    (from: ReaderSettings): ReaderSettings => ({
      options: { ...defaultsRef.current?.options, ...from.options },
      preferences: { ...defaultsRef.current?.preferences, ...from.preferences },
      pagePadding: { ...defaultsRef.current?.pagePadding, ...from.pagePadding },
    }),
    [],
  );

  const update = useCallback(
    (patch: Partial<ReaderSettings>) => {
      const current = storedRef.current;
      const next: ReaderSettings = {
        options: overlay(current.options, patch.options ?? {}),
        preferences: overlay(current.preferences, patch.preferences ?? {}),
        pagePadding: overlay(current.pagePadding, patch.pagePadding ?? {}),
      };
      storedRef.current = next;
      setHydrated({ key, value: next, error: null });
      const currentStorage = storageRef.current;
      if (currentStorage) {
        pending.schedule(() => {
          writeKeyRef.current = key;
          currentStorage.setItem(key, serializeReaderSettings(next));
        }, debounceMs);
      }
      onChangeRef.current?.(next);
    },
    [key, debounceMs, pending],
  );

  const clear = useCallback(() => {
    storedRef.current = EMPTY_SETTINGS;
    setHydrated({ key, value: EMPTY_SETTINGS, error: null });
    pending.cancel();
    removeStorage(storageRef.current, key, report);
    onChangeRef.current?.(EMPTY_SETTINGS);
  }, [key, pending, report]);

  const effective = effectiveOf(stored);
  const effectiveOptions = useStableByContent(effective.options);
  const effectivePreferences = useStableByContent(effective.preferences);
  const effectivePagePadding = useStableByContent(effective.pagePadding);
  const settings = useMemo<ReaderSettings>(
    () => ({
      options: effectiveOptions,
      preferences: effectivePreferences,
      pagePadding: effectivePagePadding,
    }),
    [effectiveOptions, effectivePreferences, effectivePagePadding],
  );

  // Stable callbacks: they read the latest stored settings and defaults from refs.
  const onOptionsChange = useCallback(
    (next: Partial<BookOptions>) => {
      const current = storedRef.current;
      const patch = groupPatch<EditableSettings>(
        OPTION_KEYS,
        next as Partial<EditableSettings>,
        effectiveOf(current).options,
        current.options,
      );
      // A key `next` lacks is not a removal: the reader reports whole options, not edits.
      for (const k of OPTION_KEYS) if (next[k] === undefined) delete patch[k];
      if (Object.keys(patch).length > 0) update({ options: patch });
    },
    [effectiveOf, update],
  );
  const onPreferencesChange = useCallback(
    (next: MejiroReaderPreferences) => {
      const current = storedRef.current;
      const patch = groupPatch<MejiroReaderPreferences>(
        PREFERENCE_KEYS,
        next,
        effectiveOf(current).preferences,
        current.preferences,
      );
      if (Object.keys(patch).length > 0) update({ preferences: patch });
    },
    [effectiveOf, update],
  );
  const onPageGeometryChange = useCallback(
    (next: FitPageSizeOptions) => {
      const current = storedRef.current;
      const patch = groupPatch<PagePadding>(
        PADDING_KEYS,
        next,
        effectiveOf(current).pagePadding,
        current.pagePadding,
      );
      if (Object.keys(patch).length > 0) update({ pagePadding: patch });
    },
    [effectiveOf, update],
  );

  const readerProps = useMemo<ReaderSettingsReaderProps>(
    () => ({
      options: settings.options as Partial<BookOptions>,
      onOptionsChange,
      preferences: settings.preferences,
      onPreferencesChange,
      pageGeometry: settings.pagePadding,
      onPageGeometryChange,
    }),
    [settings, onOptionsChange, onPreferencesChange, onPageGeometryChange],
  );

  return { settings, update, clear, readerProps };
}
