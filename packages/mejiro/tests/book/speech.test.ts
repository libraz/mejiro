import { describe, expect, it } from 'vitest';
import { buildSpeechSegments } from '../../src/book/speech.js';
import type { BookParagraph, ChapterSource } from '../../src/types.js';

function chapter(...paragraphs: (string | BookParagraph)[]): ChapterSource {
  return { paragraphs: paragraphs.map((p) => (typeof p === 'string' ? { text: p } : p)) };
}

function at(paragraphIndex: number, charIndex: number) {
  return { paragraphIndex, charIndex };
}

const texts = (c: ChapterSource, options?: Parameters<typeof buildSpeechSegments>[1]) =>
  buildSpeechSegments(c, options).map((s) => s.text);

describe('buildSpeechSegments sentence boundaries', () => {
  it('splits after 。！？!? and anchors each sentence', () => {
    expect(buildSpeechSegments(chapter('あい。うえ！おか？き!く?'))).toEqual([
      { text: 'あい。', start: at(0, 0), end: at(0, 3) },
      { text: 'うえ！', start: at(0, 3), end: at(0, 6) },
      { text: 'おか？', start: at(0, 6), end: at(0, 9) },
      { text: 'き!', start: at(0, 9), end: at(0, 11) },
      { text: 'く?', start: at(0, 11), end: at(0, 13) },
    ]);
  });

  it('keeps text without a terminator as one sentence', () => {
    expect(buildSpeechSegments(chapter('あいうえお'))).toEqual([
      { text: 'あいうえお', start: at(0, 0), end: at(0, 5) },
    ]);
  });

  it('ends a sentence at the paragraph end', () => {
    expect(texts(chapter('あい。うえ', 'おか'))).toEqual(['あい。', 'うえ', 'おか']);
  });

  it('returns nothing for no paragraphs, empty text and whitespace-only text', () => {
    expect(buildSpeechSegments(chapter())).toEqual([]);
    expect(buildSpeechSegments(chapter('', '　 \t'))).toEqual([]);
  });

  it('drops whitespace-only sentences and trims the surrounding whitespace', () => {
    expect(buildSpeechSegments(chapter('　あい。 　 。　うえ　'))).toEqual([
      { text: 'あい。', start: at(0, 1), end: at(0, 4) },
      { text: '。', start: at(0, 7), end: at(0, 8) },
      { text: 'うえ', start: at(0, 9), end: at(0, 11) },
    ]);
  });

  it('keeps consecutive terminators in one sentence', () => {
    expect(texts(chapter('え！？ほん。。。次'))).toEqual(['え！？', 'ほん。。。', '次']);
    expect(texts(chapter('なに?!うむ'))).toEqual(['なに?!', 'うむ']);
  });

  it('keeps closing brackets after a terminator with the sentence', () => {
    expect(texts(chapter('「行く。」と言った。'))).toEqual(['「行く。」', 'と言った。']);
    expect(texts(chapter('（本当？）『まさか！』〈ええ。〉《はい。》次'))).toEqual([
      '（本当？）',
      '『まさか！』',
      '〈ええ。〉',
      '《はい。》',
      '次',
    ]);
    expect(texts(chapter('「だめ！？」」次'))).toEqual(['「だめ！？」」', '次']);
  });

  it('does not treat a closing bracket without a terminator as a boundary', () => {
    expect(texts(chapter('「行く」と言った'))).toEqual(['「行く」と言った']);
  });

  it('counts code points, so non-BMP characters take one position', () => {
    expect(buildSpeechSegments(chapter('𠮷野家。𩸽'))).toEqual([
      { text: '𠮷野家。', start: at(0, 0), end: at(0, 4) },
      { text: '𩸽', start: at(0, 4), end: at(0, 5) },
    ]);
  });

  it('anchors on NFC text', () => {
    // か + combining dakuten composes to が (one code point).
    expect(buildSpeechSegments(chapter('が。き'))[0]).toEqual({
      text: 'が。',
      start: at(0, 0),
      end: at(0, 2),
    });
  });
});

