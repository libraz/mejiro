// @vitest-environment happy-dom
/** @jsxImportSource react */

import { type MejiroStorage, parseReadingPosition, serializeReadingPosition } from '@libraz/mejiro';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useReadingPosition } from '../src/useReadingPosition.js';

function memoryStorage(): MejiroStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return storageFromMap(data);
}

function storageFromMap(data: Map<string, string>): MejiroStorage & { data: Map<string, string> } {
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

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useReadingPosition (React)', () => {
  it('returns null when no position is stored', () => {
    const storage = memoryStorage();
    const { result } = renderHook(() => useReadingPosition({ key: 'k', storage }));
    expect(result.current.position).toBeNull();
  });

  it('hydrates a v2 anchor from storage on mount', () => {
    const storage = memoryStorage();
    storage.setItem('k', JSON.stringify({ version: 2, chapter: 2, paragraph: 7, charIndex: 12 }));
    const { result } = renderHook(() => useReadingPosition({ key: 'k', storage }));
    expect(result.current.position).toEqual({ chapterIndex: 2, paragraphIndex: 7, charIndex: 12 });
  });

  it('save() updates position immediately and writes a v3 payload after the debounce', () => {
    const storage = memoryStorage();
    const { result } = renderHook(() => useReadingPosition({ key: 'k', storage, debounceMs: 100 }));
    act(() => {
      result.current.save({ chapterIndex: 1, paragraphIndex: 3, charIndex: 5 });
    });
    expect(result.current.position).toEqual({ chapterIndex: 1, paragraphIndex: 3, charIndex: 5 });
    expect(storage.data.get('k')).toBeUndefined();
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(JSON.parse(storage.data.get('k') ?? '{}')).toEqual({
      version: 3,
      chapterIndex: 1,
      paragraphIndex: 3,
      charIndex: 5,
    });
  });

  it('save() floors and clamps the position so it parses back', () => {
    const storage = memoryStorage();
    const { result } = renderHook(() => useReadingPosition({ key: 'k', storage, debounceMs: 100 }));
    act(() => {
      result.current.save({ chapterIndex: 1, paragraphIndex: 2.5, charIndex: -1 });
    });
    expect(result.current.position).toEqual({ chapterIndex: 1, paragraphIndex: 2, charIndex: 0 });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(parseReadingPosition(storage.data.get('k') ?? null)).toEqual({
      chapterIndex: 1,
      paragraphIndex: 2,
      charIndex: 0,
    });
  });

  it('does not roll back an inline storage save before the throttled write', () => {
    const data = new Map<string, string>();
    const { result } = renderHook(() =>
      useReadingPosition({ key: 'k', storage: storageFromMap(data), debounceMs: 100 }),
    );

    act(() => {
      result.current.save({ chapterIndex: 1, paragraphIndex: 3, charIndex: 5 });
    });

    expect(result.current.position).toEqual({ chapterIndex: 1, paragraphIndex: 3, charIndex: 5 });
    expect(data.get('k')).toBeUndefined();

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(JSON.parse(data.get('k') ?? '{}')).toEqual({
      version: 3,
      chapterIndex: 1,
      paragraphIndex: 3,
      charIndex: 5,
    });
  });

  it('clear() removes both state and storage', () => {
    const storage = memoryStorage();
    storage.setItem(
      'k',
      JSON.stringify({ version: 3, chapterIndex: 4, paragraphIndex: 0, charIndex: 0 }),
    );
    const { result } = renderHook(() => useReadingPosition({ key: 'k', storage }));
    act(() => {
      result.current.clear();
    });
    expect(result.current.position).toBeNull();
    expect(storage.data.get('k')).toBeUndefined();
  });

  it('ignores malformed storage payloads', () => {
    const storage = memoryStorage();
    storage.setItem('k', 'not-json');
    const { result } = renderHook(() => useReadingPosition({ key: 'k', storage }));
    expect(result.current.position).toBeNull();
  });

  it('re-hydrates when the key changes', () => {
    const storage = memoryStorage();
    storage.setItem(
      'a',
      JSON.stringify({ version: 3, chapterIndex: 1, paragraphIndex: 1, charIndex: 0 }),
    );
    storage.setItem(
      'b',
      JSON.stringify({ version: 3, chapterIndex: 2, paragraphIndex: 2, charIndex: 0 }),
    );
    const { result, rerender } = renderHook(({ key }) => useReadingPosition({ key, storage }), {
      initialProps: { key: 'a' },
    });
    expect(result.current.position).toEqual({ chapterIndex: 1, paragraphIndex: 1, charIndex: 0 });
    rerender({ key: 'b' });
    expect(result.current.position).toEqual({ chapterIndex: 2, paragraphIndex: 2, charIndex: 0 });
  });

  it('never returns the previous key position in the render that carries the new key', () => {
    const storage = memoryStorage();
    storage.setItem(
      'a',
      JSON.stringify({ version: 3, chapterIndex: 1, paragraphIndex: 1, charIndex: 0 }),
    );
    const seen: [string, number | undefined][] = [];
    const { rerender } = renderHook(
      ({ key }) => {
        const r = useReadingPosition({ key, storage });
        seen.push([key, r.position?.chapterIndex]);
        return r;
      },
      { initialProps: { key: 'a' } },
    );
    rerender({ key: 'b' });
    expect(seen.filter(([k]) => k === 'b').every(([, chapter]) => chapter === undefined)).toBe(
      true,
    );
  });

  it('migrates legacy {chapter, spreadIdx} payloads to chapter start', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const storage = memoryStorage();
    storage.setItem('k', JSON.stringify({ chapter: 5, spreadIdx: 12 }));
    const { result } = renderHook(() => useReadingPosition({ key: 'k', storage }));
    expect(result.current.position).toEqual({ chapterIndex: 5, paragraphIndex: 0, charIndex: 0 });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('flushes a pending save() when the hook unmounts inside the throttle window', () => {
    const storage = memoryStorage();
    const { result, unmount } = renderHook(() =>
      useReadingPosition({ key: 'k', storage, debounceMs: 100 }),
    );

    act(() => {
      result.current.save({ chapterIndex: 3, paragraphIndex: 2, charIndex: 8 });
    });
    expect(storage.data.get('k')).toBeUndefined();

    unmount();

    expect(JSON.parse(storage.data.get('k') ?? '{}')).toEqual({
      version: 3,
      chapterIndex: 3,
      paragraphIndex: 2,
      charIndex: 8,
    });
  });

  it('does not resurrect a cleared position when the hook unmounts', () => {
    const storage = memoryStorage();
    const { result, unmount } = renderHook(() =>
      useReadingPosition({ key: 'k', storage, debounceMs: 100 }),
    );

    act(() => {
      result.current.save({ chapterIndex: 3, paragraphIndex: 2, charIndex: 8 });
      result.current.clear();
    });
    unmount();

    expect(storage.data.get('k')).toBeUndefined();
  });

  it('onPositionChange fires synchronously on save() with the new anchor', () => {
    const onPositionChange = vi.fn();
    const storage = memoryStorage();
    const { result } = renderHook(() =>
      useReadingPosition({ key: 'k', storage, onPositionChange }),
    );
    act(() => {
      result.current.save({ chapterIndex: 2, paragraphIndex: 1, charIndex: 9 });
    });
    expect(onPositionChange).toHaveBeenCalledTimes(1);
    expect(onPositionChange).toHaveBeenCalledWith({
      chapterIndex: 2,
      paragraphIndex: 1,
      charIndex: 9,
    });
  });

  it('onPositionChange fires with null on clear()', () => {
    const onPositionChange = vi.fn();
    const storage = memoryStorage();
    storage.setItem(
      'k',
      JSON.stringify({ version: 3, chapterIndex: 1, paragraphIndex: 0, charIndex: 0 }),
    );
    const { result } = renderHook(() =>
      useReadingPosition({ key: 'k', storage, onPositionChange }),
    );
    act(() => {
      result.current.clear();
    });
    expect(onPositionChange).toHaveBeenCalledWith(null);
  });

  it('onPositionChange is not invoked during initial hydration', () => {
    const onPositionChange = vi.fn();
    const storage = memoryStorage();
    storage.setItem(
      'k',
      JSON.stringify({ version: 3, chapterIndex: 1, paragraphIndex: 0, charIndex: 0 }),
    );
    renderHook(() => useReadingPosition({ key: 'k', storage, onPositionChange }));
    expect(onPositionChange).not.toHaveBeenCalled();
  });

  it('round-trips through a server mirror fed by onPositionChange', () => {
    let server: string | null = null;
    const first = renderHook(() =>
      useReadingPosition({
        key: 'k',
        storage: memoryStorage(),
        onPositionChange: (next) => {
          server = next === null ? null : serializeReadingPosition(next);
        },
      }),
    );

    act(() => {
      first.result.current.save({ chapterIndex: 4, paragraphIndex: 6, charIndex: 11 });
    });
    first.unmount();

    expect(parseReadingPosition(server)).toEqual({
      chapterIndex: 4,
      paragraphIndex: 6,
      charIndex: 11,
    });

    const revisit = renderHook(() =>
      useReadingPosition({
        key: 'k',
        storage: {
          getItem: () => server,
          setItem: () => {},
          removeItem: () => {},
        },
      }),
    );
    expect(revisit.result.current.position).toEqual({
      chapterIndex: 4,
      paragraphIndex: 6,
      charIndex: 11,
    });
  });
});

describe('useReadingPosition (React) — readerProps', () => {
  it('wires the position and its saver for MejiroReader', () => {
    const storage = memoryStorage();
    const { result, rerender } = renderHook(() => useReadingPosition({ key: 'k', storage }));
    const first = result.current.readerProps;
    expect(first.anchor).toBeNull();
    act(() => {
      first.onAnchorChange({ chapterIndex: 1, paragraphIndex: 2, charIndex: 3 });
    });
    expect(result.current.readerProps.anchor).toEqual({
      chapterIndex: 1,
      paragraphIndex: 2,
      charIndex: 3,
    });
    expect(result.current.readerProps.anchor).toBe(result.current.position);
    rerender();
    expect(result.current.readerProps.onAnchorChange).toBe(first.onAnchorChange);
  });
});
