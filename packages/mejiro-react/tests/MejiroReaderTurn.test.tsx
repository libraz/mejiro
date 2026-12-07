// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { MejiroReaderPreferences } from '@libraz/mejiro';
import type { ReadingAnchor } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enMessages } from '../src/i18n.js';
import { MejiroReader, type MejiroReaderHandle } from '../src/MejiroReader.js';

type Direction = 'next' | 'prev';
type PageMode = 'single' | 'double';

function chapter(title: string, tag: string) {
  return {
    title,
    paragraphs: Array.from({ length: 24 }, (_, i) => ({
      text: `${tag}${i}の段落。`.repeat(30),
      inlineAnnotations: [],
    })),
  };
}

/** Three chapters of several spreads each. */
function threeChapterBook(pageProgressionDirection?: 'ltr' | 'rtl'): EpubBook {
  return {
    title: 'Turns',
    author: 'Author',
    pageProgressionDirection,
    chapters: [chapter('One', '甲'), chapter('Two', '乙'), chapter('Three', '丙')],
  };
}

/** Anchor just past the last character of chapter `chapterIndex`. */
function chapterEnd(book: EpubBook, chapterIndex: number): ReadingAnchor {
  const paragraphs = book.chapters[chapterIndex].paragraphs;
  const last = paragraphs.length - 1;
  return { chapterIndex, paragraphIndex: last, charIndex: [...paragraphs[last].text].length };
}

// Fake animation-frame clock: `performance.now` moves only when the test moves it.
let now = 1000;
let nextFrame = 1;
const frames = new Map<number, FrameRequestCallback>();

function advance(ms: number): void {
  now += ms;
}

/** Runs animation frames until none is pending. */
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

/** Surface 1×1 (minimum page geometry); the turn layer as wide as the pages it holds. */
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
}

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

let reducedMotion = false;

beforeEach(() => {
  now = 1000;
  frames.clear();
  captured = null;
  reducedMotion = false;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = nextFrame++;
    frames.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames.delete(id);
  });
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        matches: reducedMotion && query.includes('prefers-reduced-motion'),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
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

interface ReaderSetup {
  preferences?: MejiroReaderPreferences;
  spreadMode: PageMode;
  book?: EpubBook;
}

/**
 * Mounts a reader on chapter 1 of three, which the host keeps: a chapter
 * change is reported through `onChapterIndexChange` and never followed, so
 * each boundary handling run shows up as one call.
 */
async function mountReader(setup: ReaderSetup) {
  const book = setup.book ?? threeChapterBook();
  const ref = createRef<MejiroReaderHandle>();
  const onChapterIndexChange = vi.fn();
  const view = render(
    <MejiroReader
      ref={ref}
      epub={book}
      chapterIndex={1}
      onChapterIndexChange={onChapterIndexChange}
      spreadMode={setup.spreadMode}
      preferences={setup.preferences}
      features={{ chapterAdvance: true }}
    />,
  );
  await settle();
  const handle = () => ref.current as MejiroReaderHandle;
  const root = view.container.querySelector('.mejiro-reader') as HTMLElement;
  const spreadEl = () =>
    (view.container.querySelector('.mejiro-turn-current .mejiro-reader-spread') ??
      view.container.querySelector('.mejiro-reader-spread')) as HTMLElement;
  const navIndex = () => {
    const status = view.container.querySelector('[role="status"]')?.textContent ?? '';
    return Number(/\d+/.exec(status)?.[0]) - 1;
  };
  return { book, view, root, handle, spreadEl, navIndex, onChapterIndexChange };
}

type Reader = Awaited<ReturnType<typeof mountReader>>;

/** Puts the reader where a turn in `direction` either has a page or meets the chapter edge. */
async function place(reader: Reader, direction: Direction, atBoundary: boolean): Promise<void> {
  if (!atBoundary) await settle(() => reader.handle().goToSpread(1));
  else if (direction === 'next') {
    await settle(() => void reader.handle().goToAnchor(chapterEnd(reader.book, 1)));
  }
  flushFrames();
}

