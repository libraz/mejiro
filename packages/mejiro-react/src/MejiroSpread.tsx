import type { PageHeaderData, PageProgressionDirection } from '@libraz/mejiro';
import type {
  AnchorRange,
  AnchorRect,
  ChapterLayout,
  InChapterAnchor,
  SpreadPoint,
  SpreadResult,
} from '@libraz/mejiro/book';
import {
  type FontFamily,
  isPrimaryPointerPress,
  normalizeFontFamily,
} from '@libraz/mejiro/browser';
import {
  type MejiroTapZones,
  type PageFurnitureText,
  type ResolvedPageFurniture,
  resolveTapZones,
  type TapZoneAction,
  turnDirectionOfDrag,
} from '@libraz/mejiro/render';
import {
  type ComponentPropsWithoutRef,
  type CSSProperties,
  forwardRef,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useRef,
} from 'react';
import { useI18n } from './i18n.js';
import { MejiroImagePlaceholder } from './MejiroImagePlaceholder.js';
import { MejiroPageView } from './MejiroPageView.js';
import { MejiroSelectionLayer } from './MejiroSelectionLayer.js';
import type { Annotation } from './useAnnotations.js';
import { type MultiImageItem, overlayPageSide } from './useImageOverlay.js';
import type { ResolvedSpreadMode } from './useSpread.js';

export type { PageHeaderData };

/**
 * A selection rectangle from `ChapterLayout.selectionRects`, optionally
 * carrying its own CSS fill colour.
 */
export type SelectionRect = AnchorRect & {
  /** CSS colour filling this rectangle; the stylesheet's selection fill when absent. */
  color?: string;
};

/** The part of an {@link Annotation} a reader needs to draw it as a highlight. */
export type ReaderAnnotation = Pick<Annotation, 'chapterIndex' | 'start' | 'end' | 'color'>;

