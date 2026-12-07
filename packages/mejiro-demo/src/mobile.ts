import '@libraz/mejiro/render/mejiro-reader.css';
import {
  enMessages,
  formatMessage,
  type PageProgressionDirection,
  type PageTurnEffect,
  resolvePageProgressionDirection,
} from '@libraz/mejiro';
import {
  type ChapterLayout,
  createReadingProgress,
  type InChapterAnchor,
  MejiroBook,
  type PageGeometry,
  type ReadingAnchor,
  type ReadingProgress,
} from '@libraz/mejiro/book';
import { isPrimaryPointerPress } from '@libraz/mejiro/browser';
import { type EpubBook, parseEpub } from '@libraz/mejiro/epub';
import {
  applyTurnFrame,
  createVelocityTracker,
  type InlineRenderNode,
  isSpringSettled,
  lockAxis,
  type MejiroPageFurniture,
  type PageFurnitureText,
  paragraphClassName,
  type RenderPage,
  type ResolvedTapZones,
  resolvePageFurniture,
  resolveTapZones,
  resolveTurnEffect,
  SETTLE_TIMEOUT_MS,
  segmentToInlineNode,
  shouldCommitTurn,
  springOffset,
  TURN_BOUNDARY_SWIPE_PX,
  type TurnDirection,
  tapZoneAt,
  turnDirectionOfDrag,
  turnFrame,
  turnProgressOfDrag,
} from '@libraz/mejiro/render';

// ── Elements ──
const reader = document.getElementById('reader') as HTMLDivElement;
const surface = document.getElementById('surface') as HTMLDivElement;
const statusEl = document.getElementById('status') as HTMLDivElement;
const topBar = document.getElementById('topBar') as HTMLElement;
const bottomBar = document.getElementById('bottomBar') as HTMLElement;
const bookTitleEl = document.getElementById('bookTitle') as HTMLElement;
const chapterTitleEl = document.getElementById('chapterTitle') as HTMLElement;
const slider = document.getElementById('slider') as HTMLInputElement;
const sliderLabel = document.getElementById('sliderLabel') as HTMLSpanElement;
const effectControls = document.getElementById('effectControls') as HTMLFieldSetElement;
const paperControls = document.getElementById('paperControls') as HTMLFieldSetElement;
const textureControls = document.getElementById('textureControls') as HTMLFieldSetElement;

// ── State ──
const BOOK_URL = '/neko.epub';
const FONT_FAMILY = "'Shippori Mincho', serif";
const FONT_SIZE = 17;
const LINE_SPACING = 1.8;
const RESIZE_DEBOUNCE_MS = 150;
const SLIDER_STEPS = 1000;
const FURNITURE: MejiroPageFurniture = {
  header: { left: ['chapterTitle'], right: ['bookTitle'] },
  footer: { left: ['remainingPageCount'], right: ['percent'] },
};

/** The open book and the position in it. */
interface Reading {
  epub: EpubBook;
  progression: PageProgressionDirection;
  progress: ReadingProgress;
  tapZones: ResolvedTapZones;
  chapterIndex: number;
  layout: ChapterLayout;
  pageIndex: number;
}

const book = new MejiroBook({
  fontFamily: FONT_FAMILY,
  fontSize: FONT_SIZE,
  lineSpacing: LINE_SPACING,
});
let reading: Reading | null = null;
let effect: 'curl' | 'slide' = 'curl';
let reducedMotion = false;
// Set while a chapter is being laid out; input waits for it.
let busy = false;

const resolvedEffect = (): PageTurnEffect => resolveTurnEffect(effect, { reducedMotion });
const stepOf = (direction: TurnDirection): number => (direction === 'next' ? 1 : -1);

function fitPage(): PageGeometry {
  return book.fitPageSize(surface, { fullBleed: true, columns: 1 });
}

