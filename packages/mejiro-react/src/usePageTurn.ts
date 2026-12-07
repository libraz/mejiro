import type { PageProgressionDirection, PageTurnEffect } from '@libraz/mejiro';
import { isPrimaryPointerPress } from '@libraz/mejiro/browser';
import {
  applyTurnFrame,
  createVelocityTracker,
  isSpringSettled,
  lockAxis,
  SETTLE_TIMEOUT_MS,
  shouldCommitTurn,
  springOffset,
  TURN_BOUNDARY_SWIPE_PX,
  type TurnDirection,
  turnDirectionOfDrag,
  turnFrame,
  turnProgressOfDrag,
} from '@libraz/mejiro/render';
import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { OVERLAY_SELECTOR } from './MejiroImagePlaceholder.js';

/** Options for {@link usePageTurn}. */
export interface UsePageTurnOptions {
  /**
   * Turn effect, used as given: pass it through `resolveTurnEffect` from `@libraz/mejiro/render` to honour
   * reduced motion, e.g. `resolveTurnEffect(effect, { reducedMotion })`. `none` and `fade` turn at once,
   * without a drag.
   */
  effect: PageTurnEffect;
  /** Direction in which pages advance. @defaultValue 'rtl' */
  pageProgressionDirection?: PageProgressionDirection;
  /** Width of one page in pixels. */
  pageWidth: number;
  /** Whether a turn in `direction` has a page to land on. */
  canTurn: (direction: TurnDirection) => boolean;
  /** Called when a turn commits; the host moves its index without animating. */
  onTurn: (direction: TurnDirection) => void;
  /** Called for a request toward a direction {@link UsePageTurnOptions.canTurn} refuses. */
  onBoundary?: (direction: TurnDirection) => void;
  /** Called once when a turn starts. */
  onTurnStart?: (direction: TurnDirection) => void;
  /** Called once when a turn lands, with whether it committed. */
  onTurnEnd?: (direction: TurnDirection, committed: boolean) => void;
  /** While this returns false, a horizontal drag is not taken as a turn. */
  canStartDrag?: () => boolean;
}

/** A page turn in flight. */
export interface PageTurnState {
  /** Direction of the turn. */
  direction: TurnDirection;
  /** `dragging` while the pointer holds the page; `settling` while it moves on its own. */
  phase: 'dragging' | 'settling';
}

/** Pointer and click handlers to spread on the turn layer's root. */
export interface PageTurnHandlers {
  /** Starts tracking a press. */
  onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => void;
  /** Decides the axis of a press, then follows the drag. */
  onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => void;
  /** Releases a drag, committing or cancelling the turn. */
  onPointerUp: (e: ReactPointerEvent<HTMLDivElement>) => void;
  /** Cancels a drag. */
  onPointerCancel: (e: ReactPointerEvent<HTMLDivElement>) => void;
  /** Cancels a drag whose pointer capture was lost. */
  onLostPointerCapture: (e: ReactPointerEvent<HTMLDivElement>) => void;
  /** Swallows the click that follows a drag. */
  onClickCapture: (e: ReactMouseEvent<HTMLDivElement>) => void;
}

/** Props {@link usePageTurn} hands to `MejiroPageTurn`: the layer's handlers, geometry, turn state and ref. */
export interface PageTurnLayerProps extends PageTurnHandlers {
  /** The effect given to the hook. */
  effect: PageTurnEffect;
  /** The page width given to the hook. */
  pageWidth: number;
  /** The progression given to the hook, `'rtl'` when it was omitted. */
  pageProgressionDirection: PageProgressionDirection;
  /** Turn in flight, or `null` while idle. */
  turn: PageTurnState | null;
  /** Receives the layer's root element; the same function across renders. */
  layerRef: (element: HTMLElement | null) => void;
}

/** Return value of {@link usePageTurn}. */
export interface UsePageTurnReturn {
  /** Turn in flight, or `null` while idle. Changes only when the phase does. */
  turn: PageTurnState | null;
  /** Props to spread on `MejiroPageTurn`: `<MejiroPageTurn {...pageTurn.layerProps} destination={d}>`. */
  layerProps: PageTurnLayerProps;
  /**
   * Turns one page in `direction`, animated for `curl` and `slide`. A turn in
   * flight lands first; a refused direction calls `onBoundary` instead.
   */
  start: (direction: TurnDirection) => void;
  /**
   * Ends the turn in flight at once without committing it: the layer shows the current page again, `turn`
   * becomes `null` and `onTurnEnd(direction, false)` is called. During the frame after `onTurn`, when the turn
   * has already committed, it does nothing and `onTurnEnd(direction, true)` follows as usual.
   */
  cancel: () => void;
}

