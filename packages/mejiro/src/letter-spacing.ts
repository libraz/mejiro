/** @internal Largest letter spacing, in em. */
export const MAX_LETTER_SPACING = 0.5;

/**
 * @internal Checks a letter spacing in em; `undefined` is 0.
 *
 * @throws TypeError when `value` is not a number.
 * @throws RangeError when `value` is not finite or lies outside [0, {@link MAX_LETTER_SPACING}].
 */
export function resolveLetterSpacing(value: unknown): number {
  if (value === undefined) return 0;
  if (typeof value !== 'number') throw new TypeError('letterSpacing must be a number.');
  if (!(Number.isFinite(value) && value >= 0 && value <= MAX_LETTER_SPACING)) {
    throw new RangeError(
      `letterSpacing must be a finite number from 0 to ${MAX_LETTER_SPACING}, got ${value}.`,
    );
  }
  // `+ 0` folds -0 into 0.
  return value + 0;
}
