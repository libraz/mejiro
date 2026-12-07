import { AUTO_TURN_MAX_SECONDS, AUTO_TURN_MIN_SECONDS } from '@libraz/mejiro';
import {
  computed,
  getCurrentInstance,
  getCurrentScope,
  type MaybeRefOrGetter,
  onMounted,
  onScopeDispose,
  type Ref,
  shallowReadonly,
  toValue,
  type WatchStopHandle,
  watch,
} from 'vue';

/** Options for {@link useAutoTurn}. */
export interface UseAutoTurnOptions {
  /**
   * Seconds between turns. Values above {@link AUTO_TURN_MAX_SECONDS} (120) count as it; absent, `null`, a
   * non-finite value or one below {@link AUTO_TURN_MIN_SECONDS} (3) keeps auto turn off.
   * @defaultValue null
   */
  intervalSeconds?: MaybeRefOrGetter<number | null | undefined>;
  /** While true no turn fires; the interval is counted again from the start once it clears. @defaultValue false */
  paused?: MaybeRefOrGetter<boolean | undefined>;
  /** Called on every tick. */
  onTurn: () => void;
}

/** Return value of {@link useAutoTurn}. */
export interface UseAutoTurnReturn {
  /** Whether a timer is counting: the interval is valid and `paused` is false. */
  running: Readonly<Ref<boolean>>;
}

/** Interval in milliseconds, or `null` when auto turn is off. */
function resolveIntervalMs(seconds: number | null | undefined): number | null {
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
 * ```ts
 * useAutoTurn({ intervalSeconds: () => preferences.value.autoTurnSeconds, paused: menuOpen, onTurn: next });
 * ```
 */
export function useAutoTurn(options: UseAutoTurnOptions): UseAutoTurnReturn {
  const intervalMs = computed(() =>
    toValue(options.paused) ? null : resolveIntervalMs(toValue(options.intervalSeconds)),
  );
  let stop: WatchStopHandle | undefined;
  function start(): void {
    stop = watch(
      intervalMs,
      (ms, _previous, onCleanup) => {
        if (ms === null) return;
        const id = setInterval(() => options.onTurn(), ms);
        onCleanup(() => clearInterval(id));
      },
      { immediate: true },
    );
  }
  // Timers start at mount, so server-side setup never schedules one.
  if (getCurrentInstance()) onMounted(start);
  else start();
  if (getCurrentScope()) onScopeDispose(() => stop?.());

  return { running: shallowReadonly(computed(() => intervalMs.value !== null)) };
}