/** Text of every page content under `el`, in document order. */
function pagesText(el: Element | null): string {
  if (!el) return '';
  return Array.from(el.querySelectorAll('.mejiro-reader-page-content'))
    .map((page) => page.textContent)
    .join('|');
}

/** Records turn events, and whether a destination layer was ever seen. */
function watch(reader: Reader) {
  const starts: number[] = [];
  const ends: number[] = [];
  reader.handle().subscribe('turnStart', (p) => starts.push(p.from));
  reader.handle().subscribe('turnEnd', (p) => ends.push(p.to));
  const seen = { overlay: false, flapChecks: [] as (() => void)[] };
  const look = (): void => {
    if (reader.view.container.querySelector('.mejiro-turn-destination')) seen.overlay = true;
  };
  return { starts, ends, seen, look };
}

/** Screen sign of a drag toward `direction` in a right-to-left book: next is rightward. */
const sign = (direction: Direction): number => (direction === 'next' ? 1 : -1);

function pointer(reader: Reader, type: string, x: number, target?: Element): void {
  const el = target ?? captured ?? reader.spreadEl();
  act(() => {
    el.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: 'touch',
        button: 0,
        clientX: x,
        clientY: 200,
      }),
    );
  });
}

const START_X = 300;

/** Presses, moves `distance` px toward `direction` in ten steps over `durationMs`, then ends the press. */
function drag(
  reader: Reader,
  direction: Direction,
  distance: number,
  durationMs: number,
  end: 'pointerup' | 'pointercancel',
  look: () => void,
): void {
  pointer(reader, 'pointerdown', START_X, reader.spreadEl());
  for (let i = 1; i <= 10; i++) {
    advance(durationMs / 10);
    pointer(reader, 'pointermove', START_X + (sign(direction) * distance * i) / 10);
    look();
  }
  pointer(reader, end, START_X + sign(direction) * distance);
  look();
}

function swipe(reader: Reader, direction: Direction, distance: number, look: () => void): void {
  const to = START_X + sign(direction) * distance;
  pointer(reader, 'pointerdown', START_X, reader.spreadEl());
  pointer(reader, 'pointermove', to);
  look();
  pointer(reader, 'pointerup', to);
  look();
}

function pressKey(reader: Reader, direction: Direction): void {
  fireEvent.keyDown(reader.root, { key: direction === 'next' ? 'ArrowLeft' : 'ArrowRight' });
}

function tapZone(reader: Reader, direction: Direction): void {
  const label = direction === 'next' ? enMessages.nextSpread : enMessages.prevSpread;
  const zone = reader.spreadEl().querySelector(`button[aria-label="${label}"]`) as HTMLElement;
  expect(zone).not.toBeNull();
  fireEvent.click(zone);
}

/** Lets every settle animation and turn timer run out. */
async function finish(): Promise<void> {
  flushFrames();
  await settle();
  flushFrames();
}

type OverlayAction =
  | 'key'
  | 'tap'
  | 'drag-commit-distance'
  | 'drag-commit-velocity'
  | 'drag-cancel'
  | 'drag-pointercancel';

interface OverlayRow {
  name: string;
  effect: 'curl' | 'slide';
  direction: Direction;
  spreadMode: PageMode;
  action: OverlayAction;
  atBoundary: boolean;
  overlay: boolean;
  delta: number;
  startEnd: [number, number];
  boundary: number;
}

type OverlayTuple = [
  OverlayRow['effect'],
  Direction,
  PageMode,
  OverlayAction,
  boolean,
  boolean,
  number,
  [number, number],
  number,
];

