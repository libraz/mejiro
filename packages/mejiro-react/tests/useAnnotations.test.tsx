// @vitest-environment happy-dom
/** @jsxImportSource react */

import { type MejiroStorage, parseAnnotations, serializeAnnotations } from '@libraz/mejiro';
import { act, renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAnnotations } from '../src/useAnnotations.js';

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

/** Serialized payload holding a single annotation with the given id. */
function storedAnnotation(id: string): string {
  return JSON.stringify({
    version: 3,
    annotations: [
      {
        id,
        chapterIndex: 0,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 1 },
      },
    ],
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useAnnotations (React) — onAnnotationsChange', () => {
  it('fires on add() with the new sorted list', () => {
    const onAnnotationsChange = vi.fn();
    const storage = memoryStorage();
    const { result } = renderHook(() => useAnnotations({ key: 'k', storage, onAnnotationsChange }));
    let added: { id: string } | undefined;
    act(() => {
      added = result.current.add({
        chapterIndex: 0,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 3 },
      });
    });
    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);
    expect(onAnnotationsChange.mock.calls[0][0]).toHaveLength(1);
    expect(onAnnotationsChange.mock.calls[0][0][0].id).toBe(added?.id);
  });

  it('stores anchors with only paragraphIndex and charIndex', () => {
    const storage = memoryStorage();
    const { result } = renderHook(() => useAnnotations({ key: 'k', storage }));
    const start = { chapterIndex: 2, paragraphIndex: 1, charIndex: 0 };
    const end = { chapterIndex: 2, paragraphIndex: 1, charIndex: 4 };
    let added: { start: object; end: object } | undefined;
    act(() => {
      added = result.current.add({ chapterIndex: 2, start, end });
    });
    expect(Object.keys(added?.start ?? {})).toEqual(['paragraphIndex', 'charIndex']);
    expect(Object.keys(added?.end ?? {})).toEqual(['paragraphIndex', 'charIndex']);
    const stored = result.current.annotations[0];
    expect(Object.keys(stored?.start ?? {})).toEqual(['paragraphIndex', 'charIndex']);
    expect(Object.keys(stored?.end ?? {})).toEqual(['paragraphIndex', 'charIndex']);
  });

  it('fires on remove() / update() / clear()', () => {
    const onAnnotationsChange = vi.fn();
    const storage = memoryStorage();
    const { result } = renderHook(() => useAnnotations({ key: 'k', storage, onAnnotationsChange }));
    let id = '';
    act(() => {
      id = result.current.add({
        chapterIndex: 0,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 1 },
      }).id;
    });
    onAnnotationsChange.mockClear();

    act(() => {
      result.current.update(id, { color: 'yellow' });
    });
    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);
    expect(onAnnotationsChange.mock.calls[0][0][0].color).toBe('yellow');

    onAnnotationsChange.mockClear();
    act(() => {
      result.current.remove(id);
    });
    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);
    expect(onAnnotationsChange.mock.calls[0][0]).toHaveLength(0);

    onAnnotationsChange.mockClear();
    act(() => {
      result.current.add({
        chapterIndex: 0,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 1 },
      });
    });
    onAnnotationsChange.mockClear();
    act(() => {
      result.current.clear();
    });
    expect(onAnnotationsChange).toHaveBeenCalledWith([]);
  });

  it('does not fire on initial hydration', () => {
    const onAnnotationsChange = vi.fn();
    const storage = memoryStorage();
    storage.setItem(
      'k',
      JSON.stringify({
        version: 3,
        annotations: [
          {
            id: 'a',
            chapterIndex: 0,
            start: { paragraphIndex: 0, charIndex: 0 },
            end: { paragraphIndex: 0, charIndex: 1 },
          },
        ],
      }),
    );
    renderHook(() => useAnnotations({ key: 'k', storage, onAnnotationsChange }));
    expect(onAnnotationsChange).not.toHaveBeenCalled();
  });

  it('drops only the malformed entries and keeps the valid ones', () => {
    const storage = memoryStorage();
    const valid = (id: string, chapterIndex: number) => ({
      id,
      chapterIndex,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 1 },
    });
    storage.setItem(
      'k',
      JSON.stringify({
        version: 3,
        annotations: [
          valid('good-1', 0),
          {},
          null,
          7,
          { ...valid('bad-range', 1), end: { paragraphIndex: 0, charIndex: 'x' } },
          valid('good-2', 2),
          valid('good-1', 3),
          valid('', 1),
          { ...valid('reversed', 1), start: { paragraphIndex: 1, charIndex: 0 } },
        ],
      }),
    );

    const { result } = renderHook(() => useAnnotations({ key: 'k', storage }));

    expect(result.current.annotations.map((annotation) => annotation.id)).toEqual([
      'good-1',
      'good-2',
    ]);
  });

  it('exposes an empty list when every stored entry is malformed', () => {
    const storage = memoryStorage();
    storage.setItem('k', JSON.stringify({ version: 3, annotations: [{}] }));

    const { result } = renderHook(() => useAnnotations({ key: 'k', storage }));

    expect(result.current.annotations).toEqual([]);
  });

  it('does not fire on no-op remove() / update()', () => {
    const onAnnotationsChange = vi.fn();
    const storage = memoryStorage();
    const { result } = renderHook(() => useAnnotations({ key: 'k', storage, onAnnotationsChange }));
    act(() => {
      result.current.remove('does-not-exist');
      result.current.update('does-not-exist', { color: 'red' });
    });
    expect(onAnnotationsChange).not.toHaveBeenCalled();
  });
});

