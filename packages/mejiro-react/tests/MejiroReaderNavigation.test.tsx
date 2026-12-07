// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { Annotation, Bookmark } from '@libraz/mejiro';
import { excerptAt } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enMessages, formatMessage } from '../src/i18n.js';
import { MejiroReader, type MejiroReaderHandle } from '../src/MejiroReader.js';
import { measurableReaderSurface } from './helpers/fixtures.js';

let restoreSurface: () => void = () => {};
beforeEach(() => {
  restoreSurface = measurableReaderSurface();
});
afterEach(() => restoreSurface());

/** Three chapters; the first runs over several spreads. "灯台" occurs once in each. */
function book(): EpubBook {
  return {
    title: 'Navigation Book',
    author: 'Author',
    chapters: [
      {
        title: 'Opening',
        paragraphs: Array.from({ length: 12 }, (_, i) => ({
          text: `${i === 0 ? '灯台' : ''}${`段落${i}。`.repeat(60)}`,
          inlineAnnotations: [],
        })),
      },
      { title: 'Middle', paragraphs: [{ text: '中の章に灯台がある。', inlineAnnotations: [] }] },
      {
        title: 'Closing',
        paragraphs: [{ text: '終わりの章。灯台を見た。', inlineAnnotations: [] }],
      },
    ],
  };
}

async function ready(container: HTMLElement): Promise<void> {
  await waitFor(() => expect(container.querySelector('.mejiro-reader-spread')).not.toBeNull());
}

function rootOf(container: HTMLElement): HTMLElement {
  return container.querySelector('.mejiro-reader') as HTMLElement;
}

/** The button whose text is exactly `text`. */
function button(container: Element, text: string): HTMLButtonElement {
  const found = Array.from(container.querySelectorAll('button')).find(
    (b) => b.textContent === text,
  );
  if (!found) throw new Error(`no button "${text}"`);
  return found;
}

function sheets(container: Element): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('aside.mejiro-reader-sheet'));
}

async function chapterIs(ref: { current: MejiroReaderHandle | null }, n: number): Promise<void> {
  await waitFor(() => expect(ref.current?.getSpreadPosition().chapterIndex).toBe(n));
}

/** Calls `goBack` and waits until it settles; the reader re-renders on the way, so not inside one `act`. */
async function goBack(ref: { current: MejiroReaderHandle | null }): Promise<void> {
  let settled = false;
  act(() => {
    void ref.current?.goBack().then(() => {
      settled = true;
    });
  });
  await waitFor(() => expect(settled).toBe(true));
}

function chapterSelect(container: Element): HTMLSelectElement {
  return container.querySelector('.mejiro-reader-chapter-nav select') as HTMLSelectElement;
}

describe('MejiroReader (React) — header and sheets', () => {
  it('draws no header, sheet or back button without the navigation props', async () => {
    const { container } = render(<MejiroReader epub={book()} />);
    await ready(container);

    expect(container.querySelector('.mejiro-reader-header')).toBeNull();
    expect(sheets(container)).toHaveLength(0);
    expect(container.querySelector('.mejiro-reader-back')).toBeNull();
    expect(container.querySelector('.mejiro-reader-footer')).toBeNull();
  });

  it('draws the header with the sheet buttons when neither title nor logo is given', async () => {
    const { container } = render(
      <MejiroReader
        epub={book()}
        features={{ bookmarks: true, search: true, annotationList: true }}
      />,
    );
    await ready(container);
    const header = container.querySelector('.mejiro-reader-header') as HTMLElement;

    expect(header).not.toBeNull();
    expect(header.querySelector('.mejiro-reader-logo')).toBeNull();
    for (const label of [
      enMessages.bookmarksButton,
      enMessages.searchButton,
      enMessages.annotationsButton,
    ]) {
      expect(button(header, label)).toBeTruthy();
    }
  });

  it('draws only the buttons whose sheet is shown', async () => {
    const { container } = render(<MejiroReader epub={book()} features={{ search: true }} />);
    await ready(container);
    const header = container.querySelector('.mejiro-reader-header') as HTMLElement;

    expect(button(header, enMessages.searchButton)).toBeTruthy();
    expect(() => button(header, enMessages.bookmarksButton)).toThrow();
    expect(() => button(header, enMessages.annotationsButton)).toThrow();
  });

  it('shows one sheet at a time and closes it from its button, the close button and Escape', async () => {
    const { container } = render(
      <MejiroReader
        epub={book()}
        features={{ bookmarks: true, search: true, annotationList: true }}
      />,
    );
    await ready(container);
    const header = container.querySelector('.mejiro-reader-header') as HTMLElement;

    fireEvent.click(button(header, enMessages.bookmarksButton));
    expect(sheets(container)).toHaveLength(1);
    expect(sheets(container)[0].getAttribute('aria-label')).toBe(enMessages.bookmarksTitle);
    expect(button(header, enMessages.bookmarksButton).className).toContain('is-active');

    fireEvent.click(button(header, enMessages.searchButton));
    expect(sheets(container)).toHaveLength(1);
    expect(sheets(container)[0].getAttribute('aria-label')).toBe(enMessages.searchTitle);
    expect(sheets(container)[0].querySelector('.mejiro-reader-search-input')).not.toBeNull();

    fireEvent.click(button(header, enMessages.searchButton));
    expect(sheets(container)).toHaveLength(0);

    fireEvent.click(button(header, enMessages.annotationsButton));
    expect(sheets(container)[0].getAttribute('aria-label')).toBe(enMessages.annotationsTitle);
    fireEvent.keyDown(rootOf(container), { key: 'Escape' });
    expect(sheets(container)).toHaveLength(0);

    fireEvent.click(button(header, enMessages.annotationsButton));
    const close = sheets(container)[0].querySelector(
      `button[aria-label="${enMessages.closePanel}"]`,
    ) as HTMLButtonElement;
    fireEvent.click(close);
    expect(sheets(container)).toHaveLength(0);
  });
});

