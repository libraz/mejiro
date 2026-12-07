// @vitest-environment happy-dom
/** @jsxImportSource react */

import {
  MejiroError,
  type MejiroStorage,
  type PageTurnEffect,
  parseAnnotations,
  type TurnDirection,
} from '@libraz/mejiro';
import { type ChapterLayout, MejiroBook, type SpeechSegment } from '@libraz/mejiro/book';
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expectTypeErrors } from '../../mejiro/tests/type-probe.js';
import {
  MejiroPageSlider,
  MejiroPageTurn,
  MejiroReader,
  type UsePageTurnReturn,
  useAnnotations,
  useAutoTurn,
  useBookmarks,
  useEpubProject,
  useMejiroBook,
  usePageTurn,
  useReadAloud,
  useReadingPosition,
  useSpread,
} from '../src/index.js';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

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

describe('persistence hooks take host ids', () => {
  it('useBookmarks.add keeps a given id and createdAt, and replaces the entry with that id', () => {
    const { result } = renderHook(() => useBookmarks({ key: 'k', storage: memoryStorage() }));

    act(() => {
      result.current.add({
        id: 'remote',
        createdAt: 5,
        chapterIndex: 2,
        paragraphIndex: 4,
        charIndex: 1,
      });
    });
    expect(result.current.bookmarks).toEqual([
      { id: 'remote', createdAt: 5, chapterIndex: 2, paragraphIndex: 4, charIndex: 1 },
    ]);

    act(() => {
      result.current.add({ id: 'remote', chapterIndex: 0, paragraphIndex: 1, charIndex: 0 });
    });
    expect(result.current.bookmarks).toHaveLength(1);
    expect(result.current.bookmarks[0]).toMatchObject({ id: 'remote', chapterIndex: 0 });
  });

  it('useAnnotations.add keeps a given id and createdAt, and replaces the entry with that id', () => {
    const { result } = renderHook(() => useAnnotations({ key: 'k', storage: memoryStorage() }));
    const start = { paragraphIndex: 1, charIndex: 0 };
    const end = { paragraphIndex: 1, charIndex: 4 };

    act(() => {
      result.current.add({ id: 'remote', createdAt: 5, chapterIndex: 0, start, end });
    });
    expect(result.current.annotations).toEqual([
      { id: 'remote', createdAt: 5, chapterIndex: 0, start, end },
    ]);

    act(() => {
      result.current.add({ id: 'remote', chapterIndex: 3, start, end, color: 'red' });
    });
    expect(result.current.annotations).toHaveLength(1);
    expect(result.current.annotations[0]).toMatchObject({ id: 'remote', chapterIndex: 3 });
  });

  it('useAnnotations.add stores a backward range in reading order, so it survives a reload', () => {
    const storage = memoryStorage();
    const { result, unmount } = renderHook(() => useAnnotations({ key: 'k', storage }));

    let added: ReturnType<typeof result.current.add> | undefined;
    act(() => {
      added = result.current.add({
        chapterIndex: 2,
        start: { paragraphIndex: 4, charIndex: 9 },
        end: { paragraphIndex: 4, charIndex: 2 },
      });
    });
    unmount();

    expect(added?.start).toEqual({ paragraphIndex: 4, charIndex: 2 });
    expect(added?.end).toEqual({ paragraphIndex: 4, charIndex: 9 });
    expect(parseAnnotations(storage.data.get('k') ?? null)).toEqual([added]);
  });
});

