import { describe, expect, it } from 'vitest';
import type { ColumnSlot } from '../../src/exclusion.js';
import {
  adjustExclusionSlots,
  buildColumnSlots,
  buildLineMetrics,
  buildParagraphMeasures,
  countPageLines,
  findPhysicalColumn,
  getImageXOffset,
} from '../../src/render/measures.js';
import type { LineMetric, RenderEntry } from '../../src/render/types.js';

function makeEntry(charCount: number, breakCount: number, headingLevel?: number): RenderEntry {
  return {
    chars: Array.from({ length: charCount }, () => 'あ'),
    breakPoints: new Uint32Array(breakCount),
    inlineAnnotations: [],
    headingLevel,
  };
}

describe('buildParagraphMeasures', () => {
  it('computes body paragraph measures', () => {
    const entries = [makeEntry(20, 2)]; // 3 lines
    const measures = buildParagraphMeasures(entries, {
      fontSize: 16,
      lineSpacing: 1.8,
    });
    expect(measures).toEqual([{ lineCount: 3, linePitch: 16 * 1.8, gapBefore: 16 * 0.4 }]);
  });

  it('computes heading paragraph measures with default scale', () => {
    const entries = [makeEntry(5, 0, 1)]; // 1 line, h1
    const measures = buildParagraphMeasures(entries, {
      fontSize: 16,
      lineSpacing: 1.8,
    });
    // h1 takes its default per-level scale, the one the stylesheet draws it at.
    const headingFontSize = Math.round(16 * 1.6);
    expect(measures).toEqual([
      { lineCount: 1, linePitch: headingFontSize * 1.8, gapBefore: 16 * 0.4, keepWithNext: true },
    ]);
  });

  it('applies heading gap after a heading paragraph', () => {
    const entries = [
      makeEntry(5, 0, 1), // h1
      makeEntry(20, 2), // body after heading
    ];
    const measures = buildParagraphMeasures(entries, {
      fontSize: 16,
      lineSpacing: 1.8,
    });
    expect(measures[1].gapBefore).toBe(16 * 1.4);
  });

  it('keeps headings, and only headings, with the next paragraph', () => {
    const measures = buildParagraphMeasures([makeEntry(5, 0, 1), makeEntry(20, 2)], {
      fontSize: 16,
      lineSpacing: 1.8,
    });
    expect(measures[0].keepWithNext).toBe(true);
    expect(measures[1]).not.toHaveProperty('keepWithNext');
  });

  it('applies paragraph gap after a body paragraph', () => {
    const entries = [
      makeEntry(20, 2), // body
      makeEntry(20, 2), // body
    ];
    const measures = buildParagraphMeasures(entries, {
      fontSize: 16,
      lineSpacing: 1.8,
    });
    expect(measures[1].gapBefore).toBe(16 * 0.4);
  });

  it('uses custom scale and gap options', () => {
    const entries = [makeEntry(5, 0, 1)];
    const measures = buildParagraphMeasures(entries, {
      fontSize: 20,
      lineSpacing: 2.0,
      headingScale: 1.5,
      paragraphGapEm: 0.5,
      headingGapEm: 1.5,
    });
    // h1 scales its default 1.6 by 1.5 / 1.4.
    const headingFontSize = Math.round(20 * 1.6 * (1.5 / 1.4));
    expect(measures).toEqual([
      { lineCount: 1, linePitch: headingFontSize * 2.0, gapBefore: 20 * 0.5, keepWithNext: true },
    ]);
  });

  it('returns empty array for empty input', () => {
    const measures = buildParagraphMeasures([], {
      fontSize: 16,
      lineSpacing: 1.8,
    });
    expect(measures).toEqual([]);
  });

  // ── headingLevel + headingStyles tests ──

  it('uses per-level headingStyles scale', () => {
    const entries = [makeEntry(5, 0, 2)]; // h2
    const measures = buildParagraphMeasures(entries, {
      fontSize: 16,
      lineSpacing: 1.8,
      headingStyles: {
        1: { scale: 1.6 },
        2: { scale: 1.3 },
      },
    });
    const h2FontSize = Math.round(16 * 1.3);
    expect(measures[0].linePitch).toBe(h2FontSize * 1.8);
  });

  it('uses per-level headingStyles gapAfterEm', () => {
    const entries = [
      makeEntry(5, 0, 2), // h2
      makeEntry(20, 2), // body
    ];
    const measures = buildParagraphMeasures(entries, {
      fontSize: 16,
      lineSpacing: 1.8,
      headingStyles: {
        2: { gapAfterEm: 2.0 },
      },
    });
    expect(measures[1].gapBefore).toBe(16 * 2.0);
  });

  it('falls back to headingScale when headingStyles has no entry for the level', () => {
    const entries = [makeEntry(5, 0, 3)]; // h3, no headingStyles for level 3
    const measures = buildParagraphMeasures(entries, {
      fontSize: 16,
      lineSpacing: 1.8,
      headingScale: 1.5,
      headingStyles: {
        1: { scale: 2.0 },
      },
    });
    // Level 3 keeps its default 1.2, scaled by headingScale 1.5 / 1.4.
    const h3FontSize = Math.round(16 * 1.2 * (1.5 / 1.4));
    expect(measures[0].linePitch).toBe(h3FontSize * 1.8);
  });

  it('resizes every leveled heading with headingScale', () => {
    const entries = [1, 2, 3, 4, 5, 6].map((level) => makeEntry(5, 0, level));
    const pitches = (headingScale?: number) =>
      buildParagraphMeasures(entries, { fontSize: 20, lineSpacing: 1, headingScale }).map(
        (m) => m.linePitch,
      );
    expect(pitches()).toEqual([32, 28, 24, 22, 20, 20]);
    const doubled = pitches(2.8);
    for (let i = 0; i < doubled.length; i++) {
      expect(doubled[i]).toBe(pitches()[i] * 2);
    }
  });

  it('keeps an explicit per-level scale when headingScale changes', () => {
    const measures = buildParagraphMeasures([makeEntry(5, 0, 1)], {
      fontSize: 20,
      lineSpacing: 1,
      headingScale: 2.8,
      headingStyles: { 1: { scale: 1.5 } },
    });
    expect(measures[0].linePitch).toBe(30);
  });

  it('measures a heading classified only by kind without a level', () => {
    const entry: RenderEntry = {
      chars: Array.from({ length: 5 }, () => 'あ'),
      breakPoints: new Uint32Array(0),
      inlineAnnotations: [],
      kind: 'heading',
    };
    const measures = buildParagraphMeasures([entry, makeEntry(20, 2)], {
      fontSize: 16,
      lineSpacing: 1.8,
      headingScale: 1.25,
      headingGapEm: 1.1,
      headingStyles: { 1: { scale: 1.8, gapAfterEm: 1.6 } },
    });
    const headingFontSize = Math.round(16 * 1.25);
    expect(measures[0].linePitch).toBe(headingFontSize * 1.8);
    expect(measures[1].gapBefore).toBe(16 * 1.1);
  });

  it('differentiates h1 and h3 with headingStyles', () => {
    const entries = [
      makeEntry(5, 0, 1), // h1
      makeEntry(10, 1, 3), // h3
      makeEntry(20, 2), // body
    ];
    const measures = buildParagraphMeasures(entries, {
      fontSize: 16,
      lineSpacing: 1.8,
      headingStyles: {
        1: { scale: 1.6, gapAfterEm: 1.4 },
        3: { scale: 1.2, gapAfterEm: 0.8 },
      },
    });

    // h1 pitch
    expect(measures[0].linePitch).toBe(Math.round(16 * 1.6) * 1.8);
    // h3 pitch
    expect(measures[1].linePitch).toBe(Math.round(16 * 1.2) * 1.8);
    // gap after h1 → h3
    expect(measures[1].gapBefore).toBe(16 * 1.4);
    // gap after h3 → body
    expect(measures[2].gapBefore).toBe(16 * 0.8);
  });
});

