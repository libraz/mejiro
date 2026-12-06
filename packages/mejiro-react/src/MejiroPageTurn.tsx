import type { PageProgressionDirection, PageTurnEffect } from '@libraz/mejiro';
import type { ComponentPropsWithoutRef, CSSProperties, ReactNode, RefObject } from 'react';
import type { PageTurnState } from './usePageTurn.js';

/** Props for {@link MejiroPageTurn}; other `div` attributes, the turn handlers among them, go to the root. */
export interface MejiroPageTurnProps extends ComponentPropsWithoutRef<'div'> {
  /** Turn effect, already resolved for reduced motion. */
  effect: PageTurnEffect;
  /** Turn in flight, as `usePageTurn` reports it; `null` while idle. */
  turn: PageTurnState | null;
  /** Direction in which pages advance; decides the flap's edge. @defaultValue 'rtl' */
  pageProgressionDirection?: PageProgressionDirection;
  /** Width of one page in pixels; the width of the flap's window. */
  span: number;
  /** Receives the root element; pass `usePageTurn().layerRef`. */
  layerRef?: RefObject<HTMLDivElement | null>;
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
 * the layers frame by frame.
 */
export function MejiroPageTurn({
  effect,
  turn,
  pageProgressionDirection = 'rtl',
  span,
  layerRef,
  destination,
  flap,
  children,
  className,
  ...rest
}: MejiroPageTurnProps): ReactNode {
  const turning = turn !== null;
  const flapStyle: CSSProperties =
    pageProgressionDirection === 'ltr'
      ? { width: span, left: 'auto', right: '0px' }
      : { width: span, left: '0px', right: 'auto' };
  return (
    <div
      {...rest}
      ref={layerRef}
      className={className ? `mejiro-turn ${className}` : 'mejiro-turn'}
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
}
