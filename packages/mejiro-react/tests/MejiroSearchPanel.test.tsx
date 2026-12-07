// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { BookSearchMatch } from '@libraz/mejiro/book';
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { jaMessages, MejiroI18nProvider } from '../src/i18n.js';
import {
  type MejiroSearchPanelProps,
  MejiroSearchPanel as Panel,
} from '../src/MejiroSearchPanel.js';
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

function MejiroSearchPanel(props: Partial<MejiroSearchPanelProps>) {
  return (
    <Panel
      query=""
      onQueryChange={() => {}}
      onMatchSelect={() => {}}
      matches={[]}
      epub={fakeEpub()}
      {...props}
    />
  );
}

function input(container: HTMLElement): HTMLInputElement {
  return container.querySelector('input[type="search"]') as HTMLInputElement;
}

describe('MejiroSearchPanel (React)', () => {
  it('renders a search field with an accessible name', () => {
    const { container } = render(<MejiroSearchPanel />);
    expect(input(container).getAttribute('aria-label')).toBe('Search in book');
    expect(input(container).getAttribute('placeholder')).toBe('Enter a word to find');
  });

  it('reports typed text', () => {
    const onQueryChange = vi.fn();
    const { container } = render(<MejiroSearchPanel onQueryChange={onQueryChange} />);
    fireEvent.change(input(container), { target: { value: 'cat' } });
    expect(onQueryChange).toHaveBeenCalledExactlyOnceWith('cat');
  });

  it('holds back the query until composition ends', () => {
    const onQueryChange = vi.fn();
    const { container } = render(<MejiroSearchPanel onQueryChange={onQueryChange} />);
    const el = input(container);
    fireEvent.compositionStart(el);
    fireEvent.change(el, { target: { value: 'ね' } });
    fireEvent.change(el, { target: { value: 'ねこ' } });
    expect(onQueryChange).not.toHaveBeenCalled();
    expect(el.value).toBe('ねこ');

    fireEvent.compositionEnd(el);
    expect(onQueryChange).toHaveBeenCalledExactlyOnceWith('ねこ');
  });

  it('does not repeat a query already reported at composition end', () => {
    const onQueryChange = vi.fn();
    const { container } = render(<MejiroSearchPanel onQueryChange={onQueryChange} />);
    const el = input(container);
    fireEvent.compositionStart(el);
    fireEvent.change(el, { target: { value: '猫' } });
    fireEvent.compositionEnd(el);
    fireEvent.input(el, { target: { value: '猫' } });
    expect(onQueryChange).toHaveBeenCalledTimes(1);
  });

  it('follows the query prop', () => {
    const { container, rerender } = render(<MejiroSearchPanel query="a" />);
    expect(input(container).value).toBe('a');
    rerender(<MejiroSearchPanel query="b" />);
    expect(input(container).value).toBe('b');
  });

  it('renders each hit as a button with chapter title and marked-up excerpt', () => {
    const { container } = render(<MejiroSearchPanel query="cat" matches={[hit(1)]} />);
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
    const { container } = render(<MejiroSearchPanel query="cat" matches={[hit(2)]} epub={epub} />);
    expect(container.querySelector('.mejiro-reader-list-chapter')?.textContent).toBe('Chapter 3');
  });

  it('reports the selected match object', () => {
    const onMatchSelect = vi.fn();
    const matches = [hit(0), hit(1)];
    const { container } = render(
      <MejiroSearchPanel query="cat" onMatchSelect={onMatchSelect} matches={matches} />,
    );
    fireEvent.click(container.querySelectorAll('.mejiro-reader-list-item button')[1] as Element);
    expect(onMatchSelect).toHaveBeenCalledExactlyOnceWith(matches[1]);
  });

  it('shows the result count when there are hits', () => {
    const { container } = render(<MejiroSearchPanel query="cat" matches={[hit(0), hit(1)]} />);
    const count = container.querySelector('.mejiro-reader-search-count');
    expect(count?.textContent).toBe('Results: 2');
    expect(count?.getAttribute('role')).toBe('status');
    expect(container.querySelector('.mejiro-reader-list-empty')).toBeNull();
  });

  it('shows the empty state for a query without hits', () => {
    const { container } = render(<MejiroSearchPanel query="dog" />);
    expect(container.querySelector('.mejiro-reader-list-empty')?.textContent).toBe(
      'No results for "dog"',
    );
    expect(container.querySelector('.mejiro-reader-search-count')).toBeNull();
  });

  it('shows neither count nor empty state for an empty query', () => {
    const { container } = render(<MejiroSearchPanel />);
    expect(container.querySelector('.mejiro-reader-list-empty')).toBeNull();
    expect(container.querySelector('.mejiro-reader-search-count')).toBeNull();
  });

  it('swaps count and empty state on rerender', () => {
    const { container, rerender } = render(<MejiroSearchPanel query="cat" matches={[hit(0)]} />);
    rerender(<MejiroSearchPanel query="cat" matches={[]} />);
    expect(container.querySelector('.mejiro-reader-list-empty')).not.toBeNull();
    expect(container.querySelector('.mejiro-reader-search-count')).toBeNull();
  });

  it('forwards root attributes', () => {
    const { container } = render(<MejiroSearchPanel data-testid="panel" className="extra" />);
    const root = container.querySelector('[data-testid="panel"]');
    expect(root?.classList.contains('extra')).toBe(true);
    expect(root?.classList.contains('mejiro-reader-search')).toBe(true);
  });

  it('uses the active message catalog', () => {
    const { container } = render(
      <MejiroI18nProvider messages={jaMessages}>
        <MejiroSearchPanel query="犬" data-testid="panel" className="extra" />
      </MejiroI18nProvider>,
    );
    expect(input(container).getAttribute('aria-label')).toBe(jaMessages.searchTitle);
    expect(container.querySelector('.mejiro-reader-list-empty')?.textContent).toBe(
      jaMessages.searchEmpty.replace('{query}', '犬'),
    );
  });
});