/** Anchor of the first character on a page; a page without text maps to its chapter's start. */
function pageAnchor(r: Reading, pageIndex: number): ReadingAnchor {
  const side = pageIndex % 2 === 0 ? 'right' : 'left';
  const anchor = r.layout.anchorAt(Math.floor(pageIndex / 2), { side });
  return {
    chapterIndex: r.chapterIndex,
    paragraphIndex: anchor?.paragraphIndex ?? 0,
    charIndex: anchor?.charIndex ?? 0,
  };
}

function chapterTitle(r: Reading, chapterIndex: number): string {
  return r.epub.chapters[chapterIndex]?.title ?? `Chapter ${chapterIndex + 1}`;
}

function percentText(fraction: number): string {
  return formatMessage(enMessages.progressPercent, { percent: Math.round(fraction * 100) });
}

// ── Rendering ──

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  return node;
}

function inlineToDom(node: InlineRenderNode): Node {
  if (node.type === 'text') return document.createTextNode(node.text);
  const element = el(node.tag, node.className);
  if (node.href) element.setAttribute('href', node.href);
  if (node.title) element.title = node.title;
  element.append(...node.children.map(inlineToDom));
  return element;
}

function renderContent(page: RenderPage): HTMLDivElement {
  const content = el('div', 'mejiro-reader-page-content');
  content.style.fontFamily = FONT_FAMILY;
  content.style.fontSize = `${FONT_SIZE}px`;
  content.style.lineHeight = String(LINE_SPACING);
  for (const paragraph of page.paragraphs) {
    const para = el('div', paragraphClassName(paragraph.kind, paragraph.headingLevel));
    // The heading scale the layout measured, so the stylesheet draws that size.
    if (paragraph.scale != null) {
      para.style.setProperty('--mejiro-paragraph-scale', String(paragraph.scale));
    }
    for (let li = 0; li < paragraph.lines.length; li++) {
      if (li > 0) para.appendChild(el('br'));
      for (const segment of paragraph.lines[li].segments) {
        para.appendChild(inlineToDom(segmentToInlineNode(segment)));
      }
    }
    content.appendChild(para);
  }
  return content;
}

function furnitureLine(kind: 'header' | 'footer', text: PageFurnitureText): HTMLDivElement {
  const line = el('div', `mejiro-reader-page-furniture mejiro-reader-page-furniture--${kind}`);
  const left = el('span', 'mejiro-reader-page-furniture-left');
  left.textContent = text.left;
  const right = el('span', 'mejiro-reader-page-furniture-right');
  right.textContent = text.right;
  line.append(left, right);
  return line;
}

/** Builds one complete page — paper, running head and foot, text — as the spread components draw it. */
function buildPage(r: Reading, pageIndex: number): HTMLDivElement {
  const { pageWidth, pageHeight, contentHeight } = r.layout.geometry;
  const page = el('div', 'mejiro-reader-page');
  page.style.width = `${pageWidth}px`;
  page.style.height = `${pageHeight}px`;

  const furniture = resolvePageFurniture(FURNITURE, {
    bookTitle: r.epub.title,
    chapterTitle: chapterTitle(r, r.chapterIndex),
    pageNumber: pageIndex + 1,
    remainingPageCount: r.layout.pageCount - 1 - pageIndex,
    percent: r.progress.fractionAt(pageAnchor(r, pageIndex)) * 100,
    clock: '',
    messages: enMessages,
  });
  if (furniture.header) page.appendChild(furnitureLine('header', furniture.header));

  const viewport = el('div', 'mejiro-reader-page-viewport');
  const clip = el('div', 'mejiro-reader-page-clip');
  clip.style.height = `${contentHeight}px`;
  clip.appendChild(renderContent(r.layout.getPage(pageIndex).page));
  viewport.appendChild(clip);
  page.appendChild(viewport);

  if (furniture.footer) page.appendChild(furnitureLine('footer', furniture.footer));
  return page;
}

