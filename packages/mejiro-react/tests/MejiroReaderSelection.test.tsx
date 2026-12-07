// @vitest-environment happy-dom
/** @jsxImportSource react */

import {
  type Annotation,
  DEFAULT_HIGHLIGHT_COLORS,
  MejiroError,
  type MejiroReaderPreferences,
  type SelectionMenuItem,
} from '@libraz/mejiro';
import { type InChapterAnchor, type SpreadPoint, textOfRange } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { LONG_PRESS_MS } from '@libraz/mejiro/render';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChapterLayout } from '../../mejiro/src/book/chapter-layout.js';
import { enMessages } from '../src/i18n.js';
import {
  MejiroReader,
  type MejiroReaderHandle,
  type MejiroReaderProps,
} from '../src/MejiroReader.js';

type Pointer = 'mouse' | 'touch' | 'pen';
type Timing = 'hold' | 'move';
type Effect = 'curl' | 'slide' | 'fade';

const TEXT = '吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。'.repeat(20);

function book(): EpubBook {
  return {
    title: 'Selection Book',
    author: 'Author',
    chapters: [
      {
        title: 'One',
        paragraphs: Array.from({ length: 12 }, () => ({ text: TEXT, inlineAnnotations: [] })),
      },
      { title: 'Two', paragraphs: [{ text: '二の章。', inlineAnnotations: [] }] },
    ],
  };
}

// Client geometry: the right page's content spans x 320..640, the left's 0..320.
const RIGHT_CONTENT = { left: 320, top: 0, width: 320, height: 360 };
const LEFT_CONTENT = { left: 0, top: 0, width: 320, height: 360 };
const SPREAD_RECT = { left: 0, top: 0, width: 640, height: 460 };
const NO_RECT = { left: 0, top: 0, width: 0, height: 0 };

function domRect(r: { left: number; top: number; width: number; height: number }): DOMRect {
  return {
    ...r,
    x: r.left,
    y: r.top,
    right: r.left + r.width,
    bottom: r.top + r.height,
    toJSON: () => r,
  } as DOMRect;
}

/** One character per 10px down the content area of paragraph 0. */
function charAt(y: number): InChapterAnchor {
  return { paragraphIndex: 0, charIndex: Math.floor(y / 10) };
}

const PRESS = { x: 400, y: 100 };
const DRAG_TO_Y = 150;
const RANGE = { start: charAt(PRESS.y), end: charAt(DRAG_TO_Y) };

let now = 1000;
let nextFrame = 1;
const frames = new Map<number, FrameRequestCallback>();

function flushFrames(): void {
  for (let i = 0; i < 500 && frames.size > 0; i++) {
    now += 16;
    const due = [...frames.values()];
    frames.clear();
    act(() => {
      for (const cb of due) cb(now);
    });
  }
}

let captured: Element | null = null;
const CAPTURE_METHODS = [
  'setPointerCapture',
  'hasPointerCapture',
  'releasePointerCapture',
] as const;
let captureOriginals: [string, PropertyDescriptor | undefined][] = [];

function installPointerCapture(): void {
  captureOriginals = CAPTURE_METHODS.map((name) => [
    name,
    Object.getOwnPropertyDescriptor(HTMLElement.prototype, name),
  ]);
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  Object.defineProperty(proto, 'setPointerCapture', {
    configurable: true,
    value(this: Element) {
      captured = this;
    },
  });
  Object.defineProperty(proto, 'hasPointerCapture', {
    configurable: true,
    value(this: Element) {
      return captured === this;
    },
  });
  Object.defineProperty(proto, 'releasePointerCapture', {
    configurable: true,
    value(this: Element) {
      if (captured === this) captured = null;
    },
  });
}

function restorePointerCapture(): void {
  const proto = HTMLElement.prototype as unknown as Record<string, unknown>;
  for (const [name, original] of captureOriginals) {
    if (original) Object.defineProperty(proto, name, original);
    else delete proto[name];
  }
}

