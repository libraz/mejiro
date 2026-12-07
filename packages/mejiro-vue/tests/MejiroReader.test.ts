// @vitest-environment happy-dom

import { MejiroBook } from '@libraz/mejiro/book';
import { type EpubBook, EpubProject } from '@libraz/mejiro/epub';
import { render, waitFor } from '@testing-library/vue';
import { flushPromises, mount } from '@vue/test-utils';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { defineComponent, h, nextTick, ref, shallowRef } from 'vue';
import { enMessages, jaMessages, MejiroI18nProvider } from '../src/i18n.js';
import {
  MejiroReader,
  type MejiroReaderHandle,
  type MejiroReaderProps,
} from '../src/MejiroReader.js';
import { MejiroScrollView } from '../src/MejiroScrollView.js';
import { giveElementsAClientBox } from './helpers/fixtures.js';

giveElementsAClientBox();

function fakeEpub(): EpubBook {
  return {
    title: 'Test Book',
    author: 'Author',
    chapters: [
      {
        title: 'Chapter 1',
        paragraphs: [{ text: 'a', inlineAnnotations: [] }],
      },
      {
        title: 'Chapter 2',
        paragraphs: [{ text: 'b', inlineAnnotations: [] }],
      },
    ],
  };
}

const breakCalls = vi.hoisted(() => ({ count: 0 }));

// Counts line-breaking passes; the layout engine itself is unchanged.
vi.mock('../../mejiro/src/layout.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../mejiro/src/layout.js')>();
  return {
    ...actual,
    computeBreaks: (input: Parameters<typeof actual.computeBreaks>[0]) => {
      breakCalls.count++;
      return actual.computeBreaks(input);
    },
  };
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

describe('MejiroReader (Vue) — default chrome', () => {
  it('does not render the drop zone by default (SaaS-safe default)', () => {
    const { container } = render(MejiroReader);
    expect(container.querySelector('.mejiro-reader-drop-zone')).toBeNull();
  });

  it('does not render the Image overlay button by default', () => {
    const { container } = render(MejiroReader, { props: { epub: fakeEpub(), title: 'T' } });
    expect(
      Array.from(container.querySelectorAll('.mejiro-reader-btn')).some((b) =>
        b.textContent?.includes('Image'),
      ),
    ).toBe(false);
  });

  it('draws no header, title or stats for the shortest call', () => {
    const { container } = render(MejiroReader, { props: { epub: fakeEpub() } });
    expect(container.querySelector('.mejiro-reader-header')).toBeNull();
    expect(container.querySelector('.mejiro-reader-logo-mark')).toBeNull();
    expect(container.querySelector('.mejiro-reader-stats')).toBeNull();
  });

  it('draws the header with the title and the default subtitle once a title is given', () => {
    const { container } = render(MejiroReader, { props: { title: 'My Lib' } });
    expect(container.querySelector('.mejiro-reader-logo-mark')?.textContent).toBe('My Lib');
    expect(container.querySelector('.mejiro-reader-logo-sub')?.textContent).toBe('Vertical Reader');
  });

  it('reflects custom title and subtitle props', () => {
    const { container } = render(MejiroReader, {
      props: { title: 'My Lib', subtitle: 'Reader' },
    });
    expect(container.querySelector('.mejiro-reader-logo-mark')?.textContent).toBe('My Lib');
    expect(container.querySelector('.mejiro-reader-logo-sub')?.textContent).toBe('Reader');
  });

  it('draws the header for a header slot without a title', () => {
    const { container } = render(MejiroReader, {
      slots: { header: () => h('div', { class: 'custom-header' }, 'Header') },
    });
    expect(container.querySelector('.custom-header')?.textContent).toBe('Header');
  });

  it('uses the i18n provider catalog when locale props are omitted', () => {
    const Wrapped = defineComponent({
      setup() {
        return () =>
          h(MejiroI18nProvider, { locale: 'ja' }, () =>
            h(MejiroReader, { features: { dropZone: true }, title: 'T' }),
          );
      },
    });

    const { container } = render(Wrapped);
    expect(container.querySelector('.mejiro-reader-logo-sub')?.textContent).toBe(
      jaMessages.logoSubtitle,
    );
    expect(container.textContent).toContain(jaMessages.openButton);
    expect(container.textContent).toContain(jaMessages.dropZoneTitle);
  });
});

