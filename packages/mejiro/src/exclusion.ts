/**
 * Exclusion zone — a rectangular region that text must flow around.
 *
 * In vertical writing mode (`writing-mode: vertical-rl`):
 * - The **block direction** is horizontal (right-to-left), where each line is a column.
 * - The **inline direction** is vertical (top-to-bottom), which is the `lineWidth` axis.
 * - `blockStart` / `blockEnd` map to line indices.
 * - `inlineSize` is how much of the line's width the exclusion occupies.
 */
export interface ExclusionZone {
  /** First affected line index (0-based, inclusive). */
  blockStart: number;
  /** Last affected line index (exclusive). */
  blockEnd: number;
  /** Amount of inline space consumed by the exclusion (px). Subtracted from `lineWidth`. */
  inlineSize: number;
}

/**
 * Smallest line width (px) any exclusion computation may produce.
 *
 * `computeBreaks()` rejects non-positive `lineWidths` entries, so a line whose
 * exclusions consume all of its inline size is clamped to this value instead of
 * to 0. Such a line holds at most one character.
 */
const MIN_EXCLUSION_LINE_WIDTH = 1;

/**
 * Overlap below this many px is floating-point noise, not geometry: an image
 * snapped to a column edge through different arithmetic lands a few ULPs off.
 */
const OVERLAP_EPSILON = 1e-6;

/** Returns whether `[start, end)` overlaps `[rangeStart, rangeEnd)` by more than rounding noise. */
function overlapsRange(start: number, end: number, rangeStart: number, rangeEnd: number): boolean {
  return end - rangeStart > OVERLAP_EPSILON && rangeEnd - start > OVERLAP_EPSILON;
}

