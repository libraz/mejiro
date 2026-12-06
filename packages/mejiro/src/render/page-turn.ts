import type { PageProgressionDirection, PageTurnEffect } from '../ui-types.js';
import { FLING_MIN_PX, FLING_SPEED } from './gesture.js';

/** Which way a page turn goes: toward the following page or the preceding one. */
export type TurnDirection = 'next' | 'prev';

/** Share of the layer width past which a released drag turns the page. */
export const TURN_COMMIT_PROGRESS = 0.2;
/** Travel in pixels that makes a drag at a boundary a request to move on. */
export const TURN_BOUNDARY_SWIPE_PX = 40;

/** Input of {@link turnProgressOfDrag}. */
export interface TurnDragInput {
  /** Distance in pixels moved along the turn since the drag was recognized; negative against it. */
  travel: number;
  /** Width in pixels of the turn layer. */
  layerWidth: number;
}

/** Input of {@link shouldCommitTurn}. */
export interface TurnReleaseInput {
  /** Drag progress at release, 0..1. */
  progress: number;
  /** Distance in pixels moved along the turn, negative against it. */
  travel: number;
  /** Release velocity in px/ms, positive along the turn. */
  velocity: number;
}

/** Input of {@link turnFrame}. */
export interface TurnFrameInput {
  /** Overlay effect; the other effects draw no frame. */
  effect: 'curl' | 'slide';
  /** Direction of the turn. */
  direction: TurnDirection;
  /** Direction in which pages advance. */
  pageProgressionDirection: PageProgressionDirection;
  /** Drag progress, 0..1. */
  progress: number;
  /** Width in pixels of one page. */
  span: number;
  /** Width in pixels of the turn layer: one page, or two for a spread. */
  layerWidth: number;
}

/** Offsets of the turn layer's moving elements. All X values are in pixels. */
export interface TurnFrame {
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

function zeroFrame(): TurnFrame {
  return { sheetOuterX: 0, sheetInnerX: 0, flapOuterX: 0, flapInnerX: 0, shadowX: 0, shade: 0 };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Resolves the effect to use, dropping overlay effects under reduced motion.
 *
 * @param effect - Requested effect.
 * @param reducedMotion - Whether the reader prefers reduced motion.
 * @returns `'none'` for `curl` and `slide` when `reducedMotion` is set; otherwise `effect`.
 */
export function resolveTurnEffect(effect: PageTurnEffect, reducedMotion: boolean): PageTurnEffect {
  return reducedMotion && (effect === 'curl' || effect === 'slide') ? 'none' : effect;
}

/**
 * Maps a horizontal drag to a turn direction.
 *
 * @param deltaX - Horizontal pointer movement in pixels, positive to the right.
 * @param direction - Direction in which pages advance.
 * @returns For `rtl`, rightward drags are `'next'`; for `ltr`, leftward ones. A zero drag is `'next'`.
 */
export function turnDirectionOfDrag(
  deltaX: number,
  direction: PageProgressionDirection,
): TurnDirection {
  if (direction === 'rtl') return deltaX < 0 ? 'prev' : 'next';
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
  if (!(Number.isFinite(travel) && Number.isFinite(layerWidth)) || layerWidth <= 0) return 0;
  return clamp(travel / layerWidth, 0, 1);
}

/**
 * Decides whether a released drag commits the turn.
 *
 * @param input - Progress, travel and velocity at release.
 * @returns For a flick (speed at least {@link FLING_SPEED} over at least {@link FLING_MIN_PX} of travel), whether
 *   the velocity points along the turn; otherwise whether progress reaches {@link TURN_COMMIT_PROGRESS}.
 *   False for non-finite input.
 */
export function shouldCommitTurn(input: TurnReleaseInput): boolean {
  const { progress, travel, velocity } = input;
  if (!(Number.isFinite(progress) && Number.isFinite(travel) && Number.isFinite(velocity))) {
    return false;
  }
  if (Math.abs(velocity) >= FLING_SPEED && Math.abs(travel) >= FLING_MIN_PX) return velocity > 0;
  return clamp(progress, 0, 1) >= TURN_COMMIT_PROGRESS;
}

/**
 * Computes the element offsets of a page turn at a given progress.
 *
 * With `q` the fold progress (`progress` for `next`, `1 - progress` for `prev`) and `m = q * span`, `curl` places
 * the upper sheet at `m` (inner `-m`), the flap at `m` (inner `m - layerWidth`) and the shadow at `m`; `slide`
 * moves the upper sheet and shadow by `q * layerWidth`. The shade is `4q(1 - q)`. `ltr` mirrors every offset.
 *
 * @param input - Effect, direction and geometry.
 * @returns The frame; all zeros when `span` is not positive or an input is not finite.
 */
export function turnFrame(input: TurnFrameInput): TurnFrame {
  const { effect, direction, pageProgressionDirection, progress, span, layerWidth } = input;
  if (!(Number.isFinite(progress) && Number.isFinite(span) && Number.isFinite(layerWidth))) {
    return zeroFrame();
  }
  if (span <= 0) return zeroFrame();
  const p = clamp(progress, 0, 1);
  const q = direction === 'next' ? p : 1 - p;
  const m = q * span;
  const shade = 4 * q * (1 - q);
  const sign = pageProgressionDirection === 'ltr' ? -1 : 1;
  // `+ 0` folds -0 into 0.
  const x = (value: number): number => sign * value + 0;
  if (effect === 'slide') {
    const slid = x(q * layerWidth);
    return {
      sheetOuterX: slid,
      sheetInnerX: 0,
      flapOuterX: 0,
      flapInnerX: 0,
      shadowX: slid,
      shade,
    };
  }
  return {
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
 * The upper sheet is `.mejiro-turn-current` for `next` and `.mejiro-turn-destination` for `prev`; the lower sheet
 * is never moved. Missing elements are skipped.
 *
 * @param layer - The `.mejiro-turn` element.
 * @param frame - Frame to write, or `null` to remove the inline styles this function writes.
 * @param direction - Direction of the turn, which decides the upper sheet.
 */
export function applyTurnFrame(
  layer: HTMLElement,
  frame: TurnFrame | null,
  direction: TurnDirection,
): void {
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
  const upper = direction === 'next' ? 'current' : 'destination';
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
