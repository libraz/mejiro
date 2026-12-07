// @vitest-environment happy-dom

import type { ChapterLayout } from '@libraz/mejiro/book';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { type ResolvedSpreadMode, useSpread } from '../src/useSpread.js';
import { mockLayout, withSetup } from './helpers/fixtures.js';

const unmounts: (() => void)[] = [];

afterEach(() => {
  for (const unmount of unmounts.splice(0)) unmount();
});

function mountSpread(layout: ChapterLayout | null, spreadMode: ResolvedSpreadMode) {
  const onIndexChange = vi.fn();
  const { result, unmount } = withSetup(() =>
    useSpread(layout, { turnDurationMs: 0, enableKeyboard: false, spreadMode, onIndexChange }),
  );
  unmounts.push(unmount);
  return { result, onIndexChange };
}

function spreadReads(layout: ChapterLayout): number {
  return vi.mocked(layout.getSpread).mock.calls.length;
}

describe('useSpread viewAt (Vue)', () => {
  it('returns null without a layout', () => {
    const { result } = mountSpread(null, 'double');
    expect(result.viewAt(0)).toBeNull();
  });

  it('reads the spread at a double-mode index without moving there', async () => {
    const layout = mockLayout(6);
    const { result, onIndexChange } = mountSpread(layout, 'double');
    await nextTick();
    vi.mocked(layout.getSpread).mockClear();

    expect(result.viewAt(2)).toEqual({
      spread: { pageCount: 6, spreadIndex: 2 },
      singleSide: null,
    });
    expect(layout.getSpread).toHaveBeenCalledTimes(1);
    expect(layout.getSpread).toHaveBeenCalledWith(2);
    await nextTick();
    expect(result.index.value).toBe(0);
    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it('reads the page side at a single-mode index', () => {
    const layout = mockLayout(6);
    const { result } = mountSpread(layout, 'single');

    expect(result.viewAt(3)).toEqual({
      spread: { pageCount: 6, spreadIndex: 1 },
      singleSide: 'left',
    });
    expect(result.viewAt(4)).toEqual({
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

    expect(result.viewAt(index)).toBeNull();
    expect(layout.getSpread).not.toHaveBeenCalled();
  });

  it('matches the spread on screen at the current index', async () => {
    const layout = mockLayout(6);
    const { result } = mountSpread(layout, 'single');
    result.goTo(3, { animate: false });
    await nextTick();

    expect(result.viewAt(result.index.value)).toEqual({
      spread: result.spread.value,
      singleSide: result.singleSide.value,
    });
  });

  it.each([
    // mode, direction, layout spreads read for the destination and the flap
    ['single', 'next', 1],
    ['single', 'prev', 1],
    ['double', 'next', 2],
    ['double', 'prev', 2],
  ] as const)(
    'reads %s-mode pages for one %s turn: %i spread(s)',
    async (mode, direction, reads) => {
      const layout = mockLayout(8);
      const { result } = mountSpread(layout, mode);
      result.goTo(1, { animate: false });
      await nextTick();
      vi.mocked(layout.getSpread).mockClear();
      const index = result.index.value;
      const target = direction === 'next' ? index + 1 : index - 1;

      const before = spreadReads(layout);
      result.viewAt(target);
      // A spread is shown with a copy of the lower sheet on the flap.
      if (mode === 'double') result.viewAt(direction === 'next' ? target : index);

      expect(spreadReads(layout) - before).toBe(reads);
    },
  );
});
