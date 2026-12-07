/** Rounds a position down to an integer; NaN is `0`. */
export function toIndex(value: number): number {
  return Number.isNaN(value) ? 0 : Math.floor(value);
}