describe('a negative or non-finite debounce falls back to the default', () => {
  const ANCHOR = { chapterIndex: 0, paragraphIndex: 0, charIndex: 0 };
  const persistence: [string, (debounceMs: number, storage: MejiroStorage) => () => void][] = [
    [
      'useBookmarks',
      (debounceMs, storage) => {
        const { result } = renderHook(() => useBookmarks({ key: 'k', storage, debounceMs }));
        return () => result.current.add({ chapterIndex: 0, paragraphIndex: 0, charIndex: 0 });
      },
    ],
    [
      'useAnnotations',
      (debounceMs, storage) => {
        const { result } = renderHook(() => useAnnotations({ key: 'k', storage, debounceMs }));
        return () => result.current.add({ chapterIndex: 0, start: ANCHOR, end: ANCHOR });
      },
    ],
    [
      'useReadingPosition',
      (debounceMs, storage) => {
        const { result } = renderHook(() => useReadingPosition({ key: 'k', storage, debounceMs }));
        return () => result.current.save(ANCHOR);
      },
    ],
  ];

  for (const debounceMs of [Number.NaN, -1]) {
    it.each(persistence)(`%s writes 250 ms after a change for ${debounceMs}`, (_name, mount) => {
      vi.useFakeTimers();
      const storage = memoryStorage();
      const change = mount(debounceMs, storage);

      act(() => change());
      act(() => {
        vi.advanceTimersByTime(249);
      });
      expect(storage.data.has('k')).toBe(false);
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(storage.data.has('k')).toBe(true);
    });

    it(`useEpubProject schedules its preview 250 ms out for ${debounceMs}`, () => {
      vi.useFakeTimers();
      const timeout = vi.spyOn(globalThis, 'setTimeout');
      const { unmount } = renderHook(() => useEpubProject({ debounceMs }));

      const delays = timeout.mock.calls.map(([, delay]) => delay);
      expect(delays).toContain(250);
      expect(delays).not.toContain(debounceMs);
      unmount();
    });

    it(`useMejiroBook applies a change at once for ${debounceMs}`, () => {
      vi.useFakeTimers();
      const apply = vi.spyOn(MejiroBook.prototype, 'updateOptions');
      const { result } = renderHook(() =>
        useMejiroBook({ fontFamily: 'serif', fontSize: 16 }, { debounceMs }),
      );

      act(() => {
        void result.current.updateOptions({ fontSize: 20 });
      });

      expect(apply).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    });
  }
});

/** Animation frames that run only when the test steps them, on a clock it owns. */
function installFrames() {
  let now = 1000;
  let nextId = 1;
  const queue = new Map<number, FrameRequestCallback>();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = nextId++;
    queue.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    queue.delete(id);
  });
  return {
    frame(): void {
      now += 16;
      const due = [...queue.values()];
      queue.clear();
      act(() => {
        for (const cb of due) cb(now);
      });
    },
    flush(): void {
      for (let i = 0; i < 500 && queue.size > 0; i++) this.frame();
    },
  };
}

const PAGE_WIDTH = 300;

function mountPageTurn(effect: PageTurnEffect = 'slide') {
  const onTurn = vi.fn<(direction: TurnDirection) => void>();
  const onTurnEnd = vi.fn<(direction: TurnDirection, committed: boolean) => void>();
  const latest = { current: undefined as unknown as UsePageTurnReturn };
  function Harness({ tick }: { tick: number }) {
    const pageTurn = usePageTurn({
      effect,
      pageWidth: PAGE_WIDTH,
      canTurn: () => true,
      onTurn,
      onTurnEnd,
    });
    latest.current = pageTurn;
    return (
      <MejiroPageTurn {...pageTurn.layerProps} destination={<p />} data-tick={tick}>
        <p className="live-page" />
      </MejiroPageTurn>
    );
  }
  const view = render(<Harness tick={0} />);
  const layer = view.container.querySelector('.mejiro-turn') as HTMLElement;
  Object.defineProperty(layer, 'clientWidth', { configurable: true, value: PAGE_WIDTH });
  return {
    onTurn,
    onTurnEnd,
    latest,
    layer,
    rerender: (tick: number) => view.rerender(<Harness tick={tick} />),
  };
}

describe('usePageTurn layer props', () => {
  it('turns one page through MejiroPageTurn with layerProps spread on it', () => {
    const frames = installFrames();
    const m = mountPageTurn();

    act(() => m.latest.current.start('next'));
    frames.frame();
    const current = m.layer.querySelector('.mejiro-turn-current') as HTMLElement;
    expect(current.style.transform).not.toBe('');
    frames.flush();

    expect(m.onTurn.mock.calls).toEqual([['next']]);
    expect(m.onTurnEnd.mock.calls).toEqual([['next', true]]);
    expect(m.latest.current.turn).toBeNull();
    expect(current.style.transform).toBe('');
  });

  it('keeps layerRef the same function across renders', () => {
    installFrames();
    const m = mountPageTurn();
    const first = m.latest.current.layerProps.layerRef;

    m.rerender(1);
    act(() => m.latest.current.start('next'));

    expect(m.latest.current.layerProps.layerRef).toBe(first);
    expect(m.latest.current.layerProps.turn).toEqual({ direction: 'next', phase: 'settling' });
  });

  it('cancel ends a turn that has not landed without committing it', () => {
    const frames = installFrames();
    const m = mountPageTurn();
    act(() => m.latest.current.start('next'));
    frames.frame();

    act(() => m.latest.current.cancel());

    expect(m.onTurn).not.toHaveBeenCalled();
    expect(m.onTurnEnd.mock.calls).toEqual([['next', false]]);
    expect(m.latest.current.turn).toBeNull();
    frames.flush();
    expect(m.onTurn).not.toHaveBeenCalled();
  });

  it('cancel does nothing during the frame after onTurn', () => {
    const frames = installFrames();
    const m = mountPageTurn();
    act(() => m.latest.current.start('next'));
    for (let i = 0; i < 200 && m.onTurn.mock.calls.length === 0; i++) frames.frame();
    expect(m.onTurn).toHaveBeenCalledWith('next');

    act(() => m.latest.current.cancel());

    expect(m.onTurnEnd).not.toHaveBeenCalled();
    frames.frame();
    expect(m.onTurnEnd.mock.calls).toEqual([['next', true]]);
  });
});

