import {
  type PageProgressionDirection,
  TAP_ZONE_SIDE_RATIO_MAX,
  type TurnDirection,
} from '../ui-types.js';

/** What a tap on a zone does: turn forward, turn back, toggle the reader chrome, or nothing. */
export type TapZoneAction = TurnDirection | 'chrome' | 'none';

/** Tap zone settings supplied by the host; absent fields take their defaults. */
export interface MejiroTapZones {
  /** Width of each side zone as a fraction of the page surface, clamped to 0..{@link TAP_ZONE_SIDE_RATIO_MAX} (0.5). @defaultValue 0.25 */
  sideRatio?: number;
  /** Action of the left zone. @defaultValue 'next' for `rtl`, 'prev' for `ltr` */
  left?: TapZoneAction;
  /** Action of the right zone. @defaultValue 'prev' for `rtl`, 'next' for `ltr` */
  right?: TapZoneAction;
  /** Action of the middle zone. @defaultValue 'chrome' */
  center?: TapZoneAction;
}

/** {@link MejiroTapZones} with every default applied. */
export interface ResolvedTapZones {
  /** Width of each side zone as a fraction of the page surface, 0..{@link TAP_ZONE_SIDE_RATIO_MAX} (0.5). */
  sideRatio: number;
  /** Action of the left zone. */
  left: TapZoneAction;
  /** Action of the right zone. */
  right: TapZoneAction;
  /** Action of the middle zone. */
  center: TapZoneAction;
}

const DEFAULT_SIDE_RATIO = 0.25;

function resolveAction(value: unknown, fallback: TapZoneAction): TapZoneAction {
  if (value === undefined || value === null) return fallback;
  return value === 'next' || value === 'prev' || value === 'chrome' ? value : 'none';
}

/**
 * Applies defaults and clamping to tap zone settings.
 *
 * @param zones - Host settings, if any.
 * @param pageProgressionDirection - Direction in which pages advance; decides the default side actions.
 * @returns Resolved zones. A non-finite or non-numeric `sideRatio` becomes 0.25; an action other than the four
 *   known values becomes `'none'`.
 */
export function resolveTapZones(
  zones: MejiroTapZones | undefined,
  pageProgressionDirection: PageProgressionDirection,
): ResolvedTapZones {
  const ratio = zones?.sideRatio;
  const sideRatio =
    typeof ratio === 'number' && Number.isFinite(ratio)
      ? Math.min(TAP_ZONE_SIDE_RATIO_MAX, Math.max(0, ratio))
      : DEFAULT_SIDE_RATIO;
  const rtl = pageProgressionDirection !== 'ltr';
  return {
    sideRatio,
    left: resolveAction(zones?.left, rtl ? 'next' : 'prev'),
    right: resolveAction(zones?.right, rtl ? 'prev' : 'next'),
    center: resolveAction(zones?.center, 'chrome'),
  };
}

/**
 * Finds the action under a horizontal position.
 *
 * @param xRatio - Position across the page surface: 0 at the left edge, 1 at the right.
 * @param zones - Resolved zones.
 * @returns The left zone's action below `sideRatio`, the right zone's above `1 - sideRatio`, otherwise the
 *   center's. A non-finite position is in the center.
 */
export function tapZoneAt(xRatio: number, zones: ResolvedTapZones): TapZoneAction {
  if (!Number.isFinite(xRatio)) return zones.center;
  if (xRatio < zones.sideRatio) return zones.left;
  if (xRatio > 1 - zones.sideRatio) return zones.right;
  return zones.center;
}