describe('buildParagraphMeasures paragraph kinds', () => {
  const kind = (k: RenderEntry['kind']): RenderEntry => ({ ...makeEntry(5, 0), kind: k });

  it('budgets the block-start gap each structural kind draws', () => {
    const measures = buildParagraphMeasures(
      [
        kind('body'),
        kind('blockquote'),
        kind('body'),
        kind('sceneBreak'),
        kind('figure'),
        kind('pre'),
      ],
      { fontSize: 10 },
    );
    expect(measures.map((m) => m.gapBefore).slice(1)).toEqual([8, 10, 12, 10, 4]);
  });

  it('lets a preceding heading decide the gap over the kind gap', () => {
    const measures = buildParagraphMeasures([makeEntry(5, 0, 2), kind('sceneBreak')], {
      fontSize: 10,
      headingStyles: { 2: { gapAfterEm: 1.5 } },
    });
    expect(measures[1].gapBefore).toBe(15);
  });

  it('keeps the gap after a blockquote even before a heading', () => {
    const measures = buildParagraphMeasures([kind('blockquote'), makeEntry(5, 0, 1)], {
      fontSize: 10,
    });
    expect(measures[1].gapBefore).toBe(10);
  });
});

describe('annotated paragraph pitch', () => {
  const annotated = (kind: 'ruby' | 'emphasis' | 'em'): RenderEntry => ({
    ...makeEntry(20, 2),
    inlineAnnotations: [
      kind === 'ruby'
        ? { type: kind, startIndex: 0, endIndex: 2, rubyText: 'あい', rubyType: 'group' }
        : kind === 'emphasis'
          ? { type: kind, startIndex: 0, endIndex: 2, style: 'sesame' }
          : { type: kind, startIndex: 0, endIndex: 2 },
    ],
  });

  it('budgets the annotation overflow at line spacing 1.0 and 1.2', () => {
    for (const lineSpacing of [1.0, 1.2, 1.4]) {
      for (const kind of ['ruby', 'emphasis'] as const) {
        const [measure] = buildParagraphMeasures([annotated(kind)], { fontSize: 16, lineSpacing });
        expect(measure.linePitch, `${kind} @ ${lineSpacing}`).toBe(16 * 1.5);
        const { metrics } = buildLineMetrics([annotated(kind)], { fontSize: 16, lineSpacing });
        for (const m of metrics) expect(m.pitch).toBe(measure.linePitch);
      }
    }
  });

  it('leaves roomy line spacing and unannotated paragraphs alone', () => {
    const [roomy] = buildParagraphMeasures([annotated('ruby')], { fontSize: 16, lineSpacing: 1.8 });
    expect(roomy.linePitch).toBe(16 * 1.8);
    const [plain] = buildParagraphMeasures([annotated('em')], { fontSize: 16, lineSpacing: 1.0 });
    expect(plain.linePitch).toBe(16);
  });

  it('scales the annotation allowance with a heading', () => {
    const entry = { ...annotated('ruby'), headingLevel: 2 };
    const [measure] = buildParagraphMeasures([entry], { fontSize: 16, lineSpacing: 1.0 });
    expect(measure.linePitch).toBe(Math.round(16 * 1.4) * 1.5);
  });
});

