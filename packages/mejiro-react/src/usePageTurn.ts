import type { PageProgressionDirection, PageTurnEffect } from '@libraz/mejiro';
import { isPrimaryPointerPress } from '@libraz/mejiro/browser';
import {
  applyTurnFrame,
  createVelocityTracker,
  lockAxis,
  SETTLE_TIMEOUT_MS,
  shouldCommitTurn,
  springOffset,
  springSettled,
  TURN_BOUNDARY_SWIPE_PX,
  type TurnDirection,
  turnDirectionOfDrag,
  turnFrame,
  turnProgressOfDrag,
} from '@libraz/mejiro/render';
import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

/** Options for {@link usePageTurn}. */
export interface UsePageTurnOptions {
  /** Turn effect, already resolved for reduced motion. `none` and `fade` turn at once, without a drag. */
  effect: PageTurnEffect;
  /** Direction in which pages advance. @defaultValue 'rtl' */
  pageProgressionDirection?: PageProgressionDirection;
  /** Width of one page in pixels. */
  span: number;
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

/** Return value of {@link usePageTurn}. */
export interface UsePageTurnReturn {
  /** Turn in flight, or `null` while idle. Changes only when the phase does. */
  turn: PageTurnState | null;
  /** Ref for the turn layer's root element; pass it to `MejiroPageTurn`. */
  layerRef: RefObject<HTMLDivElement | null>;
  /** Handlers to spread on the turn layer's root. */
  handlers: PageTurnHandlers;
  /**
   * Turns one page in `direction`, animated for `curl` and `slide`. A turn in
   * flight lands first; a refused direction calls `onBoundary` instead.
   */
  start: (direction: TurnDirection) => void;
  /** Stops the turn in flight where it is, without committing it. */
  cancel: () => void;
}

const OVERLAY_SELECTOR = '.mejiro-reader-image-overlay';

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
  span: number;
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
      span: f.span,
      layerWidth: f.layerWidth,
    });
    applyTurnFrame(f.layer, frame, f.direction);
  }

  function stopFrames(f: Flight): void {
    if (f.frame !== null) cancelAnimationFrame(f.frame);
    f.frame = null;
    if (f.layer) applyTurnFrame(f.layer, null, f.direction);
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
      span: o.span,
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
    const x0 = (f.progress - target) * f.layerWidth;
    const t0 = performance.now();
    const step = (): void => {
      f.frame = null;
      const t = performance.now() - t0;
      if (f.layerWidth <= 0 || springSettled(x0, velocity, t) || t >= SETTLE_TIMEOUT_MS) {
        f.progress = target;
        draw(f);
        arrive(f);
        return;
      }
      f.progress = target + springOffset(x0, velocity, t) / f.layerWidth;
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
    if (f.frame !== null) cancelAnimationFrame(f.frame);
    f.frame = null;
    if (f.phase === 'dragging') {
      releasePress();
      f.committed = false;
    } else if (f.phase === 'settling' && f.committed) {
      f.phase = 'landing';
      host.options().onTurn(f.direction);
    }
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

    abort() {
      const p = press;
      press = null;
      if (p?.kind === 'dragging') release(p.target, p.pointerId);
      const f = flight;
      if (!f) return;
      flight = null;
      // Past the landing frame the host has already moved; otherwise nothing committed.
      f.committed = f.phase === 'landing' && f.committed;
      finish(f);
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
      if (!f || f.phase !== 'dragging') return;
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
      if (!f || f.phase !== 'dragging') return;
      const now = performance.now();
      tracker.add(now, e.clientX);
      const sign = screenSign(f.direction, f.pageProgressionDirection);
      const travel = (e.clientX - p.originX) * sign;
      f.progress = turnProgressOfDrag({ travel, layerWidth: f.layerWidth });
      const velocity = tracker.velocity(now) * sign;
      const commit = shouldCommitTurn({ progress: f.progress, travel, velocity });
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
 * @param options - Effect, page geometry, turn predicates and callbacks.
 * @returns The turn state, the layer ref, the layer's handlers and imperative turns.
 *
 * @example
 * ```tsx
 * const pageTurn = usePageTurn({
 *   effect: 'curl',
 *   span: pageWidth,
 *   canTurn: (d) => (d === 'next' ? nav.index < nav.count - 1 : nav.index > 0),
 *   onTurn: (d) => nav.goTo(nav.index + (d === 'next' ? 1 : -1), { animate: false }),
 * });
 * ```
 */
export function usePageTurn(options: UsePageTurnOptions): UsePageTurnReturn {
  const [turn, setTurn] = useState<PageTurnState | null>(null);
  const layerRef = useRef<HTMLDivElement | null>(null);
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
    [controller, options.effect, options.span, progression],
  );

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

  return {
    turn,
    layerRef,
    handlers,
    start: controller.start,
    cancel: controller.abort,
  };
}
