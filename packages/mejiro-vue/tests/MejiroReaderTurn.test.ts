// @vitest-environment happy-dom

import type { PageTurnEffect } from '@libraz/mejiro';
import type { EpubBook } from '@libraz/mejiro/epub';
import type { TurnDirection } from '@libraz/mejiro/render';
import { render } from '@testing-library/vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { MejiroReader, type MejiroReaderHandle } from '../src/MejiroReader.js';
import { giveElementsAClientBox } from './helpers/fixtures.js';

giveElementsAClientBox();

/** Pages per chapter; each paragraph fills one page in the test DOM. */
const PAGES = 7;
/** Width of one page in the turn layer, in pixels. */
const SPAN = 300;

function pagedChapter(title: string): EpubBook['chapters'][number] {
  return {
    title,
    paragraphs: Array.from({ length: PAGES }, (_, i) => ({
      text: `段落${i}。`.repeat(40),
      inlineAnnotations: [],
    })),
  };
}

/** Three chapters, so the middle one has a neighbour past either end. */
function threeChapterBook(): EpubBook {
  return {
    title: 'Turns',
    author: 'Author',
    chapters: [pagedChapter('一'), pagedChapter('二'), pagedChapter('三')],
  };
}

/** Drains timers (animation frames included) and the renders they schedule. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await vi.runAllTimersAsync();
    await nextTick();
  }
}

/**
 * Moves the fake clock on by a millisecond, so an event is never stamped with
 * the time a listener it reaches was attached at (Vue ignores such events).
 */
function tick(): void {
  vi.advanceTimersByTime(1);
}

type ReducedMotion = { matches: boolean; fire: (matches: boolean) => void };

/** Answers the reduced-motion query with `matches` and lets a test change it. */
function stubReducedMotion(matches: boolean): ReducedMotion {
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  const state = {
    matches,
    fire(next: boolean) {
      state.matches = next;
      for (const listener of [...listeners]) listener({ matches: next } as MediaQueryListEvent);
    },
  };
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query: string) =>
      ({
        media: query,
        get matches() {
          return query.includes('prefers-reduced-motion') && state.matches;
        },
        addEventListener: (_type: string, listener: (e: MediaQueryListEvent) => void) =>
          listeners.add(listener),
        removeEventListener: (_type: string, listener: (e: MediaQueryListEvent) => void) =>
          listeners.delete(listener),
      }) as unknown as MediaQueryList,
  );
  return state;
}

interface MountConfig {
  effect: PageTurnEffect;
  spreadMode: 'single' | 'double';
  /** Starting layout spread in chapter 1. */
  startSpread: number;
  /** Extra reader props. */
  props?: Record<string, unknown>;
}

const unmounts: Array<() => void> = [];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const unmount of unmounts.splice(0)) unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/**
 * Mounts a reader on chapter 1 of {@link threeChapterBook}. The chapter is
 * controlled by a host that records each request and keeps the chapter, so a
 * run of the chapter-boundary handling shows as one recorded request.
 */
async function mountReader(config: MountConfig) {
  const reader = ref<MejiroReaderHandle | null>(null);
  const chapterRequests: number[] = [];
  const Wrapped = defineComponent({
    setup: () => () =>
      h(MejiroReader, {
        ref: reader,
        epub: threeChapterBook(),
        chapterIndex: 1,
        'onUpdate:chapterIndex': (i: number) => chapterRequests.push(i),
        spreadIndex: config.startSpread,
        spreadMode: config.spreadMode,
        preferences: { turnEffect: config.effect },
        features: { chapterAdvance: true },
        // The announcement carries the bare position, which the tests read back.
        messages: { spreadAnnouncement: '{spread}' },
        ...config.props,
      }),
  });
  const { container, unmount } = render(Wrapped);
  unmounts.push(unmount);
  await settle();
  const handle = () => reader.value as MejiroReaderHandle;
  const events: string[] = [];
  const starts: number[] = [];
  const ends: number[] = [];
  handle().subscribe('turnStart', (p) => {
    starts.push(p.from);
    events.push(`start:${p.from}`);
  });
  handle().subscribe('turnEnd', (p) => {
    ends.push(p.to);
    events.push(`end:${p.to}`);
  });
  const width = config.spreadMode === 'single' ? SPAN : SPAN * 2;
  const layer = container.querySelector<HTMLElement>('.mejiro-turn');
  if (layer) {
    Object.defineProperty(layer, 'clientWidth', { configurable: true, value: width });
    layer.setPointerCapture = vi.fn();
    layer.hasPointerCapture = vi.fn(() => true);
    layer.releasePointerCapture = vi.fn();
  }

  /** The live spread: inside the turn layer when there is one. */
  const live = (): HTMLElement =>
    (container.querySelector('.mejiro-turn-current') ?? container).querySelector(
      '.mejiro-reader-spread',
    ) as HTMLElement;

  function pointer(type: string, x: number): void {
    live().dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: 1,
        pointerType: 'touch',
        clientX: x,
        clientY: 200,
      }),
    );
  }

  return {
    container,
    handle,
    events,
    starts,
    ends,
    chapterRequests,
    width,
    layer,
    live,
    pointer,
    /** Navigation index on screen, read from the live announcement. */
    index: (): number =>
      Number(container.querySelector('.mejiro-reader-sr-only')?.textContent ?? '0') - 1,
    root: (): HTMLElement => container.querySelector('.mejiro-reader') as HTMLElement,
    overlay: (): boolean => container.querySelector('.mejiro-turn-destination') !== null,
  };
}