// The turn layer, in the structure the framework page-turn components emit.
const layer = el('div', 'mejiro-turn');
const current = el('div', 'mejiro-turn-current');
const currentInner = el('div', 'mejiro-turn-current-inner');
current.appendChild(currentInner);
layer.appendChild(current);
layer.dataset.mejiroTurnPhase = 'idle';
let turnOverlays: HTMLElement[] = [];

function sheet(name: string, child?: Node): HTMLDivElement {
  const outer = el('div', `mejiro-turn-${name}`);
  const inner = el('div', `mejiro-turn-${name}-inner`);
  if (child) inner.appendChild(child);
  outer.appendChild(inner);
  outer.setAttribute('aria-hidden', 'true');
  outer.inert = true;
  return outer;
}

/** A turn in flight. */
interface PageTurnState {
  direction: TurnDirection;
  phase: 'dragging' | 'settling';
}

/** Mirrors the turn state onto the layer: phase attributes, and the sheets that exist only mid-turn. */
function showTurn(state: PageTurnState | null): void {
  layer.dataset.mejiroTurnPhase = state?.phase ?? 'idle';
  if (!state) {
    delete layer.dataset.mejiroTurnDirection;
    for (const overlay of turnOverlays) overlay.remove();
    turnOverlays = [];
    return;
  }
  layer.dataset.mejiroTurnDirection = state.direction;
  const r = reading;
  if (turnOverlays.length > 0 || !r) return;

  const destination = sheet('destination', buildPage(r, r.pageIndex + stepOf(state.direction)));
  layer.insertBefore(destination, current);
  turnOverlays = [destination];
  // A single page has no facing page to show on the back of the sheet: the flap is plain paper.
  if (resolvedEffect() === 'curl') {
    const flap = sheet('flap');
    flap.style.width = `${r.layout.geometry.pageWidth}px`;
    flap.style.left = r.progression === 'ltr' ? 'auto' : '0px';
    flap.style.right = r.progression === 'ltr' ? '0px' : 'auto';
    layer.appendChild(flap);
    turnOverlays.push(flap);
  }
  const shadow = el('div', 'mejiro-turn-shadow');
  shadow.setAttribute('aria-hidden', 'true');
  layer.appendChild(shadow);
  turnOverlays.push(shadow);
}

function renderCurrent(): void {
  const r = reading;
  if (!r) return;
  currentInner.replaceChildren(buildPage(r, r.pageIndex));
  chapterTitleEl.textContent = chapterTitle(r, r.chapterIndex);
  const fraction = r.progress.fractionAt(pageAnchor(r, r.pageIndex));
  const label = `${percentText(fraction)}\u3000${r.pageIndex + 1} / ${r.layout.pageCount}`;
  slider.value = String(Math.round(fraction * SLIDER_STEPS));
  slider.setAttribute('aria-valuetext', label);
  sliderLabel.textContent = label;
}

// ── Turn controller ──
// The same rules as the framework page-turn hooks, written against the DOM directly.

interface TurnHost {
  effect(): PageTurnEffect;
  progression(): PageProgressionDirection;
  pageWidth(): number;
  canTurn(direction: TurnDirection): boolean;
  canStartDrag(): boolean;
  onTurn(direction: TurnDirection): void;
  onBoundary(direction: TurnDirection): void;
  setTurn(state: PageTurnState | null): void;
}

type Press =
  | { kind: 'pending'; pointerId: number; x: number; y: number }
  | { kind: 'ignored'; pointerId: number }
  // A sideways press that does not drag a sheet: at a boundary, or with no overlay effect.
  | { kind: 'swipe'; pointerId: number; x: number; direction: TurnDirection }
  | { kind: 'dragging'; pointerId: number; originX: number };

interface Flight {
  direction: TurnDirection;
  effect: 'curl' | 'slide';
  progression: PageProgressionDirection;
  pageWidth: number;
  layerWidth: number;
  progress: number;
  phase: 'dragging' | 'settling' | 'landing';
  committed: boolean;
  frame: number | null;
}

function isOverlayEffect(value: PageTurnEffect): value is 'curl' | 'slide' {
  return value === 'curl' || value === 'slide';
}

