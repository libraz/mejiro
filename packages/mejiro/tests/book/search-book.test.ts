import { describe, expect, it } from 'vitest';
import { searchBook } from '../../src/book/search.js';
import type { ChapterSource } from '../../src/types.js';

function chapter(...texts: string[]): ChapterSource {
  return { paragraphs: texts.map((text) => ({ text })) };
}

const MIXED = [chapter('Abc ABC ａｂｃ ＡＢＣ あいう アイウ')];

const matchedTexts = (
  query: string,
  options: Parameters<typeof searchBook>[2],
  chapters = MIXED,
): string[] => searchBook(chapters, query, options).map((m) => m.match);

// caseSensitive x foldWidthAndKana x query, with the matched texts in reading order.
const MODEL: readonly [boolean, boolean, string, string[]][] = [
  [false, true, 'abc', ['Abc', 'ABC', 'ａｂｃ', 'ＡＢＣ']],
  [false, false, 'abc', ['Abc', 'ABC']],
  [true, true, 'abc', ['ａｂｃ']],
  [true, false, 'abc', []],
  [false, true, 'ABC', ['Abc', 'ABC', 'ａｂｃ', 'ＡＢＣ']],
  [false, false, 'ABC', ['Abc', 'ABC']],
  [true, true, 'ABC', ['ABC', 'ＡＢＣ']],
  [true, false, 'ABC', ['ABC']],
  [false, true, 'ａｂｃ', ['Abc', 'ABC', 'ａｂｃ', 'ＡＢＣ']],
  [false, false, 'ａｂｃ', ['ａｂｃ', 'ＡＢＣ']],
  [true, true, 'ａｂｃ', ['ａｂｃ']],
  [true, false, 'ａｂｃ', ['ａｂｃ']],
  [false, true, 'アイ', ['あい', 'アイ']],
  [false, false, 'アイ', ['アイ']],
  [true, true, 'アイ', ['あい', 'アイ']],
  [true, false, 'アイ', ['アイ']],
  [false, true, 'あい', ['あい', 'アイ']],
  [false, false, 'あい', ['あい']],
  [true, true, 'あい', ['あい', 'アイ']],
  [true, false, 'あい', ['あい']],
];

describe('searchBook folding', () => {
  it.each(MODEL)(
    'caseSensitive=%s foldWidthAndKana=%s query=%s',
    (caseSensitive, fold, query, expected) => {
      expect(matchedTexts(query, { caseSensitive, foldWidthAndKana: fold })).toEqual(expected);
    },
  );

  it('folds width and kana and ignores case by default', () => {
    expect(matchedTexts('abc', undefined)).toHaveLength(4);
    expect(matchedTexts('アイ', {})).toEqual(['あい', 'アイ']);
  });

  it('folds full-width digits and the iteration marks', () => {
    expect(matchedTexts('12', {}, [chapter('１２ 12')])).toEqual(['１２', '12']);
    expect(matchedTexts('ゝ', {}, [chapter('ヽ')])).toEqual(['ヽ']);
  });

  it('keeps positions when folding, since every fold is one code point to one', () => {
    const [hit] = searchBook([chapter('xＡＢＣy')], 'abc');
    expect([hit.startIndex, hit.endIndex, hit.match]).toEqual([1, 4, 'ＡＢＣ']);
  });

  it('does not fold half-width katakana, whose voicing marks would change the length', () => {
    expect(searchBook([chapter('ｶﾞ')], 'が')).toEqual([]);
  });
});

describe('searchBook positions and context', () => {
  const book = [chapter('first', 'あいうえおかきくけこ'), chapter(), chapter('xx', 'こけこ')];

  it('reports chapter, paragraph and code point offsets in reading order', () => {
    const hits = searchBook(book, 'こ');
    expect(hits.map((m) => [m.chapterIndex, m.paragraphIndex, m.startIndex, m.endIndex])).toEqual([
      [0, 1, 9, 10],
      [2, 1, 0, 1],
      [2, 1, 2, 3],
    ]);
  });

  it('cuts before and after at the paragraph edges', () => {
    const [hit] = searchBook(book, 'う', { contextLength: 3 });
    expect([hit.before, hit.match, hit.after]).toEqual(['あい', 'う', 'えおか']);
  });

  it('keeps 24 code points of context by default', () => {
    const text = `${'a'.repeat(30)}X${'b'.repeat(30)}`;
    const [hit] = searchBook([chapter(text)], 'X');
    expect([hit.before.length, hit.after.length]).toEqual([24, 24]);
  });

  it.each([
    [0, '', ''],
    [1, 'い', 'え'],
    [2.9, 'あい', 'えお'],
    [0.5, '', ''],
    [Number.POSITIVE_INFINITY, 'あい', 'えおかきくけこ'],
  ])('contextLength %s', (contextLength, before, after) => {
    const [hit] = searchBook([chapter('あいうえおかきくけこ')], 'う', { contextLength });
    expect([hit.before, hit.after]).toEqual([before, after]);
  });

  it.each([[-3], [Number.NaN], [Number.NEGATIVE_INFINITY]])(
    'throws RangeError for contextLength %s',
    (contextLength) => {
      expect(() => searchBook([chapter('あいう')], 'い', { contextLength })).toThrow(
        new RangeError('searchBook: contextLength must be at least 0'),
      );
    },
  );

  it('does not match across paragraphs', () => {
    expect(searchBook([chapter('あい', 'うえ')], 'いう')).toEqual([]);
  });

  it('does not report matches inside a longer overlap twice', () => {
    expect(searchBook([chapter('aaaa')], 'aa').map((m) => m.startIndex)).toEqual([0, 2]);
  });

  it('searches only paragraph text, not ruby readings', () => {
    const ruby: ChapterSource = {
      paragraphs: [
        {
          text: '漢字',
          inlineAnnotations: [{ type: 'ruby', startIndex: 0, endIndex: 2, rubyText: 'かんじ' }],
        },
      ],
    };
    expect(searchBook([ruby], 'かんじ')).toEqual([]);
    expect(searchBook([ruby], '漢字')).toHaveLength(1);
  });
});

