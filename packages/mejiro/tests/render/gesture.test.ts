import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AXIS_SLOP_PX,
  createLongPress,
  createVelocityTracker,
  FLING_MIN_PX,
  FLING_SPEED,
  HORIZONTAL_BIAS,
  isSpringSettled,
  LONG_PRESS_MS,
  lockAxis,
  SETTLE_OMEGA,
  SETTLE_REST_PX,
  SETTLE_TIMEOUT_MS,
  springOffset,
  VELOCITY_WINDOW_MS,
} from '../../src/render/gesture.js';

const SIZE = 800;

describe('constants', () => {
  it('pins the tuned values', () => {
    expect(AXIS_SLOP_PX).toBe(8);
    expect(HORIZONTAL_BIAS).toBe(1.2);
    expect(FLING_SPEED).toBe(0.4);
    expect(FLING_MIN_PX).toBe(24);
    expect(SETTLE_OMEGA).toBe(0.026);
    expect(SETTLE_REST_PX).toBe(0.5);
    expect(SETTLE_TIMEOUT_MS).toBe(1000);
    expect(VELOCITY_WINDOW_MS).toBe(100);
    expect(LONG_PRESS_MS).toBe(500);
  });
});

describe('lockAxis', () => {
  it('is undecided inside the slop', () => {
    expect(lockAxis(AXIS_SLOP_PX - 1, -(AXIS_SLOP_PX - 1))).toBeNull();
    expect(lockAxis(0, 0)).toBeNull();
  });

  it('decides at the slop itself', () => {
    expect(lockAxis(AXIS_SLOP_PX, 0)).toBe('x');
    expect(lockAxis(0, -AXIS_SLOP_PX)).toBe('y');
  });

  it('locks to the axis the press runs along', () => {
    expect(lockAxis(2, -20)).toBe('y');
    expect(lockAxis(-20, 2)).toBe('x');
  });

  it('takes a diagonal as vertical until it is clearly sideways', () => {
    expect(lockAxis(20, 20)).toBe('y');
    expect(lockAxis(20 * HORIZONTAL_BIAS, 20)).toBe('y');
    expect(lockAxis(20 * HORIZONTAL_BIAS + 1, 20)).toBe('x');
  });

  it.each([
    [Number.NaN, 20],
    [20, Number.NaN],
    [Number.POSITIVE_INFINITY, 0],
    [0, Number.NEGATIVE_INFINITY],
  ])('is null for non-finite input (%s, %s)', (dx, dy) => {
    expect(lockAxis(dx, dy)).toBeNull();
  });
});

