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
  type TurnFrame,
  turnDirectionOfDrag,
  turnFrame,
  turnProgressOfDrag,
} from '../../src/render/page-turn.js';
import { resolvePageProgressionDirection, type TurnDirection } from '../../src/ui-types.js';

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
  ] as const)('%s with reducedMotion=%s -> %s', (effect, reducedMotion, expected) => {
    expect(resolveTurnEffect(effect, { reducedMotion })).toBe(expected);
  });

  it('keeps the effect when reducedMotion is omitted', () => {
    expect(resolveTurnEffect('curl')).toBe('curl');
    expect(resolveTurnEffect('slide', {})).toBe('slide');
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
  // Otherwise progress, travel / layerWidth clamped to 0..1, decides at 0.2.
  it.each([
    // Slow releases: progress alone.
    [0, 200, 0, false],
    [38, 200, 0, false],
    [40, 200, 0, true],
    [200, 200, 0.39, true],
    [38, 200, 0.39, false],
    [38, 200, -0.39, false],
    [100, 200, -0.39, true],
    // Flicks decided by direction, whatever the progress.
    [24, 480, 0.4, true],
    [24, 480, 1, true],
    [24, 26, -0.4, false],
    [200, 200, -1, false],
    [-24, 480, -0.4, false],
    [-24, 480, 0.4, true],
    // Too short for a flick: falls back to progress.
    [23, 460, 0.4, false],
    [23.9, 478, 1, false],
    [23, 76, -0.4, true],
    [20, 66, -1, true],
    // Progress outside 0..1 is clamped.
    [300, 200, 0, true],
    [-200, 200, 0, false],
    // A layer with no width has no progress.
    [100, 0, 0, false],
    // Non-finite input cancels.
    [Number.NaN, 200, 0.4, false],
    [24, Number.NaN, 0.4, false],
    [24, 200, Number.NaN, false],
    [Number.POSITIVE_INFINITY, 200, 0.4, false],
    [24, Number.POSITIVE_INFINITY, 0, false],
    [24, 200, Number.POSITIVE_INFINITY, false],
  ])('travel %s over %s velocity %s -> %s', (travel, layerWidth, velocity, expected) => {
    expect(shouldCommitTurn({ travel, layerWidth, velocity })).toBe(expected);
  });
});

/** The offsets of a frame, without its direction. */
type Offsets = Omit<TurnFrame, 'direction'>;

function frame(
  sheetOuterX: number,
  sheetInnerX: number,
  flapOuterX: number,
  flapInnerX: number,
  shadowX: number,
  shade: number,
): Offsets {
  return { sheetOuterX, sheetInnerX, flapOuterX, flapInnerX, shadowX, shade };
}

/** Hand-derived rtl offsets for a page width of 100 at fold progress `q`. */
interface BaseRow {
  q: number;
  frame: Offsets;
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
function mirror(f: Offsets): Offsets {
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
            const offsets = pageProgressionDirection === 'rtl' ? row.frame : mirror(row.frame);
            const actual = turnFrame({
              effect: group.effect,
              direction,
              pageProgressionDirection,
              progress,
              pageWidth: 100,
              layerWidth: group.layerWidth,
            });
            expect(actual).toEqual({ ...offsets, direction });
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
    pageWidth: 100,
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
    ['zero page width', { pageWidth: 0 }],
    ['negative page width', { pageWidth: -100 }],
    ['NaN page width', { pageWidth: Number.NaN }],
    ['infinite page width', { pageWidth: Number.POSITIVE_INFINITY }],
    ['NaN progress', { progress: Number.NaN }],
    ['infinite progress', { progress: Number.POSITIVE_INFINITY }],
    ['NaN layer width', { layerWidth: Number.NaN }],
    ['infinite layer width', { layerWidth: Number.POSITIVE_INFINITY }],
  ])('returns an all-zero frame for %s', (_name, patch) => {
    expect(turnFrame({ ...base, ...patch })).toEqual({
      ...frame(0, 0, 0, 0, 0, 0),
      direction: 'next',
    });
  });

  it('carries the direction of the turn', () => {
    expect(turnFrame({ ...base, direction: 'prev' }).direction).toBe('prev');
    expect(turnFrame({ ...base, direction: 'prev', pageWidth: 0 }).direction).toBe('prev');
  });

  it('clamps progress to 0..1', () => {
    expect(turnFrame({ ...base, progress: -3 })).toEqual(turnFrame({ ...base, progress: 0 }));
    expect(turnFrame({ ...base, progress: 7 })).toEqual(turnFrame({ ...base, progress: 1 }));
  });
});

describe('applyTurnFrame', () => {
  const NEXT: TurnFrame = { ...frame(30, -30, 30, -70, 30, 0.5), direction: 'next' };
  const PREV: TurnFrame = { ...NEXT, direction: 'prev' };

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
    applyTurnFrame(layer, NEXT);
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
    applyTurnFrame(layer, PREV);
    expect(el(layer, '.mejiro-turn-destination').style.transform).toBe('translate3d(30px, 0, 0)');
    expect(el(layer, '.mejiro-turn-destination-inner').style.transform).toBe(
      'translate3d(-30px, 0, 0)',
    );
    expect(el(layer, '.mejiro-turn-current').style.transform).toBe('');
    expect(el(layer, '.mejiro-turn-current-inner').style.transform).toBe('');
  });

  it('removes the inline styles for a null frame', () => {
    const layer = buildLayer();
    applyTurnFrame(layer, NEXT);
    applyTurnFrame(layer, null);
    for (const node of layer.querySelectorAll<HTMLElement>('*')) {
      expect(node.style.transform).toBe('');
      expect(node.style.opacity).toBe('');
    }
  });

  it('does nothing for missing elements', () => {
    const layer = document.createElement('div');
    layer.innerHTML = '<div class="mejiro-turn-current"></div>';
    expect(() => applyTurnFrame(layer, PREV)).not.toThrow();
    expect(() => applyTurnFrame(layer, null)).not.toThrow();
    expect(el(layer, '.mejiro-turn-current').style.transform).toBe('');
  });
});

describe('turnFrame with effects that draw no frame', () => {
  it.each(['fade', 'none'] as const)('returns the zero frame for %s', (effect) => {
    const input = {
      direction: 'next',
      pageProgressionDirection: 'rtl',
      progress: 0.5,
      pageWidth: 300,
      layerWidth: 600,
    } as const;
    expect(turnFrame({ ...input, effect })).toEqual({
      direction: 'next',
      sheetOuterX: 0,
      sheetInnerX: 0,
      flapOuterX: 0,
      flapInnerX: 0,
      shadowX: 0,
      shade: 0,
    });
  });
});
