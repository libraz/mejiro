/** @file Whether the reader surface is narrower than it is tall, which decides single versus spread. */
import { type RefObject, useEffect, useState } from 'react';

/**
 * True while the surface is portrait. Measured only while `watch` is set; with
 * `fit="width"` the surface derives its height from the current mode, so its
 * width is judged against the viewport height the host supplies.
 */
export function useSurfaceOrientation(
  surfaceRef: RefObject<HTMLElement | null>,
  { watch, fit }: { watch: boolean; fit: string },
): boolean {
  const [portrait, setPortrait] = useState(false);
  useEffect(() => {
    if (!watch) return;
    const surface = surfaceRef.current;
    if (!surface) return;
    const update = () => {
      const rect = surface.getBoundingClientRect();
      setPortrait(rect.width < (fit === 'width' ? window.innerHeight : rect.height));
    };
    update();
    window.addEventListener('resize', update);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(surface);
    return () => {
      window.removeEventListener('resize', update);
      observer?.disconnect();
    };
  }, [surfaceRef, watch, fit]);
  return portrait;
}
