// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { ChapterLayout, SpreadResult } from '@libraz/mejiro/book';
import { act, render, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MejiroPageView } from '../src/MejiroPageView.js';
import { MejiroScrollView } from '../src/MejiroScrollView.js';
import { MejiroSpread } from '../src/MejiroSpread.js';
import { useMejiroBook } from '../src/useMejiroBook.js';
import { fakeScrollLayout, pageResult } from './helpers/fixtures.js';

const PROPERTY = '--mejiro-letter-spacing';

/** A fake layout whose typography carries `letterSpacing`. */
function layoutWith(letterSpacing: number): ChapterLayout {
  const layout = fakeScrollLayout(2);
  return {
    ...layout,
    typography: { ...layout.typography, letterSpacing },
  } as unknown as ChapterLayout;
}

function spreadOf(): SpreadResult {
  return { right: pageResult('右頁'), left: pageResult('左頁'), pageCount: 2 };
}

function values(container: HTMLElement): (string | null)[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.mejiro-reader-page-content')).map(
    (el) => el.style.getPropertyValue(PROPERTY) || null,
  );
}

function slotRootValue(container: HTMLElement): string {
  return (
    container.querySelector<HTMLElement>('.mejiro-page-slots')?.style.getPropertyValue(PROPERTY) ??
    'missing'
  );
}

describe('letter spacing style (React)', () => {
  describe('MejiroSpread', () => {
    it('emits the custom property on each page content from the layout typography', () => {
      const { container } = render(<MejiroSpread spread={spreadOf()} layout={layoutWith(0.1)} />);
      expect(values(container)).toEqual(['0.1em', '0.1em']);
    });

    it('emits nothing for 0', () => {
      const { container } = render(<MejiroSpread spread={spreadOf()} layout={layoutWith(0)} />);
      expect(values(container)).toEqual([null, null]);
    });

    it('lets an explicit prop win over the layout', () => {
      const { container, rerender } = render(
        <MejiroSpread spread={spreadOf()} layout={layoutWith(0.1)} letterSpacing={0.3} />,
      );
      expect(values(container)).toEqual(['0.3em', '0.3em']);
      rerender(<MejiroSpread spread={spreadOf()} layout={layoutWith(0.1)} letterSpacing={0} />);
      expect(values(container)).toEqual([null, null]);
    });

    it('emits it in slot mode too', () => {
      const { container } = render(
        <MejiroSpread spread={spreadOf()} layout={layoutWith(0.2)} slotMode />,
      );
      expect(values(container)).toEqual(['0.2em', '0.2em']);
    });
  });

  describe('MejiroPageView', () => {
    it('emits it on the slot-mode root, from the layout and from the prop', () => {
      const { container, rerender } = render(
        <MejiroPageView result={pageResult('頁')} layout={layoutWith(0.1)} slotMode />,
      );
      expect(slotRootValue(container)).toBe('0.1em');
      rerender(
        <MejiroPageView
          result={pageResult('頁')}
          layout={layoutWith(0.1)}
          letterSpacing={0.25}
          slotMode
        />,
      );
      expect(slotRootValue(container)).toBe('0.25em');
    });

    it('emits it on the flow-mode root and keeps the caller style', () => {
      const { container } = render(
        <MejiroPageView result={pageResult('頁')} letterSpacing={0.1} style={{ height: 40 }} />,
      );
      const root = container.querySelector<HTMLElement>('.mejiro-page');
      expect(root?.style.getPropertyValue(PROPERTY)).toBe('0.1em');
      expect(root?.style.height).toBe('40px');
    });

    it('emits nothing for 0', () => {
      const { container } = render(
        <MejiroPageView result={pageResult('頁')} layout={layoutWith(0)} slotMode />,
      );
      expect(slotRootValue(container)).toBe('');
    });
  });

  describe('MejiroScrollView', () => {
    it('emits the custom property on every page content', () => {
      const { container } = render(<MejiroScrollView layout={layoutWith(0.1)} />);
      expect(values(container)).toEqual(['0.1em', '0.1em']);
    });

    it('emits nothing for 0', () => {
      const { container } = render(<MejiroScrollView layout={layoutWith(0)} />);
      expect(values(container)).toEqual([null, null]);
    });

    it('lets an explicit prop win over the layout', () => {
      const { container } = render(
        <MejiroScrollView layout={layoutWith(0.1)} letterSpacing={0.4} />,
      );
      expect(values(container)).toEqual(['0.4em', '0.4em']);
    });
  });

  describe('useMejiroBook', () => {
    it('passes letterSpacing and showRuby changes from options to the book', async () => {
      const { result, rerender } = renderHook(({ options }) => useMejiroBook(options), {
        initialProps: { options: { fontFamily: 'serif', fontSize: 16 } as Record<string, unknown> },
      });
      const book = result.current.book;
      await act(async () => {
        rerender({
          options: { fontFamily: 'serif', fontSize: 16, letterSpacing: 0.2, showRuby: false },
        });
      });
      expect(result.current.book).toBe(book);
      expect(book.getOptions().letterSpacing).toBe(0.2);
      expect(book.getOptions().showRuby).toBe(false);
    });
  });
});