/** +1 when a turn in `direction` moves the pointer rightward, else -1. */
function screenSign(direction: TurnDirection, progression: PageProgressionDirection): number {
  return (direction === 'next') === (progression === 'rtl') ? 1 : -1;
}

function createTurnController(host: TurnHost) {
  let press: Press | null = null;
  let flight: Flight | null = null;
  let swallowClick = false;
  const tracker = createVelocityTracker();

  function releasePointer(pointerId: number): void {
    if (layer.hasPointerCapture(pointerId)) layer.releasePointerCapture(pointerId);
  }

  function draw(f: Flight): void {
    const frame = turnFrame({
      effect: f.effect,
      direction: f.direction,
      pageProgressionDirection: f.progression,
      progress: f.progress,
      pageWidth: f.pageWidth,
      layerWidth: f.layerWidth,
    });
    applyTurnFrame(layer, frame);
  }

  function begin(direction: TurnDirection, phase: 'dragging' | 'settling'): Flight {
    const f: Flight = {
      direction,
      effect: host.effect() as 'curl' | 'slide',
      progression: host.progression(),
      pageWidth: host.pageWidth(),
      layerWidth: layer.clientWidth,
      progress: 0,
      phase,
      committed: false,
      frame: null,
    };
    flight = f;
    host.setTurn({ direction, phase });
    // Place the sheets at rest before the first paint, so a backward turn never flashes its destination.
    draw(f);
    return f;
  }

  function finish(f: Flight): void {
    if (f.frame !== null) cancelAnimationFrame(f.frame);
    f.frame = null;
    applyTurnFrame(layer, null);
    if (flight === f) flight = null;
    host.setTurn(null);
  }

  // The end frame stays up one more frame while the new page is swapped in underneath.
  function arrive(f: Flight): void {
    f.phase = 'landing';
    if (f.committed) host.onTurn(f.direction);
    if (flight !== f) return;
    f.frame = requestAnimationFrame(() => {
      f.frame = null;
      finish(f);
    });
  }

  function settle(f: Flight, target: 0 | 1, velocity: number): void {
    if (f.phase === 'dragging') host.setTurn({ direction: f.direction, phase: 'settling' });
    f.phase = 'settling';
    f.committed = target === 1;
    const x0 = (f.progress - target) * f.layerWidth;
    const t0 = performance.now();
    const step = (): void => {
      f.frame = null;
      const t = performance.now() - t0;
      if (
        f.layerWidth <= 0 ||
        isSpringSettled({ offset: x0, velocity, elapsedMs: t }) ||
        t >= SETTLE_TIMEOUT_MS
      ) {
        f.progress = target;
        draw(f);
        arrive(f);
        return;
      }
      f.progress = target + springOffset({ offset: x0, velocity, elapsedMs: t }) / f.layerWidth;
      draw(f);
      f.frame = requestAnimationFrame(step);
    };
    if (f.frame !== null) cancelAnimationFrame(f.frame);
    f.frame = requestAnimationFrame(step);
  }

  /** Lands the turn in flight at once: a drag as cancelled, a settle at its target. */
  function finishInFlight(): void {
    const f = flight;
    if (!f) return;
    if (f.phase === 'dragging' && press?.kind === 'dragging') {
      releasePointer(press.pointerId);
      press = { kind: 'ignored', pointerId: press.pointerId };
      swallowClick = true;
      f.committed = false;
    } else if (f.phase === 'settling' && f.committed) {
      f.phase = 'landing';
      host.onTurn(f.direction);
    }
    finish(f);
  }

  function start(direction: TurnDirection): void {
    // Land first: the turn in flight may move the page this one starts from.
    finishInFlight();
    if (!host.canTurn(direction)) {
      host.onBoundary(direction);
      return;
    }
    if (!isOverlayEffect(host.effect())) {
      host.onTurn(direction);
      return;
    }
    settle(begin(direction, 'settling'), 1, 0);
  }

  return {
    start,

    /** Stops the turn in flight where it is, without committing it. */
    abort(): void {
      const p = press;
      press = null;
      if (p?.kind === 'dragging') releasePointer(p.pointerId);
      const f = flight;
      if (!f) return;
      flight = null;
      finish(f);
    },

    down(e: PointerEvent): void {
      // A captured drag owns the layer until it ends.
      if (press?.kind === 'dragging') return;
      swallowClick = false;
      press = null;
      if (!isPrimaryPointerPress(e)) return;
      press = { kind: 'pending', pointerId: e.pointerId, x: e.clientX, y: e.clientY };
      tracker.reset();
      tracker.add(performance.now(), e.clientX);
    },

    move(e: PointerEvent): void {
      const p = press;
      if (!p || e.pointerId !== p.pointerId) return;
      if (p.kind === 'ignored' || p.kind === 'swipe') return;
      tracker.add(performance.now(), e.clientX);
      if (p.kind === 'pending') {
        const dx = e.clientX - p.x;
        const axis = lockAxis(dx, e.clientY - p.y);
        if (axis === null) return;
        if (axis === 'y' || !host.canStartDrag()) {
          press = { kind: 'ignored', pointerId: p.pointerId };
          return;
        }
        const direction = turnDirectionOfDrag(dx, host.progression());
        finishInFlight();
        if (!(isOverlayEffect(host.effect()) && host.canTurn(direction))) {
          press = { kind: 'swipe', pointerId: p.pointerId, x: p.x, direction };
          return;
        }
        layer.setPointerCapture(e.pointerId);
        press = { kind: 'dragging', pointerId: p.pointerId, originX: e.clientX };
        begin(direction, 'dragging');
        return;
      }
      const f = flight;
      if (f?.phase !== 'dragging') return;
      const travel = (e.clientX - p.originX) * screenSign(f.direction, f.progression);
      f.progress = turnProgressOfDrag({ travel, layerWidth: f.layerWidth });
      draw(f);
    },

    up(e: PointerEvent): void {
      const p = press;
      if (!p || e.pointerId !== p.pointerId) return;
      press = null;
      if (p.kind === 'swipe') {
        const sign = screenSign(p.direction, host.progression());
        if ((e.clientX - p.x) * sign >= TURN_BOUNDARY_SWIPE_PX) {
          swallowClick = true;
          start(p.direction);
        }
        return;
      }
      if (p.kind !== 'dragging') return;
      swallowClick = true;
      releasePointer(p.pointerId);
      const f = flight;
      if (f?.phase !== 'dragging') return;
      const now = performance.now();
      tracker.add(now, e.clientX);
      const sign = screenSign(f.direction, f.progression);
      const travel = (e.clientX - p.originX) * sign;
      f.progress = turnProgressOfDrag({ travel, layerWidth: f.layerWidth });
      const velocity = tracker.velocity(now) * sign;
      settle(f, shouldCommitTurn({ travel, layerWidth: f.layerWidth, velocity }) ? 1 : 0, velocity);
    },

    /** Cancels a drag whose pointer was cancelled or lost its capture. */
    lose(e: PointerEvent): void {
      const p = press;
      if (!p || e.pointerId !== p.pointerId) return;
      press = null;
      if (p.kind !== 'dragging') return;
      releasePointer(p.pointerId);
      const f = flight;
      if (f && f.phase === 'dragging') settle(f, 0, 0);
    },

    /** Whether the click now arriving ends a drag or swipe and must not count as a tap. */
    takeClick(): boolean {
      const swallow = swallowClick;
      swallowClick = false;
      return swallow;
    },
  };
}

