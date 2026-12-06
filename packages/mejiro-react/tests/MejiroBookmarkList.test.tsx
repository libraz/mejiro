// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { Bookmark } from '@libraz/mejiro';
import type { EpubBook } from '@libraz/mejiro/epub';
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { enMessages, jaMessages, MejiroI18nProvider } from '../src/i18n.js';
import { MejiroBookmarkList } from '../src/MejiroBookmarkList.js';

function epub(): EpubBook {
  return {
    title: 'Book',
    chapters: [
      {
        title: 'First',
        paragraphs: [
          { text: 'zero', inlineAnnotations: [] },
          { text: '0123456789012345678901234567890123456789', inlineAnnotations: [] },
        ],
      },
      { paragraphs: [{ text: 'untitled body', inlineAnnotations: [] }] },
    ],
  };
}

function bm(id: string, chapterIndex: number, extra: Partial<Bookmark> = {}): Bookmark {
  return { id, chapterIndex, paragraphIndex: 0, charIndex: 0, ...extra };
}

function rows(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>('.mejiro-reader-list-item')];
}

describe('MejiroBookmarkList (React)', () => {
  it('shows the empty message and no rows without bookmarks', () => {
    const { container } = render(
      <MejiroBookmarkList bookmarks={[]} epub={epub()} onBookmarkSelect={() => {}} />,
    );
    expect(rows(container)).toHaveLength(0);
    expect(container.querySelector('.mejiro-reader-list-empty')?.textContent).toBe(
      enMessages.bookmarksEmpty,
    );
  });

  it('localizes the empty message and the remove name through the provider', () => {
    const { container } = render(
      <MejiroI18nProvider messages={jaMessages}>
        <MejiroBookmarkList bookmarks={[]} epub={epub()} onBookmarkSelect={() => {}} />
        <MejiroBookmarkList
          bookmarks={[bm('a', 0)]}
          epub={epub()}
          onBookmarkSelect={() => {}}
          onBookmarkRemove={() => {}}
        />
      </MejiroI18nProvider>,
    );
    expect(container.querySelector('.mejiro-reader-list-empty')?.textContent).toBe(
      jaMessages.bookmarksEmpty,
    );
    expect(container.querySelector('.mejiro-reader-list-remove')?.getAttribute('aria-label')).toBe(
      jaMessages.bookmarkRemove,
    );
  });

  it('lists bookmarks in reading order with chapter title and stored excerpt', () => {
    const { container } = render(
      <MejiroBookmarkList
        bookmarks={[bm('late', 1, { excerpt: 'later' }), bm('early', 0, { excerpt: 'earlier' })]}
        epub={epub()}
        onBookmarkSelect={() => {}}
      />,
    );
    const list = rows(container);
    expect(list.map((r) => r.querySelector('.mejiro-reader-list-chapter')?.textContent)).toEqual([
      'First',
      'Chapter 2',
    ]);
    expect(list.map((r) => r.querySelector('.mejiro-reader-list-excerpt')?.textContent)).toEqual([
      'earlier',
      'later',
    ]);
  });

  it('takes the excerpt from the text at the position when none is stored', () => {
    const { container } = render(
      <MejiroBookmarkList
        bookmarks={[bm('a', 0, { paragraphIndex: 1, charIndex: 5 })]}
        epub={epub()}
        onBookmarkSelect={() => {}}
      />,
    );
    expect(container.querySelector('.mejiro-reader-list-excerpt')?.textContent).toBe(
      '567890123456789012345678901234',
    );
  });

  it('keeps an empty stored excerpt rather than reading the text', () => {
    const { container } = render(
      <MejiroBookmarkList
        bookmarks={[bm('a', 0, { excerpt: '' })]}
        epub={epub()}
        onBookmarkSelect={() => {}}
      />,
    );
    expect(container.querySelector('.mejiro-reader-list-excerpt')?.textContent).toBe('');
  });

  it('still lists a bookmark whose chapter is missing from the book', () => {
    const { container } = render(
      <MejiroBookmarkList bookmarks={[bm('a', 9)]} epub={epub()} onBookmarkSelect={() => {}} />,
    );
    expect(container.querySelector('.mejiro-reader-list-chapter')?.textContent).toBe('Chapter 10');
    expect(container.querySelector('.mejiro-reader-list-excerpt')?.textContent).toBe('');
  });

  it('selects with the bookmark object from a real button', () => {
    const onBookmarkSelect = vi.fn();
    const target = bm('a', 0, { excerpt: 'x' });
    const { container } = render(
      <MejiroBookmarkList bookmarks={[target]} epub={epub()} onBookmarkSelect={onBookmarkSelect} />,
    );
    const select = container.querySelector<HTMLButtonElement>(
      '.mejiro-reader-list-item button:not(.mejiro-reader-list-remove)',
    );
    expect(select?.tagName).toBe('BUTTON');
    expect(select?.type).toBe('button');
    expect(select?.textContent).toContain('First');
    fireEvent.click(select as HTMLElement);
    expect(onBookmarkSelect).toHaveBeenCalledExactlyOnceWith(target);
  });

  it('renders the remove button only with a handler and passes the id', () => {
    const onBookmarkSelect = vi.fn();
    const onBookmarkRemove = vi.fn();
    const props = { bookmarks: [bm('a', 0)], epub: epub(), onBookmarkSelect };
    const { container, rerender } = render(<MejiroBookmarkList {...props} />);
    expect(container.querySelector('.mejiro-reader-list-remove')).toBeNull();

    rerender(<MejiroBookmarkList {...props} onBookmarkRemove={onBookmarkRemove} />);
    const remove = container.querySelector<HTMLButtonElement>('.mejiro-reader-list-remove');
    expect(remove?.tagName).toBe('BUTTON');
    expect(remove?.type).toBe('button');
    expect(remove?.getAttribute('aria-label')).toBe(enMessages.bookmarkRemove);
    fireEvent.click(remove as HTMLElement);
    expect(onBookmarkRemove).toHaveBeenCalledExactlyOnceWith('a');
    expect(onBookmarkSelect).not.toHaveBeenCalled();
  });

  it('merges className and forwards other div attributes onto the root', () => {
    const { container } = render(
      <MejiroBookmarkList
        bookmarks={[]}
        epub={epub()}
        onBookmarkSelect={() => {}}
        className="mine"
        data-testid="root"
      />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.tagName).toBe('DIV');
    expect(root.className).toBe('mejiro-reader-list mine');
    expect(root.getAttribute('data-testid')).toBe('root');
    expect(root.hasAttribute('role')).toBe(false);
    expect(root.hasAttribute('aria-label')).toBe(false);
  });

  it('wraps rows in a labelled ul of li items, and renders no ul when empty', () => {
    const { container } = render(
      <MejiroBookmarkList
        bookmarks={[bm('a', 0), bm('b', 1)]}
        epub={epub()}
        onBookmarkSelect={() => {}}
      />,
    );
    const ul = container.querySelector('.mejiro-reader-list > ul');
    expect(ul?.getAttribute('aria-label')).toBe(enMessages.bookmarksTitle);
    expect([...(ul?.children ?? [])].map((c) => c.tagName)).toEqual(['LI', 'LI']);
    expect(rows(container).every((row) => row.tagName === 'LI')).toBe(true);
    const empty = render(
      <MejiroBookmarkList bookmarks={[]} epub={epub()} onBookmarkSelect={() => {}} />,
    );
    expect(empty.container.querySelector('ul')).toBeNull();
  });

  it('does not mutate the bookmarks it is given', () => {
    const input = [bm('b', 1), bm('a', 0)];
    render(<MejiroBookmarkList bookmarks={input} epub={epub()} onBookmarkSelect={() => {}} />);
    expect(input.map((b) => b.id)).toEqual(['b', 'a']);
  });
});
