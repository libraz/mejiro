// @vitest-environment happy-dom
/** @jsxImportSource react */

import { act, renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useManuscriptDraft } from '../src/useManuscriptDraft.js';

describe('useManuscriptDraft (React)', () => {
  it('starts with one empty chapter when initialChapters is omitted', () => {
    const { result } = renderHook(() => useManuscriptDraft());
    expect(result.current.chapters).toHaveLength(1);
    expect(result.current.selectedChapterIndex).toBe(0);
  });

  it('adds, patches, reorders, and removes chapters', () => {
    const { result } = renderHook(() =>
      useManuscriptDraft({
        initialChapters: [
          { id: 'a', title: 'A', body: '' },
          { id: 'b', title: 'B', body: '' },
        ],
      }),
    );
    act(() => result.current.addChapter({ id: 'c', title: 'C' }));
    expect(result.current.chapters.map((c) => c.id)).toEqual(['a', 'b', 'c']);
    expect(result.current.selectedChapterIndex).toBe(2);

    act(() => result.current.updateChapter(0, { title: 'A!' }));
    expect(result.current.chapters[0].title).toBe('A!');

    act(() => result.current.reorderChapters(0, 2));
    expect(result.current.chapters.map((c) => c.id)).toEqual(['b', 'c', 'a']);
    expect(result.current.selectedChapterIndex).toBe(1);

    act(() => result.current.removeChapter(0));
    expect(result.current.chapters.map((c) => c.id)).toEqual(['c', 'a']);
    expect(result.current.selectedChapterIndex).toBe(0);
  });

  it('clamps direct selection and replaces empty chapter lists with a draft chapter', () => {
    const { result } = renderHook(() =>
      useManuscriptDraft({
        initialChapters: [
          { id: 'a', title: 'A', body: '' },
          { id: 'b', title: 'B', body: '' },
        ],
      }),
    );

    act(() => result.current.setSelectedChapterIndex(99));
    expect(result.current.selectedChapterIndex).toBe(1);

    act(() => result.current.setChapters([result.current.chapters[1], result.current.chapters[0]]));
    expect(result.current.chapters.map((chapter) => chapter.id)).toEqual(['b', 'a']);
    expect(result.current.selectedChapterIndex).toBe(0);

    act(() => result.current.setChapters([]));
    expect(result.current.chapters).toHaveLength(1);
    expect(result.current.selectedChapterIndex).toBe(0);
  });

  it('does not let undefined addChapter fields erase generated chapter data', () => {
    const { result } = renderHook(() => useManuscriptDraft());

    act(() => result.current.addChapter({ id: undefined, title: undefined, body: undefined }));

    const second = result.current.chapters[1];
    expect(second.id).toMatch(/^chapter-/);
    expect(second.title).toBe('');
    expect(second.body).toBe('');
  });

  it('uses custom default chapter copy for generated chapters', () => {
    const { result } = renderHook(() =>
      useManuscriptDraft({
        defaultChapterTitle: (index) => `Episode ${index + 1}`,
        defaultChapterBody: (index) => `Body ${index + 1}`,
      }),
    );

    expect(result.current.chapters[0]).toMatchObject({ title: 'Episode 1', body: 'Body 1' });
    act(() => result.current.addChapter());
    expect(result.current.chapters[1]).toMatchObject({ title: 'Episode 2', body: 'Body 2' });
    act(() => result.current.setChapters([]));
    expect(result.current.chapters[0]).toMatchObject({ title: 'Episode 1', body: 'Body 1' });
  });

  for (const [mode, wrapper] of [
    ['plain', undefined],
    ['strict', StrictMode],
  ] as const) {
    it(`tracks the selected chapter through add / remove / reorder (${mode})`, () => {
      const { result } = renderHook(
        () =>
          useManuscriptDraft({
            initialChapters: [
              { id: 'a', title: 'A', body: '' },
              { id: 'b', title: 'B', body: '' },
              { id: 'c', title: 'C', body: '' },
              { id: 'd', title: 'D', body: '' },
            ],
          }),
        { wrapper },
      );

      act(() => result.current.setSelectedChapterIndex(3));
      act(() => result.current.removeChapter(1));
      expect(result.current.chapters.map((chapter) => chapter.id)).toEqual(['a', 'c', 'd']);
      expect(result.current.selectedChapterIndex).toBe(2);

      act(() => result.current.reorderChapters(0, 2));
      expect(result.current.chapters.map((chapter) => chapter.id)).toEqual(['c', 'd', 'a']);
      expect(result.current.selectedChapterIndex).toBe(1);

      act(() => result.current.addChapter({ id: 'e', title: 'E' }));
      expect(result.current.chapters.map((chapter) => chapter.id)).toEqual(['c', 'd', 'a', 'e']);
      expect(result.current.selectedChapterIndex).toBe(3);
    });
  }

  it('debounces and fires onAutosave', async () => {
    vi.useFakeTimers();
    const save = vi.fn();
    const { result } = renderHook(() =>
      useManuscriptDraft({ onAutosave: save, autosaveDebounceMs: 100 }),
    );

    act(() => result.current.updateChapter(0, { body: 'changed' }));
    expect(save).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0][0][0].body).toBe('changed');
    vi.useRealTimers();
  });

  it.each([
    ['a negative value', -5],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
  ])('autosaveDebounceMs: %s falls back to 800', (_name, autosaveDebounceMs) => {
    vi.useFakeTimers();
    const save = vi.fn();
    const { result } = renderHook(() =>
      useManuscriptDraft({ onAutosave: save, autosaveDebounceMs }),
    );
    act(() => result.current.updateChapter(0, { body: 'changed' }));
    act(() => {
      vi.advanceTimersByTime(799);
    });
    expect(save).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(save).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('flushes a pending autosave on unmount', () => {
    vi.useFakeTimers();
    try {
      const save = vi.fn();
      const { result, unmount } = renderHook(() =>
        useManuscriptDraft({ onAutosave: save, autosaveDebounceMs: 1000 }),
      );

      act(() => result.current.updateChapter(0, { body: 'changed' }));
      expect(save).not.toHaveBeenCalled();

      unmount();

      expect(save).toHaveBeenCalledTimes(1);
      expect(save.mock.calls[0][0][0].body).toBe('changed');
    } finally {
      vi.useRealTimers();
    }
  });

  it('surfaces autosave errors', async () => {
    vi.useFakeTimers();
    try {
      const save = vi.fn(async () => {
        throw new Error('save failed');
      });
      const { result } = renderHook(() =>
        useManuscriptDraft({ onAutosave: save, autosaveDebounceMs: 100 }),
      );

      act(() => result.current.updateChapter(0, { body: 'changed' }));
      await act(async () => {
        vi.advanceTimersByTime(150);
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(result.current.autosaveError?.message).toBe('save failed');
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the draft dirty after a rejected autosave so the next flush retries', async () => {
    vi.useFakeTimers();
    try {
      let attempt = 0;
      const save = vi.fn(async () => {
        attempt += 1;
        if (attempt === 1) throw new Error('offline');
      });
      const { result } = renderHook(() =>
        useManuscriptDraft({ onAutosave: save, autosaveDebounceMs: 100 }),
      );

      act(() => result.current.updateChapter(0, { body: 'changed' }));
      await act(async () => {
        vi.advanceTimersByTime(150);
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(save).toHaveBeenCalledTimes(1);
      expect(result.current.autosaveError?.message).toBe('offline');

      await act(async () => {
        result.current.flushAutosave();
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(save).toHaveBeenCalledTimes(2);
      expect(save.mock.calls[1][0][0].body).toBe('changed');
    } finally {
      vi.useRealTimers();
    }
  });

  it('runs one autosave at a time and ends with the latest draft saved', async () => {
    const pending: Array<{ body: string; settle: (error?: Error) => void }> = [];
    let inFlight = 0;
    let maxInFlight = 0;
    const save = vi.fn(
      (chapters: Array<{ body: string }>) =>
        new Promise<void>((resolve, reject) => {
          inFlight += 1;
          maxInFlight = Math.max(maxInFlight, inFlight);
          pending.push({
            body: chapters[0].body,
            settle: (error) => {
              inFlight -= 1;
              if (error) reject(error);
              else resolve();
            },
          });
        }),
    );
    const { result, unmount } = renderHook(() =>
      useManuscriptDraft({ onAutosave: save, autosaveDebounceMs: 10_000 }),
    );

    act(() => result.current.updateChapter(0, { body: 'v1' }));
    act(() => result.current.flushAutosave());
    act(() => result.current.updateChapter(0, { body: 'v2' }));
    act(() => result.current.flushAutosave());
    expect(pending.map((call) => call.body)).toEqual(['v1']);

    // The older save fails after the newer edit; the queued flush still saves it.
    await act(async () => pending[0].settle(new Error('offline')));
    expect(pending.map((call) => call.body)).toEqual(['v1', 'v2']);

    act(() => result.current.updateChapter(0, { body: 'v3' }));
    unmount();
    await act(async () => pending[1].settle());
    expect(pending.map((call) => call.body)).toEqual(['v1', 'v2', 'v3']);
    await act(async () => pending[2].settle());

    expect(maxInFlight).toBe(1);
    expect(save).toHaveBeenCalledTimes(3);
  });

  it('stops retrying once an autosave succeeds', async () => {
    vi.useFakeTimers();
    try {
      const save = vi.fn(async () => {});
      const { result } = renderHook(() =>
        useManuscriptDraft({ onAutosave: save, autosaveDebounceMs: 100 }),
      );

      act(() => result.current.updateChapter(0, { body: 'changed' }));
      await act(async () => {
        vi.advanceTimersByTime(150);
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(save).toHaveBeenCalledTimes(1);

      await act(async () => {
        result.current.flushAutosave();
        await Promise.resolve();
      });
      expect(save).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not autosave the initial draft before a change', () => {
    vi.useFakeTimers();
    try {
      const save = vi.fn();
      renderHook(() => useManuscriptDraft({ onAutosave: save, autosaveDebounceMs: 100 }));

      act(() => {
        vi.advanceTimersByTime(150);
      });

      expect(save).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not autosave the unchanged initial draft under StrictMode', () => {
    vi.useFakeTimers();
    try {
      const save = vi.fn();
      const { unmount } = renderHook(
        () => useManuscriptDraft({ onAutosave: save, autosaveDebounceMs: 100 }),
        { wrapper: StrictMode },
      );
      act(() => {
        vi.advanceTimersByTime(150);
      });
      unmount();
      expect(save).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('still autosaves a real edit under StrictMode', () => {
    vi.useFakeTimers();
    try {
      const save = vi.fn();
      const { result } = renderHook(
        () => useManuscriptDraft({ onAutosave: save, autosaveDebounceMs: 100 }),
        { wrapper: StrictMode },
      );
      act(() => result.current.updateChapter(0, { body: 'changed' }));
      act(() => {
        vi.advanceTimersByTime(150);
      });
      expect(save).toHaveBeenCalledTimes(1);
      expect(save.mock.calls[0][0][0].body).toBe('changed');
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(['pagehide', 'beforeunload'])('flushes a pending autosave on %s', (type) => {
    vi.useFakeTimers();
    try {
      const save = vi.fn();
      const { result } = renderHook(() =>
        useManuscriptDraft({ onAutosave: save, autosaveDebounceMs: 100 }),
      );
      act(() => result.current.updateChapter(0, { body: 'changed' }));
      expect(save).not.toHaveBeenCalled();
      window.dispatchEvent(new Event(type));
      expect(save).toHaveBeenCalledTimes(1);
      expect(save.mock.calls[0][0][0].body).toBe('changed');
    } finally {
      vi.useRealTimers();
    }
  });

  it('autosaves a mapped payload and reacts to autosaveDeps changes', () => {
    vi.useFakeTimers();
    try {
      const save = vi.fn();
      const { result, rerender } = renderHook(
        ({ title }: { title: string }) =>
          useManuscriptDraft<{ title: string; chapters: unknown[] }>({
            onAutosave: save,
            autosaveDebounceMs: 100,
            autosaveDeps: [title],
            autosavePayload: (chapters) => ({ title, chapters }),
          }),
        { initialProps: { title: 'Draft' } },
      );

      act(() => result.current.updateChapter(0, { body: 'changed' }));
      act(() => {
        vi.advanceTimersByTime(150);
      });
      expect(save).toHaveBeenCalledTimes(1);
      expect(save.mock.calls[0][0]).toMatchObject({ title: 'Draft' });

      rerender({ title: 'Renamed' });
      act(() => {
        vi.advanceTimersByTime(150);
      });
      expect(save).toHaveBeenCalledTimes(2);
      expect(save.mock.calls[1][0]).toMatchObject({ title: 'Renamed' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('uses the most recently supplied onAutosave, including one added after setup', () => {
    vi.useFakeTimers();
    try {
      const first = vi.fn();
      const second = vi.fn();
      const { result, rerender } = renderHook(
        ({ onAutosave }: { onAutosave?: (draft: unknown) => void }) =>
          useManuscriptDraft({ onAutosave, autosaveDebounceMs: 100 }),
        { initialProps: {} as { onAutosave?: (draft: unknown) => void } },
      );

      rerender({ onAutosave: first });
      act(() => result.current.updateChapter(0, { body: 'one' }));
      act(() => {
        vi.advanceTimersByTime(150);
      });
      expect(first).toHaveBeenCalledTimes(1);

      rerender({ onAutosave: second });
      act(() => result.current.updateChapter(0, { body: 'two' }));
      act(() => {
        vi.advanceTimersByTime(150);
      });
      expect(first).toHaveBeenCalledTimes(1);
      expect(second).toHaveBeenCalledTimes(1);
      expect((second.mock.calls[0][0] as { body: string }[])[0].body).toBe('two');
    } finally {
      vi.useRealTimers();
    }
  });

  it('hands onAutosave a structured-cloneable payload', () => {
    vi.useFakeTimers();
    try {
      const save = vi.fn();
      const { result } = renderHook(() =>
        useManuscriptDraft({ onAutosave: save, autosaveDebounceMs: 100 }),
      );
      act(() => result.current.updateChapter(0, { body: 'changed' }));
      act(() => result.current.flushAutosave());
      expect(structuredClone(save.mock.calls[0][0])).toEqual(save.mock.calls[0][0]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('useManuscriptDraft (React) — generated chapter ids', () => {
  it('never reuses an id still in the list within one millisecond', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1);
    const { result } = renderHook(() => useManuscriptDraft());

    act(() => {
      result.current.addChapter();
      result.current.removeChapter(0);
      result.current.addChapter();
    });

    const ids = result.current.chapters.map((chapter) => chapter.id);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    now.mockRestore();
  });
});