describe('MejiroReader (React) — bookmarks', () => {
  it('bookmarks the current position with the excerpt there', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const onBookmarkAdd = vi.fn();
    const epub = book();
    const { container } = render(
      <MejiroReader
        ref={ref}
        epub={epub}
        onBookmarkAdd={onBookmarkAdd}
        features={{ bookmarks: true }}
      />,
    );
    await ready(container);
    act(() => ref.current?.goToSpread(1));
    const anchor = ref.current?.getAnchor();
    expect(anchor).not.toBeNull();
    if (!anchor) return;

    fireEvent.click(button(container, enMessages.bookmarksButton));
    fireEvent.click(button(sheets(container)[0], enMessages.bookmarkAdd));

    expect(onBookmarkAdd).toHaveBeenCalledTimes(1);
    expect(onBookmarkAdd).toHaveBeenCalledWith({
      chapterIndex: 0,
      paragraphIndex: anchor.paragraphIndex,
      charIndex: anchor.charIndex,
      excerpt: excerptAt(epub.chapters[0], anchor),
    });
  });

  it('opens a listed bookmark and removes one by id', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const onBookmarkRemove = vi.fn();
    const bookmarks: Bookmark[] = [
      { id: 'b1', chapterIndex: 2, paragraphIndex: 0, charIndex: 0, excerpt: 'closing mark' },
    ];
    const { container } = render(
      <MejiroReader
        ref={ref}
        epub={book()}
        bookmarks={bookmarks}
        onBookmarkRemove={onBookmarkRemove}
        features={{ bookmarks: true }}
      />,
    );
    await ready(container);
    fireEvent.click(button(container, enMessages.bookmarksButton));
    const sheet = sheets(container)[0];

    expect(sheet.querySelectorAll('.mejiro-reader-list-item')).toHaveLength(1);
    fireEvent.click(sheet.querySelector('.mejiro-reader-list-main') as HTMLElement);
    await chapterIs(ref, 2);

    fireEvent.click(
      sheets(container)[0].querySelector('.mejiro-reader-list-remove') as HTMLElement,
    );
    expect(onBookmarkRemove).toHaveBeenCalledWith('b1');
  });

  it('offers no remove control without onBookmarkRemove and no add button without onBookmarkAdd', async () => {
    const bookmarks: Bookmark[] = [{ id: 'b1', chapterIndex: 1, paragraphIndex: 0, charIndex: 0 }];
    const { container } = render(
      <MejiroReader epub={book()} bookmarks={bookmarks} features={{ bookmarks: true }} />,
    );
    await ready(container);
    fireEvent.click(button(container, enMessages.bookmarksButton));
    const sheet = sheets(container)[0];

    expect(sheet.querySelector('.mejiro-reader-list-remove')).toBeNull();
    expect(() => button(sheet, enMessages.bookmarkAdd)).toThrow();
  });
});

