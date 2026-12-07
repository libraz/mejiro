import { COMPACT_VIEWPORT_QUERY } from '@libraz/mejiro/render';
import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(COMPACT_VIEWPORT_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function getSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(COMPACT_VIEWPORT_QUERY).matches;
}

/**
 * Whether the viewport matches {@link COMPACT_VIEWPORT_QUERY} — the
 * phone-sized viewport `mejiro-reader.css` switches to full-bleed pages for.
 * Follows the viewport as it changes (rotation, window resize). `false`
 * during server rendering and where `matchMedia` is absent.
 */
export function useCompactViewport(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