/** The parts of a pointer event the turn reads. */
interface TurnPointer {
  pointerId: number;
  pointerType: string;
  button: number;
  clientX: number;
  clientY: number;
  target: EventTarget | null;
  currentTarget: EventTarget | null;
}

/** The parts of a click event the turn reads. */
interface TurnClick {
  preventDefault(): void;
  stopPropagation(): void;
}

/** What the turn controller reads from and reports to its host. */
interface TurnHost {
  options(): UsePageTurnOptions;
  layer(): HTMLElement | null;
  setTurn(turn: PageTurnState | null): void;
}

type Press =
  | { kind: 'pending'; pointerId: number; x: number; y: number }
  | { kind: 'ignored'; pointerId: number }
  | { kind: 'boundary'; pointerId: number; x: number; direction: TurnDirection }
  | { kind: 'dragging'; pointerId: number; originX: number; target: Element };

interface Flight {
  direction: TurnDirection;
  effect: 'curl' | 'slide';
  pageProgressionDirection: PageProgressionDirection;
  pageWidth: number;
  layer: HTMLElement | null;
  layerWidth: number;
  progress: number;
  phase: 'dragging' | 'settling' | 'landing';
  committed: boolean;
  frame: number | null;
}

interface TurnController {
  start(direction: TurnDirection): void;
  abort(): void;
  cancel(): void;
  down(e: TurnPointer): void;
  move(e: TurnPointer): void;
  up(e: TurnPointer): void;
  lose(e: TurnPointer): void;
  click(e: TurnClick): void;
}

function isOverlayEffect(effect: PageTurnEffect): effect is 'curl' | 'slide' {
  return effect === 'curl' || effect === 'slide';
}

/** +1 when a turn in `direction` moves the pointer rightward, else -1. */
function screenSign(direction: TurnDirection, progression: PageProgressionDirection): number {
  return (direction === 'next') === (progression === 'rtl') ? 1 : -1;
}

function release(target: Element, pointerId: number): void {
  if (target.hasPointerCapture?.(pointerId)) target.releasePointerCapture(pointerId);
}

