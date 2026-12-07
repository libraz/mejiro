import { useEffect, useRef } from 'react';

/** Options for {@link useAutoTurn}. */
export interface UseAutoTurnOptions {
  /**
   * Seconds between turns. Values above 120 count as 120; `null`, a non-finite
   * value or one below 3 keeps auto turn off.
   */
  intervalSeconds: number | null;
  /** While true no turn fires; the interval is counted again from the start once it clears. @defaultValue false */
  paused?: boolean;
  /** Called on every tick. */
  onTurn: () => void;
}

/** Return value of {@link useAutoTurn}. */
export interface UseAutoTurnReturn {
  /** Whether a timer is counting: the interval is valid and `paused` is false. */
  running: boolean;
}

const MIN_INTERVAL_SECONDS = 3;
const MAX_INTERVAL_SECONDS = 120;

/** Interval in milliseconds, or `null` when auto turn is off. */
function resolveIntervalMs(seconds: number | null): number | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds < MIN_INTERVAL_SECONDS) return null;
  return Math.min(seconds, MAX_INTERVAL_SECONDS) * 1000;
}

/**
 * Calls `onTurn` at a fixed interval while auto turn is on and not paused.
 *
 * ```tsx
 * useAutoTurn({ intervalSeconds: preferences.autoTurnSeconds ?? null, paused: menuOpen, onTurn: next });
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