const turn = createTurnController({
  effect: resolvedEffect,
  progression: () => reading?.progression ?? 'rtl',
  pageWidth: () => reading?.layout.geometry.pageWidth ?? 0,
  canTurn: (direction) => {
    const r = reading;
    if (!r) return false;
    const target = r.pageIndex + stepOf(direction);
    return target >= 0 && target < r.layout.pageCount;
  },
  canStartDrag: () => !busy,
  onTurn: (direction) => {
    if (!reading) return;
    reading.pageIndex += stepOf(direction);
    renderCurrent();
  },
  // No sheet at a chapter boundary: there is no laid-out page under it, so move to the next chapter instead.
  onBoundary: (direction) => {
    const r = reading;
    if (!r || busy) return;
    const target = r.chapterIndex + stepOf(direction);
    if (target < 0 || target >= r.epub.chapters.length) return;
    void openChapter(target, direction === 'next' ? 'start' : 'end');
  },
  setTurn: showTurn,
});

function requestTurn(direction: TurnDirection): void {
  if (reading && !busy) turn.start(direction);
}

/** Lays out another chapter and shows the page at `at`. */
async function openChapter(
  chapterIndex: number,
  at: InChapterAnchor | 'start' | 'end',
): Promise<void> {
  const r = reading;
  const chapter = r?.epub.chapters[chapterIndex];
  if (!(r && chapter)) return;
  busy = true;
  turn.abort();
  try {
    const layout = await book.layoutChapter(chapter);
    r.layout = layout;
    r.chapterIndex = chapterIndex;
    r.pageIndex =
      at === 'start'
        ? 0
        : at === 'end'
          ? layout.pageCount - 1
          : (layout.locateAnchor(at)?.pageIndex ?? 0);
    renderCurrent();
  } catch (err) {
    console.error('Failed to lay out the chapter:', err);
  } finally {
    busy = false;
  }
  // The surface may have changed size while the chapter was laid out.
  relayout();
}

