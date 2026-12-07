// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { EditableSettings, MejiroReaderPreferences, PagePadding } from '@libraz/mejiro';
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MejiroSettingsPanel } from '../src/MejiroSettingsPanel.js';

const settings = { fontFamily: 'serif', fontSize: 16, lineSpacing: 1.8 } as EditableSettings;
const padding: PagePadding = { paddingX: 20, paddingY: 30, paddingBottom: 40 };

function renderPrefs(preferences?: MejiroReaderPreferences) {
  const onPreferencesChange = vi.fn();
  const { container } = render(
    <MejiroSettingsPanel
      open
      settings={settings}
      onSettingsChange={() => {}}
      preferences={preferences}
      onPreferencesChange={onPreferencesChange}
    />,
  );
  return { container, onPreferencesChange };
}

function renderPadding() {
  const onPagePaddingChange = vi.fn();
  const { container } = render(
    <MejiroSettingsPanel
      open
      settings={settings}
      onSettingsChange={() => {}}
      pagePadding={padding}
      onPagePaddingChange={onPagePaddingChange}
    />,
  );
  const input = (key: string) => container.querySelector(`[id$="-${key}"]`) as HTMLInputElement;
  return { container, onPagePaddingChange, input };
}

function control(container: Element, key: string): HTMLInputElement {
  return container.querySelector(`[id$="-${key}"]`) as HTMLInputElement;
}

describe('MejiroSettingsPanel (React) — group visibility', () => {
  it('renders the page-turn and paper groups only with onPreferencesChange', () => {
    const { container } = renderPrefs();
    expect(container.querySelectorAll('.mejiro-reader-settings-group')).toHaveLength(4);
    expect(container.querySelector('[id$="-paddingX"]')).toBeNull();
  });

  it('renders the margins group only with onPagePaddingChange', () => {
    const { container } = renderPadding();
    expect(container.querySelectorAll('.mejiro-reader-settings-group')).toHaveLength(3);
    expect(container.querySelector('[id$="-paperColor"]')).toBeNull();
  });

  it('renders neither group without the callbacks', () => {
    const { container } = render(
      <MejiroSettingsPanel open settings={settings} onSettingsChange={() => {}} />,
    );
    expect(container.querySelectorAll('.mejiro-reader-settings-group')).toHaveLength(2);
  });
});

describe('MejiroSettingsPanel (React) — page turn', () => {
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

  it('emits the whole next preferences on a turn effect change', () => {
    const { container, onPreferencesChange } = renderPrefs({ paperColor: '#112233' });
    const select = container.querySelector('select[aria-label="Page turn"]') as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'slide' } });
    expect(onPreferencesChange).toHaveBeenCalledWith({
      paperColor: '#112233',
      turnEffect: 'slide',
    });
  });
});

