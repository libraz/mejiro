/** @file Classifies the reader surface as portrait from window and element size. */
import { onBeforeUnmount, onMounted, type Ref, ref, watch } from 'vue';
import type { MejiroReaderFit } from './readerProps.js';

/** Inputs of {@link useSurfaceOrientation}. */
export interface UseSurfaceOrientationOptions {
  /** Whether the orientation is tracked; nothing is observed while it is not. */
  watch: () => boolean;
  /** Fit mode; a `width` surface derives its height from the current mode. */
  fit: () => MejiroReaderFit;
}

/** Whether `surface` is narrower than it is tall, kept current while `options.watch` holds. */
export function useSurfaceOrientation(
  surface: Readonly<Ref<HTMLElement | null>>,
  options: UseSurfaceOrientationOptions,
): Readonly<Ref<boolean>> {
  const portrait = ref(false);
  let resizeObserver: ResizeObserver | null = null;
  function update(): void {
    const el = surface.value;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    // A `fit="width"` surface derives its height from the current mode, so
    // its width is judged against the viewport height the host supplies.
    portrait.value = rect.width < (options.fit() === 'width' ? window.innerHeight : rect.height);
  }

  function stop(): void {
    resizeObserver?.disconnect();
    resizeObserver = null;
    window.removeEventListener('resize', update);
  }
  function start(): void {
    stop();
    if (!options.watch()) return;
    update();
    window.addEventListener('resize', update);
    if (typeof ResizeObserver === 'undefined') return;
    const el = surface.value;
    if (!el) return;
    resizeObserver = new ResizeObserver(update);
    resizeObserver.observe(el);
  }
  onMounted(() => start());
  onBeforeUnmount(() => {
    stop();
  });
  watch(options.watch, (on) => {
    if (on) start();
    else stop();
  });
  watch(options.fit, () => {
    if (options.watch()) update();
  });
  return portrait;
}
