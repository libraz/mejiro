/**
 * @vitest-environment happy-dom
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type ChapterSource,
  createReadingProgress,
  excerptAt,
  MejiroBook,
  orderAnchorRange,
  searchBook,
} from '../src/book/index.js';
import {
  AUTO_TURN_MAX_SECONDS,
  AUTO_TURN_MIN_SECONDS,
  type BookmarkInput,
  enMessages,
  jaMessages,
  LETTER_SPACING_MAX_EM,
  type MejiroMessages,
  parseBookmarks,
  READ_ALOUD_RATE_MAX,
  READ_ALOUD_RATE_MIN,
  SELECTION_ACTION_IDS,
  serializeBookmarks,
  TAP_ZONE_SIDE_RATIO_MAX,
} from '../src/index.js';
import {
  applyTurnFrame,
  createLongPress,
  isSpringSettled,
  LONG_PRESS_MS,
  placeMenu,
  resolveTapZones,
  resolveTurnEffect,
  shouldCommitTurn,
  springOffset,
  turnFrame,
} from '../src/render/index.js';
import { expectTypeErrors } from './type-probe.js';

function chapter(...texts: string[]): ChapterSource {
  return { paragraphs: texts.map((text) => ({ text })) };
}

function newBook(letterSpacing: unknown): MejiroBook {
  return new MejiroBook({
    fontFamily: 'serif',
    fontSize: 16,
    letterSpacing: letterSpacing as number,
  });
}

const RANGE_LETTER_SPACING = /^letterSpacing must be a finite number from 0 to 0\.5, got /;

describe('letterSpacing on MejiroBook', () => {
  it.each([
    [0, 0],
    [-0, 0],
    [undefined, 0],
    [0.5, 0.5],
    [0.25, 0.25],
  ])('accepts %s as %s', (given, expected) => {
    expect(Object.is(newBook(given).getOptions().letterSpacing, expected)).toBe(true);
  });

  it.each([
    [Number.NaN],
    [Number.NEGATIVE_INFINITY],
    [Number.POSITIVE_INFINITY],
    [-1],
    [0.51],
    [2.5],
    [1],
    [2 ** 31],
  ])('throws RangeError for %s', (given) => {
    expect(() => newBook(given)).toThrow(RangeError);
    expect(() => newBook(given)).toThrow(RANGE_LETTER_SPACING);
  });

  it.each([[null], [true], ['0.2']])('throws TypeError for %s', (given) => {
    expect(() => newBook(given)).toThrow(new TypeError('letterSpacing must be a number.'));
  });

  it('leaves the option unchanged for a null or absent patch and throws for a bad one', async () => {
    const book = newBook(0.25);
    await book.updateOptions({ letterSpacing: null as unknown as number });
    await book.updateOptions({ letterSpacing: undefined });
    expect(book.getOptions().letterSpacing).toBe(0.25);
    await expect(book.updateOptions({ letterSpacing: 0.51 })).rejects.toThrow(RangeError);
    await expect(book.updateOptions({ letterSpacing: 'x' as unknown as number })).rejects.toThrow(
      TypeError,
    );
    expect(book.getOptions().letterSpacing).toBe(0.25);
  });
});

describe('searchBook maxResults', () => {
  const many = [chapter('a'.repeat(500))];
  const count = (maxResults: number | undefined): number =>
    searchBook(many, 'a', { maxResults }).length;

  it.each([
    [undefined, 200],
    [Number.POSITIVE_INFINITY, 500],
    [2.5, 2],
    [1, 1],
    [2 ** 31, 500],
  ])('%s gives %s results', (maxResults, expected) => {
    expect(count(maxResults)).toBe(expected);
  });

  it.each([[0], [-0], [Number.NaN], [Number.NEGATIVE_INFINITY], [-1], [0.5]])(
    'throws RangeError for %s',
    (maxResults) => {
      expect(() => count(maxResults)).toThrow(
        new RangeError('searchBook: maxResults must be at least 1'),
      );
      expect(() => count(maxResults)).toThrow(RangeError);
    },
  );
});

describe('searchBook contextLength', () => {
  // 30 code points on each side of the match, inside one paragraph.
  const text = `${'a'.repeat(30)}X${'b'.repeat(30)}`;
  const context = (contextLength: number | undefined): [number, number] => {
    const [hit] = searchBook([chapter(text)], 'X', { contextLength });
    return [hit.before.length, hit.after.length];
  };

  it.each([
    [0, 0],
    [-0, 0],
    [undefined, 24],
    [Number.POSITIVE_INFINITY, 30],
    [2.5, 2],
    [0.5, 0],
    [1, 1],
    [2 ** 31, 30],
  ])('%s keeps %s code points on each side', (contextLength, expected) => {
    expect(context(contextLength)).toEqual([expected, expected]);
  });

  it.each([[Number.NaN], [Number.NEGATIVE_INFINITY], [-1]])(
    'throws RangeError for %s',
    (contextLength) => {
      expect(() => context(contextLength)).toThrow(
        new RangeError('searchBook: contextLength must be at least 0'),
      );
      expect(() => context(contextLength)).toThrow(RangeError);
    },
  );
});

describe('excerptAt length', () => {
  const book = chapter('あ'.repeat(40));
  const anchor = { paragraphIndex: 0, charIndex: 0 };
  const excerpt = (length: number | undefined): number =>
    [...excerptAt(book, anchor, { length })].length;

  it.each([
    [0, 0],
    [-0, 0],
    [undefined, 30],
    [Number.POSITIVE_INFINITY, 40],
    [2.5, 2],
    [0.5, 0],
    [1, 1],
    [2 ** 31, 40],
  ])('%s takes %s code points', (length, expected) => {
    expect(excerpt(length)).toBe(expected);
  });

  it('takes the default without options', () => {
    expect([...excerptAt(book, anchor)]).toHaveLength(30);
  });

  it.each([[Number.NaN], [Number.NEGATIVE_INFINITY], [-1]])(
    'throws RangeError for %s',
    (length) => {
      expect(() => excerpt(length)).toThrow(new RangeError('excerptAt: length must be at least 0'));
      expect(() => excerpt(length)).toThrow(RangeError);
    },
  );
});

describe('render input objects', () => {
  it('places a menu from a named input', () => {
    const position = placeMenu({
      anchor: { left: 100, top: 200, width: 20, height: 60 },
      menu: { width: 100, height: 40 },
      parent: { width: 300, height: 400 },
    });
    expect(position).toEqual({ left: 60, top: 152 });
  });

  it('settles a spring from a named input', () => {
    expect(springOffset({ offset: 100, velocity: 2, elapsedMs: 0 })).toBe(100);
    expect(isSpringSettled({ offset: 100, velocity: 0, elapsedMs: 0 })).toBe(false);
    expect(isSpringSettled({ offset: 100, velocity: 0, elapsedMs: 1000 })).toBe(true);
  });

  it('resolves the turn effect from options', () => {
    expect(resolveTurnEffect('curl', { reducedMotion: true })).toBe('none');
    expect(resolveTurnEffect('curl', { reducedMotion: false })).toBe('curl');
    expect(resolveTurnEffect('slide')).toBe('slide');
  });

  it('derives the release progress from travel and layer width', () => {
    expect(shouldCommitTurn({ travel: 40, layerWidth: 200, velocity: 0 })).toBe(true);
    expect(shouldCommitTurn({ travel: 39, layerWidth: 200, velocity: 0 })).toBe(false);
  });

  it('writes a frame by its own direction and clears with null alone', () => {
    const layer = document.createElement('div');
    layer.innerHTML = [
      '<div class="mejiro-turn-destination"></div>',
      '<div class="mejiro-turn-current"></div>',
    ].join('');
    const current = layer.querySelector<HTMLElement>('.mejiro-turn-current');
    const destination = layer.querySelector<HTMLElement>('.mejiro-turn-destination');
    const frame = turnFrame({
      effect: 'slide',
      direction: 'prev',
      pageProgressionDirection: 'rtl',
      progress: 0.5,
      pageWidth: 100,
      layerWidth: 100,
    });
    expect(frame.direction).toBe('prev');
    applyTurnFrame(layer, frame);
    expect(destination?.style.transform).toBe('translate3d(50px, 0, 0)');
    expect(current?.style.transform).toBe('');
    applyTurnFrame(layer, null);
    expect(destination?.style.transform).toBe('');
  });
});

describe('LongPress.dispose', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('ends the detector for good', () => {
    const fire = vi.fn();
    const press = createLongPress(fire);
    press.dispose();
    press.dispose();
    press.down(0, 0);
    vi.advanceTimersByTime(LONG_PRESS_MS * 2);
    expect(fire).not.toHaveBeenCalled();
    expect(press.menu()).toBe(false);
    expect(press.takeClick()).toBe(false);
    expect(fire).not.toHaveBeenCalled();
  });
});

describe('persistence and progress', () => {
  it('keeps unknown fields of a parsed bookmark', () => {
    const bookmark = { id: 'b', chapterIndex: 0, paragraphIndex: 1, charIndex: 2, color: 'red' };
    expect(parseBookmarks(serializeBookmarks([bookmark]))).toEqual([bookmark]);
  });

  it('reports the total weight, counting an empty chapter as 1', () => {
    const progress = createReadingProgress([chapter('あいう', 'えお'), chapter()]);
    expect(progress.weight).toBe(6);
    expect('charCount' in progress).toBe(false);
  });
});

describe('orderAnchorRange', () => {
  const at = (paragraphIndex: number, charIndex: number) => ({ paragraphIndex, charIndex });

  it('swaps a backward range into a new object without touching the input', () => {
    const range = { start: at(2, 1), end: at(1, 5) };
    const ordered = orderAnchorRange(range);
    expect(ordered).toEqual({ start: at(1, 5), end: at(2, 1) });
    expect(ordered).not.toBe(range);
    expect(range).toEqual({ start: at(2, 1), end: at(1, 5) });
    expect(orderAnchorRange({ start: at(1, 9), end: at(1, 2) })).toEqual({
      start: at(1, 2),
      end: at(1, 9),
    });
  });

  it('returns a range already in reading order as is', () => {
    const forward = { start: at(1, 2), end: at(1, 9) };
    expect(orderAnchorRange(forward)).toBe(forward);
    const empty = { start: at(3, 4), end: at(3, 4) };
    expect(orderAnchorRange(empty)).toBe(empty);
  });
});

describe('auto turn bounds', () => {
  it('runs from 3 to 120 seconds', () => {
    expect([AUTO_TURN_MIN_SECONDS, AUTO_TURN_MAX_SECONDS]).toEqual([3, 120]);
  });
});

describe('read-aloud rate and tap zone bounds', () => {
  it('exports the bounds', () => {
    expect([READ_ALOUD_RATE_MIN, READ_ALOUD_RATE_MAX]).toEqual([0.5, 2]);
    expect(TAP_ZONE_SIDE_RATIO_MAX).toBe(0.5);
  });

  it('clamps the tap zone width to the exported maximum', () => {
    expect(resolveTapZones({ sideRatio: 9 }, 'rtl').sideRatio).toBe(TAP_ZONE_SIDE_RATIO_MAX);
  });
});

describe('letter spacing bound', () => {
  it('is the largest accepted letter spacing', async () => {
    expect(LETTER_SPACING_MAX_EM).toBe(0.5);
    expect(
      () =>
        new MejiroBook({ fontFamily: 'serif', fontSize: 16, letterSpacing: LETTER_SPACING_MAX_EM }),
    ).not.toThrow();
    expect(
      () =>
        new MejiroBook({
          fontFamily: 'serif',
          fontSize: 16,
          letterSpacing: LETTER_SPACING_MAX_EM + 0.01,
        }),
    ).toThrow(RangeError);
  });
});

describe('selection actions and messages', () => {
  it('is frozen', () => {
    expect(Object.isFrozen(SELECTION_ACTION_IDS)).toBe(true);
  });

  it('names the search action search', () => {
    expect(SELECTION_ACTION_IDS).toContain('search');
    expect(SELECTION_ACTION_IDS).not.toContain('find');
  });

  it('names the annotation list keys after annotations', () => {
    const keys = [
      'annotationsButton',
      'annotationsTitle',
      'annotationsEmpty',
      'selectionSearch',
    ] as const satisfies readonly (keyof MejiroMessages)[];
    for (const key of keys) {
      expect(enMessages[key].length).toBeGreaterThan(0);
      expect(jaMessages[key].length).toBeGreaterThan(0);
    }
    for (const old of ['notesButton', 'notesTitle', 'notesEmpty', 'selectionFind']) {
      expect(old in enMessages).toBe(false);
      expect(old in jaMessages).toBe(false);
    }
  });
});

describe('--mejiro-page-fit', () => {
  const css = readFileSync(resolve(import.meta.dirname, '../src/render/mejiro-reader.css'), 'utf8');
  const declared = [...css.matchAll(/--mejiro-page-fit:\s*([^;]+);/g)].map((m) => m[1].trim());

  it('is declared once by the reader stylesheet, and read as full bleed by fitPageSize', () => {
    expect(declared).toEqual(['full-bleed']);
    const container = document.createElement('div');
    container.style.setProperty('--mejiro-page-fit', declared[0]);
    Object.defineProperty(container, 'clientWidth', { value: 390, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 844, configurable: true });
    document.body.append(container);
    const book = newBook(undefined);
    const geometry = book.fitPageSize(container, { columns: 1 });
    expect([geometry.pageWidth, geometry.pageHeight]).toEqual([390, 844]);
    container.remove();
  });
});

describe('type contracts', () => {
  it('lets a bookmark input carry its own id and creation time', () => {
    const input: BookmarkInput = { chapterIndex: 0, paragraphIndex: 0, charIndex: 0 };
    expect(input.id).toBeUndefined();
    expectTypeErrors(
      `import type { BookmarkInput } from '@libraz/mejiro';
export const bare: BookmarkInput = { chapterIndex: 0, paragraphIndex: 0, charIndex: 0 };
export const own: BookmarkInput = { id: 'r', createdAt: 1, chapterIndex: 0, paragraphIndex: 0, charIndex: 0 };
export const missing: BookmarkInput = { id: 'r', chapterIndex: 0, charIndex: 0 };
`,
      { fails: ['const missing'] },
    );
  });

  it('builds tap zone actions from the turn direction', () => {
    expectTypeErrors(
      `import type { SelectionTrigger, TurnDirection } from '@libraz/mejiro';
import type { TapZoneAction } from '@libraz/mejiro/render';
declare const direction: TurnDirection;
export const action: TapZoneAction = direction;
export const chrome: TapZoneAction = 'chrome';
export const trigger: SelectionTrigger = 'long-press';
export const bad: TapZoneAction = 'back';
`,
      { fails: ['const bad'] },
    );
  });

  it('keeps DEFAULT_PAGE_PADDING read-only and typed as PagePadding', () => {
    expectTypeErrors(
      `import { DEFAULT_PAGE_PADDING, type PagePadding } from '@libraz/mejiro/book';
export const padding: PagePadding = DEFAULT_PAGE_PADDING;
DEFAULT_PAGE_PADDING.paddingX = 1;
`,
      { fails: ['paddingX = 1'] },
    );
  });

  it('exports the types the new signatures use from /render and /book', () => {
    expectTypeErrors(
      `import type {
  BoxSize,
  MejiroMessages,
  MenuAnchorRect,
  PageProgressionDirection,
  PageTurnEffect,
  PlaceMenuInput,
  ResolveTurnEffectOptions,
  SpringInput,
  TurnDirection,
  TurnReleaseInput,
} from '@libraz/mejiro/render';
import type { ExcerptOptions, PagePadding } from '@libraz/mejiro/book';
import { AUTO_TURN_MAX_SECONDS, AUTO_TURN_MIN_SECONDS } from '@libraz/mejiro';
export const box: BoxSize = { width: 1, height: 1 };
export const anchor: MenuAnchorRect = { left: 0, top: 0, width: 1, height: 1 };
export const place: PlaceMenuInput = { anchor, menu: box, parent: box };
export const options: ResolveTurnEffectOptions = { reducedMotion: true };
export const spring: SpringInput = { offset: 1, velocity: 0, elapsedMs: 0 };
export const release: TurnReleaseInput = { travel: 1, layerWidth: 2, velocity: 0 };
export const direction: TurnDirection = 'next';
export const progression: PageProgressionDirection = 'rtl';
export const effect: PageTurnEffect = 'curl';
export const excerpt: ExcerptOptions = { length: 3 };
export const padding: PagePadding = { paddingX: 1, paddingY: 1, paddingBottom: 1 };
export type Messages = MejiroMessages;
export const range: number = AUTO_TURN_MAX_SECONDS - AUTO_TURN_MIN_SECONDS;
export const oldRelease: TurnReleaseInput = { progress: 0.5, travel: 1, velocity: 0 };
`,
      { fails: ['const oldRelease'] },
    );
  });
});
