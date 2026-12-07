import type { ChapterLayout, InChapterAnchor, PageGeometry } from '@libraz/mejiro/book';
import {
  type MaybeRefOrGetter,
  onScopeDispose,
  type Ref,
  type ShallowRef,
  shallowReadonly,
  shallowRef,
  toValue,
  type WatchSource,
  watch,
} from 'vue';
import { toError } from './errors.js';
import { DEFAULT_RESIZE_DEBOUNCE_MS, resolveDebounceMs } from './persistence.js';
import type { ChapterLayoutRecomputeOptions } from './useChapterLayout.js';
import { createRequestToken } from './useRequestToken.js';

/** The content one layout pass lays out, resolved at the start of that pass. */
export interface SurfaceLayoutSource {
  /** Sizes the pages against the surface; runs before {@link layout}. */
  measure: (surface: HTMLElement) => PageGeometry;
  /** Lays the content out with the page size {@link measure} applied. */
  layout: () => Promise<ChapterLayout | null>;
}

/** Options for {@link useSurfaceLayout}. */
export interface SurfaceLayoutOptions {
  surface: MaybeRefOrGetter<HTMLElement | null>;
  enableResize?: boolean;
  resizeDebounceMs?: number;
  capturePosition?: (layout: ChapterLayout) => InChapterAnchor | null;
  restorePosition?: (layout: ChapterLayout, position: InChapterAnchor) => void;
  onError?: (error: Error) => void;
}

/** State and controls returned by {@link useSurfaceLayout}. */
export interface SurfaceLayoutState {
  layout: Readonly<Ref<ChapterLayout | null>>;
  pageWidth: Readonly<Ref<number>>;
  pageHeight: Readonly<Ref<number>>;
  contentHeight: Readonly<Ref<number>>;
  elapsedMs: Readonly<Ref<number>>;
  error: Readonly<Ref<Error | null>>;
  recompute: (options?: ChapterLayoutRecomputeOptions) => Promise<void>;
  pendingRestore: ShallowRef<InChapterAnchor | null>;
}

/** Whether `el` has a box a page size can be fitted to. */
export function hasMeasurableBox(el: HTMLElement): boolean {
  return el.clientWidth > 0 && el.clientHeight > 0;
}

/**
 * Layout core shared by the chapter and manuscript layout composables.
 * `resolveSource` is read at the start of every pass and returns `null` when
 * there is nothing to lay out; `watchSources` (plus the surface) re-run the
 * layout. A surface that measures zero is not laid out: the observer's first
 * positive box starts it.
 */
