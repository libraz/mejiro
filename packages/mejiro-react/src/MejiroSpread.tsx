import type {
  PageHeaderData,
  PageProgressionDirection,
  SelectionTrigger,
  TurnDirection,
} from '@libraz/mejiro';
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
  AXIS_SLOP_PX,
  createLongPress,
  type LongPress,
  type MejiroTapZones,
  type PageFurnitureText,
  type ResolvedPageFurniture,
  resolveTapZones,
  type TapZoneAction,
  tapZoneAt,
  turnDirectionOfDrag,
} from '@libraz/mejiro/render';
import {
  type ComponentPropsWithoutRef,
  type CSSProperties,
  forwardRef,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { useI18n } from './i18n.js';
import { joinClass } from './joinClass.js';
import { MejiroImagePlaceholder, OVERLAY_SELECTOR } from './MejiroImagePlaceholder.js';
import { MejiroPageView } from './MejiroPageView.js';
import { MejiroSelectionLayer } from './MejiroSelectionLayer.js';
import { sameAnchor } from './sameAnchor.js';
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
  /**
   * Highlight this rectangle belongs to. A tap inside it is reported through
   * {@link MejiroSpreadProps.onHighlightSelect}.
   */
  id?: string;
  /** Marks a rectangle of the selection being made rather than a saved highlight. */
  live?: boolean;
};

/** A reader-side highlight over a range of one chapter. */
export interface ReaderAnnotation {
  /** Identifier of the highlight; without one it is drawn but cannot be tapped. */
  id?: string;
  /** Note attached to the highlight; the reader's note editor opens with it. */
  note?: string;
  /** Zero-based index of the chapter the range lies in. */
  chapterIndex: number;
  /** Start of the highlighted range. */
  start: InChapterAnchor;
  /** End of the highlighted range. */
  end: InChapterAnchor;
  /** CSS colour of the highlight; the stylesheet's selection fill when absent. */
  color?: string;
}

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
  /**
   * Letter spacing in em, drawn as the `--mejiro-letter-spacing` custom property
   * on each page's content (omitted when 0). Defaults to `layout.typography.letterSpacing`.
   */
  letterSpacing?: number;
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
   * Called with the range while a selection drag or handle drag moves (in drag
   * order), and with `null` when a press on the text starts a new selection.
   */
  onSelectionChange?: (range: AnchorRange | null) => void;
  /**
   * How a selection starts. `'press'` starts it on any press on the text.
   * `'long-press'` starts it from a touch or pen held still for `LONG_PRESS_MS`
   * (a mouse still starts on press), anywhere {@link MejiroSpreadProps.anchorAtCoord}
   * finds text; the root then gets `.mejiro-reader-spread--selectable` and taps
   * are resolved by position with `tapZoneAt` rather than by the zone buttons.
   * @defaultValue 'press'
   */
  selectionTrigger?: SelectionTrigger;
  /**
   * Current selection. Together with {@link MejiroSpreadProps.layout}, draws a
   * handle at each end that drags only that end.
   */
  selection?: AnchorRange | null;
  /** Called once when a selection drag or a handle drag begins. */
  onSelectionStart?: () => void;
  /**
   * Called once when that drag ends, with the range it left, or `null` when
   * empty. The range is in drag order, not reading order: after a backward
   * drag, or a handle dragged past the other end, `end` lies before `start`.
   */
  onSelectionEnd?: (range: AnchorRange | null) => void;
  /**
   * Called, instead of the tap zone action, when a tap lands inside a
   * {@link MejiroSpreadProps.selectionRects} entry that carries an `id`.
   */
  onHighlightSelect?: (id: string) => void;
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
  onSwipe?: (direction: TurnDirection) => void;
  /**
   * Called when the user taps the center area without swiping, and when a
   * tap zone assigned `'chrome'` is activated.
   */
  onSurfaceTap?: () => void;
}

const CONTENT_SELECTOR = '.mejiro-reader-page-content';
const HANDLE_SELECTOR = '.mejiro-selection-handle';
/** Controls of their own that a selectable press must not start a selection on. */
/** Controls a tap on the page must leave to their own handlers. */
const INTERACTIVE_SELECTOR = `button, a, ${OVERLAY_SELECTOR}`;
const FOREIGN_SELECTOR = `a, button:not(.mejiro-reader-nav-zone), ${OVERLAY_SELECTOR}`;
/** Least horizontal travel of a press that counts as a swipe, in CSS pixels. */
const SWIPE_MIN_PX = 40;
/** How much longer than it is tall a swipe must be. */
const SWIPE_AXIS_RATIO = 1.4;
/** Side of a selection handle's square hit area, in CSS pixels. */
const HANDLE_HIT_PX = 44;

