import {
  enMessages,
  formatMessage,
  jaMessages,
  type MejiroMessages,
  messageCatalogs,
  resolveMessages,
} from '@libraz/mejiro';
import { describe, expect, it } from 'vitest';
import { expectTypeErrors } from './type-probe.js';

describe('i18n catalogs', () => {
  it('resolves built-in locales and overrides', () => {
    expect(resolveMessages('ja', undefined).openButton).toBe(jaMessages.openButton);
    expect(resolveMessages('en', { openButton: 'Browse' }).openButton).toBe('Browse');
  });

  it('keeps the base string for an override passed as undefined', () => {
    expect(resolveMessages('ja', { openButton: undefined }).openButton).toBe(jaMessages.openButton);
  });

  it('uses a caller-provided fallback when no locale is specified', () => {
    expect(resolveMessages(undefined, { settingsButton: 'Prefs' }, jaMessages)).toMatchObject({
      openButton: jaMessages.openButton,
      settingsButton: 'Prefs',
    });
  });

  it('formats known placeholders and preserves unknown placeholders', () => {
    expect(formatMessage(enMessages.spreadAnnouncement, { spread: 2, total: 5 })).toBe(
      'Spread 2 of 5',
    );
    expect(formatMessage('Hello {name} {missing}', { name: 'Mejiro' })).toBe(
      'Hello Mejiro {missing}',
    );
  });
});

describe('built-in catalogs', () => {
  it('are frozen, so a write fails instead of changing every reader', () => {
    for (const catalog of [enMessages, jaMessages, messageCatalogs]) {
      expect(Object.isFrozen(catalog)).toBe(true);
    }
    expect(() => {
      (enMessages as { openButton: string }).openButton = 'changed';
    }).toThrow(TypeError);
    expect(() => {
      (messageCatalogs as { en: MejiroMessages }).en = jaMessages;
    }).toThrow(TypeError);
    expect(enMessages.openButton).toBe('Open');
  });

  it('are read-only in their types', () => {
    expectTypeErrors(
      `import { enMessages, messageCatalogs } from '@libraz/mejiro';
export const label: string = enMessages.openButton;
export const catalog = messageCatalogs.en;
export const writeMessage = () => { enMessages.openButton = 'x'; };
export const writeCatalog = () => { messageCatalogs.en = enMessages; };
`,
      { fails: ['enMessages.openButton = ', 'messageCatalogs.en = '] },
    );
  });

  it('hand back a frozen catalog from resolveMessages as well', () => {
    expect(Object.isFrozen(resolveMessages('en', { openButton: 'Browse' }))).toBe(true);
    expect(Object.isFrozen(resolveMessages('ja', undefined))).toBe(true);
  });
});

describe('reading time messages', () => {
  const FORMS = {
    en: {
      readingTimeHoursMinutes: '{hours}h {minutes}m',
      readingTimeMinutesSeconds: '{minutes}m {seconds}s',
      readingTimeMinutes: '{minutes}m 0s',
      readingTimeSeconds: '{seconds}s',
    },
    ja: {
      readingTimeHoursMinutes: '{hours}時間{minutes}分',
      readingTimeMinutesSeconds: '{minutes}分{seconds}秒',
      readingTimeMinutes: '{minutes}分',
      readingTimeSeconds: '{seconds}秒',
    },
  } as const;

  it('carry the units in each built-in catalog', () => {
    expect(enMessages).toMatchObject(FORMS.en);
    expect(jaMessages).toMatchObject(FORMS.ja);
  });

  it('expand through formatMessage with the documented placeholders', () => {
    expect(formatMessage(enMessages.readingTimeHoursMinutes, { hours: 1, minutes: 5 })).toBe(
      '1h 5m',
    );
    expect(formatMessage(enMessages.readingTimeMinutesSeconds, { minutes: 2, seconds: 30 })).toBe(
      '2m 30s',
    );
    expect(formatMessage(enMessages.readingTimeMinutes, { minutes: 3 })).toBe('3m 0s');
    expect(formatMessage(enMessages.readingTimeSeconds, { seconds: 7 })).toBe('7s');
    expect(formatMessage(jaMessages.readingTimeHoursMinutes, { hours: 1, minutes: 5 })).toBe(
      '1時間5分',
    );
    expect(formatMessage(jaMessages.readingTimeMinutes, { minutes: 3 })).toBe('3分');
  });

  it('can be overridden like any other key', () => {
    expect(resolveMessages('en', { readingTimeSeconds: '{seconds} sec' }).readingTimeSeconds).toBe(
      '{seconds} sec',
    );
  });
});

