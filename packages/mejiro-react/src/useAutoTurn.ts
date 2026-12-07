import { AUTO_TURN_MAX_SECONDS, AUTO_TURN_MIN_SECONDS } from '@libraz/mejiro';
import { type RefObject, useEffect, useRef, useState } from 'react';

/** Options for {@link useAutoTurn}. */
export interface UseAutoTurnOptions {
  /**
   * Seconds between turns. Values above {@link AUTO_TURN_MAX_SECONDS} (120) count as it; absent, `null`, a
   * non-finite value or one below {@link AUTO_TURN_MIN_SECONDS} (3) keeps auto turn off.
   * @defaultValue null
   */
  intervalSeconds?: number | null;
  /** While true no turn fires; the interval is counted again from the start once it clears. @defaultValue false */
  paused?: boolean;
  /** Called on every tick. */
  onTurn: () => void;
}

/** Return value of {@link useAutoTurn}. */
export interface UseAutoTurnReturn {
  /** Whether auto turn is on: the interval is valid and `paused` is false. */
  running: boolean;
}

/** Interval in milliseconds, or `null` when auto turn is off. */
export function resolveIntervalMs(seconds: number | null | undefined): number | null {
  if (
    seconds === undefined ||
    seconds === null ||
    !Number.isFinite(seconds) ||
    seconds < AUTO_TURN_MIN_SECONDS
  )
    return null;
  return Math.min(seconds, AUTO_TURN_MAX_SECONDS) * 1000;
}

/**
 * Calls `onTurn` at a fixed interval while auto turn is on and not paused.
 *
 * ```tsx
 * useAutoTurn({ intervalSeconds: preferences.autoTurnSeconds, paused: menuOpen, onTurn: next });
 * ```
 */
export function useAutoTurn(options: UseAutoTurnOptions): UseAutoTurnReturn {
  const onTurnRef = useRef(options.onTurn);
  onTurnRef.current = options.onTurn;
  const intervalMs = resolveIntervalMs(options.intervalSeconds);
  const running = intervalMs !== null && !options.paused;

  useEffect(() => {
    if (!running || intervalMs === null) return undefined;
    const id = setInterval(() => onTurnRef.current(), intervalMs);
    return () => clearInterval(id);
  }, [running, intervalMs]);

  return { running };
}

/** True while a pointer is held on the surface or the document is hidden; tracked only while `enabled`. */
export function useAutoTurnHold(
  surfaceRef: RefObject<HTMLElement | null>,
  enabled: boolean,
): boolean {
  const [pointerPressed, setPointerPressed] = useState(false);
  const [documentHidden, setDocumentHidden] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    const surface = surfaceRef.current;
    const press = (): void => setPointerPressed(true);
    const release = (): void => setPointerPressed(false);
    const visibility = (): void => setDocumentHidden(document.visibilityState === 'hidden');
    visibility();
    surface?.addEventListener('pointerdown', press);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      surface?.removeEventListener('pointerdown', press);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      document.removeEventListener('visibilitychange', visibility);
      setPointerPressed(false);
    };
  }, [surfaceRef, enabled]);
  return pointerPressed || documentHidden;
}
