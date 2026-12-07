/** @file Minute-aligned clock text for the page furniture. */
import { onBeforeUnmount, onMounted, type Ref, ref, watch } from 'vue';
import { formatClock } from './pageFurniture.js';

/** Inputs of {@link usePageClock}. */
export interface UsePageClockOptions {
  /** Locale the time is formatted in. */
  locale: () => string | undefined;
  /** Whether a furniture line shows the clock; the timer runs only while it does. */
  shown: () => boolean;
}

/** Clock text: empty until mounted, then refreshed on each minute while `shown`. */
export function usePageClock(options: UsePageClockOptions): Readonly<Ref<string>> {
  const clockText = ref('');
  let clockTimer: ReturnType<typeof setTimeout> | null = null;
  function stopClock(): void {
    if (clockTimer) clearTimeout(clockTimer);
    clockTimer = null;
  }
  function tickClock(): void {
    const now = new Date();
    clockText.value = formatClock(now, options.locale());
    clockTimer = setTimeout(tickClock, 60_000 - (now.getTime() % 60_000));
  }
  onMounted(() => {
    watch(
      options.shown,
      (shows) => {
        stopClock();
        if (shows) tickClock();
        else clockText.value = '';
      },
      { immediate: true },
    );
  });
  onBeforeUnmount(stopClock);
  return clockText;
}
