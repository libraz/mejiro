import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

function load(name: string): string {
  return readFileSync(
    fileURLToPath(new URL(`../../src/render/${name}`, import.meta.url)),
    'utf8',
  ).replace(/\/\*[\s\S]*?\*\//gu, '');
}

function normalize(selector: string): string {
  return selector.replace(/\s+/gu, ' ').trim();
}

/** Declarations of every rule in `css` whose selector list contains `selector` exactly. */
function declarations(css: string, selector: string): string {
  const out: string[] = [];
  for (const [, list, body] of css.matchAll(/([^{};]+)\{([^{}]*)\}/gu)) {
    if (list.split(',').some((part) => normalize(part) === selector)) out.push(body);
  }
  return out.join('\n');
}

function expectRule(css: string, selector: string, ...needles: string[]): void {
  const body = declarations(css, selector);
  expect(body, `no rule for ${selector}`).not.toBe('');
  for (const needle of needles) expect(body, `${selector}: ${needle}`).toContain(needle);
}

describe('mejiro.css letter spacing', () => {
  const css = load('mejiro.css');

  it('spaces body lines by the custom property, in flow and slot mode', () => {
    expectRule(css, '.mejiro-paragraph', 'letter-spacing: var(--mejiro-letter-spacing, 0)');
  });

  it('keeps ruby text unspaced', () => {
    expectRule(css, '.mejiro-paragraph rt', 'letter-spacing: 0');
  });

  it('closes a tate-chu-yoko box with one spacing', () => {
    expectRule(
      css,
      '.mejiro-tcy',
      'letter-spacing: 0',
      'margin-inline-end: var(--mejiro-letter-spacing, 0)',
    );
  });
});

describe('mejiro-reader.css reader aids', () => {
  const css = load('mejiro-reader.css');

  it('styles the bottom-bar aids like the back button', () => {
    for (const selector of ['.mejiro-reader-back', '.mejiro-reader-aid']) {
      expectRule(css, selector, 'min-width: 44px', 'min-height: 44px', 'cursor: pointer');
      expectRule(css, `${selector}:focus-visible`, 'outline: 2px solid');
    }
  });

  it('dims a disabled aid', () => {
    expectRule(css, '.mejiro-reader-aid:disabled', 'opacity', 'cursor: not-allowed');
  });

  it('declares the speech highlight colour', () => {
    expect(css).toMatch(/--mejiro-speech-bg:\s*rgba\(80,\s*160,\s*255,\s*0\.3\)/u);
  });
});