/** Surface 1×1 (minimum page geometry); the turn layer as wide as its pages; content rects fixed. */
function installGeometry(): void {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.classList.contains('mejiro-reader-surface')) return 1;
    if (this.classList.contains('mejiro-turn')) {
      const pages = this.querySelectorAll<HTMLElement>('.mejiro-turn-current .mejiro-reader-page');
      return pages.length * Number.parseFloat(pages[0]?.style.width ?? '0');
    }
    return 0;
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.classList.contains('mejiro-reader-surface') ? 1 : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    if (this.classList.contains('mejiro-reader-page-content')) {
      return domRect(this.closest('.mejiro-reader-page--right') ? RIGHT_CONTENT : LEFT_CONTENT);
    }
    if (this.classList.contains('mejiro-reader-spread')) return domRect(SPREAD_RECT);
    return domRect(NO_RECT);
  });
  vi.spyOn(ChapterLayout.prototype, 'anchorAtCoord').mockImplementation(
    (_spreadIndex: number, point: SpreadPoint) => charAt(point.y),
  );
}

beforeEach(() => {
  now = 1000;
  frames.clear();
  captured = null;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = nextFrame++;
    frames.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames.delete(id);
  });
  installGeometry();
  installPointerCapture();
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  restorePointerCapture();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function settle(step?: () => void): Promise<void> {
  await act(async () => {
    step?.();
    await vi.runAllTimersAsync();
  });
  for (let i = 0; i < 2; i++) {
    await act(async () => {
      await vi.runAllTimersAsync();
    });
  }
}

type ReaderProps = Partial<Omit<MejiroReaderProps, 'epub' | 'epubUrl' | 'manuscript'>>;

async function mount(props: ReaderProps = {}) {
  const ref = createRef<MejiroReaderHandle>();
  const epub = book();
  const view = render(
    <MejiroReader
      ref={ref}
      epub={epub}
      {...props}
      features={{ selection: true, ...props.features }}
    />,
  );
  await settle();
  const live = () =>
    (view.container.querySelector('.mejiro-turn-current .mejiro-reader-spread') ??
      view.container.querySelector('.mejiro-reader-spread')) as HTMLElement;
  const content = () =>
    live().querySelector('.mejiro-reader-page--right .mejiro-reader-page-content') as HTMLElement;
  const navIndex = () => {
    const status = view.container.querySelector('.mejiro-reader-sr-only')?.textContent ?? '';
    return Number(/\d+/.exec(status)?.[0]) - 1;
  };
  return { ...view, ref, epub, live, content, navIndex };
}

type Reader = Awaited<ReturnType<typeof mount>>;

function pointer(el: Element, type: string, pointerType: Pointer, x: number, y: number): void {
  act(() => {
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
  });
}

/** Presses on the text, optionally holds for the long press, then drags to (x + dx, `toY`). */
function press(reader: Reader, pointerType: Pointer, timing: Timing, dx: number, toY = DRAG_TO_Y) {
  pointer(reader.content(), 'pointerdown', pointerType, PRESS.x, PRESS.y);
  if (timing === 'hold') {
    act(() => {
      vi.advanceTimersByTime(LONG_PRESS_MS);
    });
  }
  for (let i = 1; i <= 10; i++) {
    now += 20;
    const x = PRESS.x + (dx * i) / 10;
    const y = PRESS.y + ((toY - PRESS.y) * i) / 10;
    pointer(captured ?? reader.live(), 'pointermove', pointerType, x, y);
  }
  pointer(captured ?? reader.live(), 'pointerup', pointerType, PRESS.x + dx, toY);
}

/** Selects {@link RANGE} with the mouse and waits for the menu. */
async function select(reader: Reader): Promise<void> {
  press(reader, 'mouse', 'move', 0);
  await settle();
}

function menu(reader: Reader): HTMLElement | null {
  return reader.container.querySelector('.mejiro-selection-menu');
}

function itemLabels(reader: Reader): string[] {
  return Array.from(
    reader.container.querySelectorAll('.mejiro-selection-menu .mejiro-selection-menu-item'),
  ).map((b) => b.textContent ?? '');
}

function item(reader: Reader, label: string): HTMLElement {
  const found = Array.from(
    reader.container.querySelectorAll<HTMLElement>('.mejiro-selection-menu-item'),
  ).find((b) => b.textContent === label);
  if (!found) throw new Error(`no menu item "${label}"`);
  return found;
}

function swatches(reader: Reader): HTMLElement[] {
  return Array.from(reader.container.querySelectorAll<HTMLElement>('.mejiro-selection-menu-color'));
}

function liveRects(reader: Reader): Element[] {
  return Array.from(reader.container.querySelectorAll('[data-mejiro-selection="live"]'));
}

function selectedText(reader: Reader): string {
  return textOfRange(reader.epub.chapters[0], RANGE);
}