describe('useAnnotations (React) — server round-trip', () => {
  it('round-trips through a server mirror fed by onAnnotationsChange', () => {
    let server: string | null = null;
    const first = renderHook(() =>
      useAnnotations({
        key: 'k',
        storage: memoryStorage(),
        onAnnotationsChange: (next) => {
          server = serializeAnnotations(next);
        },
      }),
    );

    let added: { id: string } | undefined;
    act(() => {
      added = first.result.current.add({
        chapterIndex: 2,
        start: { paragraphIndex: 1, charIndex: 0 },
        end: { paragraphIndex: 1, charIndex: 8 },
        color: 'yellow',
      });
    });
    first.unmount();

    expect(parseAnnotations(server)).toEqual([added]);

    const revisit = renderHook(() =>
      useAnnotations({
        key: 'k',
        storage: {
          getItem: () => server,
          setItem: () => {},
          removeItem: () => {},
        },
      }),
    );
    expect(revisit.result.current.annotations).toEqual([added]);
  });
});

describe('useAnnotations (React) — StrictMode', () => {
  it('fires onAnnotationsChange once per add() under StrictMode', () => {
    const onAnnotationsChange = vi.fn();
    const storage = memoryStorage();
    const { result } = renderHook(
      () => useAnnotations({ key: 'k', storage, onAnnotationsChange }),
      {
        wrapper: StrictMode,
      },
    );

    act(() => {
      result.current.add({
        chapterIndex: 0,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 3 },
      });
    });

    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);
    expect(result.current.annotations).toHaveLength(1);
  });

  it('fires onAnnotationsChange once per remove() / update() / clear() under StrictMode', () => {
    const onAnnotationsChange = vi.fn();
    const storage = memoryStorage();
    const { result } = renderHook(
      () => useAnnotations({ key: 'k', storage, onAnnotationsChange }),
      {
        wrapper: StrictMode,
      },
    );

    let id = '';
    act(() => {
      id = result.current.add({
        chapterIndex: 0,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 1 },
      }).id;
    });

    onAnnotationsChange.mockClear();
    act(() => {
      result.current.update(id, { color: 'yellow' });
    });
    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);

    onAnnotationsChange.mockClear();
    act(() => {
      result.current.remove(id);
    });
    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);

    // The list is empty again, so clear() is a no-op and does not notify.
    onAnnotationsChange.mockClear();
    act(() => {
      result.current.clear();
    });
    expect(onAnnotationsChange).not.toHaveBeenCalled();
  });

  it('composes consecutive add() calls made in the same tick', () => {
    const storage = memoryStorage();
    const { result } = renderHook(() => useAnnotations({ key: 'k', storage }), {
      wrapper: StrictMode,
    });

    act(() => {
      result.current.add({
        id: 'a1',
        chapterIndex: 0,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 1 },
      });
      result.current.add({
        id: 'a2',
        chapterIndex: 1,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 1 },
      });
    });

    expect(result.current.annotations.map((annotation) => annotation.id)).toEqual(['a1', 'a2']);
  });
});