/** The page content element under a client point, if any. */
function contentAtPoint(root: HTMLElement, x: number, y: number): HTMLElement | null {
  for (const content of root.querySelectorAll<HTMLElement>(CONTENT_SELECTOR)) {
    const r = content.getBoundingClientRect();
    if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return content;
  }
  return null;
}

/** A client point in spread-local coordinates, with the page it falls on. */
function spreadPointAt(
  root: HTMLElement,
  x: number,
  y: number,
): { point: SpreadPoint; side: 'right' | 'left' } | null {
  const content = contentAtPoint(root, x, y);
  if (!content) return null;
  const pageEl = content.closest<HTMLElement>('.mejiro-reader-page');
  const isRight = pageEl?.classList.contains('mejiro-reader-page--right') ?? true;
  const rect = content.getBoundingClientRect();
  const offsetX = x - rect.left;
  return {
    point: { x: isRight ? offsetX : offsetX - rect.width, y: y - rect.top },
    side: isRight ? 'right' : 'left',
  };
}

/** A selection drag in progress; `fixed` stays put while the `moving` end follows the pointer. */
interface SelectionSession {
  kind: 'press' | 'long-press' | 'handle';
  pointerId: number;
  fixed: InChapterAnchor;
  moving: 'start' | 'end';
  range: AnchorRange | null;
}

/** A touch or pen press on text, waiting for the long press. */
interface PendingPress {
  anchor: InChapterAnchor;
  pointerId: number;
  el: HTMLElement;
  x: number;
  y: number;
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
    letterSpacing: letterSpacingProp,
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
    selectionTrigger = 'press',
    selection,
    onSelectionStart,
    onSelectionEnd,
    onHighlightSelect,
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
  const letterSpacing = letterSpacingProp ?? typography?.letterSpacing;
  const singlePage = spreadMode === 'single';
  const singleSide = singleSideProp ?? 'right';
  const selectionRef = useRef<SelectionSession | null>(null);
  const zones = resolveTapZones(tapZones, pageProgressionDirection);
  const selectionEnabled = interactive && anchorAtCoord != null && onSelectionChange != null;
  const selectable = selectionEnabled && selectionTrigger === 'long-press';
  const gestureRef = useRef<{ x: number; y: number } | null>(null);
  // Set when a press ends as a swipe, so the click that press produces is not a second turn.
  const swipedRef = useRef(false);
  // Set when a press ends as a selection or moves too far to be a tap; its click is dropped.
  const swallowClickRef = useRef(false);
  const pendingRef = useRef<PendingPress | null>(null);
  const pointerTypeRef = useRef('');
  const longPressRef = useRef<LongPress | null>(null);
  const fireRef = useRef<() => void>(() => {});
  const centerTurns = zones.center === 'next' || zones.center === 'prev';
  const gestureEnabled =
    interactive &&
    (onSwipe != null || onSurfaceTap != null || centerTurns || onHighlightSelect != null);

  function longPress(): LongPress {
    longPressRef.current ??= createLongPress(() => fireRef.current());
    return longPressRef.current;
  }
  useEffect(() => () => longPressRef.current?.dispose(), []);

  const handleRects = useMemo(
    () => (selectionEnabled && selection && layout ? layout.selectionRects(selection) : []),
    [selectionEnabled, selection, layout],
  );

  function runTapAction(action: TapZoneAction): void {
    if (action === 'chrome') onSurfaceTap?.();
    else if (action === 'next') onNext?.();
    else if (action === 'prev') onPrev?.();
  }

  /** Id of the tappable highlight under a client point, if any. */
  function highlightAt(root: HTMLElement, x: number, y: number): string | null {
    const hit = spreadPointAt(root, x, y);
    if (!hit) return null;
    const { point, side } = hit;
    for (const r of visibleRects ?? []) {
      if (r.id == null || r.side !== side) continue;
      if (
        point.x >= r.x &&
        point.x <= r.x + r.width &&
        point.y >= r.y &&
        point.y <= r.y + r.height
      ) {
        return r.id;
      }
    }
    return null;
  }

  /** A tap: a highlight under it wins, then the zone action (by position when `byZone`, else the centre's). */
  function tapAt(root: HTMLElement, x: number, y: number, byZone: boolean): void {
    const id = onHighlightSelect ? highlightAt(root, x, y) : null;
    if (id != null) {
      onHighlightSelect?.(id);
      return;
    }
    if (!byZone) {
      runTapAction(zones.center);
      return;
    }
    const r = root.getBoundingClientRect();
    runTapAction(tapZoneAt((x - r.left) / r.width, zones));
  }

  function handleGesturePointerDown(e: ReactPointerEvent<HTMLDivElement>): void {
    swipedRef.current = false;
    if (!isPrimaryPointerPress(e)) return;
    // A press on an overlay drags, resizes or removes it; it is never a page turn.
    if ((e.target as HTMLElement | null)?.closest(OVERLAY_SELECTOR)) return;
    gestureRef.current = { x: e.clientX, y: e.clientY };
  }

