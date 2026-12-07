import {
  type Bookmark,
  createAnnotationId,
  createBookmarkId,
  parseBookmarks,
  serializeBookmarks,
  toSortedBookmarks,
} from '@libraz/mejiro';
import { afterEach, describe, expect, it, vi } from 'vitest';

const BASE = { id: 'b1', chapterIndex: 1, paragraphIndex: 2, charIndex: 3 };

function envelope(...bookmarks: unknown[]): string {
  return JSON.stringify({ version: 1, bookmarks });
}

describe('serializeBookmarks / parseBookmarks', () => {
  it('writes a version 1 envelope', () => {
    expect(JSON.parse(serializeBookmarks([BASE]))).toEqual({ version: 1, bookmarks: [BASE] });
  });

  it('round-trips every field, including non-ASCII text', () => {
    const full: Bookmark = { ...BASE, label: '第一章', excerpt: '吾輩は猫である', createdAt: 1700 };
    expect(parseBookmarks(serializeBookmarks([full, { ...BASE, id: 'b2' }]))).toEqual([
      full,
      { ...BASE, id: 'b2' },
    ]);
  });

  it('reads nothing stored as an empty list', () => {
    expect(parseBookmarks(null)).toEqual([]);
    expect(parseBookmarks('')).toEqual([]);
  });

  it('reads an empty envelope as an empty list', () => {
    expect(parseBookmarks(envelope())).toEqual([]);
  });

  it('reads a bare array', () => {
    expect(parseBookmarks(JSON.stringify([BASE]))).toEqual([BASE]);
  });

  it.each([
    ['invalid JSON', '{'],
    ['a number', '3'],
    ['a string', '"x"'],
    ['the JSON null', 'null'],
    ['an object without bookmarks', '{"version":1}'],
    ['bookmarks that is not an array', '{"version":1,"bookmarks":{}}'],
    ['an unknown version', '{"version":2,"bookmarks":[]}'],
    ['a missing version', '{"bookmarks":[]}'],
    ['an annotation envelope', '{"version":3,"annotations":[]}'],
  ])('cannot read %s', (_name, raw) => {
    expect(parseBookmarks(raw)).toBeNull();
  });

  it('accepts position 0 in every field', () => {
    const origin = { id: 'z', chapterIndex: 0, paragraphIndex: 0, charIndex: 0 };
    expect(parseBookmarks(envelope(origin))).toEqual([origin]);
  });

  it.each([
    ['a negative chapter', { chapterIndex: -1 }],
    ['a negative paragraph', { paragraphIndex: -1 }],
    ['a negative char', { charIndex: -1 }],
    ['a fractional chapter', { chapterIndex: 1.5 }],
    ['a fractional paragraph', { paragraphIndex: 0.5 }],
    ['a fractional char', { charIndex: 2.1 }],
    ['an unsafe integer position', { charIndex: Number.MAX_SAFE_INTEGER + 1 }],
    ['a string position', { charIndex: '3' }],
    ['a null position', { paragraphIndex: null }],
    ['a missing position', { chapterIndex: undefined }],
    ['an empty id', { id: '' }],
    ['a numeric id', { id: 7 }],
    ['a numeric label', { label: 5 }],
    ['a null label', { label: null }],
    ['an object excerpt', { excerpt: {} }],
    ['a string createdAt', { createdAt: '1' }],
  ])('drops an entry with %s', (_name, patch) => {
    expect(parseBookmarks(envelope({ ...BASE, ...patch }, { ...BASE, id: 'keep' }))).toEqual([
      { ...BASE, id: 'keep' },
    ]);
  });

  it('drops non-finite positions, which JSON writes as null', () => {
    const raw = JSON.stringify({
      version: 1,
      bookmarks: [{ ...BASE, charIndex: Number.POSITIVE_INFINITY }, BASE],
    });
    expect(parseBookmarks(raw)).toEqual([BASE]);
  });

  it('drops entries that are not objects', () => {
    expect(parseBookmarks(envelope(null, 4, 'x', [], BASE))).toEqual([BASE]);
  });

  it('keeps the first entry of a repeated id', () => {
    const second = { ...BASE, charIndex: 9 };
    expect(parseBookmarks(envelope(BASE, second, { ...BASE, id: 'other' }))).toEqual([
      BASE,
      { ...BASE, id: 'other' },
    ]);
  });

  it('keeps fields the type does not define', () => {
    expect(parseBookmarks(envelope({ ...BASE, color: 'red', note: 'n' }))).toEqual([
      { ...BASE, color: 'red', note: 'n' },
    ]);
  });

  it('keeps an empty label and excerpt', () => {
    const entry = { ...BASE, label: '', excerpt: '' };
    expect(parseBookmarks(envelope(entry))).toEqual([entry]);
  });
});

describe('toSortedBookmarks', () => {
  const at = (id: string, chapterIndex: number, paragraphIndex: number, charIndex: number) => ({
    id,
    chapterIndex,
    paragraphIndex,
    charIndex,
  });

  it('orders by chapter, then paragraph, then char', () => {
    const sorted = toSortedBookmarks([
      at('d', 1, 0, 0),
      at('c', 0, 2, 0),
      at('b', 0, 1, 5),
      at('a', 0, 1, 2),
    ]);
    expect(sorted.map((b) => b.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('keeps input order at the same position and leaves the input alone', () => {
    const input = [at('x', 0, 0, 0), at('y', 0, 0, 0)];
    const sorted = toSortedBookmarks(input);
    expect(sorted.map((b) => b.id)).toEqual(['x', 'y']);
    expect(sorted).not.toBe(input);
  });

  it('sorts an empty list', () => {
    expect(toSortedBookmarks([])).toEqual([]);
  });
});

describe('createBookmarkId', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('returns distinct non-empty ids', () => {
    const ids = new Set([createBookmarkId(), createBookmarkId(), createBookmarkId()]);
    expect(ids.size).toBe(3);
    expect([...ids].every((id) => id.length > 0)).toBe(true);
  });

  it('uses the platform UUID generator when there is one', () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'uuid-1' });
    expect(createBookmarkId()).toBe('uuid-1');
    expect(createAnnotationId()).toBe('uuid-1');
  });

  it('falls back to a generated id that is distinct from an annotation id form', () => {
    vi.stubGlobal('crypto', undefined);
    expect(createBookmarkId()).toMatch(/^bm-\d+-[0-9a-z]+$/);
    expect(createAnnotationId()).toMatch(/^ann-\d+-[0-9a-z]+$/);
  });
});