describe('searchBook unicode', () => {
  it('counts a surrogate pair as one character', () => {
    const [hit] = searchBook([chapter('a𠮷bc𠮷d')], 'c𠮷');
    expect([hit.startIndex, hit.endIndex, hit.match, hit.before, hit.after]).toEqual([
      3,
      5,
      'c𠮷',
      'a𠮷b',
      'd',
    ]);
  });

  it('finds every occurrence after surrogate pairs', () => {
    expect(searchBook([chapter('𠮷a𠮷a')], 'a').map((m) => m.startIndex)).toEqual([1, 3]);
  });

  it('normalizes the query and the text to NFC', () => {
    const composed = '\u304c';
    const decomposed = '\u304b\u3099';
    expect(searchBook([chapter(`あ${composed}い`)], decomposed).map((m) => m.match)).toEqual([
      composed,
    ]);
    expect(
      searchBook([chapter(`あ${decomposed}い`)], composed).map((m) => [m.startIndex, m.match]),
    ).toEqual([[1, composed]]);
  });

  it('does not report a half of a surrogate pair', () => {
    expect(searchBook([chapter('𠮷')], '\udc00')).toEqual([]);
  });
});

describe('searchBook query and limits', () => {
  const many = [chapter('a'.repeat(500))];

  it('returns nothing for an empty query, an empty book and a query longer than the text', () => {
    expect(searchBook(MIXED, '')).toEqual([]);
    expect(searchBook([], 'a')).toEqual([]);
    expect(searchBook([chapter('ab')], 'abc')).toEqual([]);
  });

  it('finds a one character query', () => {
    expect(searchBook([chapter('a')], 'a')).toHaveLength(1);
  });

  it('caps at 200 results by default', () => {
    expect(searchBook(many, 'a')).toHaveLength(200);
  });

  it.each([
    [1, 1],
    [3, 3],
    [2.9, 2],
    [500, 500],
    [Number.POSITIVE_INFINITY, 500],
  ])('maxResults %s gives %s results', (maxResults, count) => {
    expect(searchBook(many, 'a', { maxResults })).toHaveLength(count);
  });

  it.each([[0], [0.5], [-5], [Number.NaN], [Number.NEGATIVE_INFINITY]])(
    'throws RangeError for maxResults %s',
    (maxResults) => {
      expect(() => searchBook(many, 'a', { maxResults })).toThrow(
        new RangeError('searchBook: maxResults must be at least 1'),
      );
    },
  );

  it('stops at the cap across chapters', () => {
    const hits = searchBook([chapter('aa'), chapter('aa')], 'a', { maxResults: 3 });
    expect(hits.map((m) => m.chapterIndex)).toEqual([0, 0, 1]);
  });

  it('ignores unknown options', () => {
    expect(searchBook([chapter('ab')], 'a', { nope: true } as object)).toHaveLength(1);
  });
});

describe('searchBook on a large book', () => {
  it('searches a million characters', () => {
    const paragraph = `${'あいうえおかきくけこ'.repeat(9)}ターゲット`;
    const book = Array.from({ length: 100 }, () =>
      chapter(...Array.from({ length: 100 }, () => paragraph)),
    );
    const hits = searchBook(book, 'たーげっと', { maxResults: 10000 });
    expect(hits).toHaveLength(10000);
    expect(hits[0]).toMatchObject({
      chapterIndex: 0,
      paragraphIndex: 0,
      startIndex: 90,
      endIndex: 95,
    });
    expect(hits[9999]).toMatchObject({ chapterIndex: 99, paragraphIndex: 99 });
  });
});
