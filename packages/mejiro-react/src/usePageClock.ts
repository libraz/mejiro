/** @file Minute-aligned clock text for page furniture. */
import { useEffect, useState } from 'react';
import { formatClock } from './pageFurniture.js';

/** The clock text, refreshed on each minute boundary while `shown`. */
export function usePageClock({
  locale,
  shown,
}: {
  locale: string | undefined;
  shown: boolean;
}): string {
  const [clock, setClock] = useState('');
  useEffect(() => {
    if (!shown) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = (): void => {
      setClock(formatClock(new Date(), locale));
      // Wake on the next minute boundary.
      timer = setTimeout(tick, 60_000 - (Date.now() % 60_000));
    };
    tick();
    return () => clearTimeout(timer);
  }, [shown, locale]);
  return clock;
}