const MODEL_A_TABLE: OverlayTuple[] = [
  ['curl', 'prev', 'double', 'drag-pointercancel', true, false, 0, [0, 0], 0],
  ['slide', 'prev', 'single', 'drag-commit-distance', false, true, -1, [1, 1], 0],
  ['slide', 'prev', 'double', 'drag-commit-velocity', false, true, -1, [1, 1], 0],
  ['curl', 'next', 'single', 'drag-cancel', true, false, 0, [0, 0], 0],
  ['curl', 'next', 'double', 'drag-commit-distance', false, true, 1, [1, 1], 0],
  ['slide', 'next', 'single', 'tap', true, false, 0, [0, 0], 1],
  ['slide', 'prev', 'double', 'drag-cancel', false, true, 0, [1, 1], 0],
  ['slide', 'next', 'single', 'drag-pointercancel', false, true, 0, [1, 1], 0],
  ['curl', 'prev', 'single', 'key', false, true, -1, [1, 1], 0],
  ['slide', 'next', 'double', 'drag-commit-distance', true, false, 0, [0, 0], 1],
  ['slide', 'prev', 'double', 'key', true, false, 0, [0, 0], 1],
  ['slide', 'next', 'single', 'drag-commit-velocity', false, true, 1, [1, 1], 0],
  ['curl', 'prev', 'double', 'tap', false, true, -1, [1, 1], 0],
  ['curl', 'prev', 'single', 'drag-commit-velocity', false, true, -1, [1, 1], 0],
  ['curl', 'next', 'double', 'key', true, false, 0, [0, 0], 1],
];

const MODEL_A: OverlayRow[] = MODEL_A_TABLE.map(
  ([effect, direction, spreadMode, action, atBoundary, overlay, delta, startEnd, boundary]) =>
    ({
      name: rowName([effect, direction, spreadMode, action], atBoundary),
      effect,
      direction,
      spreadMode,
      action,
      atBoundary,
      overlay,
      delta,
      startEnd,
      boundary,
    }) as OverlayRow,
);

/** Test title of a table row. */
function rowName(parts: readonly string[], atBoundary: boolean): string {
  return `${parts.join(' ')}${atBoundary ? ' at the chapter edge' : ''}`;
}