describe('useSpread.viewAt', () => {
  it('reads the view at an index, and null off the layout or for a non-integer', () => {
    const layout = {
      pageCount: 6,
      getSpread: vi.fn((spreadIndex: number) => ({ spreadIndex, pageCount: 6 })),
    } as unknown as ChapterLayout;
    const { result } = renderHook(() =>
      useSpread(layout, { turnDurationMs: 0, enableKeyboard: false, spreadMode: 'double' }),
    );

    expect(result.current.viewAt(1)).toEqual({
      spread: { spreadIndex: 1, pageCount: 6 },
      singleSide: null,
    });
    expect(result.current.index).toBe(0);
    expect(result.current.viewAt(1.5)).toBeNull();
    expect(result.current.viewAt(-1)).toBeNull();
    expect(result.current.viewAt(3)).toBeNull();
  });
});

describe('MejiroPageSlider label', () => {
  function slider(container: HTMLElement): HTMLInputElement {
    return container.querySelector('.mejiro-reader-page-slider-input') as HTMLInputElement;
  }

  it('reports the percentage as the value text without a label', () => {
    const { container } = render(<MejiroPageSlider fraction={0.42} onFractionCommit={vi.fn()} />);

    expect(slider(container).getAttribute('aria-valuetext')).toBe('42%');
    expect(container.querySelector('.mejiro-reader-page-slider-label')).toBeNull();
  });

  it('calls a function label with the fraction under the handle, during a drag too', () => {
    const label = (fraction: number) => `p. ${Math.round(fraction * 10)}`;
    const { container } = render(
      <MejiroPageSlider fraction={0.4} onFractionCommit={vi.fn()} label={label} />,
    );
    const shown = () => container.querySelector('.mejiro-reader-page-slider-label')?.textContent;

    expect(slider(container).getAttribute('aria-valuetext')).toBe('p. 4');
    expect(shown()).toBe('p. 4');

    fireEvent.input(slider(container), { target: { value: '800' } });

    expect(slider(container).getAttribute('aria-valuetext')).toBe('p. 8');
    expect(shown()).toBe('p. 8');
  });
});

