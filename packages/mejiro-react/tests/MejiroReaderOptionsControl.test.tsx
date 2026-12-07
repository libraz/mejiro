// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { EpubBook } from '@libraz/mejiro/epub';
import { act, fireEvent, render } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MejiroReader,
  type MejiroReaderHandle,
  type MejiroReaderProps,
  type MejiroReaderSettingsSlot,
} from '../src/index.js';
import { measurableReaderSurface } from './helpers/fixtures.js';

let restoreSurface: () => void = () => {};
beforeEach(() => {
  restoreSurface = measurableReaderSurface();
  vi.useFakeTimers();
});
afterEach(() => {
  restoreSurface();
  vi.useRealTimers();
});

const epub: EpubBook = {
  title: 'T',
  chapters: [{ title: 'C', paragraphs: [{ text: 'a', inlineAnnotations: [] }] }],
};

async function settle(): Promise<void> {
  await act(async () => {
    await vi.runAllTimersAsync();
  });
}

function mount(props: Partial<MejiroReaderProps>) {
  const slot: { current: MejiroReaderSettingsSlot | null } = { current: null };
  const handle = createRef<MejiroReaderHandle>();
  const ui = (next: Partial<MejiroReaderProps>) => (
    <MejiroReader
      epub={epub}
      ref={handle}
      renderSettings={(s) => {
        slot.current = s;
        return <div />;
      }}
      {...next}
    />
  );
  const view = render(ui(props));
  return { slot, handle, rerender: (next: Partial<MejiroReaderProps>) => view.rerender(ui(next)) };
}

describe('MejiroReader (React) — controlled options', () => {
  it('reports the settings slot update and keeps laying out the options prop', async () => {
    const onOptionsChange = vi.fn();
    const options = { fontSize: 16, lineSpacing: 1.5 };
    const { slot, rerender } = mount({ options, onOptionsChange });
    await settle();

    act(() => {
      slot.current?.update({ fontSize: 20 });
    });
    await settle();

    expect(onOptionsChange).toHaveBeenCalledWith({ fontSize: 20, lineSpacing: 1.5 });
    expect(slot.current?.settings.fontSize).toBe(16);

    rerender({ options: { fontSize: 20, lineSpacing: 1.5 }, onOptionsChange });
    await settle();
    expect(slot.current?.settings.fontSize).toBe(20);
  });

  it('reports handle.updateOptions and resolves at once', async () => {
    const onOptionsChange = vi.fn();
    const { slot, handle } = mount({ options: { fontSize: 16 }, onOptionsChange });
    await settle();

    let resolved = false;
    await act(async () => {
      await handle.current?.updateOptions({ fontSize: 22 });
      resolved = true;
    });

    expect(resolved).toBe(true);
    expect(onOptionsChange).toHaveBeenCalledWith({ fontSize: 22 });
    await settle();
    expect(slot.current?.settings.fontSize).toBe(16);
  });

  it('applies the change itself without the handler', async () => {
    const { slot } = mount({ options: { fontSize: 16 } });
    await settle();

    act(() => {
      slot.current?.update({ fontSize: 20 });
    });
    await settle();

    expect(slot.current?.settings.fontSize).toBe(20);
  });

  it('reports only the settings the panel changed', async () => {
    const onOptionsChange = vi.fn();
    const { container } = render(
      <MejiroReader epub={epub} options={{ fontSize: 16 }} onOptionsChange={onOptionsChange} />,
    );
    await settle();

    const up = container.querySelector('[aria-label="Increase font size"]') as HTMLElement;
    act(() => {
      fireEvent.click(up);
    });
    await settle();

    expect(onOptionsChange).toHaveBeenCalledTimes(1);
    const reported = onOptionsChange.mock.calls[0][0];
    expect(reported.fontSize).toBeGreaterThan(16);
    expect(Object.keys(reported).sort()).toEqual(['fontSize']);
  });
});