describe('useAnnotations (React) — pending writes', () => {
  it('flushes a pending mutation when the hook unmounts inside the throttle window', () => {
    const storage = memoryStorage();
    const { result, unmount } = renderHook(() =>
      useAnnotations({ key: 'k', storage, debounceMs: 100 }),
    );

    act(() => {
      result.current.add({
        id: 'a1',
        chapterIndex: 0,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 1 },
      });
    });
    expect(storage.data.get('k')).toBeUndefined();

    unmount();

    expect(
      JSON.parse(storage.data.get('k') ?? '{}').annotations.map((a: { id: string }) => a.id),
    ).toEqual(['a1']);
  });

  it('writes to storage once the throttle window elapses', () => {
    const storage = memoryStorage();
    const { result } = renderHook(() => useAnnotations({ key: 'k', storage, debounceMs: 250 }));

    act(() => {
      result.current.add({
        id: 'a1',
        chapterIndex: 0,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 1 },
      });
    });
    act(() => {
      vi.advanceTimersByTime(249);
    });
    expect(storage.data.get('k')).toBeUndefined();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(parseAnnotations(storage.data.get('k') ?? null).map((a) => a.id)).toEqual(['a1']);
  });

  it('collapses several mutations inside one throttle window into a single write', () => {
    const storage = memoryStorage();
    const setItem = vi.spyOn(storage, 'setItem');
    const { result } = renderHook(() => useAnnotations({ key: 'k', storage, debounceMs: 100 }));

    act(() => {
      result.current.add({
        id: 'a1',
        chapterIndex: 0,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 1 },
      });
      result.current.add({
        id: 'a2',
        chapterIndex: 1,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 1 },
      });
    });
    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(setItem).toHaveBeenCalledTimes(1);
    expect(parseAnnotations(storage.data.get('k') ?? null).map((a) => a.id)).toEqual(['a1', 'a2']);
  });

  it('does not resurrect cleared annotations when the hook unmounts', () => {
    const storage = memoryStorage();
    const { result, unmount } = renderHook(() =>
      useAnnotations({ key: 'k', storage, debounceMs: 100 }),
    );

    act(() => {
      result.current.add({
        chapterIndex: 0,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 1 },
      });
      result.current.clear();
    });
    unmount();

    expect(storage.data.get('k')).toBeUndefined();
  });

  it('lands a pending mutation in the key it was made under when the key changes', () => {
    const storage = memoryStorage();
    storage.setItem('b', storedAnnotation('b1'));
    const { result, rerender } = renderHook(
      ({ key }) => useAnnotations({ key, storage, debounceMs: 100 }),
      { initialProps: { key: 'a' } },
    );

    act(() => {
      result.current.add({
        id: 'a1',
        chapterIndex: 0,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 1 },
      });
    });
    rerender({ key: 'b' });
    act(() => {
      vi.advanceTimersByTime(100);
    });

    const ids = (raw: string | undefined): string[] =>
      raw ? JSON.parse(raw).annotations.map((a: { id: string }) => a.id) : [];
    expect(ids(storage.data.get('a'))).toEqual(['a1']);
    expect(ids(storage.data.get('b'))).toEqual(['b1']);
  });
});