describe('buildSpeechSegments ruby', () => {
  const ruby = (startIndex: number, endIndex: number, rubyText: string) =>
    ({ type: 'ruby', startIndex, endIndex, rubyText }) as const;
  const withRuby = chapter({
    text: '東京へ行く。魔法使い。',
    inlineAnnotations: [ruby(0, 2, 'とうきょう'), ruby(6, 10, 'まほうつかい')],
  });

  it('replaces the base text with the reading while keeping original anchors', () => {
    expect(buildSpeechSegments(withRuby)).toEqual([
      { text: 'とうきょうへ行く。', start: at(0, 0), end: at(0, 6) },
      { text: 'まほうつかい。', start: at(0, 6), end: at(0, 11) },
    ]);
  });

  it('keeps the base text when useRubyReading is false', () => {
    expect(texts(withRuby, { useRubyReading: false })).toEqual(['東京へ行く。', '魔法使い。']);
  });

  it('reads the base text when useRubyReading is explicitly true or omitted equivalently', () => {
    expect(texts(withRuby, { useRubyReading: true })).toEqual(texts(withRuby));
  });

  it('ignores other annotation types and invalid ranges', () => {
    const c = chapter({
      text: 'あいう。',
      inlineAnnotations: [
        { type: 'emphasis', startIndex: 0, endIndex: 2 },
        ruby(2, 2, 'x'),
        ruby(3, 99, 'y'),
        ruby(-1, 1, 'z'),
      ],
    });
    expect(texts(c)).toEqual(['あいう。']);
  });

  it('does not split inside a ruby base', () => {
    const c = chapter({ text: 'あ！い。う', inlineAnnotations: [ruby(0, 3, 'よみ')] });
    expect(buildSpeechSegments(c)).toEqual([
      { text: 'よみ。', start: at(0, 0), end: at(0, 4) },
      { text: 'う', start: at(0, 4), end: at(0, 5) },
    ]);
  });

  it('uses non-BMP code point indices for annotations', () => {
    const c = chapter({ text: '𠮷野。', inlineAnnotations: [ruby(0, 2, 'よしの')] });
    expect(texts(c)).toEqual(['よしの。']);
  });
});

describe('buildSpeechSegments from', () => {
  const c = chapter('あい。うえ。', '', 'おか。き');

  it('starts at the sentence containing the position', () => {
    expect(texts(c, { from: at(0, 4) })).toEqual(['うえ。', 'おか。', 'き']);
    expect(texts(c, { from: at(0, 3) })).toEqual(['うえ。', 'おか。', 'き']);
    expect(texts(c, { from: at(0, 2) })).toEqual(['あい。', 'うえ。', 'おか。', 'き']);
  });

  it('moves on to the next sentence from a paragraph end or an empty paragraph', () => {
    expect(texts(c, { from: at(0, 6) })).toEqual(['おか。', 'き']);
    expect(texts(c, { from: at(1, 0) })).toEqual(['おか。', 'き']);
  });

  it('rounds a position before the chapter start to the start', () => {
    expect(texts(c, { from: at(-3, 5) })).toEqual(texts(c));
    expect(texts(c, { from: at(0, -9) })).toEqual(texts(c));
    expect(texts(c, { from: at(0, Number.NaN) })).toEqual(texts(c));
  });

  it('rounds a char past the paragraph end to that paragraph end', () => {
    expect(texts(c, { from: at(0, 99) })).toEqual(['おか。', 'き']);
  });

  it('returns nothing past the end of the chapter', () => {
    expect(buildSpeechSegments(c, { from: at(3, 0) })).toEqual([]);
    expect(buildSpeechSegments(c, { from: at(2, 99) })).toEqual([]);
    expect(buildSpeechSegments(c, { from: at(99, 0) })).toEqual([]);
  });

  it('works with a position inside a ruby base', () => {
    const r = chapter({
      text: '東京へ。',
      inlineAnnotations: [{ type: 'ruby', startIndex: 0, endIndex: 2, rubyText: 'とうきょう' }],
    });
    expect(texts(r, { from: at(0, 1) })).toEqual(['とうきょうへ。']);
  });
});

describe('buildSpeechSegments with non-NFC text', () => {
  it('applies ruby ranges of the source text to the normalised characters', () => {
    // か + U+3099 composes to が, so 漢字 is 4..6 in the source and 3..5 once normalised.
    const source = 'があ。漢字です。';
    const ruby = { type: 'ruby' as const, startIndex: 4, endIndex: 6, rubyText: 'かんじ' };
    const result = buildSpeechSegments(chapter({ text: source, inlineAnnotations: [ruby] }));
    expect(result.map((s) => s.text)).toEqual(['があ。', 'かんじです。']);
    expect(result[1].start).toEqual(at(0, 3));
    expect(result[1].end).toEqual(at(0, 8));
  });
});