describe('reader chrome messages', () => {
  const KEYS = [
    'toggleChrome',
    'settingsTurnEffect',
    'turnEffectCurl',
    'turnEffectSlide',
    'turnEffectFade',
    'turnEffectNone',
    'settingsMargins',
    'settingsMarginX',
    'settingsMarginY',
    'settingsMarginBottom',
    'settingsPaper',
    'settingsPaperColor',
    'settingsInkColor',
    'settingsColorReset',
    'settingsPaperTexture',
    'paperTextureGrain',
    'paperTextureLaid',
    'paperTextureNone',
    'pageSlider',
    'progressPercent',
    'remainingPages',
  ] as const satisfies readonly (keyof MejiroMessages)[];

  it.each(KEYS)('%s is a non-empty string in both catalogs', (key) => {
    expect(enMessages[key].length).toBeGreaterThan(0);
    expect(jaMessages[key].length).toBeGreaterThan(0);
  });

  it('expands the percent and page-count templates', () => {
    expect(formatMessage(enMessages.progressPercent, { percent: 42 })).toBe('42%');
    expect(formatMessage(jaMessages.progressPercent, { percent: 42 })).toBe('42%');
    expect(formatMessage(enMessages.remainingPages, { count: 3 })).toBe('Pages left: 3');
    expect(formatMessage(jaMessages.remainingPages, { count: 3 })).toBe('残り3ページ');
  });

  it('words the English count templates so that a count of 1 reads correctly', () => {
    for (const key of ['remainingPages', 'searchResultCount', 'editorRubyRange'] as const) {
      const text = formatMessage(enMessages[key], { count: 1, start: 3, end: 4 });
      expect(text).not.toMatch(/\b1 (pages|results|chars)\b/u);
      expect(text).toContain('1');
    }
  });
});

describe('reading aid messages', () => {
  const KEYS = [
    'settingsLetterSpacing',
    'settingsRuby',
    'settingsAutoTurn',
    'autoTurnOff',
    'autoTurnInterval',
    'autoTurnStop',
    'readAloudStart',
    'readAloudPause',
    'readAloudStop',
    'readAloudUnsupported',
  ] as const satisfies readonly (keyof MejiroMessages)[];

  it.each(KEYS)('%s is a non-empty string in both catalogs', (key) => {
    expect(enMessages[key].length).toBeGreaterThan(0);
    expect(jaMessages[key].length).toBeGreaterThan(0);
  });

  it('expands the interval template', () => {
    expect(formatMessage(enMessages.autoTurnInterval, { seconds: 15 })).toContain('15');
    expect(formatMessage(jaMessages.autoTurnInterval, { seconds: 15 })).toBe('15秒');
  });
});

describe('reading aid messages', () => {
  const KEYS = [
    'settingsLetterSpacing',
    'settingsRuby',
    'settingsAutoTurn',
    'autoTurnOff',
    'autoTurnInterval',
    'autoTurnStop',
    'readAloudStart',
    'readAloudPause',
    'readAloudStop',
    'readAloudUnsupported',
  ] as const satisfies readonly (keyof MejiroMessages)[];

  it.each(KEYS)('%s is a non-empty string in both catalogs', (key) => {
    expect(enMessages[key].length).toBeGreaterThan(0);
    expect(jaMessages[key].length).toBeGreaterThan(0);
  });

  it('expands the interval template', () => {
    expect(formatMessage(enMessages.autoTurnInterval, { seconds: 15 })).toBe('15 sec');
    expect(formatMessage(jaMessages.autoTurnInterval, { seconds: 15 })).toBe('15秒');
  });
});

describe('navigation and selection messages', () => {
  const KEYS = [
    'bookmarksButton',
    'bookmarksTitle',
    'bookmarkAdd',
    'bookmarkRemove',
    'bookmarksEmpty',
    'searchButton',
    'searchTitle',
    'searchPlaceholder',
    'searchEmpty',
    'searchResultCount',
    'annotationsButton',
    'annotationsTitle',
    'annotationsEmpty',
    'annotationRemove',
    'selectionHighlight',
    'selectionNote',
    'selectionCopy',
    'selectionSearch',
    'selectionHandleStart',
    'selectionHandleEnd',
    'noteEditorPlaceholder',
    'noteEditorSave',
    'noteEditorCancel',
    'goBack',
    'closePanel',
  ] as const satisfies readonly (keyof MejiroMessages)[];

  it.each(KEYS)('%s is a non-empty string in both catalogs', (key) => {
    expect(enMessages[key].length).toBeGreaterThan(0);
    expect(jaMessages[key].length).toBeGreaterThan(0);
  });

  it('uses the pocket-book wording in the Japanese catalog', () => {
    expect(jaMessages.bookmarkAdd).toBe('このページにしおりをはさむ');
    expect(jaMessages.selectionHighlight).toBe('マーカー');
    expect(jaMessages.selectionNote).toBe('メモ');
    expect(jaMessages.selectionCopy).toBe('コピー');
    expect(jaMessages.selectionSearch).toBe('本文検索');
  });

  it('expands the query and result-count templates', () => {
    expect(formatMessage(enMessages.searchEmpty, { query: 'cat' })).toBe('No results for "cat"');
    expect(formatMessage(jaMessages.searchEmpty, { query: '猫' })).toBe(
      '「猫」は見つかりませんでした',
    );
    expect(formatMessage(enMessages.searchResultCount, { count: 7 })).toBe('Results: 7');
    expect(formatMessage(jaMessages.searchResultCount, { count: 7 })).toBe('7件見つかりました');
  });
});