export function useSurfaceLayout(
  resolveSource: () => SurfaceLayoutSource | null,
  watchSources: WatchSource[],
  options: SurfaceLayoutOptions,
): SurfaceLayoutState {
  const enableResize = options.enableResize ?? true;
  const resizeDebounceMs = resolveDebounceMs(options.resizeDebounceMs, DEFAULT_RESIZE_DEBOUNCE_MS);

  const layout = shallowRef<ChapterLayout | null>(null);
  const pageWidth = shallowRef(0);
  const pageHeight = shallowRef(0);
  const contentHeight = shallowRef(0);
  const elapsedMs = shallowRef(0);
  const error = shallowRef<Error | null>(null);
  const pendingRestore = shallowRef<InChapterAnchor | null>(null);
  const request = createRequestToken();
  // Client box the page size was last computed from; an observation reporting
  // the same box needs no re-layout.
  let measuredBox: { width: number; height: number } | null = null;

  async function recompute(opts: ChapterLayoutRecomputeOptions = {}): Promise<void> {
    const blank = opts.blank ?? true;
    const token = request.begin();
    const source = resolveSource();
    const el = toValue(options.surface);
    error.value = null;
    if (!(source && el)) {
      measuredBox = null;
      layout.value = null;
      pageWidth.value = 0;
      pageHeight.value = 0;
      contentHeight.value = 0;
      elapsedMs.value = 0;
      return;
    }
    if (!hasMeasurableBox(el)) {
      // Wait for the observer to report a real box.
      measuredBox = null;
      if (blank) layout.value = null;
      return;
    }
    try {
      await layOut(token, blank, source, el);
    } catch (err) {
      if (!request.isCurrent(token)) return;
      error.value = toError(err);
      if (!options.onError) throw err;
      options.onError(error.value);
    }
  }

  /** Starts a re-layout nobody awaits; a failure is `error`'s and `onError`'s alone. */
  function trigger(opts?: ChapterLayoutRecomputeOptions): void {
    recompute(opts).catch(() => {});
  }

  async function layOut(
    token: number,
    blank: boolean,
    source: SurfaceLayoutSource,
    el: HTMLElement,
  ): Promise<void> {
    // Capture the reading position before a reflow swaps in a new layout, so we
    // can restore it afterwards (a new layout object resets the spread index).
    const captured =
      !blank && layout.value ? (options.capturePosition?.(layout.value) ?? null) : null;
    pendingRestore.value = captured;

    if (blank) layout.value = null;

    measuredBox = { width: el.clientWidth, height: el.clientHeight };
    const geometry = source.measure(el);
    pageWidth.value = geometry.pageWidth;
    pageHeight.value = geometry.pageHeight;
    contentHeight.value = geometry.contentHeight;

    const t0 = performance.now();
    const nextLayout = await source.layout();
    if (!request.isCurrent(token)) return;
    layout.value = nextLayout;
    elapsedMs.value = performance.now() - t0;
    if (nextLayout && captured && options.restorePosition) {
      pendingRestore.value = null;
      options.restorePosition(nextLayout, captured);
    }
  }

  watch([...watchSources, () => toValue(options.surface)], () => trigger(), {
    immediate: true,
    flush: 'sync',
  });

  // --- Size-driven re-flow ---------------------------------------------------
  let resizeTimer: ReturnType<typeof setTimeout> | null = null;

  function clearTimer(): void {
    if (resizeTimer) {
      clearTimeout(resizeTimer);
      resizeTimer = null;
    }
  }

  function scheduleReflow(immediate: boolean): void {
    clearTimer();
    if (immediate) {
      trigger({ blank: false });
      return;
    }
    resizeTimer = setTimeout(() => {
      resizeTimer = null;
      trigger({ blank: false });
    }, resizeDebounceMs);
  }

  let observer: ResizeObserver | null = null;
  let observed = false;

  function disconnect(): void {
    observer?.disconnect();
    observer = null;
    observed = false;
  }

  function observeSurface(el: HTMLElement | null): void {
    disconnect();
    if (!(enableResize && el) || typeof ResizeObserver === 'undefined') return;
    observer = new ResizeObserver(() => {
      // The first callback fires with the element's real, laid-out size — run it
      // immediately so the very first layout is correct even if the surface
      // mounted before it had its final box. Debounce later changes.
      const immediate = !observed;
      observed = true;
      if (
        measuredBox &&
        measuredBox.width === el.clientWidth &&
        measuredBox.height === el.clientHeight
      ) {
        clearTimer();
        return;
      }
      // A box that still measures zero has nothing to fit; wait for the next report.
      if (!hasMeasurableBox(el)) return;
      // The first real box after a zero one lays out at once.
      scheduleReflow(immediate || measuredBox === null);
    });
    observer.observe(el);
  }

  if (enableResize) {
    watch(() => toValue(options.surface), observeSurface, { immediate: true });

    // Fallback for environments without ResizeObserver (e.g. very old browsers).
    if (typeof ResizeObserver === 'undefined' && typeof window !== 'undefined') {
      const onWindowResize = (): void => scheduleReflow(false);
      window.addEventListener('resize', onWindowResize);
      onScopeDispose(() => window.removeEventListener('resize', onWindowResize));
    }
  }

  onScopeDispose(() => {
    disconnect();
    clearTimer();
  });

  return {
    layout: shallowReadonly(layout),
    pageWidth: shallowReadonly(pageWidth),
    pageHeight: shallowReadonly(pageHeight),
    contentHeight: shallowReadonly(contentHeight),
    elapsedMs: shallowReadonly(elapsedMs),
    error: shallowReadonly(error),
    recompute,
    pendingRestore,
  };
}