describe('springOffset', () => {
  it('starts where it was let go', () => {
    expect(springOffset({ offset: SIZE, velocity: 2, elapsedMs: 0 })).toBe(SIZE);
    expect(springOffset({ offset: SIZE, velocity: 2, elapsedMs: -10 })).toBe(SIZE);
  });

  it('comes to the target in time', () => {
    expect(
      Math.abs(springOffset({ offset: SIZE, velocity: 0, elapsedMs: SETTLE_TIMEOUT_MS })),
    ).toBeLessThan(0.001);
    expect(
      Math.abs(springOffset({ offset: -SIZE, velocity: -5, elapsedMs: SETTLE_TIMEOUT_MS })),
    ).toBeLessThan(0.001);
  });

  it('never crosses the target, however fast it starts', () => {
    for (const x0 of [10, -10, SIZE, -SIZE]) {
      for (const v0 of [0, 1, -1, 5, -5]) {
        for (let t = 0; t <= SETTLE_TIMEOUT_MS; t += 4) {
          expect(
            springOffset({ offset: x0, velocity: v0, elapsedMs: t }) * Math.sign(x0),
          ).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it('moves away first when it starts away from the target, then comes back', () => {
    expect(springOffset({ offset: 10, velocity: 5, elapsedMs: 16 })).toBeGreaterThan(10);
    expect(springOffset({ offset: -10, velocity: -5, elapsedMs: 16 })).toBeLessThan(-10);
    expect(
      Math.abs(springOffset({ offset: 10, velocity: 5, elapsedMs: SETTLE_TIMEOUT_MS })),
    ).toBeLessThan(0.5);
  });

  it.each([
    [Number.NaN, 0, 10],
    [100, Number.NaN, 10],
    [100, 0, Number.NaN],
    [Number.POSITIVE_INFINITY, 0, 10],
    [100, Number.NEGATIVE_INFINITY, 10],
    [100, 0, Number.POSITIVE_INFINITY],
  ])('is 0 for non-finite input (%s, %s, %s)', (x0, v0, t) => {
    expect(springOffset({ offset: x0, velocity: v0, elapsedMs: t })).toBe(0);
  });
});

describe('isSpringSettled', () => {
  it('is at rest in time', () => {
    expect(isSpringSettled({ offset: SIZE, velocity: 0, elapsedMs: 450 })).toBe(true);
    expect(isSpringSettled({ offset: -SIZE, velocity: 5, elapsedMs: SETTLE_TIMEOUT_MS })).toBe(
      true,
    );
  });

  it('is not at rest while it moves', () => {
    expect(isSpringSettled({ offset: SIZE, velocity: 0, elapsedMs: 0 })).toBe(false);
    expect(isSpringSettled({ offset: SIZE, velocity: 0, elapsedMs: 300 })).toBe(false);
  });

  it('is not at rest at the instant a start away from the target passes it', () => {
    expect(Math.abs(springOffset({ offset: 0, velocity: 1, elapsedMs: 0 }))).toBeLessThan(0.5);
    expect(isSpringSettled({ offset: 0, velocity: 1, elapsedMs: 0 })).toBe(false);
  });

  it.each([
    [Number.NaN, 0, 0],
    [100, Number.NaN, 0],
    [100, 0, Number.NaN],
    [100, 0, Number.POSITIVE_INFINITY],
  ])('is true for non-finite input (%s, %s, %s)', (x0, v0, t) => {
    expect(isSpringSettled({ offset: x0, velocity: v0, elapsedMs: t })).toBe(true);
  });
});

describe('createVelocityTracker', () => {
  it('measures between the first and last samples in the window', () => {
    const tracker = createVelocityTracker();
    tracker.add(0, 0);
    tracker.add(30, 40);
    tracker.add(100, 50);
    expect(tracker.velocity(100)).toBe(0.5);
  });

  it('drops samples older than the window', () => {
    const tracker = createVelocityTracker();
    tracker.add(0, 0);
    tracker.add(100, 10);
    tracker.add(150, 60);
    expect(tracker.velocity(150)).toBe(1);
  });

  it('is 0 with one sample or none', () => {
    const tracker = createVelocityTracker();
    expect(tracker.velocity(0)).toBe(0);
    tracker.add(0, 10);
    expect(tracker.velocity(0)).toBe(0);
  });

  it('is 0 once the pointer has rested for the whole window', () => {
    const tracker = createVelocityTracker();
    tracker.add(0, 0);
    tracker.add(16, 30);
    expect(tracker.velocity(16 + VELOCITY_WINDOW_MS + 1)).toBe(0);
  });

  it('is 0 when the samples share a time', () => {
    const tracker = createVelocityTracker();
    tracker.add(10, 0);
    tracker.add(10, 20);
    expect(tracker.velocity(10)).toBe(0);
  });

  it('keeps the direction of the window when only the last step turns back', () => {
    const tracker = createVelocityTracker();
    tracker.add(0, 0);
    tracker.add(16, -20);
    tracker.add(32, -40);
    tracker.add(48, -60);
    tracker.add(64, -80);
    tracker.add(80, -78);
    expect(tracker.velocity(80)).toBeCloseTo(-78 / 80);
  });

  it('forgets every sample on reset', () => {
    const tracker = createVelocityTracker();
    tracker.add(0, 0);
    tracker.add(20, 40);
    tracker.reset();
    tracker.add(30, 40);
    expect(tracker.velocity(30)).toBe(0);
  });

  it('ignores non-finite samples and a non-finite now', () => {
    const tracker = createVelocityTracker();
    tracker.add(0, 0);
    tracker.add(Number.NaN, 10);
    tracker.add(10, Number.POSITIVE_INFINITY);
    tracker.add(20, 10);
    expect(tracker.velocity(20)).toBe(0.5);
    expect(tracker.velocity(Number.NaN)).toBe(0);
    expect(tracker.velocity(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('createLongPress', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('fires after the hold and swallows the click that ends it', () => {
    const fire = vi.fn();
    const press = createLongPress(fire);
    press.down(10, 10);
    vi.advanceTimersByTime(LONG_PRESS_MS - 1);
    expect(fire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fire).toHaveBeenCalledTimes(1);
    press.end();
    expect(press.takeClick()).toBe(true);
    expect(press.takeClick()).toBe(false);
  });

  it('treats a tap as a click', () => {
    const fire = vi.fn();
    const press = createLongPress(fire);
    press.down(0, 0);
    vi.advanceTimersByTime(200);
    press.end();
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fire).not.toHaveBeenCalled();
    expect(press.takeClick()).toBe(false);
  });

  it('cancels the hold at the axis slop, not before', () => {
    const fire = vi.fn();
    const press = createLongPress(fire);
    press.down(0, 0);
    press.move(0, AXIS_SLOP_PX - 0.5);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fire).toHaveBeenCalledTimes(1);

    press.end();
    press.down(0, 0);
    press.move(0, AXIS_SLOP_PX);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fire).toHaveBeenCalledTimes(1);
  });

  it('measures the slop as a straight-line distance', () => {
    const fire = vi.fn();
    const press = createLongPress(fire);
    press.down(0, 0);
    // 5.6 on each axis is 7.92 apart: inside.
    press.move(5.6, 5.6);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fire).toHaveBeenCalledTimes(1);

    press.end();
    press.down(0, 0);
    // 5.7 on each axis is 8.06 apart: outside.
    press.move(5.7, 5.7);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fire).toHaveBeenCalledTimes(1);
  });

  it('does not fire again for a contextmenu after the hold fired', () => {
    const fire = vi.fn();
    const press = createLongPress(fire);
    press.down(0, 0);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(press.menu()).toBe(false);
    expect(fire).toHaveBeenCalledTimes(1);
  });

  it('fires once for a contextmenu before the hold and stops the timer', () => {
    const fire = vi.fn();
    const press = createLongPress(fire);
    press.down(0, 0);
    vi.advanceTimersByTime(300);
    expect(press.menu()).toBe(true);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fire).toHaveBeenCalledTimes(1);
    press.end();
    expect(press.takeClick()).toBe(true);
  });

  it('fires for a contextmenu with no press and leaves the next click alone', () => {
    const fire = vi.fn();
    const press = createLongPress(fire);
    expect(press.menu()).toBe(true);
    expect(fire).toHaveBeenCalledTimes(1);
    expect(press.takeClick()).toBe(false);
  });

  it('stops a pending hold on dispose', () => {
    const fire = vi.fn();
    const press = createLongPress(fire);
    press.down(0, 0);
    press.dispose();
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fire).not.toHaveBeenCalled();
  });

  it('stays ended after dispose, however often it is called', () => {
    const fire = vi.fn();
    const press = createLongPress(fire);
    press.down(0, 0);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fire).toHaveBeenCalledTimes(1);
    press.dispose();
    press.dispose();
    expect(press.takeClick()).toBe(false);
    press.down(0, 0);
    press.move(1, 1);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(press.menu()).toBe(false);
    press.end();
    expect(press.takeClick()).toBe(false);
    expect(fire).toHaveBeenCalledTimes(1);
  });

  it('does not arm the hold for a non-finite press position', () => {
    const fire = vi.fn();
    const press = createLongPress(fire);
    press.down(Number.NaN, 0);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fire).not.toHaveBeenCalled();
    press.down(0, Number.POSITIVE_INFINITY);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fire).not.toHaveBeenCalled();
  });

  it('cancels the hold on a move to a non-finite position', () => {
    const fire = vi.fn();
    const press = createLongPress(fire);
    press.down(0, 0);
    press.move(Number.NaN, 0);
    vi.advanceTimersByTime(LONG_PRESS_MS);
    expect(fire).not.toHaveBeenCalled();
  });
});
