// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { EditableSettings, MejiroReaderPreferences } from '@libraz/mejiro';
import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { jaMessages, MejiroI18nProvider } from '../src/i18n.js';
import { MejiroSettingsPanel } from '../src/MejiroSettingsPanel.js';

const settings = { fontFamily: 'serif', fontSize: 16, lineSpacing: 1.8 } as EditableSettings;

function renderSettings(next: EditableSettings = settings) {
  const onSettingsChange = vi.fn();
  const { container } = render(
    <MejiroSettingsPanel open settings={next} onSettingsChange={onSettingsChange} />,
  );
  return { container, onSettingsChange };
}

function renderPrefs(preferences?: MejiroReaderPreferences, withHandler = true) {
  const onPreferencesChange = vi.fn();
  const { container } = render(
    <MejiroSettingsPanel
      open
      settings={settings}
      onSettingsChange={() => {}}
      preferences={preferences}
      onPreferencesChange={withHandler ? onPreferencesChange : undefined}
    />,
  );
  return { container, onPreferencesChange };
}

/** Resolves a control through its `<label for>`, asserting the association. */
function labelled(container: Element, text: string): HTMLElement | null {
  const label = Array.from(container.querySelectorAll('label.mejiro-reader-control-label')).find(
    (l) => l.textContent === text,
  );
  return label
    ? (container.querySelector(`[id="${label.getAttribute('for')}"]`) as HTMLElement | null)
    : null;
}

const byId = <T extends HTMLElement>(container: Element, key: string) =>
  container.querySelector(`[id$="-${key}"]`) as T;

describe('MejiroSettingsPanel (React) — letter spacing', () => {
  it('is part of the layout group and shows 0 when unset', () => {
    const { container, onSettingsChange } = renderSettings();
    const input = byId<HTMLInputElement>(container, 'letter-spacing');
    expect(input.value).toBe('0');
    expect([input.min, input.max, input.step]).toEqual(['0', '0.5', '0.02']);
    expect(input.closest('.mejiro-reader-settings-group')).toBe(
      byId(container, 'line-spacing').closest('.mejiro-reader-settings-group'),
    );
    expect(onSettingsChange).not.toHaveBeenCalled();
  });

  it('shows the current value', () => {
    const { container } = renderSettings({ ...settings, letterSpacing: 0.12 });
    expect(byId<HTMLInputElement>(container, 'letter-spacing').value).toBe('0.12');
  });

  it('emits the whole next settings on commit', () => {
    const { container, onSettingsChange } = renderSettings();
    fireEvent.change(byId(container, 'letter-spacing'), { target: { value: '0.2' } });
    expect(onSettingsChange).toHaveBeenCalledWith({ ...settings, letterSpacing: 0.2 });
  });

  it('clamps to 0 and 0.5', () => {
    const { container, onSettingsChange } = renderSettings();
    fireEvent.change(byId(container, 'letter-spacing'), { target: { value: '2' } });
    expect(onSettingsChange).toHaveBeenLastCalledWith({ ...settings, letterSpacing: 0.5 });
    fireEvent.change(byId(container, 'letter-spacing'), { target: { value: '-1' } });
    expect(onSettingsChange).toHaveBeenLastCalledWith({ ...settings, letterSpacing: 0 });
  });

  it('keeps the current value for an empty entry', () => {
    const { container, onSettingsChange } = renderSettings({ ...settings, letterSpacing: 0.1 });
    fireEvent.change(byId(container, 'letter-spacing'), { target: { value: '' } });
    expect(onSettingsChange).toHaveBeenLastCalledWith({ ...settings, letterSpacing: 0.1 });
  });

  it('is labelled in English and Japanese', () => {
    const en = renderSettings();
    expect(labelled(en.container, 'Letter spacing')).not.toBeNull();
    const ja = render(
      <MejiroI18nProvider messages={jaMessages}>
        <MejiroSettingsPanel open settings={settings} onSettingsChange={() => {}} />
      </MejiroI18nProvider>,
    );
    expect(labelled(ja.container, '字間')).not.toBeNull();
  });
});