describe('MejiroReader (Vue) — chrome toggles', () => {
  it('features.dropZone exposes the drop zone when no EPUB is loaded', () => {
    const { container } = render(MejiroReader, {
      props: { features: { dropZone: true }, title: 'T' },
    });
    expect(container.querySelector('.mejiro-reader-drop-zone')).not.toBeNull();
    expect(
      Array.from(container.querySelectorAll('.mejiro-reader-btn')).some(
        (b) => b.textContent?.trim() === 'Open',
      ),
    ).toBe(true);
  });

  it('features.dropZone hides the drop zone once an EPUB is supplied', () => {
    const { container } = render(MejiroReader, {
      props: { features: { dropZone: true }, epub: fakeEpub() },
    });
    expect(container.querySelector('.mejiro-reader-drop-zone')).toBeNull();
  });

  it("chapterNavMode='none' hides the chapter selector", () => {
    const { container } = render(MejiroReader, {
      props: { chapterNavMode: 'none', epub: fakeEpub(), title: 'T' },
    });
    expect(container.querySelector('.mejiro-reader-chapter-nav')).toBeNull();
    expect(container.querySelector('.mejiro-reader-chapter-panel')).toBeNull();
  });

  it('renders the chapter select in the header by default', () => {
    const { container } = render(MejiroReader, { props: { epub: fakeEpub(), title: 'T' } });
    expect(container.querySelector('.mejiro-reader-chapter-nav')).not.toBeNull();
  });

  it('features.settings=false hides the settings panel and toggle', () => {
    const { container } = render(MejiroReader, {
      props: { features: { settings: false }, title: 'T' },
    });
    expect(container.querySelector('.mejiro-reader-settings-panel')).toBeNull();
    expect(
      Array.from(container.querySelectorAll('.mejiro-reader-btn')).some((b) =>
        b.textContent?.includes('Settings'),
      ),
    ).toBe(false);
  });

  it('renders the settings panel and toggle by default', () => {
    const { container } = render(MejiroReader, { props: { title: 'T' } });
    expect(container.querySelector('.mejiro-reader-settings-panel')).not.toBeNull();
    expect(
      Array.from(container.querySelectorAll('.mejiro-reader-btn')).some((b) =>
        b.textContent?.includes('Settings'),
      ),
    ).toBe(true);
  });

  it('settings slot replaces the controls while keeping the panel chrome', () => {
    const { container } = render(MejiroReader, {
      props: { epub: fakeEpub() },
      slots: { settings: () => h('div', { class: 'custom-settings' }, 'Custom') },
    });
    const panel = container.querySelector('.mejiro-reader-settings-panel');
    expect(panel).not.toBeNull();
    expect(
      panel?.querySelector(
        '.mejiro-reader-settings-inner > .mejiro-reader-settings-content > .custom-settings',
      )?.textContent,
    ).toBe('Custom');
    // Built-in controls are gone.
    expect(container.querySelector('[id$="-font-size"]')).toBeNull();
  });

  it('settings slot receives a live slot (settings, update, open, toggle)', () => {
    // biome-ignore lint/suspicious/noExplicitAny: capturing the runtime slot payload
    let captured: any = null;
    render(MejiroReader, {
      props: { epub: fakeEpub() },
      slots: {
        settings: (slotProps: unknown) => {
          captured = slotProps;
          return h('div');
        },
      },
    });
    expect(captured).not.toBeNull();
    expect(typeof captured.settings.fontSize).toBe('number');
    expect(typeof captured.update).toBe('function');
    expect(typeof captured.toggle).toBe('function');
    expect(captured.open).toBe(false);
  });

  it('keeps runtime option changes when the parent re-renders with an equal options literal', async () => {
    const updateOptionsSpy = vi.spyOn(MejiroBook.prototype, 'updateOptions');
    const wrapper = mount(MejiroReader, {
      props: {
        epub: fakeEpub(),
        options: { fontFamily: 'serif', fontSize: 16 },
        features: { stats: true },
        title: 'T',
      },
    });
    const reader = wrapper.vm as unknown as MejiroReaderHandle;

    await reader.updateOptions({ fontSize: 20 });
    await nextTick();
    expect(wrapper.find('.mejiro-reader-stats').text()).toContain('serif 20px');
    const callsBeforeRerender = updateOptionsSpy.mock.calls.length;

    // A new object with the same values — the shape a parent re-render produces.
    await wrapper.setProps({ options: { fontFamily: 'serif', fontSize: 16 } });

    expect(updateOptionsSpy.mock.calls.length).toBe(callsBeforeRerender);
    expect(wrapper.find('.mejiro-reader-stats').text()).toContain('serif 20px');
    const book = updateOptionsSpy.mock.contexts[0] as MejiroBook;
    expect(book.getOptions().fontSize).toBe(20);
    updateOptionsSpy.mockRestore();
    wrapper.unmount();
  });

  it('treats an option or message passed as undefined like an omitted one', () => {
    const { container } = render(MejiroReader, {
      props: {
        epub: fakeEpub(),
        options: { fontFamily: 'serif', fontSize: undefined },
        messages: { logoSubtitle: undefined },
        features: { stats: true },
        title: 'T',
      },
    });
    expect(container.querySelector('.mejiro-reader-stats')?.textContent).toContain('serif 16px');
    expect(container.querySelector('.mejiro-reader-logo-sub')?.textContent).toBe(
      enMessages.logoSubtitle,
    );
  });

  it('reacts to options prop changes', async () => {
    const options = ref({ fontFamily: 'serif', fontSize: 16 });
    const book = fakeEpub();
    const Wrapper = defineComponent({
      setup: () => () =>
        h(MejiroReader, {
          epub: book,
          options: options.value,
          features: { stats: true },
          title: 'T',
        }),
    });
    const { container } = render(Wrapper);

    expect(container.querySelector('.mejiro-reader-stats')?.textContent).toContain('serif 16px');

    options.value = { fontFamily: 'serif', fontSize: 22 };
    await nextTick();

    expect(container.querySelector('.mejiro-reader-stats')?.textContent).toContain('serif 22px');
  });

  it('attaches and detaches the auto spread ResizeObserver when spreadMode changes', async () => {
    const originalResizeObserver = globalThis.ResizeObserver;
    const observe = vi.fn();
    const disconnect = vi.fn();
    class MockResizeObserver {
      observe = observe;
      disconnect = disconnect;
    }
    vi.stubGlobal('ResizeObserver', MockResizeObserver);

    try {
      const epub = fakeEpub();
      const { rerender, unmount } = render(MejiroReader, {
        props: { epub, spreadMode: 'double' },
      });
      observe.mockClear();
      disconnect.mockClear();

      await rerender({ epub, spreadMode: 'auto' });
      expect(observe).toHaveBeenCalled();
      disconnect.mockClear();

      await rerender({ epub, spreadMode: 'single' });
      expect(disconnect).toHaveBeenCalled();
      unmount();
    } finally {
      vi.stubGlobal('ResizeObserver', originalResizeObserver);
    }
  });

  it('features.imageOverlayButton with an EPUB exposes the Image button', () => {
    const { container } = render(MejiroReader, {
      props: { features: { imageOverlayButton: true }, title: 'T', epub: fakeEpub() },
    });
    expect(
      Array.from(container.querySelectorAll('.mejiro-reader-btn')).some((b) =>
        b.textContent?.includes('Image'),
      ),
    ).toBe(true);
  });

  it('renders no stats element by default', () => {
    const { container } = render(MejiroReader, { props: { title: 'T' } });
    expect(container.querySelector('.mejiro-reader-stats')).toBeNull();
  });

  it('features.stats renders the stats element', () => {
    const { container } = render(MejiroReader, {
      props: { features: { stats: true }, title: 'T' },
    });
    expect(container.querySelector('.mejiro-reader-stats')).not.toBeNull();
  });

  it('features.surfaceTap toggles chrome visibility from the spread surface', async () => {
    const { container } = render(MejiroReader, { props: { epub: fakeEpub() } });
    await waitFor(() => expect(container.querySelector('.mejiro-reader-spread')).not.toBeNull());
    const root = container.querySelector('.mejiro-reader') as HTMLElement;
    const spread = container.querySelector('.mejiro-reader-spread') as HTMLElement;

    const down = new Event('pointerdown', { bubbles: true }) as PointerEvent;
    Object.defineProperties(down, {
      button: { value: 0 },
      clientX: { value: 100 },
      clientY: { value: 100 },
      pointerType: { value: 'touch' },
    });
    spread.dispatchEvent(down);

    const up = new Event('pointerup', { bubbles: true }) as PointerEvent;
    Object.defineProperties(up, {
      clientX: { value: 100 },
      clientY: { value: 100 },
      pointerType: { value: 'touch' },
    });
    spread.dispatchEvent(up);

    await nextTick();
    expect(root.classList.contains('mejiro-reader--chrome-hidden')).toBe(true);
  });

  describe('immersive', () => {
    /** Makes the viewport answer every media query as a phone-sized one would. */
    function onPhone(): void {
      const media = vi
        .spyOn(window, 'matchMedia')
        .mockReturnValue({ matches: true } as MediaQueryList);
      onTestFinished(() => media.mockRestore());
    }

    async function mounted(props: Record<string, unknown>): Promise<HTMLElement> {
      const { container } = render(MejiroReader, { props: { epub: fakeEpub(), ...props } });
      await waitFor(() => expect(container.querySelector('.mejiro-reader-spread')).not.toBeNull());
      return container.querySelector('.mejiro-reader') as HTMLElement;
    }

    it('starts with the chrome hidden on a phone-sized viewport', async () => {
      onPhone();
      const root = await mounted({ immersive: true });
      expect(root.classList.contains('mejiro-reader--immersive')).toBe(true);
      expect(root.classList.contains('mejiro-reader--chrome-hidden')).toBe(true);
    });

    it('leaves the chrome showing on a larger viewport', async () => {
      const root = await mounted({ immersive: true });
      expect(root.classList.contains('mejiro-reader--chrome-hidden')).toBe(false);
    });

    it('is ignored when a tap cannot bring the chrome back', async () => {
      onPhone();
      const root = await mounted({ immersive: true, features: { surfaceTap: false } });
      expect(root.classList.contains('mejiro-reader--immersive')).toBe(false);
      expect(root.classList.contains('mejiro-reader--chrome-hidden')).toBe(false);
    });
  });
});

describe('MejiroReader (Vue) — chapterNavMode', () => {
  it("'panel' renders the side panel, not the select", () => {
    const { container } = render(MejiroReader, {
      props: { epub: fakeEpub(), chapterNavMode: 'panel' },
    });
    expect(container.querySelector('.mejiro-reader-chapter-panel')).not.toBeNull();
    expect(container.querySelector('.mejiro-reader-chapter-nav')).toBeNull();
    expect(
      container.querySelector('.mejiro-reader-body')?.classList.contains('has-chapter-panel'),
    ).toBe(true);
  });

  it("'both' renders the select and the side panel", () => {
    const { container } = render(MejiroReader, {
      props: { epub: fakeEpub(), chapterNavMode: 'both', title: 'T' },
    });
    expect(container.querySelector('.mejiro-reader-chapter-panel')).not.toBeNull();
    expect(container.querySelector('.mejiro-reader-chapter-nav')).not.toBeNull();
  });

  it("'none' renders neither chapter affordance", () => {
    const { container } = render(MejiroReader, {
      props: { epub: fakeEpub(), chapterNavMode: 'none' },
    });
    expect(container.querySelector('.mejiro-reader-chapter-panel')).toBeNull();
    expect(container.querySelector('.mejiro-reader-chapter-nav')).toBeNull();
  });
});

describe('MejiroReader (Vue) — events', () => {
  it("emits 'load' on initial mount when an epub prop is supplied", () => {
    const onLoad = vi.fn();
    render(MejiroReader, {
      props: { epub: fakeEpub() },
      attrs: { onLoad },
    });
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(onLoad.mock.calls[0][0].title).toBe('Test Book');
  });

  it("emits 'load' again when the epub prop changes", async () => {
    const onLoad = vi.fn();
    const { rerender } = render(MejiroReader, {
      props: { epub: null },
      attrs: { onLoad },
    });
    expect(onLoad).not.toHaveBeenCalled();
    await rerender({ epub: fakeEpub() });
    expect(onLoad).toHaveBeenCalledTimes(1);
    expect(onLoad.mock.calls[0][0].title).toBe('Test Book');
  });

  it("emits 'load' once per switch into a manuscript source, like an epub swap", async () => {
    const onLoad = vi.fn();
    const manuscript = [{ id: 'c1', title: '原稿章', body: '本文' }];
    const { container, rerender } = render(MejiroReader, {
      props: { manuscript, chapterNavMode: 'panel' },
      attrs: { onLoad },
    });
    expect(onLoad).toHaveBeenCalledTimes(1);

    await rerender({ manuscript: undefined, epub: fakeEpub() });
    expect(onLoad).toHaveBeenCalledTimes(2);

    await rerender({ manuscript: [...manuscript], epub: undefined });
    expect(onLoad).toHaveBeenCalledTimes(3);
    expect(container.textContent).toContain('原稿章');
  });

  it("emits 'chapter-change' when a chapter is selected via the panel", () => {
    const onChange = vi.fn();
    const { container } = render(MejiroReader, {
      props: { epub: fakeEpub(), chapterNavMode: 'panel' },
      attrs: { 'onUpdate:chapterIndex': onChange },
    });
    const cards = container.querySelectorAll('.mejiro-reader-chapter-card');
    (cards[1] as HTMLButtonElement).click();
    expect(onChange).toHaveBeenCalledWith(1);
  });

  it("emits 'error' when URL loading fails", async () => {
    const onError = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));

    render(MejiroReader, {
      props: { epubUrl: '/missing.epub' },
      attrs: { onError },
    });

    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    expect(onError.mock.calls[0][0]).toMatchObject({ name: 'MejiroError', code: 'fetch-failed' });
    expect(onError.mock.calls[0][0].cause).toMatchObject({ message: 'offline' });
    fetchSpy.mockRestore();
  });
});