describe('MejiroSettingsPanel (React) — paper', () => {
  it('shows a neutral default for unset colors without emitting', () => {
    const { container, onPreferencesChange } = renderPrefs();
    expect(control(container, 'paperColor').value).toBe('#ffffff');
    expect(control(container, 'inkColor').value).toBe('#000000');
    expect(onPreferencesChange).not.toHaveBeenCalled();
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

  it('emits the whole next preferences on a paper color change', () => {
    const { container, onPreferencesChange } = renderPrefs({ turnEffect: 'none' });
    fireEvent.change(control(container, 'paperColor'), { target: { value: '#102030' } });
    expect(onPreferencesChange).toHaveBeenCalledWith({ turnEffect: 'none', paperColor: '#102030' });
  });

  it('emits the whole next preferences on an ink color change', () => {
    const { container, onPreferencesChange } = renderPrefs({ turnEffect: 'none' });
    fireEvent.change(control(container, 'inkColor'), { target: { value: '#405060' } });
    expect(onPreferencesChange).toHaveBeenCalledWith({ turnEffect: 'none', inkColor: '#405060' });
  });

  it('resets the paper color by emitting preferences without that key', () => {
    const { container, onPreferencesChange } = renderPrefs({
      paperColor: '#aabbcc',
      inkColor: '#112233',
    });
    const reset = container.querySelectorAll(
      'button.mejiro-reader-btn:not(.mejiro-reader-btn--icon)',
    );
    fireEvent.click(reset[0] as Element);
    expect(onPreferencesChange).toHaveBeenCalledWith({ inkColor: '#112233' });
    expect(Object.keys(onPreferencesChange.mock.calls[0][0])).not.toContain('paperColor');
  });

  it('resets the ink color by emitting preferences without that key', () => {
    const { container, onPreferencesChange } = renderPrefs({
      paperColor: '#aabbcc',
      inkColor: '#112233',
    });
    const reset = container.querySelectorAll(
      'button.mejiro-reader-btn:not(.mejiro-reader-btn--icon)',
    );
    fireEvent.click(reset[1] as Element);
    expect(onPreferencesChange).toHaveBeenCalledWith({ paperColor: '#aabbcc' });
    expect(Object.keys(onPreferencesChange.mock.calls[0][0])).not.toContain('inkColor');
  });

  it('shows grain when no texture is set', () => {
    const { container } = renderPrefs();
    expect((control(container, 'texture') as unknown as HTMLSelectElement).value).toBe('grain');
  });

  it('shows the preferred texture', () => {
    const { container } = renderPrefs({ paperTexture: 'laid' });
    expect((control(container, 'texture') as unknown as HTMLSelectElement).value).toBe('laid');
  });

  it('emits the whole next preferences on a texture change', () => {
    const { container, onPreferencesChange } = renderPrefs({ turnEffect: 'curl' });
    fireEvent.change(control(container, 'texture'), { target: { value: 'none' } });
    expect(onPreferencesChange).toHaveBeenCalledWith({ turnEffect: 'curl', paperTexture: 'none' });
  });
});

describe('MejiroSettingsPanel (React) — margins', () => {
  it('shows the current padding', () => {
    const { input } = renderPadding();
    expect([
      input('paddingX').value,
      input('paddingY').value,
      input('paddingBottom').value,
    ]).toEqual(['20', '30', '40']);
  });

  it('uses step 2 and range 0 to 200', () => {
    const { input } = renderPadding();
    const x = input('paddingX');
    expect([x.min, x.max, x.step]).toEqual(['0', '200', '2']);
  });

  it('emits a full PagePadding on commit', () => {
    const { input, onPagePaddingChange } = renderPadding();
    fireEvent.change(input('paddingY'), { target: { value: '50' } });
    expect(onPagePaddingChange).toHaveBeenCalledWith({ ...padding, paddingY: 50 });
  });

  it('clamps a value above 200', () => {
    const { input, onPagePaddingChange } = renderPadding();
    fireEvent.change(input('paddingX'), { target: { value: '999' } });
    expect(onPagePaddingChange).toHaveBeenCalledWith({ ...padding, paddingX: 200 });
  });

  it('clamps a negative value to 0', () => {
    const { input, onPagePaddingChange } = renderPadding();
    fireEvent.change(input('paddingBottom'), { target: { value: '-5' } });
    expect(onPagePaddingChange).toHaveBeenCalledWith({ ...padding, paddingBottom: 0 });
  });

  it('emits nothing for an empty input', () => {
    const { input, onPagePaddingChange } = renderPadding();
    fireEvent.change(input('paddingX'), { target: { value: '' } });
    expect(onPagePaddingChange).not.toHaveBeenCalled();
  });
});

describe('MejiroSettingsPanel (React) — labels', () => {
  it('gives every new control an accessible label', () => {
    const { container } = render(
      <MejiroSettingsPanel
        open
        settings={settings}
        onSettingsChange={() => {}}
        onPreferencesChange={() => {}}
        onPagePaddingChange={() => {}}
      />,
    );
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
