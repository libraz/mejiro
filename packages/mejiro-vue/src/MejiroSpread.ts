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
  type MejiroTapZones,
  type PageFurnitureText,
  type ResolvedPageFurniture,
  resolveTapZones,
  type TapZoneAction,
  tapZoneAt,
  turnDirectionOfDrag,
} from '@libraz/mejiro/render';
import {
  computed,
  defineComponent,
  getCurrentInstance,
  h,
  onBeforeUnmount,
  type PropType,
  type SlotsType,
  toRaw,
  type VNode,
} from 'vue';
import { useI18n } from './i18n.js';
import { MejiroImagePlaceholder } from './MejiroImagePlaceholder.js';
import { MejiroPageView } from './MejiroPageView.js';
import { MejiroSelectionLayer } from './MejiroSelectionLayer.js';
import { OVERLAY_SELECTOR, TAP_BLOCKER_SELECTOR } from './selectors.js';
import { type MultiImageItem, overlayPageSide } from './useImageOverlay.js';
import type { ResolvedSpreadMode } from './useSpread.js';
import { hasVnodeListener } from './vnodeListener.js';

export type { PageHeaderData };

/** Slot payload passed to the `pageHeader` slot of {@link MejiroSpread}. */
export interface MejiroSpreadPageHeaderSlot {
  /** Which page of the spread the header belongs to. */
  side: 'right' | 'left';
  /** Running-head data of that page. */
  header: PageHeaderData;
}

/**
 * A highlighted character box, as `ChapterLayout.selectionRects` returns it,
 * optionally with its own fill colour.
 */
export interface SelectionRect extends AnchorRect {
  /** CSS colour that fills this rectangle; the stylesheet's selection fill when absent. */
  color?: string;
  /** Highlight this rectangle belongs to. A tap inside it is reported through `highlight-select`. */
  id?: string;
  /** Marks a rectangle of the selection being made rather than a saved highlight. */
  live?: boolean;
}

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

const CONTENT_SELECTOR = '.mejiro-reader-page-content';
const HANDLE_SELECTOR = '.mejiro-selection-handle';
/** Controls of their own that a selectable press must not start a selection on. */
const FOREIGN_SELECTOR = `a, button:not(.mejiro-reader-nav-zone), ${OVERLAY_SELECTOR}`;
/** Horizontal travel, in CSS pixels, that makes a press a swipe. */
const SWIPE_PX = 40;
/** A swipe must be this many times wider than it is tall. */
const SWIPE_AXIS_RATIO = 1.4;
/** Side of a selection handle's square hit area, in CSS pixels. */
const HANDLE_HIT_PX = 44;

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

