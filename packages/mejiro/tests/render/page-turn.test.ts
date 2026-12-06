/**
 * @vitest-environment happy-dom
 */
import { describe, expect, it } from 'vitest';
import {
  applyTurnFrame,
  resolveTurnEffect,
  shouldCommitTurn,
  TURN_BOUNDARY_SWIPE_PX,
  TURN_COMMIT_PROGRESS,
  type TurnDirection,
  type TurnFrame,
  turnDirectionOfDrag,
  turnFrame,
  turnProgressOfDrag,
} from '../../src/render/page-turn.js';
import { resolvePageProgressionDirection } from '../../src/ui-types.js';

describe('constants', () => {
  it('pins the drag thresholds', () => {
    expect(TURN_COMMIT_PROGRESS).toBe(0.2);
    expect(TURN_BOUNDARY_SWIPE_PX).toBe(40);
  });
});

describe('resolvePageProgressionDirection', () => {
  it.each([
    ['ltr', 'ltr'],
    ['rtl', 'rtl'],
    ['default', 'rtl'],
    [undefined, 'rtl'],
  ] as const)('%s -> %s', (input, expected) => {
    expect(resolvePageProgressionDirection(input)).toBe(expected);
  });
});

describe('resolveTurnEffect', () => {
  it.each([
    ['curl', false, 'curl'],
    ['slide', false, 'slide'],
    ['fade', false, 'fade'],
    ['none', false, 'none'],
    ['curl', true, 'none'],
    ['slide', true, 'none'],
    ['fade', true, 'fade'],
    ['none', true, 'none'],
  ] as const)('%s with reducedMotion=%s -> %s', (effect, reduced, expected) => {
    expect(resolveTurnEffect(effect, reduced)).toBe(expected);
  });
});

describe('turnDirectionOfDrag', () => {
  it.each([
    [10, 'rtl', 'next'],
    [-10, 'rtl', 'prev'],
    [0, 'rtl', 'next'],
    [-0, 'rtl', 'next'],
    [10, 'ltr', 'prev'],
    [-10, 'ltr', 'next'],
    [0, 'ltr', 'next'],
  ] as const)('deltaX %s, %s -> %s', (deltaX, direction, expected) => {
    expect(turnDirectionOfDrag(deltaX, direction)).toBe(expected);
  });
});

describe('turnProgressOfDrag', () => {
  it.each([
    [0, 100, 0],
    [50, 100, 0.5],
    [100, 100, 1],
    [150, 100, 1],
    [-20, 100, 0],
    [12.5, 100, 0.125],
    [50, 0, 0],
    [50, -100, 0],
    [Number.NaN, 100, 0],
    [Number.POSITIVE_INFINITY, 100, 0],
    [50, Number.NaN, 0],
    [50, Number.POSITIVE_INFINITY, 0],
  ])('travel %s over %s -> %s', (travel, layerWidth, expected) => {
    expect(turnProgressOfDrag({ travel, layerWidth })).toBe(expected);
  });
});

describe('shouldCommitTurn', () => {
  // Flick: |velocity| >= 0.4 px/ms and |travel| >= 24 px; the sign of velocity decides.
  // Otherwise progress >= 0.2 decides.
  it.each([
    // Slow releases: progress alone.
    [0, 0, 0, false],
    [0.19, 40, 0, false],
    [0.2, 40, 0, true],
    [1, 200, 0.39, true],
    [0.19, 40, 0.39, false],
    [0.19, 40, -0.39, false],
    [0.5, 100, -0.39, true],
    // Flicks decided by direction, whatever the progress.
    [0.05, 24, 0.4, true],
    [0.05, 24, 1, true],
    [0.9, 24, -0.4, false],
    [0.9, 200, -1, false],
    [0.05, -24, -0.4, false],
    [0.05, -24, 0.4, true],
    // Too short for a flick: falls back to progress.
    [0.05, 23, 0.4, false],
    [0.05, 23.9, 1, false],
    [0.3, 23, -0.4, true],
    [0.3, 0, -1, true],
    // Progress outside 0..1 is clamped.
    [1.5, 0, 0, true],
    [-1, 0, 0, false],
    // Non-finite input cancels.
    [Number.NaN, 24, 0.4, false],
    [0.9, Number.NaN, 0.4, false],
    [0.9, 24, Number.NaN, false],
    [Number.POSITIVE_INFINITY, 24, 0, false],
    [0.9, Number.POSITIVE_INFINITY, 0.4, false],
    [0.9, 24, Number.POSITIVE_INFINITY, false],
  ])('progress %s travel %s velocity %s -> %s', (progress, travel, velocity, expected) => {
    expect(shouldCommitTurn({ progress, travel, velocity })).toBe(expected);
  });
});

