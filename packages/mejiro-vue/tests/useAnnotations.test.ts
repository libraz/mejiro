// @vitest-environment happy-dom

import { parseAnnotations, serializeAnnotations } from '@libraz/mejiro';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type App, createApp, defineComponent, isProxy, nextTick, ref } from 'vue';
import type { MejiroStorage } from '../src/index.js';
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

function withSetup<T>(setup: () => T): { result: T; app: App; unmount: () => void } {
  let result!: T;
  const app = createApp(
    defineComponent({
      setup() {
        result = setup();
        return () => null;
      },
    }),
  );
  app.mount(document.createElement('div'));
  return { result, app, unmount: () => app.unmount() };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useAnnotations (Vue) — onAnnotationsChange', () => {
  it('fires on add() with the new sorted list', () => {
    const onAnnotationsChange = vi.fn();
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() =>
      useAnnotations({ key: 'k', storage, onAnnotationsChange }),
    );
    const added = result.add({
      chapterIndex: 0,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 3 },
    });
    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);
    expect(onAnnotationsChange.mock.calls[0][0]).toHaveLength(1);
    expect(onAnnotationsChange.mock.calls[0][0][0].id).toBe(added.id);
    unmount();
  });

  it('stores anchors with exactly paragraphIndex and charIndex', () => {
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() => useAnnotations({ key: 'k', storage }));
    const added = result.add({
      chapterIndex: 2,
      start: { chapterIndex: 2, paragraphIndex: 1, charIndex: 0 },
      end: { chapterIndex: 2, paragraphIndex: 1, charIndex: 4 },
    } as Parameters<typeof result.add>[0]);
    expect(Object.keys(added.start).sort()).toEqual(['charIndex', 'paragraphIndex']);
    expect(Object.keys(added.end).sort()).toEqual(['charIndex', 'paragraphIndex']);
    expect(Object.keys(result.annotations.value[0].start).sort()).toEqual([
      'charIndex',
      'paragraphIndex',
    ]);
    unmount();
  });

  it('fires on remove() / update() / clear()', () => {
    const onAnnotationsChange = vi.fn();
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() =>
      useAnnotations({ key: 'k', storage, onAnnotationsChange }),
    );
    const { id } = result.add({
      chapterIndex: 0,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 1 },
    });
    onAnnotationsChange.mockClear();

    result.update(id, { color: 'yellow' });
    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);
    expect(onAnnotationsChange.mock.calls[0][0][0].color).toBe('yellow');

    onAnnotationsChange.mockClear();
    result.remove(id);
    expect(onAnnotationsChange).toHaveBeenCalledTimes(1);
    expect(onAnnotationsChange.mock.calls[0][0]).toHaveLength(0);

    result.add({
      chapterIndex: 0,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 1 },
    });
    onAnnotationsChange.mockClear();
    result.clear();
    expect(onAnnotationsChange).toHaveBeenCalledWith([]);
    unmount();
  });

  it('does not fire on initial hydration', () => {
    const onAnnotationsChange = vi.fn();
    const storage = memoryStorage();
    storage.setItem(
      'k',
      JSON.stringify({
        version: 1,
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
    const { unmount } = withSetup(() => useAnnotations({ key: 'k', storage, onAnnotationsChange }));
    expect(onAnnotationsChange).not.toHaveBeenCalled();
    unmount();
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
        version: 1,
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

    const { result, unmount } = withSetup(() => useAnnotations({ key: 'k', storage }));

    expect(result.annotations.value.map((a) => a.id)).toEqual(['good-1', 'good-2']);
    unmount();
  });

  it('mounts with an empty list when every stored entry is malformed', () => {
    const storage = memoryStorage();
    storage.setItem('k', JSON.stringify({ version: 1, annotations: [{}] }));

    const { result, unmount } = withSetup(() => useAnnotations({ key: 'k', storage }));

    expect(result.annotations.value).toEqual([]);
    unmount();
  });

  it('does not fire on no-op remove() / update()', () => {
    const onAnnotationsChange = vi.fn();
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() =>
      useAnnotations({ key: 'k', storage, onAnnotationsChange }),
    );
    result.remove('does-not-exist');
    result.update('does-not-exist', { color: 'red' });
    expect(onAnnotationsChange).not.toHaveBeenCalled();
    unmount();
  });
});

