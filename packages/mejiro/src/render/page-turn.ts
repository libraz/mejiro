import type { PageProgressionDirection, PageTurnEffect, TurnDirection } from '../ui-types.js';
import { FLING_MIN_PX, FLING_SPEED } from './gesture.js';

/** Share of the layer width past which a released drag turns the page. */
export const TURN_COMMIT_PROGRESS = 0.2;
/** Travel in pixels that makes a drag at a boundary a request to move on. */
export const TURN_BOUNDARY_SWIPE_PX = 40;

/**
 * Input of {@link turnProgressOfDrag}.
 *
 * Movement along the turn is positive: +x when `turnDirectionOfDrag(1, pageProgressionDirection)` equals the
 * turn's `direction`, otherwise -x.
 */
export interface TurnDragInput {
  /** Distance in pixels moved along the turn since the drag was recognized; negative against it. */
  travel: number;
  /** Width in pixels of the turn layer. */
  layerWidth: number;
}

/**
 * Input of {@link shouldCommitTurn}.
 *
 * Movement along the turn is positive: +x when `turnDirectionOfDrag(1, pageProgressionDirection)` equals the
 * turn's `direction`, otherwise -x.
 */
export interface TurnReleaseInput extends TurnDragInput {
  /** Release velocity in px/ms, positive along the turn. */
  velocity: number;
}

/** Options of {@link resolveTurnEffect}. */
export interface ResolveTurnEffectOptions {
  /** Whether the reader prefers reduced motion. @defaultValue false */
  reducedMotion?: boolean;
}

/** Input of {@link turnFrame}. */
export interface TurnFrameInput {
  /** Overlay effect; `fade` and `none` draw no frame, so their frame is all zeros. */
  effect: PageTurnEffect;
  /** Direction of the turn. */
  direction: TurnDirection;
  /** Direction in which pages advance. */
  pageProgressionDirection: PageProgressionDirection;
  /** Drag progress; clamped to 0..1. */
  progress: number;
  /** Width in pixels of one page. */
  pageWidth: number;
  /** Width in pixels of the turn layer: one page, or two for a spread. */
  layerWidth: number;
}

/** Offsets of the turn layer's moving elements. All X values are in pixels. */
export interface TurnFrame {
  /** Direction of the turn, which decides the upper sheet. */
  readonly direction: TurnDirection;
  /** Translation of the upper sheet's outer element. */
  sheetOuterX: number;
  /** Translation of the upper sheet's inner element. */
  sheetInnerX: number;
  /** Translation of the flap's outer element. */
  flapOuterX: number;
  /** Translation of the flap's inner element. */
  flapInnerX: number;
  /** Translation of the shadow element. */
  shadowX: number;
  /** Shadow opacity, 0..1. */
  shade: number;
}

