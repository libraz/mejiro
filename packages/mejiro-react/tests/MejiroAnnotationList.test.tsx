// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { Annotation } from '@libraz/mejiro';
import type { EpubBook } from '@libraz/mejiro/epub';
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { enMessages, jaMessages, MejiroI18nProvider } from '../src/i18n.js';
import { MejiroAnnotationList } from '../src/MejiroAnnotationList.js';

const BODY = '吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。';

function epub(text = BODY): EpubBook {
  return {
    title: 'Book',
    author: 'A',
    chapters: [
      { title: 'One', paragraphs: [{ text, inlineAnnotations: [] }] },
      { paragraphs: [{ text: 'second chapter body', inlineAnnotations: [] }] },
    ],
  };
}

function ann(id: string, over: Partial<Annotation> = {}): Annotation {
  return {
    id,
    chapterIndex: 0,
    start: { paragraphIndex: 0, charIndex: 0 },
    end: { paragraphIndex: 0, charIndex: 5 },
    ...over,
  };
}

describe('MejiroAnnotationList (React)', () => {
  it('shows the empty message and no list when there are no annotations', () => {
    const { container } = render(
      <MejiroAnnotationList annotations={[]} epub={epub()} onAnnotationSelect={() => {}} />,
    );
    expect(container.querySelector('.mejiro-reader-list-empty')?.textContent).toBe(
      enMessages.annotationsEmpty,
    );
    expect(container.querySelector('.mejiro-reader-list-item')).toBeNull();
  });

  it('renders chapter, excerpt, note and colour per row, sorted by position', () => {
    const late = ann('b', {
      chapterIndex: 1,
      end: { paragraphIndex: 0, charIndex: 6 },
      note: 'my note',
      color: 'rgb(1, 2, 3)',
    });
    const early = ann('a');
    const { container } = render(
      <MejiroAnnotationList
        annotations={[late, early]}
        epub={epub()}
        onAnnotationSelect={() => {}}
      />,
    );
    const items = container.querySelectorAll('.mejiro-reader-list-item');
    expect(items).toHaveLength(2);
    expect(items[0].querySelector('.mejiro-reader-list-chapter')?.textContent).toBe('One');
    expect(items[0].querySelector('.mejiro-reader-list-excerpt')?.textContent).toBe('吾輩は猫で');
    expect(items[0].querySelector('.mejiro-reader-list-note')).toBeNull();
    expect(
      (items[0].querySelector('.mejiro-reader-list-swatch') as HTMLElement).style.backgroundColor,
    ).not.toBe('');
    expect(items[1].querySelector('.mejiro-reader-list-chapter')?.textContent).toBe('Chapter 2');
    expect(items[1].querySelector('.mejiro-reader-list-excerpt')?.textContent).toBe('second');
    expect(items[1].querySelector('.mejiro-reader-list-note')?.textContent).toBe('my note');
    expect(
      (items[1].querySelector('.mejiro-reader-list-swatch') as HTMLElement).style.backgroundColor,
    ).toBe('rgb(1, 2, 3)');
  });

  it('cuts the excerpt to 40 code points', () => {
    const long = '𠮷'.repeat(100);
    const { container } = render(
      <MejiroAnnotationList
        annotations={[ann('a', { end: { paragraphIndex: 0, charIndex: 100 } })]}
        epub={epub(long)}
        onAnnotationSelect={() => {}}
      />,
    );
    expect([
      ...(container.querySelector('.mejiro-reader-list-excerpt')?.textContent ?? ''),
    ]).toHaveLength(40);
  });

  it('reports the annotation when its row button is pressed', () => {
    const onSelect = vi.fn();
    const a = ann('a');
    const { container } = render(
      <MejiroAnnotationList annotations={[a]} epub={epub()} onAnnotationSelect={onSelect} />,
    );
    fireEvent.click(container.querySelector('button.mejiro-reader-list-main') as HTMLElement);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(a);
  });

  it('renders remove as its own labelled button that reports the id only', () => {
    const onSelect = vi.fn();
    const onRemove = vi.fn();
    const { container, getByRole } = render(
      <MejiroAnnotationList
        annotations={[ann('a')]}
        epub={epub()}
        onAnnotationSelect={onSelect}
        onAnnotationRemove={onRemove}
      />,
    );
    const remove = getByRole('button', { name: enMessages.annotationRemove });
    expect(remove.classList.contains('mejiro-reader-list-remove')).toBe(true);
    expect(remove.closest('.mejiro-reader-list-main')).toBeNull();
    expect(container.querySelector('.mejiro-reader-list-main')?.contains(remove)).toBe(false);
    fireEvent.click(remove);
    expect(onRemove).toHaveBeenCalledExactlyOnceWith('a');
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('omits the remove button without a remove handler', () => {
    const { container } = render(
      <MejiroAnnotationList annotations={[ann('a')]} epub={epub()} onAnnotationSelect={() => {}} />,
    );
    expect(container.querySelector('.mejiro-reader-list-remove')).toBeNull();
  });

  it('takes labels from the message catalog', () => {
    const { container, getByRole } = render(
      <MejiroI18nProvider messages={jaMessages}>
        <MejiroAnnotationList annotations={[]} epub={epub()} onAnnotationSelect={() => {}} />
        <MejiroAnnotationList
          annotations={[ann('a')]}
          epub={epub()}
          onAnnotationSelect={() => {}}
          onAnnotationRemove={() => {}}
        />
      </MejiroI18nProvider>,
    );
    expect(container.querySelector('.mejiro-reader-list-empty')?.textContent).toBe(
      jaMessages.annotationsEmpty,
    );
    expect(getByRole('button', { name: jaMessages.annotationRemove })).toBeTruthy();
  });

  it('passes hostile and very long text through as plain text', () => {
    const hostile = '<img src=x onerror=alert(1)>'.repeat(200);
    const { container } = render(
      <MejiroAnnotationList
        annotations={[ann('a', { note: hostile })]}
        epub={epub('<b>bold</b><script>x</script>')}
        onAnnotationSelect={() => {}}
      />,
    );
    expect(container.querySelector('img, script, b')).toBeNull();
    expect(container.querySelector('.mejiro-reader-list-note')?.textContent).toBe(hostile);
    expect(container.querySelector('.mejiro-reader-list-excerpt')?.textContent).toBe('<b>bo');
    expect(container.querySelectorAll('.mejiro-reader-list-item')).toHaveLength(1);
  });

  it('keeps the list class and merges host attributes on the root', () => {
    const { container } = render(
      <MejiroAnnotationList
        className="host"
        data-x="1"
        annotations={[ann('a')]}
        epub={epub()}
        onAnnotationSelect={() => {}}
      />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.classList.contains('mejiro-reader-list')).toBe(true);
    expect(root.classList.contains('host')).toBe(true);
    expect(root.getAttribute('data-x')).toBe('1');
  });
});
