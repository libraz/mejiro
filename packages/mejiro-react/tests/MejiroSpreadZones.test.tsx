// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { PageHeaderData } from '@libraz/mejiro';
import type { SpreadResult } from '@libraz/mejiro/book';
import type { ResolvedPageFurniture, TapZoneAction } from '@libraz/mejiro/render';
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { enMessages } from '../src/i18n.js';
import { MejiroSpread, type MejiroSpreadProps } from '../src/MejiroSpread.js';
import { pageResult } from './helpers/fixtures.js';

type Direction = 'rtl' | 'ltr';
type Action = TapZoneAction | undefined;
type Call = 'onNext' | 'onPrev' | 'onSurfaceTap';

const spread: SpreadResult = { right: pageResult('右頁'), left: pageResult('左頁'), pageCount: 2 };
const baseProps = { spread, pageWidth: 320, pageHeight: 460, contentHeight: 360 };

function mount(props: Partial<MejiroSpreadProps> = {}) {
  return render(<MejiroSpread {...baseProps} {...props} />);
}

const zoneButtons = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLButtonElement>('.mejiro-reader-nav-zone'));

// Pairwise-covering rows over left x right x center x direction x onSurfaceTap.
const ZONE_ROWS: ReadonlyArray<readonly [Action, Action, Action, Direction, boolean]> = [
  ['next', 'next', 'next', 'rtl', true],
  ['next', 'prev', 'prev', 'rtl', true],
  ['next', 'chrome', 'chrome', 'ltr', true],
  ['next', 'none', 'none', 'rtl', true],
  ['next', undefined, undefined, 'ltr', false],
  ['prev', 'next', 'prev', 'rtl', true],
  ['prev', 'prev', 'chrome', 'ltr', false],
  ['prev', 'chrome', 'none', 'ltr', false],
  ['prev', 'none', undefined, 'rtl', false],
  ['prev', undefined, 'next', 'rtl', true],
  ['chrome', 'next', 'chrome', 'ltr', false],
  ['chrome', 'prev', 'none', 'ltr', true],
  ['chrome', 'chrome', undefined, 'ltr', true],
  ['chrome', 'none', 'next', 'rtl', false],
  ['chrome', undefined, 'prev', 'rtl', true],
  ['none', 'next', 'none', 'rtl', true],
  ['none', 'prev', undefined, 'ltr', true],
  ['none', 'chrome', 'next', 'rtl', true],
  ['none', 'none', 'prev', 'ltr', false],
  ['none', undefined, 'chrome', 'rtl', true],
  [undefined, 'next', undefined, 'rtl', false],
  [undefined, 'prev', 'next', 'ltr', true],
  [undefined, 'chrome', 'prev', 'rtl', true],
  [undefined, 'none', 'chrome', 'ltr', true],
  [undefined, undefined, 'none', 'ltr', false],
];

const LABELS = {
  next: enMessages.nextSpread,
  prev: enMessages.prevSpread,
  chrome: enMessages.toggleChrome,
};

function callOf(action: TapZoneAction, hasSurfaceTap: boolean): Call | null {
  if (action === 'next') return 'onNext';
  if (action === 'prev') return 'onPrev';
  if (action === 'chrome') return hasSurfaceTap ? 'onSurfaceTap' : null;
  return null;
}

/** Expected zones from the rules alone: defaults by direction, buttons right zone first. */
function expectedZones(
  left: Action,
  right: Action,
  center: Action,
  direction: Direction,
  hasSurfaceTap: boolean,
) {
  const rtl = direction === 'rtl';
  const sides = [
    { action: right ?? (rtl ? 'prev' : 'next') },
    { action: left ?? (rtl ? 'next' : 'prev') },
  ] as const;
  const buttons = sides
    .filter((side) => side.action !== 'none' && (side.action !== 'chrome' || hasSurfaceTap))
    .map((side) => ({
      label: LABELS[side.action as 'next' | 'prev' | 'chrome'],
      call: callOf(side.action, hasSurfaceTap),
    }));
  return { buttons, centerCall: callOf(center ?? 'chrome', hasSurfaceTap) };
}

