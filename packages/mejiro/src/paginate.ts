/**
 * Extracts line ranges (character start/end pairs) from break points.
 *
 * Converts the compact `breakPoints` array from a `BreakResult` into
 * an array of `[startIndex, endIndex)` pairs, one per line.
 *
 * @param breakPoints - Break point indices from `BreakResult`.
 * @param charCount - Total number of characters in the text.
 * @returns Array of `[start, end)` index pairs for each line.
 */
export function getLineRanges(breakPoints: Uint32Array, charCount: number): [number, number][] {
  const ranges: [number, number][] = [];
  let start = 0;
  for (const bp of breakPoints) {
    ranges.push([start, bp + 1]);
    start = bp + 1;
  }
  if (start < charCount) {
    ranges.push([start, charCount]);
  }
  return ranges;
}

/**
 * Measurement for a single paragraph used in pagination.
 */
export interface ParagraphMeasure {
  /**
   * Number of lines (columns in vertical-rl) in this paragraph. A paragraph
   * with no lines contributes no {@link PageSlice}; only its `gapBefore` is
   * consumed.
   */
  lineCount: number;
  /** Size of each line in the block direction (px). Typically fontSize * lineHeight. */
  linePitch: number;
  /** Gap before this paragraph in the block direction (px). Ignored when paragraph starts a page. */
  gapBefore: number;
  /**
   * Keeps this paragraph's last line on the same page as the first line of the
   * next paragraph that has lines, as a heading is kept with the text it
   * introduces. A run of such paragraphs moves to a new page together when it
   * and that first line do not fit in the rest of the page; when they would
   * not fit on an empty page either, the run is placed as usual.
   */
  keepWithNext?: boolean;
}

/**
 * A slice of a paragraph assigned to a page.
 */
export interface PageSlice {
  /** Index of the paragraph in the input array. */
  paragraphIndex: number;
  /** First line index within the paragraph (0-based). */
  lineStart: number;
  /** End line index within the paragraph (exclusive). */
  lineEnd: number;
}

/**
 * Computes page assignments for a sequence of paragraphs.
 *
 * Distributes paragraph lines across pages of fixed block size,
 * splitting paragraphs at page boundaries when necessary.
 * Each line consumes its paragraph's `linePitch` in the block direction,
 * and inter-paragraph gaps are added before the first line of each
 * paragraph (except at page start).
 *
 * A paragraph marked `keepWithNext` starts a new page instead of ending one
 * when the paragraph after it would otherwise begin on the next page.
 *
 * A paragraph with `lineCount: 0` has nothing to place, so it produces no
 * slice; its `gapBefore` is still consumed, which keeps a spacer paragraph
 * separating the paragraphs around it. Consequently not every input paragraph
 * is guaranteed to appear in the output.
 *
 * @param pageBlockSize - Available size in the block direction per page (px).
 * @param paragraphs - Measurements for each paragraph.
 * @returns Array of pages, each containing an array of paragraph slices.
 *   Always at least one page, empty when nothing could be placed.
 */
export function paginate(
  pageBlockSize: number,
  paragraphs: readonly ParagraphMeasure[],
): PageSlice[][] {
  const pages: PageSlice[][] = [];
  let currentPage: PageSlice[] = [];
  let usedBlock = 0;
  let isPageStart = true;

  const startPage = (): void => {
    pages.push(currentPage);
    currentPage = [];
    usedBlock = 0;
    isPageStart = true;
  };

  for (let pi = 0; pi < paragraphs.length; pi++) {
    const { lineCount, linePitch, gapBefore, keepWithNext } = paragraphs[pi];

    // A paragraph with no lines still separates its neighbours, so it consumes
    // its gap without claiming a slice.
    if (lineCount <= 0) {
      if (!isPageStart) usedBlock += gapBefore;
      continue;
    }

    // A kept run that would end the page moves to the next one, unless it
    // could not fit there either.
    if (!isPageStart && keepWithNext) {
      const run = keptRunSize(paragraphs, pi);
      if (
        run !== null &&
        usedBlock + gapBefore + run > pageBlockSize + 0.5 &&
        run <= pageBlockSize + 0.5
      ) {
        startPage();
      }
    }

    for (let li = 0; li < lineCount; li++) {
      const isNewPara = li === 0;
      const gap = isNewPara && !isPageStart ? gapBefore : 0;
      const needed = gap + linePitch;

      // If this line doesn't fit, start a new page
      if (!isPageStart && usedBlock + needed > pageBlockSize + 0.5) {
        startPage();
      }

      // Recalculate gap for the (possibly new) page
      const effectiveGap = isNewPara && !isPageStart ? gapBefore : 0;
      usedBlock += effectiveGap + linePitch;
      isPageStart = false;

      // Extend existing slice or create a new one
      const last = currentPage[currentPage.length - 1];
      if (last && last.paragraphIndex === pi) {
        last.lineEnd = li + 1;
      } else {
        currentPage.push({ paragraphIndex: pi, lineStart: li, lineEnd: li + 1 });
      }
    }
  }

  // Always hand back at least one page so `pages[0]` is safe for any input.
  if (currentPage.length > 0 || pages.length === 0) {
    pages.push(currentPage);
  }

  return pages;
}

/**
 * Block size of the run of `keepWithNext` paragraphs starting at `start`, up to
 * and including the first line of the paragraph that follows it, measured as
 * if the run opened a page. Null when no paragraph with lines follows the run.
 */
function keptRunSize(paragraphs: readonly ParagraphMeasure[], start: number): number | null {
  let size = 0;
  let placed = false;
  for (let pi = start; pi < paragraphs.length; pi++) {
    const { lineCount, linePitch, gapBefore, keepWithNext } = paragraphs[pi];
    const gap = placed ? gapBefore : 0;
    if (lineCount <= 0) {
      size += gap;
      continue;
    }
    if (!keepWithNext) return size + gap + linePitch;
    size += gap + lineCount * linePitch;
    placed = true;
  }
  return null;
}
