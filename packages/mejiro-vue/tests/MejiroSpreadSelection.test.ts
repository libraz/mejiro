// @vitest-environment happy-dom

import type { AnchorRange, ChapterLayout, SpreadPoint, SpreadResult } from '@libraz/mejiro/book';
import { AXIS_SLOP_PX, LONG_PRESS_MS } from '@libraz/mejiro/render';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { enMessages } from '../src/i18n.js';
import { MejiroSelectionLayer } from '../src/MejiroSelectionLayer.js';
import { MejiroSpread, type MejiroSpreadProps, type SelectionRect } from '../src/MejiroSpread.js';
import { pageResult } from './helpers/fixtures.js';

type Pointer = 'mouse' | 'touch' | 'pen';
type Timing = 'hold' | 'move' | 'release';
type Position = 'text' | 'marker' | 'zone';
type End = 'release' | 'cancel';

const spread: SpreadResult = { right: pageResult('右頁'), left: pageResult('左頁'), pageCount: 2 };
const baseProps = { spread, pageWidth: 320, pageHeight: 460, contentHeight: 360 };

// Client geometry: the spread spans x 0..640; the right page's content 320..640, the left's 0..320.
const SPREAD_RECT = { left: 0, top: 0, right: 640, bottom: 460, width: 640, height: 460 };
const RIGHT_CONTENT = { left: 320, top: 0, right: 640, bottom: 360, width: 320, height: 360 };
const LEFT_CONTENT = { left: 0, top: 0, right: 320, bottom: 360, width: 320, height: 360 };

const POINTS: Record<Position, { x: number; y: number }> = {
  text: { x: 400, y: 300 },
  marker: { x: 400, y: 100 },
  zone: { x: 560, y: 300 },
};

const MARKER: SelectionRect = {
  spreadIndex: 0,
  pageIndex: 0,
  side: 'right',
  x: 60,
  y: 80,
  width: 40,
  height: 40,
  id: 'h1',
};

/** One character per 10px down the content area. */
const anchorAtCoord = (p: SpreadPoint) => ({ paragraphIndex: 0, charIndex: Math.floor(p.y / 10) });
const charAt = (y: number) => ({ paragraphIndex: 0, charIndex: Math.floor(y / 10) });

function rectOf(r: typeof SPREAD_RECT) {
  return () => ({ ...r, x: r.left, y: r.top, toJSON: () => r }) as DOMRect;
}

type Props = Record<string, unknown>;

/** Mounts, then steps the fake clock past Vue's rule that drops an event no newer than its listener. */
function mount(props: Props = {}) {
  const utils = render(MejiroSpread, {
    props: { ...baseProps, ...props } as MejiroSpreadProps,
  });
  vi.advanceTimersByTime(2);
  const spreadEl = utils.container.querySelector('.mejiro-reader-spread') as HTMLElement;
  spreadEl.getBoundingClientRect = rectOf(SPREAD_RECT);
  spreadEl.setPointerCapture = vi.fn();
  spreadEl.hasPointerCapture = vi.fn(() => false);
  spreadEl.releasePointerCapture = vi.fn();
  const right = utils.container.querySelector(
    '.mejiro-reader-page--right .mejiro-reader-page-content',
  ) as HTMLElement;
  const left = utils.container.querySelector(
    '.mejiro-reader-page--left .mejiro-reader-page-content',
  ) as HTMLElement | null;
  right.getBoundingClientRect = rectOf(RIGHT_CONTENT);
  if (left) left.getBoundingClientRect = rectOf(LEFT_CONTENT);
  return { ...utils, spreadEl, right };
}

function pointer(el: Element, type: string, pointerType: Pointer, x: number, y: number): boolean {
  return el.dispatchEvent(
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

function click(el: Element, x: number, y: number): void {
  el.dispatchEvent(
    new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }),
  );
}

function handlers() {
  return {
    onSelectionStart: vi.fn(),
    onSelectionEnd: vi.fn(),
    onSelectionChange: vi.fn(),
    onHighlightSelect: vi.fn(),
    onNext: vi.fn(),
    onPrev: vi.fn(),
    onSurfaceTap: vi.fn(),
    onSwipe: vi.fn(),
  };
}

