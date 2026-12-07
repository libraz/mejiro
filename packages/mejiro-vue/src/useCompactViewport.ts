import { COMPACT_VIEWPORT_QUERY } from '@libraz/mejiro/render';
import { onScopeDispose, type Ref, readonly, ref } from 'vue';

/**
 * Whether the viewport matches {@link COMPACT_VIEWPORT_QUERY} — the
 * phone-sized viewport `mejiro-reader.css` switches to full-bleed pages for.
 * Follows the viewport as it changes (rotation, window resize). `false`
 * during server rendering and where `matchMedia` is absent.
 */
export function useCompactViewport(): Readonly<Ref<boolean>> {
  const compact = ref(false);
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return readonly(compact);
  }
  const query = window.matchMedia(COMPACT_VIEWPORT_QUERY);
  compact.value = query.matches;
  const onChange = (event: MediaQueryListEvent): void => {
    compact.value = event.matches;
  };
  query.addEventListener('change', onChange);
  onScopeDispose(() => query.removeEventListener('change', onChange));
  return readonly(compact);
}
