import { describe, expect, it } from 'vitest';
import { parseReaderSettings, type ReaderSettings, serializeReaderSettings } from '../src/index.js';

const EMPTY: ReaderSettings = { options: {}, preferences: {}, pagePadding: {} };

function stored(body: Record<string, unknown>): string {
  return JSON.stringify({ version: 1, ...body });
}

describe('parseReaderSettings', () => {
  it('reads back what serializeReaderSettings wrote', () => {
    const settings: ReaderSettings = {
      options: {
        fontFamily: ['Noto Serif JP', 'serif'],
        fontSize: 18,
        lineSpacing: 1.6,
        kinsoku: 'loose',
        enableHanging: false,
        letterSpacing: 0.1,
        showRuby: false,
      },
      preferences: {
        turnEffect: 'curl',
        paperColor: '#f9f1e0',
        inkColor: '#1d1913',
        paperTexture: 'laid',
        autoTurnSeconds: null,
      },
      pagePadding: { paddingX: 32, paddingY: 64, paddingBottom: 0 },
    };
    expect(parseReaderSettings(serializeReaderSettings(settings))).toEqual(settings);
  });

  it('returns empty groups when nothing was stored', () => {
    expect(parseReaderSettings(null)).toEqual(EMPTY);
    expect(parseReaderSettings('')).toEqual(EMPTY);
  });

  it('returns null for a payload it cannot read', () => {
    expect(parseReaderSettings('{')).toBeNull();
    expect(parseReaderSettings('"text"')).toBeNull();
    expect(parseReaderSettings('[]')).toBeNull();
    expect(parseReaderSettings(JSON.stringify({ options: { fontSize: 18 } }))).toBeNull();
    expect(parseReaderSettings(stored({ version: 2 }))).toBeNull();
  });

  it('reads a missing or non-object group as empty', () => {
    expect(parseReaderSettings(stored({ options: 3, preferences: null }))).toEqual(EMPTY);
  });

  it('drops each invalid field on its own and keeps the rest', () => {
    const parsed = parseReaderSettings(
      stored({
        options: {
          fontFamily: ['serif', 3],
          fontSize: 0,
          lineSpacing: 1.5,
          kinsoku: 'none',
          enableHanging: 'yes',
          letterSpacing: 0.6,
          showRuby: true,
          analyzer: 'x',
        },
        preferences: {
          turnEffect: 'flip',
          paperColor: 4,
          inkColor: '#000',
          paperTexture: 'cloth',
          autoTurnSeconds: 'ten',
        },
        pagePadding: { paddingX: -1, paddingY: 12, paddingBottom: 'wide', gutterOffset: 4 },
      }),
    );
    expect(parsed).toEqual({
      options: { lineSpacing: 1.5, showRuby: true },
      preferences: { inkColor: '#000' },
      pagePadding: { paddingY: 12 },
    });
  });

  it('accepts the bounds of each range', () => {
    const parsed = parseReaderSettings(
      stored({
        options: { fontFamily: 'serif', letterSpacing: 0.5 },
        preferences: { autoTurnSeconds: 0 },
        pagePadding: { paddingX: 0 },
      }),
    );
    expect(parsed).toEqual({
      options: { fontFamily: 'serif', letterSpacing: 0.5 },
      preferences: { autoTurnSeconds: 0 },
      pagePadding: { paddingX: 0 },
    });
  });

  it('drops non-finite numbers, which JSON cannot carry but a hand-written value can name', () => {
    const parsed = parseReaderSettings(
      '{"version":1,"options":{"fontSize":1e999,"letterSpacing":-0},"pagePadding":{"paddingY":1e999}}',
    );
    expect(parsed).toEqual({ options: { letterSpacing: -0 }, preferences: {}, pagePadding: {} });
  });
});
