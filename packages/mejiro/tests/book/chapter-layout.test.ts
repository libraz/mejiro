import { describe, expect, it } from 'vitest';
import {
  type CachedParagraph,
  type ChapterLayout,
  chapterLayoutChannel,
  createChapterLayout,
} from '../../src/book/chapter-layout.js';
import type { ParagraphKind } from '../../src/book/types.js';
import { MejiroError } from '../../src/errors.js';
import { computeBreaks } from '../../src/layout.js';
import { getLineRanges } from '../../src/paginate.js';
import type { RenderEntry } from '../../src/render/types.js';
import type { RubyAnnotation } from '../../src/ruby.js';
import type { InlineAnnotation, InlineRubyAnnotation } from '../../src/types.js';
import { toCodepoints, uniformAdvances } from '../helpers.js';

function chars(text: string): string[] {
  return [...text];
}

function makeLayout(cached: CachedParagraph[], entries: RenderEntry[]): ChapterLayout {
  return createChapterLayout(
    cached,
    entries,
    {
      fontSize: 10,
      lineSpacing: 1,
      headingScale: 1.4,
      fontFamily: 'serif',
      kinsoku: 'strict',
      enableHanging: true,
    },
    { pageWidth: 100, lineWidth: 100, paddingX: 0, paddingY: 0 },
  );
}