type Mounted = Awaited<ReturnType<typeof mountReader>>;

/** Starting spread: a middle one, else the chapter's last or first for a boundary case. */
function startSpread(direction: TurnDirection, atBoundary: boolean): number {
  if (!atBoundary) return 1;
  return direction === 'next' ? Math.ceil(PAGES / 2) - 1 : 0;
}

/**
 * Presses at `x`, moves `steps` times by `dx` (signed, px) every `dt` ms, then
 * ends with `pointerup` or `pointercancel`. `checkpoint` runs before the end.
 */
async function drag(
  m: Mounted,
  plan: { steps: number; dx: number; dt: number; end?: 'up' | 'cancel' },
  checkpoint: () => void,
): Promise<void> {
  let x = 400;
  tick();
  m.pointer('pointerdown', x);
  for (let i = 0; i < plan.steps; i++) {
    vi.advanceTimersByTime(plan.dt);
    x += plan.dx;
    m.pointer('pointermove', x);
  }
  await nextTick();
  checkpoint();
  tick();
  m.pointer(plan.end === 'cancel' ? 'pointercancel' : 'pointerup', x);
  await nextTick();
  checkpoint();
}

type ModelAAction =
  | 'key'
  | 'tap'
  | 'drag-commit-distance'
  | 'drag-commit-velocity'
  | 'drag-cancel'
  | 'drag-pointercancel';

/** Key that turns `direction` in a right-to-left book. */
function arrowKey(direction: TurnDirection): string {
  return direction === 'next' ? 'ArrowLeft' : 'ArrowRight';
}

async function pressKey(m: Mounted, direction: TurnDirection, checkpoint: () => void) {
  tick();
  m.root().dispatchEvent(
    new KeyboardEvent('keydown', { key: arrowKey(direction), bubbles: true, cancelable: true }),
  );
  await nextTick();
  checkpoint();
}

async function tapZone(m: Mounted, direction: TurnDirection, checkpoint: () => void) {
  tick();
  const zone = m.live().querySelector<HTMLElement>(`.mejiro-reader-nav-zone--${direction}`);
  expect(zone).not.toBeNull();
  zone?.click();
  await nextTick();
  checkpoint();
}

/** Runs a Model A action; in a right-to-left book a next-ward drag moves right. */
async function performA(
  m: Mounted,
  action: ModelAAction,
  direction: TurnDirection,
  atBoundary: boolean,
  checkpoint: () => void,
): Promise<void> {
  const sign = direction === 'next' ? 1 : -1;
  const w = m.width;
  switch (action) {
    case 'key':
      return pressKey(m, direction, checkpoint);
    case 'tap':
      return tapZone(m, direction, checkpoint);
    case 'drag-commit-distance':
      return drag(m, { steps: 10, dx: sign * 0.04 * w, dt: 40 }, checkpoint);
    case 'drag-commit-velocity':
      return drag(m, { steps: 3, dx: sign * 0.05 * w, dt: 10 }, checkpoint);
    case 'drag-cancel':
      if (atBoundary) return drag(m, { steps: 2, dx: sign * 10, dt: 40 }, checkpoint);
      return drag(m, { steps: 10, dx: sign * 0.01 * w, dt: 40 }, checkpoint);
    case 'drag-pointercancel':
      return drag(m, { steps: 10, dx: sign * 0.05 * w, dt: 40, end: 'cancel' }, checkpoint);
  }
}

/** First page number drawn under `selector`, or `null` when nothing is drawn there. */
function firstPageNumber(container: Element, selector: string): string | null {
  return container.querySelector(`${selector} .mejiro-reader-page-header-num`)?.textContent ?? null;
}

