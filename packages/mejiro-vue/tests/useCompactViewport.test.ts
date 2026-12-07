// @vitest-environment happy-dom

import { COMPACT_VIEWPORT_QUERY } from '@libraz/mejiro/render';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp, defineComponent } from 'vue';
import { useCompactViewport } from '../src/index.js';

function mockMatchMedia(matches: boolean) {
  let listener: ((event: MediaQueryListEvent) => void) | null = null;
  const addEventListener = vi.fn((_: string, fn: (event: MediaQueryListEvent) => void) => {
    listener = fn;
  });
  const removeEventListener = vi.fn();
  const matchMedia = vi.fn(() => ({ matches, addEventListener, removeEventListener }));
  vi.stubGlobal('matchMedia', matchMedia);
  window.matchMedia = matchMedia as unknown as typeof window.matchMedia;
  return {
    matchMedia,
    addEventListener,
    removeEventListener,
    fire: (next: boolean) => listener?.({ matches: next } as MediaQueryListEvent),
  };
}

function mountComposable() {
  let result!: ReturnType<typeof useCompactViewport>;
  const app = createApp(
    defineComponent({
      setup() {
        result = useCompactViewport();
        return () => null;
      },
    }),
  );
  app.mount(document.createElement('div'));
  return { result, unmount: () => app.unmount() };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useCompactViewport (Vue)', () => {
  it('starts from the query result and follows its changes', () => {
    const media = mockMatchMedia(true);
    const { result, unmount } = mountComposable();
    expect(media.matchMedia).toHaveBeenCalledWith(COMPACT_VIEWPORT_QUERY);
    expect(result.value).toBe(true);
    media.fire(false);
    expect(result.value).toBe(false);
    media.fire(true);
    expect(result.value).toBe(true);
    unmount();
  });

  it('removes its listener when the scope is disposed', () => {
    const media = mockMatchMedia(false);
    const { result, unmount } = mountComposable();
    expect(result.value).toBe(false);
    expect(media.removeEventListener).not.toHaveBeenCalled();
    unmount();
    expect(media.removeEventListener).toHaveBeenCalledTimes(1);
    expect(media.removeEventListener).toHaveBeenCalledWith(
      'change',
      media.addEventListener.mock.calls[0][1],
    );
  });

  it('is false where matchMedia is absent', () => {
    vi.stubGlobal('matchMedia', undefined);
    (window as { matchMedia?: unknown }).matchMedia = undefined;
    const { result, unmount } = mountComposable();
    expect(result.value).toBe(false);
    unmount();
  });
});
