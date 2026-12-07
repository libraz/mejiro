// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { MejiroReaderPreferences } from '@libraz/mejiro';
import type { FitPageSizeOptions } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { enMessages } from '../src/i18n.js';
import {
  MejiroReader,
  type MejiroReaderHandle,
  type MejiroReaderSettingsSlot,
} from '../src/MejiroReader.js';
import { measurableReaderSurface } from './helpers/fixtures.js';

let restoreSurface: () => void = () => {};
beforeEach(() => {
  restoreSurface = measurableReaderSurface();
});
afterEach(() => restoreSurface());

/** Three chapters; the first runs over several spreads. */
function book(): EpubBook {
  return {
    title: 'Chrome Book',
    author: 'Author',
    chapters: [
      {
        title: 'Opening',
        paragraphs: Array.from({ length: 12 }, (_, i) => ({
          text: `段落${i}。`.repeat(60),
          inlineAnnotations: [],
        })),
      },
      { title: 'Middle', paragraphs: [{ text: '中の章。', inlineAnnotations: [] }] },
      { title: 'Closing', paragraphs: [{ text: '終わりの章。', inlineAnnotations: [] }] },
    ],
  };
}

async function ready(container: HTMLElement): Promise<void> {
  await waitFor(() => expect(container.querySelector('.mejiro-reader-spread')).not.toBeNull());
}

function rootOf(container: HTMLElement): HTMLElement {
  return container.querySelector('.mejiro-reader') as HTMLElement;
}

function control(container: Element, key: string): HTMLInputElement {
  return container.querySelector(`[id$="-${key}"]`) as HTMLInputElement;
}

function turnSelect(container: Element): HTMLSelectElement {
  return container.querySelector(
    `select[aria-label="${enMessages.settingsTurnEffect}"]`,
  ) as HTMLSelectElement;
}

describe('MejiroReader (React) — defaults without the reader chrome props', () => {
  it('keeps the root, the spread and the running head as they were', async () => {
    const { container } = render(<MejiroReader epub={book()} />);
    await ready(container);
    const root = rootOf(container);

    expect(root.hasAttribute('style')).toBe(false);
    expect(root.hasAttribute('data-mejiro-paper-texture')).toBe(false);
    expect(root.hasAttribute('data-mejiro-custom-paper')).toBe(false);
    expect(container.querySelector('.mejiro-turn')).toBeNull();
    expect(container.querySelector('.mejiro-reader-footer')).toBeNull();
    expect(container.querySelector('.mejiro-reader-page-furniture')).toBeNull();
    expect(container.querySelectorAll('.mejiro-reader-page-header')).toHaveLength(2);
    expect(container.querySelector('.mejiro-reader-surface > .mejiro-reader-book')).not.toBeNull();
  });

  it('adds the page-turn, paper and margin groups to the built-in settings panel', async () => {
    const { container } = render(<MejiroReader epub={book()} />);
    await ready(container);
    const titles = Array.from(
      container.querySelectorAll('.mejiro-reader-settings-group-title'),
    ).map((title) => title.textContent);

    expect(titles).toEqual([
      enMessages.settingsFont,
      enMessages.settingsLayout,
      enMessages.settingsTurnEffect,
      enMessages.settingsPaper,
      enMessages.settingsMargins,
    ]);
    expect(turnSelect(container).value).toBe('fade');
  });
});

