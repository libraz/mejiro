// @vitest-environment happy-dom
/** @jsxImportSource react */

import {
  type MejiroError,
  type MejiroStorage,
  parseReaderSettings,
  type ReaderSettings,
  serializeReaderSettings,
} from '@libraz/mejiro';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useReaderSettings } from '../src/index.js';

function memoryStorage(): MejiroStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

function storedIn(storage: { data: Map<string, string> }, key = 'k'): ReaderSettings | null {
  return parseReaderSettings(storage.data.get(key) ?? null);
}

function seed(storage: MejiroStorage, settings: Partial<ReaderSettings>): void {
  storage.setItem(
    'k',
    serializeReaderSettings({ options: {}, preferences: {}, pagePadding: {}, ...settings }),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useReaderSettings (React)', () => {
  it('hydrates the stored settings', () => {
    const storage = memoryStorage();
    seed(storage, {
      options: { fontSize: 20 },
      preferences: { paperColor: '#fff' },
      pagePadding: { paddingX: 8 },
    });
    const { result } = renderHook(() => useReaderSettings({ key: 'k', storage }));
    expect(result.current.settings).toEqual({
      options: { fontSize: 20 },
      preferences: { paperColor: '#fff' },
      pagePadding: { paddingX: 8 },
    });
    expect(result.current.readerProps.options).toEqual({ fontSize: 20 });
    expect(result.current.readerProps.pageGeometry).toEqual({ paddingX: 8 });
  });

  it('lays the stored settings over the defaults, key by key', () => {
    const storage = memoryStorage();
    seed(storage, { options: { fontSize: 20 } });
    const { result } = renderHook(() =>
      useReaderSettings({
        key: 'k',
        storage,
        defaults: {
          options: { fontSize: 14, lineSpacing: 2 },
          preferences: { turnEffect: 'fade' },
        },
      }),
    );
    expect(result.current.settings.options).toEqual({ fontSize: 20, lineSpacing: 2 });
    expect(result.current.settings.preferences).toEqual({ turnEffect: 'fade' });
  });

  it('stores only the keys the reader changed', () => {
    const storage = memoryStorage();
    const { result } = renderHook(() =>
      useReaderSettings({
        key: 'k',
        storage,
        debounceMs: 50,
        defaults: { options: { fontSize: 14, lineSpacing: 2 } },
      }),
    );
    act(() => {
      result.current.readerProps.onOptionsChange({
        ...result.current.readerProps.options,
        fontSize: 18,
        fontFamily: ['A', 'B'],
        strictFontCheck: true,
      });
    });
    expect(result.current.settings.options).toEqual({
      fontSize: 18,
      lineSpacing: 2,
      fontFamily: ['A', 'B'],
    });
    act(() => {
      vi.advanceTimersByTime(50);
    });
    expect(storedIn(storage)).toEqual({
      options: { fontSize: 18, fontFamily: ['A', 'B'] },
      preferences: {},
      pagePadding: {},
    });
  });

  it('compares font family lists by content', () => {
    const storage = memoryStorage();
    const { result } = renderHook(() =>
      useReaderSettings({
        key: 'k',
        storage,
        debounceMs: 0,
        defaults: { options: { fontFamily: ['A', 'B'] } },
      }),
    );
    act(() => {
      result.current.readerProps.onOptionsChange({ fontFamily: ['A', 'B'] });
    });
    act(() => {
      vi.runAllTimers();
    });
    expect(storage.data.has('k')).toBe(false);
  });

  it('stores changed preferences and margins, and ignores unchanged ones', () => {
    const storage = memoryStorage();
    const { result } = renderHook(() =>
      useReaderSettings({
        key: 'k',
        storage,
        debounceMs: 0,
        defaults: { preferences: { turnEffect: 'fade' }, pagePadding: { paddingX: 10 } },
      }),
    );
    act(() => {
      result.current.readerProps.onPreferencesChange({ turnEffect: 'fade', inkColor: '#111' });
      result.current.readerProps.onPageGeometryChange({ paddingX: 10, paddingY: 4 });
    });
    act(() => {
      vi.runAllTimers();
    });
    expect(storedIn(storage)).toEqual({
      options: {},
      preferences: { inkColor: '#111' },
      pagePadding: { paddingY: 4 },
    });
  });

  it('applies a changed default wherever the reader kept the default', () => {
    const storage = memoryStorage();
    seed(storage, { options: { lineSpacing: 2 } });
    const { result, rerender } = renderHook(
      ({ fontSize }) =>
        useReaderSettings({ key: 'k', storage, defaults: { options: { fontSize } } }),
      { initialProps: { fontSize: 16 } },
    );
    expect(result.current.settings.options).toEqual({ fontSize: 16, lineSpacing: 2 });
    rerender({ fontSize: 20 });
    expect(result.current.settings.options).toEqual({ fontSize: 20, lineSpacing: 2 });
    expect(storedIn(storage)?.options).toEqual({ lineSpacing: 2 });
  });

  it('removes a preference the reader no longer reports so it follows the default', () => {
    const storage = memoryStorage();
    seed(storage, { preferences: { paperColor: '#eee', inkColor: '#111' } });
    const { result } = renderHook(() =>
      useReaderSettings({
        key: 'k',
        storage,
        debounceMs: 0,
        defaults: { preferences: { paperColor: '#fff' } },
      }),
    );
    expect(result.current.settings.preferences.paperColor).toBe('#eee');
    act(() => {
      result.current.readerProps.onPreferencesChange({ inkColor: '#111' });
    });
    expect(result.current.settings.preferences).toEqual({ paperColor: '#fff', inkColor: '#111' });
    act(() => {
      vi.runAllTimers();
    });
    expect(storedIn(storage)?.preferences).toEqual({ inkColor: '#111' });
  });

  it('update() removes a key whose value is undefined', () => {
    const storage = memoryStorage();
    seed(storage, { options: { fontSize: 20, lineSpacing: 2 } });
    const onSettingsChange = vi.fn();
    const { result } = renderHook(() =>
      useReaderSettings({
        key: 'k',
        storage,
        debounceMs: 0,
        defaults: { options: { fontSize: 14 } },
        onSettingsChange,
      }),
    );
    act(() => {
      result.current.update({ options: { fontSize: undefined } });
    });
    expect(result.current.settings.options).toEqual({ fontSize: 14, lineSpacing: 2 });
    expect(onSettingsChange).toHaveBeenCalledWith({
      options: { lineSpacing: 2 },
      preferences: {},
      pagePadding: {},
    });
    act(() => {
      vi.runAllTimers();
    });
    expect(storedIn(storage)?.options).toEqual({ lineSpacing: 2 });
  });

  it('clear() removes the stored settings and reports them empty', () => {
    const storage = memoryStorage();
    seed(storage, { options: { fontSize: 20 } });
    const onSettingsChange = vi.fn();
    const { result } = renderHook(() =>
      useReaderSettings({
        key: 'k',
        storage,
        defaults: { options: { fontSize: 14 } },
        onSettingsChange,
      }),
    );
    act(() => {
      result.current.clear();
    });
    expect(storage.data.has('k')).toBe(false);
    expect(result.current.settings.options).toEqual({ fontSize: 14 });
    expect(onSettingsChange).toHaveBeenCalledWith({
      options: {},
      preferences: {},
      pagePadding: {},
    });
  });

  it('does not write before the debounce and flushes a pending write on unmount', () => {
    const storage = memoryStorage();
    const { result, unmount } = renderHook(() =>
      useReaderSettings({ key: 'k', storage, debounceMs: 500 }),
    );
    act(() => {
      result.current.update({ options: { fontSize: 22 } });
    });
    expect(storage.data.has('k')).toBe(false);
    unmount();
    expect(storedIn(storage)?.options).toEqual({ fontSize: 22 });
  });

  it('re-hydrates in the same render when the key changes', () => {
    const storage = memoryStorage();
    storage.setItem(
      'a',
      serializeReaderSettings({ options: { fontSize: 18 }, preferences: {}, pagePadding: {} }),
    );
    const { result, rerender } = renderHook(({ key }) => useReaderSettings({ key, storage }), {
      initialProps: { key: 'b' },
    });
    expect(result.current.settings.options).toEqual({});
    rerender({ key: 'a' });
    expect(result.current.settings.options).toEqual({ fontSize: 18 });
  });

  it('reports corrupt storage once and starts empty', () => {
    const storage = memoryStorage();
    storage.setItem('k', '{not json');
    const errors: MejiroError[] = [];
    const { result, rerender } = renderHook(() =>
      useReaderSettings({ key: 'k', storage, onError: (e) => errors.push(e) }),
    );
    rerender();
    expect(result.current.settings).toEqual({ options: {}, preferences: {}, pagePadding: {} });
    expect(errors.map((e) => e.code)).toEqual(['storage-corrupt']);
  });

  it('keeps object identity across re-renders with equal inline defaults', () => {
    const storage = memoryStorage();
    const { result, rerender } = renderHook(() =>
      useReaderSettings({
        key: 'k',
        storage,
        defaults: { options: { fontSize: 14 }, preferences: { turnEffect: 'fade' } },
      }),
    );
    const first = result.current;
    rerender();
    expect(result.current.settings).toBe(first.settings);
    expect(result.current.readerProps).toBe(first.readerProps);
    expect(result.current.readerProps.options).toBe(first.readerProps.options);
    expect(result.current.readerProps.onOptionsChange).toBe(first.readerProps.onOptionsChange);
  });
});