describe('MejiroSettingsPanel (React) — ruby', () => {
  it('shows on when unset and off when false', () => {
    expect(byId<HTMLSelectElement>(renderSettings().container, 'ruby').value).toBe('true');
    const off = renderSettings({ ...settings, showRuby: false });
    expect(byId<HTMLSelectElement>(off.container, 'ruby').value).toBe('false');
  });

  it('emits the whole next settings on change', () => {
    const { container, onSettingsChange } = renderSettings();
    fireEvent.change(byId(container, 'ruby'), { target: { value: 'false' } });
    expect(onSettingsChange).toHaveBeenCalledWith({ ...settings, showRuby: false });
    fireEvent.change(byId(container, 'ruby'), { target: { value: 'true' } });
    expect(onSettingsChange).toHaveBeenLastCalledWith({ ...settings, showRuby: true });
  });

  it('is labelled in English and Japanese', () => {
    expect(labelled(renderSettings().container, 'Show ruby')).not.toBeNull();
    const ja = render(
      <MejiroI18nProvider messages={jaMessages}>
        <MejiroSettingsPanel open settings={settings} onSettingsChange={() => {}} />
      </MejiroI18nProvider>,
    );
    expect(labelled(ja.container, 'ルビを表示')).not.toBeNull();
  });

  it('is reachable from the keyboard like the other layout controls', () => {
    const { container } = renderSettings();
    for (const key of ['letter-spacing', 'ruby']) {
      expect(byId(container, key).tabIndex).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('MejiroSettingsPanel (React) — auto page turn', () => {
  it('renders only with onPreferencesChange', () => {
    expect(byId(renderPrefs(undefined, false).container, 'auto-turn')).toBeNull();
    expect(byId(renderPrefs().container, 'auto-turn')).not.toBeNull();
  });

  it('shows off when unset or null, and the current interval otherwise', () => {
    expect(byId<HTMLSelectElement>(renderPrefs().container, 'auto-turn').value).toBe('');
    expect(
      byId<HTMLSelectElement>(renderPrefs({ autoTurnSeconds: null }).container, 'auto-turn').value,
    ).toBe('');
    expect(
      byId<HTMLSelectElement>(renderPrefs({ autoTurnSeconds: 30 }).container, 'auto-turn').value,
    ).toBe('30');
  });

  it('offers off and 5, 10, 15, 20, 30, 45, 60 seconds', () => {
    const select = byId<HTMLSelectElement>(renderPrefs().container, 'auto-turn');
    expect(Array.from(select.options).map((o) => [o.value, o.textContent])).toEqual([
      ['', 'Off'],
      ['5', '5 sec'],
      ['10', '10 sec'],
      ['15', '15 sec'],
      ['20', '20 sec'],
      ['30', '30 sec'],
      ['45', '45 sec'],
      ['60', '60 sec'],
    ]);
  });

  it('keeps an interval outside the presets selectable', () => {
    const select = byId<HTMLSelectElement>(
      renderPrefs({ autoTurnSeconds: 7 }).container,
      'auto-turn',
    );
    expect(select.value).toBe('7');
    expect(select.options).toHaveLength(9);
  });

  it('emits the whole next preferences with a number, or null for off', () => {
    const { container, onPreferencesChange } = renderPrefs({ turnEffect: 'curl' });
    fireEvent.change(byId(container, 'auto-turn'), { target: { value: '45' } });
    expect(onPreferencesChange).toHaveBeenLastCalledWith({
      turnEffect: 'curl',
      autoTurnSeconds: 45,
    });
    const on = renderPrefs({ autoTurnSeconds: 10 });
    fireEvent.change(byId(on.container, 'auto-turn'), { target: { value: '' } });
    expect(on.onPreferencesChange).toHaveBeenLastCalledWith({ autoTurnSeconds: null });
  });

  it('takes labels from the message catalog', () => {
    expect(labelled(renderPrefs().container, 'Auto page turn')).not.toBeNull();
    const ja = render(
      <MejiroI18nProvider messages={jaMessages}>
        <MejiroSettingsPanel
          open
          settings={settings}
          onSettingsChange={() => {}}
          preferences={{ autoTurnSeconds: 10 }}
          onPreferencesChange={() => {}}
        />
      </MejiroI18nProvider>,
    );
    const select = labelled(ja.container, '自動ページめくり') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      'なし',
      '5秒',
      '10秒',
      '15秒',
      '20秒',
      '30秒',
      '45秒',
      '60秒',
    ]);
  });
});
