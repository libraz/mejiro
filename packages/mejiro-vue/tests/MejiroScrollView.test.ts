// @vitest-environment happy-dom

import type { ChapterLayout, PageResult } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { render } from '@testing-library/vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { MejiroReader, type MejiroReaderHandle } from '../src/MejiroReader.js';
import { MejiroScrollView, type MejiroScrollViewProps } from '../src/MejiroScrollView.js';
import { giveElementsAClientBox } from './helpers/fixtures.js';

giveElementsAClientBox();

/** Minimal stand-in for a real `IntersectionObserver`, driven manually by the tests. */
interface ObserverStub {
  callback: IntersectionObserverCallback;
  targets: Element[];
  disconnected: boolean;
}

/** Replaces the global `IntersectionObserver` and collects every instance created. */
function installIntersectionObserver(): ObserverStub[] {
  const created: ObserverStub[] = [];
  class Stub {
    targets: Element[] = [];
    disconnected = false;
    callback: IntersectionObserverCallback;
    constructor(callback: IntersectionObserverCallback) {
      this.callback = callback;
      created.push(this as unknown as ObserverStub);
    }
    observe(el: Element): void {
      this.targets.push(el);
    }
    unobserve(): void {}
    disconnect(): void {
      this.disconnected = true;
    }
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }
  vi.stubGlobal('IntersectionObserver', Stub);
  return created;
}

/**
 * Gives every page element a distinct `offsetTop`, which the layout-less test
 * DOM otherwise reports as 0. Returns a restore function.
 */
function stubPageOffsets(): () => void {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetTop');
  Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
    configurable: true,
    get(this: HTMLElement) {
      const idx = Number(this.dataset.pageIdx);
      return Number.isNaN(idx) ? 0 : idx * 100;
    },
  });
  return () => {
    if (original) Object.defineProperty(HTMLElement.prototype, 'offsetTop', original);
    else Reflect.deleteProperty(HTMLElement.prototype, 'offsetTop');
  };
}

/** Feeds one intersection entry to the observer, as the browser would on scroll. */
function intersect(observer: ObserverStub, target: Element, ratio: number): void {
  observer.callback(
    [
      {
        target,
        isIntersecting: ratio > 0,
        intersectionRatio: ratio,
      } as unknown as IntersectionObserverEntry,
    ],
    observer as unknown as IntersectionObserver,
  );
}

function pageResult(text: string): PageResult {
  return {
    page: {
      paragraphs: [
        {
          lines: [{ segments: [{ type: 'text', text }] }],
        },
      ],
    },
    lines: [{ segments: [{ type: 'text', text }], fontSize: 16 }],
    slots: [{ xPos: 0, yStart: 0, height: 240 }],
    hasImages: false,
  };
}