describe('MejiroReader (React) — overlay page turns', () => {
  it.each(MODEL_A)('$name', async (row) => {
    const reader = await mountReader({
      spreadMode: row.spreadMode,
      preferences: { turnEffect: row.effect },
    });
    await place(reader, row.direction, row.atBoundary);
    const before = reader.navIndex();
    const { starts, ends, seen, look } = watch(reader);
    const layer = reader.view.container.querySelector('.mejiro-turn') as HTMLElement;
    expect(layer.dataset.mejiroTurnEffect).toBe(row.effect);
    const layerWidth = layer.clientWidth;
    expect(layerWidth).toBeGreaterThan(0);

    // The flap is checked while the turn is in flight.
    const checkFlap = (): void => {
      if (!reader.view.container.querySelector('.mejiro-turn-destination')) return;
      const flap = reader.view.container.querySelector('.mejiro-turn-flap');
      if (row.effect === 'slide') {
        expect(flap).toBeNull();
        return;
      }
      const inner = reader.view.container.querySelector('.mejiro-turn-flap-inner') as HTMLElement;
      expect(inner).not.toBeNull();
      if (row.spreadMode === 'single') {
        expect(inner.children).toHaveLength(0);
        return;
      }
      const copy = row.direction === 'next' ? '.mejiro-turn-destination' : '.mejiro-turn-current';
      expect(inner.querySelector('.mejiro-reader-book')?.getAttribute('aria-hidden')).toBe('true');
      expect(pagesText(inner)).toBe(pagesText(reader.view.container.querySelector(copy)));
      expect(pagesText(inner)).not.toBe('');
    };
    const lookAndCheck = (): void => {
      look();
      checkFlap();
    };

    switch (row.action) {
      case 'key':
        pressKey(reader, row.direction);
        lookAndCheck();
        break;
      case 'tap':
        tapZone(reader, row.direction);
        lookAndCheck();
        break;
      case 'drag-commit-distance':
        drag(reader, row.direction, 0.4 * layerWidth, 400, 'pointerup', lookAndCheck);
        break;
      case 'drag-commit-velocity':
        drag(reader, row.direction, 0.15 * layerWidth, 30, 'pointerup', lookAndCheck);
        break;
      case 'drag-cancel':
        drag(
          reader,
          row.direction,
          row.atBoundary ? 20 : 0.1 * layerWidth,
          400,
          'pointerup',
          lookAndCheck,
        );
        break;
      case 'drag-pointercancel':
        drag(reader, row.direction, 0.5 * layerWidth, 400, 'pointercancel', lookAndCheck);
        break;
    }
    await finish();

    expect(seen.overlay).toBe(row.overlay);
    expect(reader.navIndex() - before).toBe(row.delta);
    expect([starts.length, ends.length]).toEqual(row.startEnd);
    expect(reader.onChapterIndexChange).toHaveBeenCalledTimes(row.boundary);
    if (row.startEnd[0] === 1) {
      expect(starts).toEqual([before]);
      // A cancelled turn ends where it started.
      expect(ends).toEqual([before + row.delta]);
    }
    expect(reader.view.container.querySelector('.mejiro-turn-destination')).toBeNull();
    expect(layer.dataset.mejiroTurnPhase).toBe('idle');
  });

  it('writes only transform and opacity to the layer while a drag moves', async () => {
    const reader = await mountReader({ spreadMode: 'double', preferences: { turnEffect: 'curl' } });
    await place(reader, 'next', false);
    const layer = reader.view.container.querySelector('.mejiro-turn') as HTMLElement;
    const width = layer.clientWidth;
    pointer(reader, 'pointerdown', START_X, reader.spreadEl());
    advance(16);
    pointer(reader, 'pointermove', START_X + 20);
    expect(layer.dataset.mejiroTurnPhase).toBe('dragging');
    const elements = Array.from(layer.querySelectorAll<HTMLElement>('*'));
    const styleOf = (el: HTMLElement) => {
      const entries: Record<string, string> = {};
      for (let i = 0; i < el.style.length; i++) {
        const name = el.style.item(i);
        entries[name] = el.style.getPropertyValue(name);
      }
      return entries;
    };
    const before = elements.map(styleOf);
    advance(16);
    pointer(reader, 'pointermove', START_X + 0.3 * width);
    const changed = new Set<string>();
    elements.forEach((el, i) => {
      const after = styleOf(el);
      for (const name of new Set([...Object.keys(after), ...Object.keys(before[i])])) {
        if (after[name] !== before[i][name]) changed.add(name);
      }
    });
    expect([...changed].sort()).toEqual(['opacity', 'transform']);
    pointer(reader, 'pointerup', START_X + 0.3 * width);
    await finish();
  });

  it('drops the layer and keeps the spread a controlled host refuses to leave', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const onSpreadIndexChange = vi.fn();
    const view = render(
      <MejiroReader
        ref={ref}
        epub={threeChapterBook()}
        spreadIndex={1}
        onSpreadIndexChange={onSpreadIndexChange}
        preferences={{ turnEffect: 'slide' }}
      />,
    );
    await settle();
    flushFrames();
    const reader = {
      view,
      spreadEl: () =>
        view.container.querySelector('.mejiro-turn-current .mejiro-reader-spread') as HTMLElement,
    } as unknown as Reader;
    expect(ref.current?.getSpreadPosition().spreadIndex).toBe(1);
    const layer = view.container.querySelector('.mejiro-turn') as HTMLElement;
    drag(reader, 'next', 0.4 * layer.clientWidth, 400, 'pointerup', () => {});
    await finish();

    expect(onSpreadIndexChange).toHaveBeenCalledWith(2);
    expect(ref.current?.getSpreadPosition().spreadIndex).toBe(1);
    expect(view.container.querySelector('.mejiro-turn-destination')).toBeNull();
    expect(layer.dataset.mejiroTurnPhase).toBe('idle');
  });
});

type PlainPath = 'fade' | 'none' | 'curl-reduced-motion' | 'slide-reduced-motion';
type PlainAction = 'key' | 'tap' | 'swipe-60px' | 'swipe-20px';

interface PlainRow {
  name: string;
  path: PlainPath;
  direction: Direction;
  spreadMode: PageMode;
  action: PlainAction;
  atBoundary: boolean;
  delta: number;
  startEnd: [number, number];
  boundary: number;
}