describe('MejiroSpread (React) — tap zones', () => {
  it.each(ZONE_ROWS)(
    'left=%s right=%s center=%s direction=%s onSurfaceTap=%s',
    (left, right, center, direction, hasSurfaceTap) => {
      const expected = expectedZones(left, right, center, direction, hasSurfaceTap);
      const calls: Record<Call, ReturnType<typeof vi.fn>> = {
        onNext: vi.fn(),
        onPrev: vi.fn(),
        onSurfaceTap: vi.fn(),
      };
      const { container } = mount({
        pageProgressionDirection: direction,
        tapZones: { left, right, center },
        onNext: calls.onNext,
        onPrev: calls.onPrev,
        onSurfaceTap: hasSurfaceTap ? calls.onSurfaceTap : undefined,
      });
      const buttons = zoneButtons(container);
      expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual(
        expected.buttons.map((b) => b.label),
      );

      const expectCalled = (only: Call | null) => {
        for (const name of Object.keys(calls) as Call[]) {
          expect(calls[name]).toHaveBeenCalledTimes(name === only ? 1 : 0);
          calls[name].mockClear();
        }
      };

      buttons.forEach((button, i) => {
        fireEvent.click(button);
        expectCalled(expected.buttons[i]?.call ?? null);
      });

      const content = container.querySelector('.mejiro-reader-page-content') as HTMLElement;
      fireEvent.pointerDown(content, { clientX: 100, clientY: 100 });
      fireEvent.pointerUp(content, { clientX: 100, clientY: 100 });
      expectCalled(expected.centerCall);
    },
  );

  it('keeps the default markup when no new prop is given', () => {
    const { container } = mount();
    const buttons = zoneButtons(container);
    expect(buttons.map((b) => b.className)).toEqual([
      'mejiro-reader-nav-zone mejiro-reader-nav-zone--prev',
      'mejiro-reader-nav-zone mejiro-reader-nav-zone--next',
    ]);
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      enMessages.prevSpread,
      enMessages.nextSpread,
    ]);
    expect(buttons.every((b) => !b.hasAttribute('style'))).toBe(true);
    expect(container.querySelector('.mejiro-reader-book')?.hasAttribute('inert')).toBe(false);
    expect(container.querySelector('.mejiro-reader-page-furniture')).toBeNull();
  });

  describe('sideRatio', () => {
    const widthOf = (sideRatio: unknown) => {
      const { container } = mount({ tapZones: { sideRatio: sideRatio as number } });
      const buttons = zoneButtons(container);
      return {
        count: buttons.length,
        width: buttons[0]?.style.getPropertyValue('--mejiro-tap-zone-width'),
      };
    };

    it.each([
      [0.25, 2, '25%'],
      [0.5, 2, '50%'],
      [0.3, 2, '30%'],
      [0, 0, undefined],
      [-0.2, 0, undefined],
      [0.9, 2, '50%'],
      [Number.NaN, 2, '25%'],
      [Number.POSITIVE_INFINITY, 2, '25%'],
      [undefined, 2, '25%'],
      ['0.4', 2, '25%'],
    ])('sideRatio %s draws %s buttons at width %s', (ratio, count, width) => {
      expect(widthOf(ratio)).toEqual({ count, width });
    });
  });

  it('draws no side button for an unknown action string', () => {
    const { container } = mount({
      tapZones: { left: 'bogus' as TapZoneAction, right: 'next' },
    });
    expect(zoneButtons(container).map((b) => b.getAttribute('aria-label'))).toEqual([
      enMessages.nextSpread,
    ]);
  });

  it('marks a zone placed where the default class does not imply', () => {
    const { container } = mount({ pageProgressionDirection: 'ltr' });
    expect(zoneButtons(container).map((b) => b.className)).toEqual([
      'mejiro-reader-nav-zone mejiro-reader-nav-zone--next mejiro-reader-nav-zone--right',
      'mejiro-reader-nav-zone mejiro-reader-nav-zone--prev mejiro-reader-nav-zone--left',
    ]);
  });
});

describe('MejiroSpread (React) — swipe direction', () => {
  it.each([
    ['rtl', 100, 'next'],
    ['rtl', -100, 'prev'],
    ['ltr', 100, 'prev'],
    ['ltr', -100, 'next'],
  ] as const)('%s with dx %i is %s', (direction, dx, expected) => {
    const onSwipe = vi.fn();
    const { container } = mount({ pageProgressionDirection: direction, onSwipe });
    const content = container.querySelector('.mejiro-reader-page-content') as HTMLElement;
    fireEvent.pointerDown(content, { clientX: 200, clientY: 200 });
    fireEvent.pointerUp(content, { clientX: 200 + dx, clientY: 200 });
    expect(onSwipe).toHaveBeenCalledTimes(1);
    expect(onSwipe).toHaveBeenCalledWith(expected);
  });

  it('does not swipe below the distance threshold', () => {
    const onSwipe = vi.fn();
    const { container } = mount({ onSwipe });
    const content = container.querySelector('.mejiro-reader-page-content') as HTMLElement;
    fireEvent.pointerDown(content, { clientX: 200, clientY: 200 });
    fireEvent.pointerUp(content, { clientX: 230, clientY: 200 });
    expect(onSwipe).not.toHaveBeenCalled();
  });
});