function createTurnController(host: TurnHost): TurnController {
  let press: Press | null = null;
  let flight: Flight | null = null;
  let suppressClick = false;
  const tracker = createVelocityTracker();

  const progressionOf = (o: UsePageTurnOptions): PageProgressionDirection =>
    o.pageProgressionDirection ?? 'rtl';

  function draw(f: Flight): void {
    if (!f.layer) return;
    const frame = turnFrame({
      effect: f.effect,
      direction: f.direction,
      pageProgressionDirection: f.pageProgressionDirection,
      progress: f.progress,
      pageWidth: f.pageWidth,
      layerWidth: f.layerWidth,
    });
    applyTurnFrame(f.layer, frame);
  }

  function stopFrames(f: Flight): void {
    if (f.frame !== null) cancelAnimationFrame(f.frame);
    f.frame = null;
    if (f.layer) applyTurnFrame(f.layer, null);
  }

  function releasePress(): void {
    const p = press;
    if (p?.kind !== 'dragging') return;
    press = { kind: 'ignored', pointerId: p.pointerId };
    suppressClick = true;
    release(p.target, p.pointerId);
  }

  function begin(direction: TurnDirection, phase: 'dragging' | 'settling'): Flight {
    const o = host.options();
    const layer = host.layer();
    const f: Flight = {
      direction,
      effect: o.effect as 'curl' | 'slide',
      pageProgressionDirection: progressionOf(o),
      pageWidth: o.pageWidth,
      layer,
      layerWidth: layer?.clientWidth ?? 0,
      progress: 0,
      phase,
      committed: false,
      frame: null,
    };
    flight = f;
    host.setTurn({ direction, phase });
    o.onTurnStart?.(direction);
    return f;
  }

  function finish(f: Flight): void {
    stopFrames(f);
    if (flight === f) flight = null;
    host.setTurn(null);
    host.options().onTurnEnd?.(f.direction, f.committed);
  }

  // The end frame stays up for one more frame, so a host whose index arrives a
  // render later never shows the old page in between.
  function arrive(f: Flight): void {
    f.phase = 'landing';
    if (f.committed) host.options().onTurn(f.direction);
    if (flight !== f) return;
    f.frame = requestAnimationFrame(() => {
      f.frame = null;
      finish(f);
    });
  }

  function settle(f: Flight, target: 0 | 1, velocity: number): void {
    const wasDragging = f.phase === 'dragging';
    f.phase = 'settling';
    f.committed = target === 1;
    if (wasDragging) host.setTurn({ direction: f.direction, phase: 'settling' });
    const offset = (f.progress - target) * f.layerWidth;
    const t0 = performance.now();
    const step = (): void => {
      f.frame = null;
      const elapsedMs = performance.now() - t0;
      const spring = { offset, velocity, elapsedMs };
      if (f.layerWidth <= 0 || isSpringSettled(spring) || elapsedMs >= SETTLE_TIMEOUT_MS) {
        f.progress = target;
        draw(f);
        arrive(f);
        return;
      }
      f.progress = target + springOffset(spring) / f.layerWidth;
      draw(f);
      f.frame = requestAnimationFrame(step);
    };
    if (f.frame !== null) cancelAnimationFrame(f.frame);
    f.frame = requestAnimationFrame(step);
  }

  /** Lands the turn in flight at once: a drag as cancelled, a settle at its target. */
  function finishInFlight(): void {
    const f = flight;
    if (!f) return;
    if (f.phase === 'dragging') {
      releasePress();
      f.committed = false;
    } else if (f.phase === 'settling' && f.committed) {
      f.phase = 'landing';
      host.options().onTurn(f.direction);
    }
    finish(f);
  }

  function abort(): void {
    const p = press;
    press = null;
    if (p?.kind === 'dragging') release(p.target, p.pointerId);
    const f = flight;
    if (!f) return;
    flight = null;
    // Past the landing frame the host has already moved; otherwise nothing committed.
    f.committed = f.phase === 'landing' && f.committed;
    finish(f);
  }

  return {
    start(direction) {
      // The turn in flight lands first: its onTurn may move the host to a boundary.
      finishInFlight();
      const o = host.options();
      if (!o.canTurn(direction)) {
        o.onBoundary?.(direction);
        return;
      }
      if (!isOverlayEffect(o.effect)) {
        o.onTurnStart?.(direction);
        o.onTurn(direction);
        o.onTurnEnd?.(direction, true);
        return;
      }
      settle(begin(direction, 'settling'), 1, 0);
    },

    abort,

    cancel() {
      // The landing frame has already reported onTurn; it finishes on its own.
      if (flight?.phase === 'landing') return;
      abort();
    },

    down(e) {
      if (!isOverlayEffect(host.options().effect)) return;
      // A captured drag owns the layer until it ends.
      if (press?.kind === 'dragging') return;
      suppressClick = false;
      press = null;
      if (!isPrimaryPointerPress(e)) return;
      // A press on an image overlay drags, resizes or removes it; it is never a turn.
      if ((e.target as Element | null)?.closest?.(OVERLAY_SELECTOR)) return;
      press = { kind: 'pending', pointerId: e.pointerId, x: e.clientX, y: e.clientY };
      tracker.reset();
      tracker.add(performance.now(), e.clientX);
    },

    move(e) {
      const p = press;
      if (!p || e.pointerId !== p.pointerId) return;
      if (p.kind === 'ignored' || p.kind === 'boundary') return;
      tracker.add(performance.now(), e.clientX);
      if (p.kind === 'pending') {
        const o = host.options();
        const dx = e.clientX - p.x;
        const axis = lockAxis(dx, e.clientY - p.y);
        if (axis === null) return;
        if (axis === 'y' || (o.canStartDrag && !o.canStartDrag())) {
          press = { kind: 'ignored', pointerId: p.pointerId };
          return;
        }
        const direction = turnDirectionOfDrag(dx, progressionOf(o));
        finishInFlight();
        if (!o.canTurn(direction)) {
          press = { kind: 'boundary', pointerId: p.pointerId, x: p.x, direction };
          return;
        }
        const target = e.currentTarget as Element;
        target.setPointerCapture(e.pointerId);
        press = { kind: 'dragging', pointerId: p.pointerId, originX: e.clientX, target };
        begin(direction, 'dragging');
        return;
      }
      const f = flight;
      if (f?.phase !== 'dragging') return;
      const travel = (e.clientX - p.originX) * screenSign(f.direction, f.pageProgressionDirection);
      f.progress = turnProgressOfDrag({ travel, layerWidth: f.layerWidth });
      draw(f);
    },

    up(e) {
      const p = press;
      if (!p || e.pointerId !== p.pointerId) return;
      press = null;
      if (p.kind === 'boundary') {
        const sign = screenSign(p.direction, progressionOf(host.options()));
        if ((e.clientX - p.x) * sign >= TURN_BOUNDARY_SWIPE_PX) {
          suppressClick = true;
          host.options().onBoundary?.(p.direction);
        }
        return;
      }
      if (p.kind !== 'dragging') return;
      suppressClick = true;
      release(p.target, p.pointerId);
      const f = flight;
      if (f?.phase !== 'dragging') return;
      const now = performance.now();
      tracker.add(now, e.clientX);
      const sign = screenSign(f.direction, f.pageProgressionDirection);
      const travel = (e.clientX - p.originX) * sign;
      f.progress = turnProgressOfDrag({ travel, layerWidth: f.layerWidth });
      const velocity = tracker.velocity(now) * sign;
      const commit = shouldCommitTurn({ travel, layerWidth: f.layerWidth, velocity });
      settle(f, commit ? 1 : 0, velocity);
    },

    lose(e) {
      const p = press;
      if (!p || e.pointerId !== p.pointerId) return;
      press = null;
      if (p.kind !== 'dragging') return;
      release(p.target, p.pointerId);
      const f = flight;
      if (f && f.phase === 'dragging') settle(f, 0, 0);
    },

    click(e) {
      if (!suppressClick) return;
      suppressClick = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

/**
 * React hook that drives a page turn on a `MejiroPageTurn` layer: a drag that
 * follows the pointer, a release that commits or cancels by distance and
 * speed, and a spring that settles the page. Frames are written straight to
 * the layer's elements, so the host re-renders only when the phase changes.
 *
 * Callbacks run in order: `onTurnStart`, then `onTurn` as a committed turn lands, then `onTurnEnd` one frame
 * later. For `none` and `fade`, `start` calls all three synchronously. Calling `start` while a turn is in flight
 * first lands that turn synchronously, with its `onTurn` when it was settling toward a commit and its
 * `onTurnEnd`, before the next `onTurnStart`; a drag in flight ends uncommitted.
 *
 * A change of `effect`, `pageWidth` or `pageProgressionDirection` ends the turn in flight at once, as does
 * unmounting: `onTurnEnd(direction, false)` before it lands, `onTurnEnd(direction, true)` during the frame
 * after `onTurn`.
 *
 * @param options - Effect, page geometry, turn predicates and callbacks.
 * @returns The turn state, the props for `MejiroPageTurn` and imperative turns.
 *
 * @example
 * ```tsx
 * const pageTurn = usePageTurn({
 *   effect: 'curl',
 *   pageWidth,
 *   canTurn: (d) => (d === 'next' ? nav.index < nav.count - 1 : nav.index > 0),
 *   onTurn: (d) => nav.goTo(nav.index + (d === 'next' ? 1 : -1), { animate: false }),
 * });
 * <MejiroPageTurn {...pageTurn.layerProps} destination={destination}>{spread}</MejiroPageTurn>
 * ```
 */
export function usePageTurn(options: UsePageTurnOptions): UsePageTurnReturn {
  const [turn, setTurn] = useState<PageTurnState | null>(null);
  const layerRef = useRef<HTMLElement | null>(null);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const controllerRef = useRef<TurnController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = createTurnController({
      options: () => optionsRef.current,
      layer: () => layerRef.current,
      setTurn,
    });
  }
  const controller = controllerRef.current;
  const progression = options.pageProgressionDirection ?? 'rtl';

  // A new effect, page width or progression invalidates the geometry in flight.
  // biome-ignore lint/correctness/useExhaustiveDependencies: each listed value ends the turn.
  useEffect(
    () => () => controller.abort(),
    [controller, options.effect, options.pageWidth, progression],
  );

  const setLayer = useCallback((element: HTMLElement | null) => {
    layerRef.current = element;
  }, []);

  const handlers = useMemo<PageTurnHandlers>(
    () => ({
      onPointerDown: (e) => controller.down(e),
      onPointerMove: (e) => controller.move(e),
      onPointerUp: (e) => controller.up(e),
      onPointerCancel: (e) => controller.lose(e),
      onLostPointerCapture: (e) => controller.lose(e),
      onClickCapture: (e) => controller.click(e),
    }),
    [controller],
  );

  const layerProps = useMemo<PageTurnLayerProps>(
    () => ({
      ...handlers,
      effect: options.effect,
      pageWidth: options.pageWidth,
      pageProgressionDirection: progression,
      turn,
      layerRef: setLayer,
    }),
    [handlers, options.effect, options.pageWidth, progression, turn, setLayer],
  );

  return {
    turn,
    layerProps,
    start: controller.start,
    cancel: controller.cancel,
  };
}

/** Media query under which `curl` and `slide` turn without motion. */
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** Whether the user asks for reduced motion; tracked only while `active`. */
export function useReducedMotion(active: boolean): boolean {
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    if (!active || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(REDUCED_MOTION_QUERY);
    const update = () => setReducedMotion(query.matches === true);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, [active]);
  return reducedMotion;
}
