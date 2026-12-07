// @vitest-environment happy-dom

import type { EditableSettings, MejiroReaderPreferences, PagePadding } from '@libraz/mejiro';
import { fireEvent, render } from '@testing-library/vue';
import { describe, expect, it, vi } from 'vitest';
import { MejiroSettingsPanel } from '../src/MejiroSettingsPanel.js';

const settings = { fontFamily: 'serif', fontSize: 16, lineSpacing: 1.8 } as EditableSettings;
const padding: PagePadding = { paddingX: 20, paddingY: 30, paddingBottom: 40 };

function renderPrefs(preferences?: MejiroReaderPreferences) {
  const onPreferences = vi.fn();
  const { container } = render(MejiroSettingsPanel, {
    props: { open: true, settings, preferences, 'onUpdate:preferences': onPreferences },
  });
  return { container, onPreferences };
}

function renderPadding() {
  const onPadding = vi.fn();
  const { container } = render(MejiroSettingsPanel, {
    props: { open: true, settings, pagePadding: padding, 'onUpdate:pagePadding': onPadding },
  });
  return { container, onPadding };
}

function control(container: Element, key: string): HTMLInputElement {
  return container.querySelector(`[id$="-${key}"]`) as HTMLInputElement;
}

function resetButtons(container: Element): Element[] {
  return Array.from(
    container.querySelectorAll('button.mejiro-reader-btn:not(.mejiro-reader-btn--icon)'),
  );
}

describe('MejiroSettingsPanel (Vue) — group visibility', () => {
  it('renders the page-turn and paper groups only with an update:preferences listener', () => {
    const { container } = renderPrefs();
    expect(container.querySelectorAll('.mejiro-reader-settings-group')).toHaveLength(4);
    expect(container.querySelector('[id$="-paddingX"]')).toBeNull();
  });

  it('renders the margins group only with an update:pagePadding listener', () => {
    const { container } = renderPadding();
    expect(container.querySelectorAll('.mejiro-reader-settings-group')).toHaveLength(3);
    expect(container.querySelector('[id$="-paperColor"]')).toBeNull();
  });

  it('renders neither group without the listeners', () => {
    const { container } = render(MejiroSettingsPanel, { props: { open: true, settings } });
    expect(container.querySelectorAll('.mejiro-reader-settings-group')).toHaveLength(2);
  });
});

describe('MejiroSettingsPanel (Vue) — page turn', () => {
  it('shows fade when no turn effect is set', () => {
    const { container } = renderPrefs();
    const select = container.querySelector('select[aria-label="Page turn"]') as HTMLSelectElement;
    expect(select.value).toBe('fade');
  });

  it('shows the preferred turn effect', () => {
    const { container } = renderPrefs({ turnEffect: 'curl' });
    const select = container.querySelector('select[aria-label="Page turn"]') as HTMLSelectElement;
    expect(select.value).toBe('curl');
  });

  it('emits the whole next preferences on a turn effect change', async () => {
    const { container, onPreferences } = renderPrefs({ paperColor: '#112233' });
    const select = container.querySelector('select[aria-label="Page turn"]') as HTMLSelectElement;
    select.value = 'slide';
    await fireEvent.change(select);
    expect(onPreferences).toHaveBeenCalledWith({ paperColor: '#112233', turnEffect: 'slide' });
  });
});