/** One-based number of the first page shown at navigation `index`. */
function pageNumberAt(index: number, spreadMode: 'single' | 'double'): string {
  return String(spreadMode === 'single' ? index + 1 : index * 2 + 1);
}

type ModelARow = [
  id: string,
  effect: 'curl' | 'slide',
  direction: TurnDirection,
  spreadMode: 'single' | 'double',
  action: ModelAAction,
  atBoundary: boolean,
  overlay: boolean,
  delta: -1 | 0 | 1,
  starts: number,
  ends: number,
  boundary: number,
];

// Model A: overlay turns (curl / slide, reduced motion off).
// id, effect, direction, spreadMode, action, atBoundary | overlay, delta, starts, ends, boundary
const MODEL_A: ModelARow[] = [
  ['A1', 'curl', 'prev', 'double', 'drag-pointercancel', true, false, 0, 0, 0, 0],
  ['A2', 'slide', 'prev', 'single', 'drag-commit-distance', false, true, -1, 1, 1, 0],
  ['A3', 'slide', 'prev', 'double', 'drag-commit-velocity', false, true, -1, 1, 1, 0],
  ['A4', 'curl', 'next', 'single', 'drag-cancel', true, false, 0, 0, 0, 0],
  ['A5', 'curl', 'next', 'double', 'drag-commit-distance', false, true, 1, 1, 1, 0],
  ['A6', 'slide', 'next', 'single', 'tap', true, false, 0, 0, 0, 1],
  ['A7', 'slide', 'prev', 'double', 'drag-cancel', false, true, 0, 1, 1, 0],
  ['A8', 'slide', 'next', 'single', 'drag-pointercancel', false, true, 0, 1, 1, 0],
  ['A9', 'curl', 'prev', 'single', 'key', false, true, -1, 1, 1, 0],
  ['A10', 'slide', 'next', 'double', 'drag-commit-distance', true, false, 0, 0, 0, 1],
  ['A11', 'slide', 'prev', 'double', 'key', true, false, 0, 0, 0, 1],
  ['A12', 'slide', 'next', 'single', 'drag-commit-velocity', false, true, 1, 1, 1, 0],
  ['A13', 'curl', 'prev', 'double', 'tap', false, true, -1, 1, 1, 0],
  ['A14', 'curl', 'prev', 'single', 'drag-commit-velocity', false, true, -1, 1, 1, 0],
  ['A15', 'curl', 'next', 'double', 'key', true, false, 0, 0, 0, 1],
];

