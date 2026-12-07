/** Largest letter spacing, in em (multiples of the font size); the smallest is 0. */
export const LETTER_SPACING_MAX_EM = 0.5;

/**
 * @internal Checks a letter spacing in em; `undefined` is 0.
 *
 * @throws TypeError when `value` is not a number.
 * @throws RangeError when `value` is not finite or lies outside [0, {@link LETTER_SPACING_MAX_EM} (0.5)].
 */
export function resolveLetterSpacing(value: unknown): number {
  if (value === undefined) return 0;
  if (typeof value !== 'number') throw new TypeError('letterSpacing must be a number.');
  if (!(Number.isFinite(value) && value >= 0 && value <= LETTER_SPACING_MAX_EM)) {
    throw new RangeError(
      `letterSpacing must be a finite number from 0 to ${LETTER_SPACING_MAX_EM}, got ${value}.`,
    );
  }
  // `+ 0` folds -0 into 0.
  return value + 0;
}