/** The same handlers under the listener names the Vue component emits to. */
function listeners(calls: ReturnType<typeof handlers>, enabled = true): Props {
  return {
    onSelectionStart: calls.onSelectionStart,
    onSelectionEnd: calls.onSelectionEnd,
    'onUpdate:selection': enabled ? calls.onSelectionChange : undefined,
    onHighlightSelect: calls.onHighlightSelect,
    onNext: calls.onNext,
    onPrev: calls.onPrev,
    onSurfaceTap: calls.onSurfaceTap,
    onSwipe: calls.onSwipe,
  };
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'],
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// Pairwise-covering rows over pointer x timing x position x selection enabled x end,
// plus a last row so a disabled spread is also seen with a release.
const START_ROWS: ReadonlyArray<readonly [Pointer, Timing, Position, boolean, End]> = [
  ['mouse', 'hold', 'text', true, 'release'],
  ['mouse', 'move', 'marker', false, 'cancel'],
  ['mouse', 'release', 'zone', true, 'release'],
  ['touch', 'hold', 'marker', true, 'cancel'],
  ['touch', 'move', 'zone', true, 'release'],
  ['touch', 'release', 'text', false, 'cancel'],
  ['pen', 'hold', 'zone', false, 'cancel'],
  ['pen', 'move', 'text', true, 'cancel'],
  ['pen', 'release', 'marker', true, 'release'],
  ['touch', 'hold', 'text', false, 'release'],
];

type TapCall = 'onHighlightSelect' | 'onPrev' | 'onSurfaceTap';

/** Expected calls from the selection rules alone. */
function expectedOf(
  pointerType: Pointer,
  timing: Timing,
  position: Position,
  enabled: boolean,
  end: End,
) {
  const p = POINTS[position];
  const moved = timing === 'move';
  const startsAtPress = enabled && pointerType === 'mouse';
  const longPress = enabled && pointerType !== 'mouse' && timing === 'hold';
  const session = startsAtPress || longPress;
  const start = charAt(p.y);
  let range: AnchorRange | null = null;
  if (longPress) range = { start, end: { paragraphIndex: 0, charIndex: start.charIndex + 1 } };
  else if (startsAtPress && moved) range = { start, end: charAt(p.y + AXIS_SLOP_PX + 4) };
  const changes: (AnchorRange | null)[] = [];
  if (startsAtPress) changes.push(null);
  if (range) changes.push(range);
  // A tap is a released press that neither moved nor became a selection.
  const tap = end === 'release' && !moved && !longPress && range == null;
  const tapCall: TapCall | null = !tap
    ? null
    : position === 'marker'
      ? 'onHighlightSelect'
      : position === 'zone'
        ? 'onPrev'
        : 'onSurfaceTap';
  return { session, range, changes, tapCall };
}

describe('MejiroSpread (Vue) — selection start', () => {
  it.each(START_ROWS)(
    'pointer=%s timing=%s position=%s enabled=%s end=%s',
    (pointerType, timing, position, enabled, end) => {
      const expected = expectedOf(pointerType, timing, position, enabled, end);
      const calls = handlers();
      const { container, right } = mount({
        ...listeners(calls, enabled),
        selectionTrigger: 'long-press',
        anchorAtCoord,
        selectionRects: [MARKER],
        spreadIndex: 0,
      });
      expect(
        container
          .querySelector('.mejiro-reader-spread')
          ?.classList.contains('mejiro-reader-spread--selectable'),
      ).toBe(enabled);
      // With selection on, the zones lose hit testing and the press lands on the text below.
      const target =
        position === 'zone' && !enabled
          ? (container.querySelector('.mejiro-reader-nav-zone--prev') as HTMLElement)
          : right;
      const p = POINTS[position];
      const q = timing === 'move' ? { x: p.x, y: p.y + AXIS_SLOP_PX + 4 } : p;

      pointer(target, 'pointerdown', pointerType, p.x, p.y);
      if (timing === 'move') pointer(target, 'pointermove', pointerType, q.x, q.y);
      if (timing !== 'release') vi.advanceTimersByTime(LONG_PRESS_MS);
      pointer(target, end === 'release' ? 'pointerup' : 'pointercancel', pointerType, q.x, q.y);
      if (end === 'release') click(target, q.x, q.y);

      expect(calls.onSelectionStart).toHaveBeenCalledTimes(expected.session ? 1 : 0);
      expect(calls.onSelectionEnd.mock.calls).toEqual(expected.session ? [[expected.range]] : []);
      expect(calls.onSelectionChange.mock.calls).toEqual(expected.changes.map((c) => [c]));
      expect(calls.onHighlightSelect.mock.calls).toEqual(
        expected.tapCall === 'onHighlightSelect' ? [['h1']] : [],
      );
      expect(calls.onPrev).toHaveBeenCalledTimes(expected.tapCall === 'onPrev' ? 1 : 0);
      expect(calls.onSurfaceTap).toHaveBeenCalledTimes(expected.tapCall === 'onSurfaceTap' ? 1 : 0);
      expect(calls.onNext).not.toHaveBeenCalled();
      expect(calls.onSwipe).not.toHaveBeenCalled();
    },
  );
});

describe('MejiroSpread (Vue) — long press', () => {
  function mountLongPress(extra: Props = {}) {
    const calls = handlers();
    const utils = mount({
      ...listeners(calls),
      selectionTrigger: 'long-press',
      anchorAtCoord,
      ...extra,
    });
    return { ...utils, calls };
  }

  it('swallows the click of a released long press over a nav zone', () => {
    const { right, calls } = mountLongPress();
    const p = POINTS.zone;
    pointer(right, 'pointerdown', 'touch', p.x, p.y);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    pointer(right, 'pointerup', 'touch', p.x, p.y);
    click(right, p.x, p.y);
    expect(calls.onSelectionStart).toHaveBeenCalledTimes(1);
    expect(calls.onSelectionEnd).toHaveBeenCalledTimes(1);
    expect(calls.onPrev).not.toHaveBeenCalled();
  });

  it('extends the range while the held finger moves', () => {
    const { right, calls } = mountLongPress();
    pointer(right, 'pointerdown', 'touch', 400, 100);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    pointer(right, 'pointermove', 'touch', 400, 160);
    pointer(right, 'pointerup', 'touch', 400, 160);
    const range = { start: charAt(100), end: charAt(160) };
    expect(calls.onSelectionChange).toHaveBeenLastCalledWith(range);
    expect(calls.onSelectionEnd.mock.calls).toEqual([[range]]);
  });

  it('does not fire before the hold time', () => {
    const { right, calls } = mountLongPress();
    pointer(right, 'pointerdown', 'touch', 400, 100);
    vi.advanceTimersByTime(LONG_PRESS_MS - 1);
    expect(calls.onSelectionStart).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(calls.onSelectionStart).toHaveBeenCalledTimes(1);
  });

  it('keeps a press that finds no text a plain tap', () => {
    const { right, calls } = mountLongPress({ anchorAtCoord: () => null });
    pointer(right, 'pointerdown', 'touch', 100, 300);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    pointer(right, 'pointerup', 'touch', 100, 300);
    click(right, 100, 300);
    expect(calls.onSelectionStart).not.toHaveBeenCalled();
    expect(calls.onNext).toHaveBeenCalledTimes(1);
  });

  it('takes a touch contextmenu as the long press and prevents it', () => {
    const { right, calls } = mountLongPress();
    pointer(right, 'pointerdown', 'touch', 400, 100);
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    right.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    expect(calls.onSelectionStart).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(calls.onSelectionStart).toHaveBeenCalledTimes(1);
  });

  it('leaves a mouse contextmenu alone', () => {
    const { right } = mountLongPress();
    right.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: 'mouse',
        button: 2,
        clientX: 400,
        clientY: 100,
      }),
    );
    const menu = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    right.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(false);
  });

  it('lets a mouse drag select without swiping', () => {
    const { right, calls } = mountLongPress();
    pointer(right, 'pointerdown', 'mouse', 400, 100);
    pointer(right, 'pointermove', 'mouse', 500, 160);
    pointer(right, 'pointerup', 'mouse', 500, 160);
    expect(calls.onSelectionEnd.mock.calls).toEqual([[{ start: charAt(100), end: charAt(160) }]]);
    expect(calls.onSwipe).not.toHaveBeenCalled();
  });

  it('still swipes from a press that finds no text', () => {
    const { right, calls } = mountLongPress({ anchorAtCoord: () => null });
    pointer(right, 'pointerdown', 'touch', 400, 100);
    pointer(right, 'pointermove', 'touch', 500, 100);
    pointer(right, 'pointerup', 'touch', 500, 100);
    click(right, 500, 100);
    expect(calls.onSwipe).toHaveBeenCalledWith('next');
    expect(calls.onSurfaceTap).not.toHaveBeenCalled();
  });

  it('runs a focused nav zone button once from the keyboard', () => {
    const { container, calls } = mountLongPress();
    fireEvent.click(container.querySelector('.mejiro-reader-nav-zone--prev') as HTMLElement);
    expect(calls.onPrev).toHaveBeenCalledTimes(1);
    expect(calls.onSurfaceTap).not.toHaveBeenCalled();
  });

  it('is not selectable in press mode, without a change handler, or when not interactive', () => {
    const selectable = (props: Props) =>
      mount({ anchorAtCoord, ...props }).spreadEl.classList.contains(
        'mejiro-reader-spread--selectable',
      );
    expect(selectable({ 'onUpdate:selection': vi.fn() })).toBe(false);
    expect(selectable({ selectionTrigger: 'long-press' })).toBe(false);
    expect(
      selectable({
        selectionTrigger: 'long-press',
        'onUpdate:selection': vi.fn(),
        interactive: false,
      }),
    ).toBe(false);
    expect(selectable({ selectionTrigger: 'long-press', 'onUpdate:selection': vi.fn() })).toBe(
      true,
    );
  });
});

