// @vitest-environment happy-dom

import {
  MejiroError,
  type MejiroStorage,
  type PageTurnEffect,
  parseAnnotations,
  type TurnDirection,
} from '@libraz/mejiro';
import { type ChapterLayout, MejiroBook, type SpeechSegment } from '@libraz/mejiro/book';
import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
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

const mounted: VueWrapper[] = [];

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Runs `setup` inside a mounted component and hands back what it returned. */
function withSetup<T>(setup: () => T): { result: T; unmount: () => void } {
  let result!: T;
  const wrapper = mount(
    defineComponent({
      setup() {
        result = setup();
        return () => null;
      },
    }),
  );
  mounted.push(wrapper);
  return {
    result,
    unmount: () => {
      mounted.splice(mounted.indexOf(wrapper), 1);
      wrapper.unmount();
    },
  };
}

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

describe('persistence composables take host ids', () => {
  it('useBookmarks.add keeps a given id and createdAt, and replaces the entry with that id', () => {
    const { result } = withSetup(() => useBookmarks({ key: 'k', storage: memoryStorage() }));

    result.add({ id: 'remote', createdAt: 5, chapterIndex: 2, paragraphIndex: 4, charIndex: 1 });
    expect(result.bookmarks.value).toEqual([
      { id: 'remote', createdAt: 5, chapterIndex: 2, paragraphIndex: 4, charIndex: 1 },
    ]);

    result.add({ id: 'remote', chapterIndex: 0, paragraphIndex: 1, charIndex: 0 });
    expect(result.bookmarks.value).toHaveLength(1);
    expect(result.bookmarks.value[0]).toMatchObject({ id: 'remote', chapterIndex: 0 });
  });

  it('useAnnotations.add keeps a given id and createdAt, and replaces the entry with that id', () => {
    const { result } = withSetup(() => useAnnotations({ key: 'k', storage: memoryStorage() }));
    const start = { paragraphIndex: 1, charIndex: 0 };
    const end = { paragraphIndex: 1, charIndex: 4 };

    result.add({ id: 'remote', createdAt: 5, chapterIndex: 0, start, end });
    expect(result.annotations.value).toEqual([
      { id: 'remote', createdAt: 5, chapterIndex: 0, start, end },
    ]);

    result.add({ id: 'remote', chapterIndex: 3, start, end, color: 'red' });
    expect(result.annotations.value).toHaveLength(1);
    expect(result.annotations.value[0]).toMatchObject({ id: 'remote', chapterIndex: 3 });
  });

  it('useAnnotations.add stores a backward range in reading order, so it survives a reload', () => {
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() => useAnnotations({ key: 'k', storage }));

    const added = result.add({
      chapterIndex: 2,
      start: { paragraphIndex: 4, charIndex: 9 },
      end: { paragraphIndex: 4, charIndex: 2 },
    });
    unmount();

    expect(added.start).toEqual({ paragraphIndex: 4, charIndex: 2 });
    expect(added.end).toEqual({ paragraphIndex: 4, charIndex: 9 });
    expect(parseAnnotations(storage.data.get('k') ?? null)).toEqual([added]);
  });
});