describe('MejiroReader (React) — preferences', () => {
  it('keeps uncontrolled preferences and wraps the spread in the turn layer for curl', async () => {
    const { container } = render(<MejiroReader epub={book()} />);
    await ready(container);

    fireEvent.change(turnSelect(container), { target: { value: 'curl' } });

    const layer = container.querySelector('.mejiro-turn') as HTMLElement;
    expect(layer).not.toBeNull();
    expect(layer.dataset.mejiroTurnEffect).toBe('curl');
    expect(layer.dataset.mejiroTurnPhase).toBe('idle');
    expect(layer.querySelector('.mejiro-turn-current .mejiro-reader-book')).not.toBeNull();
    expect(turnSelect(container).value).toBe('curl');

    fireEvent.change(turnSelect(container), { target: { value: 'fade' } });
    expect(container.querySelector('.mejiro-turn')).toBeNull();
  });

  it('starts from the preferences prop and reports changes when controlled', async () => {
    const onPreferencesChange = vi.fn();
    const preferences: MejiroReaderPreferences = { turnEffect: 'slide', paperTexture: 'laid' };
    const epub = book();
    const { container, rerender } = render(
      <MejiroReader
        epub={epub}
        preferences={preferences}
        onPreferencesChange={onPreferencesChange}
      />,
    );
    await ready(container);
    expect(turnSelect(container).value).toBe('slide');

    fireEvent.change(turnSelect(container), { target: { value: 'none' } });

    expect(onPreferencesChange).toHaveBeenCalledWith({ turnEffect: 'none', paperTexture: 'laid' });
    expect(turnSelect(container).value).toBe('slide');
    expect(container.querySelector('.mejiro-turn')?.getAttribute('data-mejiro-turn-effect')).toBe(
      'slide',
    );

    rerender(
      <MejiroReader
        epub={epub}
        preferences={{ turnEffect: 'none', paperTexture: 'laid' }}
        onPreferencesChange={onPreferencesChange}
      />,
    );
    expect(container.querySelector('.mejiro-turn')?.getAttribute('data-mejiro-turn-effect')).toBe(
      'none',
    );
  });

  it('turns curl into none under prefers-reduced-motion once mounted', async () => {
    const media = vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query.includes('prefers-reduced-motion'),
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    onTestFinished(() => media.mockRestore());
    const { container } = render(
      <MejiroReader epub={book()} preferences={{ turnEffect: 'curl' }} />,
    );
    await ready(container);

    expect(container.querySelector('.mejiro-turn')?.getAttribute('data-mejiro-turn-effect')).toBe(
      'none',
    );
    expect(media).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
  });

  it('draws no turn layer in scroll mode', async () => {
    const { container } = render(
      <MejiroReader epub={book()} mode="scroll" preferences={{ turnEffect: 'curl' }} />,
    );
    await waitFor(() => expect(container.querySelector('.mejiro-reader-page')).not.toBeNull());
    expect(container.querySelector('.mejiro-turn')).toBeNull();
  });
});

describe('MejiroReader (React) — paper', () => {
  it('writes paper and ink colors after the theme override and marks the root', async () => {
    const { container } = render(
      <MejiroReader
        epub={book()}
        theme={{ name: 'light', override: { '--mejiro-bg-paper': '#000000', '--x': '1' } }}
        preferences={{ paperColor: '#f4ecd8', inkColor: '#333333', paperTexture: 'none' }}
      />,
    );
    await ready(container);
    const root = rootOf(container);

    expect(root.style.getPropertyValue('--mejiro-bg-paper')).toBe('#f4ecd8');
    expect(root.style.getPropertyValue('--mejiro-ink')).toBe('#333333');
    expect(root.style.getPropertyValue('--x')).toBe('1');
    expect(root.getAttribute('data-mejiro-paper-texture')).toBe('none');
    expect(root.hasAttribute('data-mejiro-custom-paper')).toBe(true);
  });

  it('marks the root for an ink color alone and ignores values that are not strings', async () => {
    const epub = book();
    const { container, rerender } = render(
      <MejiroReader epub={epub} preferences={{ inkColor: '#222222' }} />,
    );
    await ready(container);
    expect(rootOf(container).hasAttribute('data-mejiro-custom-paper')).toBe(true);

    const invalid = { paperColor: 7, paperTexture: false } as unknown as MejiroReaderPreferences;
    rerender(<MejiroReader epub={epub} preferences={invalid} onPreferencesChange={() => {}} />);
    const root = rootOf(container);
    expect(root.hasAttribute('style')).toBe(false);
    expect(root.hasAttribute('data-mejiro-custom-paper')).toBe(false);
    expect(root.hasAttribute('data-mejiro-paper-texture')).toBe(false);
  });

  it('ignores empty paper and ink colors like missing ones', async () => {
    const { container } = render(
      <MejiroReader epub={book()} preferences={{ paperColor: '', inkColor: '' }} />,
    );
    await ready(container);
    const root = rootOf(container);
    expect(root.style.getPropertyValue('--mejiro-bg-paper')).toBe('');
    expect(root.style.getPropertyValue('--mejiro-ink')).toBe('');
    expect(root.hasAttribute('data-mejiro-custom-paper')).toBe(false);
  });

  it('applies a paper color picked in the settings panel', async () => {
    const { container } = render(<MejiroReader epub={book()} />);
    await ready(container);

    fireEvent.change(control(container, 'paperColor'), { target: { value: '#112233' } });

    expect(rootOf(container).style.getPropertyValue('--mejiro-bg-paper')).toBe('#112233');
  });
});

