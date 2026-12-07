import { describe, expect, it } from 'vitest';
import type { InlineAnnotation } from '../src/browser/types.js';
import { buildInlineNodes, type InlineNode } from '../src/render/inline-tree.js';
import type { RubyAnnotation } from '../src/ruby.js';
import { isKana, preprocessRuby } from '../src/ruby.js';
import { toCodepoints, uniformAdvances } from './helpers.js';

describe('isKana', () => {
  it('returns true for hiragana', () => {
    expect(isKana(0x3042)).toBe(true); // あ
    expect(isKana(0x304b)).toBe(true); // か
    expect(isKana(0x309f)).toBe(true); // end of hiragana block
  });

  it('returns true for katakana', () => {
    expect(isKana(0x30a2)).toBe(true); // ア
    expect(isKana(0x30ab)).toBe(true); // カ
    expect(isKana(0x30ff)).toBe(true); // end of katakana block
  });

  it('returns false for kanji', () => {
    expect(isKana(0x6f22)).toBe(false); // 漢
    expect(isKana(0x5b57)).toBe(false); // 字
  });

  it('returns false for ASCII', () => {
    expect(isKana(0x41)).toBe(false); // A
  });
});

function makeAnnotation(
  startIndex: number,
  endIndex: number,
  rubyText: string,
  rubyAdvanceWidth: number,
  rubyType?: RubyAnnotation['rubyType'],
  jukugoSplitPoints?: number[],
): RubyAnnotation {
  const cps = toCodepoints(rubyText);
  return {
    startIndex,
    endIndex,
    rubyText: cps,
    rubyAdvances: uniformAdvances(cps.length, rubyAdvanceWidth),
    rubyType,
    jukugoSplitPoints,
  };
}

