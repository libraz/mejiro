// @vitest-environment happy-dom

import {
  type MejiroError,
  type MejiroStorage,
  parseReaderSettings,
  type ReaderSettings,
  serializeReaderSettings,
} from '@libraz/mejiro';
import type { EpubBook } from '@libraz/mejiro/epub';
import { render } from '@testing-library/vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type App, createApp, defineComponent, h, nextTick, ref } from 'vue';
import { MejiroReader, type MejiroReaderSettingsSlot, useReaderSettings } from '../src/index.js';
import { giveElementsAClientBox } from './helpers/fixtures.js';

giveElementsAClientBox();

function memoryStorage(): MejiroStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => {
      data.set(k, v);
    },
    removeItem: (k) => {
      data.delete(k);
    },
  };
}

function withSetup<T>(setup: () => T): { result: T; app: App; unmount: () => void } {
  let result!: T;
  const app = createApp(
    defineComponent({
      setup() {
        result = setup();
        return () => null;
      },
    }),
  );
  app.mount(document.createElement('div'));
  return { result, app, unmount: () => app.unmount() };
}

function storedIn(storage: ReturnType<typeof memoryStorage>, key = 'k'): ReaderSettings | null {
  return parseReaderSettings(storage.data.get(key) ?? null);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useReaderSettings (Vue)', () => {
  it('hydrates the stored settings', () => {
    const storage = memoryStorage();
    storage.data.set(
      'k',
      serializeReaderSettings({
        options: { fontSize: 20 },
        preferences: { turnEffect: 'fade' },
        pagePadding: { paddingX: 10 },
      }),
    );
    const { result, unmount } = withSetup(() => useReaderSettings({ key: 'k', storage }));
    expect(result.settings.value).toEqual({
      options: { fontSize: 20 },
      preferences: { turnEffect: 'fade' },
      pagePadding: { paddingX: 10 },
    });
    unmount();
  });

  it('lays the stored settings over the defaults, key by key', () => {
    const storage = memoryStorage();
    storage.data.set(
      'k',
      serializeReaderSettings({ options: { fontSize: 20 }, preferences: {}, pagePadding: {} }),
    );
    const { result, unmount } = withSetup(() =>
      useReaderSettings({
        key: 'k',
        storage,
        defaults: {
          options: { fontSize: 14, lineSpacing: 2 },
          preferences: { paperColor: '#eee' },
        },
      }),
    );
    expect(result.settings.value.options).toEqual({ fontSize: 20, lineSpacing: 2 });
    expect(result.settings.value.preferences).toEqual({ paperColor: '#eee' });
    unmount();
  });

  it('stores only the keys the reader changed', () => {
    const storage = memoryStorage();
    const onSettingsChange = vi.fn();
    const { result, unmount } = withSetup(() =>
      useReaderSettings({
        key: 'k',
        storage,
        onSettingsChange,
        defaults: { options: { fontSize: 14, lineSpacing: 2 } },
      }),
    );
    const props = result.readerProps.value;
    props['onUpdate:options']({ ...props.options, fontSize: 22, headingStyles: undefined });
    props['onUpdate:preferences']({ turnEffect: 'slide' });
    result.readerProps.value['onUpdate:pageGeometry']({ paddingY: 30, gutterOffset: 5 });
    vi.runAllTimers();
    expect(storedIn(storage)).toEqual({
      options: { fontSize: 22 },
      preferences: { turnEffect: 'slide' },
      pagePadding: { paddingY: 30 },
    });
    expect(result.settings.value.options).toEqual({ fontSize: 22, lineSpacing: 2 });
    expect(onSettingsChange).toHaveBeenCalledTimes(3);
    unmount();
  });

  it('does not store a value equal to the one in effect', () => {
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() =>
      useReaderSettings({ key: 'k', storage, defaults: { options: { fontSize: 14 } } }),
    );
    result.readerProps.value['onUpdate:options']({ fontSize: 14 });
    vi.runAllTimers();
    expect(storedIn(storage)).toEqual({ options: {}, preferences: {}, pagePadding: {} });
    unmount();
  });

  it('applies a changed default wherever the reader kept the default', async () => {
    const defaultSize = ref(14);
    const { result, unmount } = withSetup(() =>
      useReaderSettings({
        key: 'k',
        storage: memoryStorage(),
        defaults: () => ({ options: { fontSize: defaultSize.value, lineSpacing: 2 } }),
      }),
    );
    result.update({ options: { lineSpacing: 3 } });
    defaultSize.value = 18;
    await nextTick();
    expect(result.settings.value.options).toEqual({ fontSize: 18, lineSpacing: 3 });
    unmount();
  });

  it('keeps the identity of an effective group while its content is unchanged', async () => {
    const tick = ref(0);
    const { result, unmount } = withSetup(() =>
      useReaderSettings({
        key: 'k',
        storage: memoryStorage(),
        defaults: () => {
          void tick.value;
          return { options: { fontSize: 14 } };
        },
      }),
    );
    const before = result.readerProps.value.options;
    tick.value++;
    await nextTick();
    expect(result.readerProps.value.options).toBe(before);
    unmount();
  });

  it('removes a preference the reader no longer holds', () => {
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() => useReaderSettings({ key: 'k', storage }));
    result.update({ preferences: { paperColor: '#fff', turnEffect: 'fade' } });
    result.readerProps.value['onUpdate:preferences']({ turnEffect: 'fade' });
    vi.runAllTimers();
    expect(storedIn(storage)?.preferences).toEqual({ turnEffect: 'fade' });
    unmount();
  });

  it('removes a key updated to undefined so it follows the defaults again', () => {
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() =>
      useReaderSettings({ key: 'k', storage, defaults: { options: { fontSize: 14 } } }),
    );
    result.update({ options: { fontSize: 30 } });
    expect(result.settings.value.options.fontSize).toBe(30);
    result.update({ options: { fontSize: undefined } });
    vi.runAllTimers();
    expect(result.settings.value.options.fontSize).toBe(14);
    expect(storedIn(storage)?.options).toEqual({});
    unmount();
  });

  it('clear() removes the stored settings', () => {
    const storage = memoryStorage();
    const onSettingsChange = vi.fn();
    const { result, unmount } = withSetup(() =>
      useReaderSettings({
        key: 'k',
        storage,
        onSettingsChange,
        defaults: { options: { fontSize: 14 } },
      }),
    );
    result.update({ options: { fontSize: 30 } });
    vi.runAllTimers();
    expect(storage.data.has('k')).toBe(true);
    result.clear();
    expect(storage.data.has('k')).toBe(false);
    expect(result.settings.value.options).toEqual({ fontSize: 14 });
    expect(onSettingsChange).toHaveBeenLastCalledWith({
      options: {},
      preferences: {},
      pagePadding: {},
    });
    unmount();
  });

  it('flushes a pending write on scope dispose', () => {
    const storage = memoryStorage();
    const { result, unmount } = withSetup(() => useReaderSettings({ key: 'k', storage }));
    result.update({ options: { fontSize: 19 } });
    expect(storage.data.has('k')).toBe(false);
    unmount();
    expect(storedIn(storage)?.options).toEqual({ fontSize: 19 });
  });

  it('re-hydrates when the key changes, flushing the write to the old key', async () => {
    const storage = memoryStorage();
    storage.data.set(
      'b',
      serializeReaderSettings({ options: { fontSize: 12 }, preferences: {}, pagePadding: {} }),
    );
    const key = ref('a');
    const { result, unmount } = withSetup(() => useReaderSettings({ key, storage }));
    result.update({ options: { fontSize: 19 } });
    key.value = 'b';
    await nextTick();
    expect(storedIn(storage, 'a')?.options).toEqual({ fontSize: 19 });
    expect(result.settings.value.options).toEqual({ fontSize: 12 });
    unmount();
  });

  it('reports corrupt storage through onError and starts empty', () => {
    const storage = memoryStorage();
    storage.data.set('k', '{not json');
    const errors: MejiroError[] = [];
    const { result, unmount } = withSetup(() =>
      useReaderSettings({ key: 'k', storage, onError: (e) => errors.push(e) }),
    );
    expect(errors.map((e) => e.code)).toEqual(['storage-corrupt']);
    expect(result.settings.value).toEqual({ options: {}, preferences: {}, pagePadding: {} });
    unmount();
  });
});