/** Re-fits the page to the surface and keeps the first character on screen in view. */
function relayout(): void {
  const r = reading;
  if (!r || busy) return;
  const before = r.layout.geometry;
  const geometry = fitPage();
  if (geometry.pageWidth === before.pageWidth && geometry.pageHeight === before.pageHeight) return;
  const anchor = pageAnchor(r, r.pageIndex);
  turn.abort();
  r.layout.resize(geometry);
  r.pageIndex = r.layout.locateAnchor(anchor)?.pageIndex ?? 0;
  renderCurrent();
}

// ── Chrome ──

function setChromeHidden(hidden: boolean): void {
  reader.classList.toggle('mejiro-reader--chrome-hidden', hidden);
  topBar.inert = hidden;
  bottomBar.inert = hidden;
}

function pressOnly(group: HTMLElement, pressed: HTMLElement): void {
  for (const button of group.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button === pressed));
  }
}

function onGroupClick(group: HTMLElement, key: string, apply: (button: HTMLElement) => void): void {
  group.addEventListener('click', (e) => {
    const button = (e.target as Element).closest<HTMLElement>(`button[data-${key}]`);
    if (!button) return;
    pressOnly(group, button);
    apply(button);
  });
}

/** Applies a changed effect; geometry in flight belongs to the old one. */
function refreshEffect(): void {
  turn.abort();
  layer.dataset.mejiroTurnEffect = resolvedEffect();
}

onGroupClick(effectControls, 'effect', (button) => {
  effect = button.dataset.effect === 'slide' ? 'slide' : 'curl';
  refreshEffect();
});

onGroupClick(paperControls, 'paper', (button) => {
  const { paper, ink } = button.dataset;
  if (paper && ink) {
    reader.style.setProperty('--mejiro-bg-paper', paper);
    reader.style.setProperty('--mejiro-ink', ink);
    reader.dataset.mejiroCustomPaper = '';
  } else {
    reader.style.removeProperty('--mejiro-bg-paper');
    reader.style.removeProperty('--mejiro-ink');
    delete reader.dataset.mejiroCustomPaper;
  }
});

onGroupClick(textureControls, 'texture', (button) => {
  reader.dataset.mejiroPaperTexture = button.dataset.texture ?? 'grain';
});

