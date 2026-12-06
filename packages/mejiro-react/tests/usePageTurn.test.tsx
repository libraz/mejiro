// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { PageProgressionDirection, PageTurnEffect } from '@libraz/mejiro';
import type { TurnDirection } from '@libraz/mejiro/render';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MejiroPageTurn } from '../src/MejiroPageTurn.js';
import { type UsePageTurnReturn, usePageTurn } from '../src/usePageTurn.js';

const SPAN = 300;

/** Fake animation-frame clock: `performance.now` and `Date.now` only move when the test moves it. */
function installClock() {
  let now = 1000;
  let nextId = 1;
  const queue = new Map<number, FrameRequestCallback>();
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  // Vue's listeners compare event and attach times by Date.now, so it follows the same clock.
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = nextId++;
    queue.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    queue.delete(id);
  });
  return {
    advance(ms: number): void {
      now += ms;
    },
    frame(): void {
      now += 16;
      const due = [...queue.values()];
      queue.clear();
      act(() => {
        for (const cb of due) cb(now);
      });
    },
    pending(): number {
      return queue.size;
    },
    flush(): void {
      for (let i = 0; i < 500 && queue.size > 0; i++) this.frame();
    },
  };
}

let clock: ReturnType<typeof installClock>;

beforeEach(() => {
  clock = installClock();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

interface MountConfig {
  effect: PageTurnEffect;
  spreadMode: 'single' | 'double';
  atBoundary?: boolean;
  /** Host position; `onTurn` moves `index` at once and `canTurn` reads it. */
  position?: { index: number; count: number };
  canStartDrag?: () => boolean;
  pageProgressionDirection?: PageProgressionDirection;
}

function mountTurn(config: MountConfig) {
  const log: string[] = [];
  const onTurn = vi.fn((d: TurnDirection) => {
    log.push(`turn:${d}`);
    if (config.position) config.position.index += d === 'next' ? 1 : -1;
  });
  const onBoundary = vi.fn((d: TurnDirection) => {
    log.push(`boundary:${d}`);
  });
  const onTurnStart = vi.fn((d: TurnDirection) => {
    log.push(`start:${d}`);
  });
  const onTurnEnd = vi.fn((d: TurnDirection, committed: boolean) => {
    log.push(`end:${d}:${committed}`);
  });
  const onLiveClick = vi.fn();
  const canTurn = (d: TurnDirection): boolean => {
    const position = config.position;
    if (!position) return !config.atBoundary;
    return d === 'next' ? position.index < position.count - 1 : position.index > 0;
  };
  const latest = { current: undefined as unknown as UsePageTurnReturn };

  function Harness({ effect, span }: { effect: PageTurnEffect; span: number }) {
    const pageTurn = usePageTurn({
      effect,
      span,
      pageProgressionDirection: config.pageProgressionDirection,
      canTurn,
      onTurn,
      onBoundary,
      onTurnStart,
      onTurnEnd,
      canStartDrag: config.canStartDrag,
    });
    latest.current = pageTurn;
    return (
      <MejiroPageTurn
        effect={effect}
        turn={pageTurn.turn}
        pageProgressionDirection={config.pageProgressionDirection}
        span={span}
        layerRef={pageTurn.layerRef}
        destination={<p className="destination-page" />}
        flap={config.spreadMode === 'double' ? <p className="flap-copy" /> : undefined}
        {...pageTurn.handlers}
      >
        <button type="button" className="live-page" onClick={onLiveClick} />
      </MejiroPageTurn>
    );
  }

  const view = render(<Harness effect={config.effect} span={SPAN} />);
  const layer = view.container.querySelector('.mejiro-turn') as HTMLElement;
  const width = config.spreadMode === 'single' ? SPAN : SPAN * 2;
  Object.defineProperty(layer, 'clientWidth', { configurable: true, value: width });
  layer.setPointerCapture = vi.fn();
  layer.hasPointerCapture = vi.fn(() => true);
  layer.releasePointerCapture = vi.fn();
  const live = layer.querySelector('.live-page') as HTMLElement;

  function pointer(type: string, x: number, y = 200, pointerId = 1): void {
    act(() => {
      live.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId,
          pointerType: 'touch',
          clientX: x,
          clientY: y,
        }),
      );
    });
  }

  return {
    log,
    onTurn,
    onBoundary,
    onTurnStart,
    onTurnEnd,
    onLiveClick,
    latest,
    layer,
    live,
    width,
    pointer,
    rerender: (effect: PageTurnEffect, span: number) =>
      view.rerender(<Harness effect={effect} span={span} />),
    unmount: () => view.unmount(),
  };
}

type Mounted = ReturnType<typeof mountTurn>;