function frame(
  sheetOuterX: number,
  sheetInnerX: number,
  flapOuterX: number,
  flapInnerX: number,
  shadowX: number,
  shade: number,
): TurnFrame {
  return { sheetOuterX, sheetInnerX, flapOuterX, flapInnerX, shadowX, shade };
}

/** Hand-derived rtl frame for a page span of 100 at fold progress `q`. */
interface BaseRow {
  q: number;
  frame: TurnFrame;
}

// Curl, single page: L = S = 100. m = 100q; flap inner = m - 100.
const CURL_SINGLE: readonly BaseRow[] = [
  { q: 0, frame: frame(0, 0, 0, -100, 0, 0) },
  { q: 0.5, frame: frame(50, -50, 50, -50, 50, 1) },
  { q: 1, frame: frame(100, -100, 100, 0, 100, 0) },
];
// Curl, spread: L = 200, S = 100. flap inner = m - 200.
const CURL_DOUBLE: readonly BaseRow[] = [
  { q: 0, frame: frame(0, 0, 0, -200, 0, 0) },
  { q: 0.5, frame: frame(50, -50, 50, -150, 50, 1) },
  { q: 1, frame: frame(100, -100, 100, -100, 100, 0) },
];
// Slide: the upper sheet and the shadow move by qL; nothing else moves.
const SLIDE_SINGLE: readonly BaseRow[] = [
  { q: 0, frame: frame(0, 0, 0, 0, 0, 0) },
  { q: 0.5, frame: frame(50, 0, 0, 0, 50, 1) },
  { q: 1, frame: frame(100, 0, 0, 0, 100, 0) },
];
const SLIDE_DOUBLE: readonly BaseRow[] = [
  { q: 0, frame: frame(0, 0, 0, 0, 0, 0) },
  { q: 0.5, frame: frame(100, 0, 0, 0, 100, 1) },
  { q: 1, frame: frame(200, 0, 0, 0, 200, 0) },
];

/** Mirrors every X offset for ltr; `+ 0` keeps zero positive. */
function mirror(f: TurnFrame): TurnFrame {
  return {
    sheetOuterX: -f.sheetOuterX + 0,
    sheetInnerX: -f.sheetInnerX + 0,
    flapOuterX: -f.flapOuterX + 0,
    flapInnerX: -f.flapInnerX + 0,
    shadowX: -f.shadowX + 0,
    shade: f.shade,
  };
}

/** Fold progress q at drag progress p: p for next, 1 - p for prev. */
const Q_AT: Record<TurnDirection, Record<number, number>> = {
  next: { 0: 0, 0.5: 0.5, 1: 1 },
  prev: { 0: 1, 0.5: 0.5, 1: 0 },
};

describe('turnFrame', () => {
  const groups = [
    { name: 'curl single', effect: 'curl', layerWidth: 100, rows: CURL_SINGLE },
    { name: 'curl spread', effect: 'curl', layerWidth: 200, rows: CURL_DOUBLE },
    { name: 'slide single', effect: 'slide', layerWidth: 100, rows: SLIDE_SINGLE },
    { name: 'slide spread', effect: 'slide', layerWidth: 200, rows: SLIDE_DOUBLE },
  ] as const;

  for (const group of groups) {
    for (const direction of ['next', 'prev'] as const) {
      for (const pageProgressionDirection of ['rtl', 'ltr'] as const) {
        for (const progress of [0, 0.5, 1]) {
          it(`${group.name}, ${direction}, ${pageProgressionDirection}, p=${progress}`, () => {
            const row = group.rows.find((r) => r.q === Q_AT[direction][progress]);
            if (!row) throw new Error('missing row');
            const expected = pageProgressionDirection === 'rtl' ? row.frame : mirror(row.frame);
            const actual = turnFrame({
              effect: group.effect,
              direction,
              pageProgressionDirection,
              progress,
              span: 100,
              layerWidth: group.layerWidth,
            });
            expect(actual).toEqual(expected);
          });
        }
      }
    }
  }

  const base = {
    effect: 'curl',
    direction: 'next',
    pageProgressionDirection: 'rtl',
    progress: 0.5,
    span: 100,
    layerWidth: 100,
  } as const;

  it('computes the shade as 4q(1 - q)', () => {
    expect(turnFrame({ ...base, progress: 0.25 }).shade).toBeCloseTo(0.75, 12);
    expect(turnFrame({ ...base, progress: 0.75 }).shade).toBeCloseTo(0.75, 12);
  });

  it('accepts a fractional progress', () => {
    const f = turnFrame({ ...base, progress: 0.25, layerWidth: 200 });
    expect(f.sheetOuterX).toBeCloseTo(25, 12);
    expect(f.sheetInnerX).toBeCloseTo(-25, 12);
    expect(f.flapInnerX).toBeCloseTo(-175, 12);
  });

  it.each([
    ['zero span', { span: 0 }],
    ['negative span', { span: -100 }],
    ['NaN span', { span: Number.NaN }],
    ['infinite span', { span: Number.POSITIVE_INFINITY }],
    ['NaN progress', { progress: Number.NaN }],
    ['infinite progress', { progress: Number.POSITIVE_INFINITY }],
    ['NaN layer width', { layerWidth: Number.NaN }],
    ['infinite layer width', { layerWidth: Number.POSITIVE_INFINITY }],
  ])('returns an all-zero frame for %s', (_name, patch) => {
    expect(turnFrame({ ...base, ...patch })).toEqual(frame(0, 0, 0, 0, 0, 0));
  });

  it('clamps progress to 0..1', () => {
    expect(turnFrame({ ...base, progress: -3 })).toEqual(turnFrame({ ...base, progress: 0 }));
    expect(turnFrame({ ...base, progress: 7 })).toEqual(turnFrame({ ...base, progress: 1 }));
  });
});