describe('MejiroReader (React) — selection off', () => {
  it('keeps the spread as it was without features.selection', async () => {
    const reader = await mount({ features: { selection: false }, onAnnotationAdd: vi.fn() });

    expect(reader.live().classList.contains('mejiro-reader-spread--selectable')).toBe(false);
    await select(reader);
    expect(liveRects(reader)).toHaveLength(0);
    expect(menu(reader)).toBeNull();
  });

  it('marks the spread selectable with features.selection', async () => {
    const reader = await mount();

    expect(reader.live().classList.contains('mejiro-reader-spread--selectable')).toBe(true);
  });
});

describe('MejiroReader (React) — selection menu', () => {
  it('offers highlight, note, copy, search and then the host actions', async () => {
    const actions: SelectionMenuItem[] = [
      { id: 'dict', label: 'Dictionary' },
      { id: 'copy', label: 'Duplicate' },
      { id: 'web', label: 'Web' },
      { id: 'remove', label: 'Gone' },
    ];
    const reader = await mount({
      onAnnotationAdd: vi.fn(),
      features: { selection: true, search: true },
      selectionActions: actions,
    });

    await select(reader);

    expect(liveRects(reader).length).toBeGreaterThan(0);
    expect(menu(reader)?.getAttribute('role')).toBe('menu');
    expect(menu(reader)?.parentElement?.classList.contains('mejiro-reader-surface')).toBe(true);
    expect(itemLabels(reader)).toEqual([
      enMessages.selectionHighlight,
      enMessages.selectionNote,
      enMessages.selectionCopy,
      enMessages.selectionSearch,
      'Dictionary',
      'Web',
    ]);
    expect(swatches(reader).map((s) => s.style.backgroundColor)).toHaveLength(
      DEFAULT_HIGHLIGHT_COLORS.length,
    );
  });

  it('leaves out highlight and note without onAnnotationAdd, and search without features.search', async () => {
    const reader = await mount();

    await select(reader);

    expect(itemLabels(reader)).toEqual([enMessages.selectionCopy]);
    expect(swatches(reader)).toHaveLength(0);
  });

  it('adds a highlight in the picked swatch color, or the first color from the item', async () => {
    const onAnnotationAdd = vi.fn();
    const reader = await mount({ onAnnotationAdd, highlightColors: ['#ff0000', '#00ff00'] });

    await select(reader);
    expect(swatches(reader)).toHaveLength(2);
    fireEvent.click(swatches(reader)[1]);
    await settle();

    expect(onAnnotationAdd).toHaveBeenLastCalledWith({
      chapterIndex: 0,
      start: RANGE.start,
      end: RANGE.end,
      color: '#00ff00',
    });
    expect(menu(reader)).toBeNull();
    expect(liveRects(reader)).toHaveLength(0);

    await select(reader);
    fireEvent.click(item(reader, enMessages.selectionHighlight));
    await settle();

    expect(onAnnotationAdd).toHaveBeenLastCalledWith({
      chapterIndex: 0,
      start: RANGE.start,
      end: RANGE.end,
      color: '#ff0000',
    });
  });

  it('offers the default colors for an empty highlightColors', async () => {
    const reader = await mount({ onAnnotationAdd: vi.fn(), highlightColors: [] });

    await select(reader);

    expect(swatches(reader)).toHaveLength(DEFAULT_HIGHLIGHT_COLORS.length);
  });

  it('saves a note as a highlight in the first color', async () => {
    const onAnnotationAdd = vi.fn();
    const reader = await mount({ onAnnotationAdd });

    await select(reader);
    fireEvent.click(item(reader, enMessages.selectionNote));
    await settle();
    expect(menu(reader)).toBeNull();
    const editor = reader.container.querySelector('.mejiro-note-editor') as HTMLElement;
    expect(editor).not.toBeNull();

    fireEvent.change(editor.querySelector('textarea') as HTMLElement, {
      target: { value: 'a memo' },
    });
    fireEvent.click(
      Array.from(editor.querySelectorAll('button')).find(
        (b) => b.textContent === enMessages.noteEditorSave,
      ) as HTMLElement,
    );
    await settle();

    expect(onAnnotationAdd).toHaveBeenCalledWith({
      chapterIndex: 0,
      start: RANGE.start,
      end: RANGE.end,
      color: DEFAULT_HIGHLIGHT_COLORS[0],
      note: 'a memo',
    });
    expect(reader.container.querySelector('.mejiro-note-editor')).toBeNull();
  });

  it('copies the selected text within the click', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    const reader = await mount();

    await select(reader);
    fireEvent.click(item(reader, enMessages.selectionCopy));

    expect(writeText).toHaveBeenCalledWith(selectedText(reader));
    await settle();
    expect(menu(reader)).toBeNull();
  });

  it('reports a refused clipboard to onError', async () => {
    const refusal = new Error('denied');
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: vi.fn(() => Promise.reject(refusal)) },
    });
    const onError = vi.fn();
    const reader = await mount({ onError });

    await select(reader);
    fireEvent.click(item(reader, enMessages.selectionCopy));
    await settle();

    expect(onError).toHaveBeenCalledTimes(1);
    const error = onError.mock.calls[0][0];
    expect(error).toBeInstanceOf(MejiroError);
    expect(error).toMatchObject({ code: 'clipboard-failed', message: 'denied', cause: refusal });
    expect(menu(reader)).toBeNull();
  });

  it('reports a missing clipboard to onError', async () => {
    vi.stubGlobal('navigator', { ...navigator, clipboard: undefined });
    const onError = vi.fn();
    const reader = await mount({ onError });

    await select(reader);
    fireEvent.click(item(reader, enMessages.selectionCopy));
    await settle();

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toBeInstanceOf(MejiroError);
    expect(onError.mock.calls[0][0]).toMatchObject({ code: 'environment-unsupported' });
    expect(menu(reader)).toBeNull();
  });

  it('opens the search sheet on the selected text', async () => {
    const reader = await mount({ features: { selection: true, search: true } });

    await select(reader);
    fireEvent.click(item(reader, enMessages.selectionSearch));
    await settle();

    const input = reader.container.querySelector(
      'aside.mejiro-reader-sheet .mejiro-reader-search-input',
    ) as HTMLInputElement;
    expect(input).not.toBeNull();
    expect(input.value).toBe(selectedText(reader));
    expect(
      reader.container.querySelectorAll('.mejiro-reader-sheet .mejiro-reader-list-item').length,
    ).toBeGreaterThan(0);
  });

  it('hands a host action the text and the ordered chapter range', async () => {
    const onSelectionAction = vi.fn();
    const reader = await mount({
      selectionActions: [{ id: 'dict', label: 'Dictionary' }],
      onSelectionAction,
    });

    // Dragged backwards: the press is the end of the range.
    pointer(reader.content(), 'pointerdown', 'mouse', PRESS.x, DRAG_TO_Y);
    pointer(captured ?? reader.live(), 'pointermove', 'mouse', PRESS.x, PRESS.y);
    pointer(captured ?? reader.live(), 'pointerup', 'mouse', PRESS.x, PRESS.y);
    await settle();
    fireEvent.click(item(reader, 'Dictionary'));

    expect(onSelectionAction).toHaveBeenCalledWith('dict', {
      text: selectedText(reader),
      range: { chapterIndex: 0, start: RANGE.start, end: RANGE.end },
    });
  });

  it('clears the selection when the menu is dismissed', async () => {
    const reader = await mount();

    await select(reader);
    expect(menu(reader)).not.toBeNull();
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });
    await settle();

    expect(menu(reader)).toBeNull();
    expect(liveRects(reader)).toHaveLength(0);
  });

  it('closes the menu and the selection when the page changes', async () => {
    const reader = await mount();

    await select(reader);
    expect(menu(reader)).not.toBeNull();
    await settle(() => reader.ref.current?.next());

    expect(reader.navIndex()).toBe(1);
    expect(menu(reader)).toBeNull();
    expect(liveRects(reader)).toHaveLength(0);
  });
});