/**
 * Presses at `x`, moves `steps` times by `dx` (signed, px) every `dt` ms, then
 * ends with `pointerup` or `pointercancel`. Returns the last position.
 */
function drag(
  m: Mounted,
  plan: { x?: number; steps: number; dx: number; dt: number; end?: 'up' | 'cancel' | 'none' },
): number {
  let x = plan.x ?? 400;
  m.pointer('pointerdown', x);
  for (let i = 0; i < plan.steps; i++) {
    clock.advance(plan.dt);
    x += plan.dx;
    m.pointer('pointermove', x);
  }
  if (plan.end === 'up' || plan.end === undefined) m.pointer('pointerup', x);
  else if (plan.end === 'cancel') m.pointer('pointercancel', x);
  return x;
}

type Action =
  | 'key'
  | 'tap'
  | 'drag-commit-distance'
  | 'drag-commit-velocity'
  | 'drag-cancel'
  | 'drag-pointercancel';

interface TurnCase {
  id: string;
  effect: 'curl' | 'slide';
  direction: TurnDirection;
  spreadMode: 'single' | 'double';
  action: Action;
  atBoundary: boolean;
  overlay: boolean;
  delta: -1 | 0 | 1;
  starts: number;
  ends: number;
  boundary: number;
}

type CaseRow = [
  id: string,
  effect: 'curl' | 'slide',
  direction: TurnDirection,
  spreadMode: 'single' | 'double',
  action: Action,
  atBoundary: boolean,
  overlay: boolean,
  delta: -1 | 0 | 1,
  starts: number,
  ends: number,
  boundary: number,
];

