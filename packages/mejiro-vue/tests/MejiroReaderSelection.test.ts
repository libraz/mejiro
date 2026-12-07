// @vitest-environment happy-dom

import { DEFAULT_HIGHLIGHT_COLORS, MejiroError, type PageTurnEffect } from '@libraz/mejiro';
import type { AnchorRange, AnchorRect, SpreadPoint } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { LONG_PRESS_MS, placeMenu } from '@libraz/mejiro/render';
import { render } from '@testing-library/vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { ChapterLayout } from '../../mejiro/src/book/chapter-layout.js';
import { enMessages } from '../src/i18n.js';
import { MejiroReader, type MejiroReaderHandle } from '../src/MejiroReader.js';
import { giveElementsAClientBox } from './helpers/fixtures.js';

giveElementsAClientBox();

type Pointer = 'mouse' | 'touch' | 'pen';

/** Pages per chapter; each paragraph fills one page in the test DOM. */
const PAGES = 7;
/** Width the turn layer reports, in pixels; a 60px drag is past the commit distance. */
const LAYER_WIDTH = 100;

function pagedChapter(title: string): EpubBook['chapters'][number] {
  return {
    title,
    paragraphs: Array.from({ length: PAGES }, (_, i) => ({
      text: `段落${i}。`.repeat(40),
      inlineAnnotations: [],
    })),
  };
}

function book(): EpubBook {
  return {
    title: 'Selection Book',
    author: 'Author',
    chapters: [pagedChapter('First'), pagedChapter('Second')],
  };
}

// Client geometry: the right page's text spans x 0..600, y 0..400 from the surface origin.
const SPREAD_BOX = { left: 0, top: 0, width: 600, height: 460 };
const CONTENT_BOX = { left: 0, top: 0, width: 600, height: 400 };
const SURFACE_BOX = { left: 10, top: 5, width: 600, height: 460 };
const LIVE_BOX = { left: 100, top: 50, width: 20, height: 30 };
const ZERO_BOX = { left: 0, top: 0, width: 0, height: 0 };

function domRect(box: { left: number; top: number; width: number; height: number }): DOMRect {
  const { left, top, width, height } = box;
  const r = {
    left,
    top,
    width,
    height,
    x: left,
    y: top,
    right: left + width,
    bottom: top + height,
  };
  return { ...r, toJSON: () => r } as DOMRect;
}

/** One character per 10px down the text, one more per 100px across it, all in paragraph 0. */
function anchorAt(p: SpreadPoint) {
  return { paragraphIndex: 0, charIndex: Math.floor(p.y / 10) + Math.floor(p.x / 100) };
}

/** One rectangle per range, 10px of height per character, on the right page of spread 0. */
function rectsOf(range: AnchorRange): AnchorRect[] {
  const [a, b] = [range.start.charIndex, range.end.charIndex].sort((x, y) => x - y);
  if (a === b) return [];
  return [
    {
      spreadIndex: 0,
      pageIndex: 0,
      side: 'right',
      x: 200,
      y: a * 10,
      width: 20,
      height: (b - a) * 10,
    },
  ];
}

/** Drains timers and the renders they schedule. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await vi.runAllTimersAsync();
    await nextTick();
  }
}

/** Moves the fake clock on a millisecond, so Vue never drops an event as older than its listener. */
function tick(): void {
  vi.advanceTimersByTime(1);
}

const unmounts: Array<() => void> = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(ChapterLayout.prototype, 'anchorAtCoord').mockImplementation((_spread, p) =>
    anchorAt(p),
  );
  vi.spyOn(ChapterLayout.prototype, 'selectionRects').mockImplementation(rectsOf);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.matches('[data-mejiro-selection="live"]')) return domRect(LIVE_BOX);
    if (this.matches('.mejiro-reader-page--right .mejiro-reader-page-content')) {
      return domRect(CONTENT_BOX);
    }
    if (this.matches('.mejiro-reader-spread')) return domRect(SPREAD_BOX);
    if (this.matches('.mejiro-reader-surface')) return domRect(SURFACE_BOX);
    return domRect(ZERO_BOX);
  });
  for (const name of ['setPointerCapture', 'releasePointerCapture'] as const) {
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value: vi.fn() });
  }
  Object.defineProperty(HTMLElement.prototype, 'hasPointerCapture', {
    configurable: true,
    value: vi.fn(() => false),
  });
});

