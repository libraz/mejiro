/** A press moves this far before its axis is decided, in CSS pixels. */
export const AXIS_SLOP_PX = 8;
/** A drag is sideways only when it runs this many times farther across than along. */
export const HORIZONTAL_BIAS = 1.2;
/** A flick this fast turns the page whatever the distance, in CSS pixels per millisecond. */
export const FLING_SPEED = 0.4;
/** Shortest drag a flick may turn the page from, in CSS pixels. */
export const FLING_MIN_PX = 24;
/** Natural frequency of the critically damped settle, in 1/ms. */
export const SETTLE_OMEGA = 0.026;
/** A settle this close to its target has come to rest, in CSS pixels. */
export const SETTLE_REST_PX = 0.5;
/** Longest a settle runs before it is placed on its target, in milliseconds. */
export const SETTLE_TIMEOUT_MS = 1000;
/** Span of the most recent samples a speed is measured over, in milliseconds. */
export const VELOCITY_WINDOW_MS = 100;
/** Hold time that turns a press into a long press, in milliseconds. */
export const LONG_PRESS_MS = 500;

/** One frame at 60 Hz, in milliseconds. */
const FRAME_MS = 16;

/** Axis of a gesture: horizontal or vertical. */
export type GestureAxis = 'x' | 'y';

/**
 * Decides which axis a press that moved (dx, dy) from its start runs along.
 *
 * @param dx - Horizontal movement in CSS pixels.
 * @param dy - Vertical movement in CSS pixels.
 * @returns `null` while inside {@link AXIS_SLOP_PX} or for non-finite input; `'x'` when the move runs
 *   {@link HORIZONTAL_BIAS} times farther across than along; otherwise `'y'`.
 */
export function lockAxis(dx: number, dy: number): GestureAxis | null {
  if (!(Number.isFinite(dx) && Number.isFinite(dy))) return null;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (Math.max(ax, ay) < AXIS_SLOP_PX) return null;
  return ax > ay * HORIZONTAL_BIAS ? 'x' : 'y';
}

/** Input of {@link springOffset} and {@link isSpringSettled}. */
export interface SpringInput {
  /** Initial distance from the target in CSS pixels. */
  offset: number;
  /** Initial velocity in CSS pixels per millisecond, positive in the direction of positive `offset`. */
  velocity: number;
  /** Elapsed time in milliseconds; negative values count as 0. */
  elapsedMs: number;
}

function isFiniteSpring(input: SpringInput): boolean {
  return (
    Number.isFinite(input.offset) &&
    Number.isFinite(input.velocity) &&
    Number.isFinite(input.elapsedMs)
  );
}

/**
 * Displacement from the target `elapsedMs` into a critically damped settle.
 *
 * A start toward the target is capped so the motion never crosses it.
 *
 * @param input - Initial offset, initial velocity and elapsed time.
 * @returns The remaining displacement in CSS pixels; 0 for non-finite input.
 */
export function springOffset(input: SpringInput): number {
  if (!isFiniteSpring(input)) return 0;
  const { offset: x0, velocity: v0 } = input;
  const s = Math.max(0, input.elapsedMs);
  const cap = -SETTLE_OMEGA * x0;
  const v = x0 > 0 ? Math.max(v0, cap) : x0 < 0 ? Math.min(v0, cap) : v0;
  return (x0 + (v + SETTLE_OMEGA * x0) * s) * Math.exp(-SETTLE_OMEGA * s);
}

/**
 * Tells whether the settle of {@link springOffset} is at rest at `elapsedMs` and stays there a frame later.
 *
 * @param input - Initial offset, initial velocity and elapsed time.
 * @returns True when the offset is under {@link SETTLE_REST_PX} now and 16 ms later; true for non-finite input.
 */
export function isSpringSettled(input: SpringInput): boolean {
  if (!isFiniteSpring(input)) return true;
  return (
    Math.abs(springOffset(input)) < SETTLE_REST_PX &&
    Math.abs(springOffset({ ...input, elapsedMs: input.elapsedMs + FRAME_MS })) < SETTLE_REST_PX
  );
}

