import { AUTO_TURN_MAX_SECONDS, AUTO_TURN_MIN_SECONDS } from '@libraz/mejiro';
import {
  computed,
  getCurrentInstance,
  getCurrentScope,
  type MaybeRefOrGetter,
  onMounted,
  onScopeDispose,
  type Ref,
  ref,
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
  /** Whether auto turn is on: the interval is valid and `paused` is false. */
  running: Readonly<Ref<boolean>>;
}

/** Interval in milliseconds, or `null` when auto turn is off. */
export function resolveIntervalMs(seconds: number | null | undefined): number | null {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < AUTO_TURN_MIN_SECONDS)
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

/**
 * Whether a press is held on `surface` or the document is hidden: the moments auto turn waits through.
 * Both are tracked only while `on` is true, so nothing is attached while auto turn is off.
 */
export function useAutoTurnHold(
  on: Readonly<Ref<boolean>>,
  surface: Readonly<Ref<HTMLElement | null>>,
): () => boolean {
  const pointerDown = ref(false);
  const documentHidden = ref(false);
  function pressPointer(): void {
    pointerDown.value = true;
  }
  function releasePointer(): void {
    pointerDown.value = false;
  }
  function readVisibility(): void {
    documentHidden.value = document.visibilityState === 'hidden';
  }
  onMounted(() => {
    watch(
      [on, surface],
      ([active, el], _previous, onCleanup) => {
        if (!active) return;
        readVisibility();
        el?.addEventListener('pointerdown', pressPointer);
        window.addEventListener('pointerup', releasePointer);
        window.addEventListener('pointercancel', releasePointer);
        document.addEventListener('visibilitychange', readVisibility);
        onCleanup(() => {
          el?.removeEventListener('pointerdown', pressPointer);
          window.removeEventListener('pointerup', releasePointer);
          window.removeEventListener('pointercancel', releasePointer);
          document.removeEventListener('visibilitychange', readVisibility);
          pointerDown.value = false;
        });
      },
      { immediate: true },
    );
  });
  return () => pointerDown.value || documentHidden.value;
}