describe('MejiroReader (React) — search', () => {
  it('searches every chapter after the input settles and lists the hits', async () => {
    const { container } = render(<MejiroReader epub={book()} features={{ search: true }} />);
    await ready(container);
    fireEvent.click(button(container, enMessages.searchButton));
    const input = container.querySelector('.mejiro-reader-search-input') as HTMLInputElement;

    fireEvent.change(input, { target: { value: '灯台' } });
    expect(
      container.querySelectorAll('.mejiro-reader-sheet .mejiro-reader-list-item'),
    ).toHaveLength(0);

    await waitFor(() =>
      expect(
        container.querySelectorAll('.mejiro-reader-sheet .mejiro-reader-list-item'),
      ).toHaveLength(3),
    );
    expect(container.querySelector('.mejiro-reader-search-count')?.textContent).toBe(
      formatMessage(enMessages.searchResultCount, { count: 3 }),
    );
    const chapters = Array.from(
      container.querySelectorAll('.mejiro-reader-sheet .mejiro-reader-list-chapter'),
    ).map((el) => el.textContent);
    expect(chapters).toEqual(['Opening', 'Middle', 'Closing']);
  });

  it('opens a hit, marks it with the search background, and drops the mark on the next move', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(
      <MejiroReader ref={ref} epub={book()} features={{ search: true }} />,
    );
    await ready(container);
    fireEvent.click(button(container, enMessages.searchButton));
    fireEvent.change(container.querySelector('.mejiro-reader-search-input') as HTMLElement, {
      target: { value: '灯台' },
    });
    await waitFor(() =>
      expect(
        container.querySelectorAll('.mejiro-reader-sheet .mejiro-reader-list-main'),
      ).toHaveLength(3),
    );
    const marked = () =>
      Array.from(container.querySelectorAll<HTMLElement>('.mejiro-selection-rect')).filter((el) =>
        (el.getAttribute('style') ?? '').includes('var(--mejiro-search-bg)'),
      );

    fireEvent.click(
      container.querySelectorAll('.mejiro-reader-sheet .mejiro-reader-list-main')[0] as HTMLElement,
    );
    await waitFor(() => expect(marked().length).toBeGreaterThan(0));
    expect(ref.current?.getSpreadPosition()).toMatchObject({ chapterIndex: 0, spreadIndex: 0 });

    fireEvent.keyDown(rootOf(container), { key: 'ArrowLeft' });
    await waitFor(() => expect(ref.current?.getSpreadPosition().spreadIndex).toBe(1));
    fireEvent.keyDown(rootOf(container), { key: 'ArrowRight' });
    await waitFor(() => expect(ref.current?.getSpreadPosition().spreadIndex).toBe(0));
    expect(marked()).toHaveLength(0);
  });

  it('opens the hit in another chapter', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(
      <MejiroReader ref={ref} epub={book()} features={{ search: true }} />,
    );
    await ready(container);
    fireEvent.click(button(container, enMessages.searchButton));
    fireEvent.change(container.querySelector('.mejiro-reader-search-input') as HTMLElement, {
      target: { value: '灯台' },
    });
    await waitFor(() =>
      expect(
        container.querySelectorAll('.mejiro-reader-sheet .mejiro-reader-list-main'),
      ).toHaveLength(3),
    );

    fireEvent.click(
      container.querySelectorAll('.mejiro-reader-sheet .mejiro-reader-list-main')[2] as HTMLElement,
    );
    await chapterIs(ref, 2);
    expect(ref.current?.getAnchor()).toEqual({ chapterIndex: 2, paragraphIndex: 0, charIndex: 0 });
    expect(ref.current?.canGoBack()).toBe(true);
  });
});

describe('MejiroReader (React) — highlight and note list', () => {
  it('lists only annotations with an id, opens one and removes one by id', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const onAnnotationRemove = vi.fn();
    const withId: Annotation = {
      id: 'a1',
      chapterIndex: 2,
      start: { paragraphIndex: 0, charIndex: 6 },
      end: { paragraphIndex: 0, charIndex: 8 },
      color: 'red',
      note: 'lighthouse',
    };
    const { container } = render(
      <MejiroReader
        ref={ref}
        epub={book()}
        annotations={[
          withId,
          {
            chapterIndex: 1,
            start: { paragraphIndex: 0, charIndex: 0 },
            end: { paragraphIndex: 0, charIndex: 2 },
          },
        ]}
        onAnnotationRemove={onAnnotationRemove}
        features={{ annotationList: true }}
      />,
    );
    await ready(container);
    fireEvent.click(button(container, enMessages.annotationsButton));
    const sheet = sheets(container)[0];

    expect(sheet.querySelectorAll('.mejiro-reader-list-item')).toHaveLength(1);
    expect(sheet.querySelector('.mejiro-reader-list-note')?.textContent).toBe('lighthouse');

    fireEvent.click(sheet.querySelector('.mejiro-reader-list-main') as HTMLElement);
    await chapterIs(ref, 2);
    expect(ref.current?.getAnchor()).toEqual({ chapterIndex: 2, paragraphIndex: 0, charIndex: 0 });
    expect(ref.current?.canGoBack()).toBe(true);

    fireEvent.click(
      sheets(container)[0].querySelector('.mejiro-reader-list-remove') as HTMLElement,
    );
    expect(onAnnotationRemove).toHaveBeenCalledWith('a1');
  });
});

