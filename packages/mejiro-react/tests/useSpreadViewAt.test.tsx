// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { ChapterLayout } from '@libraz/mejiro/book';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { type ResolvedSpreadMode, useSpread } from '../src/useSpread.js';
import { mockLayout } from './helpers/fixtures.js';

function mountSpread(layout: ChapterLayout | null, spreadMode: ResolvedSpreadMode) {
  const onIndexChange = vi.fn();
  const hook = renderHook(() =>
    useSpread(layout, { turnDurationMs: 0, enableKeyboard: false, spreadMode, onIndexChange }),
  );
  return { ...hook, onIndexChange };
}

function spreadReads(layout: ChapterLayout): number {
  return vi.mocked(layout.getSpread).mock.calls.length;
}

describe('useSpread viewAt (React)', () => {
  it('returns null without a layout', () => {
    const { result } = mountSpread(null, 'double');
    expect(result.current.viewAt(0)).toBeNull();
  });

  it('reads the spread at a double-mode index without moving there', () => {
    const layout = mockLayout(6);
    const { result, onIndexChange } = mountSpread(layout, 'double');
    vi.mocked(layout.getSpread).mockClear();

    expect(result.current.viewAt(2)).toEqual({
      spread: { pageCount: 6, spreadIndex: 2 },
      singleSide: null,
    });
    expect(layout.getSpread).toHaveBeenCalledTimes(1);
    expect(layout.getSpread).toHaveBeenCalledWith(2);
    expect(result.current.index).toBe(0);
    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it('reads the page side at a single-mode index', () => {
    const layout = mockLayout(6);
    const { result } = mountSpread(layout, 'single');

    expect(result.current.viewAt(3)).toEqual({
      spread: { pageCount: 6, spreadIndex: 1 },
      singleSide: 'left',
    });
    expect(result.current.viewAt(4)).toEqual({
      spread: { pageCount: 6, spreadIndex: 2 },
      singleSide: 'right',
    });
  });

  it.each([
    ['double', -1],
    ['double', 3],
    ['single', 6],
    ['single', 1.5],
    ['single', Number.NaN],
  ] as const)('returns null in %s mode for index %s, reading nothing', (mode, index) => {
    const layout = mockLayout(6);
    const { result } = mountSpread(layout, mode);
    vi.mocked(layout.getSpread).mockClear();

    expect(result.current.viewAt(index)).toBeNull();
    expect(layout.getSpread).not.toHaveBeenCalled();
  });

  it('matches the spread on screen at the current index', () => {
    const layout = mockLayout(6);
    const { result } = mountSpread(layout, 'single');
    act(() => result.current.goTo(3, { animate: false }));

    expect(result.current.viewAt(result.current.index)).toEqual({
      spread: result.current.spread,
      singleSide: result.current.singleSide,
    });
  });

  it.each([
    // mode, direction, layout spreads read for the destination and the flap
    ['single', 'next', 1],
    ['single', 'prev', 1],
    ['double', 'next', 2],
    ['double', 'prev', 2],
  ] as const)('reads %s-mode pages for one %s turn: %i spread(s)', (mode, direction, reads) => {
    const layout = mockLayout(8);
    const { result } = mountSpread(layout, mode);
    act(() => result.current.goTo(1, { animate: false }));
    vi.mocked(layout.getSpread).mockClear();
    const index = result.current.index;
    const target = direction === 'next' ? index + 1 : index - 1;

    const before = spreadReads(layout);
    result.current.viewAt(target);
    // A spread is shown with a copy of the lower sheet on the flap.
    if (mode === 'double') result.current.viewAt(direction === 'next' ? target : index);

    expect(spreadReads(layout) - before).toBe(reads);
  });
});