/** Speed of a pointer along one axis, from timed samples of its coordinate. */
export interface VelocityTracker {
  /**
   * Records a sample. A non-finite value is ignored.
   *
   * @param at - Time of the sample in milliseconds.
   * @param coord - Coordinate at that time.
   */
  add(at: number, coord: number): void;
  /**
   * Measures the speed over the window ending at `now`.
   *
   * @param now - End of the window in milliseconds.
   * @returns Speed in CSS pixels per millisecond, positive as the coordinate grows; 0 with fewer than two samples
   *   in the window, no time between them, or a non-finite `now`.
   */
  velocity(now: number): number;
  /** Drops every sample. */
  reset(): void;
}

/**
 * Creates a tracker that measures speed between the first and last samples of the recent window.
 *
 * @returns A new, empty tracker.
 */
export function createVelocityTracker(): VelocityTracker {
  let samples: { at: number; coord: number }[] = [];
  return {
    add(at, coord) {
      if (!(Number.isFinite(at) && Number.isFinite(coord))) return;
      samples = samples.filter((s) => s.at >= at - VELOCITY_WINDOW_MS);
      samples.push({ at, coord });
    },
    velocity(now) {
      if (!Number.isFinite(now)) return 0;
      const recent = samples.filter((s) => s.at >= now - VELOCITY_WINDOW_MS);
      if (recent.length < 2) return 0;
      const first = recent[0];
      const last = recent[recent.length - 1];
      const dt = last.at - first.at;
      return dt === 0 ? 0 : (last.coord - first.coord) / dt;
    },
    reset() {
      samples = [];
    },
  };
}

/** Tells a long press from a tap; a `contextmenu` stands in for the hold. */
export interface LongPress {
  /**
   * Starts the hold for a primary pointer press; a non-finite coordinate does not arm it.
   *
   * @param x - Horizontal position in CSS pixels.
   * @param y - Vertical position in CSS pixels.
   */
  down(x: number, y: number): void;
  /**
   * Cancels the hold once the pointer has moved {@link AXIS_SLOP_PX} or more from where it went down, or to a
   * non-finite position.
   *
   * @param x - Horizontal position in CSS pixels.
   * @param y - Vertical position in CSS pixels.
   */
  move(x: number, y: number): void;
  /** Ends the press; a hold not yet over is dropped. */
  end(): void;
  /**
   * Handles a `contextmenu` as the hold.
   *
   * @returns True when it fired now; false when this press had already fired.
   */
  menu(): boolean;
  /**
   * Tells whether the click that follows belongs to a fired press and must be ignored.
   *
   * @returns True once for a fired press, then false.
   */
  takeClick(): boolean;
  /**
   * Ends the detector for good. Afterwards every method does nothing, `menu()` and `takeClick()` return false,
   * and `onFire` is never called. Idempotent.
   */
  dispose(): void;
}

/**
 * Creates a long-press detector.
 *
 * @param onFire - Called when a press has been held for {@link LONG_PRESS_MS} or a `contextmenu` stands in for it.
 * @returns A detector for one pointer at a time.
 */
export function createLongPress(onFire: () => void): LongPress {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pressing = false;
  let fired = false;
  let disposed = false;
  let x0 = 0;
  let y0 = 0;

  function stop(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  return {
    down(x, y) {
      if (disposed) return;
      stop();
      pressing = true;
      fired = false;
      if (!(Number.isFinite(x) && Number.isFinite(y))) return;
      x0 = x;
      y0 = y;
      timer = setTimeout(() => {
        timer = null;
        fired = true;
        onFire();
      }, LONG_PRESS_MS);
    },
    move(x, y) {
      if (disposed) return;
      if (timer === null) return;
      const travel = Math.hypot(x - x0, y - y0);
      if (!(travel < AXIS_SLOP_PX)) stop();
    },
    end() {
      if (disposed) return;
      stop();
      pressing = false;
    },
    menu() {
      if (disposed) return false;
      stop();
      if (pressing && fired) return false;
      // Only a press in progress has a click of its own to swallow.
      fired = pressing;
      onFire();
      return true;
    },
    takeClick() {
      if (disposed) return false;
      const swallow = fired;
      fired = false;
      return swallow;
    },
    dispose() {
      disposed = true;
      stop();
      pressing = false;
      fired = false;
    },
  };
}
