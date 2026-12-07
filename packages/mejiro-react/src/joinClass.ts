/** Appends `extra` to the `base` class list when it is non-empty. */
export function joinClass(base: string, extra?: string): string {
  return extra ? `${base} ${extra}` : base;
}