afterEach(() => {
  for (const unmount of unmounts.splice(0)) unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'clipboard');
});

async function mountReader(props: Record<string, unknown>) {
  const reader = ref<MejiroReaderHandle | null>(null);
  const Wrapped = defineComponent({
    setup: () => () =>
      h(MejiroReader, {
        ref: reader,
        epub: book(),
        // The announcement carries the bare position, which the tests read back.
        messages: { spreadAnnouncement: '{spread}' },
        ...props,
      }),
  });
  const { container, unmount } = render(Wrapped);
  unmounts.push(unmount);
  await settle();
  const layer = container.querySelector<HTMLElement>('.mejiro-turn');
  if (layer)
    Object.defineProperty(layer, 'clientWidth', { configurable: true, value: LAYER_WIDTH });
  const live = (): HTMLElement =>
    (container.querySelector('.mejiro-turn-current') ?? container).querySelector(
      '.mejiro-reader-spread',
    ) as HTMLElement;
  const content = (): HTMLElement =>
    live().querySelector('.mejiro-reader-page--right .mejiro-reader-page-content') as HTMLElement;
  return {
    container,
    handle: () => reader.value as MejiroReaderHandle,
    live,
    content,
    /** Navigation index on screen, read from the live announcement. */
    index: (): number =>
      Number(container.querySelector('.mejiro-reader-sr-only')?.textContent ?? '0') - 1,
    menu: () => container.querySelector<HTMLElement>('.mejiro-selection-menu'),
    items: () =>
      [...container.querySelectorAll('.mejiro-selection-menu-item')].map((b) => b.textContent),
    swatches: () => [...container.querySelectorAll<HTMLElement>('.mejiro-selection-menu-color')],
    liveRects: () => container.querySelectorAll('[data-mejiro-selection="live"]'),
    editor: () => container.querySelector<HTMLElement>('.mejiro-note-editor'),
  };
}

type Mounted = Awaited<ReturnType<typeof mountReader>>;

function pointer(el: Element, type: string, pointerType: Pointer, x: number, y: number): void {
  tick();
  el.dispatchEvent(
    new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType,
      isPrimary: true,
      button: 0,
      clientX: x,
      clientY: y,
    }),
  );
}

function clickAt(el: Element, x: number, y: number): void {
  tick();
  el.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }),
  );
}

/** Long-presses the text at (50, `y`) with a finger, then lifts it. */
async function longPress(m: Mounted, y: number): Promise<void> {
  const el = m.content();
  pointer(el, 'pointerdown', 'touch', 50, y);
  vi.advanceTimersByTime(LONG_PRESS_MS);
  pointer(el, 'pointerup', 'touch', 50, y);
  clickAt(el, 50, y);
  await settle();
}

async function chooseItem(m: Mounted, label: string): Promise<void> {
  const item = [...m.container.querySelectorAll<HTMLElement>('.mejiro-selection-menu-item')].find(
    (b) => b.textContent === label,
  );
  expect(item).toBeDefined();
  tick();
  item?.click();
  await settle();
}

/** Selection of the character at y = 105 (char 10, the "0" of "段落0。"). */
const ONE_CHAR = {
  start: { paragraphIndex: 0, charIndex: 10 },
  end: { paragraphIndex: 0, charIndex: 11 },
};

type Press = 'hold' | 'drag';

// Pairwise-covering rows over pointer x press x selection enabled x turn effect, plus
// touch-hold-curl and pen-drag-fade, the two cases the arbitration turns on.
// pointer, press, enabled, effect | selected, turned
const ARBITRATION_ROWS: ReadonlyArray<
  readonly [Pointer, Press, boolean, PageTurnEffect, boolean, boolean]
> = [
  ['mouse', 'hold', true, 'curl', true, false],
  ['mouse', 'drag', false, 'fade', false, true],
  ['touch', 'hold', false, 'fade', false, true],
  ['touch', 'drag', true, 'curl', false, true],
  ['pen', 'hold', true, 'fade', true, false],
  ['pen', 'drag', false, 'curl', false, true],
  ['touch', 'hold', true, 'curl', true, false],
  ['pen', 'drag', true, 'fade', false, true],
];