describe('MejiroReader (Vue) — overlay turns', () => {
  it.each(MODEL_A)(
    '%s: %s %s %s %s, at boundary %s',
    async (_id, effect, direction, spreadMode, action, atBoundary, overlay, delta, starts, ends, boundary) => {
      const m = await mountReader({
        effect,
        spreadMode,
        startSpread: startSpread(direction, atBoundary),
      });
      expect(m.layer).not.toBeNull();
      const origin = m.index();
      const destination = origin + (direction === 'next' ? 1 : -1);
      let sawOverlay = false;
      const checkpoint = (): void => {
        if (!m.overlay()) return;
        sawOverlay = true;
        expect(firstPageNumber(m.container, '.mejiro-turn-destination')).toBe(
          pageNumberAt(destination, spreadMode),
        );
        const flap = m.container.querySelector('.mejiro-turn-flap');
        if (effect === 'slide') {
          expect(flap).toBeNull();
        } else if (spreadMode === 'single') {
          expect(m.container.querySelector('.mejiro-turn-flap-inner')?.childElementCount).toBe(0);
        } else {
          // The spread under the turning sheet: the destination going forward, the current one back.
          const under = direction === 'next' ? destination : origin;
          expect(firstPageNumber(m.container, '.mejiro-turn-flap')).toBe(
            pageNumberAt(under, spreadMode),
          );
          expect(flap?.querySelector('.mejiro-reader-book')?.getAttribute('aria-hidden')).toBe(
            'true',
          );
        }
      };

      await performA(m, action, direction, atBoundary, checkpoint);
      await settle();

      expect(sawOverlay).toBe(overlay);
      expect(m.overlay()).toBe(false);
      expect(m.index() - origin).toBe(delta);
      expect([m.starts.length, m.ends.length]).toEqual([starts, ends]);
      expect(m.chapterRequests).toHaveLength(boundary);
      if (starts > 0) expect(m.starts).toEqual([origin]);
      if (ends > 0) expect(m.ends).toEqual([origin + delta]);
    },
  );

  it('writes only transform and opacity while a curl is dragged and settles', async () => {
    const m = await mountReader({ effect: 'curl', spreadMode: 'double', startSpread: 1 });
    const layer = m.layer as HTMLElement;
    /** Inline style of every element in the layer, property by property. */
    const snapshot = (): Map<Element, Map<string, string>> => {
      const result = new Map<Element, Map<string, string>>();
      for (const el of [layer, ...layer.querySelectorAll<HTMLElement>('*')]) {
        const style = new Map<string, string>();
        for (let i = 0; i < el.style.length; i++) {
          const name = el.style.item(i);
          style.set(name, el.style.getPropertyValue(name));
        }
        result.set(el, style);
      }
      return result;
    };
    const changedProperties = (
      before: Map<Element, Map<string, string>>,
      after: Map<Element, Map<string, string>>,
    ): Set<string> => {
      const changed = new Set<string>();
      for (const [el, style] of after) {
        const previous = before.get(el) ?? new Map<string, string>();
        for (const name of new Set([...style.keys(), ...previous.keys()])) {
          if (style.get(name) !== previous.get(name)) changed.add(name);
        }
      }
      return changed;
    };

    tick();
    m.pointer('pointerdown', 400);
    vi.advanceTimersByTime(40);
    m.pointer('pointermove', 420);
    await nextTick();
    expect(m.overlay()).toBe(true);

    let before = snapshot();
    vi.advanceTimersByTime(40);
    m.pointer('pointermove', 520);
    const dragged = changedProperties(before, snapshot());
    expect(dragged.size).toBeGreaterThan(0);
    expect([...dragged].every((name) => name === 'transform' || name === 'opacity')).toBe(true);

    tick();
    m.pointer('pointerup', 520);
    before = snapshot();
    vi.advanceTimersByTime(48);
    const settling = changedProperties(before, snapshot());
    expect(settling.size).toBeGreaterThan(0);
    expect([...settling].every((name) => name === 'transform' || name === 'opacity')).toBe(true);
  });

  it('drops the layer and keeps the spread when a controlling host declines the turn', async () => {
    const declined: number[] = [];
    const m = await mountReader({
      effect: 'curl',
      spreadMode: 'double',
      startSpread: 1,
      props: { 'onUpdate:spreadIndex': (i: number) => declined.push(i) },
    });
    const origin = m.index();

    await pressKey(m, 'next', () => expect(m.overlay()).toBe(true));
    await settle();

    // The turn asks for the next spread; the snap back is not reported.
    expect(declined).toEqual([origin + 1]);
    expect(m.overlay()).toBe(false);
    expect(m.index()).toBe(origin);
    expect(m.handle().getSpreadPosition().spreadIndex).toBe(1);
    expect(m.events).toEqual([`start:${origin}`, `end:${origin}`]);
  });

  it('drops the overlay under reduced motion without remounting the live spread', async () => {
    const motion = stubReducedMotion(false);
    const m = await mountReader({ effect: 'curl', spreadMode: 'double', startSpread: 1 });
    const layer = m.container.querySelector('.mejiro-turn') as HTMLElement;
    const spread = m.live();
    expect(layer.getAttribute('data-mejiro-turn-effect')).toBe('curl');

    motion.fire(true);
    await nextTick();

    expect(m.container.querySelector('.mejiro-turn')).toBe(layer);
    expect(layer.getAttribute('data-mejiro-turn-effect')).toBe('none');
    expect(m.live()).toBe(spread);

    await pressKey(m, 'next', () => expect(m.overlay()).toBe(false));
    expect(m.index()).toBe(2);
  });

  it('turns from the end of a chapter into the next and from the start into the previous', async () => {
    const reader = ref<MejiroReaderHandle | null>(null);
    const { unmount } = render(
      defineComponent({
        setup: () => () =>
          h(MejiroReader, {
            ref: reader,
            epub: threeChapterBook(),
            spreadIndex: Math.ceil(PAGES / 2) - 1,
            preferences: { turnEffect: 'slide' },
            features: { chapterAdvance: true },
          }),
      }),
    );
    unmounts.push(unmount);
    await settle();
    const handle = () => reader.value as MejiroReaderHandle;
    const last = Math.ceil(PAGES / 2) - 1;
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 0, spreadIndex: last });

    handle().next();
    await settle();
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: 0 });

    handle().prev();
    await settle();
    expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 0, spreadIndex: last });
  });
});

type ModelBPath = 'fade' | 'none' | 'curl-reduced-motion' | 'slide-reduced-motion';
type ModelBAction = 'key' | 'tap' | 'swipe-60px' | 'swipe-20px';

type ModelBRow = [
  id: string,
  path: ModelBPath,
  direction: TurnDirection,
  spreadMode: 'single' | 'double',
  action: ModelBAction,
  atBoundary: boolean,
  delta: -1 | 0 | 1,
  starts: number,
  ends: number,
  boundary: number,
];