/** Props for {@link MejiroSpread}; other `div` attributes go to the root element. */
export interface MejiroSpreadProps extends ComponentPropsWithoutRef<'div'> {
  /** Spread data to render. */
  spread: SpreadResult;
  /**
   * Layout the spread comes from. When given, its `geometry` and `typography`
   * supply every page-size and font prop left unset.
   */
  layout?: ChapterLayout;
  /** Page width (px). Defaults to `layout.geometry.pageWidth`. */
  pageWidth?: number;
  /** Page height (px). Defaults to `layout.geometry.pageHeight`. */
  pageHeight?: number;
  /** Content area height (px). Defaults to `layout.geometry.contentHeight`. */
  contentHeight?: number;
  /** CSS font family applied to the content. Defaults to `layout.typography.fontFamily`. */
  fontFamily?: FontFamily;
  /** Font size (px). Defaults to `layout.typography.fontSize`. */
  fontSize?: number;
  /** Line spacing multiplier. Defaults to `layout.typography.lineSpacing`. */
  lineSpacing?: number;
  /** Animate the page turn. */
  turning?: boolean;
  /** Header data for the right page. */
  rightHeader?: PageHeaderData;
  /** Header data for the left page. */
  leftHeader?: PageHeaderData;
  /**
   * Image overlays on the current spread, relative to the right page. In
   * single spread mode, only those whose centre lies on the page shown are drawn.
   */
  images?: readonly MultiImageItem[];
  /**
   * Force slot-mode rendering on both pages. When omitted, each page falls
   * through to {@link MejiroPageView}'s automatic choice: slot mode for pages
   * with images, native `writing-mode: vertical-rl` otherwise.
   */
  slotMode?: boolean;
  /**
   * Direction in which pages advance; decides which swipe is `'next'` and the
   * default tap zone actions. @defaultValue 'rtl'
   */
  pageProgressionDirection?: PageProgressionDirection;
  /** Width and actions of the left, right and centre tap zones. Defaults follow the progression direction. */
  tapZones?: MejiroTapZones;
  /**
   * Header and footer text of the right page. A header replaces the default
   * running head unless {@link MejiroSpreadProps.renderPageHeader} is given.
   */
  rightFurniture?: ResolvedPageFurniture;
  /** Header and footer text of the left page; see {@link MejiroSpreadProps.rightFurniture}. */
  leftFurniture?: ResolvedPageFurniture;
  /**
   * Whether the spread takes input. `false` draws no navigation zones and
   * attaches no gestures or selection, and hides the root from assistive
   * technology and focus (for a decorative copy). @defaultValue true
   */
  interactive?: boolean;
  /** Custom renderer for per-page headers; takes precedence over furniture headers. */
  renderPageHeader?: (side: 'right' | 'left', header: PageHeaderData) => ReactNode;
  /** Custom indicator placed inside the spread (e.g. {@link MejiroPageIndicator}). */
  indicator?: ReactNode;
  /** Called when the previous-page zone is clicked. */
  onPrev?: () => void;
  /** Called when the next-page zone is clicked. */
  onNext?: () => void;
  /** Pointer-down on an image overlay. */
  onImagePointerDown?: (id: string, e: ReactPointerEvent) => void;
  /** Pointer-down on an image resize handle. */
  onImageResizePointerDown?: (id: string, e: ReactPointerEvent) => void;
  /** Image overlay close button. */
  onImageClose?: (id: string) => void;
  /**
   * Resolves a spread-local point to an in-chapter anchor.
   * Typically `(point) => layout.anchorAtCoord(spreadIndex, point)`. When provided
   * together with {@link MejiroSpreadProps.onSelectionChange}, the spread
   * enables pointer-drag selection on the page content area.
   */
  anchorAtCoord?: (point: SpreadPoint) => InChapterAnchor | null;
  /**
   * Zero-based index of the spread being rendered. Rectangles passed through
   * {@link MejiroSpreadProps.selectionRects} carry spread-local coordinates,
   * so this is what scopes them to this spread. When omitted, every supplied
   * rectangle is painted.
   */
  spreadIndex?: number;
  /**
   * Selection rectangles to render as a highlight overlay. Compute via
   * {@link ChapterLayout.selectionRects}. Entries whose `spreadIndex` differs
   * from {@link MejiroSpreadProps.spreadIndex} are ignored. An entry may carry
   * a `color` that becomes that rectangle's fill.
   */
  selectionRects?: readonly SelectionRect[];
  /**
   * Called when the user drags-selects text on the spread.
   * Called with `null` on a single-click (caret) where start equals end.
   */
  onSelectionChange?: (range: AnchorRange | null) => void;
  /**
   * `'single'` renders one page of the spread (centered), chosen by
   * {@link MejiroSpreadProps.singleSide}; `'double'` renders both. Use
   * `'single'` for portrait viewports or when a reader opts into single-page
   * mode. @defaultValue 'double'
   */
  spreadMode?: ResolvedSpreadMode;
  /**
   * Page of the spread shown in single spread mode, as `useSpread` reports it
   * in `singleSide`; `null` (what `useSpread` reports in double mode) shows the
   * right page. @defaultValue 'right'
   */
  singleSide?: 'right' | 'left' | null;
  /**
   * Called when the user makes a quick swipe gesture on the spread.
   * The direction follows {@link MejiroSpreadProps.pageProgressionDirection}:
   * with `'rtl'` a rightward swipe is `'next'`, with `'ltr'` a leftward one.
   */
  onSwipe?: (direction: 'next' | 'prev') => void;
  /**
   * Called when the user taps the center area without swiping, and when a
   * tap zone assigned `'chrome'` is activated.
   */
  onSurfaceTap?: () => void;
}

const OVERLAY_SELECTOR = '.mejiro-reader-image-overlay';
const CONTENT_SELECTOR = '.mejiro-reader-page-content';

/** The page content element under a client point, if any. */
function contentAtPoint(root: HTMLElement, x: number, y: number): HTMLElement | null {
  for (const content of root.querySelectorAll<HTMLElement>(CONTENT_SELECTOR)) {
    const r = content.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return content;
  }
  return null;
}

const ZONE_LABEL_KEYS = {
  next: 'nextSpread',
  prev: 'prevSpread',
  chrome: 'toggleChrome',
} as const;

/** Class naming where a zone sits, only for placements the stylesheet's `--prev` / `--next` do not already imply. */
function zoneSideClass(side: 'left' | 'right', action: TapZoneAction): string {
  if ((side === 'left' && action === 'next') || (side === 'right' && action === 'prev')) return '';
  return ` mejiro-reader-nav-zone--${side}`;
}

