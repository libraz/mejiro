import { describe, expect, it } from 'vitest';
import {
  type MejiroTapZones,
  type ResolvedTapZones,
  resolveTapZones,
  tapZoneAt,
} from '../../src/render/tap-zones.js';

describe('resolveTapZones defaults', () => {
  it.each([
    ['rtl', { sideRatio: 0.25, left: 'next', right: 'prev', center: 'chrome' }],
    ['ltr', { sideRatio: 0.25, left: 'prev', right: 'next', center: 'chrome' }],
  ] as const)('applies the %s defaults to undefined and {}', (direction, expected) => {
    expect(resolveTapZones(undefined, direction)).toEqual(expected);
    expect(resolveTapZones({}, direction)).toEqual(expected);
  });

  it('keeps each given action and defaults the others', () => {
    expect(resolveTapZones({ left: 'none' }, 'rtl')).toEqual({
      sideRatio: 0.25,
      left: 'none',
      right: 'prev',
      center: 'chrome',
    });
    expect(resolveTapZones({ right: 'chrome', center: 'next' }, 'ltr')).toEqual({
      sideRatio: 0.25,
      left: 'prev',
      right: 'chrome',
      center: 'next',
    });
  });

  it('accepts every action in every zone', () => {
    for (const action of ['next', 'prev', 'chrome', 'none'] as const) {
      expect(resolveTapZones({ left: action, right: action, center: action }, 'rtl')).toEqual({
        sideRatio: 0.25,
        left: action,
        right: action,
        center: action,
      });
    }
  });

  it('treats an unknown or mistyped action as none', () => {
    const zones = { left: 'bogus', right: 7, center: '次' } as unknown as MejiroTapZones;
    expect(resolveTapZones(zones, 'rtl')).toMatchObject({
      left: 'none',
      right: 'none',
      center: 'none',
    });
  });

  it('falls back to the default for a null action', () => {
    const zones = { left: null } as unknown as MejiroTapZones;
    expect(resolveTapZones(zones, 'rtl').left).toBe('next');
  });
});

describe('resolveTapZones sideRatio', () => {
  it.each([
    [0, 0],
    [0.5, 0.5],
    [0.1, 0.1],
    [0.333, 0.333],
    [-0.1, 0],
    [Number.NEGATIVE_INFINITY, 0.25],
    [0.6, 0.5],
    [1, 0.5],
    [Number.NaN, 0.25],
    [Number.POSITIVE_INFINITY, 0.25],
  ])('%s -> %s', (sideRatio, expected) => {
    expect(resolveTapZones({ sideRatio }, 'rtl').sideRatio).toBe(expected);
  });

  it('uses the default for a non-number', () => {
    const zones = { sideRatio: '0.3' } as unknown as MejiroTapZones;
    expect(resolveTapZones(zones, 'rtl').sideRatio).toBe(0.25);
    expect(resolveTapZones({ sideRatio: undefined }, 'rtl').sideRatio).toBe(0.25);
  });
});

describe('tapZoneAt', () => {
  const zones: ResolvedTapZones = {
    sideRatio: 0.25,
    left: 'next',
    right: 'prev',
    center: 'chrome',
  };

  it.each([
    [0, 'next'],
    [0.1, 'next'],
    [0.2499, 'next'],
    [0.25, 'chrome'],
    [0.5, 'chrome'],
    [0.75, 'chrome'],
    [0.7501, 'prev'],
    [1, 'prev'],
    [Number.NaN, 'chrome'],
    [Number.POSITIVE_INFINITY, 'chrome'],
    [Number.NEGATIVE_INFINITY, 'chrome'],
  ])('x=%s -> %s', (x, expected) => {
    expect(tapZoneAt(x, zones)).toBe(expected);
  });

  it('gives the middle to the center at the widest side ratio', () => {
    const wide = { ...zones, sideRatio: 0.5 };
    expect(tapZoneAt(0.49, wide)).toBe('next');
    expect(tapZoneAt(0.5, wide)).toBe('chrome');
    expect(tapZoneAt(0.51, wide)).toBe('prev');
  });

  it('has no side zone at ratio 0 for positions on the surface', () => {
    const none = { ...zones, sideRatio: 0 };
    expect(tapZoneAt(0, none)).toBe('chrome');
    expect(tapZoneAt(0.5, none)).toBe('chrome');
    expect(tapZoneAt(1, none)).toBe('chrome');
  });

  it('resolves taps through the defaults for both directions', () => {
    const rtl = resolveTapZones(undefined, 'rtl');
    const ltr = resolveTapZones(undefined, 'ltr');
    expect([tapZoneAt(0.1, rtl), tapZoneAt(0.5, rtl), tapZoneAt(0.9, rtl)]).toEqual([
      'next',
      'chrome',
      'prev',
    ]);
    expect([tapZoneAt(0.1, ltr), tapZoneAt(0.5, ltr), tapZoneAt(0.9, ltr)]).toEqual([
      'prev',
      'chrome',
      'next',
    ]);
  });
});
