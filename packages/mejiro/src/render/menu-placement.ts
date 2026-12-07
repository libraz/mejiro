import type { MenuAnchorRect } from '../ui-types.js';

/** Space between a floating menu and the rectangle it points at, in CSS pixels. */
const MENU_GAP_PX = 8;

/** Offsets of a floating menu in the local coordinates of the element it is placed in. */
export interface MenuPosition {
  /** Distance from the left edge. */
  left: number;
  /** Distance from the top edge. */
  top: number;
}

/** Width and height of a box, in CSS pixels. */
export interface BoxSize {
  /** Width of the box. */
  width: number;
  /** Height of the box. */
  height: number;
}

/** Input of {@link placeMenu}. */
export interface PlaceMenuInput {
  /** Rectangle the menu points at, in the parent's local coordinates. */
  anchor: MenuAnchorRect;
  /** Measured size of the menu. */
  menu: BoxSize;
  /** Size of the element the menu is positioned in; infinite sides are not clamped. */
  parent: BoxSize;
}

function finiteOrZero(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/**
 * Position of a floating menu relative to the element it is placed in: above
 * the anchor when it fits there, otherwise below; centred on the anchor and
 * kept inside the parent.
 *
 * @param input - The anchor rectangle, the menu size and the parent size.
 * @returns The menu's `left` and `top` offsets in the parent's local coordinates; an axis whose result is not
 *   finite is 0.
 */
export function placeMenu(input: PlaceMenuInput): MenuPosition {
  const { anchor, menu, parent } = input;
  const above = anchor.top - MENU_GAP_PX - menu.height;
  const top = above >= 0 ? above : anchor.top + anchor.height + MENU_GAP_PX;
  const left = anchor.left + anchor.width / 2 - menu.width / 2;
  return {
    left: finiteOrZero(Math.max(0, Math.min(left, parent.width - menu.width))),
    top: finiteOrZero(Math.max(0, Math.min(top, parent.height - menu.height))),
  };
}