describe('useAnnotations (React) — throwing storage', () => {
  // Without onError the hook reports each failure to console.warn.
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Storage whose named operations throw, as a disabled or full one does. */
  function throwingStorage(
    failing: ReadonlyArray<'getItem' | 'setItem' | 'removeItem'>,
    seed?: string,
  ): MejiroStorage {
    const fail = (op: string) => {
      throw new Error(`storage ${op} unavailable`);
    };
    return {
      getItem: () => (failing.includes('getItem') ? fail('getItem') : (seed ?? null)),
      setItem: () => {
        if (failing.includes('setItem')) fail('setItem');
      },
      removeItem: () => {
        if (failing.includes('removeItem')) fail('removeItem');
      },
    };
  }

  it('mounts with an empty list when getItem throws', () => {
    let result: { current: { annotations: readonly unknown[] } } | undefined;
    expect(() => {
      result = renderHook(() =>
        useAnnotations({ key: 'k', storage: throwingStorage(['getItem']) }),
      ).result;
    }).not.toThrow();

    expect(result?.current.annotations).toEqual([]);
  });

  it('degrades to an empty list when getItem throws on a key change', () => {
    const storage: MejiroStorage = {
      getItem: (k) => {
        if (k === 'b') throw new Error('storage disabled');
        return storedAnnotation('a1');
      },
      setItem: () => {},
      removeItem: () => {},
    };
    const { result, rerender } = renderHook(({ key }) => useAnnotations({ key, storage }), {
      initialProps: { key: 'a' },
    });

    expect(result.current.annotations.map((a) => a.id)).toEqual(['a1']);
    rerender({ key: 'b' });
    expect(result.current.annotations).toEqual([]);
  });

  it('keeps the in-memory copy when the throttled setItem throws', () => {
    const { result } = renderHook(() =>
      useAnnotations({ key: 'k', storage: throwingStorage(['setItem']), debounceMs: 100 }),
    );

    act(() => {
      result.current.add({
        id: 'a1',
        chapterIndex: 0,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 1 },
      });
    });
    expect(() => {
      act(() => {
        vi.advanceTimersByTime(100);
      });
    }).not.toThrow();

    expect(result.current.annotations.map((a) => a.id)).toEqual(['a1']);
  });

  it('keeps the in-memory copy when a flush on unmount hits a throwing setItem', () => {
    const { result, unmount } = renderHook(() =>
      useAnnotations({ key: 'k', storage: throwingStorage(['setItem']), debounceMs: 100 }),
    );

    act(() => {
      result.current.add({
        id: 'a1',
        chapterIndex: 0,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 1 },
      });
    });

    expect(() => unmount()).not.toThrow();
  });

  it('clears the in-memory list even when removeItem throws', () => {
    const { result } = renderHook(() =>
      useAnnotations({
        key: 'k',
        storage: throwingStorage(['removeItem'], storedAnnotation('a1')),
      }),
    );

    expect(result.current.annotations.map((a) => a.id)).toEqual(['a1']);
    expect(() => {
      act(() => {
        result.current.clear();
      });
    }).not.toThrow();

    expect(result.current.annotations).toEqual([]);
  });
});

