// @vitest-environment happy-dom

import type { EditableSettings, MejiroReaderPreferences } from '@libraz/mejiro';
import { fireEvent, render } from '@testing-library/vue';
import { describe, expect, it, vi } from 'vitest';
import { h } from 'vue';
import { jaMessages, MejiroI18nProvider } from '../src/i18n.js';
import { MejiroSettingsPanel } from '../src/MejiroSettingsPanel.js';

const settings = { fontFamily: 'serif', fontSize: 16, lineSpacing: 1.8 } as EditableSettings;

function renderSettings(next: EditableSettings = settings) {
  const onSettings = vi.fn();
  const { container } = render(MejiroSettingsPanel, {
    props: { open: true, settings: next, 'onUpdate:settings': onSettings },
  });
  return { container, onSettings };
}

function renderPrefs(preferences?: MejiroReaderPreferences, withListener = true) {
  const onPreferences = vi.fn();
  const { container } = render(MejiroSettingsPanel, {
    props: {
      open: true,
      settings,
      preferences,
      ...(withListener ? { 'onUpdate:preferences': onPreferences } : {}),
    },
  });
  return { container, onPreferences };
}

function renderJa(props: Record<string, unknown>) {
  return render({
    render: () =>
      h(MejiroI18nProvider, { messages: jaMessages }, () => [
        h(MejiroSettingsPanel, { open: true, settings, ...props }),
      ]),
  });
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

async function change(el: HTMLInputElement | HTMLSelectElement, value: string) {
  el.value = value;
  await fireEvent.change(el);
}

describe('MejiroSettingsPanel (Vue) — letter spacing', () => {
  it('is part of the layout group and shows 0 when unset', () => {
    const { container, onSettings } = renderSettings();
    const input = byId<HTMLInputElement>(container, 'letter-spacing');
    expect(input.value).toBe('0');
    expect([input.min, input.max, input.step]).toEqual(['0', '0.5', '0.02']);
    expect(input.closest('.mejiro-reader-settings-group')).toBe(
      byId(container, 'line-spacing').closest('.mejiro-reader-settings-group'),
    );
    expect(onSettings).not.toHaveBeenCalled();
  });

  it('shows the current value', () => {
    const { container } = renderSettings({ ...settings, letterSpacing: 0.12 });
    expect(byId<HTMLInputElement>(container, 'letter-spacing').value).toBe('0.12');
  });

  it('emits the whole next settings on commit', async () => {
    const { container, onSettings } = renderSettings();
    await change(byId(container, 'letter-spacing'), '0.2');
    expect(onSettings).toHaveBeenCalledWith({ ...settings, letterSpacing: 0.2 });
  });

  it('clamps to 0 and 0.5', async () => {
    const { container, onSettings } = renderSettings();
    await change(byId(container, 'letter-spacing'), '2');
    expect(onSettings).toHaveBeenLastCalledWith({ ...settings, letterSpacing: 0.5 });
    await change(byId(container, 'letter-spacing'), '-1');
    expect(onSettings).toHaveBeenLastCalledWith({ ...settings, letterSpacing: 0 });
  });

  it('keeps the current value for an empty entry', async () => {
    const { container, onSettings } = renderSettings({ ...settings, letterSpacing: 0.1 });
    await change(byId(container, 'letter-spacing'), '');
    expect(onSettings).toHaveBeenLastCalledWith({ ...settings, letterSpacing: 0.1 });
  });

  it('is labelled in English and Japanese', () => {
    expect(labelled(renderSettings().container, 'Letter spacing')).not.toBeNull();
    expect(labelled(renderJa({}).container, '字間')).not.toBeNull();
  });
});

describe('MejiroSettingsPanel (Vue) — ruby', () => {
  it('shows on when unset and off when false', () => {
    expect(byId<HTMLSelectElement>(renderSettings().container, 'ruby').value).toBe('true');
    const off = renderSettings({ ...settings, showRuby: false });
    expect(byId<HTMLSelectElement>(off.container, 'ruby').value).toBe('false');
  });

  it('emits the whole next settings on change', async () => {
    const { container, onSettings } = renderSettings();
    await change(byId(container, 'ruby'), 'false');
    expect(onSettings).toHaveBeenCalledWith({ ...settings, showRuby: false });
    await change(byId(container, 'ruby'), 'true');
    expect(onSettings).toHaveBeenLastCalledWith({ ...settings, showRuby: true });
  });

  it('is labelled in English and Japanese', () => {
    expect(labelled(renderSettings().container, 'Show ruby')).not.toBeNull();
    expect(labelled(renderJa({}).container, 'ルビを表示')).not.toBeNull();
  });

  it('is reachable from the keyboard like the other layout controls', () => {
    const { container } = renderSettings();
    for (const key of ['letter-spacing', 'ruby']) {
      expect(byId(container, key).tabIndex).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('MejiroSettingsPanel (Vue) — auto page turn', () => {
  it('renders only with an update:preferences listener', () => {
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

  it('emits the whole next preferences with a number, or null for off', async () => {
    const { container, onPreferences } = renderPrefs({ turnEffect: 'curl' });
    await change(byId(container, 'auto-turn'), '45');
    expect(onPreferences).toHaveBeenLastCalledWith({ turnEffect: 'curl', autoTurnSeconds: 45 });
    const on = renderPrefs({ autoTurnSeconds: 10 });
    await change(byId(on.container, 'auto-turn'), '');
    expect(on.onPreferences).toHaveBeenLastCalledWith({ autoTurnSeconds: null });
  });

  it('takes labels from the message catalog', () => {
    expect(labelled(renderPrefs().container, 'Auto page turn')).not.toBeNull();
    const ja = renderJa({
      preferences: { autoTurnSeconds: 10 },
      'onUpdate:preferences': () => {},
    });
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