function fakeScrollLayout(pageCount: number): ChapterLayout {
  return {
    pageCount,
    typography: { fontFamily: 'serif', fontSize: 16, lineSpacing: 1.8, letterSpacing: 0 },
    geometry: { pageWidth: 320, pageHeight: 460, contentHeight: 360 },
    getPage: (index: number) => pageResult(`頁${index + 1}`),
  } as unknown as ChapterLayout;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('MejiroScrollView (Vue) — props type', () => {
  it('accepts an update:visiblePage listener and forwards the emitted index to it', () => {
    const observers = installIntersectionObserver();
    const onVisiblePageChange = vi.fn();
    const props: MejiroScrollViewProps = {
      layout: fakeScrollLayout(2),
      pageWidth: 320,
      pageHeight: 460,
      contentHeight: 360,
      'onUpdate:visiblePage': onVisiblePageChange,
    };

    const { container } = render(MejiroScrollView, { props });
    const pages = container.querySelectorAll('.mejiro-reader-page');
    intersect(observers[0], pages[1], 0.8);

    expect(onVisiblePageChange).toHaveBeenCalledWith(1, 'user');
  });
});

describe('MejiroScrollView (Vue) — page observation', () => {
  it('re-observes the page elements after a reflow changes the page count', async () => {
    const observers = installIntersectionObserver();
    const onVisiblePageChange = vi.fn();
    const { container, rerender } = render(MejiroScrollView, {
      props: {
        layout: fakeScrollLayout(2),
        pageWidth: 320,
        pageHeight: 460,
        contentHeight: 360,
        'onUpdate:visiblePage': onVisiblePageChange,
      },
    });
    expect(observers).toHaveLength(1);
    expect(observers[0].targets).toHaveLength(2);

    await rerender({ layout: fakeScrollLayout(3) });

    expect(observers[0].disconnected).toBe(true);
    expect(observers).toHaveLength(2);
    expect(observers[1].targets).toHaveLength(3);

    const pages = container.querySelectorAll('.mejiro-reader-page');
    expect(pages).toHaveLength(3);
    intersect(observers[1], pages[2], 0.9);

    expect(onVisiblePageChange).toHaveBeenLastCalledWith(2, 'user');
  });
});

describe('MejiroScrollView (Vue) — scrollToPage', () => {
  it('scrolls to the requested page on the first paint after mount', () => {
    installIntersectionObserver();
    const restoreOffsets = stubPageOffsets();
    try {
      const { container } = render(MejiroScrollView, {
        props: {
          layout: fakeScrollLayout(12),
          pageWidth: 320,
          pageHeight: 460,
          contentHeight: 360,
          scrollToPage: 10,
        },
      });

      const scroller = container.querySelector('.mejiro-reader-scroll') as HTMLElement;
      const target = container.querySelectorAll<HTMLElement>('.mejiro-reader-page')[10];
      expect(scroller.scrollTop).toBe(target.offsetTop);
      expect(scroller.scrollTop).toBe(1000);
    } finally {
      restoreOffsets();
    }
  });

  it('follows later scrollToPage changes', async () => {
    installIntersectionObserver();
    const restoreOffsets = stubPageOffsets();
    try {
      const { container, rerender } = render(MejiroScrollView, {
        props: {
          layout: fakeScrollLayout(12),
          pageWidth: 320,
          pageHeight: 460,
          contentHeight: 360,
          scrollToPage: 0,
        },
      });

      await rerender({ scrollToPage: 4 });

      const scroller = container.querySelector('.mejiro-reader-scroll') as HTMLElement;
      expect(scroller.scrollTop).toBe(400);
    } finally {
      restoreOffsets();
    }
  });

  it('reports the scroll it performed itself as programmatic, later ones as user', async () => {
    const observers = installIntersectionObserver();
    const restoreOffsets = stubPageOffsets();
    try {
      const onVisiblePageChange = vi.fn();
      const { container, rerender } = render(MejiroScrollView, {
        props: {
          layout: fakeScrollLayout(12),
          pageWidth: 320,
          pageHeight: 460,
          contentHeight: 360,
          scrollToPage: 0,
          'onUpdate:visiblePage': onVisiblePageChange,
        },
      });
      const pages = container.querySelectorAll('.mejiro-reader-page');

      await rerender({ scrollToPage: 6 });
      intersect(observers[0], pages[6], 0.9);

      expect(onVisiblePageChange).toHaveBeenLastCalledWith(6, 'programmatic');

      // The programmatic window closes once the task queue drains.
      await new Promise((resolve) => setTimeout(resolve, 0));
      intersect(observers[0], pages[7], 0.95);

      expect(onVisiblePageChange).toHaveBeenLastCalledWith(7, 'user');
    } finally {
      restoreOffsets();
    }
  });
});

describe('MejiroScrollView (Vue) — image overlay routing', () => {
  it('routes each overlay to the page whose area contains its centre', () => {
    installIntersectionObserver();
    const images = [
      { id: 'on-right', rect: { x: 80, y: 100, width: 120, height: 160 } },
      { id: 'on-left', rect: { x: -200, y: 100, width: 120, height: 160 } },
    ];
    const { container } = render(MejiroScrollView, {
      props: {
        layout: fakeScrollLayout(4),
        pageWidth: 320,
        pageHeight: 460,
        contentHeight: 360,
        spreadIndex: 1,
        images,
      },
    });
    const pages = container.querySelectorAll<HTMLElement>('.mejiro-reader-page');
    const rightPage = pages[2];
    const leftPage = pages[3];

    const rightOverlays = rightPage.querySelectorAll<HTMLElement>('.mejiro-reader-image-overlay');
    expect(rightOverlays).toHaveLength(1);
    expect(rightOverlays[0].style.left).toBe('80px');

    const leftOverlays = leftPage.querySelectorAll<HTMLElement>('.mejiro-reader-image-overlay');
    expect(leftOverlays).toHaveLength(1);
    expect(leftOverlays[0].style.left).toBe('120px');

    // No overlay leaks onto an unrelated page, and none is dropped.
    expect(container.querySelectorAll('.mejiro-reader-image-overlay')).toHaveLength(2);
  });
});

function longEpub(): EpubBook {
  return {
    title: 'Long Book',
    author: 'Author',
    chapters: [
      {
        title: 'Long Chapter',
        paragraphs: Array.from({ length: 80 }, (_, i) => ({
          text: `段落${i}。`.repeat(80),
          inlineAnnotations: [],
        })),
      },
    ],
  };
}

async function settle(step?: () => void): Promise<void> {
  step?.();
  for (let i = 0; i < 3; i++) {
    await vi.runAllTimersAsync();
    await nextTick();
  }
}

// The React suite (MejiroScrollView.test.tsx) drives the identical scenarios.
describe('MejiroReader (Vue) — scroll mode page wiring', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('paints annotations and the image overlay on the visible page', async () => {
    vi.useFakeTimers();
    installIntersectionObserver();
    const { container } = render(MejiroReader, {
      props: {
        epub: longEpub(),
        mode: 'scroll',
        features: { imageOverlayButton: true },
        title: 'T',
        annotations: [
          {
            chapterIndex: 0,
            start: { paragraphIndex: 0, charIndex: 0 },
            end: { paragraphIndex: 0, charIndex: 8 },
            color: 'rgb(255, 235, 59)',
          },
        ],
      },
    });
    await settle();
    const imageButton = Array.from(container.querySelectorAll('.mejiro-reader-btn')).find((b) =>
      b.textContent?.includes('Image'),
    ) as HTMLButtonElement;
    await settle(() => imageButton.click());

    const first = container.querySelector('.mejiro-reader-scroll [data-page-idx="0"]');
    const rects = Array.from(first?.querySelectorAll<HTMLElement>('.mejiro-selection-rect') ?? []);
    expect(rects.length).toBeGreaterThan(0);
    for (const rect of rects) expect(rect.style.backgroundColor).toBe('rgb(255, 235, 59)');
    expect(first?.querySelectorAll('.mejiro-reader-image-overlay')).toHaveLength(1);
    expect(container.querySelectorAll('.mejiro-reader-image-overlay')).toHaveLength(1);
  });

  it('leaves a user scroll onto an odd page where the user put it', async () => {
    vi.useFakeTimers();
    const observers = installIntersectionObserver();
    const restoreOffsets = stubPageOffsets();
    try {
      const reader = ref<MejiroReaderHandle | null>(null);
      const Wrapped = defineComponent({
        setup: () => () => h(MejiroReader, { ref: reader, epub: longEpub(), mode: 'scroll' }),
      });
      const { container } = render(Wrapped);
      await settle();
      const scroller = container.querySelector('.mejiro-reader-scroll') as HTMLElement;
      const page3 = container.querySelector('.mejiro-reader-scroll [data-page-idx="3"]') as Element;

      scroller.scrollTop = 330;
      await settle(() => intersect(observers[observers.length - 1], page3, 0.9));

      expect(reader.value?.getSpreadPosition().spreadIndex).toBe(1);
      expect(scroller.scrollTop).toBe(330);

      // A programmatic turn still scrolls to its spread.
      await settle(() => reader.value?.goToSpread(3));
      expect(scroller.scrollTop).toBe(600);
    } finally {
      restoreOffsets();
    }
  });
});
