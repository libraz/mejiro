/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { layoutText, MejiroBrowser } from '../../src/browser/integration.js';

const FONT = { fontFamily: 'serif', fontSize: 16 };

afterEach(() => {
  vi.restoreAllMocks();
});

/** Spies on every font-set entry point a layout could touch before it measures. */
function fontSpies() {
  return [vi.spyOn(document.fonts, 'load'), vi.spyOn(document.fonts, 'check')];
}

const INVALID = [
  ['out of range', 9, RangeError],
  ['negative', -0.1, RangeError],
  ['not finite', Number.NaN, RangeError],
  ['not a number', '0.1', TypeError],
] as const;

describe('letterSpacing is validated before any font work', () => {
  it.each(INVALID)(
    'MejiroBrowser.layout rejects a value that is %s',
    async (_name, value, error) => {
      const spies = fontSpies();
      const browser = new MejiroBrowser();
      const result = browser.layout({
        text: 'a',
        lineWidth: 100,
        ...FONT,
        letterSpacing: value as number,
      });
      await expect(result).rejects.toBeInstanceOf(error);
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    },
  );

  it.each(INVALID)(
    'MejiroBrowser.layoutParagraphs rejects a value that is %s, whatever the paragraph count',
    async (_name, value, error) => {
      const spies = fontSpies();
      const browser = new MejiroBrowser();
      const letterSpacing = value as number;
      await expect(
        browser.layoutParagraphs({ paragraphs: [], lineWidth: 300, ...FONT, letterSpacing }),
      ).rejects.toBeInstanceOf(error);
      await expect(
        browser.layoutParagraphs({
          paragraphs: [{ text: 'a' }],
          lineWidth: 300,
          ...FONT,
          letterSpacing,
        }),
      ).rejects.toBeInstanceOf(error);
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    },
  );

  it.each(INVALID)('layoutText rejects a value that is %s', async (_name, value, error) => {
    const spies = fontSpies();
    const result = layoutText({
      text: 'a',
      lineWidth: 100,
      ...FONT,
      letterSpacing: value as number,
    });
    await expect(result).rejects.toBeInstanceOf(error);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });

  it('still accepts a valid value and an omitted one', async () => {
    const browser = new MejiroBrowser();
    await expect(
      browser.layoutParagraphs({ paragraphs: [], lineWidth: 300, ...FONT, letterSpacing: 0.5 }),
    ).resolves.toEqual({ paragraphs: [] });
    await expect(
      browser.layoutParagraphs({ paragraphs: [], lineWidth: 300, ...FONT }),
    ).resolves.toEqual({ paragraphs: [] });
  });
});