/** Serialized payload holding a single annotation with the given id. */
function storedAnnotation(id: string): string {
  return JSON.stringify({
    version: 1,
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

function storedIds(storage: { data: Map<string, string> }, key: string): string[] {
  const raw = storage.data.get(key);
  if (!raw) return [];
  return (JSON.parse(raw) as { annotations: { id: string }[] }).annotations.map((a) => a.id);
}

describe('useAnnotations (Vue) — server round-trip', () => {
  it('round-trips through a server mirror fed by onAnnotationsChange', () => {
    let server: string | null = null;
    const first = withSetup(() =>
      useAnnotations({
        key: 'k',
        storage: memoryStorage(),
        onAnnotationsChange: (next) => {
          server = serializeAnnotations(next);
        },
      }),
    );

    const added = first.result.add({
      chapterIndex: 2,
      start: { paragraphIndex: 1, charIndex: 0 },
      end: { paragraphIndex: 1, charIndex: 8 },
      color: 'yellow',
    });
    first.unmount();

    expect(parseAnnotations(server)).toEqual([added]);

    const revisit = withSetup(() =>
      useAnnotations({
        key: 'k',
        storage: {
          getItem: () => server,
          setItem: () => {},
          removeItem: () => {},
        },
      }),
    );
    expect(revisit.result.annotations.value).toEqual([added]);
    revisit.unmount();
  });
});

describe('useAnnotations (Vue) — pending writes', () => {
  it('flushes a pending mutation when the composable unmounts inside the debounce window', () => {
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() =>
      useAnnotations({ key: 'k', storage, debounceMs: 100 }),
    );

    result.add({
      id: 'a1',
      chapterIndex: 0,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 1 },
    });
    expect(storage.data.get('k')).toBeUndefined();

    unmount();

    expect(storedIds(storage, 'k')).toEqual(['a1']);
  });

  it('writes to storage once the debounce window elapses', () => {
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() =>
      useAnnotations({ key: 'k', storage, debounceMs: 250 }),
    );

    result.add({
      id: 'a1',
      chapterIndex: 0,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 1 },
    });
    vi.advanceTimersByTime(249);
    expect(storage.data.get('k')).toBeUndefined();

    vi.advanceTimersByTime(1);
    expect(storedIds(storage, 'k')).toEqual(['a1']);
    unmount();
  });

  it('stores a patched range in reading order so it parses back after a reload', () => {
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() =>
      useAnnotations({ key: 'k', storage, debounceMs: 100 }),
    );
    result.add({
      id: 'a1',
      chapterIndex: 0,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 4 },
    });

    result.update('a1', { start: { paragraphIndex: 0, charIndex: 9 } });
    vi.advanceTimersByTime(100);

    const [stored] = parseAnnotations(storage.data.get('k') ?? null) ?? [];
    expect(stored?.id).toBe('a1');
    expect(stored?.start).toEqual({ paragraphIndex: 0, charIndex: 4 });
    expect(stored?.end).toEqual({ paragraphIndex: 0, charIndex: 9 });
    expect(result.annotations.value[0].start).toEqual({ paragraphIndex: 0, charIndex: 4 });
    unmount();
  });

  it('collapses several mutations inside one debounce window into a single write', () => {
    const storage = memoryStorage();
    const setItem = vi.spyOn(storage, 'setItem');
    const { result, unmount } = withSetup(() =>
      useAnnotations({ key: 'k', storage, debounceMs: 100 }),
    );

    result.add({
      id: 'a1',
      chapterIndex: 0,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 1 },
    });
    result.add({
      id: 'a2',
      chapterIndex: 1,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 1 },
    });
    vi.advanceTimersByTime(100);

    expect(setItem).toHaveBeenCalledTimes(1);
    expect(storedIds(storage, 'k')).toEqual(['a1', 'a2']);
    unmount();
  });

  it('does not resurrect cleared annotations when the composable unmounts', () => {
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() =>
      useAnnotations({ key: 'k', storage, debounceMs: 100 }),
    );

    result.add({
      chapterIndex: 0,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 1 },
    });
    result.clear();
    unmount();

    expect(storage.data.get('k')).toBeUndefined();
  });
});