type PlainTuple = [
  PlainPath,
  Direction,
  PageMode,
  PlainAction,
  boolean,
  number,
  [number, number],
  number,
];

const MODEL_B_TABLE: PlainTuple[] = [
  ['fade', 'prev', 'double', 'swipe-60px', true, 0, [0, 0], 1],
  ['slide-reduced-motion', 'prev', 'single', 'tap', false, -1, [1, 1], 0],
  ['none', 'next', 'single', 'key', true, 0, [0, 0], 1],
  ['curl-reduced-motion', 'next', 'double', 'key', false, 1, [1, 1], 0],
  ['fade', 'next', 'single', 'swipe-20px', false, 0, [0, 0], 0],
  ['curl-reduced-motion', 'prev', 'single', 'tap', true, 0, [0, 0], 1],
  ['slide-reduced-motion', 'prev', 'double', 'key', true, 0, [0, 0], 1],
  ['slide-reduced-motion', 'next', 'single', 'swipe-60px', true, 0, [0, 0], 1],
  ['curl-reduced-motion', 'prev', 'single', 'swipe-60px', false, -1, [1, 1], 0],
  ['none', 'prev', 'double', 'swipe-20px', false, 0, [0, 0], 0],
  ['slide-reduced-motion', 'prev', 'double', 'swipe-20px', true, 0, [0, 0], 0],
  ['slide-reduced-motion', 'next', 'single', 'tap', false, 1, [1, 1], 0],
  ['fade', 'next', 'double', 'tap', true, 0, [0, 0], 1],
  ['none', 'prev', 'double', 'swipe-60px', false, -1, [1, 1], 0],
  ['fade', 'next', 'double', 'key', true, 0, [0, 0], 1],
  ['curl-reduced-motion', 'next', 'double', 'swipe-20px', true, 0, [0, 0], 0],
  ['none', 'next', 'single', 'tap', true, 0, [0, 0], 1],
];

const MODEL_B: PlainRow[] = MODEL_B_TABLE.map(
  ([path, direction, spreadMode, action, atBoundary, delta, startEnd, boundary]) =>
    ({
      name: rowName([path, direction, spreadMode, action], atBoundary),
      path,
      direction,
      spreadMode,
      action,
      atBoundary,
      delta,
      startEnd,
      boundary,
    }) as PlainRow,
);

const PATH_PREFERENCES: Record<PlainPath, MejiroReaderPreferences | undefined> = {
  fade: undefined,
  none: { turnEffect: 'none' },
  'curl-reduced-motion': { turnEffect: 'curl' },
  'slide-reduced-motion': { turnEffect: 'slide' },
};

describe('MejiroReader (React) — page turns without an overlay', () => {
  it.each(MODEL_B)('$name', async (row) => {
    reducedMotion = row.path.endsWith('reduced-motion');
    const reader = await mountReader({
      spreadMode: row.spreadMode,
      preferences: PATH_PREFERENCES[row.path],
    });
    await place(reader, row.direction, row.atBoundary);
    const before = reader.navIndex();
    const { starts, ends, seen, look } = watch(reader);
    const layer = reader.view.container.querySelector<HTMLElement>('.mejiro-turn');
    if (row.path === 'fade') expect(layer).toBeNull();
    else expect(layer?.dataset.mejiroTurnEffect).toBe('none');

    switch (row.action) {
      case 'key':
        pressKey(reader, row.direction);
        break;
      case 'tap':
        tapZone(reader, row.direction);
        break;
      case 'swipe-60px':
        swipe(reader, row.direction, 60, look);
        break;
      case 'swipe-20px':
        swipe(reader, row.direction, 20, look);
        break;
    }
    look();
    await finish();
    look();

    expect(seen.overlay).toBe(false);
    expect(reader.navIndex() - before).toBe(row.delta);
    expect([starts.length, ends.length]).toEqual(row.startEnd);
    expect(reader.onChapterIndexChange).toHaveBeenCalledTimes(row.boundary);
    if (row.startEnd[0] === 1) {
      expect(starts).toEqual([before]);
      expect(ends).toEqual([before + row.delta]);
    }
  });
});

