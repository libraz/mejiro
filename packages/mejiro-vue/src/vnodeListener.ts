import type { ComponentInternalInstance } from 'vue';

/**
 * Whether the parent listens to `event` (kebab-case, `update:` prefix kept).
 * A declared emit never reaches `attrs`, so the listener is read off the
 * current vnode, as `onX` or `onXOnce`.
 */
export function hasVnodeListener(
  instance: ComponentInternalInstance | null,
  event: string,
): boolean {
  const vnodeProps = instance?.vnode.props as Record<string, unknown> | null | undefined;
  if (!vnodeProps) return false;
  const key = `on${event.replace(/(?:^|-)(\w)/g, (_, c: string) => c.toUpperCase())}`;
  return vnodeProps[key] != null || vnodeProps[`${key}Once`] != null;
}