describe('MejiroReader (React) — going back', () => {
  it('returns through the positions jumps left, newest first, and never through page turns', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const bookmarks: Bookmark[] = [{ id: 'b1', chapterIndex: 2, paragraphIndex: 0, charIndex: 0 }];
    const { container } = render(
      <MejiroReader
        ref={ref}
        epub={book()}
        title="T"
        bookmarks={bookmarks}
        features={{ bookmarks: true }}
      />,
    );
    await ready(container);
    act(() => ref.current?.goToSpread(1));
    fireEvent.keyDown(rootOf(container), { key: 'ArrowLeft' });
    await waitFor(() => expect(ref.current?.getSpreadPosition().spreadIndex).toBe(2));
    expect(ref.current?.canGoBack()).toBe(false);
    expect(container.querySelector('.mejiro-reader-back')).toBeNull();
    const left = ref.current?.getAnchor();

    fireEvent.click(button(container, enMessages.bookmarksButton));
    fireEvent.click(sheets(container)[0].querySelector('.mejiro-reader-list-main') as HTMLElement);
    await chapterIs(ref, 2);
    fireEvent.change(chapterSelect(container), { target: { value: '1' } });
    await chapterIs(ref, 1);
    expect(ref.current?.canGoBack()).toBe(true);

    const back = container.querySelector('button.mejiro-reader-back') as HTMLButtonElement;
    expect(back.textContent).toBe(enMessages.goBack);
    fireEvent.click(back);
    await chapterIs(ref, 2);
    expect(ref.current?.getAnchor()).toEqual({ chapterIndex: 2, paragraphIndex: 0, charIndex: 0 });

    await goBack(ref);
    await chapterIs(ref, 0);
    await waitFor(() => expect(ref.current?.getAnchor()).toEqual(left));
    expect(ref.current?.canGoBack()).toBe(false);
    expect(container.querySelector('.mejiro-reader-back')).toBeNull();
  });

  it('remembers a slider jump and draws the back button in the bar without the slider', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const epub = book();
    const { container, rerender } = render(
      <MejiroReader ref={ref} epub={epub} features={{ pageSlider: true }} />,
    );
    await ready(container);

    fireEvent.change(container.querySelector('.mejiro-reader-page-slider-input') as HTMLElement, {
      target: { value: '1000' },
    });
    await chapterIs(ref, 2);
    expect(ref.current?.canGoBack()).toBe(true);

    rerender(<MejiroReader ref={ref} epub={epub} />);
    const footer = container.querySelector('.mejiro-reader-body + footer.mejiro-reader-footer');
    expect(footer).not.toBeNull();
    expect(footer?.querySelector('button.mejiro-reader-back')).not.toBeNull();
    expect(footer?.querySelector('.mejiro-reader-page-slider')).toBeNull();
  });

  it('keeps at most 20 positions', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(<MejiroReader ref={ref} epub={book()} title="T" />);
    await ready(container);

    for (let i = 1; i <= 21; i++) {
      fireEvent.change(chapterSelect(container), { target: { value: String(i % 2) } });
      await chapterIs(ref, i % 2);
    }
    for (let i = 0; i < 20; i++) {
      expect(ref.current?.canGoBack()).toBe(true);
      await goBack(ref);
    }
    expect(ref.current?.canGoBack()).toBe(false);
  });

  it('forgets every position when the book changes', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const { container, rerender } = render(<MejiroReader ref={ref} epub={book()} title="T" />);
    await ready(container);
    fireEvent.change(chapterSelect(container), { target: { value: '2' } });
    await chapterIs(ref, 2);
    expect(ref.current?.canGoBack()).toBe(true);

    rerender(<MejiroReader ref={ref} epub={book()} title="T" />);

    expect(ref.current?.canGoBack()).toBe(false);
    expect(container.querySelector('.mejiro-reader-back')).toBeNull();
  });

  it('resolves goBack at once with nothing to return to', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(<MejiroReader ref={ref} epub={book()} />);
    await ready(container);

    await goBack(ref);
    expect(ref.current?.getSpreadPosition().chapterIndex).toBe(0);
  });
});
