import type { MenuAnchorRect } from '@libraz/mejiro';
import {
  type ComponentPropsWithoutRef,
  type CSSProperties,
  forwardRef,
  type ReactNode,
} from 'react';
import { joinClass } from './joinClass.js';
import type { SelectionRect } from './MejiroSpread.js';

const LIVE_SELECTION = 'live';
/** Selector of the rectangles of the selection being made. */
export const LIVE_SELECTION_SELECTOR = `[data-mejiro-selection="${LIVE_SELECTION}"]`;

/** Union of the client rectangles of `elements`, relative to `frame`; a zero rectangle at its origin when empty. */
export function unionRect(elements: Iterable<Element>, frame: DOMRect): MenuAnchorRect {
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const el of elements) {
    const r = el.getBoundingClientRect();
    left = Math.min(left, r.left);
    top = Math.min(top, r.top);
    right = Math.max(right, r.right);
    bottom = Math.max(bottom, r.bottom);
  }
  if (left > right) return { left: 0, top: 0, width: 0, height: 0 };
  return {
    left: left - frame.left,
    top: top - frame.top,
    width: right - left,
    height: bottom - top,
  };
}

/** Props for {@link MejiroSelectionLayer}; other `div` attributes go to the root element. */
export interface MejiroSelectionLayerProps extends ComponentPropsWithoutRef<'div'> {
  /**
   * Spread-local rectangles to highlight. Compute these via
   * {@link ChapterLayout.selectionRects} and pass the full array; the layer
   * picks the entries matching {@link MejiroSelectionLayerProps.side}.
   *
   * A rectangle may carry its own `color`, which becomes that rectangle's
   * fill. Entries without one take the fill from the shipped stylesheet
   * (`.mejiro-selection-rect`, themeable via `--mejiro-selection-bg`).
   * A rectangle marked `live` gets `data-mejiro-selection="live"`.
   */
  rects: readonly SelectionRect[];
  /** Which page-side this layer is rendered into. */
  side: 'right' | 'left';
  /** Optional class added to the outer wrapper. */
  className?: string;
  /** Optional inline style merged onto the outer wrapper. */
  style?: CSSProperties;
  /** Optional class for each rectangle (defaults to `mejiro-selection-rect`). */
  rectClassName?: string;
  /** Optional inline style for each rectangle. Takes precedence over `color`. */
  rectStyle?: CSSProperties;
}

/**
 * Renders a selection-highlight overlay inside a page-content container.
 *
 * Use as a child of `.mejiro-reader-page-clip` (or any element that shares the
 * page's content coordinate frame). The layer is pointer-transparent so it
 * does not interfere with selection drag on the page below.
 */
export const MejiroSelectionLayer = forwardRef<HTMLDivElement, MejiroSelectionLayerProps>(
  function MejiroSelectionLayer(
    { rects, side, className, style, rectClassName, rectStyle, ...rest },
    ref,
  ): ReactNode {
    const wrapperClass = joinClass('mejiro-selection-layer', className);
    const rectClass = rectClassName ?? 'mejiro-selection-rect';
    return (
      <div
        {...rest}
        ref={ref}
        className={wrapperClass}
        style={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          ...style,
        }}
      >
        {rects.map((r, i) => {
          if (r.side !== side) return null;
          const posStyle: CSSProperties =
            side === 'right' ? { left: r.x, top: r.y } : { right: -(r.x + r.width), top: r.y };
          return (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: selection rects have no stable identity
              key={i}
              className={rectClass}
              data-mejiro-selection={r.live ? LIVE_SELECTION : undefined}
              style={{
                position: 'absolute',
                width: r.width,
                height: r.height,
                ...posStyle,
                ...(r.color != null ? { backgroundColor: r.color } : null),
                ...rectStyle,
              }}
            />
          );
        })}
      </div>
    );
  },
);