describe('MejiroReader (React) — margins', () => {
  it('layers a margin edit over pageGeometry and writes only the edited CSS variables', async () => {
    const pageGeometry: FitPageSizeOptions = { paddingY: 30 };
    const { container } = render(<MejiroReader epub={book()} pageGeometry={pageGeometry} />);
    await ready(container);
    const root = rootOf(container);
    expect(control(container, 'paddingY').value).toBe('30');
    expect(root.style.getPropertyValue('--mejiro-page-pad-x')).toBe('');

    fireEvent.change(control(container, 'paddingX'), { target: { value: '24' } });

    await waitFor(() => expect(root.style.getPropertyValue('--mejiro-page-pad-x')).toBe('24px'));
    expect(root.style.getPropertyValue('--mejiro-page-pad-y')).toBe('30px');
    expect(root.style.getPropertyValue('--mejiro-page-pad-bottom')).toBe('');
    expect(control(container, 'paddingX').value).toBe('24');
  });

  it('shows the margins the layout drew where nothing sets them', async () => {
    const ref = createRef<MejiroReaderHandle>();
    let slot: MejiroReaderSettingsSlot | undefined;
    const { container } = render(
      <MejiroReader
        ref={ref}
        epub={book()}
        renderSettings={(s) => {
          slot = s;
          return null;
        }}
      />,
    );
    await ready(container);

    expect(slot?.pagePadding).toEqual({ paddingX: 52, paddingY: 56, paddingBottom: 40 });
  });

  it('hands a margin edit to onPageGeometryChange and follows the prop', async () => {
    const onPageGeometryChange = vi.fn();
    const pageGeometry: FitPageSizeOptions = { gutterOffset: 0, paddingY: 30 };
    const { container, rerender } = render(
      <MejiroReader
        epub={book()}
        pageGeometry={pageGeometry}
        onPageGeometryChange={onPageGeometryChange}
      />,
    );
    await ready(container);

    fireEvent.change(control(container, 'paddingBottom'), { target: { value: '18' } });

    expect(onPageGeometryChange).toHaveBeenCalledWith({
      gutterOffset: 0,
      paddingY: 30,
      paddingBottom: 18,
    });
    const root = rootOf(container);
    expect(root.style.getPropertyValue('--mejiro-page-pad-bottom')).toBe('');

    rerender(
      <MejiroReader
        epub={book()}
        pageGeometry={{ gutterOffset: 0, paddingY: 30, paddingBottom: 18 }}
        onPageGeometryChange={onPageGeometryChange}
      />,
    );
    expect(root.style.getPropertyValue('--mejiro-page-pad-bottom')).toBe('18px');
  });
});

describe('MejiroReader (React) — settings slot', () => {
  it('passes the preferences and margins with their updaters', async () => {
    let slot: MejiroReaderSettingsSlot | undefined;
    const { container } = render(
      <MejiroReader
        epub={book()}
        preferences={{ paperTexture: 'laid' }}
        renderSettings={(s) => {
          slot = s;
          return null;
        }}
      />,
    );
    await ready(container);
    expect(slot?.preferences).toEqual({ paperTexture: 'laid' });

    act(() => slot?.updatePreferences({ turnEffect: 'slide' }));
    expect(slot?.preferences).toEqual({ paperTexture: 'laid', turnEffect: 'slide' });
    expect(container.querySelector('.mejiro-turn')?.getAttribute('data-mejiro-turn-effect')).toBe(
      'slide',
    );

    act(() => slot?.updatePagePadding({ paddingX: 10 }));
    expect(slot?.pagePadding.paddingX).toBe(10);
    expect(rootOf(container).style.getPropertyValue('--mejiro-page-pad-x')).toBe('10px');
  });
});