describe('preprocessRuby', () => {
  it('expands effective advance when mono ruby is wider than base', () => {
    // 漢字です — ruby "かん" (2 chars × 10px = 20px) on 漢 (16px base)
    const text = toCodepoints('漢字です');
    const advances = uniformAdvances(text.length, 16);
    const ann = makeAnnotation(0, 1, 'かん', 10, 'mono');

    const result = preprocessRuby(text, advances, [ann]);

    // Ruby 20px > base 16px, no adjacent kana for overhang → excess 4px added
    expect(result.effectiveAdvances[0]).toBeCloseTo(20);
    // Other characters unchanged
    expect(result.effectiveAdvances[1]).toBeCloseTo(16);
    expect(result.effectiveAdvances[2]).toBeCloseTo(16);
    expect(result.effectiveAdvances[3]).toBeCloseTo(16);
  });

  it('does not change advances when ruby is narrower than base', () => {
    // 漢字 — ruby "かんじ" (3 chars × 8px = 24px) on 漢字 (2 × 16px = 32px base)
    const text = toCodepoints('漢字です');
    const advances = uniformAdvances(text.length, 16);
    const ann = makeAnnotation(0, 2, 'かんじ', 8, 'group');

    const result = preprocessRuby(text, advances, [ann]);

    for (let i = 0; i < text.length; i++) {
      expect(result.effectiveAdvances[i]).toBeCloseTo(16);
    }
  });

  it('reserves the full ruby width next to adjacent kana', () => {
    // あ漢い — ruby "かんかん" (4 chars × 10px = 40px) on 漢 (16px base).
    // The kana neighbours grant no credit: rendering cannot draw the ruby
    // outside its own span, so the base must reserve all 40px.
    const text = toCodepoints('あ漢い');
    const advances = uniformAdvances(text.length, 16);
    const ann = makeAnnotation(1, 2, 'かんかん', 10, 'mono');

    const result = preprocessRuby(text, advances, [ann]);

    expect(result.effectiveAdvances[1]).toBeCloseTo(40);
    // Neighbouring advances are never modified.
    expect(result.effectiveAdvances[0]).toBeCloseTo(16);
    expect(result.effectiveAdvances[2]).toBeCloseTo(16);
  });

  it('reserves the full ruby width between adjacent ruby annotations', () => {
    const text = toCodepoints('あ漢');
    const advances = uniformAdvances(text.length, 16);
    const left = makeAnnotation(0, 1, 'ああ', 10, 'mono');
    const right = makeAnnotation(1, 2, 'かんかん', 10, 'mono');

    const result = preprocessRuby(text, advances, [left, right]);

    expect(result.effectiveAdvances[1]).toBeCloseTo(40);
  });

  it('creates shared cluster ID for group ruby', () => {
    const text = toCodepoints('あ明日か');
    const advances = uniformAdvances(text.length, 16);
    const ann = makeAnnotation(1, 3, 'あした', 8, 'group');

    const result = preprocessRuby(text, advances, [ann]);

    // Indices 1 and 2 should share a cluster ID
    expect(result.clusterIds[1]).toBe(result.clusterIds[2]);
    // Index 0 and 3 should have different IDs
    expect(result.clusterIds[0]).not.toBe(result.clusterIds[1]);
    expect(result.clusterIds[3]).not.toBe(result.clusterIds[1]);
  });

  it('leaves every character breakable when jukugo splits at each boundary', () => {
    // 東京都 with splitPoints [1, 2] gives the sub-groups [東], [京], [都].
    const text = toCodepoints('東京都です');
    const advances = uniformAdvances(text.length, 16);
    const ann = makeAnnotation(0, 3, 'とうきょうと', 8, 'jukugo', [1, 2]);

    const result = preprocessRuby(text, advances, [ann]);

    // Every neighbouring pair inside the span sits in a different cluster, and
    // the sub-groups do not bleed into the unannotated tail.
    const ids = Array.from(result.clusterIds);
    expect(new Set(ids.slice(0, 3)).size).toBe(3);
    expect(ids.slice(3)).not.toContain(ids[2]);
  });

  it('creates sub-group clusters for jukugo ruby with multi-char groups', () => {
    // 東京都 with splitPoints [2] → groups: [東京], [都]
    const text = toCodepoints('東京都');
    const advances = uniformAdvances(text.length, 16);
    const ann = makeAnnotation(0, 3, 'とうきょうと', 8, 'jukugo', [2]);

    const result = preprocessRuby(text, advances, [ann]);

    // 東 and 京 should share a cluster ID
    expect(result.clusterIds[0]).toBe(result.clusterIds[1]);
    // 都 should have a different cluster ID
    expect(result.clusterIds[2]).not.toBe(result.clusterIds[0]);
  });

  it('does not expand advances for jukugo aggregate annotations', () => {
    // The per-character annotations already reserve the ruby width, so the
    // aggregate spanning all of them must not add width a second time.
    const text = toCodepoints('東京都');
    const advances = uniformAdvances(text.length, 16);
    const aggregate = makeAnnotation(0, 3, 'とうきょうと', 20, 'jukugo', [1, 2]);
    const parts = [
      makeAnnotation(0, 1, 'とう', 8, 'mono'),
      makeAnnotation(1, 2, 'きょう', 4, 'mono'),
      makeAnnotation(2, 3, 'と', 8, 'mono'),
    ];

    const result = preprocessRuby(text, advances, [aggregate, ...parts]);

    expect(Array.from(result.effectiveAdvances)).toEqual(Array.from(advances));
  });

  it('accepts a jukugo aggregate that covers per-character ruby annotations', () => {
    // 東<rt>とう</rt>京<rt>きょう</rt>都<rt>と</rt> — the shape produced for
    // multi-rt ruby markup: one annotation per pair plus a covering aggregate.
    const text = toCodepoints('東京都に行く');
    const advances = uniformAdvances(text.length, 16);
    const annotations = [
      makeAnnotation(0, 1, 'とう', 10, 'mono'),
      makeAnnotation(1, 2, 'きょう', 10, 'mono'),
      makeAnnotation(2, 3, 'と', 10, 'mono'),
      makeAnnotation(0, 3, 'とうきょうと', 10, 'jukugo', [1, 2]),
    ];

    const result = preprocessRuby(text, advances, annotations);

    // Width comes from the covered annotations: 京 carries 3 ruby chars (30px)
    // against a 16px base, so its advance grows.
    expect(result.effectiveAdvances[1]).toBeCloseTo(30);
    // Split points at every boundary leave each character independently breakable.
    expect(result.clusterIds[0]).not.toBe(result.clusterIds[1]);
    expect(result.clusterIds[1]).not.toBe(result.clusterIds[2]);
  });

  it('keeps a covered group ruby unbreakable inside a jukugo aggregate', () => {
    // 東京<rt>とうきょう</rt>都<rt>と</rt> — split point only after 東京.
    const text = toCodepoints('東京都');
    const advances = uniformAdvances(text.length, 16);
    const annotations = [
      makeAnnotation(0, 2, 'とうきょう', 8, 'group'),
      makeAnnotation(2, 3, 'と', 8, 'mono'),
      makeAnnotation(0, 3, 'とうきょうと', 8, 'jukugo', [2]),
    ];

    const result = preprocessRuby(text, advances, annotations);

    expect(result.clusterIds[0]).toBe(result.clusterIds[1]);
    expect(result.clusterIds[2]).not.toBe(result.clusterIds[0]);
  });

  it('reserves width for a standalone jukugo annotation', () => {
    const text = toCodepoints('東京都');
    const advances = uniformAdvances(text.length, 16);
    const ann = makeAnnotation(0, 3, 'とうきょうと', 20, 'jukugo', [1, 2]);

    const result = preprocessRuby(text, advances, [ann]);

    const reserved = result.effectiveAdvances.slice(0, 3).reduce((sum, a) => sum + a, 0);
    const rubyWidth = ann.rubyAdvances.reduce((sum, a) => sum + a, 0);
    expect(reserved).toBeGreaterThanOrEqual(Math.max(...ann.rubyAdvances));
    expect(reserved).toBeCloseTo(rubyWidth);
  });

  it('preserves existing cluster IDs', () => {
    const text = toCodepoints('あいうえお');
    const advances = uniformAdvances(text.length, 16);
    const existingClusters = new Uint32Array([0, 0, 1, 1, 2]);
    const ann = makeAnnotation(0, 1, 'ア', 20, 'mono');

    const result = preprocessRuby(text, advances, [ann], existingClusters);

    // Existing clusters should be preserved for non-ruby chars
    expect(result.clusterIds[1]).toBe(0); // unchanged
    expect(result.clusterIds[2]).toBe(1); // unchanged
    expect(result.clusterIds[3]).toBe(1); // unchanged
    expect(result.clusterIds[4]).toBe(2); // unchanged
  });

  it('keeps a caller cluster joined when it reaches past a group ruby span', () => {
    // Caller joins 東京都 (0-2); group ruby covers only 東京 (0-1).
    const text = toCodepoints('東京都へ');
    const advances = uniformAdvances(text.length, 16);
    const existing = new Uint32Array([7, 7, 7, 9]);
    const ann = makeAnnotation(0, 2, 'とうきょう', 8, 'group');

    const ids = preprocessRuby(text, advances, [ann], existing).clusterIds;

    expect(ids[1]).toBe(ids[2]);
    expect(ids[0]).toBe(ids[1]);
    expect(ids[3]).toBe(9);
  });

  it('distributes excess proportionally for non-uniform base advances', () => {
    const text = toCodepoints('漢字');
    // Non-uniform: 漢=20px, 字=10px
    const advances = new Float32Array([20, 10]);
    // Ruby: 4 chars × 10px = 40px, base = 30px, excess = 10px
    const ann = makeAnnotation(0, 2, 'かんかん', 10, 'group');

    const result = preprocessRuby(text, advances, [ann]);

    // Proportional: 漢 gets 10 * (20/30) ≈ 6.67, 字 gets 10 * (10/30) ≈ 3.33
    expect(result.effectiveAdvances[0]).toBeCloseTo(26.667, 2);
    expect(result.effectiveAdvances[1]).toBeCloseTo(13.333, 2);
  });

  it('throws when base advances or cluster IDs do not match text length', () => {
    const text = toCodepoints('漢字');
    const ann = makeAnnotation(0, 1, 'かん', 10, 'mono');

    expect(() => preprocessRuby(text, uniformAdvances(1, 16), [ann])).toThrow(/advances length/);
    expect(() => preprocessRuby(text, uniformAdvances(2, 16), [ann], new Uint32Array([0]))).toThrow(
      /existingClusterIds length/,
    );
  });

  it('throws for out-of-range and overlapping ruby annotations', () => {
    const text = toCodepoints('漢字');
    const advances = uniformAdvances(text.length, 16);

    expect(() => preprocessRuby(text, advances, [makeAnnotation(-1, 1, 'かん', 10)])).toThrow(
      /outside text length/,
    );
    expect(() =>
      preprocessRuby(text, advances, [
        makeAnnotation(0, 1, 'かん', 10),
        makeAnnotation(0, 2, 'かんじ', 10, 'group'),
      ]),
    ).toThrow(/overlapping/);
  });

  it('throws when an annotation only partially overlaps a jukugo aggregate', () => {
    const text = toCodepoints('東京都です');
    const advances = uniformAdvances(text.length, 16);

    expect(() =>
      preprocessRuby(text, advances, [
        makeAnnotation(0, 1, 'とう', 8, 'mono'),
        makeAnnotation(0, 3, 'とうきょうと', 8, 'jukugo', [1, 2]),
        makeAnnotation(2, 4, 'とで', 8, 'group'),
      ]),
    ).toThrow(/overlapping/);
  });

  it('throws for mismatched ruby advances and multi-character mono ruby', () => {
    const text = toCodepoints('漢字');
    const advances = uniformAdvances(text.length, 16);

    expect(() =>
      preprocessRuby(text, advances, [
        {
          startIndex: 0,
          endIndex: 1,
          rubyText: toCodepoints('かん'),
          rubyAdvances: uniformAdvances(1, 10),
          rubyType: 'mono',
        },
      ]),
    ).toThrow(/rubyAdvances length/);

    expect(() => preprocessRuby(text, advances, [makeAnnotation(0, 2, 'かんじ', 10)])).toThrow(
      /mono ruby/,
    );
  });

  it('sorts, deduplicates, and clamps jukugo split points', () => {
    // Out of order, repeated, and out of range points must reduce to [1, 2] —
    // the same grouping a caller who passed [1, 2] would get, and different
    // from the grouping any of the raw values on their own would produce.
    const text = toCodepoints('東京都');
    const advances = uniformAdvances(text.length, 16);
    const messy = preprocessRuby(text, advances, [
      makeAnnotation(0, 3, 'とうきょうと', 8, 'jukugo', [2, 1, 2, 99, -5]),
    ]);
    const clean = preprocessRuby(text, advances, [
      makeAnnotation(0, 3, 'とうきょうと', 8, 'jukugo', [1, 2]),
    ]);

    expect(Array.from(messy.clusterIds)).toEqual(Array.from(clean.clusterIds));
    expect(new Set(Array.from(messy.clusterIds)).size).toBe(3);

    // A single in-range point keeps the remaining characters together, so the
    // normalized result is not simply "every point accepted" either.
    const single = preprocessRuby(text, advances, [
      makeAnnotation(0, 3, 'とうきょうと', 8, 'jukugo', [1]),
    ]);
    expect(single.clusterIds[1]).toBe(single.clusterIds[2]);
    expect(single.clusterIds[0]).not.toBe(single.clusterIds[1]);
  });
});