// ── Exclusion layout helpers ──

const baseOpts = { fontSize: 16, lineSpacing: 1.8 };
const basePitch = 16 * 1.8; // 28.8

describe('buildLineMetrics', () => {
  it('computes body paragraph metrics', () => {
    const entries = [makeEntry(20, 2)]; // 3 lines
    const { metrics, offsets, linePitch } = buildLineMetrics(entries, baseOpts);
    expect(metrics).toHaveLength(3);
    expect(linePitch).toBe(basePitch);
    for (const m of metrics) {
      expect(m.pitch).toBe(basePitch);
      expect(m.headingLevel).toBeUndefined();
    }
    // All offsets should be 0 (no heading, single paragraph)
    expect(offsets[0]).toBe(0);
    expect(offsets[1]).toBe(0);
    expect(offsets[2]).toBe(0);
  });

  it('computes heading + body metrics with offsets', () => {
    const entries = [
      makeEntry(5, 0, 1), // h1, 1 line
      makeEntry(20, 2), // body, 3 lines
    ];
    const { metrics, offsets } = buildLineMetrics(entries, {
      ...baseOpts,
      headingStyles: { 1: { scale: 1.6, gapAfterEm: 1.4 } },
    });
    expect(metrics).toHaveLength(4);
    const h1Pitch = Math.round(16 * 1.6) * 1.8;
    expect(metrics[0].pitch).toBe(h1Pitch);
    expect(metrics[1].pitch).toBe(basePitch);

    // Offset at line 0 = 0
    expect(offsets[0]).toBe(0);
    // Offset at line 1 = (h1Pitch - basePitch) + headingGap
    const headingGap = 16 * 1.4;
    expect(offsets[1]).toBeCloseTo(h1Pitch - basePitch + headingGap);
    // Offset at line 2 = same (no additional excess for body lines)
    expect(offsets[2]).toBeCloseTo(offsets[1]);
  });

  it('gives each paragraph the same gap as buildParagraphMeasures', () => {
    const kinds: RenderEntry['kind'][] = ['blockquote', 'sceneBreak', 'body', 'figure', 'pre'];
    const entries = [makeEntry(5, 0, 2), ...kinds.map((kind) => ({ ...makeEntry(5, 1), kind }))];
    const { metrics } = buildLineMetrics(entries, baseOpts);
    const firstLineGaps = metrics.filter((_, i) => i === 0 || i % 2 === 1).map((m) => m.gapBefore);
    const measures = buildParagraphMeasures(entries, baseOpts);
    expect(firstLineGaps.slice(1)).toEqual(measures.slice(1).map((m) => m.gapBefore));
    expect(firstLineGaps.slice(1)).toEqual([16 * 1.2, 16, 16 * 0.4, 16, 16 * 0.4]);
  });

  it('returns empty for empty input', () => {
    const { metrics, offsets } = buildLineMetrics([], baseOpts);
    expect(metrics).toHaveLength(0);
    expect(offsets).toHaveLength(0);
  });
});