function furnitureLine(kind: 'header' | 'footer', text: PageFurnitureText): ReactNode {
  return (
    <div className={`mejiro-reader-page-furniture mejiro-reader-page-furniture--${kind}`}>
      <span className="mejiro-reader-page-furniture-left">{text.left}</span>
      <span className="mejiro-reader-page-furniture-right">{text.right}</span>
    </div>
  );
}

function defaultHeader(data: PageHeaderData): ReactNode {
  return (
    <div className="mejiro-reader-page-header">
      <span className="mejiro-reader-page-header-title">{data.title ?? ''}</span>
      <span className="mejiro-reader-page-header-num">
        {data.pageNumber != null ? String(data.pageNumber) : ''}
      </span>
    </div>
  );
}

/**
 * Renders a two-page spread (or one page of it in single spread mode) with the
 * book frame, page chrome, navigation zones, and image overlays. Used inside
 * `mejiro-reader-surface`.
 */
export const MejiroSpread = forwardRef<HTMLDivElement, MejiroSpreadProps>(function MejiroSpread(
  {
    spread,
    layout,
    pageWidth: pageWidthProp,
    pageHeight: pageHeightProp,
    contentHeight: contentHeightProp,
    fontFamily: fontFamilyProp,
    fontSize: fontSizeProp,
    lineSpacing: lineSpacingProp,
    turning = false,
    rightHeader = {},
    leftHeader = {},
    images = [],
    slotMode,
    pageProgressionDirection = 'rtl',
    tapZones,
    rightFurniture,
    leftFurniture,
    interactive = true,
    renderPageHeader,
    indicator,
    onPrev,
    onNext,
    onImagePointerDown,
    onImageResizePointerDown,
    onImageClose,
    anchorAtCoord,
    spreadIndex,
    selectionRects,
    onSelectionChange,
    spreadMode = 'double',
    singleSide: singleSideProp,
    onSwipe,
    onSurfaceTap,
    className,
    ...rest
  },
  ref,
): ReactNode {
  const messages = useI18n();
  const geometry = layout?.geometry;
  const typography = layout?.typography;
  const pageWidth = pageWidthProp ?? geometry?.pageWidth;
  const pageHeight = pageHeightProp ?? geometry?.pageHeight;
  const contentHeight = contentHeightProp ?? geometry?.contentHeight;
  const fontFamily = fontFamilyProp ?? typography?.fontFamily;
  const fontSize = fontSizeProp ?? typography?.fontSize;
  const lineSpacing = lineSpacingProp ?? typography?.lineSpacing;
  const singlePage = spreadMode === 'single';
  const singleSide = singleSideProp ?? 'right';
  const selectionRef = useRef<{ start: InChapterAnchor; pointerId: number } | null>(null);
  const zones = resolveTapZones(tapZones, pageProgressionDirection);
  const selectionEnabled = interactive && anchorAtCoord != null && onSelectionChange != null;
  const gestureRef = useRef<{ x: number; y: number; t: number } | null>(null);
  // Set when a press ends as a swipe, so the click that press produces is not a second turn.
  const swipedRef = useRef(false);
  const centerTurns = zones.center === 'next' || zones.center === 'prev';
  const gestureEnabled = interactive && (onSwipe != null || onSurfaceTap != null || centerTurns);
  const SWIPE_THRESHOLD = 40;
  const TAP_MOVE_THRESHOLD = 8;

  function handleGesturePointerDown(e: ReactPointerEvent<HTMLDivElement>): void {
    if (!gestureEnabled) return;
    swipedRef.current = false;
    if (!isPrimaryPointerPress(e)) return;
    // A press on an overlay drags, resizes or removes it; it is never a page turn.
    if ((e.target as HTMLElement | null)?.closest(OVERLAY_SELECTOR)) return;
    gestureRef.current = { x: e.clientX, y: e.clientY, t: Date.now() };
  }

  function handleGesturePointerUp(e: ReactPointerEvent<HTMLDivElement>): void {
    if (!gestureEnabled) return;
    const start = gestureRef.current;
    gestureRef.current = null;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (ax >= SWIPE_THRESHOLD && ax >= ay * 1.4) {
      swipedRef.current = true;
      onSwipe?.(turnDirectionOfDrag(dx, pageProgressionDirection));
      return;
    }
    if (ax < TAP_MOVE_THRESHOLD && ay < TAP_MOVE_THRESHOLD) {
      // Only treat as surface tap if the press landed on a neutral zone
      // (the spread or pages themselves, not the buttons / overlays).
      const target = e.target as HTMLElement | null;
      if (target?.closest(`button, a, ${OVERLAY_SELECTOR}`)) return;
      if (zones.center === 'chrome') onSurfaceTap?.();
      else if (zones.center === 'next') onNext?.();
      else if (zones.center === 'prev') onPrev?.();
    }
  }

  function suppressSwipeClick(e: ReactMouseEvent<HTMLDivElement>): void {
    if (!swipedRef.current) return;
    swipedRef.current = false;
    e.preventDefault();
    e.stopPropagation();
  }

  // By coordinates, not by target: once the spread captures the pointer, every
  // event targets the spread root, which no page content is an ancestor of.
  function resolvePointer(e: ReactPointerEvent<HTMLDivElement>): InChapterAnchor | null {
    if (!anchorAtCoord) return null;
    const content = contentAtPoint(e.currentTarget, e.clientX, e.clientY);
    if (!content) return null;
    const pageEl = content.closest<HTMLElement>('.mejiro-reader-page');
    const isRight = pageEl?.classList.contains('mejiro-reader-page--right') ?? true;
    const rect = content.getBoundingClientRect();
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;
    const spreadX = isRight ? offsetX : offsetX - rect.width;
    return anchorAtCoord({ x: spreadX, y: offsetY });
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>): void {
    if (!selectionEnabled || selectionRef.current) return;
    // Only a press on the text starts a selection; buttons and overlays keep theirs.
    if (!(e.target as HTMLElement | null)?.closest(CONTENT_SELECTOR)) return;
    const anchor = resolvePointer(e);
    if (!anchor) return;
    e.preventDefault();
    selectionRef.current = { start: anchor, pointerId: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
    onSelectionChange?.(null);
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>): void {
    const session = selectionRef.current;
    if (!session || e.pointerId !== session.pointerId) return;
    const end = resolvePointer(e);
    if (!end) return;
    const { start } = session;
    if (end.paragraphIndex === start.paragraphIndex && end.charIndex === start.charIndex) return;
    onSelectionChange?.({ start, end });
  }

  // The one teardown path: pointerup, pointercancel and lost capture all end here, once.
  function endSelection(e: ReactPointerEvent<HTMLDivElement>): void {
    const session = selectionRef.current;
    if (!session || e.pointerId !== session.pointerId) return;
    selectionRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  }

  const contentStyle: CSSProperties = { height: contentHeight };
  if (fontFamily) contentStyle.fontFamily = normalizeFontFamily(fontFamily);
  if (fontSize != null) contentStyle.fontSize = fontSize;
  if (lineSpacing != null) contentStyle.lineHeight = String(lineSpacing);

  // Selection rectangles are spread-local, so painting an entry that belongs
  // to another spread would place it over unrelated text.
  const visibleRects =
    selectionRects && spreadIndex != null
      ? selectionRects.filter((r) => r.spreadIndex === spreadIndex)
      : selectionRects;

  // Image rects are relative to the right page, so both pages' overlays hang off
  // it; a page shown alone hosts only its own, the left one shifted a page width.
  const imageSide = singlePage ? singleSide : 'right';
  const hostedImages = singlePage
    ? images.filter((item) => overlayPageSide(item.rect) === singleSide)
    : images;
  const hasImages = hostedImages.length > 0;

  const renderPage = (side: 'right' | 'left'): ReactNode => {
    const isRight = side === 'right';
    const hostsImages = side === imageSide;
    const result = isRight ? spread.right : spread.left;
    const header = isRight ? rightHeader : leftHeader;
    const furniture = isRight ? rightFurniture : leftFurniture;
    const furnitureHeader = renderPageHeader ? null : (furniture?.header ?? null);
    const pageKey = `${side}-${header.pageNumber ?? 'blank'}`;
    const pageStyle: CSSProperties = {
      width: pageWidth,
      height: pageHeight,
    };
    if (hostsImages && hasImages) pageStyle.overflow = 'visible';

    return (
      <div
        key={pageKey}
        className={`mejiro-reader-page mejiro-reader-page--${side}`}
        style={pageStyle}
      >
        {furnitureHeader == null && <div className="mejiro-reader-page-rule" />}
        {renderPageHeader
          ? renderPageHeader(side, header)
          : furnitureHeader
            ? furnitureLine('header', furnitureHeader)
            : defaultHeader(header)}
        <div className="mejiro-reader-page-viewport">
          <div className="mejiro-reader-page-clip" style={{ height: contentHeight }}>
            <MejiroPageView
              key={pageKey}
              result={result}
              slotMode={slotMode}
              fontFamily={fontFamily}
              lineSpacing={lineSpacing}
              className="mejiro-reader-page-content"
              style={contentStyle}
            />
            {visibleRects && visibleRects.length > 0 && (
              <MejiroSelectionLayer rects={visibleRects} side={side} />
            )}
          </div>
        </div>
        {furniture?.footer && furnitureLine('footer', furniture.footer)}
        {hostsImages &&
          hostedImages.map((item) => (
            <MejiroImagePlaceholder
              key={item.id}
              rect={isRight ? item.rect : { ...item.rect, x: item.rect.x + (pageWidth ?? 0) }}
              onOverlayPointerDown={(e) => onImagePointerDown?.(item.id, e)}
              onResizePointerDown={(e) => onImageResizePointerDown?.(item.id, e)}
              onClose={() => onImageClose?.(item.id)}
            />
          ))}
      </div>
    );
  };

  function combinedPointerDown(e: ReactPointerEvent<HTMLDivElement>): void {
    if (gestureEnabled) handleGesturePointerDown(e);
    if (selectionEnabled) handlePointerDown(e);
  }
  function combinedPointerUp(e: ReactPointerEvent<HTMLDivElement>): void {
    if (gestureEnabled) handleGesturePointerUp(e);
    endSelection(e);
  }
  // A cancelled press is neither a tap nor a swipe.
  function combinedPointerCancel(e: ReactPointerEvent<HTMLDivElement>): void {
    gestureRef.current = null;
    endSelection(e);
  }

  const useCombined = selectionEnabled || gestureEnabled;

  const renderZone = (side: 'left' | 'right'): ReactNode => {
    const action = zones[side];
    if (!interactive || zones.sideRatio <= 0 || action === 'none') return null;
    if (action === 'chrome' && onSurfaceTap == null) return null;
    const onClick = action === 'next' ? onNext : action === 'prev' ? onPrev : onSurfaceTap;
    return (
      <button
        type="button"
        aria-label={messages[ZONE_LABEL_KEYS[action]]}
        className={`mejiro-reader-nav-zone mejiro-reader-nav-zone--${action}${zoneSideClass(side, action)}`}
        style={
          tapZones
            ? ({
                '--mejiro-tap-zone-width': `${Math.round(zones.sideRatio * 10000) / 100}%`,
              } as CSSProperties)
            : undefined
        }
        onClick={onClick}
      />
    );
  };

  return (
    <div
      {...rest}
      {...(interactive ? {} : { 'aria-hidden': true, inert: true })}
      ref={ref}
      className={className ? `mejiro-reader-book ${className}` : 'mejiro-reader-book'}
    >
      <div
        className={`mejiro-reader-spread${turning ? ' is-turning' : ''}${singlePage ? ' mejiro-reader-spread--single' : ''}`}
        onPointerDown={useCombined ? combinedPointerDown : undefined}
        onPointerMove={useCombined ? handlePointerMove : undefined}
        onPointerUp={useCombined ? combinedPointerUp : undefined}
        onPointerCancel={useCombined ? combinedPointerCancel : undefined}
        onLostPointerCapture={selectionEnabled ? endSelection : undefined}
        onClickCapture={gestureEnabled ? suppressSwipeClick : undefined}
      >
        {renderPage(singlePage ? singleSide : 'right')}
        {!singlePage && renderPage('left')}
        {renderZone('right')}
        {renderZone('left')}
        {indicator}
      </div>
    </div>
  );
});
