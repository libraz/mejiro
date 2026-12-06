import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = readFileSync(
  fileURLToPath(new URL('../../src/render/mejiro-reader.css', import.meta.url)),
  'utf8',
).replace(/\/\*[\s\S]*?\*\//gu, '');

function normalize(selector: string): string {
  return selector.replace(/\s+/gu, ' ').trim();
}

/** Every selector of every rule, split on commas. */
const selectors: string[] = [];
for (const [, list] of css.matchAll(/([^{};]+)\{/gu)) {
  if (list.trim().startsWith('@')) continue;
  for (const part of list.split(',')) selectors.push(normalize(part));
}

/** Declarations of every rule whose selector list contains `selector` exactly. */
function declarations(selector: string): string {
  const out: string[] = [];
  for (const [, list, body] of css.matchAll(/([^{};]+)\{([^{}]*)\}/gu)) {
    if (list.split(',').some((part) => normalize(part) === selector)) out.push(body);
  }
  return out.join('\n');
}

function expectRule(selector: string, ...needles: string[]): void {
  const body = declarations(selector);
  expect(body, `no rule for ${selector}`).not.toBe('');
  for (const needle of needles) expect(body, `${selector}: ${needle}`).toContain(needle);
}

/** Classes emitted by the turn layer, tap zones, page furniture, slider and bottom bar. */
const EMITTED_CLASSES = [
  'mejiro-turn',
  'mejiro-turn-destination',
  'mejiro-turn-destination-inner',
  'mejiro-turn-current',
  'mejiro-turn-current-inner',
  'mejiro-turn-flap',
  'mejiro-turn-flap-inner',
  'mejiro-turn-shadow',
  'mejiro-reader-nav-zone--left',
  'mejiro-reader-nav-zone--right',
  'mejiro-reader-nav-zone--chrome',
  'mejiro-reader-page-furniture',
  'mejiro-reader-page-furniture--header',
  'mejiro-reader-page-furniture--footer',
  'mejiro-reader-page-furniture-left',
  'mejiro-reader-page-furniture-right',
  'mejiro-reader-page-slider',
  'mejiro-reader-page-slider-input',
  'mejiro-reader-page-slider-label',
  'mejiro-reader-footer',
] as const;

describe('reader chrome stylesheet', () => {
  it.each(EMITTED_CLASSES)('has a selector for .%s', (name) => {
    const pattern = new RegExp(`\\.${name}(?![\\w-])`, 'u');
    expect(selectors.some((selector) => pattern.test(selector))).toBe(true);
  });

  it('lays the turn layer out and clips it while a turn is in flight', () => {
    expectRule('.mejiro-turn', 'position: relative', 'overflow: hidden', 'touch-action: pan-y');
    for (const name of ['destination', 'flap', 'shadow']) {
      expectRule(`.mejiro-turn-${name}`, 'position: absolute', 'inset: 0', 'pointer-events: none');
    }
    for (const name of ['destination', 'current', 'flap']) {
      expectRule(`.mejiro-turn-${name}`, 'overflow: hidden');
    }
  });

  it('swaps the upper sheet by direction and stacks flap and shadow above both', () => {
    expectRule(
      '.mejiro-turn[data-mejiro-turn-direction="next"] .mejiro-turn-current',
      'z-index: 2',
    );
    expectRule(
      '.mejiro-turn[data-mejiro-turn-direction="prev"] .mejiro-turn-destination',
      'z-index: 2',
    );
    expectRule('.mejiro-turn-current', 'z-index: 1');
    expectRule('.mejiro-turn-destination', 'z-index: 1');
    expectRule('.mejiro-turn-flap', 'z-index: 3');
    expectRule('.mejiro-turn-shadow', 'z-index: 4');
  });

  it('promotes layers only while a turn is moving', () => {
    expectRule(
      '.mejiro-turn:not([data-mejiro-turn-phase="idle"]) .mejiro-turn-flap',
      'will-change: transform',
    );
    for (const name of ['', '-current', '-destination', '-flap', '-shadow']) {
      expect(declarations(`.mejiro-turn${name}`)).not.toContain('will-change');
    }
  });

  it('leaves moving values to the driver', () => {
    for (const name of ['', '-current', '-destination', '-flap', '-shadow']) {
      expect(declarations(`.mejiro-turn${name}`)).not.toMatch(/(?:^|[\s;])transform\s*:/u);
    }
  });

  it('draws a fold shadow with a gradient and a darker back for the flap', () => {
    expectRule('.mejiro-turn-shadow', 'linear-gradient', 'opacity: 0');
    expectRule('.mejiro-turn-flap-inner::after', 'var(--mejiro-turn-flap-shade)');
    expect(css).toContain('--mejiro-turn-shadow:');
    expect(css).toContain('--mejiro-turn-flap-shade:');
  });

  it('drops the fold shadow under reduced motion', () => {
    const media = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(media.slice(0, media.indexOf('.mejiro-reader-sr-only'))).toMatch(
      /\.mejiro-turn-shadow\s*\{\s*display: none/u,
    );
  });

  it('sizes tap zones from the width property with a 44px minimum', () => {
    expectRule(
      '.mejiro-reader-nav-zone',
      'width: var(--mejiro-tap-zone-width, 25%)',
      'min-width: 44px',
    );
    expectRule('.mejiro-reader-nav-zone--left', 'left: 0');
    expectRule('.mejiro-reader-nav-zone--right', 'right: 0');
  });

  it('places page furniture inside the page margins', () => {
    expectRule('.mejiro-reader-page-furniture--header', 'top:');
    expectRule('.mejiro-reader-page-furniture--footer', 'bottom:');
    expectRule(
      '.mejiro-reader-page-furniture',
      'justify-content: space-between',
      'var(--mejiro-ink-ghost)',
    );
  });

  it('turns paper texture off or switches it to laid lines', () => {
    expectRule(
      '.mejiro-reader[data-mejiro-paper-texture="none"] .mejiro-reader-page::before',
      'display: none',
    );
    expectRule(
      '.mejiro-reader[data-mejiro-paper-texture="laid"] .mejiro-reader-page::before',
      'repeating-linear-gradient',
    );
  });

  it('derives the secondary inks from a custom paper and ink', () => {
    const body = declarations('.mejiro-reader[data-mejiro-custom-paper]');
    for (const [name, share] of [
      ['light', '70%'],
      ['faint', '45%'],
      ['ghost', '30%'],
    ]) {
      expect(body).toContain(
        `--mejiro-ink-${name}: color-mix(in srgb, var(--mejiro-ink) ${share}, var(--mejiro-bg-paper))`,
      );
    }
  });

  it('keeps the slider thumb a 44px target and hides the bar with the chrome', () => {
    expectRule('.mejiro-reader-page-slider-input', 'height: 44px');
    for (const thumb of ['::-webkit-slider-thumb', '::-moz-range-thumb']) {
      expectRule(`.mejiro-reader-page-slider-input${thumb}`, 'width: 44px', 'height: 44px');
    }
    expectRule('.mejiro-reader--chrome-hidden .mejiro-reader-footer', 'display: none');
  });

  it('insets the root and floating chrome by the safe area', () => {
    expectRule('.mejiro-reader', 'box-sizing: border-box');
    const root = declarations('.mejiro-reader');
    for (const side of ['top', 'right', 'bottom', 'left']) {
      expect(root).toContain(`env(safe-area-inset-${side}, 0px)`);
    }
    expectRule(
      '.mejiro-reader--immersive .mejiro-reader-header',
      'top: env(safe-area-inset-top, 0px)',
    );
    expectRule(
      '.mejiro-reader--immersive .mejiro-reader-footer',
      'position: absolute',
      'env(safe-area-inset-bottom, 0px)',
      'env(safe-area-inset-left, 0px)',
      'env(safe-area-inset-right, 0px)',
    );
    expectRule('.mejiro-reader--immersive', 'background: var(--mejiro-bg-paper)');
  });
});
