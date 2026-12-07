// @vitest-environment happy-dom

import type { BookSearchMatch } from '@libraz/mejiro/book';
import { fireEvent, render } from '@testing-library/vue';
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { jaMessages, MejiroI18nProvider } from '../src/i18n.js';
import { MejiroSearchPanel } from '../src/MejiroSearchPanel.js';
import { fakeEpub } from './helpers/fixtures.js';

function hit(chapterIndex: number, match = 'cat'): BookSearchMatch {
  return {
    chapterIndex,
    paragraphIndex: 0,
    startIndex: 3,
    endIndex: 6,
    match,
    before: 'the ',
    after: ' sat',
  };
}

function input(container: Element): HTMLInputElement {
  return container.querySelector('input[type="search"]') as HTMLInputElement;
}

function panel(props: { query?: string; matches?: BookSearchMatch[]; epub?: unknown } = {}) {
  return { query: '', matches: [], epub: fakeEpub(), ...props };
}

describe('MejiroSearchPanel (Vue)', () => {
  it('renders a search field with an accessible name', () => {
    const { container } = render(MejiroSearchPanel, { props: panel() });
    expect(input(container).getAttribute('aria-label')).toBe('Search in book');
    expect(input(container).getAttribute('placeholder')).toBe('Enter a word to find');
  });

  it('reports typed text', async () => {
    const { container, emitted } = render(MejiroSearchPanel, { props: panel() });
    await fireEvent.update(input(container), 'cat');
    expect(emitted()['update:query']).toEqual([['cat']]);
  });

  it('holds back the query until composition ends', async () => {
    const { container, emitted } = render(MejiroSearchPanel, { props: panel() });
    const el = input(container);
    await fireEvent.compositionStart(el);
    await fireEvent.update(el, 'ね');
    await fireEvent.update(el, 'ねこ');
    expect(emitted()['update:query']).toBeUndefined();
    expect(el.value).toBe('ねこ');

    await fireEvent.compositionEnd(el);
    expect(emitted()['update:query']).toEqual([['ねこ']]);
  });

  it('does not repeat a query already reported at composition end', async () => {
    const { container, emitted } = render(MejiroSearchPanel, { props: panel() });
    const el = input(container);
    await fireEvent.compositionStart(el);
    await fireEvent.update(el, '猫');
    await fireEvent.compositionEnd(el);
    await fireEvent.update(el, '猫');
    expect(emitted()['update:query']).toHaveLength(1);
  });

  it('follows the query prop', async () => {
    const { container, rerender } = render(MejiroSearchPanel, { props: panel({ query: 'a' }) });
    expect(input(container).value).toBe('a');
    await rerender({ query: 'b' });
    expect(input(container).value).toBe('b');
  });

  it('names the result list with the search title', () => {
    const { container } = render(MejiroSearchPanel, {
      props: panel({ query: 'cat', matches: [hit(1)] }),
    });
    expect(container.querySelector('ul.mejiro-reader-list')?.getAttribute('aria-label')).toBe(
      'Search in book',
    );
  });

  it('renders each hit as a button with chapter title and marked-up excerpt', () => {
    const { container } = render(MejiroSearchPanel, {
      props: panel({ query: 'cat', matches: [hit(1)] }),
    });
    const items = container.querySelectorAll('.mejiro-reader-list-item');
    expect(items).toHaveLength(1);
    const button = items[0]?.querySelector('button') as HTMLButtonElement;
    expect(button.type).toBe('button');
    expect(button.classList.contains('mejiro-reader-list-main')).toBe(true);
    expect(button.querySelector('.mejiro-reader-list-chapter')?.textContent).toBe('C2');
    const excerpt = button.querySelector('.mejiro-reader-list-excerpt') as HTMLElement;
    expect(excerpt.textContent).toBe('the cat sat');
    expect(excerpt.querySelector('mark.mejiro-reader-search-hit')?.textContent).toBe('cat');
  });

  it('falls back to a numbered title for an untitled chapter', () => {
    const epub = fakeEpub();
    epub.chapters[2] = { paragraphs: [{ text: 'c', inlineAnnotations: [] }] };
    const { container } = render(MejiroSearchPanel, {
      props: panel({ query: 'cat', matches: [hit(2)], epub }),
    });
    expect(container.querySelector('.mejiro-reader-list-chapter')?.textContent).toBe('Chapter 3');
  });

  it('reports the selected match object', async () => {
    const matches = [hit(0), hit(1)];
    const { container, emitted } = render(MejiroSearchPanel, {
      props: panel({ query: 'cat', matches }),
    });
    await fireEvent.click(
      container.querySelectorAll('.mejiro-reader-list-item button')[1] as Element,
    );
    expect(emitted()['match-select']).toEqual([[matches[1]]]);
  });

  it('shows the result count when there are hits', () => {
    const { container } = render(MejiroSearchPanel, {
      props: panel({ query: 'cat', matches: [hit(0), hit(1)] }),
    });
    const count = container.querySelector('.mejiro-reader-search-count');
    expect(count?.textContent).toBe('Results: 2');
    expect(count?.getAttribute('role')).toBe('status');
    expect(container.querySelector('.mejiro-reader-list-empty')).toBeNull();
  });

  it('shows the empty state for a query without hits', () => {
    const { container } = render(MejiroSearchPanel, { props: panel({ query: 'dog' }) });
    expect(container.querySelector('.mejiro-reader-list-empty')?.textContent).toBe(
      'No results for "dog"',
    );
    expect(container.querySelector('.mejiro-reader-search-count')).toBeNull();
  });

  it('shows neither count nor empty state for an empty query', () => {
    const { container } = render(MejiroSearchPanel, { props: panel() });
    expect(container.querySelector('.mejiro-reader-list-empty')).toBeNull();
    expect(container.querySelector('.mejiro-reader-search-count')).toBeNull();
  });

  it('swaps count and empty state on rerender', async () => {
    const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container, rerender } = render(MejiroSearchPanel, {
      props: panel({ query: 'cat', matches: [hit(0)] }),
    });
    await rerender({ matches: [] });
    expect(container.querySelector('.mejiro-reader-list-empty')).not.toBeNull();
    expect(container.querySelector('.mejiro-reader-search-count')).toBeNull();
    expect(warnings).not.toHaveBeenCalled();
    warnings.mockRestore();
  });

  it('forwards root attributes', () => {
    const { container } = render(MejiroSearchPanel, {
      props: panel(),
      attrs: { 'data-testid': 'panel', class: 'extra' },
    });
    const root = container.querySelector('[data-testid="panel"]');
    expect(root?.classList.contains('extra')).toBe(true);
    expect(root?.classList.contains('mejiro-reader-search')).toBe(true);
  });

  it('uses the active message catalog', () => {
    const epub = fakeEpub();
    const Wrapped = defineComponent({
      setup() {
        return () =>
          h(MejiroI18nProvider, { messages: jaMessages }, () => [
            h(MejiroSearchPanel, { query: '犬', matches: [], epub }),
          ]);
      },
    });
    const { container } = render(Wrapped);
    expect(input(container).getAttribute('aria-label')).toBe(jaMessages.searchTitle);
    expect(container.querySelector('.mejiro-reader-list-empty')?.textContent).toBe(
      jaMessages.searchEmpty.replace('{query}', '犬'),
    );
  });
});