describe('useAnnotations (Vue) — throwing storage', () => {
  // Without onError a storage failure goes to console.warn.
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('mounts with an empty list when getItem throws', () => {
    const storage: MejiroStorage = {
      getItem: () => {
        throw new Error('storage disabled');
      },
      setItem: () => {},
      removeItem: () => {},
    };

    let result!: ReturnType<typeof useAnnotations>;
    expect(() => {
      ({ result } = withSetup(() => useAnnotations({ key: 'k', storage })));
    }).not.toThrow();
    expect(result.annotations.value).toEqual([]);
  });

  it('degrades to an empty list when getItem throws on a key change', async () => {
    const storage: MejiroStorage = {
      getItem: (k) => {
        if (k === 'b') throw new Error('storage disabled');
        return storedAnnotation('a1');
      },
      setItem: () => {},
      removeItem: () => {},
    };
    const key = ref('a');
    const { result, unmount } = withSetup(() => useAnnotations({ key, storage }));

    expect(result.annotations.value.map((a) => a.id)).toEqual(['a1']);
    key.value = 'b';
    await nextTick();
    expect(result.annotations.value).toEqual([]);
    unmount();
  });
});

describe('useAnnotations (Vue) — throwing write paths', () => {
  // Without onError a storage failure goes to console.warn.
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  /** Storage whose named operations throw, as a disabled or full one does. */
  function throwingStorage(
    failing: ReadonlyArray<'setItem' | 'removeItem'>,
    seed?: string,
  ): MejiroStorage {
    return {
      getItem: () => seed ?? null,
      setItem: () => {
        if (failing.includes('setItem')) throw new Error('storage setItem unavailable');
      },
      removeItem: () => {
        if (failing.includes('removeItem')) throw new Error('storage removeItem unavailable');
      },
    };
  }

  it('keeps the in-memory copy when the debounced setItem throws', () => {
    const { result, unmount } = withSetup(() =>
      useAnnotations({ key: 'k', storage: throwingStorage(['setItem']), debounceMs: 100 }),
    );

    result.add({
      id: 'a1',
      chapterIndex: 0,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 1 },
    });
    expect(() => vi.advanceTimersByTime(100)).not.toThrow();

    expect(result.annotations.value.map((a) => a.id)).toEqual(['a1']);
    unmount();
  });

  it('keeps the in-memory copy when a flush on unmount hits a throwing setItem', () => {
    const { result, unmount } = withSetup(() =>
      useAnnotations({ key: 'k', storage: throwingStorage(['setItem']), debounceMs: 100 }),
    );

    result.add({
      id: 'a1',
      chapterIndex: 0,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 1 },
    });

    expect(() => unmount()).not.toThrow();
  });

  it('clears the in-memory list even when removeItem throws', () => {
    const { result, unmount } = withSetup(() =>
      useAnnotations({
        key: 'k',
        storage: throwingStorage(['removeItem'], storedAnnotation('a1')),
      }),
    );

    expect(result.annotations.value.map((a) => a.id)).toEqual(['a1']);
    expect(() => result.clear()).not.toThrow();

    expect(result.annotations.value).toEqual([]);
    unmount();
  });
});

describe('useAnnotations (Vue) — key changes', () => {
  it('keeps a debounced write in the key that was active when the mutation happened', async () => {
    const storage = memoryStorage();
    storage.setItem('b', storedAnnotation('b1'));
    const key = ref('a');
    const { result, unmount } = withSetup(() => useAnnotations({ key, storage, debounceMs: 100 }));

    result.add({
      id: 'a1',
      chapterIndex: 0,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 1 },
    });
    key.value = 'b';
    await nextTick();
    vi.advanceTimersByTime(100);

    expect(storedIds(storage, 'a')).toEqual(['a1']);
    expect(storedIds(storage, 'b')).toEqual(['b1']);
    unmount();
  });

  it('re-hydrates from the new key and writes later mutations there', async () => {
    const storage = memoryStorage();
    storage.setItem('a', storedAnnotation('a1'));
    storage.setItem('b', storedAnnotation('b1'));
    const key = ref('a');
    const { result, unmount } = withSetup(() => useAnnotations({ key, storage, debounceMs: 100 }));

    expect(result.annotations.value.map((a) => a.id)).toEqual(['a1']);
    key.value = 'b';
    await nextTick();
    expect(result.annotations.value.map((a) => a.id)).toEqual(['b1']);

    result.add({
      id: 'b2',
      chapterIndex: 1,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 1 },
    });
    vi.advanceTimersByTime(100);

    expect(storedIds(storage, 'b')).toEqual(['b1', 'b2']);
    expect(storedIds(storage, 'a')).toEqual(['a1']);
    unmount();
  });
});