describe('MejiroReader (Vue) — selection and page turn share no pointer', () => {
  it.each(ARBITRATION_ROWS)(
    'pointer=%s press=%s enabled=%s effect=%s',
    async (pointerType, pressKind, enabled, effect, selected, turned) => {
      const m = await mountReader({
        features: { selection: enabled, surfaceTap: false },
        preferences: { turnEffect: effect },
      });
      const origin = m.index();
      const el = m.content();
      pointer(el, 'pointerdown', pointerType, 50, 105);
      if (pressKind === 'hold') vi.advanceTimersByTime(LONG_PRESS_MS);
      // A rightward drag turns forward in a right-to-left book.
      for (const x of [70, 90, 110]) {
        vi.advanceTimersByTime(16);
        pointer(el, 'pointermove', pointerType, x, 105);
      }
      pointer(el, 'pointerup', pointerType, 110, 105);
      clickAt(el, 110, 105);
      await settle();
      expect(m.menu() !== null).toBe(selected);
      expect(m.index() - origin).toBe(turned ? 1 : 0);
    },
  );
});

describe('MejiroReader (Vue) — selection menu', () => {
  it('selects nothing and draws no handles without features.selection', async () => {
    const m = await mountReader({ onAnnotationAdd: vi.fn() });
    await longPress(m, 105);
    expect(m.menu()).toBeNull();
    expect(m.live().classList.contains('mejiro-reader-spread--selectable')).toBe(false);
  });

  it('offers the built-in items in order, then the host actions minus reserved and repeated ids', async () => {
    const m = await mountReader({
      features: { selection: true, search: true },
      onAnnotationAdd: vi.fn(),
      selectionActions: [
        { id: 'dict', label: 'Dictionary' },
        { id: 'copy', label: 'Shadowed' },
        { id: 'web', label: 'Web' },
        { id: 'dict', label: 'Again' },
      ],
    });
    await longPress(m, 105);
    expect(m.items()).toEqual([
      enMessages.selectionHighlight,
      enMessages.selectionNote,
      enMessages.selectionCopy,
      enMessages.selectionSearch,
      'Dictionary',
      'Web',
    ]);
    expect(m.swatches().map((s) => s.style.backgroundColor)).toHaveLength(
      DEFAULT_HIGHLIGHT_COLORS.length,
    );
    expect(m.liveRects().length).toBeGreaterThan(0);
  });

  it('leaves out highlight, note and search without their hosts, and draws no swatches', async () => {
    const m = await mountReader({ features: { selection: true } });
    await longPress(m, 105);
    expect(m.items()).toEqual([enMessages.selectionCopy]);
    expect(m.swatches()).toHaveLength(0);
  });

  it('anchors the menu to the live selection, relative to the surface', async () => {
    const m = await mountReader({ features: { selection: true } });
    await longPress(m, 105);
    const anchorRect = {
      x: LIVE_BOX.left - SURFACE_BOX.left,
      y: LIVE_BOX.top - SURFACE_BOX.top,
      width: LIVE_BOX.width,
      height: LIVE_BOX.height,
    };
    const menu = m.menu() as HTMLElement;
    expect(m.container.querySelector('.mejiro-reader-surface')?.contains(menu)).toBe(true);
    const parent = menu.parentElement as HTMLElement;
    const at = placeMenu({
      anchor: anchorRect,
      menu: { width: menu.offsetWidth, height: menu.offsetHeight },
      parent: { width: parent.clientWidth, height: parent.clientHeight },
    });
    expect([menu.style.left, menu.style.top]).toEqual([`${at.left}px`, `${at.top}px`]);
  });

  it('adds a highlight in the chosen color, or the first color from the highlight item', async () => {
    const onAnnotationAdd = vi.fn();
    const colors = ['red', 'blue'];
    const m = await mountReader({
      features: { selection: true },
      onAnnotationAdd,
      highlightColors: colors,
    });
    await longPress(m, 105);
    expect(m.swatches()).toHaveLength(2);
    tick();
    m.swatches()[1]?.click();
    await settle();
    expect(onAnnotationAdd.mock.calls).toEqual([[{ chapterIndex: 0, ...ONE_CHAR, color: 'blue' }]]);
    expect(m.menu()).toBeNull();
    expect(m.liveRects()).toHaveLength(0);

    await longPress(m, 105);
    await chooseItem(m, enMessages.selectionHighlight);
    expect(onAnnotationAdd.mock.calls[1]).toEqual([{ chapterIndex: 0, ...ONE_CHAR, color: 'red' }]);
  });

  it('falls back to the default colors for an empty highlightColors', async () => {
    const onAnnotationAdd = vi.fn();
    const m = await mountReader({
      features: { selection: true },
      onAnnotationAdd,
      highlightColors: [],
    });
    await longPress(m, 105);
    expect(m.swatches()).toHaveLength(DEFAULT_HIGHLIGHT_COLORS.length);
    await chooseItem(m, enMessages.selectionHighlight);
    expect(onAnnotationAdd.mock.calls).toEqual([
      [{ chapterIndex: 0, ...ONE_CHAR, color: DEFAULT_HIGHLIGHT_COLORS[0] }],
    ]);
  });

  it('adds a highlight with a note from the note editor', async () => {
    const onAnnotationAdd = vi.fn();
    const m = await mountReader({ features: { selection: true }, onAnnotationAdd });
    await longPress(m, 105);
    await chooseItem(m, enMessages.selectionNote);
    expect(m.menu()).toBeNull();
    const editor = m.editor() as HTMLElement;
    expect(editor).not.toBeNull();
    const input = editor.querySelector('textarea') as HTMLTextAreaElement;
    tick();
    input.value = 'memo';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const save = [...editor.querySelectorAll('button')].find(
      (b) => b.textContent === enMessages.noteEditorSave,
    );
    tick();
    save?.click();
    await settle();
    expect(onAnnotationAdd.mock.calls).toEqual([
      [{ chapterIndex: 0, ...ONE_CHAR, color: DEFAULT_HIGHLIGHT_COLORS[0], note: 'memo' }],
    ]);
    expect(m.editor()).toBeNull();
  });

  it('copies the selected text synchronously from the tap', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    const m = await mountReader({ features: { selection: true } });
    await longPress(m, 105);
    const item = [...m.container.querySelectorAll<HTMLElement>('.mejiro-selection-menu-item')].find(
      (b) => b.textContent === enMessages.selectionCopy,
    );
    tick();
    item?.click();
    expect(writeText.mock.calls).toEqual([['0']]);
    await settle();
    expect(m.menu()).toBeNull();
  });

  it('reports a refused copy as an error and closes the menu', async () => {
    const refusal = new Error('denied');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(() => Promise.reject(refusal)) },
    });
    const onError = vi.fn();
    const m = await mountReader({ features: { selection: true }, onError });
    await longPress(m, 105);
    await chooseItem(m, enMessages.selectionCopy);
    expect(onError).toHaveBeenCalledTimes(1);
    const error = onError.mock.calls[0][0];
    expect(error).toBeInstanceOf(MejiroError);
    expect(error).toMatchObject({ code: 'clipboard-failed', message: 'denied', cause: refusal });
    expect(m.menu()).toBeNull();
  });

  it('reports a missing clipboard as an error', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    const onError = vi.fn();
    const m = await mountReader({ features: { selection: true }, onError });
    await longPress(m, 105);
    await chooseItem(m, enMessages.selectionCopy);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0]?.[0]).toBeInstanceOf(MejiroError);
    expect(onError.mock.calls[0]?.[0]).toMatchObject({ code: 'environment-unsupported' });
  });

  it('searches for the selected text', async () => {
    const m = await mountReader({ features: { selection: true, search: true } });
    await longPress(m, 135);
    await chooseItem(m, enMessages.selectionSearch);
    const input = m.container.querySelector<HTMLInputElement>(
      'aside.mejiro-reader-sheet .mejiro-reader-search-input',
    );
    expect(input?.value).toBe('落');
    expect(m.container.querySelectorAll('aside .mejiro-reader-list-item').length).toBeGreaterThan(
      0,
    );
  });

  it('hands a host action the selected text and its range', async () => {
    const onSelectionAction = vi.fn();
    const m = await mountReader({
      features: { selection: true },
      selectionActions: [{ id: 'dict', label: 'Dictionary' }],
      onSelectionAction,
    });
    await longPress(m, 105);
    await chooseItem(m, 'Dictionary');
    expect(onSelectionAction.mock.calls).toEqual([
      [
        'dict',
        {
          text: '0',
          range: { chapterIndex: 0, start: ONE_CHAR.start, end: ONE_CHAR.end },
        },
      ],
    ]);
    expect(m.menu()).toBeNull();
  });

  it('clears the selection when the menu is dismissed', async () => {
    const m = await mountReader({ features: { selection: true } });
    await longPress(m, 105);
    expect(m.liveRects().length).toBeGreaterThan(0);
    tick();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    expect(m.menu()).toBeNull();
    expect(m.liveRects()).toHaveLength(0);
  });

  it('closes the selection and the menu when the page changes', async () => {
    const m = await mountReader({ features: { selection: true } });
    await longPress(m, 105);
    expect(m.menu()).not.toBeNull();
    m.handle().next();
    await settle();
    expect(m.menu()).toBeNull();
    m.handle().prev();
    await settle();
    expect(m.liveRects()).toHaveLength(0);
  });
});