  function handleGesturePointerUp(e: ReactPointerEvent<HTMLDivElement>): void {
    const start = gestureRef.current;
    gestureRef.current = null;
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (ax >= SWIPE_MIN_PX && ax >= ay * SWIPE_AXIS_RATIO) {
      swipedRef.current = true;
      onSwipe?.(turnDirectionOfDrag(dx, pageProgressionDirection));
      return;
    }
    // A selectable spread resolves taps from the click, by position.
    if (!selectable && ax < AXIS_SLOP_PX && ay < AXIS_SLOP_PX) {
      // Only treat as surface tap if the press landed on a neutral zone
      // (the spread or pages themselves, not the buttons / overlays).
      const target = e.target as HTMLElement | null;
      if (target?.closest(INTERACTIVE_SELECTOR)) return;
      tapAt(e.currentTarget, e.clientX, e.clientY, false);
    }
  }

  function handleClickCapture(e: ReactMouseEvent<HTMLDivElement>): void {
    const fired = longPressRef.current?.takeClick() ?? false;
    const swallow = fired || swallowClickRef.current || swipedRef.current;
    swallowClickRef.current = false;
    swipedRef.current = false;
    if (!swallow) return;
    e.preventDefault();
    e.stopPropagation();
  }

  function handleSelectableClick(e: ReactMouseEvent<HTMLDivElement>): void {
    // A zone button reached from the keyboard runs its own action.
    if ((e.target as HTMLElement | null)?.closest(INTERACTIVE_SELECTOR)) return;
    tapAt(e.currentTarget, e.clientX, e.clientY, true);
  }

  function handleContextMenu(e: ReactMouseEvent<HTMLDivElement>): void {
    if (pointerTypeRef.current !== 'touch' && pointerTypeRef.current !== 'pen') return;
    e.preventDefault();
    if (pendingRef.current) longPress().menu();
  }

  // By coordinates, not by target: once the spread captures the pointer, every
  // event targets the spread root, which no page content is an ancestor of.
  function resolvePointer(e: ReactPointerEvent<HTMLDivElement>): InChapterAnchor | null {
    if (!anchorAtCoord) return null;
    const hit = spreadPointAt(e.currentTarget, e.clientX, e.clientY);
    return hit ? anchorAtCoord(hit.point) : null;
  }

  function startSession(el: HTMLElement, session: SelectionSession): void {
    selectionRef.current = session;
    el.setPointerCapture(session.pointerId);
    onSelectionStart?.();
  }

  fireRef.current = () => {
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (!pending || selectionRef.current) return;
    const { anchor } = pending;
    const range = {
      start: anchor,
      end: { paragraphIndex: anchor.paragraphIndex, charIndex: anchor.charIndex + 1 },
    };
    gestureRef.current = null;
    startSession(pending.el, {
      kind: 'long-press',
      pointerId: pending.pointerId,
      fixed: anchor,
      moving: 'end',
      range,
    });
    onSelectionChange?.(range);
  };

