// @vitest-environment happy-dom
/** @jsxImportSource react */

import { COMPACT_VIEWPORT_QUERY } from '@libraz/mejiro/render';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useCompactViewport } from '../src/index.js';

function stubMatchMedia(initial: boolean) {
  const listeners = new Set<() => void>();
  const query = { matches: initial } as MediaQueryList & { matches: boolean };
  query.addEventListener = ((_type: string, listener: () => void) => {
    listeners.add(listener);
  }) as MediaQueryList['addEventListener'];
  query.removeEventListener = ((_type: string, listener: () => void) => {
    listeners.delete(listener);
  }) as MediaQueryList['removeEventListener'];
  const matchMedia = vi.fn(() => query);
  vi.stubGlobal('matchMedia', matchMedia);
  window.matchMedia = matchMedia as unknown as typeof window.matchMedia;
  return {
    matchMedia,
    listeners,
    change(matches: boolean) {
      query.matches = matches;
      for (const listener of [...listeners]) listener();
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useCompactViewport (React)', () => {
  it('starts with whether the compact query matches', () => {
    const media = stubMatchMedia(true);
    const { result } = renderHook(() => useCompactViewport());
    expect(result.current).toBe(true);
    expect(media.matchMedia).toHaveBeenCalledWith(COMPACT_VIEWPORT_QUERY);
  });

  it('follows the query as the viewport changes', () => {
    const media = stubMatchMedia(false);
    const { result } = renderHook(() => useCompactViewport());
    expect(result.current).toBe(false);
    act(() => media.change(true));
    expect(result.current).toBe(true);
    act(() => media.change(false));
    expect(result.current).toBe(false);
  });

  it('removes its listener on unmount', () => {
    const media = stubMatchMedia(false);
    const { unmount } = renderHook(() => useCompactViewport());
    expect(media.listeners.size).toBe(1);
    unmount();
    expect(media.listeners.size).toBe(0);
  });
});