/** Throws a `RangeError` naming `field` unless `value` is a finite number above 0. */
function requirePositive(caller: string, field: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${caller}: ${field} must be a finite number greater than 0`);
  }
}

/** Throws a `RangeError` naming `field` unless `value` is a finite number of at least 0. */
function requireNonNegative(caller: string, field: string, value: number): void {
  if (!Number.isFinite(value) || value < 0) {
    throw new RangeError(`${caller}: ${field} must be a finite number of at least 0`);
  }
}

/** Throws a `RangeError` when an image rectangle holds a non-finite number or a negative extent. */
function validateImages(caller: string, images: readonly ImageRect[]): void {
  for (const image of images) {
    for (const field of ['x', 'y'] as const) {
      if (!Number.isFinite(image[field])) {
        throw new RangeError(`${caller}: image ${field} must be a finite number`);
      }
    }
    requireNonNegative(caller, 'image width', image.width);
    requireNonNegative(caller, 'image height', image.height);
    for (const field of ['inlineMargin', 'blockMargin'] as const) {
      const margin = image[field];
      if (margin !== undefined && !Number.isFinite(margin)) {
        throw new RangeError(`${caller}: image ${field} must be a finite number`);
      }
    }
  }
}

/** Throws a `RangeError` when a page geometry or an image cannot produce valid line widths. */
function validatePage(
  caller: string,
  geometry: ExclusionPageGeometry,
  images: readonly ImageRect[],
): void {
  requirePositive(caller, 'lineWidth', geometry.lineWidth);
  if (!Number.isInteger(geometry.lineCount) || geometry.lineCount < 0) {
    throw new RangeError(`${caller}: lineCount must be a non-negative integer`);
  }
  requirePositive(caller, 'linePitch', geometry.linePitch);
  requireNonNegative(caller, 'contentWidth', geometry.contentWidth);
  if (geometry.minGapHeight !== undefined) {
    requireNonNegative(caller, 'minGapHeight', geometry.minGapHeight);
  }
  validateImages(caller, images);
}

/** Input of {@link computeLineWidths}. */
export interface ComputeLineWidthsInput {
  /** Default line width in pixels. */
  baseLineWidth: number;
  /** Number of lines to generate widths for. */
  lineCount: number;
  /** Exclusion zones that reduce available line width. */
  exclusions: readonly ExclusionZone[];
}

/**
 * Computes per-line widths by subtracting exclusion zones from the base line width.
 *
 * Multiple exclusion zones may overlap; their inline sizes are summed per line.
 * A line whose exclusions consume its whole inline size is clamped to a small
 * positive width rather than to 0, so the result is always a valid `lineWidths`
 * input for `computeBreaks()`.
 *
 * Zone bounds need not be integers: a zone covers every line it touches, from
 * `floor(blockStart)` up to `ceil(blockEnd)`.
 *
 * @param input - The base line width, the number of lines and the exclusion zones.
 * @returns A `Float32Array` of per-line widths, every entry finite and at least 1px.
 * @throws RangeError if `baseLineWidth` is not a finite number of at least 1px,
 *   a zone's `blockStart` or `blockEnd` is NaN, or a zone's `inlineSize` is not
 *   a finite non-negative number.
 */
export function computeLineWidths(input: ComputeLineWidthsInput): Float32Array {
  const { baseLineWidth, lineCount, exclusions } = input;
  if (!Number.isFinite(baseLineWidth) || baseLineWidth < MIN_EXCLUSION_LINE_WIDTH) {
    throw new RangeError(
      `computeLineWidths: baseLineWidth must be a finite number of at least ${MIN_EXCLUSION_LINE_WIDTH}px`,
    );
  }
  const widths = new Float32Array(lineCount);
  widths.fill(baseLineWidth);

  for (const zone of exclusions) {
    if (Number.isNaN(zone.blockStart) || Number.isNaN(zone.blockEnd)) {
      throw new RangeError('computeLineWidths: blockStart and blockEnd must be numbers, not NaN');
    }
    if (!Number.isFinite(zone.inlineSize) || zone.inlineSize < 0) {
      throw new RangeError('computeLineWidths: inlineSize must be a finite non-negative number');
    }
    const start = Math.max(0, Math.floor(zone.blockStart));
    const end = Math.min(lineCount, Math.ceil(zone.blockEnd));
    for (let i = start; i < end; i++) {
      widths[i] = Math.max(MIN_EXCLUSION_LINE_WIDTH, widths[i] - zone.inlineSize);
    }
  }

  return widths;
}

// ── Image-based exclusion (higher-level API) ──

/**
 * A rectangle in content-area coordinates representing an image or obstacle.
 *
 * Used by {@link ExclusionEngine}. {@link SpreadExclusionEngine} takes
 * {@link SpreadImageRect} instead, which measures from the right page's
 * corner rather than from the content area.
 *
 * In vertical writing mode:
 * - `x` / `width` are in the block direction (horizontal, columns flow right-to-left).
 * - `y` / `height` are in the inline direction (vertical, text flows top-to-bottom).
 *
 * Coordinates are relative to the content area origin (top-left of the
 * area where text is rendered, after padding).
 *
 * This is the layout-side shape: it adds the margins the exclusion engine
 * reserves around the image. The bare `{ x, y, width, height }` shape a host drags
 * around in its UI is `ImageOverlayRect`.
 */
export interface ImageRect {
  /** Horizontal offset from the left edge of the content area (px). */
  x: number;
  /** Vertical offset from the top of the content area (px). */
  y: number;
  /** Width in the block direction (px). */
  width: number;
  /** Height in the inline direction (px). */
  height: number;
  /** Margin in the inline direction (top/bottom in vertical-rl) in pixels. Applied to both sides. @defaultValue 0 */
  inlineMargin?: number;
  /** Margin in the block direction (left/right in vertical-rl) in pixels. Applied to both sides. @defaultValue 0 */
  blockMargin?: number;
}

/**
 * Rendering slot computed from image exclusions.
 *
 * Each slot describes where text should be placed and how much vertical space
 * is available there. A single physical column may produce several slots (e.g.
 * one above and one below an image) or none at all, and slots are emitted in
 * reading order rather than in column order — so a slot's position in the array
 * is a line index, not a column index. The physical column a slot belongs to is
 * given by `columnIndex`.
 */
export interface ColumnSlot {
  /** Horizontal offset from the right edge of the content area (px). */
  xPos: number;
  /** Vertical offset from the top of the content area (px). */
  yStart: number;
  /** Available height for text in this column (px). */
  height: number;
  /**
   * Physical column this slot belongs to (0 = the column nearest the right
   * content edge). Several slots share a `columnIndex` when an image splits a
   * column into multiple gaps. Every slot produced by this package carries it;
   * it is optional only so hand-built slot arrays stay assignable.
   */
  columnIndex?: number;
}

/**
 * Page geometry for exclusion computation.
 */
export interface ExclusionPageGeometry {
  /** Base line width (inline size of a full column) in pixels. */
  lineWidth: number;
  /** Number of columns on the page. */
  lineCount: number;
  /** Column pitch (fontSize × line spacing) in pixels. */
  linePitch: number;
  /** Total content width in the block direction (px). */
  contentWidth: number;
  /**
   * Minimum vertical gap height usable for text (px).
   * @defaultValue `linePitch`
   */
  minGapHeight?: number;
}

/**
 * Slots and line widths computed by {@link ExclusionEngine.compute} and
 * {@link computeExclusionSlots}.
 */
export interface ExclusionResult {
  /**
   * Text placements in reading order. May hold more or fewer entries than the
   * page has columns; see {@link ExclusionEngine.compute}.
   */
  slots: readonly ColumnSlot[];
  /** Inline size of each slot, entry for entry, as the `lineWidths` input of `computeBreaks()`. */
  lineWidths: Float32Array;
  /**
   * Whether any column's slot coverage differs from the unobstructed layout
   * (one full-height slot per column). True also when a column is blocked
   * entirely and therefore produces no slot at all.
   */
  affected: boolean;
}

/**
 * Manages image exclusion zones for text layout on a page.
 *
 * Coordinate frames, in px:
 *
 * | Value | Origin | Grows toward |
 * | --- | --- | --- |
 * | `ImageRect.x`, `width` | left edge of the content area | right |
 * | `ImageRect.y`, `height` | top of the content area | down |
 * | `ColumnSlot.xPos` | right edge of the content area | left |
 * | `ColumnSlot.yStart`, `height` | top of the content area | down |
 *
 * Note that `ColumnSlot.xPos` is measured from the right edge while
 * `ImageRect.x` is measured from the left. {@link SpreadExclusionEngine}
 * takes its images from the right page's top-left corner instead.
 *
 * Computes per-column text placement by finding all contiguous
 * vertical gaps not occupied by any image. Each gap becomes a
 * layout slot with its own line width and rendering position.
 *
 * For a column partially blocked by an image, the engine produces
 * multiple slots (e.g. one above and one below the image), each with
 * its own line width entry. Slots are emitted in reading order: column
 * by column from the right, and within a column from the gap above the
 * image to the gap below it, so a column interrupted by an image is
 * read through before the next column starts. An image spanning the full
 * page width divides the page into tiers instead, read top tier first.
 *
 * @example
 * ```ts
 * const engine = new ExclusionEngine({
 *   lineWidth: 600,
 *   lineCount: 12,
 *   linePitch: 30.4,
 *   contentWidth: 380,
 * });
 *
 * engine.addImage({ x: 100, y: 50, width: 120, height: 160 });
 *
 * const { slots, lineWidths } = engine.compute();
 * const result = computeBreaks({ text, advances, lineWidth: 600, lineWidths });
 * // Render each line at slots[i].xPos, slots[i].yStart
 * ```
 */
export class ExclusionEngine {
  private geometry: ExclusionPageGeometry;
  private images: ImageRect[] = [];

  /**
   * Creates an engine for one page's geometry with an empty image set. The
   * geometry is retained by reference until {@link ExclusionEngine.setGeometry}
   * replaces it, so pass a value the caller will not mutate afterwards.
   *
   * @param geometry - Column count, pitch and content extent of the page.
   */
  constructor(geometry: ExclusionPageGeometry) {
    this.geometry = geometry;
  }

  /** Replaces page geometry (e.g. on resize). */
  setGeometry(geometry: ExclusionPageGeometry): void {
    this.geometry = geometry;
  }

  /** Returns the current page geometry. */
  getGeometry(): Readonly<ExclusionPageGeometry> {
    return this.geometry;
  }

  /**
   * Adds an image to the exclusion set.
   *
   * The engine keeps `rect` itself, not a copy, so later edits to the object
   * change the next {@link ExclusionEngine.compute} and
   * {@link ExclusionEngine.removeImage} needs that same object.
   *
   * @param rect - Image in content-area coordinates.
   */
  addImage(rect: ImageRect): void {
    this.images.push(rect);
  }

  /**
   * Removes an image previously passed to {@link ExclusionEngine.addImage}.
   *
   * Matches by object identity (`===`): a copy with equal fields is a different
   * image and is not removed.
   *
   * @param rect - The object that was added.
   * @returns Whether that object was in the set.
   */
  removeImage(rect: ImageRect): boolean {
    const idx = this.images.indexOf(rect);
    if (idx >= 0) {
      this.images.splice(idx, 1);
      return true;
    }
    return false;
  }

  /** Removes all images. */
  clearImages(): void {
    this.images.length = 0;
  }

  /** Returns the current list of images (read-only). */
  getImages(): readonly ImageRect[] {
    return this.images;
  }

  /** Returns the number of images. */
  get imageCount(): number {
    return this.images.length;
  }

  /**
   * Computes slots and line widths for the current images.
   *
   * For each physical column, finds **all** contiguous vertical gaps
   * not occupied by any image. Each gap becomes a separate slot.
   * Affected columns may produce several slots (and thus several
   * entries in `lineWidths`), or none at all when an image blocks the
   * whole column, so `slots.length` may be above or below `lineCount`
   * and a slot cannot be looked up by column index — read
   * {@link ColumnSlot.columnIndex} to recover the physical column.
   *
   * Slots come out in reading order: column by column from the right,
   * and every gap of a column top to bottom before the next column. A
   * page an image divides across its full width is read tier by tier
   * (see {@link pageTiers}).
   *
   * Every `lineWidths` entry is strictly positive: a gap with no usable
   * height produces no slot rather than a zero-width one.
   *
   * @returns Slots for rendering, line widths for `computeBreaks()`,
   *   and whether any column's slot coverage differs from the unobstructed
   *   layout (one full-height slot per column).
   * @throws RangeError if `lineWidth` or `linePitch` is not a finite number
   *   above 0, `lineCount` is not a non-negative integer, `contentWidth` or
   *   `minGapHeight` is not a finite number of at least 0, or an image has a
   *   non-finite `x`, `y` or margin or a negative or non-finite `width` or
   *   `height`. The geometry and images are checked here rather than when set.
   */
  compute(): ExclusionResult {
    validatePage('ExclusionEngine.compute', this.geometry, this.images);
    const { lineWidth, lineCount, linePitch, contentWidth } = this.geometry;
    const minGapHeight = this.geometry.minGapHeight ?? linePitch;
    const columns: ColumnGaps[] = [];
    let affected = false;

    for (let col = 0; col < lineCount; col++) {
      const column = columnGapsAt(
        col * linePitch,
        linePitch,
        col,
        contentWidth,
        lineWidth,
        this.images,
        minGapHeight,
      );
      if (column.obstructed) affected = true;
      columns.push(column);
    }

    const slots = orderGapsForReading(columns, lineWidth);
    const widths = new Float32Array(slots.length);
    for (let i = 0; i < slots.length; i++) {
      widths[i] = slots[i].height;
    }

    return { slots, lineWidths: widths, affected };
  }
}

/** Input of {@link computeExclusionSlots}: a page geometry plus the images placed on it. */
export interface ComputeExclusionSlotsInput extends ExclusionPageGeometry {
  /** Image rectangles in content-area coordinates. */
  images: readonly ImageRect[];
}

/**
 * Computes per-column text placement slots for images on a page.
 *
 * Convenience function equivalent to creating an {@link ExclusionEngine},
 * adding all images, and calling `compute()`. Prefer the class when
 * images are added/removed incrementally.
 *
 * @param options - Page geometry and image placements.
 * @returns Column slots for rendering, line widths for layout, and whether
 *   any column's slot coverage differs from the unobstructed layout.
 * @throws RangeError under the conditions of {@link ExclusionEngine.compute}.
 */
export function computeExclusionSlots(options: ComputeExclusionSlotsInput): ExclusionResult {
  const { images, ...geometry } = options;
  const engine = new ExclusionEngine(geometry);
  for (const img of images) {
    engine.addImage(img);
  }
  return engine.compute();
}

/** Usable gaps of one physical column, in top-to-bottom order. */
export interface ColumnGaps {
  /** Gaps text may occupy; empty when images block the whole column. */
  gaps: ColumnSlot[];
  /** Whether any image took inline space away from the column. */
  obstructed: boolean;
}

/** A horizontal tier of a page, between full-width cuts (inline px). */
export interface PageTier {
  /** Inline start of the tier. */
  top: number;
  /** Inline end of the tier. */
  bottom: number;
}

/**
 * Splits a page into tiers at the inline ranges images block in every column.
 *
 * A range divides the page only when every column with text has a gap on both
 * sides of it, as a figure spanning the full page width does; images that are
 * merely staggered across columns leave the page one tier.
 *
 * @param columns - Gaps of each physical column, top to bottom.
 * @param lineWidth - Full inline size of a column (px).
 * @returns Tiers top to bottom; a single tier over `lineWidth` when nothing divides the page.
 */
export function pageTiers(
  columns: readonly (readonly ColumnSlot[])[],
  lineWidth: number,
): PageTier[] {
  const texted = columns.filter((gaps) => gaps.length > 0);
  const spans = texted
    .flat()
    .map((gap) => [gap.yStart, gap.yStart + gap.height] as const)
    .sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [start, end] of spans) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }

  const tiers: PageTier[] = [];
  let top = 0;
  for (let i = 0; i + 1 < merged.length; i++) {
    const cutTop = merged[i][1];
    const cutBottom = merged[i + 1][0];
    const divides = texted.every(
      (gaps) =>
        gaps.some((gap) => gap.yStart + gap.height <= cutTop) &&
        gaps.some((gap) => gap.yStart >= cutBottom),
    );
    if (!divides) continue;
    tiers.push({ top, bottom: cutTop });
    top = cutBottom;
  }
  tiers.push({ top, bottom: lineWidth });
  return tiers;
}

/**
 * Flattens per-column gaps into the order a reader traverses them.
 *
 * Tiers are read top to bottom. Within a tier, columns are read from the right
 * and each column through all of its gaps before the next, so a line an image
 * interrupts continues past it in the same column. A fully blocked column
 * contributes nothing.
 */
function orderGapsForReading(columns: readonly ColumnGaps[], lineWidth: number): ColumnSlot[] {
  const tiers = pageTiers(
    columns.map((column) => column.gaps),
    lineWidth,
  );
  const slots: ColumnSlot[] = [];
  for (const tier of tiers) {
    for (const column of columns) {
      for (const gap of column.gaps) {
        if (gap.yStart >= tier.top && gap.yStart < tier.bottom) slots.push(gap);
      }
    }
  }
  return slots;
}

/**
 * Computes all usable vertical gaps in one column after subtracting every
 * overlapping image region. Returns one slot per gap (possibly several, or
 * none when the column is fully blocked), plus whether any image took inline
 * space away from the column — independent of how many gaps survived the
 * `minGapHeight` filter.
 *
 * @param xPos - Column's distance from the right content edge (px).
 * @param width - Column extent in the block direction (px).
 * @param columnIndex - Physical column index stamped on each slot.
 * @param contentW - Page content width (px).
 * @param lineWidth - Full inline size of the column (px).
 * @param images - Images in content-area coordinates.
 * @param minGapHeight - Smallest gap height kept as a slot (px).
 */
export function columnGapsAt(
  xPos: number,
  width: number,
  columnIndex: number,
  contentW: number,
  lineWidth: number,
  images: readonly ImageRect[],
  minGapHeight: number,
): ColumnGaps {
  // Column horizontal range (in content coords, measured from left)
  const colRight = contentW - xPos;
  const colLeft = colRight - width;

  // Collect vertical intervals of images overlapping this column (with margins)
  const intervals: [number, number][] = [];
  for (const img of images) {
    const bm = img.blockMargin ?? 0;
    const im = img.inlineMargin ?? 0;
    const effX = img.x - bm;
    const effW = img.width + bm * 2;
    if (overlapsRange(effX, effX + effW, colLeft, colRight)) {
      const top = Math.max(0, img.y - im);
      const bottom = Math.min(lineWidth, img.y + img.height + im);
      if (bottom > top) intervals.push([top, bottom]);
    }
  }

  if (intervals.length === 0) {
    return {
      gaps: [{ xPos, yStart: 0, height: lineWidth, columnIndex }],
      obstructed: false,
    };
  }

  // Merge overlapping intervals
  intervals.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [[intervals[0][0], intervals[0][1]]];
  for (let i = 1; i < intervals.length; i++) {
    const last = merged[merged.length - 1];
    if (intervals[i][0] <= last[1]) {
      last[1] = Math.max(last[1], intervals[i][1]);
    } else {
      merged.push([intervals[i][0], intervals[i][1]]);
    }
  }

  // Collect all gaps (above, between, below images).
  // A gap of zero (or negative) height is never emitted, even when
  // `minGapHeight` is 0 — `computeBreaks()` requires positive line widths.
  const gaps: ColumnSlot[] = [];
  let prevEnd = 0;
  for (const [top, bottom] of merged) {
    const gapH = top - prevEnd;
    if (gapH > 0 && gapH >= minGapHeight) {
      gaps.push({ xPos, yStart: prevEnd, height: gapH, columnIndex });
    }
    prevEnd = bottom;
  }
  const tailGap = lineWidth - prevEnd;
  if (tailGap > 0 && tailGap >= minGapHeight) {
    gaps.push({ xPos, yStart: prevEnd, height: tailGap, columnIndex });
  }

  return { gaps, obstructed: true };
}

// ── Spread (two-page) exclusion ──

/**
 * Geometry for a two-page spread in vertical writing mode.
 *
 * Both pages are assumed to have the same dimensions.
 * In `writing-mode: vertical-rl`, the right page comes first
 * (columns flow right-to-left), then the left page continues.
 */
export interface SpreadGeometry {
  /** Width of each page in pixels (both pages are the same width). */
  pageWidth: number;
  /** Horizontal padding on each side of each page (px). */
  paddingX: number;
  /** Vertical padding at the top of each page (px). */
  paddingY: number;
  /** Base line width (inline size of a full column) in pixels. */
  lineWidth: number;
  /** Column pitch (fontSize × lineHeight) in pixels. */
  linePitch: number;
}

/**
 * An image rectangle for {@link SpreadExclusionEngine}, positioned relative to
 * the **right page's top-left corner**, page padding included.
 *
 * This differs from {@link ImageRect}, whose origin is the content area inside
 * the padding: an image at `{ x: paddingX, y: paddingY }` here sits at
 * the content area's top-left corner. Negative `x` values indicate the image
 * extends into the left page. The engine handles the gutter (padding between
 * pages) automatically. {@link ImageOverlayRect} uses the same frame.
 */
export interface SpreadImageRect {
  /** Horizontal offset from the left edge of the right page (px); negative reaches the left page. */
  x: number;
  /** Vertical offset from the top of the right page (px). */
  y: number;
  /** Width in the block direction (px). */
  width: number;
  /** Height in the inline direction (px). */
  height: number;
  /** Margin in the inline direction (top/bottom in vertical-rl) in pixels. Applied to both sides. @defaultValue 0 */
  inlineMargin?: number;
  /** Margin in the block direction (left/right in vertical-rl) in pixels. Applied to both sides. @defaultValue 0 */
  blockMargin?: number;
}

/**
 * Result of spread exclusion computation.
 */
export interface SpreadExclusionResult {
  /** Slots for the right page. */
  rightSlots: readonly ColumnSlot[];
  /** Slots for the left page. */
  leftSlots: readonly ColumnSlot[];
  /**
   * Combined lineWidths for a single `computeBreaks()` call: one entry per
   * right-page slot, then one per left-page slot. The first `rightSlots.length`
   * entries belong to the right page.
   */
  lineWidths: Float32Array;
  /**
   * Whether any right-page column's slot coverage differs from the
   * unobstructed layout (one full-height slot per column). True also when a
   * column is blocked entirely and therefore produces no slot at all.
   */
  rightAffected: boolean;
  /** Same as {@link SpreadExclusionResult.rightAffected} for the left page. */
  leftAffected: boolean;
}

/** Images of one spread, split by page into each page's content-area coordinates. */
export interface SpreadPageImages {
  /** Images overlapping the right page. */
  right: ImageRect[];
  /** Images overlapping the left page. */
  left: ImageRect[];
}

/**
 * Distributes spread images to the pages they overlap, converting each from
 * right-page-relative coordinates to that page's content-area coordinates. An
 * image straddling the gutter lands on both pages.
 *
 * @param images - Images relative to the right page's top-left corner.
 * @param geometry - Page extent and padding of the spread.
 */
export function splitSpreadImages(
  images: readonly SpreadImageRect[],
  geometry: Pick<SpreadGeometry, 'pageWidth' | 'paddingX' | 'paddingY'>,
): SpreadPageImages {
  const { pageWidth, paddingX, paddingY } = geometry;
  const contentW = pageWidth - paddingX * 2;
  const pages: SpreadPageImages = { right: [], left: [] };
  for (const img of images) {
    // Convert from right-page-relative to content-area coordinates
    const cx = img.x - paddingX;
    const bm = img.blockMargin ?? 0;
    const baseProps = {
      y: img.y - paddingY,
      width: img.width,
      height: img.height,
      inlineMargin: img.inlineMargin,
      blockMargin: img.blockMargin,
    };

    // Right page: image overlaps if its right edge > 0 and left edge < contentW
    if (overlapsRange(cx - bm, cx + img.width + bm, 0, contentW)) {
      pages.right.push({ ...baseProps, x: cx });
    }

    // Left page: image extends past the right page's left edge (x < paddingX)
    // Coordinate conversion accounts for the gutter (both pages' inner padding)
    if (overlapsRange(img.x - bm, img.x + img.width + bm, Number.NEGATIVE_INFINITY, 0)) {
      pages.left.push({ ...baseProps, x: cx + pageWidth });
    }
  }
  return pages;
}

/**
 * Manages image exclusion across a two-page spread.
 *
 * Images are {@link SpreadImageRect}s, positioned relative to the right page's
 * top-left corner with page padding included (unlike {@link ExclusionEngine},
 * whose images start at the content area). The engine automatically converts
 * coordinates for the left page,
 * accounting for the gutter (page padding on inner edges).
 *
 * Text flows continuously from the right page to the left page.
 * The combined `lineWidths` can be passed directly to `computeBreaks()`
 * for a single layout pass across both pages.
 *
 * @example
 * ```ts
 * const spread = new SpreadExclusionEngine({
 *   pageWidth: 537,
 *   paddingX: 52,
 *   paddingY: 56,
 *   lineWidth: 676,
 *   linePitch: 30.4,
 * });
 *
 * // Image on the right page
 * spread.addImage({ x: 200, y: 100, width: 120, height: 160, inlineMargin: 16 });
 *
 * // Image straddling the gutter (negative x = left page)
 * spread.addImage({ x: -100, y: 300, width: 200, height: 100 });
 *
 * const { rightSlots, leftSlots, lineWidths } = spread.compute();
 * const result = computeBreaks({ text, advances, lineWidth: 676, lineWidths });
 *
 * // Split lines for rendering:
 * // Lines 0..rightSlots.length-1 → right page using rightSlots
 * // Lines rightSlots.length..     → left page using leftSlots
 * ```
 */
export class SpreadExclusionEngine {
  private geometry: SpreadGeometry;
  private images: SpreadImageRect[] = [];

  /**
   * Creates an engine for one spread's geometry with an empty image set. Column
   * counts are derived from the geometry on every {@link
   * SpreadExclusionEngine.compute} call, so only the geometry needs replacing on
   * resize. The value is retained by reference until
   * {@link SpreadExclusionEngine.setGeometry} replaces it.
   *
   * @param geometry - Page extent, padding and column pitch of the spread.
   */
  constructor(geometry: SpreadGeometry) {
    this.geometry = geometry;
  }

  /** Replaces spread geometry (e.g. on resize). */
  setGeometry(geometry: SpreadGeometry): void {
    this.geometry = geometry;
  }

  /** Returns the current spread geometry. */
  getGeometry(): Readonly<SpreadGeometry> {
    return this.geometry;
  }

  /**
   * Adds an image positioned relative to the right page's top-left corner.
   * Negative `x` values indicate the image extends into the left page.
   *
   * The engine keeps `rect` itself, not a copy, so later edits to the object
   * change the next {@link SpreadExclusionEngine.compute} and
   * {@link SpreadExclusionEngine.removeImage} needs that same object.
   *
   * @param rect - Image in right-page-corner coordinates, padding included.
   */
  addImage(rect: SpreadImageRect): void {
    this.images.push(rect);
  }

  /**
   * Removes an image previously passed to {@link SpreadExclusionEngine.addImage}.
   *
   * Matches by object identity (`===`): a copy with equal fields is a different
   * image and is not removed.
   *
   * @param rect - The object that was added.
   * @returns Whether that object was in the set.
   */
  removeImage(rect: SpreadImageRect): boolean {
    const idx = this.images.indexOf(rect);
    if (idx >= 0) {
      this.images.splice(idx, 1);
      return true;
    }
    return false;
  }

  /** Removes all images. */
  clearImages(): void {
    this.images.length = 0;
  }

  /** Returns the current list of images (read-only). */
  getImages(): readonly SpreadImageRect[] {
    return this.images;
  }

  /** Returns the number of images. */
  get imageCount(): number {
    return this.images.length;
  }

  /**
   * Computes exclusion slots and line widths for the full spread.
   *
   * Internally creates two {@link ExclusionEngine} instances (right and left page),
   * distributes images to the correct page with proper coordinate conversion
   * (accounting for page padding / gutter), and concatenates the results into
   * a single continuous `lineWidths` array.
   *
   * Each page also reports whether its slot coverage was changed by the images,
   * so callers can tell "no image effect" from "image effect that happens to
   * leave every surviving slot at full height".
   *
   * @throws RangeError if `pageWidth`, `lineWidth` or `linePitch` is not a
   *   finite number above 0, a padding is not a finite number of at least 0,
   *   the horizontal padding takes half the page width or more, or an image
   *   has a non-finite `x`, `y` or margin or a negative or non-finite `width`
   *   or `height`. The geometry and images are checked here rather than when set.
   */
  compute(): SpreadExclusionResult {
    const { pageWidth, paddingX, paddingY, lineWidth, linePitch } = this.geometry;
    const caller = 'SpreadExclusionEngine.compute';
    requirePositive(caller, 'pageWidth', pageWidth);
    requireNonNegative(caller, 'paddingX', paddingX);
    requireNonNegative(caller, 'paddingY', paddingY);
    requirePositive(caller, 'lineWidth', lineWidth);
    requirePositive(caller, 'linePitch', linePitch);
    if (paddingX * 2 >= pageWidth) {
      throw new RangeError(`${caller}: paddingX must be less than half of pageWidth`);
    }
    validateImages(caller, this.images);
    const contentW = pageWidth - paddingX * 2;
    // Same 0.5px tolerance as paginate(), so float error cannot lose a column.
    const slotsPerPage = Math.floor((contentW + 0.5) / linePitch);

    const pageGeometry: ExclusionPageGeometry = {
      lineWidth,
      lineCount: slotsPerPage,
      linePitch,
      contentWidth: contentW,
    };

    const pages = splitSpreadImages(this.images, this.geometry);
    const rightEngine = new ExclusionEngine(pageGeometry);
    const leftEngine = new ExclusionEngine(pageGeometry);
    for (const img of pages.right) rightEngine.addImage(img);
    for (const img of pages.left) leftEngine.addImage(img);

    const rightResult = rightEngine.compute();
    const leftResult = leftEngine.compute();

    // Concatenate: right page first, then left page (vertical-rl reading order)
    const totalLen = rightResult.lineWidths.length + leftResult.lineWidths.length;
    const lineWidths = new Float32Array(totalLen);
    lineWidths.set(rightResult.lineWidths, 0);
    lineWidths.set(leftResult.lineWidths, rightResult.lineWidths.length);

    return {
      rightSlots: rightResult.slots,
      leftSlots: leftResult.slots,
      lineWidths,
      rightAffected: rightResult.affected,
      leftAffected: leftResult.affected,
    };
  }
}