describe('a negative or non-finite debounce falls back to the default', () => {
  const ANCHOR = { chapterIndex: 0, paragraphIndex: 0, charIndex: 0 };
  const persistence: [string, (debounceMs: number, storage: MejiroStorage) => () => void][] = [
    [
      'useBookmarks',
      (debounceMs, storage) => {
        const { result } = withSetup(() => useBookmarks({ key: 'k', storage, debounceMs }));
        return () => result.add({ chapterIndex: 0, paragraphIndex: 0, charIndex: 0 });
      },
    ],
    [
      'useAnnotations',
      (debounceMs, storage) => {
        const { result } = withSetup(() => useAnnotations({ key: 'k', storage, debounceMs }));
        return () => result.add({ chapterIndex: 0, start: ANCHOR, end: ANCHOR });
      },
    ],
    [
      'useReadingPosition',
      (debounceMs, storage) => {
        const { result } = withSetup(() => useReadingPosition({ key: 'k', storage, debounceMs }));
        return () => result.save(ANCHOR);
      },
    ],
  ];

  for (const debounceMs of [Number.NaN, -1]) {
    it.each(persistence)(`%s writes 250 ms after a change for ${debounceMs}`, (_name, setup) => {
      vi.useFakeTimers();
      const storage = memoryStorage();
      const change = setup(debounceMs, storage);

      change();
      vi.advanceTimersByTime(249);
      expect(storage.data.has('k')).toBe(false);
      vi.advanceTimersByTime(1);
      expect(storage.data.has('k')).toBe(true);
    });

    it(`useEpubProject schedules its preview 250 ms out for ${debounceMs}`, () => {
      vi.useFakeTimers();
      const timeout = vi.spyOn(globalThis, 'setTimeout');
      const { unmount } = withSetup(() => useEpubProject({ debounceMs }));

      const delays = timeout.mock.calls.map(([, delay]) => delay);
      expect(delays).toContain(250);
      expect(delays).not.toContain(debounceMs);
      unmount();
    });

    it(`useMejiroBook applies a change at once for ${debounceMs}`, () => {
      vi.useFakeTimers();
      const apply = vi.spyOn(MejiroBook.prototype, 'updateOptions');
      const { result } = withSetup(() =>
        useMejiroBook({ fontFamily: 'serif', fontSize: 16 }, { debounceMs }),
      );

      void result.updateOptions({ fontSize: 20 });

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
    async frame(): Promise<void> {
      now += 16;
      const due = [...queue.values()];
      queue.clear();
      for (const cb of due) cb(now);
      await nextTick();
    },
    async flush(): Promise<void> {
      for (let i = 0; i < 500 && queue.size > 0; i++) await this.frame();
    },
  };
}

const PAGE_WIDTH = 300;

async function mountPageTurn(effect: PageTurnEffect = 'slide') {
  const onTurn = vi.fn<(direction: TurnDirection) => void>();
  const onTurnEnd = vi.fn<(direction: TurnDirection, committed: boolean) => void>();
  const latest = { current: undefined as unknown as UsePageTurnReturn };
  const tick = ref(0);
  const Harness = defineComponent({
    setup() {
      const pageTurn = usePageTurn({
        effect,
        pageWidth: PAGE_WIDTH,
        canTurn: () => true,
        onTurn,
        onTurnEnd,
      });
      latest.current = pageTurn;
      return () =>
        h(
          MejiroPageTurn,
          { ...pageTurn.layerProps.value, 'data-tick': tick.value },
          {
            default: () => h('p', { class: 'live-page' }),
            destination: () => h('p'),
          },
        );
    },
  });
  const wrapper = mount(Harness);
  mounted.push(wrapper);
  await nextTick();
  const layer = wrapper.element as HTMLElement;
  Object.defineProperty(layer, 'clientWidth', { configurable: true, value: PAGE_WIDTH });
  return {
    onTurn,
    onTurnEnd,
    latest,
    layer,
    rerender: async (next: number) => {
      tick.value = next;
      await nextTick();
    },
  };
}

describe('usePageTurn layer props', () => {
  it('turns one page through MejiroPageTurn with layerProps bound on it', async () => {
    const frames = installFrames();
    const m = await mountPageTurn();

    m.latest.current.start('next');
    await nextTick();
    await frames.frame();
    const current = m.layer.querySelector('.mejiro-turn-current') as HTMLElement;
    expect(current.style.transform).not.toBe('');
    await frames.flush();

    expect(m.onTurn.mock.calls).toEqual([['next']]);
    expect(m.onTurnEnd.mock.calls).toEqual([['next', true]]);
    expect(m.latest.current.turn.value).toBeNull();
    expect(current.style.transform).toBe('');
  });

  it('keeps layerRef the same function across renders', async () => {
    installFrames();
    const m = await mountPageTurn();
    const first = m.latest.current.layerProps.value.layerRef;

    await m.rerender(1);
    m.latest.current.start('next');
    await nextTick();

    expect(m.layer.getAttribute('data-tick')).toBe('1');
    expect(m.latest.current.layerProps.value.layerRef).toBe(first);
    expect(m.latest.current.layerProps.value.turn).toEqual({
      direction: 'next',
      phase: 'settling',
    });
  });

  it('cancel ends a turn that has not landed without committing it', async () => {
    const frames = installFrames();
    const m = await mountPageTurn();
    m.latest.current.start('next');
    await frames.frame();

    m.latest.current.cancel();

    expect(m.onTurn).not.toHaveBeenCalled();
    expect(m.onTurnEnd.mock.calls).toEqual([['next', false]]);
    expect(m.latest.current.turn.value).toBeNull();
    await frames.flush();
    expect(m.onTurn).not.toHaveBeenCalled();
  });

  it('cancel does nothing during the frame after onTurn', async () => {
    const frames = installFrames();
    const m = await mountPageTurn();
    m.latest.current.start('next');
    for (let i = 0; i < 200 && m.onTurn.mock.calls.length === 0; i++) await frames.frame();
    expect(m.onTurn).toHaveBeenCalledWith('next');

    m.latest.current.cancel();

    expect(m.onTurnEnd).not.toHaveBeenCalled();
    await frames.frame();
    expect(m.onTurnEnd.mock.calls).toEqual([['next', true]]);
  });
});

describe('useSpread.viewAt', () => {
  it('reads the view at an index, and null off the layout or for a non-integer', () => {
    const layout = {
      pageCount: 6,
      getSpread: vi.fn((spreadIndex: number) => ({ spreadIndex, pageCount: 6 })),
    } as unknown as ChapterLayout;
    const { result } = withSetup(() =>
      useSpread(layout, { turnDurationMs: 0, enableKeyboard: false, spreadMode: 'double' }),
    );

    expect(result.viewAt(1)).toEqual({
      spread: { spreadIndex: 1, pageCount: 6 },
      singleSide: null,
    });
    expect(result.index.value).toBe(0);
    expect(result.viewAt(1.5)).toBeNull();
    expect(result.viewAt(-1)).toBeNull();
    expect(result.viewAt(3)).toBeNull();
  });
});

describe('MejiroPageSlider label', () => {
  function slider(wrapper: VueWrapper): HTMLInputElement {
    return wrapper.element.querySelector('.mejiro-reader-page-slider-input') as HTMLInputElement;
  }

  it('reports the percentage as the value text without a label', () => {
    const wrapper = mount(MejiroPageSlider, { props: { fraction: 0.42 } });
    mounted.push(wrapper);

    expect(slider(wrapper).getAttribute('aria-valuetext')).toBe('42%');
    expect(wrapper.element.querySelector('.mejiro-reader-page-slider-label')).toBeNull();
  });

  it('calls a function label with the fraction under the handle, during a drag too', async () => {
    const label = (fraction: number) => `p. ${Math.round(fraction * 10)}`;
    const wrapper = mount(MejiroPageSlider, { props: { fraction: 0.4, label } });
    mounted.push(wrapper);
    const shown = () =>
      wrapper.element.querySelector('.mejiro-reader-page-slider-label')?.textContent;

    expect(slider(wrapper).getAttribute('aria-valuetext')).toBe('p. 4');
    expect(shown()).toBe('p. 4');

    const input = slider(wrapper);
    input.value = '800';
    input.dispatchEvent(new Event('input'));
    await nextTick();

    expect(slider(wrapper).getAttribute('aria-valuetext')).toBe('p. 8');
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
    const { result } = withSetup(() => useReadAloud({ onError }));

    result.speak(SEGMENTS);

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toBeInstanceOf(MejiroError);
    expect(onError.mock.calls[0][0]).toMatchObject({ code: 'environment-unsupported' });
  });

  it('sends the failure to console.warn without onError', () => {
    vi.stubGlobal('speechSynthesis', undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { result } = withSetup(() => useReadAloud());

    result.speak(SEGMENTS);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('Speech synthesis is not available');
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
    const { result } = withSetup(() => useReadAloud({ onError }));

    result.speak(SEGMENTS);
    spoken[0].onerror?.({ error: 'synthesis-failed' });

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toBeInstanceOf(MejiroError);
    expect(onError.mock.calls[0][0]).toMatchObject({
      code: 'speech-failed',
      cause: 'synthesis-failed',
    });
    expect(result.speaking.value).toBe(false);
  });
});

describe('useAutoTurn without an interval', () => {
  it('stays stopped', () => {
    vi.useFakeTimers();
    const onTurn = vi.fn();
    const { result } = withSetup(() => useAutoTurn({ onTurn }));

    vi.advanceTimersByTime(600_000);

    expect(result.running.value).toBe(false);
    expect(onTurn).not.toHaveBeenCalled();
  });
});

describe('MejiroReader preferences', () => {
  it('reads uncontrolled preferences once, at mount', async () => {
    const wrapper = mount(MejiroReader, {
      props: { epub: null, preferences: { paperTexture: 'laid' } },
    });
    mounted.push(wrapper);
    const texture = () =>
      wrapper.find('.mejiro-reader').element.getAttribute('data-mejiro-paper-texture');
    expect(texture()).toBe('laid');

    await wrapper.setProps({ preferences: { paperTexture: 'none' } });

    expect(texture()).toBe('laid');
  });
});

describe('the package index names the reader-surface types', () => {
  it('re-exports the core types the reader props and composables use', () => {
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
} from '@libraz/mejiro-vue';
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

  it('re-exports the types the newer props, events and hook signatures carry', () => {
    expectTypeErrors(
      `import type { Ref } from 'vue';
import type {
  AnchorRange,
  AnnotationPatch,
  BookmarkPatch,
  BookSearchMatch,
  EpubBook,
  MenuAnchorRect,
  ResolvedPageFurniture,
  SpeechSegment,
  SpreadResult,
  UseAnnotationsReturn,
  UseBookmarksReturn,
  UseReadAloudReturn,
  UseSpreadReturn,
  SpreadView,
} from '@libraz/mejiro-vue';
declare const annotations: UseAnnotationsReturn;
declare const bookmarks: UseBookmarksReturn;
declare const readAloud: UseReadAloudReturn;
declare const view: SpreadView;
declare const epub: EpubBook;
declare const match: BookSearchMatch;
declare const furniture: ResolvedPageFurniture;
declare const rect: MenuAnchorRect;
declare const range: AnchorRange;
const annotationPatch: AnnotationPatch = { color: 'yellow', start: range.start };
const bookmarkPatch: BookmarkPatch = { label: 'x' };
annotations.update('id', annotationPatch);
bookmarks.update('id', bookmarkPatch);
const segments: readonly SpeechSegment[] = [];
readAloud.speak(segments);
const spread: SpreadResult = view.spread;
const left: number = rect.left;
const title: string | undefined = epub.chapters[0].title;
const badPatch: AnnotationPatch = { color: 1 };`,
      { fails: ['const badPatch'] },
    );
  });

  it('re-exports every type the adapter declarations import from the core', () => {
    expectTypeErrors(
      `import type {
  AddImageInput,
  AnchorRect,
  AssetResolver,
  BinaryInput,
  BookOptions,
  BookOptionsPatch,
  ChapterLayout,
  CoverInput,
  EditableEpub,
  EditableEpubBook,
  EditableEpubExportOptions,
  EditableImageBlock,
  EditableParagraphBlock,
  EditHistoryState,
  EpubChapter,
  EpubParseLimits,
  EpubProject,
  EpubProjectAsset,
  EpubProjectMetadata,
  FitPageSizeOptions,
  FontFamily,
  InChapterAnchor,
  InlineAnnotation,
  ManuscriptDialect,
  MejiroBook,
  PageResult,
  ParagraphPatch,
  RenderPage,
  SpreadPoint,
} from '@libraz/mejiro-vue';
declare const v0: AddImageInput;
declare const v1: AnchorRect;
declare const v2: AssetResolver;
declare const v3: BinaryInput;
declare const v4: BookOptions;
declare const v5: BookOptionsPatch;
declare const v6: ChapterLayout;
declare const v7: CoverInput;
declare const v8: EditableEpub;
declare const v9: EditableEpubBook;
declare const v10: EditableEpubExportOptions;
declare const v11: EditableImageBlock;
declare const v12: EditableParagraphBlock;
declare const v13: EditHistoryState;
declare const v14: EpubChapter;
declare const v15: EpubParseLimits;
declare const v16: EpubProject;
declare const v17: EpubProjectAsset;
declare const v18: EpubProjectMetadata;
declare const v19: FitPageSizeOptions;
declare const v20: FontFamily;
declare const v21: InChapterAnchor;
declare const v22: InlineAnnotation;
declare const v23: ManuscriptDialect;
declare const v24: MejiroBook;
declare const v25: PageResult;
declare const v26: ParagraphPatch;
declare const v27: RenderPage;
declare const v28: SpreadPoint;
declare const book: MejiroBook;
const options: Partial<BookOptions> = {};
const patch: BookOptionsPatch = {};
const geometry: FitPageSizeOptions = {};
const anchor: InChapterAnchor = { paragraphIndex: 0, charIndex: 0 };
const missing: NotExported = 1;`,
      { fails: ['const missing'] },
    );
  });

  it('types the slots of the reader, the spread and the page turn', () => {
    expectTypeErrors(
      `import type {
  MejiroManuscriptEditor,
  MejiroPageTurn,
  MejiroReader,
  MejiroReaderDropZoneSlot,
  MejiroReaderSettingsSlot,
  MejiroSpread,
  MejiroSpreadPageHeaderSlot,
} from '@libraz/mejiro-vue';
declare const reader: InstanceType<typeof MejiroReader>['$slots'];
declare const editor: InstanceType<typeof MejiroManuscriptEditor>['$slots'];
declare const spread: InstanceType<typeof MejiroSpread>['$slots'];
declare const turn: InstanceType<typeof MejiroPageTurn>['$slots'];
declare const payload: MejiroReaderSettingsSlot;
declare const dropZone: MejiroReaderDropZoneSlot;
declare const pageHeader: MejiroSpreadPageHeaderSlot;
reader.settings?.(payload);
editor.settings?.(payload);
reader.header?.();
reader.dropZone?.(dropZone);
reader.dropZone?.({ load: async () => null });
spread.pageHeader?.(pageHeader);
spread.pageHeader?.({ side: 'right', header: { title: 't', pageNumber: 1 } });
spread.indicator?.();
turn.default?.();
turn.destination?.();
turn.flap?.();
reader.settings?.({ preferences: 1 });
editor.settings?.({ preferences: 1 });
editor.nope;
reader.nope;
spread.pageHeader?.({ side: 'top', header: {} });
turn.nope;`,
      {
        fails: [
          'reader.settings?.({ preferences: 1 })',
          'editor.settings?.({ preferences: 1 })',
          'editor.nope',
          'reader.nope',
          "side: 'top'",
          'turn.nope',
        ],
      },
    );
  });

  it('exports PageTurnLayerProps as what usePageTurn hands to MejiroPageTurn', () => {
    expectTypeErrors(
      `import type { Ref } from 'vue';
import {
  type MejiroPageTurnProps,
  type PageTurnLayerProps,
  type UsePageTurnReturn,
  usePageTurn,
} from '@libraz/mejiro-vue';
declare const pageTurn: UsePageTurnReturn;
const layer: Readonly<Ref<PageTurnLayerProps>> = pageTurn.layerProps;
const props: PageTurnLayerProps = pageTurn.layerProps.value;
const ref: (element: HTMLElement | null) => void = props.layerRef;
const width: number = props.pageWidth;
const bound: MejiroPageTurnProps = { ...props };
const minimal: MejiroPageTurnProps = { effect: 'none', pageWidth: 300 };
usePageTurn({ effect: 'curl', pageWidth: 300, canTurn: () => true, onTurn: () => {} });
pageTurn.handlers;
pageTurn.layerRef;
const legacy: MejiroPageTurnProps = { effect: 'none', span: 300 };`,
      {
        fails: ['pageTurn.handlers;', 'pageTurn.layerRef;', 'const legacy'],
      },
    );
  });
});