describe('useAnnotations (React) — storage identity', () => {
  it('settles after mount when storage is a new object literal on every render', () => {
    const data = new Map<string, string>();
    data.set('k', storedAnnotation('a1'));
    let renders = 0;

    const { result } = renderHook(() => {
      renders++;
      return useAnnotations({
        key: 'k',
        storage: {
          getItem: (k) => data.get(k) ?? null,
          setItem: (k, v) => {
            data.set(k, v);
          },
          removeItem: (k) => {
            data.delete(k);
          },
        },
      });
    });

    expect(renders).toBeLessThanOrEqual(2);
    expect(result.current.annotations.map((annotation) => annotation.id)).toEqual(['a1']);
  });

  it('re-hydrates on key changes only, not on a new storage reference', () => {
    const data = new Map<string, string>();
    data.set('a', storedAnnotation('a1'));
    data.set('b', storedAnnotation('b1'));
    const getItem = vi.fn((k: string) => data.get(k) ?? null);
    let renders = 0;

    const { result, rerender } = renderHook(
      ({ key }) => {
        renders++;
        return useAnnotations({
          key,
          storage: {
            getItem,
            setItem: (k, v) => {
              data.set(k, v);
            },
            removeItem: (k) => {
              data.delete(k);
            },
          },
        });
      },
      { initialProps: { key: 'a' } },
    );

    expect(result.current.annotations.map((annotation) => annotation.id)).toEqual(['a1']);
    const rendersAfterMount = renders;
    const readsAfterMount = getItem.mock.calls.length;

    rerender({ key: 'a' });

    expect(getItem).toHaveBeenCalledTimes(readsAfterMount);
    expect(renders).toBe(rendersAfterMount + 1);
    expect(result.current.annotations.map((annotation) => annotation.id)).toEqual(['a1']);

    rerender({ key: 'b' });

    expect(getItem.mock.calls.length).toBeGreaterThan(readsAfterMount);
    expect(result.current.annotations.map((annotation) => annotation.id)).toEqual(['b1']);
  });
});

describe('useAnnotations (React) — key change and clear', () => {
  it('never returns the previous key list in the render that carries the new key', () => {
    const storage = memoryStorage();
    storage.setItem('a', storedAnnotation('a1'));
    const seen: [string, string[]][] = [];
    const { rerender } = renderHook(
      ({ key }) => {
        const r = useAnnotations({ key, storage });
        seen.push([key, r.annotations.map((a) => a.id)]);
        return r;
      },
      { initialProps: { key: 'a' } },
    );
    rerender({ key: 'b' });
    expect(seen.filter(([k]) => k === 'b').every(([, ids]) => ids.length === 0)).toBe(true);
  });

  it('clear() on an empty list neither notifies nor touches storage', () => {
    const storage = memoryStorage();
    const removeItem = vi.spyOn(storage, 'removeItem');
    const onAnnotationsChange = vi.fn();
    const { result } = renderHook(() => useAnnotations({ key: 'k', storage, onAnnotationsChange }));
    act(() => result.current.clear());
    expect(onAnnotationsChange).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
  });
});

