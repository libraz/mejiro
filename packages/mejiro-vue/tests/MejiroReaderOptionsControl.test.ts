// @vitest-environment happy-dom

import type { BookOptions } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { render } from '@testing-library/vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import {
  MejiroReader,
  type MejiroReaderHandle,
  type MejiroReaderSettingsSlot,
} from '../src/index.js';
import { giveElementsAClientBox } from './helpers/fixtures.js';

giveElementsAClientBox();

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

async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await vi.runAllTimersAsync();
    await nextTick();
  }
}

const unmounts: Array<() => void> = [];

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  for (const unmount of unmounts.splice(0)) unmount();
  vi.useRealTimers();
});

function mountReader(controlled: boolean, withSlot = true) {
  const reported: Partial<BookOptions>[] = [];
  const options = ref<Partial<BookOptions>>({ fontSize: 16 });
  const handle = ref<MejiroReaderHandle | null>(null);
  let slot: MejiroReaderSettingsSlot | null = null;
  const Host = defineComponent({
    setup: () => () =>
      h(
        MejiroReader,
        {
          ref: handle,
          epub: EPUB,
          options: options.value,
          ...(controlled
            ? { 'onUpdate:options': (next: Partial<BookOptions>) => reported.push(next) }
            : {}),
        },
        withSlot
          ? {
              settings: (props: MejiroReaderSettingsSlot) => {
                slot = props;
                return h('div');
              },
            }
          : undefined,
      ),
  });
  const { container, unmount } = render(Host);
  unmounts.push(unmount);
  return {
    reported,
    options,
    container,
    handle: () => handle.value as MejiroReaderHandle,
    slot: () => slot as unknown as MejiroReaderSettingsSlot,
  };
}

describe('MejiroReader (Vue) — update:options', () => {
  it('reports the merged value from the settings slot and holds the prop while controlled', async () => {
    const t = mountReader(true);
    await settle();
    t.slot().update({ fontSize: 20 });
    await settle();
    expect(t.reported).toEqual([{ fontSize: 20 }]);
    expect(t.slot().settings.fontSize).toBe(16);

    t.options.value = t.reported[0];
    await settle();
    expect(t.slot().settings.fontSize).toBe(20);
  });

  it('reports the merged value from the handle and resolves at once while controlled', async () => {
    const t = mountReader(true);
    await settle();
    await expect(t.handle().updateOptions({ lineSpacing: 2 })).resolves.toBeUndefined();
    expect(t.reported).toEqual([{ fontSize: 16, lineSpacing: 2 }]);
    await settle();
    expect(t.slot().settings.lineSpacing).not.toBe(2);
  });

  it('applies the change itself without a listener', async () => {
    const t = mountReader(false);
    await settle();
    t.slot().update({ fontSize: 20 });
    await settle();
    expect(t.slot().settings.fontSize).toBe(20);
    const applied = t.handle().updateOptions({ fontSize: 22 });
    await settle();
    await applied;
    expect(t.slot().settings.fontSize).toBe(22);
    expect(t.reported).toEqual([]);
  });

  it('reports only the settings the panel changed while controlled', async () => {
    const t = mountReader(true, false);
    await settle();
    const input = () => t.container.querySelector<HTMLInputElement>('input[id$="-font-size"]');
    const commit = async (value: string) => {
      vi.advanceTimersByTime(1);
      (input() as HTMLInputElement).value = value;
      input()?.dispatchEvent(new Event('change', { bubbles: true }));
      await settle();
    };
    await commit('16');
    expect(t.reported).toEqual([]);
    await commit('20');
    expect(t.reported).toEqual([{ fontSize: 20 }]);
  });
});