describe('MejiroReader (React) — page furniture', () => {
  it('replaces the running head with the declared header and adds the footer', async () => {
    const { container } = render(
      <MejiroReader
        epub={book()}
        pageFurniture={{
          header: { left: ['pageNumber', 'bookTitle'], right: ['chapterTitle'] },
          footer: { right: ['percent', 'remainingPageCount'] },
        }}
      />,
    );
    await ready(container);

    expect(container.querySelector('.mejiro-reader-page-header')).toBeNull();
    const right = container.querySelector('.mejiro-reader-page--right') as HTMLElement;
    const left = container.querySelector('.mejiro-reader-page--left') as HTMLElement;
    const text = (page: HTMLElement, line: string, side: string) =>
      page.querySelector(
        `.mejiro-reader-page-furniture--${line} .mejiro-reader-page-furniture-${side}`,
      )?.textContent;
    expect(text(right, 'header', 'left')).toBe('1　Chrome Book');
    expect(text(right, 'header', 'right')).toBe('Opening');
    expect(text(left, 'header', 'left')).toBe('2　Chrome Book');
    expect(text(right, 'footer', 'left')).toBe('');
    expect(text(right, 'footer', 'right')).toMatch(/^0%　Pages left: \d+$/);
  });

  it('prints the clock once mounted', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 0, 2, 9, 5) });
    onTestFinished(() => vi.useRealTimers());
    const { container } = render(
      <MejiroReader epub={book()} locale="en" pageFurniture={{ footer: { left: ['clock'] } }} />,
    );
    await ready(container);
    const expected = new Intl.DateTimeFormat('en', { hour: '2-digit', minute: '2-digit' }).format(
      new Date(2026, 0, 2, 9, 5),
    );

    await waitFor(() =>
      expect(
        container.querySelector(
          '.mejiro-reader-page--right .mejiro-reader-page-furniture--footer .mejiro-reader-page-furniture-left',
        )?.textContent,
      ).toBe(expected),
    );
    expect(container.querySelector('.mejiro-reader-page-header')).not.toBeNull();
  });
});

describe('MejiroReader (React) — page slider', () => {
  it('draws the bar after the body with the progress label', async () => {
    const { container } = render(<MejiroReader epub={book()} features={{ pageSlider: true }} />);
    await ready(container);

    const footer = container.querySelector('.mejiro-reader-body + footer.mejiro-reader-footer');
    expect(footer).not.toBeNull();
    const input = footer?.querySelector('.mejiro-reader-page-slider-input') as HTMLInputElement;
    expect(input.value).toBe('0');
    expect(input.getAttribute('dir')).toBe('rtl');
    expect(input.getAttribute('aria-valuetext')).toMatch(/^0%　1 \/ \d+$/);
  });

  it('opens the position a released slider names', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(
      <MejiroReader ref={ref} epub={book()} features={{ pageSlider: true }} />,
    );
    await ready(container);
    const input = container.querySelector('.mejiro-reader-page-slider-input') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '1000' } });

    await waitFor(() => expect(ref.current?.getSpreadPosition().chapterIndex).toBe(2));
    await waitFor(() => expect(input.value).not.toBe('0'));
  });
});

describe('MejiroReader (React) — tap zones', () => {
  it('passes the zone width and actions to the spread', async () => {
    const { container } = render(
      <MejiroReader epub={book()} tapZones={{ sideRatio: 0.3, right: 'none' }} />,
    );
    await ready(container);
    const zones = container.querySelectorAll<HTMLElement>('.mejiro-reader-nav-zone');

    expect(zones).toHaveLength(1);
    expect(zones[0].getAttribute('aria-label')).toBe(enMessages.nextSpread);
    expect(zones[0].style.getPropertyValue('--mejiro-tap-zone-width')).toBe('30%');
  });
});