describe('MejiroSettingsPanel (Vue) — paper', () => {
  it('shows a neutral default for unset colors without emitting', () => {
    const { container, onPreferences } = renderPrefs();
    expect(control(container, 'paperColor').value).toBe('#ffffff');
    expect(control(container, 'inkColor').value).toBe('#000000');
    expect(onPreferences).not.toHaveBeenCalled();
  });

  it('shows a neutral default for a color not in #rrggbb form', () => {
    const { container } = renderPrefs({ paperColor: 'red', inkColor: '#fff' });
    expect(control(container, 'paperColor').value).toBe('#ffffff');
    expect(control(container, 'inkColor').value).toBe('#000000');
  });

  it('shows a set color', () => {
    const { container } = renderPrefs({ paperColor: '#aabbcc' });
    expect(control(container, 'paperColor').value).toBe('#aabbcc');
  });

  it('emits the whole next preferences on a paper color change', async () => {
    const { container, onPreferences } = renderPrefs({ turnEffect: 'none' });
    const input = control(container, 'paperColor');
    input.value = '#102030';
    await fireEvent.change(input);
    expect(onPreferences).toHaveBeenCalledWith({ turnEffect: 'none', paperColor: '#102030' });
  });

  it('emits the whole next preferences on an ink color change', async () => {
    const { container, onPreferences } = renderPrefs({ turnEffect: 'none' });
    const input = control(container, 'inkColor');
    input.value = '#405060';
    await fireEvent.change(input);
    expect(onPreferences).toHaveBeenCalledWith({ turnEffect: 'none', inkColor: '#405060' });
  });

  it('resets the paper color by emitting preferences without that key', async () => {
    const { container, onPreferences } = renderPrefs({
      paperColor: '#aabbcc',
      inkColor: '#112233',
    });
    await fireEvent.click(resetButtons(container)[0] as Element);
    expect(onPreferences).toHaveBeenCalledWith({ inkColor: '#112233' });
    expect(Object.keys(onPreferences.mock.calls[0][0])).not.toContain('paperColor');
  });

  it('resets the ink color by emitting preferences without that key', async () => {
    const { container, onPreferences } = renderPrefs({
      paperColor: '#aabbcc',
      inkColor: '#112233',
    });
    await fireEvent.click(resetButtons(container)[1] as Element);
    expect(onPreferences).toHaveBeenCalledWith({ paperColor: '#aabbcc' });
    expect(Object.keys(onPreferences.mock.calls[0][0])).not.toContain('inkColor');
  });

  it('shows grain when no texture is set', () => {
    const { container } = renderPrefs();
    expect(control(container, 'texture').value).toBe('grain');
  });

  it('shows the preferred texture', () => {
    const { container } = renderPrefs({ paperTexture: 'laid' });
    expect(control(container, 'texture').value).toBe('laid');
  });

  it('emits the whole next preferences on a texture change', async () => {
    const { container, onPreferences } = renderPrefs({ turnEffect: 'curl' });
    const select = control(container, 'texture');
    select.value = 'none';
    await fireEvent.change(select);
    expect(onPreferences).toHaveBeenCalledWith({ turnEffect: 'curl', paperTexture: 'none' });
  });
});

describe('MejiroSettingsPanel (Vue) — margins', () => {
  it('shows the current padding', () => {
    const { container } = renderPadding();
    expect(
      ['paddingX', 'paddingY', 'paddingBottom'].map((k) => control(container, k).value),
    ).toEqual(['20', '30', '40']);
  });

  it('uses step 2 and range 0 to 200', () => {
    const { container } = renderPadding();
    const x = control(container, 'paddingX');
    expect([x.min, x.max, x.step]).toEqual(['0', '200', '2']);
  });

  it('emits a full PagePadding on commit', async () => {
    const { container, onPadding } = renderPadding();
    const input = control(container, 'paddingY');
    input.value = '50';
    await fireEvent.change(input);
    expect(onPadding).toHaveBeenCalledWith({ ...padding, paddingY: 50 });
  });

  it('clamps a value above 200', async () => {
    const { container, onPadding } = renderPadding();
    const input = control(container, 'paddingX');
    input.value = '999';
    await fireEvent.change(input);
    expect(onPadding).toHaveBeenCalledWith({ ...padding, paddingX: 200 });
  });

  it('clamps a negative value to 0', async () => {
    const { container, onPadding } = renderPadding();
    const input = control(container, 'paddingBottom');
    input.value = '-5';
    await fireEvent.change(input);
    expect(onPadding).toHaveBeenCalledWith({ ...padding, paddingBottom: 0 });
  });

  it('emits nothing for an empty input', async () => {
    const { container, onPadding } = renderPadding();
    const input = control(container, 'paddingX');
    input.value = '';
    await fireEvent.change(input);
    expect(onPadding).not.toHaveBeenCalled();
  });
});

describe('MejiroSettingsPanel (Vue) — labels', () => {
  it('gives every new control an accessible label', () => {
    const { container } = render(MejiroSettingsPanel, {
      props: {
        open: true,
        settings,
        'onUpdate:preferences': () => {},
        'onUpdate:pagePadding': () => {},
      },
    });
    const labels = Array.from(container.querySelectorAll('label.mejiro-reader-control-label'));
    expect(labels).toHaveLength(4 + 2 + 6 + 1);
    for (const label of labels) {
      const target = label.getAttribute('for');
      expect(container.querySelectorAll(`[id="${target}"]`)).toHaveLength(1);
    }
    expect(container.querySelector('select[aria-label="Page turn"]')).not.toBeNull();
    const ids = Array.from(container.querySelectorAll('[id]')).map((el) => el.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