describe('MejiroReader (Vue) — tapping a highlight', () => {
  const ANNOTATIONS = [
    {
      id: 'a1',
      chapterIndex: 0,
      start: { paragraphIndex: 0, charIndex: 10 },
      end: { paragraphIndex: 0, charIndex: 12 },
      note: 'old',
    },
  ];

  /** Taps inside the highlight's rectangle (x 200..220, y 100..120). */
  async function tapHighlight(m: Mounted): Promise<void> {
    const el = m.content();
    pointer(el, 'pointerdown', 'touch', 210, 110);
    pointer(el, 'pointerup', 'touch', 210, 110);
    clickAt(el, 210, 110);
    await settle();
  }

  it('offers swatches, note and delete to a host that updates and removes', async () => {
    const onAnnotationUpdate = vi.fn();
    const onAnnotationRemove = vi.fn();
    const m = await mountReader({
      features: { selection: true },
      annotations: ANNOTATIONS,
      onAnnotationUpdate,
      onAnnotationRemove,
      highlightColors: ['red', 'blue'],
    });
    await tapHighlight(m);
    expect(m.items()).toEqual([enMessages.selectionNote, enMessages.annotationRemove]);
    tick();
    m.swatches()[1]?.click();
    await settle();
    expect(onAnnotationUpdate.mock.calls).toEqual([['a1', { color: 'blue' }]]);
    expect(m.menu()).toBeNull();

    await tapHighlight(m);
    await chooseItem(m, enMessages.annotationRemove);
    expect(onAnnotationRemove.mock.calls).toEqual([['a1']]);
  });

  it('edits the note of the tapped highlight', async () => {
    const onAnnotationUpdate = vi.fn();
    const m = await mountReader({
      features: { selection: true },
      annotations: ANNOTATIONS,
      onAnnotationUpdate,
    });
    await tapHighlight(m);
    expect(m.items()).toEqual([enMessages.selectionNote]);
    await chooseItem(m, enMessages.selectionNote);
    const input = m.editor()?.querySelector('textarea') as HTMLTextAreaElement;
    expect(input.value).toBe('old');
    tick();
    input.value = 'new';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const save = [...(m.editor()?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === enMessages.noteEditorSave,
    );
    tick();
    save?.click();
    await settle();
    expect(onAnnotationUpdate.mock.calls).toEqual([['a1', { note: 'new' }]]);
  });

  it('draws no remove button in the note editor without a removal listener', async () => {
    const m = await mountReader({
      features: { selection: true },
      annotations: ANNOTATIONS,
      onAnnotationUpdate: vi.fn(),
    });
    await tapHighlight(m);
    await chooseItem(m, enMessages.selectionNote);
    const labels = [...(m.editor()?.querySelectorAll('button') ?? [])].map((b) => b.textContent);
    expect(labels).not.toContain(enMessages.annotationRemove);
  });

  it('removes the highlight from its note editor for a host that listens for removal', async () => {
    const onAnnotationRemove = vi.fn();
    const m = await mountReader({
      features: { selection: true },
      annotations: ANNOTATIONS,
      onAnnotationUpdate: vi.fn(),
      onAnnotationRemove,
    });
    await tapHighlight(m);
    await chooseItem(m, enMessages.selectionNote);
    const remove = [...(m.editor()?.querySelectorAll('button') ?? [])].find(
      (b) => b.textContent === enMessages.annotationRemove,
    );
    expect(remove).toBeDefined();
    tick();
    remove?.click();
    await settle();
    expect(onAnnotationRemove.mock.calls).toEqual([['a1']]);
    expect(m.editor()).toBeNull();
  });

  it('offers only delete to a host that only removes', async () => {
    const m = await mountReader({
      features: { selection: true },
      annotations: ANNOTATIONS,
      onAnnotationRemove: vi.fn(),
    });
    await tapHighlight(m);
    expect(m.items()).toEqual([enMessages.annotationRemove]);
    expect(m.swatches()).toHaveLength(0);
  });

  it('keeps the tap zone action for a highlight without an id or without handlers', async () => {
    const onAnnotationUpdate = vi.fn();
    const m = await mountReader({
      features: { selection: true },
      annotations: [{ ...ANNOTATIONS[0], id: undefined }],
      onAnnotationUpdate,
    });
    await tapHighlight(m);
    expect(m.menu()).toBeNull();

    const bare = await mountReader({ features: { selection: true }, annotations: ANNOTATIONS });
    await tapHighlight(bare);
    expect(bare.menu()).toBeNull();
  });
});

describe('MejiroReader (Vue) — ordered ranges and placement', () => {
  /** Drags the mouse up the text from y = 135 (char 13) to y = 105 (char 10). */
  async function dragBackwards(m: Mounted): Promise<void> {
    const el = m.content();
    pointer(el, 'pointerdown', 'mouse', 50, 135);
    pointer(el, 'pointermove', 'mouse', 50, 105);
    pointer(el, 'pointerup', 'mouse', 50, 105);
    await settle();
  }
  const BACKWARD = {
    start: { paragraphIndex: 0, charIndex: 10 },
    end: { paragraphIndex: 0, charIndex: 13 },
  };

  it('reports a backward selection start first, to a host action and as a highlight', async () => {
    const onSelectionAction = vi.fn();
    const onAnnotationAdd = vi.fn();
    const m = await mountReader({
      features: { selection: true },
      selectionActions: [{ id: 'dict', label: 'Dictionary' }],
      onSelectionAction,
      onAnnotationAdd,
    });
    await dragBackwards(m);
    await chooseItem(m, 'Dictionary');
    expect(onSelectionAction.mock.calls).toEqual([
      [
        'dict',
        {
          text: '0。段',
          range: { chapterIndex: 0, start: BACKWARD.start, end: BACKWARD.end },
        },
      ],
    ]);

    await dragBackwards(m);
    await chooseItem(m, enMessages.selectionHighlight);
    expect(onAnnotationAdd.mock.calls).toEqual([
      [{ chapterIndex: 0, ...BACKWARD, color: DEFAULT_HIGHLIGHT_COLORS[0] }],
    ]);
  });

  it('draws the menu and the note editor directly in the surface', async () => {
    const m = await mountReader({ features: { selection: true }, onAnnotationAdd: vi.fn() });
    await longPress(m, 105);
    expect(m.menu()?.parentElement?.classList.contains('mejiro-reader-surface')).toBe(true);
    await chooseItem(m, enMessages.selectionNote);
    expect(m.editor()?.parentElement?.classList.contains('mejiro-reader-surface')).toBe(true);
  });

  it('closes the note editor when the page changes', async () => {
    const m = await mountReader({ features: { selection: true }, onAnnotationAdd: vi.fn() });
    await longPress(m, 105);
    await chooseItem(m, enMessages.selectionNote);
    expect(m.editor()).not.toBeNull();
    m.handle().next();
    await settle();
    expect(m.editor()).toBeNull();
  });
});