function zeroFrame(direction: TurnDirection): TurnFrame {
  return {
    direction,
    sheetOuterX: 0,
    sheetInnerX: 0,
    flapOuterX: 0,
    flapInnerX: 0,
    shadowX: 0,
    shade: 0,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Resolves the effect to use, dropping overlay effects under reduced motion.
 *
 * @param effect - Requested effect.
 * @param options - Reduced-motion preference.
 * @returns `'none'` for `curl` and `slide` when `reducedMotion` is set; otherwise `effect`.
 */
export function resolveTurnEffect(
  effect: PageTurnEffect,
  options: ResolveTurnEffectOptions = {},
): PageTurnEffect {
  return options.reducedMotion === true && (effect === 'curl' || effect === 'slide')
    ? 'none'
    : effect;
}

/**
 * Maps a horizontal drag to a turn direction.
 *
 * @param deltaX - Horizontal pointer movement in pixels, positive to the right.
 * @param pageProgressionDirection - Direction in which pages advance.
 * @returns For `rtl`, rightward drags are `'next'`; for `ltr`, leftward ones. A zero or non-finite drag is `'next'`.
 */
export function turnDirectionOfDrag(
  deltaX: number,
  pageProgressionDirection: PageProgressionDirection,
): TurnDirection {
  if (pageProgressionDirection === 'rtl') return deltaX < 0 ? 'prev' : 'next';
  return deltaX > 0 ? 'prev' : 'next';
}

/**
 * Converts drag travel to turn progress.
 *
 * @param input - Travel along the turn and the layer width.
 * @returns `travel / layerWidth` clamped to 0..1; 0 when the layer width is not positive or an input is not finite.
 */
export function turnProgressOfDrag(input: TurnDragInput): number {
  const { travel, layerWidth } = input;
  if (!(Number.isFinite(travel) && Number.isFinite(layerWidth))) return 0;
  return progressOf(travel, layerWidth);
}

function progressOf(travel: number, layerWidth: number): number {
  return layerWidth <= 0 ? 0 : clamp(travel / layerWidth, 0, 1);
}

/**
 * Decides whether a released drag commits the turn.
 *
 * @param input - Travel, layer width and velocity at release.
 * @returns For a flick (speed at least {@link FLING_SPEED} over at least {@link FLING_MIN_PX} of travel), whether
 *   the velocity points along the turn; otherwise whether {@link turnProgressOfDrag} reaches
 *   {@link TURN_COMMIT_PROGRESS}. False for non-finite input.
 */
export function shouldCommitTurn(input: TurnReleaseInput): boolean {
  const { travel, layerWidth, velocity } = input;
  if (!(Number.isFinite(travel) && Number.isFinite(layerWidth) && Number.isFinite(velocity))) {
    return false;
  }
  if (Math.abs(velocity) >= FLING_SPEED && Math.abs(travel) >= FLING_MIN_PX) return velocity > 0;
  return progressOf(travel, layerWidth) >= TURN_COMMIT_PROGRESS;
}

/**
 * Computes the element offsets of a page turn at a given progress.
 *
 * With `q` the fold progress (`progress` for `next`, `1 - progress` for `prev`) and `m = q * pageWidth`, `curl` places
 * the upper sheet at `m` (inner `-m`), the flap at `m` (inner `m - layerWidth`) and the shadow at `m`; `slide`
 * moves the upper sheet and shadow by `q * layerWidth`. The shade is `4q(1 - q)`. `ltr` mirrors every offset.
 *
 * @param input - Effect, direction and geometry.
 * @returns The frame for `direction`; all offsets zero for `fade` and `none`, when `pageWidth` is not positive, or when an input is not finite.
 */
export function turnFrame(input: TurnFrameInput): TurnFrame {
  const { effect, direction, pageProgressionDirection, progress, pageWidth, layerWidth } = input;
  if (
    (effect !== 'curl' && effect !== 'slide') ||
    !(Number.isFinite(progress) && Number.isFinite(pageWidth) && Number.isFinite(layerWidth)) ||
    pageWidth <= 0
  ) {
    return zeroFrame(direction);
  }
  const p = clamp(progress, 0, 1);
  const q = direction === 'next' ? p : 1 - p;
  const m = q * pageWidth;
  const shade = 4 * q * (1 - q);
  const sign = pageProgressionDirection === 'ltr' ? -1 : 1;
  // `+ 0` folds -0 into 0.
  const x = (value: number): number => sign * value + 0;
  if (effect === 'slide') {
    const slid = x(q * layerWidth);
    return {
      direction,
      sheetOuterX: slid,
      sheetInnerX: 0,
      flapOuterX: 0,
      flapInnerX: 0,
      shadowX: slid,
      shade,
    };
  }
  return {
    direction,
    sheetOuterX: x(m),
    sheetInnerX: x(-m),
    flapOuterX: x(m),
    flapInnerX: x(m - layerWidth),
    shadowX: x(m),
    shade,
  };
}

function translate(x: number): string {
  return `translate3d(${x}px, 0, 0)`;
}

function move(element: HTMLElement | null, x: number): void {
  if (element) element.style.transform = translate(x);
}

function clear(element: HTMLElement | null): void {
  if (!element) return;
  element.style.transform = '';
  element.style.opacity = '';
}

/**
 * Writes a frame to a turn layer's elements as inline `transform` and `opacity`.
 *
 * The upper sheet is `.mejiro-turn-current` for a `next` frame and `.mejiro-turn-destination` for a `prev` one;
 * the lower sheet is never moved. Missing elements are skipped.
 *
 * @param layer - The `.mejiro-turn` element.
 * @param frame - Frame to write, or `null` to remove the inline styles this function writes.
 */
export function applyTurnFrame(layer: HTMLElement, frame: TurnFrame | null): void {
  const find = (selector: string): HTMLElement | null => layer.querySelector<HTMLElement>(selector);
  const names = ['current', 'destination'] as const;
  if (frame === null) {
    for (const name of names) {
      clear(find(`.mejiro-turn-${name}`));
      clear(find(`.mejiro-turn-${name}-inner`));
    }
    clear(find('.mejiro-turn-flap'));
    clear(find('.mejiro-turn-flap-inner'));
    clear(find('.mejiro-turn-shadow'));
    return;
  }
  const upper = frame.direction === 'next' ? 'current' : 'destination';
  move(find(`.mejiro-turn-${upper}`), frame.sheetOuterX);
  move(find(`.mejiro-turn-${upper}-inner`), frame.sheetInnerX);
  move(find('.mejiro-turn-flap'), frame.flapOuterX);
  move(find('.mejiro-turn-flap-inner'), frame.flapInnerX);
  const shadow = find('.mejiro-turn-shadow');
  if (shadow) {
    shadow.style.transform = translate(frame.shadowX);
    shadow.style.opacity = String(frame.shade);
  }
}