describe('jukugo aggregate classification', () => {
  // 東京都 is an aggregate over per-character ruby, 大阪府 a standalone jukugo,
  // and 名古屋 an aggregate over a shorter jukugo plus a mono segment.
  const text = toCodepoints('東京都大阪府名古屋');
  const advances = uniformAdvances(text.length, 16);
  const fixture = (widened?: string): RubyAnnotation[] =>
    [
      makeAnnotation(0, 3, 'とうきょうと', 20, 'jukugo', [1, 2]),
      makeAnnotation(0, 1, 'とう', 8, 'mono'),
      makeAnnotation(1, 2, 'きょう', 8, 'mono'),
      makeAnnotation(2, 3, 'と', 8, 'mono'),
      makeAnnotation(3, 6, 'おおさかふ', 20, 'jukugo', [1, 2]),
      makeAnnotation(6, 9, 'なごや', 20, 'jukugo', [2]),
      makeAnnotation(6, 8, 'なご', 20, 'jukugo'),
      makeAnnotation(8, 9, 'や', 8, 'mono'),
    ].map((ann) => {
      const reading = String.fromCodePoint(...ann.rubyText);
      if (reading !== widened) return ann;
      return { ...ann, rubyAdvances: uniformAdvances(ann.rubyText.length, 100) };
    });
  const jukugoReadings = fixture()
    .filter((ann) => ann.rubyType === 'jukugo')
    .map((ann) => String.fromCodePoint(...ann.rubyText));

  it('treats the same jukugo annotations as aggregates in line breaking and rendering', () => {
    // preprocessRuby: an aggregate reserves no width, so widening its ruby changes nothing.
    const base = Array.from(preprocessRuby(text, advances, fixture()).effectiveAdvances);
    const sizedNothing = jukugoReadings.filter(
      (reading) =>
        JSON.stringify(
          Array.from(preprocessRuby(text, advances, fixture(reading)).effectiveAdvances),
        ) === JSON.stringify(base),
    );

    // buildInlineNodes: an aggregate's reading is not rendered.
    const inline: InlineAnnotation[] = fixture().map((ann) => ({
      type: 'ruby',
      startIndex: ann.startIndex,
      endIndex: ann.endIndex,
      rubyText: String.fromCodePoint(...ann.rubyText),
      rubyType: ann.rubyType,
    }));
    const rendered = new Set<string>();
    const collect = (nodes: readonly InlineNode[]): void => {
      for (const node of nodes) {
        if (node.type === 'text') continue;
        if (node.type === 'ruby') rendered.add(node.rubyText);
        collect(node.children);
      }
    };
    collect(buildInlineNodes([...'東京都大阪府名古屋'], inline));
    const notRendered = jukugoReadings.filter((reading) => !rendered.has(reading));

    expect(sizedNothing).toEqual(['とうきょうと', 'なごや']);
    expect(notRendered).toEqual(sizedNothing);
  });

  it('resolves aggregates in work linear in the annotation count', () => {
    // Every property read on a per-character segment is counted.
    let reads = 0;
    const counted = <T extends object>(ann: T): T =>
      new Proxy(ann, {
        get(target, key, receiver) {
          reads++;
          return Reflect.get(target, key, receiver);
        },
      });
    const readsFor = (words: number): { ruby: number; inline: number } => {
      const chars = Array.from({ length: words * 2 }, () => '字');
      const annotations = Array.from({ length: words }, (_, w) => [
        makeAnnotation(2 * w, 2 * w + 2, 'じじ', 8, 'jukugo', [1]),
        counted(makeAnnotation(2 * w, 2 * w + 1, 'じ', 8, 'mono')),
        counted(makeAnnotation(2 * w + 1, 2 * w + 2, 'じ', 8, 'mono')),
      ]).flat();
      reads = 0;
      preprocessRuby(toCodepoints(chars.join('')), uniformAdvances(chars.length, 16), annotations);
      const ruby = reads;
      const inline = annotations.map(
        (ann): InlineAnnotation =>
          counted({
            type: 'ruby',
            startIndex: ann.startIndex,
            endIndex: ann.endIndex,
            rubyText: 'じ',
            rubyType: ann.rubyType,
          }),
      );
      reads = 0;
      buildInlineNodes(chars, inline, { start: 0, end: 2 });
      return { ruby, inline: reads };
    };

    const small = readsFor(1_000);
    const large = readsFor(10_000);
    // Ten times the annotations stays near ten times the work; a pairwise scan would be 100x.
    expect(large.ruby).toBeLessThan(small.ruby * 15);
    expect(large.inline).toBeLessThan(small.inline * 15);
  });
});