describe('countPageLines', () => {
  it('packs body lines into a page', () => {
    const { metrics } = buildLineMetrics([makeEntry(100, 4)], baseOpts); // 5 lines
    // Page width = 3 * basePitch → should fit 3 lines
    const count = countPageLines({ metrics, startIndex: 0, pageWidth: basePitch * 3 });
    expect(count).toBe(3);
  });

  it('accounts for heading pitch', () => {
    const entries = [makeEntry(5, 0, 1), makeEntry(100, 9)]; // h1(1) + body(10)
    const { metrics } = buildLineMetrics(entries, {
      ...baseOpts,
      headingStyles: { 1: { scale: 1.6, gapAfterEm: 1.4 } },
    });
    // First line = h1 pitch (wider), so fewer lines fit
    const countWithHeading = countPageLines({ metrics, startIndex: 0, pageWidth: basePitch * 5 });
    const countBodyOnly = countPageLines({ metrics, startIndex: 1, pageWidth: basePitch * 5 });
    expect(countWithHeading).toBeLessThan(countBodyOnly);
  });

  it('starts from given index', () => {
    const { metrics } = buildLineMetrics([makeEntry(100, 9)], baseOpts); // 10 lines
    const count = countPageLines({ metrics, startIndex: 5, pageWidth: basePitch * 3 });
    expect(count).toBe(3);
  });

  it('returns one line when the first line is wider than the page', () => {
    expect(
      countPageLines({ metrics: [{ pitch: 120, gapBefore: 0 }], startIndex: 0, pageWidth: 80 }),
    ).toBe(1);
  });
});

describe('buildColumnSlots', () => {
  it('builds slots with correct xPos', () => {
    const { metrics } = buildLineMetrics([makeEntry(100, 4)], baseOpts); // 5 lines
    const slots = buildColumnSlots({ metrics, startIndex: 0, count: 3, columnHeight: 500 });
    expect(slots).toHaveLength(3);
    expect(slots[0].xPos).toBe(0);
    expect(slots[1].xPos).toBeCloseTo(basePitch);
    expect(slots[2].xPos).toBeCloseTo(basePitch * 2);
    for (const s of slots) {
      expect(s.yStart).toBe(0);
      expect(s.height).toBe(500);
    }
  });

  it('includes paragraph gap in xPos', () => {
    const entries = [makeEntry(5, 0), makeEntry(100, 4)]; // 1 + 5 lines
    const { metrics } = buildLineMetrics(entries, baseOpts);
    const slots = buildColumnSlots({ metrics, startIndex: 0, count: 3, columnHeight: 500 });
    // slot 0: xPos = 0 (first line of para 0)
    // slot 1: xPos = pitch[0] + gapBefore[1] = basePitch + paragraphGap
    const paragraphGap = 16 * 0.4;
    expect(slots[1].xPos).toBeCloseTo(basePitch + paragraphGap);
  });
});