describe('useAnnotations (Vue) — plain payloads and clear', () => {
  const range = {
    chapterIndex: 0,
    start: { paragraphIndex: 0, charIndex: 0 },
    end: { paragraphIndex: 0, charIndex: 1 },
  };

  it('passes structured-cloneable lists to onAnnotationsChange after add, update and remove', () => {
    const lists: unknown[] = [];
    const { result, unmount } = withSetup(() =>
      useAnnotations({
        key: 'k',
        storage: memoryStorage(),
        onAnnotationsChange: (l) => lists.push(l),
      }),
    );
    result.add({ ...range, id: 'a' });
    result.add({ ...range, id: 'b' });
    result.update('a', { note: 'n' });
    result.remove('b');
    expect(lists).toHaveLength(4);
    for (const list of lists) expect(() => structuredClone(list)).not.toThrow();
    for (const el of result.annotations.value) expect(isProxy(el)).toBe(false);
    unmount();
  });

  it('clear() on an empty list neither notifies nor touches storage', () => {
    const storage = memoryStorage();
    const removeItem = vi.spyOn(storage, 'removeItem');
    const onAnnotationsChange = vi.fn();
    const { result, unmount } = withSetup(() =>
      useAnnotations({ key: 'k', storage, onAnnotationsChange }),
    );
    result.clear();
    expect(onAnnotationsChange).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
    unmount();
  });
});

describe('useAnnotations (Vue) — stored shape', () => {
  it('add() stores only what the parser keeps', () => {
    vi.setSystemTime(new Date(1_700_000_000_000));
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() => useAnnotations({ key: 'k', storage }));
    const added = result.add({
      id: '',
      createdAt: Number.POSITIVE_INFINITY,
      chapterIndex: 1.5,
      start: { paragraphIndex: 2.7, charIndex: -1 },
      end: { paragraphIndex: 3, charIndex: Number.NaN },
    });
    expect(added.id).not.toBe('');
    expect(added).toMatchObject({
      createdAt: 1_700_000_000_000,
      chapterIndex: 1,
      start: { paragraphIndex: 2, charIndex: 0 },
      end: { paragraphIndex: 3, charIndex: 0 },
    });
    vi.runAllTimers();
    expect(parseAnnotations(storage.data.get('k') ?? null)).toEqual([added]);
    unmount();
  });

  it('update() floors and clamps positions so the entry survives a reload', () => {
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() => useAnnotations({ key: 'k', storage }));
    const { id } = result.add({
      chapterIndex: 0,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 3 },
    });
    result.update(id, {
      chapterIndex: -2,
      start: { paragraphIndex: 1.9, charIndex: Number.NaN },
      end: { paragraphIndex: 4.2, charIndex: 5.5 },
    });
    expect(result.annotations.value[0]).toMatchObject({
      chapterIndex: 0,
      start: { paragraphIndex: 1, charIndex: 0 },
      end: { paragraphIndex: 4, charIndex: 5 },
    });
    vi.runAllTimers();
    expect(parseAnnotations(storage.data.get('k') ?? null)).toEqual(result.annotations.value);
    unmount();
  });

  it('update() keeps the previous createdAt when given a non-finite one', () => {
    const { result, unmount } = withSetup(() =>
      useAnnotations({ key: 'k', storage: memoryStorage() }),
    );
    const { id } = result.add({
      createdAt: 1234,
      chapterIndex: 0,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 3 },
    });
    for (const createdAt of [Number.NaN, Number.NEGATIVE_INFINITY]) {
      result.update(id, { createdAt });
      expect(result.annotations.value[0]?.createdAt).toBe(1234);
      expect(parseAnnotations(serializeAnnotations(result.annotations.value))).toEqual(
        result.annotations.value,
      );
    }
    unmount();
  });
});

describe('useAnnotations (Vue) — readerProps', () => {
  it('binds the list and routes the reader events to add, update and remove', () => {
    const { result, unmount } = withSetup(() =>
      useAnnotations({ key: 'k', storage: memoryStorage() }),
    );
    expect(result.readerProps.value.annotations).toEqual([]);
    result.readerProps.value.onAnnotationAdd({
      chapterIndex: 0,
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 3 },
    });
    const [added] = result.annotations.value;
    expect(result.readerProps.value.annotations).toEqual(result.annotations.value);
    result.readerProps.value.onAnnotationUpdate(added.id, { note: 'n' });
    expect(result.annotations.value[0].note).toBe('n');
    result.readerProps.value.onAnnotationRemove(added.id);
    expect(result.annotations.value).toEqual([]);
    unmount();
  });
});