describe('MejiroSpread (Vue) — highlight taps', () => {
  it('reports a tap on a highlight with an id in press mode', () => {
    const calls = handlers();
    const { right } = mount({
      ...listeners(calls, false),
      selectionRects: [MARKER],
      spreadIndex: 0,
    });
    pointer(right, 'pointerdown', 'touch', 400, 100);
    pointer(right, 'pointerup', 'touch', 400, 100);
    expect(calls.onHighlightSelect.mock.calls).toEqual([['h1']]);
    expect(calls.onSurfaceTap).not.toHaveBeenCalled();
  });

  it('runs the zone action for a highlight without an id', () => {
    const calls = handlers();
    const { right } = mount({
      ...listeners(calls),
      selectionTrigger: 'long-press',
      anchorAtCoord,
      selectionRects: [{ ...MARKER, id: undefined }],
      spreadIndex: 0,
    });
    pointer(right, 'pointerdown', 'touch', 400, 100);
    pointer(right, 'pointerup', 'touch', 400, 100);
    click(right, 400, 100);
    expect(calls.onHighlightSelect).not.toHaveBeenCalled();
    expect(calls.onSurfaceTap).toHaveBeenCalledTimes(1);
  });
});

describe('MejiroSpread (Vue) — selection handles', () => {
  const RECTS: SelectionRect[] = [
    { spreadIndex: 0, pageIndex: 0, side: 'right', x: 100, y: 40, width: 20, height: 60 },
    { spreadIndex: 0, pageIndex: 1, side: 'left', x: -120, y: 0, width: 20, height: 100 },
  ];
  const selection: AnchorRange = {
    start: { paragraphIndex: 0, charIndex: 4 },
    end: { paragraphIndex: 0, charIndex: 10 },
  };
  const layoutOf = (rects: SelectionRect[]) =>
    ({ selectionRects: vi.fn(() => rects) }) as unknown as ChapterLayout;

  function mountHandles(extra: Props = {}) {
    const calls = handlers();
    const utils = mount({
      ...listeners(calls),
      selectionTrigger: 'long-press',
      anchorAtCoord,
      layout: layoutOf(RECTS),
      selection,
      spreadIndex: 0,
      ...extra,
    });
    const handle = (end: 'start' | 'end') =>
      utils.container.querySelector(`.mejiro-selection-handle--${end}`) as HTMLButtonElement | null;
    return { ...utils, calls, handle };
  }

  it('draws a 44px button at the start and end of the selection', () => {
    const { container, handle } = mountHandles();
    const start = handle('start') as HTMLButtonElement;
    const end = handle('end') as HTMLButtonElement;
    expect(start.tagName).toBe('BUTTON');
    expect(start.className).toBe('mejiro-selection-handle mejiro-selection-handle--start');
    expect(start.getAttribute('aria-label')).toBe(enMessages.selectionHandleStart);
    expect(end.getAttribute('aria-label')).toBe(enMessages.selectionHandleEnd);
    expect(container.querySelector('.mejiro-reader-page--right')?.contains(start)).toBe(true);
    expect(container.querySelector('.mejiro-reader-page--left')?.contains(end)).toBe(true);
    // Centred on the top of the first rectangle and the bottom of the last.
    expect([start.style.left, start.style.top, start.style.width, start.style.height]).toEqual([
      '88px',
      '18px',
      '44px',
      '44px',
    ]);
    expect([end.style.right, end.style.top, end.style.width, end.style.height]).toEqual([
      '88px',
      '78px',
      '44px',
      '44px',
    ]);
  });

  it.each([
    ['start', { start: charAt(20), end: selection.end }],
    ['end', { start: selection.start, end: charAt(20) }],
  ] as const)('dragging the %s handle moves only that end', (which, range) => {
    const { right, calls, handle } = mountHandles();
    pointer(handle(which) as HTMLElement, 'pointerdown', 'touch', 430, 40);
    expect(calls.onSelectionStart).toHaveBeenCalledTimes(1);
    pointer(right, 'pointermove', 'touch', 430, 20);
    pointer(right, 'pointerup', 'touch', 430, 20);
    click(right, 430, 20);
    expect(calls.onSelectionChange.mock.calls).toEqual([[range]]);
    expect(calls.onSelectionEnd.mock.calls).toEqual([[range]]);
    expect(calls.onSurfaceTap).not.toHaveBeenCalled();
    expect(calls.onSwipe).not.toHaveBeenCalled();
  });

  it('ends a handle drag that is cancelled with the range it reached', () => {
    const { right, calls, handle } = mountHandles();
    pointer(handle('end') as HTMLElement, 'pointerdown', 'touch', 430, 40);
    pointer(right, 'pointermove', 'touch', 430, 150);
    pointer(right, 'pointercancel', 'touch', 430, 150);
    expect(calls.onSelectionEnd.mock.calls).toEqual([
      [{ start: selection.start, end: charAt(150) }],
    ]);
  });

  it.each([
    ['no selection', { selection: null }],
    ['no layout', { layout: undefined }],
    ['selection disabled', { 'onUpdate:selection': undefined }],
    ['rectangles on another spread', { spreadIndex: 2 }],
  ] as const)('draws no handles with %s', (_name, extra) => {
    const { handle } = mountHandles(extra as Props);
    expect(handle('start')).toBeNull();
    expect(handle('end')).toBeNull();
  });

  it('follows an update:selection listener added and removed with stable props', async () => {
    const stable = {
      ...baseProps,
      selectionTrigger: 'long-press',
      anchorAtCoord,
      layout: layoutOf(RECTS),
      selection,
      spreadIndex: 0,
    } as MejiroSpreadProps;
    const listening = ref(false);
    const onSelection = vi.fn();
    const Parent = defineComponent({
      render: () =>
        h(
          MejiroSpread,
          listening.value ? { ...stable, 'onUpdate:selection': onSelection } : stable,
        ),
    });
    const { container } = render(Parent);
    const count = () => container.querySelectorAll('.mejiro-selection-handle').length;
    expect(count()).toBe(0);

    listening.value = true;
    await nextTick();
    expect(count()).toBe(2);

    listening.value = false;
    await nextTick();
    expect(count()).toBe(0);
  });

  it('draws only the handle on the page shown in single mode', () => {
    const { handle } = mountHandles({ spreadMode: 'single', singleSide: 'right' });
    expect(handle('start')).not.toBeNull();
    expect(handle('end')).toBeNull();
  });

  it('keeps the default markup when no selection prop is given', () => {
    const { container } = mount({ anchorAtCoord, 'onUpdate:selection': vi.fn() });
    expect(container.querySelector('.mejiro-selection-handle')).toBeNull();
    expect(container.querySelector('.mejiro-reader-spread--selectable')).toBeNull();
  });
});

describe('MejiroSelectionLayer (Vue) — live rectangles', () => {
  it('marks live rectangles only', () => {
    const { container } = render(MejiroSelectionLayer, {
      props: {
        side: 'right',
        rects: [
          { ...MARKER, live: true },
          { ...MARKER, id: undefined },
        ],
      },
    });
    const rects = [...container.querySelectorAll('.mejiro-selection-rect')];
    expect(rects.map((r) => r.getAttribute('data-mejiro-selection'))).toEqual(['live', null]);
  });
});