describe('MejiroReader (React) — chapter edges', () => {
  async function mountUncontrolled(
    enableChapterAdvance: boolean,
    preferences?: MejiroReaderPreferences,
  ) {
    const book = threeChapterBook();
    const ref = createRef<MejiroReaderHandle>();
    const view = render(
      <MejiroReader
        ref={ref}
        epub={book}
        preferences={preferences}
        features={{ chapterAdvance: enableChapterAdvance }}
      />,
    );
    await settle();
    const handle = () => ref.current as MejiroReaderHandle;
    const root = view.container.querySelector('.mejiro-reader') as HTMLElement;
    return { book, handle, root };
  }

  it.each([
    ['fade', undefined],
    ['curl', { turnEffect: 'curl' } as const],
  ])('opens the next chapter at its start from the last page (%s)', async (_name, preferences) => {
    const { book, handle, root } = await mountUncontrolled(true, preferences);
    await settle(() => void handle().goToAnchor(chapterEnd(book, 0)));
    expect(handle().getSpreadPosition().chapterIndex).toBe(0);

    fireEvent.keyDown(root, { key: 'ArrowLeft' });
    await finish();

    expect(handle().getAnchor()).toEqual({ chapterIndex: 1, paragraphIndex: 0, charIndex: 0 });
  });

  it.each([
    ['fade', undefined],
    ['slide', { turnEffect: 'slide' } as const],
  ])(
    'opens the previous chapter at its end from the first page (%s)',
    async (_name, preferences) => {
      const { book, handle, root } = await mountUncontrolled(true, preferences);
      await settle(() => handle().goToChapter(1));
      expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: 0 });

      fireEvent.keyDown(root, { key: 'ArrowRight' });
      await finish();

      const position = handle().getSpreadPosition();
      expect(position.chapterIndex).toBe(0);
      expect(position.spreadIndex).toBe(position.spreadCount - 1);
      const { chapterIndex, ...end } = chapterEnd(book, 0);
      const range = handle().getVisibleRange();
      expect(range?.chapterIndex).toBe(chapterIndex);
      expect(range?.end).toEqual(end);
    },
  );

  it('stays in the chapter without features.chapterAdvance', async () => {
    const { book, handle, root } = await mountUncontrolled(false, { turnEffect: 'curl' });
    await settle(() => void handle().goToAnchor(chapterEnd(book, 0)));
    const at = handle().getSpreadPosition();

    fireEvent.keyDown(root, { key: 'ArrowLeft' });
    await finish();

    expect(handle().getSpreadPosition()).toEqual(at);
  });

  it('stays on the last chapter at the end of the book', async () => {
    const { book, handle, root } = await mountUncontrolled(true, { turnEffect: 'slide' });
    await settle(() => void handle().goToAnchor(chapterEnd(book, 2)));
    const at = handle().getSpreadPosition();
    expect(at.chapterIndex).toBe(2);

    fireEvent.keyDown(root, { key: 'ArrowLeft' });
    await finish();

    expect(handle().getSpreadPosition()).toEqual(at);
  });
});

describe('MejiroReader (React) — left-to-right books', () => {
  it('turns forward with ArrowRight, a leftward swipe and the right tap zone', async () => {
    const reader = await mountReader({
      spreadMode: 'double',
      preferences: { turnEffect: 'none' },
      book: threeChapterBook('ltr'),
    });
    const start = reader.navIndex();

    fireEvent.keyDown(reader.root, { key: 'ArrowRight' });
    await finish();
    expect(reader.navIndex()).toBe(start + 1);

    pointer(reader, 'pointerdown', START_X, reader.spreadEl());
    pointer(reader, 'pointerup', START_X - 60);
    await finish();
    expect(reader.navIndex()).toBe(start + 2);

    const zone = reader
      .spreadEl()
      .querySelector(`button[aria-label="${enMessages.nextSpread}"]`) as HTMLElement;
    expect(zone.classList.contains('mejiro-reader-nav-zone--right')).toBe(true);
    fireEvent.click(zone);
    await finish();
    expect(reader.navIndex()).toBe(start + 3);
  });
});