describe('adjustExclusionSlots', () => {
  it('returns unchanged slots for uniform body lines', () => {
    const { metrics } = buildLineMetrics([makeEntry(100, 4)], baseOpts);
    const inputSlots = [
      { xPos: 0, yStart: 0, height: 500 },
      { xPos: basePitch, yStart: 0, height: 500 },
      { xPos: basePitch * 2, yStart: 0, height: 500 },
    ];
    const adjusted = adjustExclusionSlots({ slots: inputSlots, metrics, startIndex: 0, basePitch });
    expect(adjusted[0].xPos).toBe(0);
    expect(adjusted[1].xPos).toBeCloseTo(basePitch);
    expect(adjusted[2].xPos).toBeCloseTo(basePitch * 2);
  });

  it('adds heading pitch excess', () => {
    const entries = [makeEntry(5, 0, 1), makeEntry(100, 9)];
    const { metrics } = buildLineMetrics(entries, {
      ...baseOpts,
      headingStyles: { 1: { scale: 1.6, gapAfterEm: 1.4 } },
    });
    const inputSlots = [
      { xPos: 0, yStart: 0, height: 500 },
      { xPos: basePitch, yStart: 0, height: 400 },
      { xPos: basePitch * 2, yStart: 0, height: 500 },
    ];
    const adjusted = adjustExclusionSlots({ slots: inputSlots, metrics, startIndex: 0, basePitch });
    // First slot unchanged
    expect(adjusted[0].xPos).toBe(0);
    // Second slot shifted by heading pitch excess + gap
    const h1Pitch = Math.round(16 * 1.6) * 1.8;
    const headingGap = 16 * 1.4;
    const expectedShift = h1Pitch - basePitch + headingGap;
    expect(adjusted[1].xPos).toBeCloseTo(basePitch + expectedShift);
    // Preserves yStart and height
    expect(adjusted[1].yStart).toBe(0);
    expect(adjusted[1].height).toBe(400);
  });

  it('keeps same xPos for multi-gap slots within a single column', () => {
    // Heading with 3 lines followed by body text — simulates an image
    // splitting heading columns into two gaps each.
    const entries = [makeEntry(30, 2, 1), makeEntry(100, 4)];
    const { metrics } = buildLineMetrics(entries, {
      ...baseOpts,
      headingStyles: { 1: { scale: 1.6, gapAfterEm: 1.4 } },
    });
    const h1Pitch = Math.round(16 * 1.6) * 1.8;

    // Column 0: two gaps (split by image) → same xPos from exclusion engine
    // Column 1: single gap
    const inputSlots = [
      { xPos: 0, yStart: 0, height: 100 },
      { xPos: 0, yStart: 200, height: 300 },
      { xPos: basePitch, yStart: 0, height: 500 },
    ];
    const adjusted = adjustExclusionSlots({ slots: inputSlots, metrics, startIndex: 0, basePitch });

    // Both gaps at column 0 must have the same adjusted xPos
    expect(adjusted[0].xPos).toBe(0);
    expect(adjusted[1].xPos).toBe(0);
    // Column 1 shifts by one heading pitch excess
    expect(adjusted[2].xPos).toBeCloseTo(basePitch + (h1Pitch - basePitch));
  });

  // Slots arrive in reading order: an image spanning columns 1-2 makes those
  // columns come back a second time after the whole upper band is filled.
  const bandPitch = 30;
  const bandMetrics: LineMetric[] = [
    { pitch: bandPitch, gapBefore: 0 },
    { pitch: bandPitch, gapBefore: 0 },
    { pitch: bandPitch, gapBefore: 0 },
    { pitch: bandPitch, gapBefore: 10 },
    { pitch: bandPitch, gapBefore: 0 },
    { pitch: bandPitch, gapBefore: 0 },
  ];
  const bandSlots: ColumnSlot[] = [
    { xPos: 0, yStart: 0, height: 400, columnIndex: 0 },
    { xPos: bandPitch, yStart: 0, height: 150, columnIndex: 1 },
    { xPos: bandPitch * 2, yStart: 0, height: 150, columnIndex: 2 },
    { xPos: bandPitch, yStart: 250, height: 150, columnIndex: 1 },
    { xPos: bandPitch * 2, yStart: 250, height: 150, columnIndex: 2 },
    { xPos: bandPitch * 3, yStart: 0, height: 400, columnIndex: 3 },
  ];

  it('gives every gap of a column the same xPos when slots come in band order', () => {
    const adjusted = adjustExclusionSlots({
      slots: bandSlots,
      metrics: bandMetrics,
      startIndex: 0,
      basePitch: bandPitch,
    });

    expect(adjusted.map((s) => s.xPos)).toEqual([0, 30, 60, 30, 60, 90]);
    expect(adjusted.map((s) => s.columnIndex)).toEqual([0, 1, 2, 1, 2, 3]);
  });

  it('drops an overflowing column from every band instead of truncating the rest', () => {
    // Content box holds columns 0-1 only: column 2 would end at x=90 > 85.
    const adjusted = adjustExclusionSlots({
      slots: bandSlots,
      metrics: bandMetrics,
      startIndex: 0,
      basePitch: bandPitch,
      contentWidth: 85,
    });

    // Column 1 keeps both of its gaps; columns 2 and 3 are dropped entirely.
    expect(adjusted.map((s) => s.columnIndex)).toEqual([0, 1, 1]);
    expect(adjusted.map((s) => s.yStart)).toEqual([0, 0, 250]);
  });
});

