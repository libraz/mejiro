// @vitest-environment happy-dom
/** @jsxImportSource react */

import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type UseAutoTurnOptions, useAutoTurn } from '../src/useAutoTurn.js';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function setup(options: UseAutoTurnOptions) {
  return renderHook((props: UseAutoTurnOptions) => useAutoTurn(props), { initialProps: options });
}

function tick(ms: number): void {
  vi.advanceTimersByTime(ms);
}

describe('useAutoTurn (React)', () => {
  it('calls onTurn on every interval', () => {
    const onTurn = vi.fn();
    const { result } = setup({ intervalSeconds: 5, onTurn });
    expect(result.current.running).toBe(true);
    tick(4_999);
    expect(onTurn).not.toHaveBeenCalled();
    tick(1);
    expect(onTurn).toHaveBeenCalledTimes(1);
    tick(10_000);
    expect(onTurn).toHaveBeenCalledTimes(3);
  });

  it.each([
    ['null', null],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['negative', -5],
    ['zero', 0],
    ['below the minimum', 2.9],
  ])('stays off for %s', (_name, intervalSeconds) => {
    const onTurn = vi.fn();
    const { result } = setup({ intervalSeconds, onTurn });
    expect(result.current.running).toBe(false);
    tick(600_000);
    expect(onTurn).not.toHaveBeenCalled();
  });

  it.each([
    [3, 3_000],
    [4.5, 4_500],
    [120, 120_000],
    [500, 120_000],
  ])('runs every %s s as %s ms', (intervalSeconds, ms) => {
    const onTurn = vi.fn();
    setup({ intervalSeconds, onTurn });
    tick(ms - 1);
    expect(onTurn).not.toHaveBeenCalled();
    tick(1);
    expect(onTurn).toHaveBeenCalledTimes(1);
  });

  it('does not fire while paused and counts again from the start on release', () => {
    const onTurn = vi.fn();
    const { result, rerender } = setup({ intervalSeconds: 10, paused: false, onTurn });
    tick(9_000);
    rerender({ intervalSeconds: 10, paused: true, onTurn });
    expect(result.current.running).toBe(false);
    tick(60_000);
    expect(onTurn).not.toHaveBeenCalled();
    rerender({ intervalSeconds: 10, paused: false, onTurn });
    expect(result.current.running).toBe(true);
    tick(9_999);
    expect(onTurn).not.toHaveBeenCalled();
    tick(1);
    expect(onTurn).toHaveBeenCalledTimes(1);
  });

  it('stops when the interval turns off and restarts when it returns', () => {
    const onTurn = vi.fn();
    const { rerender } = setup({ intervalSeconds: 5, onTurn });
    rerender({ intervalSeconds: null, onTurn });
    tick(60_000);
    expect(onTurn).not.toHaveBeenCalled();
    rerender({ intervalSeconds: 5, onTurn });
    tick(5_000);
    expect(onTurn).toHaveBeenCalledTimes(1);
  });

  it('re-times from the start when the interval changes', () => {
    const onTurn = vi.fn();
    const { rerender } = setup({ intervalSeconds: 10, onTurn });
    tick(8_000);
    rerender({ intervalSeconds: 5, onTurn });
    tick(4_999);
    expect(onTurn).not.toHaveBeenCalled();
    tick(1);
    expect(onTurn).toHaveBeenCalledTimes(1);
  });

  it('calls the latest onTurn without restarting the timer', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = setup({ intervalSeconds: 10, onTurn: first });
    tick(6_000);
    rerender({ intervalSeconds: 10, onTurn: second });
    tick(4_000);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('clears its timer on unmount', () => {
    const onTurn = vi.fn();
    const { unmount } = setup({ intervalSeconds: 5, onTurn });
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    tick(60_000);
    expect(onTurn).not.toHaveBeenCalled();
  });
});