/** Asserts `search` throws the unsafe-pattern error. */
function expectRegexUnsafe(search: () => unknown): void {
  let thrown: unknown;
  try {
    search();
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(MejiroError);
  expect(thrown).toMatchObject({ code: 'regex-unsafe' });
}

function computedBreakPoints(charCount: number): Uint32Array {
  return computeBreaks({
    text: toCodepoints('あ'.repeat(charCount)),
    advances: uniformAdvances(charCount, 10),
    lineWidth: 100,
  }).breakPoints;
}

describe('ChapterLayout', () => {
  it('re-breaks when applyConfig changes only the break cost', () => {
    const text = 'あ'.repeat(25);
    // A heavy penalty after the 10th character: the default weights move the
    // break one character earlier, a stiff shortfall weight keeps it.
    const penalties = new Uint8Array(25);
    penalties[9] = 4;
    const params = {
      text: toCodepoints(text),
      advances: uniformAdvances(25, 10),
      lineWidth: 100,
      breakPenalties: penalties,
    };
    const stiff = { shortfallWeight: 10 };
    const cached: CachedParagraph[] = [
      {
        text: params.text,
        advances: params.advances,
        chars: chars(text),
        inlineAnnotations: [],
        hintBreakPenalties: penalties,
      },
    ];
    const entries: RenderEntry[] = [
      {
        chars: chars(text),
        breakPoints: computeBreaks({ ...params, breakCost: stiff }).breakPoints,
        inlineAnnotations: [],
      },
    ];
    const config = {
      fontSize: 10,
      lineSpacing: 1,
      headingScale: 1.4,
      fontFamily: 'serif',
      kinsoku: 'strict' as const,
      enableHanging: true,
    };
    const layout = createChapterLayout(
      cached,
      entries,
      { ...config, breakCost: stiff },
      {
        pageWidth: 100,
        lineWidth: 100,
        paddingX: 0,
        paddingY: 0,
      },
    );
    expect(layout.snapshot().paragraphs[0].breakPoints[0]).toBe(9);

    chapterLayoutChannel(layout).applyConfig(config);

    expect(layout.snapshot().paragraphs[0].breakPoints).toEqual(
      Array.from(computeBreaks(params).breakPoints),
    );
    expect(layout.snapshot().paragraphs[0].breakPoints[0]).toBe(8);
  });

  it('preserves ruby-aware breaks after resize reflow', () => {
    const text = '漢あいうえ';
    const rubyText = toCodepoints('かんかん');
    const layoutRubyAnnotations: RubyAnnotation[] = [
      {
        startIndex: 0,
        endIndex: 1,
        rubyText,
        rubyAdvances: uniformAdvances(rubyText.length, 10),
        rubyType: 'mono',
      },
    ];
    const cached: CachedParagraph[] = [
      {
        text: toCodepoints(text),
        advances: uniformAdvances([...text].length, 16),
        chars: chars(text),
        inlineAnnotations: [
          { type: 'ruby', startIndex: 0, endIndex: 1, rubyText: 'かんかん', rubyType: 'mono' },
        ],
        layoutRubyAnnotations,
      },
    ];
    const entries: RenderEntry[] = [
      {
        chars: chars(text),
        breakPoints: new Uint32Array(0),
        inlineAnnotations: cached[0].inlineAnnotations,
      },
    ];

    const layout = makeLayout(cached, entries);
    layout.resize({ lineWidth: 80 });

    expect(layout.getPage(0).lines.length).toBeGreaterThan(1);
  });

  describe('resize', () => {
    function makeResizableLayout(): ChapterLayout {
      const text = 'あ'.repeat(100);
      const codepoints = toCodepoints(text);
      const cached: CachedParagraph[] = [
        {
          text: codepoints,
          advances: uniformAdvances(codepoints.length, 10),
          chars: chars(text),
          inlineAnnotations: [],
        },
      ];
      const entries: RenderEntry[] = [
        { chars: chars(text), breakPoints: computedBreakPoints(100), inlineAnnotations: [] },
      ];
      return makeLayout(cached, entries);
    }

    it('rejects a collapsed line width without changing any state', () => {
      const layout = makeResizableLayout();
      const before = layout.getPage(0);
      const pageCountBefore = layout.pageCount;

      expect(() => layout.resize({ lineWidth: 0 })).toThrow(RangeError);

      const after = layout.getPage(0);
      expect(after.slots).toEqual(before.slots);
      expect(after.lines).toEqual(before.lines);
      expect(layout.pageCount).toBe(pageCountBefore);
    });

    it('keeps geometry and breaks in step after a rejected resize', () => {
      const layout = makeResizableLayout();
      const before = layout.getPage(0);

      expect(() => layout.resize({ lineWidth: Number.NaN })).toThrow(RangeError);
      expect(() => layout.resize({ lineWidth: -50 })).toThrow(RangeError);
      expect(() => layout.resize({ pageWidth: Number.POSITIVE_INFINITY })).toThrow(RangeError);

      // A later cache drop must not resurrect a poisoned geometry.
      layout.setImages(0, []);
      expect(layout.getPage(0).slots).toEqual(before.slots);

      // The layout still accepts a valid resize afterwards.
      layout.resize({ lineWidth: 50 });
      expect(layout.getPage(0).slots.every((slot) => slot.height <= 50)).toBe(true);
    });
  });

  it('locates an in-chapter anchor in normal mode', () => {
    // 100 chars at 10px each, lineWidth=100 → 10 chars per line.
    // pageWidth=100, line pitch=10 → 10 lines per page.
    const text = 'あ'.repeat(100);
    const codepoints = toCodepoints(text);
    const cached: CachedParagraph[] = [
      {
        text: codepoints,
        advances: uniformAdvances(codepoints.length, 10),
        chars: chars(text),
        inlineAnnotations: [],
      },
    ];
    const breakPoints = computedBreakPoints(100);
    const entries: RenderEntry[] = [{ chars: chars(text), breakPoints, inlineAnnotations: [] }];
    const layout = makeLayout(cached, entries);

    // Char 0 → first line, first page (right side of first spread).
    expect(layout.locateAnchor({ paragraphIndex: 0, charIndex: 0 })).toEqual({
      spreadIndex: 0,
      pageIndex: 0,
      lineIndex: 0,
      side: 'right',
    });

    // Char 25 (within line 2) → still on first page (10 lines per page).
    const at25 = layout.locateAnchor({ paragraphIndex: 0, charIndex: 25 });
    expect(at25?.lineIndex).toBe(2);
    expect(at25?.side).toBe('right');

    // Line-end anchors stay on the line they end; the next character moves to
    // the following line.
    expect(layout.locateAnchor({ paragraphIndex: 0, charIndex: 9 })?.lineIndex).toBe(0);
    expect(layout.locateAnchor({ paragraphIndex: 0, charIndex: 10 })?.lineIndex).toBe(1);

    // Char index out of range → null.
    expect(layout.locateAnchor({ paragraphIndex: 0, charIndex: -1 })).toBeNull();
    expect(layout.locateAnchor({ paragraphIndex: 5, charIndex: 0 })).toBeNull();
  });

  it('rejects anchors that are not non-negative safe integers', () => {
    const text = 'あ'.repeat(100);
    const codepoints = toCodepoints(text);
    const cached: CachedParagraph[] = [
      {
        text: codepoints,
        advances: uniformAdvances(codepoints.length, 10),
        chars: chars(text),
        inlineAnnotations: [],
      },
    ];
    const entries: RenderEntry[] = [
      { chars: chars(text), breakPoints: computedBreakPoints(100), inlineAnnotations: [] },
    ];
    const layout = makeLayout(cached, entries);

    const rejected = [Number.NaN, Number.POSITIVE_INFINITY, -1, 0.5, Number.MAX_SAFE_INTEGER + 1];
    for (const value of rejected) {
      expect(layout.locateAnchor({ paragraphIndex: value, charIndex: 0 })).toBeNull();
      expect(layout.locateAnchor({ paragraphIndex: 0, charIndex: value })).toBeNull();
      expect(layout.coordOfAnchor({ paragraphIndex: value, charIndex: 0 })).toBeNull();
      expect(layout.coordOfAnchor({ paragraphIndex: 0, charIndex: value })).toBeNull();
    }

    // A valid anchor still resolves after the rejected ones.
    expect(layout.locateAnchor({ paragraphIndex: 0, charIndex: 0 })).not.toBeNull();
  });

  it('round-trips anchorAt ↔ locateAnchor for spread starts', () => {
    const text = 'あ'.repeat(60);
    const codepoints = toCodepoints(text);
    const cached: CachedParagraph[] = [
      {
        text: codepoints,
        advances: uniformAdvances(codepoints.length, 10),
        chars: chars(text),
        inlineAnnotations: [],
      },
    ];
    const breakPoints = computedBreakPoints(60);
    const entries: RenderEntry[] = [{ chars: chars(text), breakPoints, inlineAnnotations: [] }];
    const layout = makeLayout(cached, entries);

    const anchor = layout.anchorAt(0, { side: 'right' });
    expect(anchor).toEqual({ paragraphIndex: 0, charIndex: 0 });
    if (!anchor) throw new Error('anchorAt returned null');

    const located = layout.locateAnchor(anchor);
    expect(located?.spreadIndex).toBe(0);
    expect(located?.side).toBe('right');
  });

  it('does not count an empty trailing left page in exclusion mode', () => {
    const text = 'あ'.repeat(50);
    const codepoints = toCodepoints(text);
    const cached: CachedParagraph[] = [
      {
        text: codepoints,
        advances: uniformAdvances(codepoints.length, 10),
        chars: chars(text),
        inlineAnnotations: [],
      },
    ];
    const breakPoints = computedBreakPoints(50);
    const entries: RenderEntry[] = [{ chars: chars(text), breakPoints, inlineAnnotations: [] }];
    const layout = makeLayout(cached, entries);

    layout.setImages(0, [{ x: 20, y: 10, width: 20, height: 20, margin: 0 }]);

    expect(layout.pageCount).toBe(1);
    expect(layout.getSpread(0).pageCount).toBe(1);
  });

  describe('coord ↔ anchor', () => {
    function makeStaticLayout(text: string, breakPoints: Uint32Array): ChapterLayout {
      const codepoints = toCodepoints(text);
      const cached: CachedParagraph[] = [
        {
          text: codepoints,
          advances: uniformAdvances(codepoints.length, 10),
          chars: chars(text),
          inlineAnnotations: [],
        },
      ];
      const entries: RenderEntry[] = [{ chars: chars(text), breakPoints, inlineAnnotations: [] }];
      return makeLayout(cached, entries);
    }

    it('returns rect at the start of the first column on the right page', () => {
      // 100 chars at 10px each, lineWidth=100 → 10 chars per line, 10 lines per page.
      const layout = makeStaticLayout('あ'.repeat(100), computedBreakPoints(100));
      const rect = layout.coordOfAnchor({ paragraphIndex: 0, charIndex: 0 });
      expect(rect).not.toBeNull();
      if (!rect) throw new Error('rect is null');
      expect(rect.side).toBe('right');
      expect(rect.spreadIndex).toBe(0);
      expect(rect.pageIndex).toBe(0);
      // Rightmost column: right edge at contentWidth (100), left at 90, width = 10 (linePitch).
      expect(rect.x).toBe(90);
      expect(rect.y).toBe(0);
      expect(rect.width).toBe(10);
      expect(rect.height).toBe(10);
    });

    it('returns rect on the left page in negative x range', () => {
      const layout = makeStaticLayout('あ'.repeat(150), computedBreakPoints(150));
      // Char 100 is at the start of line 10. Lines 0..9 fit on page 0; line 10 starts page 1 (left page of spread 0).
      const rect = layout.coordOfAnchor({ paragraphIndex: 0, charIndex: 100 });
      expect(rect).not.toBeNull();
      if (!rect) throw new Error('rect is null');
      expect(rect.side).toBe('left');
      expect(rect.pageIndex).toBe(1);
      // Left page rightmost column: right edge at x = 0, left at x = -10.
      expect(rect.x).toBe(-10);
    });

    it('round-trips coordOfAnchor → anchorAtCoord at a column center', () => {
      const layout = makeStaticLayout('あ'.repeat(100), computedBreakPoints(100));
      const original = { paragraphIndex: 0, charIndex: 25 };
      const rect = layout.coordOfAnchor(original);
      expect(rect).not.toBeNull();
      if (!rect) throw new Error('rect is null');
      const cx = rect.x + rect.width / 2;
      const cy = rect.y + rect.height / 2;
      const back = layout.anchorAtCoord(rect.spreadIndex, { x: cx, y: cy });
      expect(back).toEqual(original);
    });

    it('returns null when the coordinate is outside every column', () => {
      const layout = makeStaticLayout('あ'.repeat(30), computedBreakPoints(30));
      expect(layout.anchorAtCoord(0, { x: 1000, y: 1000 })).toBeNull();
    });
  });

  describe('selectionRects', () => {
    function makeStaticLayout(text: string, breakPoints: Uint32Array): ChapterLayout {
      const codepoints = toCodepoints(text);
      const cached: CachedParagraph[] = [
        {
          text: codepoints,
          advances: uniformAdvances(codepoints.length, 10),
          chars: chars(text),
          inlineAnnotations: [],
        },
      ];
      const entries: RenderEntry[] = [{ chars: chars(text), breakPoints, inlineAnnotations: [] }];
      return makeLayout(cached, entries);
    }

    it('returns one rect when the range stays within a single line', () => {
      const layout = makeStaticLayout('あ'.repeat(30), computedBreakPoints(30));
      const rects = layout.selectionRects({
        start: { paragraphIndex: 0, charIndex: 2 },
        end: { paragraphIndex: 0, charIndex: 7 },
      });
      expect(rects).toHaveLength(1);
      const [r] = rects;
      expect(r.height).toBe(50);
      expect(r.width).toBe(10);
    });

    it('returns multiple rects across line boundaries', () => {
      const layout = makeStaticLayout('あ'.repeat(30), computedBreakPoints(30));
      const rects = layout.selectionRects({
        start: { paragraphIndex: 0, charIndex: 5 },
        end: { paragraphIndex: 0, charIndex: 25 },
      });
      expect(rects.length).toBeGreaterThanOrEqual(3);
      // Different columns → different x.
      const xs = new Set(rects.map((r) => r.x));
      expect(xs.size).toBeGreaterThanOrEqual(3);
    });

    it('normalizes reversed ranges', () => {
      const layout = makeStaticLayout('あ'.repeat(20), computedBreakPoints(20));
      const forward = layout.selectionRects({
        start: { paragraphIndex: 0, charIndex: 2 },
        end: { paragraphIndex: 0, charIndex: 8 },
      });
      const reversed = layout.selectionRects({
        start: { paragraphIndex: 0, charIndex: 8 },
        end: { paragraphIndex: 0, charIndex: 2 },
      });
      expect(reversed).toEqual(forward);
    });

    it('returns an empty array for an empty range', () => {
      const layout = makeStaticLayout('あ'.repeat(10), new Uint32Array(0));
      const rects = layout.selectionRects({
        start: { paragraphIndex: 0, charIndex: 5 },
        end: { paragraphIndex: 0, charIndex: 5 },
      });
      expect(rects).toEqual([]);
    });
  });

  describe('ruby-aware anchor geometry', () => {
    // 'あ漢字あ…' with 6 ruby characters over '漢字': ruby width 60 against a
    // base width of 20, so the two base characters carry the widened advance.
    const TEXT = `あ漢字${'あ'.repeat(17)}`;

    function makeRubyLayout(withRuby: boolean): ChapterLayout {
      const codepoints = toCodepoints(TEXT);
      const advances = uniformAdvances(codepoints.length, 10);
      const rubyText = toCodepoints('かんじかんじ');
      const layoutRubyAnnotations: RubyAnnotation[] = [
        {
          startIndex: 1,
          endIndex: 3,
          rubyText,
          rubyAdvances: uniformAdvances(rubyText.length, 10),
          rubyType: 'group',
        },
      ];
      const cached: CachedParagraph[] = [
        {
          text: codepoints,
          advances,
          chars: chars(TEXT),
          inlineAnnotations: withRuby
            ? [
                {
                  type: 'ruby',
                  startIndex: 1,
                  endIndex: 3,
                  rubyText: 'かんじかんじ',
                  rubyType: 'group',
                },
              ]
            : [],
          ...(withRuby ? { layoutRubyAnnotations } : {}),
        },
      ];
      const breakPoints = computeBreaks({
        text: codepoints,
        advances,
        lineWidth: 100,
        ...(withRuby ? { rubyAnnotations: layoutRubyAnnotations } : {}),
      }).breakPoints;
      const entries: RenderEntry[] = [
        { chars: chars(TEXT), breakPoints, inlineAnnotations: cached[0].inlineAnnotations },
      ];
      return makeLayout(cached, entries);
    }

    it('sizes selection rectangles from the ruby-widened advances', () => {
      const plainRects = makeRubyLayout(false).selectionRects({
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 4 },
      });
      const rubyRects = makeRubyLayout(true).selectionRects({
        start: { paragraphIndex: 0, charIndex: 0 },
        end: { paragraphIndex: 0, charIndex: 4 },
      });

      expect(plainRects).toHaveLength(1);
      expect(rubyRects).toHaveLength(1);
      expect(plainRects[0].height).toBeCloseTo(40, 5);
      // 10 + 30 + 30 + 10: the annotated characters carry the whole 60px of
      // ruby, since a neighbouring character never lends width to ruby.
      expect(rubyRects[0].height).toBeCloseTo(80, 5);
      expect(rubyRects[0].height).not.toBeCloseTo(plainRects[0].height, 5);
    });

    it('places a character rectangle where the ruby-aware breaks put it', () => {
      const layout = makeRubyLayout(true);
      const rect = layout.coordOfAnchor({ paragraphIndex: 0, charIndex: 3 });
      if (!rect) throw new Error('rect is null');

      expect(rect.y).toBeCloseTo(70, 5);
      expect(rect.height).toBeCloseTo(10, 5);
    });

    it('round-trips anchor → coord → anchor with ruby present', () => {
      const layout = makeRubyLayout(true);
      for (const charIndex of [0, 1, 2, 3, 5]) {
        const original = { paragraphIndex: 0, charIndex };
        const rect = layout.coordOfAnchor(original);
        if (!rect) throw new Error(`rect is null for char ${charIndex}`);
        const back = layout.anchorAtCoord(rect.spreadIndex, {
          x: rect.x + rect.width / 2,
          y: rect.y + rect.height / 2,
        });
        expect(back).toEqual(original);
      }
    });

    it('hit-tests taps against the ruby-widened advances', () => {
      const layout = makeRubyLayout(true);
      // 40px down the first column is inside the second annotated character,
      // which spans 40..70; the raw advances would report char 4 instead.
      expect(layout.anchorAtCoord(0, { x: 95, y: 40 })).toEqual({
        paragraphIndex: 0,
        charIndex: 2,
      });
    });
  });

  describe('findText', () => {
    function setup(textParts: string[]): ChapterLayout {
      const cached: CachedParagraph[] = textParts.map((text) => ({
        text: toCodepoints(text),
        advances: uniformAdvances([...text].length, 10),
        chars: chars(text),
        inlineAnnotations: [],
      }));
      const entries: RenderEntry[] = textParts.map((text) => ({
        chars: chars(text),
        breakPoints: new Uint32Array(0),
        inlineAnnotations: [],
      }));
      return makeLayout(cached, entries);
    }

    it('returns an empty array for an empty query', () => {
      const layout = setup(['あいうえお']);
      expect(layout.findText('')).toEqual([]);
    });

    it('finds literal substring matches with codepoint offsets and locations', () => {
      const layout = setup(['吾輩は猫である。名前はまだ無い。']);
      const matches = layout.findText('猫');
      expect(matches).toHaveLength(1);
      const [m] = matches;
      expect(m.paragraphIndex).toBe(0);
      expect(m.startIndex).toBe(3);
      expect(m.endIndex).toBe(4);
      expect(m.match).toBe('猫');
      expect(m.spreadIndex).toBe(0);
      expect(m.side).toBe('right');
    });

    it('reports codepoint offsets for supplementary-plane text', () => {
      // 𠮷 and 🐈 are each one codepoint but two UTF-16 code units, so a
      // UTF-16 offset would put 猫 at 5 instead of 3.
      const layout = setup(['𠮷野🐈猫です']);
      const [match] = layout.findText('猫');

      expect(match.paragraphIndex).toBe(0);
      expect(match.startIndex).toBe(3);
      expect(match.endIndex).toBe(4);
      expect(match.match).toBe('猫');
    });

    it('keeps a supplementary-plane match whole', () => {
      const layout = setup(['あ𠮷い']);
      const [match] = layout.findText('𠮷');

      expect(match.startIndex).toBe(1);
      expect(match.endIndex).toBe(2);
      expect(match.match).toBe('𠮷');
    });

    it('reports codepoint offsets for supplementary-plane regex matches', () => {
      const layout = setup(['𠮷野🐈第12章']);
      const [match] = layout.findText(/\d+/u);

      expect(match.startIndex).toBe(4);
      expect(match.endIndex).toBe(6);
      expect(match.match).toBe('12');
    });

    it('finds multiple matches across paragraphs in document order', () => {
      const layout = setup(['abc abc', 'xyz', 'abc']);
      const matches = layout.findText('abc');
      expect(matches.map((m) => [m.paragraphIndex, m.startIndex])).toEqual([
        [0, 0],
        [0, 4],
        [2, 0],
      ]);
    });

    it('is case-insensitive by default and respects caseSensitive: true', () => {
      const layout = setup(['Hello hello HELLO']);
      expect(layout.findText('hello').map((m) => m.startIndex)).toEqual([0, 6, 12]);
      expect(layout.findText('hello', { caseSensitive: true }).map((m) => m.startIndex)).toEqual([
        6,
      ]);
    });

    it('supports RegExp queries', () => {
      const layout = setup(['第1章: あ\n第10章: い']);
      const matches = layout.findText(/第\d+章/u);
      expect(matches.map((m) => m.match)).toEqual(['第1章', '第10章']);
    });

    it('uses Unicode regex semantics for regex queries', () => {
      const layout = setup(['ABC 漢字 123']);
      const matches = layout.findText(/\p{Script=Han}+/u);

      expect(matches.map((m) => [m.match, m.startIndex, m.endIndex])).toEqual([['漢字', 4, 6]]);
    });

    it('rejects regex patterns with quantified complex groups', () => {
      const layout = setup(['aaaaaaaaaaaaaaaa!']);

      expectRegexUnsafe(() => layout.findText(/(a+)+$/u));
      expectRegexUnsafe(() => layout.findText(/(a|aa)+$/u));
    });

    it('rejects regex patterns with several quantifiers in one concatenation', () => {
      const layout = setup(['a'.repeat(60)]);

      expectRegexUnsafe(() => layout.findText(/a*a*a*a*a*a*a*b/u));
      // Splitting the quantifiers across groups does not help: an unquantified
      // group is spliced into the enclosing concatenation.
      expectRegexUnsafe(() => layout.findText(/(a*)(a*)b/u));
      // An optional term between the quantifiers does not anchor them either.
      expectRegexUnsafe(() => layout.findText(/a*b?a*c/u));
    });

    it('accepts quantifiers separated by a term that always consumes input', () => {
      const layout = setup(['2026年8月に刊行']);

      expect(layout.findText(/\d+年\d+月/u).map((m) => m.match)).toEqual(['2026年8月']);
    });

    it('refuses a long adversarial pattern instead of running it', () => {
      const layout = setup(['a'.repeat(60)]);
      const pattern = `${'a*'.repeat(30)}b`;
      expect(pattern.length).toBeGreaterThanOrEqual(60);

      const started = Date.now();
      expectRegexUnsafe(() => layout.findText(new RegExp(pattern, 'u')));
      expect(Date.now() - started).toBeLessThan(5000);
    });

    it('keeps accepting patterns with a single quantified term', () => {
      const layout = setup(['第1章: 漢字', '第10章: あ']);

      expect(layout.findText(/第\d+章/u).map((m) => m.match)).toEqual(['第1章', '第10章']);
      expect(layout.findText(/\p{Script=Han}+/u).map((m) => m.match)).toEqual([
        '第',
        '章',
        '漢字',
        '第',
        '章',
      ]);
      // A lazy quantifier is one term, and alternatives are counted separately.
      expect(() => layout.findText(/漢.*?字/u)).not.toThrow();
      expect(() => layout.findText(/あ*|い*/u)).not.toThrow();
    });

    it('accepts a RegExp query and takes the regex path', () => {
      const layout = setup(['第1章: あ\n第10章: い']);

      const matches = layout.findText(/第\d+章/g);
      expect(matches.map((m) => m.match)).toEqual(['第1章', '第10章']);
    });

    it('keeps the case flag of a RegExp whatever caseSensitive says', () => {
      const layout = setup(['Hello hello HELLO']);

      expect(layout.findText(/hello/).map((m) => m.startIndex)).toEqual([6]);
      expect(layout.findText(/hello/i).map((m) => m.startIndex)).toEqual([0, 6, 12]);
      expect(layout.findText(/hello/i, { caseSensitive: true }).map((m) => m.startIndex)).toEqual([
        0, 6, 12,
      ]);
      expect(layout.findText(/hello/, { caseSensitive: false }).map((m) => m.startIndex)).toEqual([
        6,
      ]);
    });

    it('applies the regex safety guard to RegExp queries too', () => {
      const layout = setup(['aaaaaaaaaaaaaaaa!']);
      expectRegexUnsafe(() => layout.findText(/(a+)+$/));
    });

    it('returns an empty array for a RegExp that matches nothing', () => {
      const layout = setup(['あいうえお']);
      expect(layout.findText(/(?:)/)).toEqual([]);
      expect(layout.findText(/かきくけこ/)).toEqual([]);
    });

    it('escapes regex metacharacters in literal mode', () => {
      const layout = setup(['a.b a.b a+b']);
      // '.' must match literally, not "any char".
      const matches = layout.findText('a.b');
      expect(matches.map((m) => m.startIndex)).toEqual([0, 4]);
    });

    it('caps results when maxResults is set', () => {
      const layout = setup(['aa aa aa aa aa']);
      const matches = layout.findText('aa', { maxResults: 2 });
      expect(matches).toHaveLength(2);
      expect(matches.map((m) => m.startIndex)).toEqual([0, 3]);
    });

    it('never returns more matches than maxResults, and rejects a cap below 1', () => {
      const layout = setup(['aa aa aa aa aa']);
      expect(() => layout.findText('aa', { maxResults: 0 })).toThrow(RangeError);
      expect(() => layout.findText(/aa/, { maxResults: 0.5 })).toThrow(RangeError);
      expect(layout.findText('aa', { maxResults: 1.5 })).toHaveLength(1);
      expect(layout.findText('aa')).toHaveLength(5);
      expect(() => layout.findText('aa', { maxResults: -1 })).toThrow(RangeError);
      expect(() => layout.findText('aa', { maxResults: Number.NaN })).toThrow(RangeError);
    });

    it('matches a decomposed literal query against the NFC layout text', () => {
      const layout = setup(['かがみとがか']);
      const decomposed = 'か\u3099';
      expect(decomposed).not.toBe('が');

      const matches = layout.findText(decomposed);
      expect(matches.map((m) => [m.startIndex, m.endIndex, m.match])).toEqual([
        [1, 2, 'が'],
        [4, 5, 'が'],
      ]);
      // A pattern is not normalized: its meaning could change.
      expect(layout.findText(new RegExp(decomposed, 'u'))).toEqual([]);
    });

    it('keeps a compatibility ideograph in a literal query as the layout keeps it', () => {
      // U+FA11 is kept as written in layout text; plain NFC would map it to U+5D0E.
      const layout = setup(['\uFA11と\u5D0E']);
      expect(layout.findText('\uFA11').map((m) => m.startIndex)).toEqual([0]);
      expect(layout.findText('\u5D0E').map((m) => m.startIndex)).toEqual([2]);
    });
  });

  describe('image exclusion that blocks a whole column', () => {
    // 400px page, 40px padding → 320px content; fontSize 16 × lineSpacing 1.9
    // → 30.4px pitch → 10 columns per page.
    function makeBlockedLayout(): ChapterLayout {
      const body = 'あ'.repeat(1000);
      const cached: CachedParagraph[] = [
        {
          text: toCodepoints(body),
          advances: uniformAdvances([...body].length, 16),
          chars: chars(body),
          inlineAnnotations: [],
        },
      ];
      const entries: RenderEntry[] = [
        { chars: chars(body), breakPoints: new Uint32Array(0), inlineAnnotations: [] },
      ];
      return createChapterLayout(
        cached,
        entries,
        {
          fontSize: 16,
          lineSpacing: 1.9,
          headingScale: 1.4,
          fontFamily: 'serif',
          kinsoku: 'strict',
          enableHanging: true,
        },
        { pageWidth: 400, lineWidth: 600, paddingX: 40, paddingY: 40 },
      );
    }

    it('reports an image that takes a full column as affecting the page', () => {
      const layout = makeBlockedLayout();
      // Covers the rightmost column over the full line width: every surviving
      // slot keeps its full height, so only the missing column reveals it.
      layout.setImages(0, [{ x: 330, y: 40, width: 30, height: 600 }]);

      const spread = layout.getSpread(0);
      expect(layout.hasImages).toBe(true);
      expect(spread.right.hasImages).toBe(true);
      expect(spread.right.slots).toHaveLength(9);
      expect(spread.right.slots[0].xPos).toBeCloseTo(30.4, 5);
      // No text is placed in the column the image occupies.
      expect(spread.right.slots.every((s) => s.xPos > 0.5)).toBe(true);
    });

    it('moves the text on when an image blocks an entire spread', () => {
      const layout = makeBlockedLayout();
      // Wide enough to cover both pages of the spread over the full line width.
      layout.setImages(0, [{ x: -400, y: 40, width: 800, height: 600 }]);

      const first = layout.getSpread(0);
      expect(first.right.hasImages).toBe(true);
      expect(first.right.lines).toEqual([]);
      expect(first.left.lines).toEqual([]);
      // The blocked spread must not swallow the chapter: text resumes later.
      expect(layout.getSpread(1).right.lines.length).toBeGreaterThan(0);
    }, 5000);

    it('returns no anchor for a side an image blocks entirely', () => {
      const layout = makeBlockedLayout();
      layout.setImages(0, [{ x: -400, y: 40, width: 800, height: 600 }]);

      expect(layout.anchorAt(0, { side: 'right' })).toBeNull();
      expect(layout.anchorAt(0, { side: 'left' })).toBeNull();
    }, 5000);

    it('anchors a page beside a fully blocked page on that page', () => {
      const layout = makeBlockedLayout();
      // Covers the whole right page, so only the left page holds text.
      layout.setImages(0, [{ x: 0, y: 40, width: 400, height: 600 }]);

      expect(layout.getSpread(0).right.lines).toEqual([]);
      expect(layout.anchorAt(0, { side: 'right' })).toBeNull();
      const left = layout.anchorAt(0, { side: 'left' });
      if (!left) throw new Error('left page has text but no anchor');
      expect(layout.locateAnchor(left)).toMatchObject({ spreadIndex: 0, side: 'left' });
    }, 5000);

    it('keeps page and chapter image state in step across updates', () => {
      const layout = makeBlockedLayout();
      expect(layout.hasImages).toBe(false);
      expect(layout.getSpread(0).right.hasImages).toBe(false);

      layout.setImages(0, [{ x: 330, y: 40, width: 30, height: 600 }]);
      expect(layout.hasImages).toBe(true);
      expect(layout.getSpread(0).right.hasImages).toBe(true);

      layout.clearImages();
      expect(layout.hasImages).toBe(false);
      expect(layout.getSpread(0).right.hasImages).toBe(false);
    });
  });

  describe('image exclusion with a wide heading column', () => {
    // fontSize 10, lineSpacing 1 → body pitch 10; an h2 heading scales by
    // 1.4 → font 14, pitch 14. pageWidth/contentWidth 100 → 10 body columns / page.
    const BASE_PITCH = 10;
    const CONTENT_WIDTH = 100;

    function makeHeadedLayout(): ChapterLayout {
      const heading = '章';
      const body = 'あ'.repeat(400);
      const cached: CachedParagraph[] = [
        {
          text: toCodepoints(heading),
          advances: uniformAdvances([...heading].length, 14),
          chars: chars(heading),
          inlineAnnotations: [],
          headingLevel: 2,
        },
        {
          text: toCodepoints(body),
          advances: uniformAdvances([...body].length, 10),
          chars: chars(body),
          inlineAnnotations: [],
        },
      ];
      const entries: RenderEntry[] = [
        {
          chars: chars(heading),
          breakPoints: new Uint32Array(0),
          inlineAnnotations: [],
          headingLevel: 2,
        },
        { chars: chars(body), breakPoints: new Uint32Array(0), inlineAnnotations: [] },
      ];
      return makeLayout(cached, entries);
    }

    /** Concatenates all rendered text across every spread of the layout. */
    function renderedText(layout: ChapterLayout): string {
      const spreadCount = Math.ceil(layout.pageCount / 2);
      let out = '';
      for (let s = 0; s < spreadCount; s++) {
        const spread = layout.getSpread(s);
        for (const page of [spread.right, spread.left]) {
          for (const line of page.lines) {
            for (const seg of line.segments) {
              if (seg.type === 'text') out += seg.text;
            }
          }
        }
      }
      return out;
    }

    it('keeps every right-page column inside the page content box', () => {
      const layout = makeHeadedLayout();
      // Image on the right page (content coords): overlaps body columns near x≈30.
      layout.setImages(0, [{ x: 20, y: 10, width: 20, height: 30, margin: 0 }]);

      const spread = layout.getSpread(0);
      expect(spread.right.hasImages).toBe(true);

      // In vertical-rl, a slot's xPos is its distance from the right content
      // edge; the column occupies [xPos, xPos + pitch]. No column may extend
      // past the content box, or it is clipped off the page's left edge.
      const overflow = spread.right.slots.filter((s) => s.xPos + BASE_PITCH > CONTENT_WIDTH + 0.5);
      expect(overflow).toEqual([]);
    });

    it('reflows the trimmed columns instead of dropping their text', () => {
      const layout = makeHeadedLayout();
      const expected = renderedText(layout);

      layout.setImages(0, [{ x: 20, y: 10, width: 20, height: 30, margin: 0 }]);
      // Columns trimmed from the overflowing right page must reappear on a
      // later page — the full chapter text is still rendered, never lost.
      expect(renderedText(layout)).toBe(expected);
    });

    it('uses heading pitch for exclusion anchor rectangles and taps', () => {
      const layout = makeHeadedLayout();
      layout.setImages(0, [{ x: 20, y: 10, width: 20, height: 30, margin: 0 }]);

      const rect = layout.coordOfAnchor({ paragraphIndex: 0, charIndex: 0 });
      expect(rect?.width).toBe(14);
      if (!rect) throw new Error('missing heading rect');

      const anchor = layout.anchorAtCoord(rect.spreadIndex, {
        x: rect.x + rect.width / 2,
        y: rect.y + 1,
      });
      expect(anchor).toEqual({ paragraphIndex: 0, charIndex: 0 });
    });

    it('applies heading offset compensation to left-page images', () => {
      const layout = makeHeadedLayout();
      layout.setImages(0, [{ x: -70, y: 10, width: 20, height: 30, margin: 0 }]);

      const spread = layout.getSpread(0);

      expect(spread.left.hasImages).toBe(true);
      expect(spread.left.slots.some((slot) => slot.height < 100)).toBe(true);
    });
  });

  describe('heading kept with the paragraph after it', () => {
    // fontSize 10, lineSpacing 1, 100px pages: body columns are 10px with a 4px
    // gap, an h2 column is 14px and leaves a 12px gap before the next body line.
    function makeKeptLayout(leadChars: number): ChapterLayout {
      const texts = ['あ'.repeat(leadChars), '章', 'い'.repeat(30)];
      const levels = [undefined, 2, undefined] as const;
      const cached: CachedParagraph[] = texts.map((text, i) => ({
        text: toCodepoints(text),
        advances: uniformAdvances(text.length, levels[i] ? 14 : 10),
        chars: chars(text),
        inlineAnnotations: [],
        headingLevel: levels[i],
      }));
      const entries: RenderEntry[] = cached.map((para, i) => ({
        chars: para.chars,
        breakPoints: computeBreaks({ text: para.text, advances: para.advances, lineWidth: 100 })
          .breakPoints,
        inlineAnnotations: [],
        headingLevel: levels[i],
      }));
      return makeLayout(cached, entries);
    }

    /** Heading level of each line on page `index`, 0 for a body line. */
    function lineLevels(layout: ChapterLayout, index: number): number[] {
      return layout.getPage(index).lines.map((line) => line.headingLevel ?? 0);
    }

    // An image on the left page only, so the right page fills as in normal mode.
    const leftImage = [{ x: -70, y: 80, width: 10, height: 10, margin: 0 }];

    for (const mode of ['normal', 'exclusion'] as const) {
      it(`moves a heading that would end the page (${mode} mode)`, () => {
        // 7 body columns (70) + 4 + 14 = 88 fits; the next body line needs 110.
        const layout = makeKeptLayout(70);
        if (mode === 'exclusion') layout.setImages(0, leftImage);
        expect(lineLevels(layout, 0)).toEqual([0, 0, 0, 0, 0, 0, 0]);
        expect(lineLevels(layout, 1).slice(0, 2)).toEqual([2, 0]);
      });

      it(`leaves a heading whose next line fits after it (${mode} mode)`, () => {
        // 5 body columns (50) + 4 + 14 + 12 + 10 = 90.
        const layout = makeKeptLayout(50);
        if (mode === 'exclusion') layout.setImages(0, leftImage);
        expect(lineLevels(layout, 0).slice(4, 7)).toEqual([0, 2, 0]);
      });
    }
  });

  describe('left-page image exclusion with paragraph gaps', () => {
    // fontSize 10, lineSpacing 1 → pitch 10; paragraph gap 0.4em → 4px.
    // pageWidth 120 with 10px padding → 100px content, 10 body columns.
    const PAD_X = 10;
    const PITCH = 10;

    /** One gap-free paragraph fills the right page; one-line paragraphs fill the left. */
    function makeGappedLayout(): ChapterLayout {
      const texts = ['あ'.repeat(100), ...Array.from({ length: 30 }, () => 'い'.repeat(10))];
      const cached: CachedParagraph[] = texts.map((text) => ({
        text: toCodepoints(text),
        advances: uniformAdvances([...text].length, 10),
        chars: chars(text),
        inlineAnnotations: [],
      }));
      const entries: RenderEntry[] = texts.map((text) => ({
        chars: chars(text),
        breakPoints: computedBreakPoints([...text].length),
        inlineAnnotations: [],
      }));
      return createChapterLayout(
        cached,
        entries,
        {
          fontSize: 10,
          lineSpacing: 1,
          headingScale: 1.4,
          fontFamily: 'serif',
          kinsoku: 'strict',
          enableHanging: true,
        },
        { pageWidth: 120, lineWidth: 100, paddingX: PAD_X, paddingY: 0 },
      );
    }

    it('keeps text out of every left-page column the drawn image covers', () => {
      const layout = makeGappedLayout();
      // Left-page columns sit at xPos 0, 14, 28, 42, 56, …; the image covers
      // xPos 44–62 from the left page's right content edge.
      const image = { x: -PAD_X - 62, y: 20, width: 18, height: 40, margin: 0 };
      layout.setImages(0, [image]);

      const left = layout.getSpread(0).left;
      expect(left.hasImages).toBe(true);
      // A slot's column spans [-PAD_X - xPos - pitch, -PAD_X - xPos] in right-page coordinates.
      const intruding = left.slots.filter((slot) => {
        const colLeft = -PAD_X - slot.xPos - PITCH;
        const colRight = -PAD_X - slot.xPos;
        const overlapsX = colRight > image.x && colLeft < image.x + image.width;
        const overlapsY =
          slot.yStart + slot.height > image.y && slot.yStart < image.y + image.height;
        return overlapsX && overlapsY;
      });
      expect(intruding).toEqual([]);
    });
  });

  describe('image exclusion after paragraph breaks shift', () => {
    // fontSize 10, lineSpacing 1 → pitch 10 (14 for an h2), paragraph gap 4.
    // 120px pages with 10px padding → 100px content; 100px columns hold 10
    // characters. Short paragraphs of mixed length take more columns once an
    // image shortens them, so every later paragraph gap moves to another column.
    const PAD_X = 10;
    const PAD_Y = 20;
    const CONTENT_WIDTH = 100;
    const LINE_WIDTH = 100;
    const LENGTHS = [21, 18, 13, 18, 5, 7, 5, 21, 21, 14];

    /** Every `headingEvery`-th paragraph is an h2 when set. */
    function makeShortParagraphLayout(headingEvery = 0): ChapterLayout {
      const texts = Array.from({ length: 80 }, (_, i) => 'あ'.repeat(LENGTHS[i % LENGTHS.length]));
      const heading = (i: number) =>
        headingEvery > 0 && i % headingEvery === headingEvery - 1
          ? { headingLevel: 2 as const }
          : {};
      const cached: CachedParagraph[] = texts.map((text, i) => ({
        text: toCodepoints(text),
        advances: uniformAdvances(text.length, 'headingLevel' in heading(i) ? 14 : 10),
        chars: chars(text),
        inlineAnnotations: [],
        ...heading(i),
      }));
      const entries: RenderEntry[] = texts.map((text, i) => ({
        chars: chars(text),
        breakPoints: computedBreakPoints(text.length),
        inlineAnnotations: [],
        ...heading(i),
      }));
      return createChapterLayout(
        cached,
        entries,
        {
          fontSize: 10,
          lineSpacing: 1,
          headingScale: 1.4,
          fontFamily: 'serif',
          kinsoku: 'strict',
          enableHanging: true,
        },
        {
          pageWidth: CONTENT_WIDTH + PAD_X * 2,
          lineWidth: LINE_WIDTH,
          paddingX: PAD_X,
          paddingY: PAD_Y,
        },
      );
    }

    interface DrawnImage {
      x: number;
      y: number;
      width: number;
      height: number;
      margin: number;
    }

    /** Spread x-range of a slot's column; right-page coordinates, left page negative. */
    function columnRange(side: 'right' | 'left', xPos: number, pitch: number): [number, number] {
      const edge = side === 'right' ? PAD_X + CONTENT_WIDTH : -PAD_X;
      return [edge - xPos - pitch, edge - xPos];
    }

    function overlaps(a0: number, a1: number, b0: number, b1: number): boolean {
      return a1 - b0 > 1e-6 && b1 - a0 > 1e-6;
    }

    function lineLength(line: { segments: readonly { type: string; text?: string }[] }): number {
      return line.segments.reduce((sum, s) => sum + [...(s.text ?? '')].length, 0);
    }

    function expectTextClear(layout: ChapterLayout, spreadIndex: number, images: DrawnImage[]) {
      layout.setImages(spreadIndex, images);
      const spread = layout.getSpread(spreadIndex);
      let shortened = 0;
      for (const side of ['right', 'left'] as const) {
        const page = spread[side];
        expect(page.lines).toHaveLength(page.slots.length);
        page.slots.forEach((slot, i) => {
          // With lineSpacing 1 a line's pitch and advance equal its font size.
          const { fontSize } = page.lines[i];
          const [x0, x1] = columnRange(side, slot.xPos, fontSize);
          const y0 = PAD_Y + slot.yStart;
          const y1 = y0 + slot.height;
          expect(x0).toBeGreaterThanOrEqual(
            side === 'right' ? PAD_X - 0.5 : -PAD_X - CONTENT_WIDTH - 0.5,
          );
          for (const img of images) {
            if (!overlaps(x0, x1, img.x, img.x + img.width)) continue;
            shortened++;
            expect(slot.height).toBeLessThan(LINE_WIDTH);
            expect(overlaps(y0, y1, img.y - img.margin, img.y + img.height + img.margin)).toBe(
              false,
            );
          }
          expect(lineLength(page.lines[i]) * fontSize).toBeLessThanOrEqual(slot.height + 0.5);
        });
      }
      expect(shortened).toBeGreaterThan(0);
    }

    it('keeps text out of an off-centre image on the right page', () => {
      expectTextClear(makeShortParagraphLayout(), 0, [
        { x: 25, y: PAD_Y + 30, width: 45, height: 40, margin: 0 },
      ]);
    });

    it('keeps text out of an off-centre image on the left page', () => {
      expectTextClear(makeShortParagraphLayout(), 0, [
        { x: -80, y: PAD_Y + 30, width: 55, height: 40, margin: 0 },
      ]);
    });

    it('keeps text out of an image spanning the spine', () => {
      expectTextClear(makeShortParagraphLayout(), 0, [
        { x: -85, y: PAD_Y + 30, width: 150, height: 40, margin: 0 },
      ]);
    });

    it('keeps text out of several images and their margins on a later spread', () => {
      expectTextClear(makeShortParagraphLayout(), 1, [
        { x: 45, y: PAD_Y + 10, width: 25, height: 20, margin: 5 },
        { x: 40, y: PAD_Y + 60, width: 40, height: 20, margin: 5 },
        { x: -75, y: PAD_Y + 40, width: 35, height: 30, margin: 5 },
      ]);
    });

    it('keeps wider heading columns out of an image and inside the page', () => {
      expectTextClear(makeShortParagraphLayout(3), 0, [
        { x: 5, y: PAD_Y + 30, width: 20, height: 40, margin: 0 },
      ]);
    });

    /**
     * Places `images` on spread 0 and checks every page reads in order: tiers
     * (split at content-y `cuts`) top to bottom, then columns right to left,
     * then each column's gaps top to bottom. Returns how often a line continued
     * in the same column, i.e. stepped over an image.
     */
    function expectReadingOrder(
      layout: ChapterLayout,
      images: DrawnImage[],
      cuts: { right?: number[]; left?: number[] } = {},
    ): number {
      layout.setImages(0, images);
      const spread = layout.getSpread(0);
      let continued = 0;
      for (const side of ['right', 'left'] as const) {
        const { slots, lines } = spread[side];
        const tierOf = (y: number) => (cuts[side] ?? []).filter((cut) => y >= cut).length;
        for (let i = 1; i < slots.length; i++) {
          const a = slots[i - 1];
          const b = slots[i];
          const context = `${side} line ${i}: ${JSON.stringify([a, b])}`;
          const [ta, tb] = [tierOf(a.yStart), tierOf(b.yStart)];
          expect(tb, context).toBeGreaterThanOrEqual(ta);
          if (ta !== tb) continue;
          if (Math.abs(b.xPos - a.xPos) < 1e-6) {
            expect(b.yStart, context).toBeGreaterThan(a.yStart);
            continued++;
          } else {
            // The next column starts beyond the whole of the previous one.
            expect(b.xPos, context).toBeGreaterThanOrEqual(a.xPos + lines[i - 1].fontSize - 1e-6);
          }
        }
      }
      return continued;
    }

    /** Every character on spread 0 maps to a rect whose centre maps back to it. */
    function expectAnchorsRoundTrip(layout: ChapterLayout): void {
      const start = layout.anchorAt(0, { side: 'right' });
      const end = layout.anchorAt(1, { side: 'right' });
      expect(start).not.toBeNull();
      for (let p = start?.paragraphIndex ?? 0; p < (end?.paragraphIndex ?? 0); p++) {
        for (let c = 0; c < LENGTHS[p % LENGTHS.length]; c++) {
          const anchor = { paragraphIndex: p, charIndex: c };
          const rect = layout.coordOfAnchor(anchor);
          if (rect?.spreadIndex !== 0) continue;
          const back = layout.anchorAtCoord(0, {
            x: rect.x + rect.width / 2,
            y: rect.y + rect.height / 2,
          });
          expect(back, JSON.stringify(anchor)).toEqual(anchor);
        }
      }
    }

    describe('reading order around images', () => {
      it('continues each column below a partial image before the next column', () => {
        const layout = makeShortParagraphLayout();
        const images = [{ x: 40, y: PAD_Y + 30, width: 40, height: 30, margin: 0 }];
        expect(expectReadingOrder(layout, images)).toBeGreaterThan(0);
        expectTextClear(layout, 0, images);
        expectAnchorsRoundTrip(layout);
      });

      it('reads the tier above a full-width image across the page first', () => {
        const layout = makeShortParagraphLayout();
        const images = [{ x: PAD_X, y: PAD_Y + 40, width: CONTENT_WIDTH, height: 20, margin: 0 }];
        expect(expectReadingOrder(layout, images, { right: [50] })).toBe(0);
        const { slots } = layout.getSpread(0).right;
        const upper = slots.filter((slot) => slot.yStart < 50).length;
        expect(upper).toBeGreaterThan(1);
        expect(slots.length - upper).toBeGreaterThan(1);
        expectTextClear(layout, 0, images);
        expectAnchorsRoundTrip(layout);
      });

      it('splits both pages into tiers under an image spanning the spine', () => {
        const layout = makeShortParagraphLayout();
        const images = [
          {
            x: -PAD_X - CONTENT_WIDTH,
            y: PAD_Y + 40,
            width: 2 * (PAD_X + CONTENT_WIDTH),
            height: 20,
            margin: 0,
          },
        ];
        expectReadingOrder(layout, images, { right: [50], left: [50] });
        for (const side of ['right', 'left'] as const) {
          const tops = layout.getSpread(0)[side].slots.map((slot) => slot.yStart >= 50);
          expect(tops.indexOf(true), side).toBeGreaterThan(0);
          expect(tops.slice(tops.indexOf(true)).every(Boolean), side).toBe(true);
        }
        expectAnchorsRoundTrip(layout);
      });

      it('keeps one tier when staggered images block no range in every column', () => {
        // The right half is blocked at the top and the left half at the bottom;
        // the two overlap in y, but no column has text on both sides of it.
        const layout = makeShortParagraphLayout();
        const images = [
          { x: 60, y: PAD_Y, width: 50, height: 55, margin: 0 },
          { x: PAD_X, y: PAD_Y + 45, width: 50, height: 55, margin: 0 },
        ];
        expectReadingOrder(layout, images);
        expectTextClear(layout, 0, images);
        expectAnchorsRoundTrip(layout);
      });

      it('reads past a partial image in the lower tier of a divided page', () => {
        const layout = makeShortParagraphLayout();
        const images = [
          { x: PAD_X, y: PAD_Y + 20, width: CONTENT_WIDTH, height: 10, margin: 0 },
          { x: 50, y: PAD_Y + 60, width: 30, height: 20, margin: 0 },
        ];
        expect(expectReadingOrder(layout, images, { right: [25] })).toBeGreaterThan(0);
        expectTextClear(layout, 0, images);
        expectAnchorsRoundTrip(layout);
      });

      it('keeps wider heading columns in order around a partial image', () => {
        const layout = makeShortParagraphLayout(3);
        const images = [{ x: 30, y: PAD_Y + 30, width: 50, height: 30, margin: 0 }];
        expectReadingOrder(layout, images);
        expectTextClear(layout, 0, images);
        expectAnchorsRoundTrip(layout);
      });

      it('lays out the same spread on a fresh layout as after a relayout', () => {
        const images = [{ x: 40, y: PAD_Y + 30, width: 40, height: 30, margin: 0 }];
        const fresh = makeShortParagraphLayout();
        fresh.setImages(0, images);
        const relaid = makeShortParagraphLayout();
        relaid.setImages(0, [
          { x: PAD_X, y: PAD_Y + 40, width: CONTENT_WIDTH, height: 20, margin: 0 },
        ]);
        relaid.getSpread(0);
        relaid.setImages(0, images);
        expect(relaid.getSpread(0)).toEqual(fresh.getSpread(0));
      });
    });
  });

  describe('paragraph kind across re-breaks', () => {
    const KINDS: ParagraphKind[] = ['heading', 'body', 'blockquote', 'sceneBreak', 'pre', 'figure'];

    function makeKindedLayout(): ChapterLayout {
      const text = 'あああ';
      const cached: CachedParagraph[] = KINDS.map((kind) => ({
        text: toCodepoints(text),
        advances: uniformAdvances([...text].length, 10),
        chars: chars(text),
        inlineAnnotations: [],
        ...(kind === 'heading' ? { headingLevel: 2 as const } : {}),
      }));
      const entries: RenderEntry[] = KINDS.map((kind) => ({
        chars: chars(text),
        breakPoints: new Uint32Array(0),
        inlineAnnotations: [],
        kind,
        ...(kind === 'heading' ? { headingLevel: 2 as const } : {}),
      }));
      return makeLayout(cached, entries);
    }

    /**
     * Kinds of every paragraph on the first spread. Both pages are read,
     * because a narrower column pitch can push the tail onto the left page.
     */
    function renderedKinds(layout: ChapterLayout): (ParagraphKind | undefined)[] {
      const spread = layout.getSpread(0);
      return [...spread.right.page.paragraphs, ...spread.left.page.paragraphs].map((p) => p.kind);
    }

    it('carries the kind of every paragraph into the first layout', () => {
      expect(renderedKinds(makeKindedLayout())).toEqual(KINDS);
    });

    it('keeps the kind after a resize re-break', () => {
      const layout = makeKindedLayout();
      layout.resize({ lineWidth: 60 });

      expect(renderedKinds(layout)).toEqual(KINDS);
    });

    it('keeps the kind after an option change re-break', () => {
      const layout = makeKindedLayout();
      chapterLayoutChannel(layout).applyConfig({
        fontSize: 10,
        lineSpacing: 2,
        headingScale: 1.4,
        fontFamily: 'serif',
        kinsoku: 'loose',
        enableHanging: false,
      });

      expect(renderedKinds(layout)).toEqual(KINDS);
    });

    it('keeps the kind after a font re-measurement re-break', () => {
      const layout = makeKindedLayout();
      for (const para of chapterLayoutChannel(layout).cachedParagraphs()) {
        para.advances = uniformAdvances(para.text.length, 8);
      }
      chapterLayoutChannel(layout).recomputeAfterMeasurement({
        fontSize: 8,
        lineSpacing: 1,
        headingScale: 1.4,
        fontFamily: 'serif',
        kinsoku: 'strict',
        enableHanging: true,
      });

      expect(renderedKinds(layout)).toEqual(KINDS);
    });

    it('refuses an option change that would relabel measured advances', () => {
      const layout = makeKindedLayout();
      const config = {
        fontSize: 10,
        lineSpacing: 1,
        headingScale: 1.4,
        fontFamily: 'serif',
        kinsoku: 'strict' as const,
        enableHanging: true,
      };
      for (const measured of [
        { fontSize: 12 },
        { headingScale: 2 },
        { headingStyles: { 2: { scale: 3 } } },
      ]) {
        expect(chapterLayoutChannel(layout).measuredAt({ ...config, ...measured })).toBe(false);
        expect(() => chapterLayoutChannel(layout).applyConfig({ ...config, ...measured })).toThrow(
          /re-measuring/,
        );
      }
      // A heading style that changes only a gap is not a measured field.
      expect(
        chapterLayoutChannel(layout).measuredAt({
          ...config,
          headingStyles: { 2: { gapAfterEm: 3 } },
        }),
      ).toBe(true);
    });

    it('keeps the kind on the image exclusion path', () => {
      const layout = makeKindedLayout();
      layout.setImages(0, [{ x: 20, y: 10, width: 20, height: 30, margin: 0 }]);

      const spread = layout.getSpread(0);
      expect(spread.right.hasImages).toBe(true);
      expect(renderedKinds(layout)).toEqual(KINDS);
    });

    it('carries the kind onto the lines of both page builders', () => {
      const lineKinds = (layout: ChapterLayout) => {
        const spread = layout.getSpread(0);
        return [...new Set([...spread.right.lines, ...spread.left.lines].map((l) => l.kind))];
      };
      expect(lineKinds(makeKindedLayout())).toEqual(KINDS);

      const reflowed = makeKindedLayout();
      reflowed.setImages(0, [{ x: 20, y: 10, width: 20, height: 30, margin: 0 }]);
      expect(lineKinds(reflowed)).toEqual(KINDS);
    });

    it('records the kind in the snapshot, leaving body implicit', () => {
      const snapshot = makeKindedLayout().snapshot();

      expect(snapshot.paragraphs.map((p) => p.kind)).toEqual([
        'heading',
        undefined,
        'blockquote',
        'sceneBreak',
        'pre',
        'figure',
      ]);
    });
  });

  describe('heading scale', () => {
    function makeLeveledLayout(headingScale: number): ChapterLayout {
      const text = 'あああ';
      const levels = [1, 3, undefined];
      const cached: CachedParagraph[] = levels.map((headingLevel) => ({
        text: toCodepoints(text),
        advances: uniformAdvances(3, 10),
        chars: chars(text),
        inlineAnnotations: [],
        headingLevel,
      }));
      const entries: RenderEntry[] = levels.map((headingLevel) => ({
        chars: chars(text),
        breakPoints: new Uint32Array(0),
        inlineAnnotations: [],
        headingLevel,
      }));
      return createChapterLayout(
        cached,
        entries,
        {
          fontSize: 10,
          lineSpacing: 1,
          headingScale,
          fontFamily: 'serif',
          kinsoku: 'strict',
          enableHanging: true,
        },
        { pageWidth: 100, lineWidth: 100, paddingX: 0, paddingY: 0 },
      );
    }

    it('renders each level at the size it measures, following headingScale', () => {
      for (const [headingScale, h1, h3] of [
        [1.4, 1.6, 1.2],
        [2.8, 3.2, 2.4],
      ]) {
        const page = makeLeveledLayout(headingScale).getPage(0);
        expect(page.page.paragraphs.map((p) => p.scale)).toEqual([h1, h3, undefined]);
        expect(page.lines.map((l) => l.fontSize)).toEqual([
          Math.round(10 * h1),
          Math.round(10 * h3),
          10,
        ]);
      }
    });

    it('scales a heading to the rounded pixel size it was measured at', () => {
      const text = 'あああ';
      const layout = createChapterLayout(
        [
          {
            text: toCodepoints(text),
            advances: uniformAdvances(3, 22),
            chars: chars(text),
            inlineAnnotations: [],
            headingLevel: 2,
          },
        ],
        [
          {
            chars: chars(text),
            breakPoints: new Uint32Array(0),
            inlineAnnotations: [],
            headingLevel: 2,
          },
        ],
        {
          fontSize: 16,
          lineSpacing: 1.8,
          headingScale: 1.4,
          fontFamily: 'serif',
          kinsoku: 'strict',
          enableHanging: true,
        },
        { pageWidth: 400, lineWidth: 400, paddingX: 0, paddingY: 0 },
      );

      // Flow mode, then the image-exclusion page builder.
      const pages = [layout.getPage(0)];
      layout.setImages(0, [{ x: 0, y: 0, width: 1, height: 1 }]);
      pages.push(layout.getPage(0));
      for (const page of pages) {
        const [heading] = page.page.paragraphs;
        // h2 is 1.4em: 22.4px, measured as Math.round → 22px.
        expect((heading.scale ?? 0) * 16).toBe(22);
        expect(page.lines[0].fontSize).toBe(22);
      }
    });
  });

  it('aligns exclusion line widths with gap-aware spread assignment on later spreads', () => {
    const paragraphs = Array.from({ length: 12 }, () => 'あ'.repeat(20));
    const cached: CachedParagraph[] = paragraphs.map((text) => ({
      text: toCodepoints(text),
      advances: uniformAdvances([...text].length, 10),
      chars: chars(text),
      inlineAnnotations: [],
    }));
    const entries: RenderEntry[] = paragraphs.map((text) => ({
      chars: chars(text),
      breakPoints: new Uint32Array(0),
      inlineAnnotations: [],
    }));
    const layout = makeLayout(cached, entries);

    layout.setImages(1, [{ x: 20, y: 20, width: 40, height: 60, margin: 0 }]);

    const page = layout.getSpread(1).right;
    expect(page.hasImages).toBe(true);
    expect(page.lines).toHaveLength(page.slots.length);

    const constrained = page.lines
      .map((line, i) => ({ line, slot: page.slots[i] }))
      .filter(({ slot }) => slot.height < 100);
    expect(constrained.length).toBeGreaterThan(0);

    for (const { line, slot } of constrained) {
      const charCount = line.segments.reduce((sum, segment) => {
        if (segment.type === 'text') return sum + [...segment.text].length;
        if (segment.type === 'ruby') return sum + [...segment.text].length;
        return sum + [...segment.text].length;
      }, 0);
      expect(charCount * 10).toBeLessThanOrEqual(slot.height + 0.5);
    }
  });

  describe('snapshot', () => {
    const SNAPSHOT_TEXT = 'あ'.repeat(25);

    function lineTexts(layout: ChapterLayout): string[] {
      return layout
        .getPage(0)
        .lines.map((line) => line.segments.map((segment) => segment.text).join(''));
    }

    function makeSnapshotLayout(): ChapterLayout {
      const codepoints = toCodepoints(SNAPSHOT_TEXT);
      const inlineAnnotations: InlineAnnotation[] = [
        {
          type: 'ruby',
          startIndex: 0,
          endIndex: 2,
          rubyText: 'かんじ',
          rubyType: 'jukugo',
          jukugoSplitPoints: [1],
        },
        { type: 'link', startIndex: 3, endIndex: 5, href: 'https://example.com' },
      ];
      const cached: CachedParagraph[] = [
        {
          text: codepoints,
          advances: uniformAdvances(codepoints.length, 10),
          chars: chars(SNAPSHOT_TEXT),
          inlineAnnotations,
          layoutRubyAnnotations: [
            {
              startIndex: 0,
              endIndex: 2,
              rubyText: toCodepoints('かんじ'),
              rubyAdvances: uniformAdvances(3, 5),
              rubyType: 'jukugo',
              jukugoSplitPoints: [1],
            },
          ],
          headingLevel: 2,
        },
      ];
      const entries: RenderEntry[] = [
        {
          chars: chars(SNAPSHOT_TEXT),
          breakPoints: computedBreakPoints(25),
          inlineAnnotations,
          headingLevel: 2,
        },
      ];
      return createChapterLayout(
        cached,
        entries,
        {
          fontSize: 10,
          lineSpacing: 1,
          headingScale: 1.4,
          headingStyles: { 2: { scale: 1.2, gapAfterEm: 0.5 } },
          fontFamily: 'serif',
          kinsoku: 'strict',
          enableHanging: true,
        },
        { pageWidth: 400, lineWidth: 100, paddingX: 0, paddingY: 0 },
      );
    }

    it('reports break points as the last index of each line, as getLineRanges reads them', () => {
      const layout = makeSnapshotLayout();
      const para = layout.snapshot().paragraphs[0];
      const rendered = lineTexts(layout);

      const ranges = getLineRanges(Uint32Array.from(para.breakPoints), [...para.text].length);
      expect(ranges.map(([start, end]) => [...para.text].slice(start, end).join(''))).toEqual(
        rendered,
      );
      // The final index of line 0 is inclusive, so it is one less than its length.
      expect(para.breakPoints[0]).toBe([...rendered[0]].length - 1);
      expect(para.breakPoints).toHaveLength(rendered.length - 1);
    });

    it('shares no object with the live layout', () => {
      const layout = makeSnapshotLayout();
      layout.setImages(0, [{ x: 20, y: 10, width: 20, height: 30, margin: 0 }]);
      const cached = chapterLayoutChannel(layout).cachedParagraphs()[0];
      const snap = layout.snapshot();

      expect(snap.paragraphs[0].inlineAnnotations).not.toBe(cached.inlineAnnotations);
      expect(snap.paragraphs[0].inlineAnnotations[0]).not.toBe(cached.inlineAnnotations[0]);
      expect(snap.paragraphs[0].layoutRubyAnnotations?.[0]).not.toBe(
        cached.layoutRubyAnnotations?.[0],
      );
    });

    it('keeps the live layout intact when every array in the snapshot is mutated', () => {
      const layout = makeSnapshotLayout();
      layout.setImages(0, [{ x: 20, y: 10, width: 20, height: 30, margin: 0 }]);
      const before = structuredClone(layout.snapshot());
      const renderedBefore = lineTexts(layout);

      const snap = layout.snapshot();
      const para = snap.paragraphs[0];
      para.advances[0] = 999;
      para.breakPoints[0] = 0;
      para.breakPoints.push(999);
      const ruby = para.inlineAnnotations[0] as InlineRubyAnnotation;
      ruby.startIndex = 99;
      ruby.rubyText = 'ダミー';
      ruby.jukugoSplitPoints?.push(99);
      para.inlineAnnotations = [];
      const layoutRuby = para.layoutRubyAnnotations?.[0];
      if (layoutRuby) {
        layoutRuby.rubyText[0] = 0;
        layoutRuby.rubyAdvances[0] = 999;
        layoutRuby.jukugoSplitPoints?.push(99);
      }
      snap.paragraphs.push(para);
      const headingStyles = snap.config.headingStyles;
      if (headingStyles) headingStyles[2].scale = 99;
      const spreadImages = snap.images?.[0];
      if (spreadImages) {
        spreadImages.images[0].x = 999;
        spreadImages.images.push({ x: 0, y: 0, width: 1, height: 1 });
      }
      snap.images?.push({ spreadIndex: 5, images: [] });

      expect(layout.snapshot()).toEqual(before);
      expect(lineTexts(layout)).toEqual(renderedBefore);
    });
  });

  it('clears only the target spread when setImages receives no images', () => {
    const text = 'あ'.repeat(300);
    const codepoints = toCodepoints(text);
    const cached: CachedParagraph[] = [
      {
        text: codepoints,
        advances: uniformAdvances(codepoints.length, 10),
        chars: chars(text),
        inlineAnnotations: [],
      },
    ];
    const entries: RenderEntry[] = [
      {
        chars: chars(text),
        breakPoints: new Uint32Array(0),
        inlineAnnotations: [],
      },
    ];
    const layout = makeLayout(cached, entries);
    layout.resize({ lineWidth: 50 });

    layout.setImages(0, [{ x: 20, y: 10, width: 20, height: 20 }]);
    layout.setImages(1, [{ x: 20, y: 10, width: 20, height: 20 }]);
    layout.setImages(0, []);

    expect(layout.hasImages).toBe(true);
    expect(layout.getSpread(1).right.hasImages).toBe(true);
  });
});
