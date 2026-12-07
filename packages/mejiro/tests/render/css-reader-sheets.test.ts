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

function pixels(selector: string, property: string): number {
  const match = new RegExp(`(?:^|[\\s;])${property}\\s*:\\s*(\\d+(?:\\.\\d+)?)px`, 'u').exec(
    declarations(selector),
  );
  expect(match, `${selector}: ${property} in px`).not.toBeNull();
  return Number(match?.[1]);
}

/** Classes emitted by the sheet, lists, search, selection menu, handles and note editor. */
const EMITTED_CLASSES = [
  'mejiro-reader-sheet',
  'mejiro-reader-back',
  'mejiro-reader-sheet-header',
  'mejiro-reader-sheet-title',
  'mejiro-reader-sheet-close',
  'mejiro-reader-list',
  'mejiro-reader-list-item',
  'mejiro-reader-list-main',
  'mejiro-reader-list-remove',
  'mejiro-reader-list-swatch',
  'mejiro-reader-list-chapter',
  'mejiro-reader-list-excerpt',
  'mejiro-reader-list-note',
  'mejiro-reader-list-empty',
  'mejiro-reader-search',
  'mejiro-reader-search-input',
  'mejiro-reader-search-count',
  'mejiro-reader-search-hit',
  'mejiro-reader-spread--selectable',
  'mejiro-selection-handle',
  'mejiro-selection-handle--start',
  'mejiro-selection-handle--end',
  'mejiro-selection-menu',
  'mejiro-selection-menu-item',
  'mejiro-selection-menu-colors',
  'mejiro-selection-menu-color',
  'mejiro-note-editor',
  'mejiro-note-editor-input',
  'mejiro-note-editor-actions',
] as const;