// The label follows the thumb; the position moves only when the thumb is let go.
slider.addEventListener('input', () => {
  sliderLabel.textContent = percentText(Number(slider.value) / SLIDER_STEPS);
});
slider.addEventListener('change', () => {
  const r = reading;
  if (!r || busy) return;
  const anchor = r.progress.anchorAt(Number(slider.value) / SLIDER_STEPS);
  if (anchor.chapterIndex !== r.chapterIndex) {
    void openChapter(anchor.chapterIndex, anchor);
    return;
  }
  turn.abort();
  r.pageIndex = r.layout.locateAnchor(anchor)?.pageIndex ?? r.pageIndex;
  renderCurrent();
});

layer.addEventListener('pointerdown', (e) => turn.down(e));
layer.addEventListener('pointermove', (e) => turn.move(e));
layer.addEventListener('pointerup', (e) => turn.up(e));
layer.addEventListener('pointercancel', (e) => turn.lose(e));
layer.addEventListener('lostpointercapture', (e) => turn.lose(e));
layer.addEventListener('click', (e) => {
  const r = reading;
  if (turn.takeClick() || !r) return;
  if ((e.target as Element).closest('a')) return;
  const rect = layer.getBoundingClientRect();
  const action = tapZoneAt((e.clientX - rect.left) / rect.width, r.tapZones);
  if (action === 'chrome') {
    setChromeHidden(!reader.classList.contains('mejiro-reader--chrome-hidden'));
  } else if (action === 'next' || action === 'prev') {
    requestTurn(action);
  }
});

document.addEventListener('keydown', (e) => {
  const r = reading;
  if (!r || e.altKey || e.ctrlKey || e.metaKey) return;
  if ((e.target as Element).closest('input, select, textarea')) return;
  // Pages advance toward the left in a right-to-left book.
  const nextKey = r.progression === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
  const prevKey = r.progression === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
  if (e.key !== nextKey && e.key !== prevKey) return;
  e.preventDefault();
  requestTurn(e.key === nextKey ? 'next' : 'prev');
});

const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
reducedMotion = motionQuery.matches;
motionQuery.addEventListener('change', () => {
  reducedMotion = motionQuery.matches;
  refreshEffect();
});

let resizeTimer: ReturnType<typeof setTimeout> | undefined;
new ResizeObserver(() => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(relayout, RESIZE_DEBOUNCE_MS);
}).observe(surface);

// ── Boot ──

async function loadBook(): Promise<EpubBook> {
  const res = await fetch(BOOK_URL);
  // A dev server answers a missing file with index.html.
  if (!res.ok || res.headers.get('content-type')?.includes('text/html')) {
    throw new Error(`${BOOK_URL} is not available`);
  }
  return parseEpub(await res.arrayBuffer());
}

async function boot(): Promise<void> {
  try {
    const epub = await loadBook();
    const chapter = epub.chapters[0];
    if (!chapter) throw new Error('The book has no chapters');
    fitPage();
    const layout = await book.layoutChapter(chapter);
    const progression = resolvePageProgressionDirection(epub.pageProgressionDirection);
    reading = {
      epub,
      progression,
      progress: createReadingProgress(epub.chapters),
      tapZones: resolveTapZones(undefined, progression),
      chapterIndex: 0,
      layout,
      pageIndex: 0,
    };
    layer.dataset.mejiroTurnEffect = resolvedEffect();
    layer.dataset.mejiroTurnProgression = progression;
    bookTitleEl.textContent = epub.title;
    // A right-to-left book starts at the right end of its slider.
    if (progression === 'rtl') slider.dir = 'rtl';
    slider.disabled = false;
    renderCurrent();
    statusEl.replaceWith(layer);
    // The surface may have changed size while the book was loading.
    relayout();
  } catch (err) {
    console.error('Failed to open the sample book:', err);
    statusEl.classList.remove('mejiro-reader-loading');
    statusEl.textContent = 'The sample book could not be opened.';
  }
}

void boot();
