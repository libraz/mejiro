// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type App, createApp, defineComponent, nextTick, ref } from 'vue';
import { type UseAutoTurnReturn, useAutoTurn } from '../src/useAutoTurn.js';

const apps: App[] = [];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const app of apps.splice(0)) app.unmount();
  vi.useRealTimers();
});

function mountWith(setup: () => UseAutoTurnReturn) {
  let api!: UseAutoTurnReturn;
  const app = createApp(
    defineComponent({
      setup() {
        api = setup();
        return () => null;
      },
    }),
  );
  app.mount(document.createElement('div'));
  apps.push(app);
  return { api, unmount: () => app.unmount() };
}

function tick(ms: number): void {
  vi.advanceTimersByTime(ms);
}

describe('useAutoTurn (Vue)', () => {
  it('calls onTurn on every interval', () => {
    const onTurn = vi.fn();
    const { api } = mountWith(() => useAutoTurn({ intervalSeconds: 5, onTurn }));
    expect(api.running.value).toBe(true);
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
    const { api } = mountWith(() => useAutoTurn({ intervalSeconds, onTurn }));
    expect(api.running.value).toBe(false);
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
    mountWith(() => useAutoTurn({ intervalSeconds, onTurn }));
    tick(ms - 1);
    expect(onTurn).not.toHaveBeenCalled();
    tick(1);
    expect(onTurn).toHaveBeenCalledTimes(1);
  });

  it('does not fire while paused and counts again from the start on release', async () => {
    const onTurn = vi.fn();
    const paused = ref(false);
    const { api } = mountWith(() => useAutoTurn({ intervalSeconds: 10, paused, onTurn }));
    tick(9_000);
    paused.value = true;
    await nextTick();
    expect(api.running.value).toBe(false);
    tick(60_000);
    expect(onTurn).not.toHaveBeenCalled();
    paused.value = false;
    await nextTick();
    expect(api.running.value).toBe(true);
    tick(9_999);
    expect(onTurn).not.toHaveBeenCalled();
    tick(1);
    expect(onTurn).toHaveBeenCalledTimes(1);
  });

  it('stops when the interval turns off and restarts when it returns', async () => {
    const onTurn = vi.fn();
    const seconds = ref<number | null>(5);
    mountWith(() => useAutoTurn({ intervalSeconds: seconds, onTurn }));
    seconds.value = null;
    await nextTick();
    tick(60_000);
    expect(onTurn).not.toHaveBeenCalled();
    seconds.value = 5;
    await nextTick();
    tick(5_000);
    expect(onTurn).toHaveBeenCalledTimes(1);
  });

  it('re-times from the start when the interval changes', async () => {
    const onTurn = vi.fn();
    const seconds = ref<number | null>(10);
    mountWith(() => useAutoTurn({ intervalSeconds: () => seconds.value, onTurn }));
    tick(8_000);
    seconds.value = 5;
    await nextTick();
    tick(4_999);
    expect(onTurn).not.toHaveBeenCalled();
    tick(1);
    expect(onTurn).toHaveBeenCalledTimes(1);
  });

  it('clears its timer on unmount', () => {
    const onTurn = vi.fn();
    const { unmount } = mountWith(() => useAutoTurn({ intervalSeconds: 5, onTurn }));
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    tick(60_000);
    expect(onTurn).not.toHaveBeenCalled();
  });
});
