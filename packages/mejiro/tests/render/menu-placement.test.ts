import { describe, expect, it } from 'vitest';
import { placeMenu } from '../../src/render/menu-placement.js';

const parent = { width: 300, height: 400 };
const menu = { width: 100, height: 40 };

describe('placeMenu', () => {
  it('puts the menu above the anchor, centred on it, with an 8px gap', () => {
    const anchor = { left: 100, top: 200, width: 20, height: 60 };
    expect(placeMenu({ anchor, menu, parent })).toEqual({ left: 60, top: 152 });
  });

  it('puts the menu below the anchor when it does not fit above', () => {
    const anchor = { left: 100, top: 30, width: 20, height: 60 };
    expect(placeMenu({ anchor, menu, parent })).toEqual({ left: 60, top: 98 });
  });

  it('fits above when the gap leaves exactly no room to spare', () => {
    const anchor = { left: 100, top: 48, width: 20, height: 60 };
    expect(placeMenu({ anchor, menu, parent }).top).toBe(0);
  });

  it('keeps the menu inside the left and right edges of the parent', () => {
    expect(
      placeMenu({ anchor: { left: 0, top: 200, width: 10, height: 10 }, menu, parent }).left,
    ).toBe(0);
    expect(
      placeMenu({ anchor: { left: 290, top: 200, width: 10, height: 10 }, menu, parent }).left,
    ).toBe(200);
  });

  it('keeps a menu placed below inside the bottom edge of the parent', () => {
    const anchor = { left: 100, top: 10, width: 20, height: 380 };
    expect(placeMenu({ anchor, menu, parent }).top).toBe(360);
  });

  it('does not clamp against an unbounded parent', () => {
    const unbounded = { width: Number.POSITIVE_INFINITY, height: Number.POSITIVE_INFINITY };
    const anchor = { left: 1000, top: 2000, width: 20, height: 20 };
    expect(placeMenu({ anchor, menu, parent: unbounded })).toEqual({ left: 960, top: 1952 });
  });

  it('pins a menu larger than the parent to the top left', () => {
    const anchor = { left: 100, top: 200, width: 20, height: 20 };
    expect(placeMenu({ anchor, menu: { width: 500, height: 600 }, parent })).toEqual({
      left: 0,
      top: 0,
    });
  });

  it('puts an axis whose result is not finite at 0', () => {
    const anchor = { left: 100, top: 200, width: 20, height: 60 };
    expect(placeMenu({ anchor: { ...anchor, left: Number.NaN }, menu, parent })).toEqual({
      left: 0,
      top: 152,
    });
    expect(placeMenu({ anchor: { ...anchor, top: Number.NaN }, menu, parent })).toEqual({
      left: 60,
      top: 0,
    });
    expect(placeMenu({ anchor, menu: { width: Number.NaN, height: 40 }, parent }).left).toBe(0);
  });
});