// Model B: turns without an overlay.
// id, path, direction, spreadMode, action, atBoundary | delta, starts, ends, boundary
const MODEL_B: ModelBRow[] = [
  ['B1', 'fade', 'prev', 'double', 'swipe-60px', true, 0, 0, 0, 1],
  ['B2', 'slide-reduced-motion', 'prev', 'single', 'tap', false, -1, 1, 1, 0],
  ['B3', 'none', 'next', 'single', 'key', true, 0, 0, 0, 1],
  ['B4', 'curl-reduced-motion', 'next', 'double', 'key', false, 1, 1, 1, 0],
  ['B5', 'fade', 'next', 'single', 'swipe-20px', false, 0, 0, 0, 0],
  ['B6', 'curl-reduced-motion', 'prev', 'single', 'tap', true, 0, 0, 0, 1],
  ['B7', 'slide-reduced-motion', 'prev', 'double', 'key', true, 0, 0, 0, 1],
  ['B8', 'slide-reduced-motion', 'next', 'single', 'swipe-60px', true, 0, 0, 0, 1],
  ['B9', 'curl-reduced-motion', 'prev', 'single', 'swipe-60px', false, -1, 1, 1, 0],
  ['B10', 'none', 'prev', 'double', 'swipe-20px', false, 0, 0, 0, 0],
  ['B11', 'slide-reduced-motion', 'prev', 'double', 'swipe-20px', true, 0, 0, 0, 0],
  ['B12', 'slide-reduced-motion', 'next', 'single', 'tap', false, 1, 1, 1, 0],
  ['B13', 'fade', 'next', 'double', 'tap', true, 0, 0, 0, 1],
  ['B14', 'none', 'prev', 'double', 'swipe-60px', false, -1, 1, 1, 0],
  ['B15', 'fade', 'next', 'double', 'key', true, 0, 0, 0, 1],
  ['B16', 'curl-reduced-motion', 'next', 'double', 'swipe-20px', true, 0, 0, 0, 0],
  ['B17', 'none', 'next', 'single', 'tap', true, 0, 0, 0, 1],
];

const PATH_EFFECT: Record<ModelBPath, PageTurnEffect> = {
  fade: 'fade',
  none: 'none',
  'curl-reduced-motion': 'curl',
  'slide-reduced-motion': 'slide',
};

/** Runs a Model B action; in a right-to-left book a next-ward swipe moves right. */
async function performB(
  m: Mounted,
  action: ModelBAction,
  direction: TurnDirection,
  checkpoint: () => void,
): Promise<void> {
  const sign = direction === 'next' ? 1 : -1;
  switch (action) {
    case 'key':
      return pressKey(m, direction, checkpoint);
    case 'tap':
      return tapZone(m, direction, checkpoint);
    case 'swipe-60px':
    case 'swipe-20px': {
      const distance = action === 'swipe-60px' ? 60 : 20;
      tick();
      m.pointer('pointerdown', 400);
      vi.advanceTimersByTime(100);
      m.pointer('pointermove', 400 + sign * distance);
      await nextTick();
      checkpoint();
      tick();
      m.pointer('pointerup', 400 + sign * distance);
      await nextTick();
      checkpoint();
    }
  }
}

describe('MejiroReader (Vue) — turns without an overlay', () => {
  it.each(MODEL_B)(
    '%s: %s %s %s %s, at boundary %s',
    async (_id, path, direction, spreadMode, action, atBoundary, delta, starts, ends, boundary) => {
      if (path.endsWith('reduced-motion')) stubReducedMotion(true);
      const m = await mountReader({
        effect: PATH_EFFECT[path],
        spreadMode,
        startSpread: startSpread(direction, atBoundary),
      });
      // The non-fade paths keep the layer; it never shows a destination.
      expect(m.layer !== null).toBe(path !== 'fade');
      const origin = m.index();
      let sawOverlay = false;
      const checkpoint = (): void => {
        if (m.overlay()) sawOverlay = true;
      };

      await performB(m, action, direction, checkpoint);
      // `fade` moves once its timer runs; the other paths have already moved.
      expect(m.index() - origin).toBe(path === 'fade' ? 0 : delta);
      await settle();

      expect(sawOverlay).toBe(false);
      expect(m.index() - origin).toBe(delta);
      expect([m.starts.length, m.ends.length]).toEqual([starts, ends]);
      expect(m.chapterRequests).toHaveLength(boundary);
      if (starts > 0) expect(m.events).toEqual([`start:${origin}`, `end:${origin + delta}`]);
    },
  );
});