describe('useAnnotations (React) — update ordering', () => {
  it('stores a start past the end in reading order so it parses back', () => {
    const storage = memoryStorage();
    storage.setItem('k', storedAnnotation('a'));
    const { result } = renderHook(() => useAnnotations({ key: 'k', storage }));
    act(() => {
      result.current.update('a', { start: { paragraphIndex: 2, charIndex: 5 } });
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const parsed = parseAnnotations(storage.data.get('k') ?? null);
    expect(parsed).toHaveLength(1);
    expect(parsed?.[0].start).toEqual({ paragraphIndex: 0, charIndex: 1 });
    expect(parsed?.[0].end).toEqual({ paragraphIndex: 2, charIndex: 5 });
    expect(result.current.annotations[0].start).toEqual({ paragraphIndex: 0, charIndex: 1 });
  });
});

describe('useAnnotations (React) — stored shape', () => {
  const range = (paragraphIndex: number, charIndex: number, endChar: number) => ({
    chapterIndex: 0,
    start: { paragraphIndex, charIndex },
    end: { paragraphIndex, charIndex: endChar },
  });

  it('generates an id and a timestamp for an empty id and a non-finite createdAt', () => {
    const storage = memoryStorage();
    const { result } = renderHook(() => useAnnotations({ key: 'k', storage }));
    act(() => {
      result.current.add({ ...range(0, 0, 2), id: '', createdAt: Number.NaN });
    });
    const [added] = result.current.annotations;
    expect(added?.id).not.toBe('');
    expect(Number.isFinite(added?.createdAt)).toBe(true);
    expect(parseAnnotations(serializeAnnotations(result.current.annotations))).toEqual([added]);
  });

  it('floors and clamps positions on add', () => {
    const storage = memoryStorage();
    const { result } = renderHook(() => useAnnotations({ key: 'k', storage }));
    act(() => {
      result.current.add({
        id: 'a',
        chapterIndex: 1.5,
        start: { paragraphIndex: 2.7, charIndex: -1 },
        end: { paragraphIndex: Number.NaN, charIndex: 4.2 },
      });
    });
    expect(result.current.annotations).toEqual([
      expect.objectContaining({
        chapterIndex: 1,
        start: { paragraphIndex: 0, charIndex: 4 },
        end: { paragraphIndex: 2, charIndex: 0 },
      }),
    ]);
    expect(parseAnnotations(serializeAnnotations(result.current.annotations))).toHaveLength(1);
  });

  it('floors and clamps positions on update', () => {
    const storage = memoryStorage();
    const { result } = renderHook(() => useAnnotations({ key: 'k', storage }));
    act(() => {
      result.current.add({ id: 'a', ...range(0, 0, 2) });
    });
    act(() => {
      result.current.update('a', {
        chapterIndex: -2,
        start: { paragraphIndex: 1.9, charIndex: Number.NaN },
        end: { paragraphIndex: 1.9, charIndex: 3.5 },
      });
    });
    expect(result.current.annotations).toEqual([
      expect.objectContaining({
        id: 'a',
        chapterIndex: 0,
        start: { paragraphIndex: 1, charIndex: 0 },
        end: { paragraphIndex: 1, charIndex: 3 },
      }),
    ]);
    expect(parseAnnotations(serializeAnnotations(result.current.annotations))).toHaveLength(1);
  });

  it('keeps the previous createdAt when update gets a non-finite one', () => {
    const storage = memoryStorage();
    const { result } = renderHook(() => useAnnotations({ key: 'k', storage }));
    act(() => {
      result.current.add({ id: 'a', createdAt: 1234, ...range(0, 0, 2) });
    });
    for (const createdAt of [Number.NaN, Number.NEGATIVE_INFINITY]) {
      act(() => {
        result.current.update('a', { createdAt });
      });
      expect(result.current.annotations[0]?.createdAt).toBe(1234);
      expect(parseAnnotations(serializeAnnotations(result.current.annotations))).toEqual(
        result.current.annotations,
      );
    }
  });
});

describe('useAnnotations (React) — readerProps', () => {
  it('wires the list and its mutations for MejiroReader', () => {
    const storage = memoryStorage();
    const { result, rerender } = renderHook(() => useAnnotations({ key: 'k', storage }));
    const first = result.current.readerProps;
    act(() => {
      first.onAnnotationAdd({
        id: 'a',
        chapterIndex: 0,
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 3 },
      });
    });
    expect(result.current.readerProps.annotations).toBe(result.current.annotations);
    expect(result.current.readerProps.annotations.map((a) => a.id)).toEqual(['a']);
    act(() => {
      result.current.readerProps.onAnnotationUpdate('a', { color: 'yellow' });
    });
    expect(result.current.readerProps.annotations[0].color).toBe('yellow');
    act(() => {
      result.current.readerProps.onAnnotationRemove('a');
    });
    expect(result.current.readerProps.annotations).toEqual([]);
    rerender();
    expect(result.current.readerProps.onAnnotationAdd).toBe(first.onAnnotationAdd);
    expect(result.current.readerProps.onAnnotationUpdate).toBe(first.onAnnotationUpdate);
    expect(result.current.readerProps.onAnnotationRemove).toBe(first.onAnnotationRemove);
  });
});