function sameAnchor(a: InChapterAnchor, b: InChapterAnchor): boolean {
  return a.paragraphIndex === b.paragraphIndex && a.charIndex === b.charIndex;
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

function renderFurniture(kind: 'header' | 'footer', text: PageFurnitureText): VNode {
  return h('div', { class: `mejiro-reader-page-furniture mejiro-reader-page-furniture--${kind}` }, [
    h('span', { class: 'mejiro-reader-page-furniture-left' }, text.left),
    h('span', { class: 'mejiro-reader-page-furniture-right' }, text.right),
  ]);
}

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

/**
 * Renders a two-page spread (or one page of it in single mode) with the
 * book frame, page chrome, navigation zones, and image overlays. Designed to be used inside a
 * `mejiro-reader-surface` element.
 *
 * The component is purely presentational — pair it with `useSpread`,
 * `useChapterLayout`, and `useImageOverlay` (or hand-roll equivalents)
 * to manage state. Given `layout`, page geometry and typography default to
 * the values that layout was measured with.
 */
export const MejiroSpread = defineComponent({
  name: 'MejiroSpread',
  props: {
    /** The spread data to render. */
    spread: {
      type: Object as PropType<SpreadResult>,
      required: true,
    },
    /**
     * Layout the spread comes from. Its `geometry` and `typography` supply the
     * page size and font props that are not given.
     */
    layout: { type: Object as PropType<ChapterLayout>, default: undefined },
    /** Width of each page in pixels. @defaultValue `layout.geometry.pageWidth` */
    pageWidth: { type: Number, default: undefined },
    /** Height of each page in pixels. @defaultValue `layout.geometry.pageHeight` */
    pageHeight: { type: Number, default: undefined },
    /**
     * Height of the content area (page minus padding) in pixels.
     * @defaultValue `layout.geometry.contentHeight`
     */
    contentHeight: { type: Number, default: undefined },
    /** CSS font family of the body content. @defaultValue `layout.typography.fontFamily` */
    fontFamily: { type: [String, Array] as PropType<FontFamily>, default: undefined },
    /** Line spacing multiplier. @defaultValue `layout.typography.lineSpacing` */
    lineSpacing: { type: Number, default: undefined },
    /**
     * Letter spacing in em, drawn as the `--mejiro-letter-spacing` custom property
     * on each page's content (omitted when 0). @defaultValue `layout.typography.letterSpacing`
     */
    letterSpacing: { type: Number, default: undefined },
    /** Font size of the body content in pixels. @defaultValue `layout.typography.fontSize` */
    fontSize: { type: Number, default: undefined },
    /** Whether to animate the page turn. */
    turning: { type: Boolean, default: false },
    /** Header data for the right page. */
    rightHeader: { type: Object as PropType<PageHeaderData>, default: () => ({}) },
    /** Header data for the left page. */
    leftHeader: { type: Object as PropType<PageHeaderData>, default: () => ({}) },
    /**
     * Image overlays on the current spread, relative to the right page. In
     * single mode, only those whose centre lies on the page shown are drawn.
     */
    images: { type: Array as PropType<readonly MultiImageItem[]>, default: () => [] },
    /**
     * Force slot-mode rendering on both pages even without images. When
     * omitted, each page falls through to `MejiroPageView`'s automatic choice:
     * slot mode for pages with images, native `writing-mode: vertical-rl`
     * otherwise.
     */
    slotMode: { type: Boolean, default: undefined },
    /**
     * Resolves a spread-local point to an in-chapter anchor. Typically
     * `(point) => layout.anchorAtCoord(spreadIndex, point)`. When provided
     * together with an `update:selection` handler, the spread enables
     * pointer-drag selection on the page content area.
     */
    anchorAtCoord: {
      type: Function as PropType<(point: SpreadPoint) => InChapterAnchor | null>,
      default: undefined,
    },
    /**
     * Zero-based index of the spread being rendered. Rectangles passed through
     * `selectionRects` carry spread-local coordinates, so this is what scopes
     * them to this spread. When omitted, every supplied rectangle is painted.
     */
    spreadIndex: { type: Number, default: undefined },
    /**
     * Selection rectangles to render as a highlight overlay. Entries whose
     * `spreadIndex` differs from the `spreadIndex` prop are ignored. An entry may
     * carry a `color` that becomes that rectangle's fill.
     */
    selectionRects: {
      type: Array as PropType<readonly SelectionRect[]>,
      default: undefined,
    },
    /**
     * `'single'` renders only one page of the spread (centered), chosen by
     * `singleSide`; `'double'` renders both. @defaultValue 'double'
     */
    spreadMode: { type: String as PropType<ResolvedSpreadMode>, default: 'double' },
    /**
     * Page of the spread shown in single mode, as `useSpread` reports it;
     * `null` (what `useSpread` reports in double mode) shows the right page.
     * @defaultValue null, which shows the right page
     */
    singleSide: { type: String as PropType<'right' | 'left' | null>, default: null },
    /**
     * Direction in which pages advance; decides which swipe is `'next'` and the
     * default tap zone actions. @defaultValue 'rtl'
     */
    pageProgressionDirection: {
      type: String as PropType<PageProgressionDirection>,
      default: 'rtl',
    },
    /** Width and actions of the left, right and centre tap zones. Defaults follow the progression direction. */
    tapZones: { type: Object as PropType<MejiroTapZones>, default: undefined },
    /**
     * Header and footer text of the right page. A header replaces the default
     * running head unless the `pageHeader` slot is given.
     */
    rightFurniture: { type: Object as PropType<ResolvedPageFurniture>, default: undefined },
    /** Header and footer text of the left page; see `rightFurniture`. */
    leftFurniture: { type: Object as PropType<ResolvedPageFurniture>, default: undefined },
    /**
     * Whether the spread takes input. `false` draws no navigation zones and
     * attaches no gestures or selection, and hides the root from assistive
     * technology and focus (for a decorative copy). @defaultValue true
     */
    interactive: { type: Boolean, default: true },
    /**
     * How a selection starts. `'press'` starts it on any press on the text.
     * `'long-press'` starts it from a touch or pen held still for `LONG_PRESS_MS`
     * (a mouse still starts on press), anywhere `anchorAtCoord` finds text; the
     * root then gets `.mejiro-reader-spread--selectable` and taps are resolved by
     * position with `tapZoneAt` rather than by the zone buttons.
     * @defaultValue 'press'
     */
    selectionTrigger: {
      type: String as PropType<SelectionTrigger>,
      default: 'press',
    },
    /**
     * Current selection. Together with `layout`, draws a handle at each end
     * that drags only that end.
     */
    selection: { type: Object as PropType<AnchorRange | null>, default: undefined },
  },
  emits: {
    /** The previous-page zone was activated. */
    prev: () => true,
    /** The next-page zone was activated. */
    next: () => true,
    /** Pointer-down on an image overlay body. */
    'image-pointer-down': (_id: string, _e: PointerEvent) => true,
    /** Pointer-down on an image overlay's resize handle. */
    'image-resize-pointer-down': (_id: string, _e: PointerEvent) => true,
    /** An image overlay's remove button was activated. */
    'image-close': (_id: string) => true,
    /**
     * The range while a selection drag or handle drag moves (in drag order);
     * `null` when a press on the text starts a new selection.
     */
    'update:selection': (_range: AnchorRange | null) => true,
    /** A selection drag or a handle drag began. */
    'selection-start': () => true,
    /**
     * That drag ended, with the range it left, or `null` when empty. The range
     * is in drag order, not reading order: after a backward drag, or a handle
     * dragged past the other end, `end` lies before `start`.
     */
    'selection-end': (_range: AnchorRange | null) => true,
    /** A tap landed inside a `selectionRects` entry that carries an `id`; replaces the tap zone action. */
    'highlight-select': (_id: string) => true,
    /** A horizontal swipe over the spread. */
    swipe: (_direction: TurnDirection) => true,
    /** A tap on the surface that hit no control, or a tap zone assigned `'chrome'` was activated. */
    'surface-tap': () => true,
  },
  slots: Object as SlotsType<{
    /** Custom renderer for one page's header; takes precedence over furniture headers. */
    pageHeader?: (slot: MejiroSpreadPageHeaderSlot) => VNode[];
    /** Custom indicator placed inside the spread (e.g. `MejiroPageIndicator`). */
    indicator?: () => VNode[];
  }>,
  setup(props, { emit, slots }) {
    const messages = useI18n();
    const instance = getCurrentInstance();
    let selection: SelectionSession | null = null;
    let pending: PendingPress | null = null;
    let pointerType = '';
    // Set when a press ends as a selection or moves too far to be a tap; its click is dropped.
    let swallowClick = false;
    const longPress = createLongPress(fire);
    onBeforeUnmount(() => longPress.dispose());

    // By coordinates, not by target: once the spread captures the pointer, every
    // event targets the spread root, which no page content is an ancestor of.
    function resolvePointer(e: PointerEvent): InChapterAnchor | null {
      if (!props.anchorAtCoord) return null;
      const hit = spreadPointAt(e.currentTarget as HTMLElement, e.clientX, e.clientY);
      return hit ? props.anchorAtCoord(hit.point) : null;
    }

    // A declared emit never reaches `attrs`, so the presence of an
    // `update:selection` handler is read off the current vnode.
    function hasSelectionHandler(): boolean {
      return hasVnodeListener(instance, 'update:selection');
    }

    /**
     * Drag selection takes over pointer events on the page content, so it is
     * only enabled when the host asked for it: a coordinate resolver *and* an
     * `update:selection` handler. With `anchorAtCoord` alone (tap anchoring) the
     * page keeps native text selection.
     */
    function selectionEnabled(): boolean {
      return props.interactive && props.anchorAtCoord != null && hasSelectionHandler();
    }

    // Same reading for the surface-tap listener: a `'chrome'` zone only gets a button when it has one.
    function hasSurfaceTapHandler(): boolean {
      return hasVnodeListener(instance, 'surface-tap');
    }

    function hasHighlightHandler(): boolean {
      return hasVnodeListener(instance, 'highlight-select');
    }

    function selectable(): boolean {
      return selectionEnabled() && props.selectionTrigger === 'long-press';
    }

    const zones = computed(() => resolveTapZones(props.tapZones, props.pageProgressionDirection));

    function runTapAction(action: TapZoneAction): void {
      if (action === 'chrome') emit('surface-tap');
      else if (action === 'next') emit('next');
      else if (action === 'prev') emit('prev');
    }

    /** Id of the tappable highlight under a client point, if any. */
    function highlightAt(root: HTMLElement, x: number, y: number): string | null {
      const hit = spreadPointAt(root, x, y);
      if (!hit) return null;
      const { point, side } = hit;
      for (const r of visibleRects.value ?? []) {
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
      const id = hasHighlightHandler() ? highlightAt(root, x, y) : null;
      if (id != null) {
        emit('highlight-select', id);
        return;
      }
      if (!byZone) {
        runTapAction(zones.value.center);
        return;
      }
      const r = root.getBoundingClientRect();
      runTapAction(tapZoneAt((x - r.left) / r.width, zones.value));
    }

    function startSession(el: HTMLElement, session: SelectionSession): void {
      selection = session;
      el.setPointerCapture(session.pointerId);
      emit('selection-start');
    }

    function fire(): void {
      const press = pending;
      pending = null;
      if (!press || selection) return;
      const { anchor } = press;
      const range = {
        start: anchor,
        end: { paragraphIndex: anchor.paragraphIndex, charIndex: anchor.charIndex + 1 },
      };
      gestureStart = null;
      startSession(press.el, {
        kind: 'long-press',
        pointerId: press.pointerId,
        fixed: anchor,
        moving: 'end',
        range,
      });
      emit('update:selection', range);
    }

    function startHandleDrag(e: PointerEvent, handle: HTMLElement): void {
      const current = props.selection;
      if (!current) return;
      const moving = handle.classList.contains('mejiro-selection-handle--start') ? 'start' : 'end';
      e.preventDefault();
      startSession(e.currentTarget as HTMLElement, {
        kind: 'handle',
        pointerId: e.pointerId,
        fixed: moving === 'start' ? current.end : current.start,
        moving,
        range: current,
      });
    }

    function handlePointerDown(e: PointerEvent): void {
      if (!selectionEnabled() || selection) return;
      const target = e.target as HTMLElement | null;
      const handle = target?.closest<HTMLElement>(HANDLE_SELECTOR);
      if (handle) {
        startHandleDrag(e, handle);
        return;
      }
      if (selectable()) {
        if (!isPrimaryPointerPress(e) || target?.closest(FOREIGN_SELECTOR)) return;
      } else if (!target?.closest(CONTENT_SELECTOR)) {
        // Only a press on the text starts a selection; buttons and overlays keep theirs.
        return;
      }
      const anchor = resolvePointer(e);
      if (!anchor) return;
      if (selectable() && (e.pointerType === 'touch' || e.pointerType === 'pen')) {
        const { pointerId, clientX: x, clientY: y } = e;
        pending = { anchor, pointerId, el: e.currentTarget as HTMLElement, x, y };
        longPress.down(x, y);
        return;
      }
      e.preventDefault();
      startSession(e.currentTarget as HTMLElement, {
        kind: 'press',
        pointerId: e.pointerId,
        fixed: anchor,
        moving: 'end',
        range: null,
      });
      emit('update:selection', null);
    }

    function handlePointerMove(e: PointerEvent): void {
      if (pending && e.pointerId === pending.pointerId) {
        longPress.move(e.clientX, e.clientY);
        // A press that moved far enough to have an axis is a drag, never a long press or a tap.
        if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) >= AXIS_SLOP_PX) {
          pending = null;
          swallowClick = true;
        }
      }
      const session = selection;
      if (!session || e.pointerId !== session.pointerId) return;
      const end = resolvePointer(e);
      if (!end || sameAnchor(end, session.fixed)) return;
      const range =
        session.moving === 'end'
          ? { start: session.fixed, end }
          : { start: end, end: session.fixed };
      session.range = range;
      emit('update:selection', range);
    }

    function endPress(e: PointerEvent): void {
      if (pending?.pointerId !== e.pointerId) return;
      pending = null;
      longPress.end();
    }

    // The one teardown path: pointerup, pointercancel and lost capture all end here, once.
    function endSelection(e: PointerEvent): void {
      const session = selection;
      if (!session || e.pointerId !== session.pointerId) return;
      selection = null;
      const el = e.currentTarget as HTMLElement;
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      const { range } = session;
      const empty = range == null || sameAnchor(range.start, range.end);
      if (session.kind !== 'press' || (selectable() && !empty)) swallowClick = true;
      emit('selection-end', empty ? null : range);
    }

    /** Whether the press `e` ends belongs to a selection that keeps it from being a swipe or a tap. */
    function ownedBySelection(e: PointerEvent): boolean {
      const session = selection;
      if (!session || session.pointerId !== e.pointerId) return false;
      return selectable() || session.kind === 'handle';
    }

    let gestureStart: { x: number; y: number } | null = null;
    // Set when a press ends as a swipe, so the click that press produces is not a second turn.
    let swiped = false;
    function handleGesturePointerDown(e: PointerEvent): void {
      swiped = false;
      if (!isPrimaryPointerPress(e)) return;
      // A press on an overlay drags, resizes or removes it; it is never a page turn.
      if ((e.target as HTMLElement | null)?.closest(OVERLAY_SELECTOR)) return;
      gestureStart = { x: e.clientX, y: e.clientY };
    }
    function handleGesturePointerUp(e: PointerEvent): void {
      const start = gestureStart;
      gestureStart = null;
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      if (ax >= SWIPE_PX && ax >= ay * SWIPE_AXIS_RATIO) {
        swiped = true;
        emit('swipe', turnDirectionOfDrag(dx, props.pageProgressionDirection));
        return;
      }
      // A selectable spread resolves taps from the click, by position.
      if (!selectable() && ax < AXIS_SLOP_PX && ay < AXIS_SLOP_PX) {
        const target = e.target as HTMLElement | null;
        if (target?.closest(TAP_BLOCKER_SELECTOR)) return;
        tapAt(e.currentTarget as HTMLElement, e.clientX, e.clientY, false);
      }
    }
    function handleClickCapture(e: MouseEvent): void {
      const fired = longPress.takeClick();
      const swallow = fired || swallowClick || swiped;
      swallowClick = false;
      swiped = false;
      if (!swallow) return;
      e.preventDefault();
      e.stopPropagation();
    }
    function handleSelectableClick(e: MouseEvent): void {
      // A zone button reached from the keyboard runs its own action.
      if ((e.target as HTMLElement | null)?.closest(TAP_BLOCKER_SELECTOR)) return;
      tapAt(e.currentTarget as HTMLElement, e.clientX, e.clientY, true);
    }
    function handleContextMenu(e: MouseEvent): void {
      if (pointerType !== 'touch' && pointerType !== 'pen') return;
      e.preventDefault();
      if (pending) longPress.menu();
    }
    function combinedPointerDown(e: PointerEvent): void {
      swallowClick = false;
      pointerType = e.pointerType;
      handleGesturePointerDown(e);
      if (selectionEnabled()) handlePointerDown(e);
    }
    function combinedPointerUp(e: PointerEvent): void {
      endPress(e);
      if (ownedBySelection(e)) gestureStart = null;
      else handleGesturePointerUp(e);
      endSelection(e);
    }
    // A cancelled press is neither a tap nor a swipe.
    function combinedPointerCancel(e: PointerEvent): void {
      endPress(e);
      gestureStart = null;
      endSelection(e);
    }
    // Selection rectangles are spread-local, so painting an entry that belongs
    // to another spread would place it over unrelated text.
    const visibleRects = computed(() => {
      const rects = props.selectionRects;
      if (!rects) return undefined;
      if (props.spreadIndex == null) return rects;
      return rects.filter((r) => r.spreadIndex === props.spreadIndex);
    });

    const single = computed(() => props.spreadMode === 'single');
    const shownSide = computed<'right' | 'left'>(() => props.singleSide ?? 'right');
    const geometry = computed(() => toRaw(props.layout)?.geometry);
    const typography = computed(() => toRaw(props.layout)?.typography);
    const pageWidth = computed(() => props.pageWidth ?? geometry.value?.pageWidth ?? 0);
    const pageHeight = computed(() => props.pageHeight ?? geometry.value?.pageHeight ?? 0);
    const contentHeight = computed(() => props.contentHeight ?? geometry.value?.contentHeight ?? 0);
    const fontFamily = computed(() => props.fontFamily ?? typography.value?.fontFamily);
    const fontSize = computed(() => props.fontSize ?? typography.value?.fontSize);
    const lineSpacing = computed(() => props.lineSpacing ?? typography.value?.lineSpacing);
    const letterSpacing = computed(() => props.letterSpacing ?? typography.value?.letterSpacing);

    function renderHeader(data: PageHeaderData): VNode {
      return h('div', { class: 'mejiro-reader-page-header' }, [
        h('span', { class: 'mejiro-reader-page-header-title' }, data.title ?? ''),
        h(
          'span',
          { class: 'mejiro-reader-page-header-num' },
          data.pageNumber != null ? String(data.pageNumber) : '',
        ),
      ]);
    }

    function renderPage(side: 'right' | 'left'): VNode {
      const isRight = side === 'right';
      // Image rects are relative to the right page, so both pages' overlays hang
      // off it; a page shown alone hosts only its own, the left one shifted a page width.
      const hostsImages = side === (single.value ? shownSide.value : 'right');
      const hosted = single.value
        ? props.images.filter((item) => overlayPageSide(item.rect) === shownSide.value)
        : props.images;
      const result = isRight ? props.spread.right : props.spread.left;
      const header = isRight ? props.rightHeader : props.leftHeader;
      const furniture = isRight ? props.rightFurniture : props.leftFurniture;
      const furnitureHeader = slots.pageHeader ? null : (furniture?.header ?? null);
      const pageKey = `${side}-${header.pageNumber ?? 'blank'}`;
      const hasImages = hosted.length > 0;
      const contentStyle: Record<string, string | number> = {
        height: `${contentHeight.value}px`,
      };
      if (fontFamily.value) contentStyle.fontFamily = normalizeFontFamily(fontFamily.value);
      if (fontSize.value != null) contentStyle.fontSize = `${fontSize.value}px`;
      if (lineSpacing.value != null) contentStyle.lineHeight = String(lineSpacing.value);

      const overlays = hostsImages
        ? hosted.map((item) =>
            h(MejiroImagePlaceholder, {
              key: item.id,
              rect: isRight ? item.rect : { ...item.rect, x: item.rect.x + pageWidth.value },
              onOverlayPointerDown: (e: PointerEvent) => emit('image-pointer-down', item.id, e),
              onResizePointerDown: (e: PointerEvent) =>
                emit('image-resize-pointer-down', item.id, e),
              onClose: () => emit('image-close', item.id),
            }),
          )
        : [];

      return h(
        'div',
        {
          key: pageKey,
          class: [
            'mejiro-reader-page',
            isRight ? 'mejiro-reader-page--right' : 'mejiro-reader-page--left',
          ],
          style: {
            width: `${pageWidth.value}px`,
            height: `${pageHeight.value}px`,
            overflow: hostsImages && hasImages ? 'visible' : undefined,
          },
        },
        [
          furnitureHeader == null ? h('div', { class: 'mejiro-reader-page-rule' }) : null,
          slots.pageHeader
            ? slots.pageHeader({ side, header })
            : furnitureHeader
              ? renderFurniture('header', furnitureHeader)
              : renderHeader(header),
          h('div', { class: 'mejiro-reader-page-viewport' }, [
            h(
              'div',
              { class: 'mejiro-reader-page-clip', style: { height: `${contentHeight.value}px` } },
              [
                h(MejiroPageView, {
                  key: pageKey,
                  result,
                  slotMode: props.slotMode,
                  fontFamily: fontFamily.value,
                  lineSpacing: lineSpacing.value,
                  letterSpacing: letterSpacing.value,
                  class: 'mejiro-reader-page-content',
                  style: contentStyle,
                }),
                visibleRects.value && visibleRects.value.length > 0
                  ? h(MejiroSelectionLayer, {
                      key: 'selection-layer',
                      rects: visibleRects.value,
                      side,
                    })
                  : null,
                renderHandle('start', side),
                renderHandle('end', side),
              ],
            ),
          ]),
          furniture?.footer ? renderFurniture('footer', furniture.footer) : null,
          ...overlays,
        ],
      );
    }

    const handleRects = computed(() => {
      const layout = toRaw(props.layout);
      return selectionEnabled() && props.selection && layout
        ? layout.selectionRects(props.selection)
        : [];
    });

    // Centred on the top of the first rectangle or the bottom of the last.
    function renderHandle(which: 'start' | 'end', side: 'right' | 'left'): VNode | null {
      const rects = handleRects.value;
      const r = which === 'start' ? rects[0] : rects[rects.length - 1];
      const elsewhere = props.spreadIndex != null && r?.spreadIndex !== props.spreadIndex;
      if (!r || r.side !== side || elsewhere) return null;
      const cx = r.x + r.width / 2;
      const cy = which === 'start' ? r.y : r.y + r.height;
      const half = HANDLE_HIT_PX / 2;
      return h('button', {
        key: `handle-${which}`,
        type: 'button',
        class: `mejiro-selection-handle mejiro-selection-handle--${which}`,
        'aria-label':
          messages.value[which === 'start' ? 'selectionHandleStart' : 'selectionHandleEnd'],
        style: {
          position: 'absolute',
          top: `${cy - half}px`,
          width: `${HANDLE_HIT_PX}px`,
          height: `${HANDLE_HIT_PX}px`,
          ...(side === 'right' ? { left: `${cx - half}px` } : { right: `${-cx - half}px` }),
        },
      });
    }

    function renderZone(side: 'left' | 'right'): VNode | null {
      const { sideRatio, [side]: action } = zones.value;
      if (!props.interactive || sideRatio <= 0 || action === 'none') return null;
      if (action === 'chrome' && !hasSurfaceTapHandler()) return null;
      return h('button', {
        type: 'button',
        class: `mejiro-reader-nav-zone mejiro-reader-nav-zone--${action}${zoneSideClass(side, action)}`,
        style: props.tapZones
          ? { '--mejiro-tap-zone-width': `${Math.round(sideRatio * 10000) / 100}%` }
          : undefined,
        'aria-label': messages.value[ZONE_LABEL_KEYS[action]],
        onClick: () => runTapAction(action),
      });
    }

    return () =>
      h(
        'div',
        {
          class: 'mejiro-reader-book',
          ...(props.interactive ? {} : { 'aria-hidden': 'true', inert: '' }),
        },
        [
          h(
            'div',
            {
              class: [
                'mejiro-reader-spread',
                {
                  'is-turning': props.turning,
                  'mejiro-reader-spread--single': single.value,
                  'mejiro-reader-spread--selectable': selectable(),
                },
              ],
              ...(props.interactive
                ? {
                    onPointerdown: combinedPointerDown,
                    onPointermove: handlePointerMove,
                    onPointerup: combinedPointerUp,
                    onPointercancel: combinedPointerCancel,
                    onLostpointercapture: endSelection,
                    onClickCapture: handleClickCapture,
                  }
                : {}),
              ...(selectable()
                ? { onClick: handleSelectableClick, onContextmenu: handleContextMenu }
                : {}),
            },
            [
              renderPage(single.value ? shownSide.value : 'right'),
              single.value ? null : renderPage('left'),
              renderZone('right'),
              renderZone('left'),
              slots.indicator ? slots.indicator() : null,
            ],
          ),
        ],
      );
  },
});

/** Props accepted by {@link MejiroSpread}. */
export type MejiroSpreadProps = InstanceType<typeof MejiroSpread>['$props'];