describe('applyTurnFrame', () => {
  const FRAME = frame(30, -30, 30, -70, 30, 0.5);

  function buildLayer(): HTMLElement {
    const layer = document.createElement('div');
    layer.className = 'mejiro-turn';
    layer.innerHTML = [
      '<div class="mejiro-turn-destination"><div class="mejiro-turn-destination-inner"></div></div>',
      '<div class="mejiro-turn-current"><div class="mejiro-turn-current-inner"></div></div>',
      '<div class="mejiro-turn-flap"><div class="mejiro-turn-flap-inner"></div></div>',
      '<div class="mejiro-turn-shadow"></div>',
    ].join('');
    return layer;
  }

  function el(layer: HTMLElement, selector: string): HTMLElement {
    const found = layer.querySelector<HTMLElement>(selector);
    if (!found) throw new Error(`missing ${selector}`);
    return found;
  }

  it('moves current for next and leaves destination alone', () => {
    const layer = buildLayer();
    applyTurnFrame(layer, FRAME, 'next');
    expect(el(layer, '.mejiro-turn-current').style.transform).toBe('translate3d(30px, 0, 0)');
    expect(el(layer, '.mejiro-turn-current-inner').style.transform).toBe(
      'translate3d(-30px, 0, 0)',
    );
    expect(el(layer, '.mejiro-turn-destination').style.transform).toBe('');
    expect(el(layer, '.mejiro-turn-destination-inner').style.transform).toBe('');
    expect(el(layer, '.mejiro-turn-flap').style.transform).toBe('translate3d(30px, 0, 0)');
    expect(el(layer, '.mejiro-turn-flap-inner').style.transform).toBe('translate3d(-70px, 0, 0)');
    expect(el(layer, '.mejiro-turn-shadow').style.transform).toBe('translate3d(30px, 0, 0)');
    expect(el(layer, '.mejiro-turn-shadow').style.opacity).toBe('0.5');
  });

  it('moves destination for prev and leaves current alone', () => {
    const layer = buildLayer();
    applyTurnFrame(layer, FRAME, 'prev');
    expect(el(layer, '.mejiro-turn-destination').style.transform).toBe('translate3d(30px, 0, 0)');
    expect(el(layer, '.mejiro-turn-destination-inner').style.transform).toBe(
      'translate3d(-30px, 0, 0)',
    );
    expect(el(layer, '.mejiro-turn-current').style.transform).toBe('');
    expect(el(layer, '.mejiro-turn-current-inner').style.transform).toBe('');
  });

  it('removes the inline styles for a null frame', () => {
    const layer = buildLayer();
    applyTurnFrame(layer, FRAME, 'next');
    applyTurnFrame(layer, null, 'next');
    for (const node of layer.querySelectorAll<HTMLElement>('*')) {
      expect(node.style.transform).toBe('');
      expect(node.style.opacity).toBe('');
    }
  });

  it('does nothing for missing elements', () => {
    const layer = document.createElement('div');
    layer.innerHTML = '<div class="mejiro-turn-current"></div>';
    expect(() => applyTurnFrame(layer, FRAME, 'prev')).not.toThrow();
    expect(() => applyTurnFrame(layer, null, 'prev')).not.toThrow();
    expect(el(layer, '.mejiro-turn-current').style.transform).toBe('');
  });
});