  function startHandleDrag(e: ReactPointerEvent<HTMLDivElement>, handle: HTMLElement): void {
    if (!selection) return;
    const moving = handle.classList.contains('mejiro-selection-handle--start') ? 'start' : 'end';
    e.preventDefault();
    startSession(e.currentTarget, {
      kind: 'handle',
      pointerId: e.pointerId,
      fixed: moving === 'start' ? selection.end : selection.start,
      moving,
      range: selection,
    });
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>): void {
    if (selectionRef.current) return;
    const target = e.target as HTMLElement | null;
    const handle = target?.closest<HTMLElement>(HANDLE_SELECTOR);
    if (handle) {
      startHandleDrag(e, handle);
      return;
    }
    if (selectable) {
      if (!isPrimaryPointerPress(e) || target?.closest(FOREIGN_SELECTOR)) return;
    } else if (!target?.closest(CONTENT_SELECTOR)) {
      // Only a press on the text starts a selection; buttons and overlays keep theirs.
      return;
    }
    const anchor = resolvePointer(e);
    if (!anchor) return;
    if (selectable && (e.pointerType === 'touch' || e.pointerType === 'pen')) {
      const { pointerId, clientX: x, clientY: y } = e;
      pendingRef.current = { anchor, pointerId, el: e.currentTarget, x, y };
      longPress().down(x, y);
      return;
    }
    e.preventDefault();
    startSession(e.currentTarget, {
      kind: 'press',
      pointerId: e.pointerId,
      fixed: anchor,
      moving: 'end',
      range: null,
    });
    onSelectionChange?.(null);
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>): void {
    const pending = pendingRef.current;
    if (pending && e.pointerId === pending.pointerId) {
      longPress().move(e.clientX, e.clientY);
      // A press that moved far enough to have an axis is a drag, never a long press or a tap.
      if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) >= AXIS_SLOP_PX) {
        pendingRef.current = null;
        swallowClickRef.current = true;
      }
    }
    const session = selectionRef.current;
    if (!session || e.pointerId !== session.pointerId) return;
    const end = resolvePointer(e);
    if (!end || sameAnchor(end, session.fixed)) return;
    const range =
      session.moving === 'end' ? { start: session.fixed, end } : { start: end, end: session.fixed };
    session.range = range;
    onSelectionChange?.(range);
  }

  function endPress(e: ReactPointerEvent<HTMLDivElement>): void {
    if (pendingRef.current?.pointerId !== e.pointerId) return;
    pendingRef.current = null;
    longPressRef.current?.end();
  }

  // The one teardown path: pointerup, pointercancel and lost capture all end here, once.
  function endSelection(e: ReactPointerEvent<HTMLDivElement>): void {
    const session = selectionRef.current;
    if (!session || e.pointerId !== session.pointerId) return;
    selectionRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const { range } = session;
    const empty = range == null || sameAnchor(range.start, range.end);
    if (session.kind !== 'press' || (selectable && !empty)) swallowClickRef.current = true;
    onSelectionEnd?.(empty ? null : range);
  }

  /** Whether the press `e` ends belongs to a selection that keeps it from being a swipe or a tap. */
  function ownedBySelection(e: ReactPointerEvent<HTMLDivElement>): boolean {
    const session = selectionRef.current;
    if (!session || session.pointerId !== e.pointerId) return false;
    return selectable || session.kind === 'handle';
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

  // Centred on the top of the first rectangle or the bottom of the last.
  const renderHandle = (which: 'start' | 'end', side: 'right' | 'left'): ReactNode => {
    const r = which === 'start' ? handleRects[0] : handleRects[handleRects.length - 1];
    if (!r || r.side !== side || (spreadIndex != null && r.spreadIndex !== spreadIndex)) {
      return null;
    }
    const cx = r.x + r.width / 2;
    const cy = which === 'start' ? r.y : r.y + r.height;
    const half = HANDLE_HIT_PX / 2;
    const style: CSSProperties = {
      position: 'absolute',
      top: cy - half,
      width: HANDLE_HIT_PX,
      height: HANDLE_HIT_PX,
      ...(side === 'right' ? { left: cx - half } : { right: -cx - half }),
    };
    return (
      <button
        key={`handle-${which}`}
        type="button"
        className={`mejiro-selection-handle mejiro-selection-handle--${which}`}
        aria-label={messages[which === 'start' ? 'selectionHandleStart' : 'selectionHandleEnd']}
        style={style}
      />
    );
  };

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
              letterSpacing={letterSpacing}
              className="mejiro-reader-page-content"
              style={contentStyle}
            />
            {visibleRects && visibleRects.length > 0 && (
              <MejiroSelectionLayer rects={visibleRects} side={side} />
            )}
            {renderHandle('start', side)}
            {renderHandle('end', side)}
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
    swallowClickRef.current = false;
    pointerTypeRef.current = e.pointerType;
    if (gestureEnabled) handleGesturePointerDown(e);
    if (selectionEnabled) handlePointerDown(e);
  }
  function combinedPointerUp(e: ReactPointerEvent<HTMLDivElement>): void {
    endPress(e);
    if (gestureEnabled && !ownedBySelection(e)) handleGesturePointerUp(e);
    else gestureRef.current = null;
    endSelection(e);
  }
  // A cancelled press is neither a tap nor a swipe.
  function combinedPointerCancel(e: ReactPointerEvent<HTMLDivElement>): void {
    endPress(e);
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
      className={joinClass('mejiro-reader-book', className)}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: routes a tap on the text to its tap zone; the zone buttons serve the keyboard */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: see above */}
      <div
        className={`mejiro-reader-spread${turning ? ' is-turning' : ''}${singlePage ? ' mejiro-reader-spread--single' : ''}${selectable ? ' mejiro-reader-spread--selectable' : ''}`}
        onPointerDown={useCombined ? combinedPointerDown : undefined}
        onPointerMove={useCombined ? handlePointerMove : undefined}
        onPointerUp={useCombined ? combinedPointerUp : undefined}
        onPointerCancel={useCombined ? combinedPointerCancel : undefined}
        onLostPointerCapture={selectionEnabled ? endSelection : undefined}
        onClickCapture={useCombined ? handleClickCapture : undefined}
        onClick={selectable ? handleSelectableClick : undefined}
        onContextMenu={selectable ? handleContextMenu : undefined}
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
