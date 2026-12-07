import type { PageProgressionDirection, PageTurnEffect } from '@libraz/mejiro';
import {
  type ComponentPropsWithoutRef,
  type CSSProperties,
  forwardRef,
  type ReactNode,
  useCallback,
} from 'react';
import { joinClass } from './joinClass.js';
import type { PageTurnState } from './usePageTurn.js';

/** Props for {@link MejiroPageTurn}; other `div` attributes, the turn handlers among them, go to the root. */
export interface MejiroPageTurnProps extends ComponentPropsWithoutRef<'div'> {
  /**
   * Turn effect, used as given: pass it through `resolveTurnEffect` from `@libraz/mejiro/render` to honour
   * reduced motion, e.g. `resolveTurnEffect(effect, { reducedMotion })`.
   */
  effect: PageTurnEffect;
  /** Turn in flight, as `usePageTurn` reports it; `null` or absent while idle. @defaultValue null */
  turn?: PageTurnState | null;
  /** Direction in which pages advance; decides the flap's edge. @defaultValue 'rtl' */
  pageProgressionDirection?: PageProgressionDirection;
  /** Width of one page in pixels; the width of the flap's window. */
  pageWidth: number;
  /**
   * Receives the root element, the same one a forwarded `ref` gets; `usePageTurn().layerProps` supplies it.
   */
  layerRef?: (element: HTMLElement | null) => void;
  /** Page the turn lands on, drawn only while a turn is in flight. */
  destination?: ReactNode;
  /** Face of the turning sheet for `curl`; a plain paper face when absent. */
  flap?: ReactNode;
  /** The live current spread. It keeps its parent whatever the effect or turn. */
  children: ReactNode;
}

/**
 * Turn layer that stacks the destination page, the live current spread, the
 * curl flap and its shadow. The root is always rendered, so the live spread is
 * never remounted when the effect changes or a turn starts; the other layers
 * exist only while a turn is in flight. Pair it with `usePageTurn`, which moves
 * the layers frame by frame: `<MejiroPageTurn {...pageTurn.layerProps}>`.
 */
export const MejiroPageTurn = forwardRef<HTMLDivElement, MejiroPageTurnProps>(
  function MejiroPageTurn(
    {
      effect,
      turn = null,
      pageProgressionDirection = 'rtl',
      pageWidth,
      layerRef,
      destination,
      flap,
      children,
      className,
      ...rest
    },
    ref,
  ): ReactNode {
    // The root goes to both the forwarded ref and `layerRef`.
    const setRoot = useCallback(
      (element: HTMLDivElement | null) => {
        layerRef?.(element);
        if (typeof ref === 'function') ref(element);
        else if (ref) ref.current = element;
      },
      [layerRef, ref],
    );
    const turning = turn !== null;
    const flapStyle: CSSProperties =
      pageProgressionDirection === 'ltr'
        ? { width: pageWidth, left: 'auto', right: '0px' }
        : { width: pageWidth, left: '0px', right: 'auto' };
    return (
      <div
        {...rest}
        ref={setRoot}
        className={joinClass('mejiro-turn', className)}
        data-mejiro-turn-effect={effect}
        data-mejiro-turn-phase={turn?.phase ?? 'idle'}
        data-mejiro-turn-direction={turn?.direction}
        data-mejiro-turn-progression={pageProgressionDirection}
      >
        {turning && (
          <div className="mejiro-turn-destination" aria-hidden inert>
            <div className="mejiro-turn-destination-inner">{destination}</div>
          </div>
        )}
        <div className="mejiro-turn-current">
          <div className="mejiro-turn-current-inner">{children}</div>
        </div>
        {turning && effect === 'curl' && (
          <div className="mejiro-turn-flap" aria-hidden inert style={flapStyle}>
            <div className="mejiro-turn-flap-inner">{flap}</div>
          </div>
        )}
        {turning && <div className="mejiro-turn-shadow" aria-hidden />}
      </div>
    );
  },
);