describe('MejiroSpread (React) — page furniture', () => {
  const furniture: ResolvedPageFurniture = {
    header: { left: 'Title', right: '3' },
    footer: { left: '', right: '42%' },
  };
  const header: PageHeaderData = { title: 'Running', pageNumber: 9 };

  it('draws furniture lines in place of the default running head', () => {
    const { container } = mount({ rightFurniture: furniture, rightHeader: header });
    const right = container.querySelector('.mejiro-reader-page--right') as HTMLElement;
    const head = right.querySelector('.mejiro-reader-page-furniture--header') as HTMLElement;
    expect(head.className).toBe(
      'mejiro-reader-page-furniture mejiro-reader-page-furniture--header',
    );
    expect(head.querySelector('.mejiro-reader-page-furniture-left')?.textContent).toBe('Title');
    expect(head.querySelector('.mejiro-reader-page-furniture-right')?.textContent).toBe('3');
    const foot = right.querySelector('.mejiro-reader-page-furniture--footer') as HTMLElement;
    expect(foot.querySelector('.mejiro-reader-page-furniture-left')?.textContent).toBe('');
    expect(foot.querySelector('.mejiro-reader-page-furniture-right')?.textContent).toBe('42%');
    expect(right.querySelector('.mejiro-reader-page-header')).toBeNull();
    expect(right.querySelector('.mejiro-reader-page-rule')).toBeNull();
    // The other page, given no furniture, keeps its default head.
    const left = container.querySelector('.mejiro-reader-page--left') as HTMLElement;
    expect(left.querySelector('.mejiro-reader-page-header')).not.toBeNull();
    expect(left.querySelector('.mejiro-reader-page-furniture')).toBeNull();
  });

  it('keeps the default head for a null header and still draws the footer', () => {
    const { container } = mount({
      leftFurniture: { header: null, footer: { left: 'a', right: 'b' } },
      leftHeader: header,
    });
    const left = container.querySelector('.mejiro-reader-page--left') as HTMLElement;
    expect(left.querySelector('.mejiro-reader-page-header-title')?.textContent).toBe('Running');
    expect(left.querySelector('.mejiro-reader-page-furniture--header')).toBeNull();
    expect(left.querySelector('.mejiro-reader-page-furniture--footer')).not.toBeNull();
  });

  it('lets renderPageHeader win over the furniture header but not the footer', () => {
    const { container } = mount({
      rightFurniture: furniture,
      renderPageHeader: (side) => <div className="custom-head">{side}</div>,
    });
    const right = container.querySelector('.mejiro-reader-page--right') as HTMLElement;
    expect(right.querySelector('.custom-head')?.textContent).toBe('right');
    expect(right.querySelector('.mejiro-reader-page-furniture--header')).toBeNull();
    expect(right.querySelector('.mejiro-reader-page-furniture--footer')).not.toBeNull();
  });
});

describe('MejiroSpread (React) — interactive', () => {
  it('draws no zones, ignores gestures and selection, and hides the root', () => {
    const onSwipe = vi.fn();
    const onSurfaceTap = vi.fn();
    const onSelectionChange = vi.fn();
    const { container } = mount({
      interactive: false,
      onSwipe,
      onSurfaceTap,
      onSelectionChange,
      anchorAtCoord: () => ({ paragraphIndex: 0, charIndex: 0 }),
    });
    const root = container.querySelector('.mejiro-reader-book') as HTMLElement;
    expect(root.getAttribute('aria-hidden')).toBe('true');
    expect(root.hasAttribute('inert')).toBe(true);
    expect(zoneButtons(container)).toHaveLength(0);

    const content = container.querySelector('.mejiro-reader-page-content') as HTMLElement;
    fireEvent.pointerDown(content, { clientX: 200, clientY: 200 });
    fireEvent.pointerUp(content, { clientX: 100, clientY: 200 });
    fireEvent.pointerDown(content, { clientX: 200, clientY: 200 });
    fireEvent.pointerUp(content, { clientX: 200, clientY: 200 });
    expect(onSwipe).not.toHaveBeenCalled();
    expect(onSurfaceTap).not.toHaveBeenCalled();
    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  it('is interactive by default', () => {
    const { container } = mount();
    const root = container.querySelector('.mejiro-reader-book') as HTMLElement;
    expect(root.hasAttribute('aria-hidden')).toBe(false);
    expect(zoneButtons(container)).toHaveLength(2);
  });
});