describe('MejiroReader (Vue) — controlled spreadIndex', () => {
  it('applies the initial controlled spreadIndex after the layout is ready', async () => {
    vi.useFakeTimers();
    const reader = ref<MejiroReaderHandle | null>(null);
    const Wrapped = defineComponent({
      setup: () => () => h(MejiroReader, { ref: reader, epub: longEpub(), spreadIndex: 1 }),
    });

    render(Wrapped);
    await nextTick();
    await vi.runAllTimersAsync();
    await nextTick();

    expect(reader.value?.getSpreadPosition().spreadIndex).toBe(1);
    vi.useRealTimers();
  });

  it('returns to the prop value when the host ignores spread-idx-change', async () => {
    vi.useFakeTimers();
    try {
      const reader = ref<MejiroReaderHandle | null>(null);
      // The host records the request but leaves the prop where it was.
      const onSpreadIdxChange = vi.fn();
      const Wrapped = defineComponent({
        setup: () => () =>
          h(MejiroReader, {
            ref: reader,
            epub: longEpub(),
            spreadIndex: 0,
            'onUpdate:spreadIndex': onSpreadIdxChange,
          }),
      });

      render(Wrapped);
      await nextTick();
      await vi.runAllTimersAsync();
      await nextTick();
      expect(reader.value?.getSpreadPosition().spreadCount).toBeGreaterThan(1);

      reader.value?.next();
      await vi.runAllTimersAsync();
      await nextTick();

      expect(onSpreadIdxChange).toHaveBeenCalled();
      expect(reader.value?.getSpreadPosition().spreadIndex).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('MejiroReader (Vue) — scroll mode', () => {
  it('ignores the scroll it triggered itself and follows user scrolls', async () => {
    const wrapper = mount(MejiroReader, { props: { epub: longEpub(), mode: 'scroll' } });
    await waitFor(() => expect(wrapper.find('.mejiro-reader-scroll').exists()).toBe(true));
    const reader = wrapper.vm as unknown as MejiroReaderHandle;
    const turnStart = vi.fn();
    reader.subscribe('turnStart', turnStart);
    const scrollView = wrapper.findComponent(MejiroScrollView);

    scrollView.vm.$emit('update:visiblePage', 2, 'programmatic');
    await nextTick();

    expect(reader.getSpreadPosition().spreadIndex).toBe(0);
    expect(turnStart).not.toHaveBeenCalled();

    scrollView.vm.$emit('update:visiblePage', 2, 'user');
    await nextTick();

    expect(reader.getSpreadPosition().spreadIndex).toBe(1);
    expect(turnStart).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});

describe('MejiroReader (Vue) — epub precedence over epubUrl', () => {
  it('skips the URL fetch when an epub prop is supplied', () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(new ArrayBuffer(8), { status: 200 }));
    render(MejiroReader, {
      props: { epub: fakeEpub(), epubUrl: '/should-not-fetch.epub' },
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  it('falls back to epubUrl fetch when epub is not supplied', () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(new ArrayBuffer(8), { status: 200 }));
    render(MejiroReader, { props: { epubUrl: '/test.epub' } });
    expect(fetchSpy).toHaveBeenCalledWith('/test.epub', { signal: expect.any(AbortSignal) });
    fetchSpy.mockRestore();
  });

  it('renders manuscript chapters without an EPUB round-trip (manuscript source)', () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(new ArrayBuffer(8), { status: 200 }));
    const { container } = render(MejiroReader, {
      props: {
        manuscript: [
          { id: 'c1', title: '第一話', body: '本文一。' },
          { id: 'c2', title: '第二話', body: '本文二。' },
        ],
        title: 'T',
      },
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    const options = container.querySelectorAll('.mejiro-reader-chapter-nav option');
    expect(options.length).toBe(2);
    expect(options[0]?.textContent).toContain('第一話');
    fetchSpy.mockRestore();
  });

  it('takes the EPUB bytes from fetchEpub instead of the global fetch', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(new ArrayBuffer(8), { status: 200 }));
    const fetchEpub = vi.fn().mockResolvedValue(new ArrayBuffer(8));
    const onError = vi.fn();

    render(MejiroReader, {
      props: { epubUrl: '/private.epub', fetchEpub },
      attrs: { onError },
    });

    await waitFor(() => {
      expect(fetchEpub).toHaveBeenCalledWith('/private.epub', { signal: expect.any(AbortSignal) });
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    // The 8 zero bytes are not a ZIP, so the loader must surface the failure
    // rather than fall back to the global fetch.
    await waitFor(() => {
      expect(onError).toHaveBeenCalled();
    });
    fetchSpy.mockRestore();
  });

  it('passes fetchOptions through to the global fetch on first load', () => {
    const fetchOptions = { headers: { authorization: 'Bearer token' }, credentials: 'include' };
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(new ArrayBuffer(8), { status: 200 }));
    render(MejiroReader, { props: { epubUrl: '/private.epub', fetchOptions } });

    expect(fetchSpy).toHaveBeenCalledWith('/private.epub', {
      ...fetchOptions,
      signal: expect.any(AbortSignal),
    });
    fetchSpy.mockRestore();
  });

  it('honors the dialect prop when synthesizing the manuscript book', async () => {
    // Both dialects read ｜base《ruby》, but only 'mejiro' reads 《《...》》 as
    // emphasis — under 'narou' those characters stay literal body text.
    const body = '｜漢字《かんじ》と《《傍点》》です';
    const pageOf = async (dialect: 'mejiro' | 'narou'): Promise<HTMLElement> => {
      const { container } = render(MejiroReader, {
        props: { manuscript: [{ id: 'c1', title: 'タイトル', body }], dialect },
      });
      return waitFor(() => {
        const page = container.querySelector<HTMLElement>('.mejiro-reader-page-content');
        if (!page?.textContent) throw new Error('page not laid out yet');
        return page;
      });
    };

    const narou = await pageOf('narou');
    expect(narou.querySelector('ruby rt')?.textContent).toBe('かんじ');
    expect(narou.querySelector('.mejiro-emphasis')).toBeNull();
    expect(narou.textContent).toContain('《《傍点》》');

    const mejiro = await pageOf('mejiro');
    expect(mejiro.querySelector('ruby rt')?.textContent).toBe('かんじ');
    expect(mejiro.querySelector('.mejiro-emphasis')?.textContent).toBe('傍点');
    expect(mejiro.textContent).not.toContain('《《');
  });

  it('loads epubUrl after switching from controlled epub back to URL source', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(new ArrayBuffer(8), { status: 200 }));
    const { rerender } = render(MejiroReader, {
      props: { epub: fakeEpub(), epubUrl: '/initial.epub' },
    });
    expect(fetchSpy).not.toHaveBeenCalled();

    await rerender({ epub: undefined, epubUrl: '/after.epub' });
    await nextTick();

    expect(fetchSpy).toHaveBeenCalledWith('/after.epub', { signal: expect.any(AbortSignal) });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    fetchSpy.mockRestore();
  });

  it('reloads when epubUrl changes in uncontrolled URL mode', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(new ArrayBuffer(8), { status: 200 }));
    const { rerender } = render(MejiroReader, { props: { epubUrl: '/one.epub' } });
    expect(fetchSpy).toHaveBeenCalledWith('/one.epub', { signal: expect.any(AbortSignal) });

    await rerender({ epubUrl: '/two.epub' });
    await nextTick();

    expect(fetchSpy).toHaveBeenCalledWith('/two.epub', { signal: expect.any(AbortSignal) });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    fetchSpy.mockRestore();
  });

  it('uses the latest fetchOptions when epubUrl changes', async () => {
    const firstOptions = { headers: { authorization: 'Bearer one' } };
    const secondOptions = { headers: { authorization: 'Bearer two' } };
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(new ArrayBuffer(8), { status: 200 }));
    const { rerender } = render(MejiroReader, {
      props: { epubUrl: '/one.epub', fetchOptions: firstOptions },
    });
    expect(fetchSpy).toHaveBeenCalledWith('/one.epub', {
      ...firstOptions,
      signal: expect.any(AbortSignal),
    });

    await rerender({ epubUrl: '/two.epub', fetchOptions: secondOptions });
    await nextTick();

    expect(fetchSpy).toHaveBeenCalledWith('/two.epub', {
      ...secondOptions,
      signal: expect.any(AbortSignal),
    });
    fetchSpy.mockRestore();
  });
});

describe('MejiroReader (Vue) — uncontrolled spreadIndex', () => {
  it('does not emit a synthetic spread-idx-change on initial mount', async () => {
    const onSpreadIdxChange = vi.fn();
    render(MejiroReader, {
      props: { epub: fakeEpub() },
      attrs: { 'onUpdate:spreadIndex': onSpreadIdxChange },
    });

    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();

    expect(onSpreadIdxChange).not.toHaveBeenCalled();
  });
});

describe('MejiroReader (Vue) — imperative handle', () => {
  it('exposes goToSpread / next / prev / goToChapter / getSpreadPosition via ref', () => {
    let handle: MejiroReaderHandle | null = null;
    const Wrapper = defineComponent({
      setup() {
        const reader = ref<MejiroReaderHandle | null>(null);
        return () =>
          h(MejiroReader, {
            ref: (instance: unknown) => {
              const resolved = instance as MejiroReaderHandle | null;
              reader.value = resolved;
              handle = resolved;
            },
            epub: fakeEpub(),
          });
      },
    });
    render(Wrapper);
    expect(handle).not.toBeNull();
    const h0 = handle as unknown as MejiroReaderHandle;
    expect(typeof h0.goToSpread).toBe('function');
    expect(typeof h0.next).toBe('function');
    expect(typeof h0.prev).toBe('function');
    expect(typeof h0.goToChapter).toBe('function');
    const pos = h0.getSpreadPosition();
    expect(pos.chapterIndex).toBe(0);
    expect(pos.spreadIndex).toBe(0);
    expect(typeof pos.pageCount).toBe('number');
    expect(typeof pos.spreadCount).toBe('number');
  });

  function mountHandle(): { handle: MejiroReaderHandle; unmount: () => void } {
    let handle: MejiroReaderHandle | null = null;
    const Wrapper = defineComponent({
      setup() {
        return () =>
          h(MejiroReader, {
            ref: (instance: unknown) => {
              handle = instance as MejiroReaderHandle | null;
            },
            epub: fakeEpub(),
          });
      },
    });
    const { unmount } = render(Wrapper);
    expect(handle).not.toBeNull();
    return { handle: handle as unknown as MejiroReaderHandle, unmount };
  }

  it('goToAnchor returns a Promise', () => {
    const { handle, unmount } = mountHandle();
    const result = handle.goToAnchor({ chapterIndex: 0, paragraphIndex: 0, charIndex: 0 });
    expect(result).toBeInstanceOf(Promise);
    void result.catch(() => {});
    unmount();
  });
});

describe('MejiroReader (Vue) — annotations', () => {
  it('paints annotation highlights in the color the annotation asked for', async () => {
    vi.useFakeTimers();
    try {
      const { container } = render(MejiroReader, {
        props: {
          epub: longEpub(),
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
      await vi.runAllTimersAsync();
      await nextTick();

      const rects = Array.from(container.querySelectorAll<HTMLElement>('.mejiro-selection-rect'));
      expect(rects.length).toBeGreaterThan(0);
      for (const rect of rects) {
        expect(rect.style.backgroundColor).toBe('rgb(255, 235, 59)');
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it('paints annotation highlights only on the spread they belong to', async () => {
    vi.useFakeTimers();
    try {
      const epub = longEpub();
      const annotations = [
        {
          chapterIndex: 0,
          start: { paragraphIndex: 0, charIndex: 0 },
          end: { paragraphIndex: 0, charIndex: 8 },
        },
      ];
      let instance: unknown = null;
      const Wrapper = defineComponent({
        setup() {
          return () =>
            h(MejiroReader, {
              ref: (el: unknown) => {
                instance = el;
              },
              epub,
              annotations,
            });
        },
      });
      const { container } = render(Wrapper);
      await vi.runAllTimersAsync();
      await nextTick();
      const handle = instance as MejiroReaderHandle;

      expect(handle.getSpreadPosition().spreadCount).toBeGreaterThan(3);
      expect(container.querySelectorAll('.mejiro-selection-rect').length).toBeGreaterThan(0);

      handle.goToSpread(3);
      await vi.runAllTimersAsync();
      await nextTick();
      expect(handle.getSpreadPosition().spreadIndex).toBe(3);
      expect(container.querySelectorAll('.mejiro-selection-rect').length).toBe(0);

      handle.goToSpread(0);
      await vi.runAllTimersAsync();
      await nextTick();
      expect(container.querySelectorAll('.mejiro-selection-rect').length).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('MejiroReader (Vue) — runtime option changes', () => {
  it('turns pages from arrow keys on its own root only while features.keyboard is on', async () => {
    vi.useFakeTimers();
    const addSpy = vi.spyOn(window, 'addEventListener');
    try {
      const wrapper = mount(MejiroReader, {
        props: { epub: longEpub(), features: { keyboard: false } },
        attachTo: document.body,
      });
      await settle();
      const reader = wrapper.vm as unknown as MejiroReaderHandle;
      const root = wrapper.find('.mejiro-reader');
      expect(root.attributes('tabindex')).toBeUndefined();

      await root.trigger('keydown', { key: 'ArrowLeft' });
      await settle();
      expect(reader.getSpreadPosition().spreadIndex).toBe(0);

      await wrapper.setProps({ features: { keyboard: true } });
      expect(root.attributes('tabindex')).toBe('0');
      await root.trigger('keydown', { key: 'ArrowLeft' });
      await settle();
      expect(reader.getSpreadPosition().spreadIndex).toBe(1);

      // A key pressed outside the reader is not navigation.
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      await settle();
      expect(reader.getSpreadPosition().spreadIndex).toBe(1);
      expect(addSpy.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(0);
      wrapper.unmount();
    } finally {
      addSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('emits error for a failed option application instead of rejecting', async () => {
    const failure = new Error('font unavailable');
    const spy = vi.spyOn(MejiroBook.prototype, 'updateOptions').mockRejectedValue(failure);
    try {
      const wrapper = mount(MejiroReader, { props: { epub: fakeEpub() } });
      const reader = wrapper.vm as unknown as MejiroReaderHandle;

      await expect(reader.updateOptions({ fontFamily: '"Missing Font"' })).resolves.toBeUndefined();
      expect(wrapper.emitted('error')?.[0]).toEqual([failure]);
      wrapper.unmount();
    } finally {
      spy.mockRestore();
    }
  });

  it('emits a failed chapter layout on mount as one error event', async () => {
    const failure = new Error('layout failed');
    const spy = vi.spyOn(MejiroBook.prototype, 'layoutChapter').mockRejectedValue(failure);
    try {
      const wrapper = mount(MejiroReader, { props: { epub: fakeEpub() } });

      await vi.waitFor(() => expect(wrapper.emitted('error')).toEqual([[failure]]));
      await flushPromises();
      expect(wrapper.emitted('error')).toEqual([[failure]]);
      wrapper.unmount();
    } finally {
      spy.mockRestore();
    }
  });
});

describe('MejiroReader (Vue) — slots', () => {
  it('#logo slot replaces the default logo block', () => {
    const { container } = render(MejiroReader, {
      slots: { logo: '<div class="custom-logo">Custom</div>' },
    });
    expect(container.querySelector('.custom-logo')?.textContent).toBe('Custom');
    expect(container.querySelector('.mejiro-reader-logo')).toBeNull();
  });
});

/** Drains timers and pending renders, including those one round schedules for the next. */
async function settle(step?: () => void): Promise<void> {
  step?.();
  for (let i = 0; i < 3; i++) {
    await vi.runAllTimersAsync();
    await nextTick();
  }
}

/** Long chapter 0 (several spreads) followed by a one-spread chapter 1. */
function twoChapterEpub(): EpubBook {
  return {
    title: 'Two Chapters',
    author: 'Author',
    chapters: [
      longEpub().chapters[0],
      { title: 'Short', paragraphs: [{ text: 'b', inlineAnnotations: [] }] },
    ],
  };
}

/** Two long chapters whose text differs, so one anchor lands on different spreads in each. */
function unevenChaptersEpub(): EpubBook {
  return {
    title: 'Uneven',
    author: 'Author',
    chapters: [
      {
        title: 'Sparse',
        paragraphs: Array.from({ length: 80 }, () => ({ text: 'あ', inlineAnnotations: [] })),
      },
      longEpub().chapters[0],
    ],
  };
}

/** Whether `anchor` lies in the half-open range `[start, end)`. */
function inRange(
  anchor: { paragraphIndex: number; charIndex: number },
  range: {
    start: { paragraphIndex: number; charIndex: number };
    end: { paragraphIndex: number; charIndex: number };
  },
): boolean {
  const cmp = (a: typeof anchor, b: typeof anchor) =>
    a.paragraphIndex - b.paragraphIndex || a.charIndex - b.charIndex;
  return cmp(range.start, anchor) <= 0 && cmp(anchor, range.end) < 0;
}

/** Renders a MejiroReader and returns a getter for its exposed handle. */
function renderReader(props: Record<string, unknown>): () => MejiroReaderHandle {
  const reader = ref<MejiroReaderHandle | null>(null);
  const Wrapped = defineComponent({
    setup: () => () => h(MejiroReader, { ref: reader, ...props }),
  });
  render(Wrapped);
  return () => reader.value as MejiroReaderHandle;
}

describe('MejiroReader (Vue) — lifecycle event parity', () => {
  // The React suite drives the identical scenario and asserts the identical log.
  it('emits one event set per spread change and none for mount or a same-spread re-layout', async () => {
    vi.useFakeTimers();
    try {
      const log: string[] = [];
      const handle = renderReader({
        epub: twoChapterEpub(),
        'onPage-read': (anchor: { chapterIndex: number }) =>
          log.push(`pageRead:${anchor.chapterIndex}`),
        'onChapter-finished': (ch: number) => log.push(`chapterFinishedProp:${ch}`),
      });
      await settle();
      handle().subscribe('spreadIndexChange', (p) =>
        log.push(`spreadChanged:${p.chapterIndex}:${p.spreadIndex}`),
      );
      handle().subscribe('chapterFinished', (p) => log.push(`chapterFinished:${p.chapterIndex}`));
      const totalBefore = handle().getSpreadPosition().spreadCount;
      expect(totalBefore).toBeGreaterThan(2);
      expect(log).toEqual([]);

      await settle(() => handle().next());
      expect(log.splice(0)).toEqual(['pageRead:0', 'spreadChanged:0:1']);

      await settle(() => handle().prev());
      expect(log.splice(0)).toEqual(['pageRead:0', 'spreadChanged:0:0']);

      // A re-layout that keeps the reader on spread 0 emits nothing.
      await settle(() => void handle().updateOptions({ lineSpacing: 3 }));
      expect(handle().getSpreadPosition().spreadCount).not.toBe(totalBefore);
      expect(handle().getSpreadPosition().spreadIndex).toBe(0);
      expect(log).toEqual([]);

      const last = handle().getSpreadPosition().spreadCount - 1;
      await settle(() => handle().goToSpread(last));
      expect(log.splice(0)).toEqual([
        'pageRead:0',
        `spreadChanged:0:${last}`,
        'chapterFinished:0',
        'chapterFinishedProp:0',
      ]);

      await settle(() => handle().goToChapter(1));
      expect(log.splice(0)).toEqual([
        'pageRead:0',
        'spreadChanged:1:0',
        'chapterFinished:1',
        'chapterFinishedProp:1',
      ]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('MejiroReader (Vue) — reading position', () => {
  it('keeps the visible anchor on screen across an option-driven re-layout', async () => {
    vi.useFakeTimers();
    try {
      const handle = renderReader({ epub: longEpub() });
      await settle();
      await settle(() => handle().goToSpread(3));
      const anchor = handle().getAnchor();
      const totalBefore = handle().getSpreadPosition().spreadCount;
      expect(anchor).not.toBeNull();

      await settle(() => void handle().updateOptions({ lineSpacing: 3 }));

      expect(handle().getSpreadPosition().spreadCount).not.toBe(totalBefore);
      const range = handle().getVisibleRange();
      expect(range).not.toBeNull();
      expect(
        inRange(anchor as NonNullable<typeof anchor>, range as NonNullable<typeof range>),
      ).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('breaks each paragraph once across an option-driven re-layout', async () => {
    vi.useFakeTimers();
    try {
      const handle = renderReader({ epub: longEpub() });
      await settle();
      breakCalls.count = 0;

      await settle(() => void handle().updateOptions({ kinsoku: 'loose' }));

      expect(handle().getSpreadPosition().spreadCount).toBeGreaterThan(0);
      expect(breakCalls.count).toBe(longEpub().chapters[0].paragraphs.length);
    } finally {
      vi.useRealTimers();
    }
  });

  it('resolves goToAnchor to another chapter against that chapter layout', async () => {
    vi.useFakeTimers();
    try {
      const handle = renderReader({ epub: unevenChaptersEpub() });
      await settle();
      const target = { chapterIndex: 1, paragraphIndex: 40, charIndex: 0 };
      let done = false;
      await settle(() => {
        void handle()
          .goToAnchor(target)
          .then(() => {
            done = true;
          });
      });

      expect(done).toBe(true);
      expect(handle().getSpreadPosition().chapterIndex).toBe(1);
      expect(handle().getSpreadPosition().spreadIndex).toBeGreaterThan(0);
      const range = handle().getVisibleRange();
      expect(range?.chapterIndex).toBe(1);
      expect(inRange(target, range as NonNullable<typeof range>)).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('MejiroReader (Vue) — limits', () => {
  it('accepts a partial limits override and applies it to the reader-loaded EPUB', async () => {
    const onError = vi.fn();
    const fetchEpub = vi.fn().mockResolvedValue(new ArrayBuffer(8));
    const limits: MejiroReaderProps['limits'] = { maxInputBytes: 4 };
    render(MejiroReader, { props: { epubUrl: '/book.epub', fetchEpub, limits, onError } });

    await waitFor(() => expect(onError).toHaveBeenCalled());
    expect(onError.mock.calls[0][0].message).toBe(
      'EPUB exceeds the compressed input limit (4 bytes)',
    );
  });
});

/** Makes glyph widths follow the canvas font size, so heading styles move line breaks. */
function measureByFontSize(): () => void {
  const proto = HTMLCanvasElement.prototype as unknown as { getContext: () => unknown };
  const original = proto.getContext;
  const context = {
    font: '',
    measureText(text: string) {
      return { width: text.length * Number(/([\d.]+)px/.exec(this.font)?.[1] ?? 10) };
    },
  };
  proto.getContext = () => context;
  return () => {
    proto.getContext = original;
  };
}

describe('MejiroReader (Vue) — heading option re-flow', () => {
  it('re-paginates the displayed chapter after a heading style change', async () => {
    vi.useFakeTimers();
    const restoreMeasure = measureByFontSize();
    try {
      const epub: EpubBook = {
        title: 'Headings',
        author: 'Author',
        chapters: [
          {
            title: 'Headings',
            paragraphs: Array.from({ length: 60 }, (_, i) => ({
              text: `見出し${i}`.repeat(8),
              inlineAnnotations: [],
              headingLevel: 1,
            })),
          },
        ],
      };
      const reader = ref<MejiroReaderHandle | null>(null);
      const { container } = render(
        defineComponent({ setup: () => () => h(MejiroReader, { ref: reader, epub }) }),
      );
      const handle = () => reader.value as MejiroReaderHandle;
      await settle();
      const pageText = () => container.querySelector('.mejiro-reader-page-content')?.textContent;
      const before = { total: handle().getSpreadPosition().pageCount, text: pageText() };

      await settle(() => void handle().updateOptions({ headingStyles: { 1: { scale: 3 } } }));

      expect(handle().getSpreadPosition().pageCount).toBeGreaterThan(before.total);
      expect(pageText()?.length).toBeLessThan(before.text?.length ?? 0);
    } finally {
      restoreMeasure();
      vi.useRealTimers();
    }
  });
});

describe('MejiroReader (Vue) — manuscript source identity', () => {
  // The React suite drives the identical scenario.
  it('keeps chapter, spread and layout when a new array with equal content arrives', async () => {
    vi.useFakeTimers();
    const layoutSpy = vi.spyOn(MejiroBook.prototype, 'layoutChapter');
    try {
      const body = Array.from({ length: 40 }, (_, i) => `段落${i}。`.repeat(60)).join('\n\n');
      const chapters = () => [
        { id: 'c1', title: '一', body },
        { id: 'c2', title: '二', body },
      ];
      const onLoad = vi.fn();
      const manuscript = ref(chapters());
      const reader = ref<MejiroReaderHandle | null>(null);
      render(
        defineComponent({
          setup: () => () => h(MejiroReader, { ref: reader, manuscript: manuscript.value, onLoad }),
        }),
      );
      const handle = () => reader.value as MejiroReaderHandle;
      await settle();
      await settle(() => handle().goToChapter(1));
      await settle(() => handle().goToSpread(2));
      const layoutsBefore = layoutSpy.mock.calls.length;
      expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: 2 });

      await settle(() => {
        manuscript.value = chapters();
      });

      expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: 2 });
      expect(layoutSpy.mock.calls.length).toBe(layoutsBefore);
      expect(onLoad).toHaveBeenCalledTimes(1);

      // A real content edit re-lays out the chapter but keeps the chapter selection.
      const edited = chapters();
      edited[1] = { ...edited[1], body: `${body}\n\n追記` };
      await settle(() => {
        manuscript.value = edited;
      });

      expect(layoutSpy.mock.calls.length).toBeGreaterThan(layoutsBefore);
      expect(handle().getSpreadPosition().chapterIndex).toBe(1);
      expect(onLoad).toHaveBeenCalledTimes(1);
    } finally {
      layoutSpy.mockRestore();
      vi.useRealTimers();
    }
  });
});

/** One chapter of `pages` paragraphs, each filling exactly one page in the test DOM. */
function pagedEpub(pages: number): EpubBook {
  return {
    title: 'Paged',
    author: 'Author',
    chapters: [
      {
        title: 'Paged Chapter',
        paragraphs: Array.from({ length: pages }, (_, i) => ({
          text: `段落${i}。`.repeat(40),
          inlineAnnotations: [],
        })),
      },
    ],
  };
}

/** Header page numbers of the rendered pages, in DOM order (right page first). */
function shownPageNumbers(container: Element): string[] {
  return Array.from(
    container.querySelectorAll('.mejiro-reader-page .mejiro-reader-page-header-num'),
    (el) => el.textContent ?? '',
  );
}

/** Renders a MejiroReader, returning its container and a getter for its exposed handle. */
function renderReaderIn(props: Record<string, unknown>): {
  container: Element;
  handle: () => MejiroReaderHandle;
} {
  const reader = ref<MejiroReaderHandle | null>(null);
  const Wrapped = defineComponent({
    setup: () => () => h(MejiroReader, { ref: reader, ...props }),
  });
  const { container } = render(Wrapped);
  return { container, handle: () => reader.value as MejiroReaderHandle };
}

/**
 * Stubs the reading surface's box and `ResizeObserver`. `client` also drives
 * `clientWidth` / `clientHeight`, so page size (and pagination) follow the box.
 */
function stubSurface(
  width: number,
  height: number,
  client: boolean,
): { resize: (width: number, height: number) => void; restore: () => void } {
  const box = { width, height };
  const observers = new Set<ResizeObserverCallback>();
  class MockResizeObserver {
    constructor(private readonly cb: ResizeObserverCallback) {}
    observe(): void {
      observers.add(this.cb);
    }
    unobserve(): void {}
    disconnect(): void {
      observers.delete(this.cb);
    }
  }
  const originalResizeObserver = globalThis.ResizeObserver;
  vi.stubGlobal('ResizeObserver', MockResizeObserver);
  const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
    () =>
      ({
        ...box,
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: box.width,
        bottom: box.height,
        toJSON: () => ({}),
      }) as DOMRect,
  );
  const clientSpies = client
    ? [
        vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => box.width),
        vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => box.height),
      ]
    : [];
  return {
    resize(w, h) {
      box.width = w;
      box.height = h;
      for (const cb of [...observers]) cb([], {} as ResizeObserver);
    },
    restore() {
      rectSpy.mockRestore();
      for (const spy of clientSpies) spy.mockRestore();
      vi.stubGlobal('ResizeObserver', originalResizeObserver);
    },
  };
}

describe('MejiroReader (Vue) — single-page mode', () => {
  // The React suite drives the identical scenarios.
  it.each([7, 6])(
    'next() from page 0 shows each page of a %i-page chapter once, in order',
    async (n) => {
      vi.useFakeTimers();
      try {
        const { container, handle } = renderReaderIn({ epub: pagedEpub(n), spreadMode: 'single' });
        await settle();
        const events: number[] = [];
        handle().subscribe('spreadIndexChange', (p) => events.push(p.spreadIndex));
        const spreadCount = Math.ceil(n / 2);
        expect(handle().getSpreadPosition()).toMatchObject({ pageCount: n, spreadCount });

        const shown: string[] = [];
        for (let i = 0; i < n; i++) {
          expect(handle().getSpreadPosition().spreadIndex).toBe(Math.floor(i / 2));
          shown.push(...shownPageNumbers(container));
          await settle(() => handle().next());
        }
        expect(shown).toEqual(Array.from({ length: n }, (_, i) => String(i + 1)));
        expect(handle().getSpreadPosition().spreadIndex).toBe(spreadCount - 1);
        // One spreadIndexChange per layout spread entered; turning to a left page keeps the spread.
        expect(events).toEqual(Array.from({ length: spreadCount - 1 }, (_, i) => i + 1));
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('goToSpread(n) shows the right page of layout spread n', async () => {
    vi.useFakeTimers();
    try {
      const { container, handle } = renderReaderIn({ epub: pagedEpub(7), spreadMode: 'single' });
      await settle();
      await settle(() => handle().goToSpread(2));
      expect(shownPageNumbers(container)).toEqual(['5']);
      await settle(() => handle().goToSpread(1));
      expect(shownPageNumbers(container)).toEqual(['3']);
      expect(handle().getSpreadPosition().spreadIndex).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the page on screen when auto flips between double and single', async () => {
    const surface = stubSurface(1200, 800, false);
    vi.useFakeTimers();
    try {
      const { container, handle } = renderReaderIn({ epub: pagedEpub(7), spreadMode: 'auto' });
      await settle();
      await settle(() => handle().goToSpread(1));
      expect(shownPageNumbers(container)).toEqual(['3', '4']);
      const spreadStart = handle().getAnchor();

      // Double → single: the spread's first page in reading order.
      await settle(() => surface.resize(600, 900));
      expect(handle().getSpreadPosition().spreadIndex).toBe(1);
      expect(shownPageNumbers(container)).toEqual(['3']);
      expect(handle().getAnchor()).toEqual(spreadStart);

      // Single on a left page → double: the spread containing it.
      await settle(() => handle().next());
      expect(shownPageNumbers(container)).toEqual(['4']);
      const leftStart = handle().getAnchor();
      await settle(() => surface.resize(1200, 800));
      expect(handle().getSpreadPosition().spreadIndex).toBe(1);
      expect(shownPageNumbers(container)).toEqual(['3', '4']);
      const range = handle().getVisibleRange();
      expect(
        inRange(leftStart as NonNullable<typeof leftStart>, range as NonNullable<typeof range>),
      ).toBe(true);
    } finally {
      vi.useRealTimers();
      surface.restore();
    }
  });
  it('keeps the passage on screen when an auto flip also re-paginates the chapter', async () => {
    const surface = stubSurface(1600, 900, true);
    vi.useFakeTimers();
    try {
      const { container, handle } = renderReaderIn({ epub: pagedEpub(120), spreadMode: 'auto' });
      await settle();
      // The first observer callback reports the real box, as a browser does on mount.
      await settle(() => surface.resize(1600, 900));
      await settle(() => handle().goToSpread(3));
      const spreadStart = handle().getAnchor() as NonNullable<
        ReturnType<MejiroReaderHandle['getAnchor']>
      >;

      await settle(() => surface.resize(700, 1000));
      const inSingle = handle().getSpreadPosition();
      expect(shownPageNumbers(container)).toHaveLength(1);
      expect(inSingle.spreadCount).toBe(Math.ceil(inSingle.pageCount / 2));
      expect(
        inRange(
          spreadStart,
          handle().getVisibleRange() as NonNullable<
            ReturnType<MejiroReaderHandle['getVisibleRange']>
          >,
        ),
      ).toBe(true);

      // Land on a left page, then flip back.
      // Odd page numbers are right pages.
      if (Number(shownPageNumbers(container)[0]) % 2 === 1) await settle(() => handle().next());
      await settle(() => handle().next());
      await settle(() => handle().next());
      const pageStart = handle().getAnchor() as NonNullable<
        ReturnType<MejiroReaderHandle['getAnchor']>
      >;
      await settle(() => surface.resize(1600, 900));
      const inDouble = handle().getSpreadPosition();
      expect(inDouble.spreadCount).toBe(Math.ceil(inDouble.pageCount / 2));
      expect(
        inRange(
          pageStart,
          handle().getVisibleRange() as NonNullable<
            ReturnType<MejiroReaderHandle['getVisibleRange']>
          >,
        ),
      ).toBe(true);
    } finally {
      vi.useRealTimers();
      surface.restore();
    }
  });
});

describe('MejiroReader (Vue) — image overlays', () => {
  function imageButton(container: Element): HTMLButtonElement {
    return Array.from(container.querySelectorAll<HTMLButtonElement>('.mejiro-reader-btn')).find(
      (b) => b.textContent === enMessages.imageButton,
    ) as HTMLButtonElement;
  }
  const rectStyles = (container: Element) =>
    Array.from(container.querySelectorAll<HTMLElement>('.mejiro-selection-rect'), (el) =>
      el.getAttribute('style'),
    );

  it('re-derives annotation highlights when an image reflows the text', async () => {
    vi.useFakeTimers();
    try {
      const { container } = renderReaderIn({
        epub: longEpub(),
        features: { imageOverlayButton: true },
        title: 'T',
        annotations: [
          {
            chapterIndex: 0,
            start: { paragraphIndex: 0, charIndex: 0 },
            end: { paragraphIndex: 0, charIndex: 320 },
          },
        ],
      });
      await settle();
      const before = rectStyles(container);
      expect(before.length).toBeGreaterThan(0);

      await settle(() => imageButton(container).click());
      expect(container.querySelector('.mejiro-reader-image-overlay')).not.toBeNull();
      expect(rectStyles(container)).not.toEqual(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it('re-reads the scroll-mode pages when an image reflows the text', async () => {
    vi.useFakeTimers();
    try {
      const { container } = renderReaderIn({
        epub: longEpub(),
        features: { imageOverlayButton: true },
        title: 'T',
        mode: 'scroll',
      });
      await settle();
      const firstPage = () =>
        container.querySelector('[data-page-idx="0"] .mejiro-reader-page-content')?.innerHTML;
      const before = firstPage();
      expect(before).toBeTruthy();

      await settle(() => imageButton(container).click());
      expect(container.querySelector('.mejiro-reader-image-overlay')).not.toBeNull();
      expect(firstPage()).not.toBe(before);
    } finally {
      vi.useRealTimers();
    }
  });

  it('places a new image on the single page shown', async () => {
    vi.useFakeTimers();
    try {
      const { container, handle } = renderReaderIn({
        epub: pagedEpub(6),
        features: { imageOverlayButton: true },
        title: 'T',
        spreadMode: 'single',
      });
      await settle();
      await settle(() => handle().next());
      expect(container.querySelector('.mejiro-reader-page--left')).not.toBeNull();

      await settle(() => imageButton(container).click());
      const overlay = container.querySelector<HTMLElement>(
        '.mejiro-reader-page--left .mejiro-reader-image-overlay',
      );
      const pageWidth = Number.parseFloat(
        container.querySelector<HTMLElement>('.mejiro-reader-page--left')?.style.width ?? '',
      );
      const left = Number.parseFloat(overlay?.style.left ?? '');
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left).toBeLessThan(pageWidth);
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops the images when the chapter changes', async () => {
    vi.useFakeTimers();
    try {
      const { container, handle } = renderReaderIn({
        epub: twoChapterEpub(),
        features: { imageOverlayButton: true },
        title: 'T',
      });
      await settle();
      await settle(() => imageButton(container).click());
      expect(imageButton(container).classList.contains('is-active')).toBe(true);

      await settle(() => handle().goToChapter(1));
      expect(imageButton(container).classList.contains('is-active')).toBe(false);
      await settle(() => handle().goToChapter(0));
      expect(container.querySelector('.mejiro-reader-image-overlay')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops the images when the reader loads another book itself', async () => {
    const bytes = async (title: string) =>
      new EpubProject({
        metadata: { title },
        chapters: [{ title, body: `${title}の本文。` }],
        includeTitlePage: false,
      }).export();
    const books: Record<string, ArrayBuffer> = {
      '/a.epub': await bytes('甲'),
      '/b.epub': await bytes('乙'),
    };
    const fetchEpub = vi.fn(async (url: string) => books[url]);
    const onLoad = vi.fn();
    const { container, rerender } = render(MejiroReader, {
      props: {
        epubUrl: '/a.epub',
        fetchEpub,
        features: { imageOverlayButton: true },
        title: 'T',
        onLoad,
      },
    });
    await waitFor(() =>
      expect(container.querySelector('.mejiro-reader-page-content')).not.toBeNull(),
    );
    imageButton(container).click();
    await nextTick();
    expect(imageButton(container).classList.contains('is-active')).toBe(true);

    await rerender({ epubUrl: '/b.epub' });
    await waitFor(() => expect(onLoad).toHaveBeenCalledTimes(2));
    await nextTick();
    expect(imageButton(container).classList.contains('is-active')).toBe(false);
  });

  it('ends the visible range of the last spread at the NFC end of the chapter', async () => {
    vi.useFakeTimers();
    try {
      const { handle } = renderReaderIn({
        epub: {
          title: 'NFC',
          author: 'Author',
          chapters: [
            {
              title: 'Only',
              // Decomposed: three characters, six code points.
              paragraphs: [{ text: 'か\u3099'.repeat(3), inlineAnnotations: [] }],
            },
          ],
        } satisfies EpubBook,
      });
      await settle();
      const range = handle().getVisibleRange();
      expect(range?.chapterIndex).toBe(0);
      expect(range?.end).toEqual({ paragraphIndex: 0, charIndex: 3 });
    } finally {
      vi.useRealTimers();
    }
  });
});

/** EPUB bytes of a short chapter 0 and a long chapter 1, as a URL-mode reader fetches them. */
async function twoChapterBytes(): Promise<ArrayBuffer> {
  return new EpubProject({
    metadata: { title: '二章' },
    chapters: [
      { title: '一', body: '短い。' },
      {
        title: '二',
        body: Array.from({ length: 80 }, (_, i) => `段落${i}。`.repeat(80)).join('\n\n'),
      },
    ],
    includeTitlePage: false,
  }).export();
}

/** A promise with its resolve / reject handles exposed. */
function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: Error) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Records whether `promise` has settled. */
function track(promise: Promise<void> | undefined): { settled: boolean } {
  const state = { settled: false };
  void promise?.then(() => {
    state.settled = true;
  });
  return state;
}

/** Renders a MejiroReader and returns a getter for its handle plus `unmount`. */
function renderUnmountable(props: Record<string, unknown>): {
  handle: () => MejiroReaderHandle;
  unmount: () => void;
} {
  const reader = ref<MejiroReaderHandle | null>(null);
  const Wrapped = defineComponent({
    setup: () => () => h(MejiroReader, { ref: reader, ...props }),
  });
  const { unmount } = render(Wrapped);
  return { handle: () => reader.value as MejiroReaderHandle, unmount };
}

describe('MejiroReader (Vue) — goToAnchor settles on every path', () => {
  it('settles without moving when the anchor position does not exist', async () => {
    vi.useFakeTimers();
    try {
      const handle = renderReader({ epub: longEpub() });
      await settle();
      let state = { settled: false };
      await settle(() => {
        state = track(handle().goToAnchor({ chapterIndex: 0, paragraphIndex: 9999, charIndex: 0 }));
      });
      expect(state.settled).toBe(true);
      expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 0, spreadIndex: 0 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('settles without moving when the anchor chapter does not exist', async () => {
    vi.useFakeTimers();
    try {
      const onChapterChange = vi.fn();
      const handle = renderReader({ epub: fakeEpub(), 'onUpdate:chapterIndex': onChapterChange });
      await settle();
      let state = { settled: false };
      await settle(() => {
        state = track(handle().goToAnchor({ chapterIndex: 99, paragraphIndex: 0, charIndex: 0 }));
      });
      expect(state.settled).toBe(true);
      expect(handle().getSpreadPosition().chapterIndex).toBe(0);
      expect(onChapterChange).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('settles a pending call once a newer one supersedes it', async () => {
    const pending = deferred<ArrayBuffer>();
    const { handle, unmount } = renderUnmountable({
      epubUrl: '/book.epub',
      fetchEpub: () => pending.promise,
    });
    const first = track(handle().goToAnchor({ chapterIndex: 1, paragraphIndex: 0, charIndex: 0 }));
    await Promise.resolve();
    expect(first.settled).toBe(false);

    void handle().goToAnchor({ chapterIndex: 1, paragraphIndex: 1, charIndex: 0 });
    await waitFor(() => expect(first.settled).toBe(true));
    unmount();
  });

  it('settles a pending call on unmount', async () => {
    const pending = deferred<ArrayBuffer>();
    const { handle, unmount } = renderUnmountable({
      epubUrl: '/book.epub',
      fetchEpub: () => pending.promise,
    });
    const state = track(handle().goToAnchor({ chapterIndex: 1, paragraphIndex: 0, charIndex: 0 }));
    await Promise.resolve();
    expect(state.settled).toBe(false);

    unmount();
    await waitFor(() => expect(state.settled).toBe(true));
  });

  it('applies a call made before the book loads once it has loaded', async () => {
    const bytes = await twoChapterBytes();
    const pending = deferred<ArrayBuffer>();
    const handle = renderReader({ epubUrl: '/book.epub', fetchEpub: () => pending.promise });
    const target = { chapterIndex: 1, paragraphIndex: 40, charIndex: 0 };
    const state = track(handle().goToAnchor(target));

    pending.resolve(bytes);

    await waitFor(() => expect(state.settled).toBe(true), { timeout: 3000 });
    await waitFor(() => expect(handle().getSpreadPosition().spreadIndex).toBeGreaterThan(0));
    expect(handle().getSpreadPosition().chapterIndex).toBe(1);
    const range = handle().getVisibleRange();
    expect(range?.chapterIndex).toBe(1);
    expect(inRange(target, range as NonNullable<typeof range>)).toBe(true);
  });
});

describe('MejiroReader (Vue) — chapter index range', () => {
  it('clamps goToChapter into the book chapters', async () => {
    const handle = renderReader({ epub: fakeEpub() });

    handle().goToChapter(99);
    await nextTick();
    expect(handle().getSpreadPosition().chapterIndex).toBe(1);

    handle().goToChapter(-3);
    await nextTick();
    expect(handle().getSpreadPosition().chapterIndex).toBe(0);
  });

  it('reports a clamped chapter under a controlled chapterIndex without moving', async () => {
    const onChapterIndexChange = vi.fn();
    const handle = renderReader({
      epub: fakeEpub(),
      chapterIndex: 0,
      'onUpdate:chapterIndex': onChapterIndexChange,
    });

    handle().goToChapter(99);
    await nextTick();
    expect(onChapterIndexChange).toHaveBeenLastCalledWith(1);
    expect(handle().getSpreadPosition().chapterIndex).toBe(0);
  });

  it('clamps an out-of-range controlled chapter', () => {
    const handle = renderReader({ epub: fakeEpub(), chapterIndex: 5 });
    expect(handle().getSpreadPosition().chapterIndex).toBe(1);
  });
});

describe('MejiroReader (Vue) — book swap baseline', () => {
  it('fires no lifecycle event for the first position of a newly loaded book', async () => {
    vi.useFakeTimers();
    try {
      const log: string[] = [];
      const book = shallowRef<EpubBook>(twoChapterEpub());
      const handle = renderReader({
        get epub() {
          return book.value;
        },
        'onPage-read': (anchor: { chapterIndex: number }) =>
          log.push(`pageRead:${anchor.chapterIndex}`),
        'onChapter-finished': (ch: number) => log.push(`chapterFinishedProp:${ch}`),
      });
      await settle();
      handle().subscribe('spreadIndexChange', (p) =>
        log.push(`spreadChanged:${p.chapterIndex}:${p.spreadIndex}`),
      );
      await settle(() => handle().goToSpread(2));
      log.splice(0);

      await settle(() => {
        book.value = longEpub();
      });
      expect(handle().getSpreadPosition()).toMatchObject({ chapterIndex: 0, spreadIndex: 0 });
      expect(log).toEqual([]);

      await settle(() => handle().next());
      expect(log).toEqual(['pageRead:0', 'spreadChanged:0:1']);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('MejiroReader (Vue) — controlled spreadIndex with a following host', () => {
  it('turns once and rests on the requested index when the host mirrors every change', async () => {
    vi.useFakeTimers();
    try {
      const book = longEpub();
      const idx = ref(0);
      const reports: number[] = [];
      const handle = renderReader({
        epub: book,
        get spreadIndex() {
          return idx.value;
        },
        'onUpdate:spreadIndex': (i: number) => {
          reports.push(i);
          idx.value = i;
        },
      });
      await settle();
      const turns = vi.fn();
      handle().subscribe('turnStart', turns);

      await settle(() => handle().next());

      expect(reports).toEqual([1]);
      expect(turns).toHaveBeenCalledTimes(1);
      expect(handle().getSpreadPosition().spreadIndex).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('MejiroReader (Vue) — file picker with a controlled source', () => {
  /** Header "Open" button, if rendered. */
  const openButton = (container: Element) =>
    Array.from(container.querySelectorAll('.mejiro-reader-btn')).find(
      (b) => b.textContent?.trim() === enMessages.openButton,
    );

  it('offers neither the drop zone nor the Open button for a controlled epub', async () => {
    const { container, rerender } = render(MejiroReader, {
      props: { features: { dropZone: true }, epub: null },
    });
    expect(container.querySelector('.mejiro-reader-drop-zone')).toBeNull();
    expect(openButton(container)).toBeUndefined();

    await rerender({ features: { dropZone: true }, epub: fakeEpub() });
    expect(openButton(container)).toBeUndefined();
  });

  it('offers neither for a manuscript source', () => {
    const { container } = render(MejiroReader, {
      props: { features: { dropZone: true }, manuscript: [{ title: '章', body: '本文' }] },
    });
    expect(container.querySelector('.mejiro-reader-drop-zone')).toBeNull();
    expect(openButton(container)).toBeUndefined();
  });
});

describe('MejiroReader (Vue) — inline page geometry', () => {
  it('re-lays out only when the geometry value changes, not on a parent re-render', async () => {
    vi.useFakeTimers();
    try {
      const book = longEpub();
      const tick = ref(0);
      const gutter = ref(0);
      const Parent = defineComponent({
        setup: () => () =>
          h('div', { 'data-tick': tick.value }, [
            h(MejiroReader, { epub: book, pageGeometry: { gutterOffset: gutter.value } }),
          ]),
      });
      render(Parent);
      await settle();
      breakCalls.count = 0;

      await settle(() => {
        tick.value++;
      });
      expect(breakCalls.count).toBe(0);

      await settle(() => {
        gutter.value = 40;
      });
      expect(breakCalls.count).toBeGreaterThan(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('MejiroReader (Vue) — rejected option change', () => {
  it('rolls the settings back to the applied font and reports the rejection once', async () => {
    vi.useFakeTimers();
    const original = MejiroBook.prototype.updateOptions;
    const sent: Array<string | undefined> = [];
    const spy = vi.spyOn(MejiroBook.prototype, 'updateOptions').mockImplementation(function (
      this: MejiroBook,
      partial,
    ) {
      sent.push(partial.fontFamily);
      if (partial.fontFamily === 'Rejected') return Promise.reject(new Error('fallback font'));
      return original.call(this, partial);
    });
    try {
      let settings: { fontFamily: string; lineSpacing: number } | undefined;
      const wrapper = mount(MejiroReader, {
        props: { epub: fakeEpub() },
        slots: {
          settings: (slot: { settings: { fontFamily: string; lineSpacing: number } }) => {
            settings = slot.settings;
            return h('div');
          },
        },
      });
      const reader = wrapper.vm as unknown as MejiroReaderHandle;
      await settle();
      const applied = settings?.fontFamily;

      await settle(() => void reader.updateOptions({ fontFamily: 'Rejected' }));
      expect(wrapper.emitted('error')).toHaveLength(1);
      expect(settings?.fontFamily).toBe(applied);

      await settle(() => void reader.updateOptions({ lineSpacing: 2.5 }));
      expect(wrapper.emitted('error')).toHaveLength(1);
      expect(sent.filter((f) => f === 'Rejected')).toHaveLength(1);
      expect(settings?.lineSpacing).toBe(2.5);
      wrapper.unmount();
    } finally {
      spy.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe('MejiroReader (Vue) — documented interaction parity', () => {
  it('emits turnStart then turnEnd around a page turn', async () => {
    vi.useFakeTimers();
    try {
      const handle = renderReader({ epub: longEpub() });
      await settle();
      const log: string[] = [];
      handle().subscribe('turnStart', (p) => log.push(`turnStart:${p.from}`));
      handle().subscribe('turnEnd', (p) => log.push(`turnEnd:${p.to}`));

      await settle(() => handle().next());

      expect(log).toEqual(['turnStart:0', 'turnEnd:1']);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports a non-2xx epubUrl response through 'error' once", async () => {
    const onError = vi.fn();
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response(null, { status: 404 }));
    try {
      render(MejiroReader, { props: { epubUrl: '/missing.epub' }, attrs: { onError } });

      await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
      expect(onError.mock.calls[0][0]).toBeInstanceOf(Error);
      expect(onError.mock.calls[0][0].message).toBe('Failed to load EPUB: HTTP 404');
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(onError).toHaveBeenCalledTimes(1);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

/** The page-column aspect the fit-width surface sizes itself from (`columns / aspect`). */
function surfaceAspect(container: Element): string | undefined {
  return (container.querySelector('.mejiro-reader') as HTMLElement | null)?.style.getPropertyValue(
    '--mejiro-surface-aspect',
  );
}

describe('MejiroReader (Vue) — navigation contracts', () => {
  // The React suite drives the identical scenarios.
  it("spreadMode='auto' under fit='width' follows the host viewport in both directions", async () => {
    const originalHeight = window.innerHeight;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 });
    // A self-sized surface is landscape here; only the viewport can say "portrait".
    const surface = stubSurface(500, 300, false);
    vi.useFakeTimers();
    try {
      const { container } = renderReaderIn({
        epub: pagedEpub(7),
        spreadMode: 'auto',
        fit: 'width',
      });
      await settle();
      expect(surfaceAspect(container)).toBe('1 / 1.45');

      await settle(() => surface.resize(1200, 300));
      expect(surfaceAspect(container)).toBe('2 / 1.45');

      await settle(() => surface.resize(500, 300));
      expect(surfaceAspect(container)).toBe('1 / 1.45');
    } finally {
      vi.useRealTimers();
      surface.restore();
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalHeight });
    }
  });

  it('reports spread 0 and shows it after a chapter switch under a controlled spreadIndex', async () => {
    vi.useFakeTimers();
    try {
      const reader = ref<MejiroReaderHandle | null>(null);
      const idx = ref(0);
      const reported: number[] = [];
      const epub = twoChapterEpub();
      render(
        defineComponent({
          setup: () => () =>
            h(MejiroReader, {
              ref: reader,
              epub,
              spreadIndex: idx.value,
              'onUpdate:spreadIndex': (i: number) => {
                reported.push(i);
                idx.value = i;
              },
            }),
        }),
      );
      await settle();
      await settle(() => reader.value?.goToSpread(2));
      expect(reader.value?.getSpreadPosition().spreadIndex).toBe(2);

      reported.length = 0;
      await settle(() => reader.value?.goToChapter(1));
      expect(reader.value?.getSpreadPosition()).toMatchObject({ chapterIndex: 1, spreadIndex: 0 });
      expect(reported.at(-1)).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('goToAnchor resolves with the target spread already shown', async () => {
    vi.useFakeTimers();
    try {
      const handle = renderReader({ epub: pagedEpub(7) });
      await settle();
      await settle(() => handle().goToSpread(2));
      const anchor = handle().getAnchor() as NonNullable<
        ReturnType<MejiroReaderHandle['getAnchor']>
      >;
      await settle(() => handle().goToSpread(0));

      let seen = -1;
      await settle(() => {
        void handle()
          .goToAnchor(anchor)
          .then(() => {
            seen = handle().getSpreadPosition().spreadIndex;
          });
      });
      expect(seen).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('goToAnchor lands on the target spread when another chapter is open at the same index', async () => {
    vi.useFakeTimers();
    try {
      const handle = renderReader({ epub: unevenChaptersEpub() });
      await settle();
      await settle(() => handle().goToChapter(1));
      await settle(() => handle().goToSpread(1));
      const anchor = handle().getAnchor() as NonNullable<
        ReturnType<MejiroReaderHandle['getAnchor']>
      >;
      await settle(() => handle().goToChapter(0));
      await settle(() => handle().goToSpread(1));

      let seen: ReturnType<MejiroReaderHandle['getSpreadPosition']> | null = null;
      await settle(() => {
        void handle()
          .goToAnchor(anchor)
          .then(() => {
            seen = handle().getSpreadPosition();
          });
      });
      expect(seen).toMatchObject({ chapterIndex: 1, spreadIndex: 1 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('page-read reports moves within the shown book, not a book swap or unmount', async () => {
    vi.useFakeTimers();
    try {
      const onPageRead = vi.fn();
      const reader = ref<MejiroReaderHandle | null>(null);
      const epub = shallowRef(twoChapterEpub());
      const { unmount } = render(
        defineComponent({
          setup: () => () =>
            h(MejiroReader, { ref: reader, epub: epub.value, 'onPage-read': onPageRead }),
        }),
      );
      await settle();
      await settle(() => reader.value?.goToSpread(1));
      expect(onPageRead).toHaveBeenCalledTimes(1);

      onPageRead.mockClear();
      await settle(() => {
        epub.value = twoChapterEpub();
      });
      expect(onPageRead).not.toHaveBeenCalled();

      unmount();
      expect(onPageRead).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('MejiroReader (Vue) — URL book swap', () => {
  it('lays out only chapter 0 when a loaded book is replaced from chapter 1', async () => {
    const bytes = await twoChapterBytes();
    const layoutSpy = vi.spyOn(MejiroBook.prototype, 'layoutChapter');
    try {
      const url = ref('/a.epub');
      const reader = ref<MejiroReaderHandle | null>(null);
      render(
        defineComponent({
          setup: () => () =>
            h(MejiroReader, { ref: reader, epubUrl: url.value, fetchEpub: async () => bytes }),
        }),
      );
      await waitFor(() => expect(layoutSpy).toHaveBeenCalled(), { timeout: 3000 });
      reader.value?.goToChapter(1);
      await waitFor(() => expect(reader.value?.getSpreadPosition().chapterIndex).toBe(1));
      await waitFor(() => expect(layoutSpy).toHaveBeenCalledTimes(2), { timeout: 3000 });
      layoutSpy.mockClear();

      url.value = '/b.epub';
      await waitFor(() => expect(layoutSpy).toHaveBeenCalled(), { timeout: 3000 });
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(layoutSpy).toHaveBeenCalledTimes(1);
      expect(layoutSpy.mock.calls[0][0].title).toBe('一');
      expect(reader.value?.getSpreadPosition().chapterIndex).toBe(0);
    } finally {
      layoutSpy.mockRestore();
    }
  });
});