describe('MejiroReader (React) — highlight taps', () => {
  const HIGHLIGHT: Annotation = {
    id: 'a1',
    chapterIndex: 0,
    start: { paragraphIndex: 0, charIndex: 3 },
    end: { paragraphIndex: 0, charIndex: 7 },
    color: 'rgb(1, 2, 3)',
    note: 'old note',
  };

  /** Clicks the middle of the first painted rectangle of the highlight. */
  function tapHighlight(reader: Reader): void {
    const rect = Array.from(
      reader
        .live()
        .querySelectorAll<HTMLElement>('.mejiro-reader-page--right .mejiro-selection-rect'),
    ).find((el) => el.style.backgroundColor === 'rgb(1, 2, 3)') as HTMLElement;
    expect(rect).toBeTruthy();
    const x = RIGHT_CONTENT.left + Number.parseFloat(rect.style.left) + 1;
    const y = RIGHT_CONTENT.top + Number.parseFloat(rect.style.top) + 1;
    fireEvent.click(reader.live(), { clientX: x, clientY: y });
  }

  it('offers the swatches, note and delete for a tapped highlight', async () => {
    const onAnnotationUpdate = vi.fn();
    const onAnnotationRemove = vi.fn();
    const reader = await mount({
      annotations: [HIGHLIGHT],
      onAnnotationUpdate,
      onAnnotationRemove,
    });
    const before = reader.navIndex();

    tapHighlight(reader);
    await settle();

    expect(reader.navIndex()).toBe(before);
    expect(itemLabels(reader)).toEqual([enMessages.selectionNote, enMessages.annotationRemove]);
    expect(swatches(reader)).toHaveLength(DEFAULT_HIGHLIGHT_COLORS.length);
    fireEvent.click(swatches(reader)[2]);
    await settle();
    expect(onAnnotationUpdate).toHaveBeenLastCalledWith('a1', {
      color: DEFAULT_HIGHLIGHT_COLORS[2],
    });
    expect(menu(reader)).toBeNull();

    tapHighlight(reader);
    await settle();
    fireEvent.click(item(reader, enMessages.selectionNote));
    await settle();
    const editor = reader.container.querySelector('.mejiro-note-editor') as HTMLElement;
    expect((editor.querySelector('textarea') as HTMLTextAreaElement).value).toBe('old note');
    fireEvent.change(editor.querySelector('textarea') as HTMLElement, {
      target: { value: 'new note' },
    });
    fireEvent.click(
      Array.from(editor.querySelectorAll('button')).find(
        (b) => b.textContent === enMessages.noteEditorSave,
      ) as HTMLElement,
    );
    await settle();
    expect(onAnnotationUpdate).toHaveBeenLastCalledWith('a1', { note: 'new note' });

    tapHighlight(reader);
    await settle();
    fireEvent.click(item(reader, enMessages.annotationRemove));
    await settle();
    expect(onAnnotationRemove).toHaveBeenCalledWith('a1');
  });

  it('offers only delete with onAnnotationRemove alone', async () => {
    const reader = await mount({ annotations: [HIGHLIGHT], onAnnotationRemove: vi.fn() });

    tapHighlight(reader);
    await settle();

    expect(itemLabels(reader)).toEqual([enMessages.annotationRemove]);
    expect(swatches(reader)).toHaveLength(0);
  });

  it('opens no menu for a highlight without an id', async () => {
    const { id: _id, ...withoutId } = HIGHLIGHT;
    const reader = await mount({
      annotations: [withoutId],
      onAnnotationUpdate: vi.fn(),
      onAnnotationRemove: vi.fn(),
    });

    tapHighlight(reader);
    await settle();

    expect(menu(reader)).toBeNull();
  });
});