// Model A: overlay turns (curl / slide, reduced motion off).
// id, effect, direction, spreadMode, action, atBoundary | overlay, delta, starts, ends, boundary
const MODEL_A_ROWS: CaseRow[] = [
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

const MODEL_A: TurnCase[] = MODEL_A_ROWS.map(
  ([
    id,
    effect,
    direction,
    spreadMode,
    action,
    atBoundary,
    overlay,
    delta,
    starts,
    ends,
    boundary,
  ]) => ({
    id,
    effect,
    direction,
    spreadMode,
    action,
    atBoundary,
    overlay,
    delta,
    starts,
    ends,
    boundary,
  }),
);

/** Runs a case's action; in rtl a next-ward drag moves right. */
function perform(m: Mounted, row: TurnCase): void {
  const sign = row.direction === 'next' ? 1 : -1;
  const w = m.width;
  switch (row.action) {
    case 'key':
    case 'tap':
      act(() => m.latest.current.start(row.direction));
      return;
    case 'drag-commit-distance':
      drag(m, { steps: 10, dx: sign * 0.04 * w, dt: 40 });
      return;
    case 'drag-commit-velocity':
      drag(m, { steps: 3, dx: sign * 0.05 * w, dt: 10 });
      return;
    case 'drag-cancel':
      if (row.atBoundary) drag(m, { steps: 2, dx: sign * 10, dt: 40 });
      else drag(m, { steps: 10, dx: sign * 0.01 * w, dt: 40 });
      return;
    case 'drag-pointercancel':
      drag(m, { steps: 10, dx: sign * 0.05 * w, dt: 40, end: 'cancel' });
      return;
  }
}

describe('usePageTurn (React)', () => {
  describe('overlay turn cases', () => {
    it.each(MODEL_A)('$id: $effect $direction $spreadMode $action, boundary $atBoundary', (row) => {
      const m = mountTurn({
        effect: row.effect,
        spreadMode: row.spreadMode,
        atBoundary: row.atBoundary,
      });

      perform(m, row);

      expect(m.layer.querySelector('.mejiro-turn-destination') !== null).toBe(row.overlay);
      if (row.overlay) {
        const flap = m.layer.querySelector('.mejiro-turn-flap');
        if (row.effect === 'slide') {
          expect(flap).toBeNull();
        } else if (row.spreadMode === 'double') {
          expect(m.layer.querySelector('.mejiro-turn-flap-inner .flap-copy')).not.toBeNull();
        } else {
          expect(flap).not.toBeNull();
          expect(m.layer.querySelector('.mejiro-turn-flap-inner')?.childElementCount).toBe(0);
        }
      }

      clock.flush();

      expect(m.layer.querySelector('.mejiro-turn-destination')).toBeNull();
      expect(m.latest.current.turn).toBeNull();
      const turned = row.delta === 1 ? [['next']] : row.delta === -1 ? [['prev']] : [];
      expect(m.onTurn.mock.calls).toEqual(turned);
      expect(m.onTurnStart).toHaveBeenCalledTimes(row.starts);
      expect(m.onTurnEnd).toHaveBeenCalledTimes(row.ends);
      if (row.ends > 0) expect(m.onTurnEnd).toHaveBeenCalledWith(row.direction, row.delta !== 0);
      expect(m.onBoundary).toHaveBeenCalledTimes(row.boundary);
      if (row.boundary > 0) expect(m.onBoundary).toHaveBeenCalledWith(row.direction);
    });
  });

  it('holds the end frame for one frame after committing, then clears it and ends', () => {
    const m = mountTurn({ effect: 'slide', spreadMode: 'single' });
    act(() => m.latest.current.start('next'));
    for (let i = 0; i < 200 && m.onTurn.mock.calls.length === 0; i++) clock.frame();

    expect(m.onTurn).toHaveBeenCalledWith('next');
    expect(m.onTurnEnd).not.toHaveBeenCalled();
    expect(m.latest.current.turn).toEqual({ direction: 'next', phase: 'settling' });
    expect(m.layer.querySelector('.mejiro-turn-destination')).not.toBeNull();
    const current = m.layer.querySelector('.mejiro-turn-current') as HTMLElement;
    expect(current.style.transform).toContain(`${SPAN}px`);

    clock.frame();

    expect(m.onTurnEnd).toHaveBeenCalledWith('next', true);
    expect(m.latest.current.turn).toBeNull();
    expect(m.layer.querySelector('.mejiro-turn-destination')).toBeNull();
    expect(current.style.transform).toBe('');
    expect(clock.pending()).toBe(0);
  });

  it('lands a committed turn before judging a second start at the last page', () => {
    const position = { index: 4, count: 6 };
    const m = mountTurn({ effect: 'slide', spreadMode: 'single', position });
    act(() => m.latest.current.start('next'));
    clock.frame();

    act(() => m.latest.current.start('next'));

    const expected = ['start:next', 'turn:next', 'end:next:true', 'boundary:next'];
    expect(m.log).toEqual(expected);
    expect(position.index).toBe(5);
    expect(m.latest.current.turn).toBeNull();
    expect(m.layer.querySelector('.mejiro-turn-destination')).toBeNull();
    clock.flush();
    expect(m.log).toEqual(expected);
  });

  it('lands a committed turn before a drag decides it is a boundary press', () => {
    const position = { index: 4, count: 6 };
    const m = mountTurn({ effect: 'slide', spreadMode: 'single', position });
    act(() => m.latest.current.start('next'));
    clock.frame();

    m.pointer('pointerdown', 400);
    clock.advance(20);
    m.pointer('pointermove', 424);

    expect(m.log).toEqual(['start:next', 'turn:next', 'end:next:true']);
    expect(m.latest.current.turn).toBeNull();
    expect(m.layer.setPointerCapture).not.toHaveBeenCalled();
    for (let x = 448; x <= 640; x += 24) {
      clock.advance(40);
      m.pointer('pointermove', x);
    }
    m.pointer('pointerup', 640);
    clock.flush();
    expect(m.log).toEqual(['start:next', 'turn:next', 'end:next:true', 'boundary:next']);
    expect(position.index).toBe(5);
  });

  it('lands a settling turn before a second start begins', () => {
    const m = mountTurn({ effect: 'slide', spreadMode: 'single' });
    act(() => m.latest.current.start('next'));
    clock.frame();
    clock.frame();

    act(() => m.latest.current.start('prev'));

    expect(m.log).toEqual(['start:next', 'turn:next', 'end:next:true', 'start:prev']);
    clock.flush();
    expect(m.log).toEqual([
      'start:next',
      'turn:next',
      'end:next:true',
      'start:prev',
      'turn:prev',
      'end:prev:true',
    ]);
  });

  it('cancels a drag in progress when start is called', () => {
    const m = mountTurn({ effect: 'curl', spreadMode: 'double' });
    m.pointer('pointerdown', 400);
    clock.advance(20);
    m.pointer('pointermove', 380);
    expect(m.latest.current.turn).toEqual({ direction: 'prev', phase: 'dragging' });

    act(() => m.latest.current.start('next'));

    expect(m.log).toEqual(['start:prev', 'end:prev:false', 'start:next']);
    expect(m.layer.releasePointerCapture).toHaveBeenCalledWith(1);
    m.pointer('pointermove', 200);
    m.pointer('pointerup', 200);
    clock.flush();
    expect(m.log).toEqual([
      'start:prev',
      'end:prev:false',
      'start:next',
      'turn:next',
      'end:next:true',
    ]);
  });

  it('ignores a press while canStartDrag returns false', () => {
    const m = mountTurn({ effect: 'curl', spreadMode: 'single', canStartDrag: () => false });
    drag(m, { steps: 10, dx: 24, dt: 40, end: 'none' });
    expect(m.layer.querySelector('.mejiro-turn-destination')).toBeNull();
    m.pointer('pointerup', 640);
    clock.flush();
    expect(m.log).toEqual([]);
    expect(m.layer.setPointerCapture).not.toHaveBeenCalled();
  });

  it('ignores a press whose axis locks vertical, even when it later moves sideways', () => {
    const m = mountTurn({ effect: 'slide', spreadMode: 'single' });
    m.pointer('pointerdown', 400, 200);
    clock.advance(20);
    m.pointer('pointermove', 402, 215);
    for (let i = 1; i <= 8; i++) {
      clock.advance(20);
      m.pointer('pointermove', 402 + i * 30, 215);
    }
    m.pointer('pointerup', 642, 215);
    clock.flush();
    expect(m.log).toEqual([]);
    expect(m.layer.setPointerCapture).not.toHaveBeenCalled();
  });

  it('turns synchronously without an overlay for the none effect', () => {
    const m = mountTurn({ effect: 'none', spreadMode: 'double' });

    act(() => m.latest.current.start('next'));

    expect(m.log).toEqual(['start:next', 'turn:next', 'end:next:true']);
    expect(m.latest.current.turn).toBeNull();
    expect(m.layer.querySelector('.mejiro-turn-destination')).toBeNull();
    expect(clock.pending()).toBe(0);

    drag(m, { steps: 10, dx: 24, dt: 40 });
    expect(m.log).toEqual(['start:next', 'turn:next', 'end:next:true']);
    expect(m.layer.setPointerCapture).not.toHaveBeenCalled();
  });

  it('stops frames on unmount mid-turn without committing', () => {
    const m = mountTurn({ effect: 'curl', spreadMode: 'single' });
    act(() => m.latest.current.start('next'));
    clock.frame();

    m.unmount();

    expect(m.onTurn).not.toHaveBeenCalled();
    expect(m.onTurnEnd).toHaveBeenCalledWith('next', false);
    expect(clock.pending()).toBe(0);
    clock.frame();
    expect(m.onTurn).not.toHaveBeenCalled();
  });

  it.each([
    ['span', 'curl' as const, SPAN + 20],
    ['effect', 'slide' as const, SPAN],
  ])('ends the turn in flight when the %s changes', (_name, effect, span) => {
    const m = mountTurn({ effect: 'curl', spreadMode: 'single' });
    act(() => m.latest.current.start('next'));
    clock.frame();
    const current = m.layer.querySelector('.mejiro-turn-current') as HTMLElement;
    expect(current.style.transform).not.toBe('');

    m.rerender(effect, span);

    expect(m.onTurn).not.toHaveBeenCalled();
    expect(m.onTurnEnd).toHaveBeenCalledWith('next', false);
    expect(m.latest.current.turn).toBeNull();
    expect(m.layer.querySelector('.mejiro-turn-destination')).toBeNull();
    expect(current.style.transform).toBe('');
    expect(clock.pending()).toBe(0);
  });

  it('writes only transform and opacity inline while turning', () => {
    const m = mountTurn({ effect: 'curl', spreadMode: 'double' });
    m.pointer('pointerdown', 400);
    clock.advance(40);
    m.pointer('pointermove', 424);
    const elements = [m.layer, ...m.layer.querySelectorAll<HTMLElement>('*')];
    const inlineNames = (el: HTMLElement): string[] =>
      Array.from({ length: el.style.length }, (_, i) => el.style.item(i));
    const rendered = new Map(elements.map((el) => [el, new Set(inlineNames(el))]));

    for (let x = 448; x <= 640; x += 24) {
      clock.advance(40);
      m.pointer('pointermove', x);
    }
    m.pointer('pointerup', 640);
    clock.frame();
    clock.frame();

    const written = new Set<string>();
    for (const el of elements) {
      for (const name of inlineNames(el)) {
        if (!rendered.get(el)?.has(name)) written.add(name);
      }
    }
    expect(written.size).toBeGreaterThan(0);
    expect([...written].every((name) => name === 'transform' || name === 'opacity')).toBe(true);
  });

  it('swallows the click that follows a drag, once', () => {
    const m = mountTurn({ effect: 'slide', spreadMode: 'single' });
    drag(m, { steps: 10, dx: 12, dt: 40 });

    act(() => m.live.click());
    expect(m.onLiveClick).not.toHaveBeenCalled();
    act(() => m.live.click());
    expect(m.onLiveClick).toHaveBeenCalledTimes(1);
  });

  it('takes a leftward drag as next when pages advance left to right', () => {
    const m = mountTurn({ effect: 'slide', spreadMode: 'single', pageProgressionDirection: 'ltr' });
    drag(m, { steps: 10, dx: -12, dt: 40 });
    clock.flush();
    expect(m.onTurn.mock.calls).toEqual([['next']]);
  });
});