describe('useReaderSettings (Vue) — bound to MejiroReader', () => {
  const EPUB: EpubBook = {
    title: 'Book',
    author: 'A',
    chapters: [
      {
        title: 'One',
        paragraphs: Array.from({ length: 4 }, (_, i) => ({
          text: `段落${i}。`.repeat(40),
          inlineAnnotations: [],
        })),
      },
    ],
  };

  it('makes options, preferences and pageGeometry controlled through v-bind', async () => {
    const storage = memoryStorage();
    let slot: MejiroReaderSettingsSlot | null = null;
    let settings!: ReturnType<typeof useReaderSettings>;
    const Host = defineComponent({
      setup() {
        settings = useReaderSettings({ key: 'k', storage, debounceMs: 0 });
        return () =>
          h(
            MejiroReader,
            { epub: EPUB, ...settings.readerProps.value },
            {
              settings: (props: MejiroReaderSettingsSlot) => {
                slot = props;
                return h('div');
              },
            },
          );
      },
    });
    const { unmount } = render(Host);
    await vi.runAllTimersAsync();
    const live = () => slot as unknown as MejiroReaderSettingsSlot;

    live().update({ fontSize: 21 });
    expect(settings.settings.value.options).toEqual({ fontSize: 21 });
    live().updatePreferences({ turnEffect: 'fade' });
    expect(settings.settings.value.preferences).toEqual({ turnEffect: 'fade' });
    live().updatePagePadding({ paddingX: 33 });
    expect(settings.settings.value.pagePadding).toEqual({ paddingX: 33 });
    await vi.runAllTimersAsync();
    await nextTick();
    expect(live().settings.fontSize).toBe(21);
    expect(live().preferences).toEqual({ turnEffect: 'fade' });
    expect(live().pagePadding.paddingX).toBe(33);
    expect(storedIn(storage)).toEqual({
      options: { fontSize: 21 },
      preferences: { turnEffect: 'fade' },
      pagePadding: { paddingX: 33 },
    });
    unmount();
  });
});