// Pairwise-covering rows over pointer x press timing x turn effect.
const ARBITRATION_ROWS: ReadonlyArray<readonly [Pointer, Timing, Effect]> = [
  ['mouse', 'hold', 'curl'],
  ['mouse', 'move', 'slide'],
  ['mouse', 'hold', 'fade'],
  ['touch', 'hold', 'slide'],
  ['touch', 'move', 'curl'],
  ['touch', 'move', 'fade'],
  ['pen', 'hold', 'curl'],
  ['pen', 'move', 'slide'],
  ['pen', 'hold', 'fade'],
];

describe('MejiroReader (React) — selection and page turns share no press', () => {
  it.each(ARBITRATION_ROWS)('%s press, %s, %s', async (pointerType, timing, effect) => {
    const preferences: MejiroReaderPreferences = { turnEffect: effect };
    const reader = await mount({ preferences });
    const starts: number[] = [];
    reader.ref.current?.subscribe('turnStart', (p) => starts.push(p.from));
    const layer = reader.container.querySelector('.mejiro-turn') as HTMLElement | null;
    expect(layer === null).toBe(effect === 'fade');
    const distance = Math.max(120, 0.4 * (layer?.clientWidth ?? 0));
    // A mouse selects on press; a touch or pen only once held still.
    const selects = pointerType === 'mouse' || timing === 'hold';

    press(reader, pointerType, timing, distance);
    flushFrames();
    await settle();
    flushFrames();

    expect(reader.navIndex()).toBe(selects ? 0 : 1);
    expect(starts).toHaveLength(selects ? 0 : 1);
    expect(menu(reader) !== null).toBe(selects);
    if (layer) expect(layer.dataset.mejiroTurnPhase).toBe('idle');
  });
});