describe('useReadAloud failures', () => {
  const SEGMENTS: SpeechSegment[] = [
    {
      text: 'one',
      start: { paragraphIndex: 0, charIndex: 0 },
      end: { paragraphIndex: 0, charIndex: 3 },
    },
  ];

  it('reports missing speech synthesis as environment-unsupported', () => {
    vi.stubGlobal('speechSynthesis', undefined);
    const onError = vi.fn();
    const { result } = renderHook(() => useReadAloud({ onError }));

    act(() => result.current.speak(SEGMENTS));

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toBeInstanceOf(MejiroError);
    expect(onError.mock.calls[0][0]).toMatchObject({ code: 'environment-unsupported' });
  });

  it('sends the failure to console.warn without onError', () => {
    vi.stubGlobal('speechSynthesis', undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { result } = renderHook(() => useReadAloud());

    act(() => result.current.speak(SEGMENTS));

    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toBeInstanceOf(MejiroError);
  });

  it('reports a failed utterance as speech-failed with the event error as cause', () => {
    const spoken: { onerror: ((event: { error: string }) => void) | null }[] = [];
    vi.stubGlobal('speechSynthesis', {
      speak: (utterance: (typeof spoken)[number]) => spoken.push(utterance),
      cancel: vi.fn(),
      getVoices: () => [],
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    vi.stubGlobal(
      'SpeechSynthesisUtterance',
      class {
        onerror = null;
        constructor(readonly text: string) {}
      },
    );
    const onError = vi.fn();
    const { result } = renderHook(() => useReadAloud({ onError }));

    act(() => result.current.speak(SEGMENTS));
    act(() => spoken[0].onerror?.({ error: 'synthesis-failed' }));

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toBeInstanceOf(MejiroError);
    expect(onError.mock.calls[0][0]).toMatchObject({
      code: 'speech-failed',
      cause: 'synthesis-failed',
    });
    expect(result.current.speaking).toBe(false);
  });
});

describe('useAutoTurn without an interval', () => {
  it('stays stopped', () => {
    vi.useFakeTimers();
    const onTurn = vi.fn();
    const { result } = renderHook(() => useAutoTurn({ onTurn }));

    act(() => {
      vi.advanceTimersByTime(600_000);
    });

    expect(result.current.running).toBe(false);
    expect(onTurn).not.toHaveBeenCalled();
  });
});

describe('MejiroReader preferences', () => {
  it('reads uncontrolled preferences once, at mount', () => {
    const { container, rerender } = render(
      <MejiroReader epub={null} preferences={{ paperTexture: 'laid' }} />,
    );
    const root = () => container.querySelector('.mejiro-reader') as HTMLElement;
    expect(root().getAttribute('data-mejiro-paper-texture')).toBe('laid');

    rerender(<MejiroReader epub={null} preferences={{ paperTexture: 'none' }} />);

    expect(root().getAttribute('data-mejiro-paper-texture')).toBe('laid');
  });
});

describe('the package index names the reader-surface types', () => {
  it('re-exports the core types the reader props and hooks use', () => {
    expectTypeErrors(
      `import type {
  AnnotationInput,
  Bookmark,
  BookmarkInput,
  MejiroPageFurniture,
  MejiroReaderPreferences,
  MejiroTapZones,
  PageFurnitureItem,
  PageFurnitureLine,
  PagePadding,
  PageProgressionDirection,
  PageTurnEffect,
  PaperTexture,
  ReaderSelection,
  SelectionMenuItem,
  SelectionTrigger,
  TapZoneAction,
  TurnDirection,
} from '@libraz/mejiro-react';
const preferences: MejiroReaderPreferences = { turnEffect: 'curl', paperTexture: 'laid' satisfies PaperTexture };
const padding: PagePadding = { paddingX: 1, paddingY: 2, paddingBottom: 3 };
const effect: PageTurnEffect = 'slide';
const progression: PageProgressionDirection = 'ltr';
const direction: TurnDirection = 'prev';
const action: TapZoneAction = direction;
const zones: MejiroTapZones = { left: action, sideRatio: 0.3 };
const item: PageFurnitureItem = 'pageNumber';
const line: PageFurnitureLine = { left: [item] };
const furniture: MejiroPageFurniture = { footer: line };
const trigger: SelectionTrigger = 'long-press';
const menuItem: SelectionMenuItem = { id: 'dict', label: 'Dictionary' };
const selection: ReaderSelection = {
  text: '',
  range: {
    start: { chapterIndex: 0, paragraphIndex: 0, charIndex: 0 },
    end: { chapterIndex: 0, paragraphIndex: 0, charIndex: 1 },
  },
};
const bookmark: BookmarkInput = { id: 'remote', chapterIndex: 0, paragraphIndex: 0, charIndex: 0 };
const fresh: BookmarkInput = { chapterIndex: 0, paragraphIndex: 0, charIndex: 0 };
const saved: Bookmark = { ...fresh, id: 'x' };
const annotation: AnnotationInput = {
  chapterIndex: 0,
  start: { paragraphIndex: 0, charIndex: 4 },
  end: { paragraphIndex: 0, charIndex: 0 },
};
const badTrigger: SelectionTrigger = 'hold';`,
      { fails: ['const badTrigger'] },
    );
  });

  it('exports PageTurnLayerProps as what usePageTurn hands to MejiroPageTurn', () => {
    expectTypeErrors(
      `import { createElement } from 'react';
import {
  MejiroPageTurn,
  type PageTurnLayerProps,
  type UsePageTurnReturn,
  usePageTurn,
} from '@libraz/mejiro-react';
declare const pageTurn: UsePageTurnReturn;
const props: PageTurnLayerProps = pageTurn.layerProps;
const ref: (element: HTMLElement | null) => void = props.layerRef;
const width: number = props.pageWidth;
createElement(MejiroPageTurn, { ...props, children: null });
createElement(MejiroPageTurn, { effect: 'none', pageWidth: 300, children: null });
usePageTurn({ effect: 'curl', pageWidth: 300, canTurn: () => true, onTurn: () => {} });
pageTurn.handlers;
pageTurn.layerRef;
createElement(MejiroPageTurn, { effect: 'none', span: 300, children: null });`,
      {
        fails: [
          'pageTurn.handlers;',
          'pageTurn.layerRef;',
          "createElement(MejiroPageTurn, { effect: 'none', span: 300",
        ],
      },
    );
  });
});
