// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { EpubBook } from '@libraz/mejiro/epub';
import { render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { enMessages } from '../src/i18n.js';
import { MejiroReader, type MejiroReaderProps } from '../src/MejiroReader.js';
import { measurableReaderSurface } from './helpers/fixtures.js';

let restoreSurface: () => void = () => {};
beforeEach(() => {
  restoreSurface = measurableReaderSurface();
});
afterEach(() => restoreSurface());

const epub: EpubBook = {
  title: 'Features Book',
  chapters: [{ title: 'One', paragraphs: [{ text: '本文。', inlineAnnotations: [] }] }],
};

async function mount(features?: MejiroReaderProps['features']) {
  const view = render(<MejiroReader epub={epub} title="T" features={features} />);
  await waitFor(() => expect(view.container.querySelector('.mejiro-reader-spread')).not.toBeNull());
  const root = view.container.querySelector('.mejiro-reader') as HTMLElement;
  return {
    root,
    settingsPanel: () => view.container.querySelector('.mejiro-reader-settings-panel'),
    pageIndicator: () => view.container.querySelector('.mejiro-reader-page-indicator'),
    stats: () => view.container.querySelector('.mejiro-reader-stats'),
    bookmarkButton: () =>
      Array.from(view.container.querySelectorAll('button')).find(
        (b) => b.textContent === enMessages.bookmarksButton,
      ) ?? null,
  };
}

describe.each([
  ['absent', undefined],
  ['empty', {}],
])('MejiroReader (React) — features %s', (_name, features) => {
  it('keeps every default', async () => {
    const reader = await mount(features);
    expect(reader.settingsPanel()).not.toBeNull();
    expect(reader.pageIndicator()).not.toBeNull();
    expect(reader.root.tabIndex).toBe(0);
    expect(reader.stats()).toBeNull();
    expect(reader.bookmarkButton()).toBeNull();
  });
});

describe('MejiroReader (React) — features', () => {
  it('turns a default-on feature off', async () => {
    const reader = await mount({ settings: false, pageIndicator: false, keyboard: false });
    expect(reader.settingsPanel()).toBeNull();
    expect(reader.pageIndicator()).toBeNull();
    expect(reader.root.hasAttribute('tabindex')).toBe(false);
  });

  it('turns a default-off feature on and leaves the other defaults', async () => {
    const reader = await mount({ bookmarks: true, stats: true });
    expect(reader.bookmarkButton()).not.toBeNull();
    expect(reader.stats()).not.toBeNull();
    expect(reader.settingsPanel()).not.toBeNull();
    expect(reader.pageIndicator()).not.toBeNull();
  });
});