describe('getImageXOffset', () => {
  it('returns 0 for col=0', () => {
    const offsets = new Float32Array([0, 10, 20, 30]);
    expect(getImageXOffset({ offsets, spreadStartLine: 0, column: 0 })).toBe(0);
  });

  it('returns relative offset', () => {
    const offsets = new Float32Array([0, 10, 25, 30, 50]);
    // Spread starts at line 1: offset 10. Col 2 → line 3: offset 30.
    expect(getImageXOffset({ offsets, spreadStartLine: 1, column: 2 })).toBe(20); // 30 - 10
  });

  it('handles out-of-bounds gracefully', () => {
    const offsets = new Float32Array([0, 10, 20]);
    // Col beyond array: keep the last known offset instead of jumping back.
    expect(getImageXOffset({ offsets, spreadStartLine: 0, column: 100 })).toBe(20);
    // Spread start beyond array: both fall back to 0
    expect(getImageXOffset({ offsets, spreadStartLine: 100, column: 0 })).toBe(0);
  });
});

describe('findPhysicalColumn', () => {
  it('moves forward when narrower heading offsets make the next column fit', () => {
    const offsets = new Float32Array([0, -10, -20]);

    expect(findPhysicalColumn({ offsets, spreadStartLine: 0, fromRight: 85, basePitch: 50 })).toBe(
      2,
    );
  });

  it('terminates on a degenerate pitch or distance', () => {
    const offsets = new Float32Array([0, 10, 20]);

    expect(findPhysicalColumn({ offsets, spreadStartLine: 0, fromRight: 100, basePitch: 0 })).toBe(
      0,
    );
    expect(
      findPhysicalColumn({ offsets, spreadStartLine: 0, fromRight: 100, basePitch: Number.NaN }),
    ).toBe(0);
    expect(
      findPhysicalColumn({ offsets, spreadStartLine: 0, fromRight: 100, basePitch: -50 }),
    ).toBe(0);
    expect(
      findPhysicalColumn({
        offsets,
        spreadStartLine: 0,
        fromRight: 100,
        basePitch: Number.POSITIVE_INFINITY,
      }),
    ).toBe(0);
    expect(
      findPhysicalColumn({ offsets, spreadStartLine: 0, fromRight: Number.NaN, basePitch: 50 }),
    ).toBe(0);
    expect(
      findPhysicalColumn({
        offsets,
        spreadStartLine: 0,
        fromRight: Number.POSITIVE_INFINITY,
        basePitch: 50,
      }),
    ).toBe(0);
    expect(
      findPhysicalColumn({ offsets, spreadStartLine: 0, fromRight: -100, basePitch: 50 }),
    ).toBe(0);
  });

  it('keeps the column inside the spread for an out-of-range distance', () => {
    const offsets = new Float32Array([0, 0, 0, 0]);

    const col = findPhysicalColumn({ offsets, spreadStartLine: 1, fromRight: 1e9, basePitch: 0.5 });

    expect(Number.isInteger(col)).toBe(true);
    expect(col).toBeGreaterThanOrEqual(0);
    expect(col).toBeLessThanOrEqual(offsets.length - 1 - 1);
  });
});