describe('reader sheets stylesheet', () => {
  it.each(EMITTED_CLASSES)('has a selector for .%s', (name) => {
    const pattern = new RegExp(`\\.${name}(?![\\w-])`, 'u');
    expect(selectors.some((selector) => pattern.test(selector))).toBe(true);
  });

  it('draws the sheet from theme variables', () => {
    expectRule('.mejiro-reader-sheet', 'var(--mejiro-bg-paper)', 'var(--mejiro-ink)');
    expectRule('.mejiro-reader-sheet', 'overflow-y: auto');
  });

  it('fills the reader with the sheet on a phone, inside the safe area', () => {
    const body = declarations('.mejiro-reader-sheet');
    expect(body).toContain('env(safe-area-inset-bottom, 0px)');
    expect(css).toMatch(
      /@media \(max-width: 600px\), \(max-height: 480px\)\s*\{[\s\S]*?\.mejiro-reader-sheet\s*\{[^}]*position: absolute[^}]*inset: 0/u,
    );
  });

  it('strips list markers and clips long text', () => {
    expectRule('.mejiro-reader-list', 'margin: 0', 'padding: 0');
    expectRule('.mejiro-reader-list ul', 'list-style: none', 'margin: 0', 'padding: 0');
    expectRule('ul.mejiro-reader-list', 'list-style: none');
    expectRule('.mejiro-reader-list-item', 'display: flex');
    expectRule('.mejiro-reader-list-main', 'flex: 1', 'min-width: 0');
    for (const name of ['excerpt', 'note']) {
      expectRule(`.mejiro-reader-list-${name}`, 'overflow: hidden', 'text-overflow: ellipsis');
    }
  });

  it('keeps the row buttons and the back button 44px targets', () => {
    for (const name of ['list-remove', 'back']) {
      expect(pixels(`.mejiro-reader-${name}`, 'min-width')).toBeGreaterThanOrEqual(44);
      expect(pixels(`.mejiro-reader-${name}`, 'min-height')).toBeGreaterThanOrEqual(44);
    }
    expect(pixels('.mejiro-reader-list-main', 'min-height')).toBeGreaterThanOrEqual(44);
  });

  it('marks search hits with the search background', () => {
    expectRule('mark.mejiro-reader-search-hit', 'var(--mejiro-search-bg)');
    expect(css).toContain('--mejiro-search-bg: rgba(255, 138, 0, 0.4)');
  });

  it('sets the text fields at 16px or more so iOS does not zoom', () => {
    for (const selector of ['.mejiro-reader-search-input', '.mejiro-note-editor-input']) {
      expect(pixels(selector, 'font-size')).toBeGreaterThanOrEqual(16);
    }
  });

  it('lets presses reach the text in selectable mode', () => {
    expectRule('.mejiro-reader-spread--selectable .mejiro-reader-nav-zone', 'pointer-events: none');
    expectRule(
      '.mejiro-reader-spread--selectable',
      'touch-action: none',
      '-webkit-touch-callout: none',
      'user-select: none',
    );
  });

  it('draws selection handles as a 44px box with a small centred knob', () => {
    expectRule('button.mejiro-selection-handle', 'touch-action: none', 'border: 0');
    expectRule('button.mejiro-selection-handle', 'background: none');
    expectRule('.mejiro-selection-handle::before', 'border-radius: 50%', 'var(--mejiro-accent)');
    expectRule('.mejiro-selection-handle::before', 'position: absolute');
    expect(pixels('button.mejiro-selection-handle', 'min-width')).toBeGreaterThanOrEqual(44);
    expect(pixels('button.mejiro-selection-handle', 'min-height')).toBeGreaterThanOrEqual(44);
    expectRule('button.mejiro-selection-handle:focus-visible', 'outline');
  });

  it('colours live selection rectangles', () => {
    expectRule('[data-mejiro-selection="live"]', 'var(--mejiro-selection-bg');
  });

  it('floats the selection menu above the page', () => {
    expectRule('.mejiro-selection-menu', 'z-index:', 'border-radius:', 'box-shadow:');
    expectRule('.mejiro-selection-menu', 'var(--mejiro-control-bg)');
    expect(pixels('.mejiro-selection-menu-item', 'min-height')).toBeGreaterThanOrEqual(44);
    expectRule('.mejiro-selection-menu-colors', 'display: flex');
  });

  it('keeps the colour swatches round 44px targets', () => {
    expectRule('button.mejiro-selection-menu-color', 'border-radius: 50%');
    expect(pixels('button.mejiro-selection-menu-color', 'min-width')).toBeGreaterThanOrEqual(44);
    expect(pixels('button.mejiro-selection-menu-color', 'min-height')).toBeGreaterThanOrEqual(44);
  });

  it('shows a focus ring on every control it adds', () => {
    for (const name of [
      '.mejiro-reader-list-main',
      '.mejiro-reader-list-remove',
      '.mejiro-reader-back',
      '.mejiro-selection-menu-item',
      'button.mejiro-selection-menu-color',
    ]) {
      expectRule(`${name}:focus-visible`, 'outline');
    }
  });

  it('lays out the note editor', () => {
    expectRule('.mejiro-note-editor', 'display: flex', 'flex-direction: column');
    expectRule('.mejiro-note-editor-actions', 'display: flex');
  });

  it('lays out the sheet header with a 44px close target', () => {
    expectRule('.mejiro-reader-sheet-header', 'display: flex', 'justify-content: space-between');
    expectRule('.mejiro-reader-sheet-title', 'min-width: 0', 'text-overflow: ellipsis');
    expect(pixels('.mejiro-reader-sheet-close', 'min-width')).toBeGreaterThanOrEqual(44);
    expect(pixels('.mejiro-reader-sheet-close', 'min-height')).toBeGreaterThanOrEqual(44);
    expectRule('.mejiro-reader-sheet-close:focus-visible', 'outline');
  });

  it('restyles header buttons for the paper-coloured sheet', () => {
    expectRule(
      '.mejiro-reader-sheet .mejiro-reader-btn',
      'var(--mejiro-ink)',
      'var(--mejiro-control-border)',
    );
    expect(pixels('.mejiro-reader-sheet .mejiro-reader-btn', 'min-height')).toBeGreaterThanOrEqual(
      44,
    );
  });

  it('keeps the surface a positioning context for the menu and note editor', () => {
    expectRule('.mejiro-reader-surface', 'position: relative');
  });

  it('anchors the note editor to the bottom of the surface above the safe area', () => {
    expectRule(
      '.mejiro-reader-surface > .mejiro-note-editor',
      'position: absolute',
      'bottom: calc(8px + env(safe-area-inset-bottom, 0px))',
      'max-height:',
      'overflow-y: auto',
      'z-index:',
    );
  });

  it('defines the search highlight colour on the reader root', () => {
    expectRule(':where(.mejiro-reader)', '--mejiro-search-bg: rgba(255, 138, 0, 0.4)');
  });

  it('positions highlight rectangles and handles against the page content box', () => {
    expectRule('.mejiro-reader-page-clip', 'position: relative');
  });

  it('lets the header actions scroll instead of overlapping the title on narrow screens', () => {
    expectRule('.mejiro-reader-header-actions', 'min-width: 0', 'overflow-x: auto');
    expectRule('.mejiro-reader-header-actions > *', 'flex-shrink: 0');
    expectRule('.mejiro-reader-stats', 'display: none');
  });

  it('turns off transitions it adds under reduced motion', () => {
    const blocks = css.split('@media (prefers-reduced-motion: reduce)').slice(1);
    const all = blocks.join('\n');
    for (const name of ['.mejiro-reader-sheet', '.mejiro-selection-menu']) {
      expect(all, name).toContain(name);
    }
    expect(all).toMatch(/\.mejiro-reader-sheet[\s\S]*?transition: none/u);
  });
});
