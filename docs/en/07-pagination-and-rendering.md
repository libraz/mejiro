# Pagination & Rendering

> **Tip:** For most applications, [`MejiroBook`](10-api-reference.md) from `@libraz/mejiro/book` is the recommended approach. It handles layout, pagination, and image exclusion in a single high-level API. The manual pipeline described below is useful when you need fine-grained control.

After computing line breaks, the next steps are:

1. Build paragraph measures (line pitch, gaps)
2. Paginate -- distribute lines across fixed-size pages
3. Build render pages -- convert page slices into renderable data
4. Render to DOM (vanilla JS, React, or Vue)

This document covers steps 1--3 and vanilla DOM rendering. For React and Vue components, see [React & Vue](./08-react-and-vue.md).

## 1. RenderEntry

`RenderEntry` is the bridge between layout results and the rendering pipeline. Build one per paragraph from the output of `MejiroBrowser.layoutParagraphs()`:

<!-- doc-example: 07-walkthrough.ts#entries -->
```ts
import type { RenderEntry } from '@libraz/mejiro/render';

const entries: RenderEntry[] = chapter.paragraphs.map((p, i) => ({
  chars: result.paragraphs[i].chars,
  breakPoints: result.paragraphs[i].breakResult.breakPoints,
  inlineAnnotations: p.inlineAnnotations ?? [],
  kind: p.kind,
  headingLevel: p.headingLevel,
}));
```

| Field | Type | Description |
|-------|------|-------------|
| `chars` | `readonly string[]` | The paragraph text as one entry per Unicode code point, index-aligned with the code points `breakPoints` refers to. A variation selector or combining mark is its own entry; line breaking never separates it from its base. |
| `breakPoints` | `Uint32Array` | Break points from the line breaking algorithm. |
| `inlineAnnotations` | `readonly InlineAnnotation[]` | Inline ruby / emphasis / tcy / link annotations for this paragraph. |
| `kind` | `ParagraphKind \| undefined` | Structural classification (`'body'`, `'heading'`, `'blockquote'`, `'sceneBreak'`, `'pre'`, `'figure'`). Survives pagination into `RenderParagraph.kind`, where it selects the `mejiro-paragraph--*` class. Defaults to `'body'`. |
| `headingLevel` | `HeadingLevel \| undefined` | Heading level (1--6). Carry it through: without it every heading gets the same size, because per-level `headingStyles` are keyed on it, and the class falls back to the generic `--heading` modifier. |

## 2. buildParagraphMeasures()

Converts render entries into `ParagraphMeasure[]` for use with `paginate()`. Computes line pitch (font size x line spacing) and inter-paragraph gaps based on whether each paragraph is a heading or body text.

<!-- doc-example: 07-walkthrough.ts#measures -->
```ts
import { buildParagraphMeasures } from '@libraz/mejiro/render';

const measures = buildParagraphMeasures(entries, {
  fontSize: 16,
  lineSpacing: 1.8,
  headingScale: 1.4,
  paragraphGapEm: 0.4,
});
```

### MeasureOptions

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `fontSize` | `number` | (required) | Base font size in px. |
| `lineSpacing` | `number` | `DEFAULT_LINE_SPACING` (1.8) | Line spacing multiplier. A paragraph containing ruby or emphasis budgets at least `1.5` em per line whatever the value, the height the browser draws such a line at. |
| `headingScale` | `number` | `1.4` | Heading font scale. A heading without a level takes it as is (`16 * 1.4 = 22.4`); levels 1--6 scale their `DEFAULT_HEADING_STYLES` size (1.6 / 1.4 / 1.2 / 1.1 / 1 / 1, the sizes the stylesheet draws) in proportion to it, so `2.8` doubles every level. A level's own `headingStyles` scale wins. |
| `paragraphGapEm` | `number` | `0.4` | Gap before body paragraphs in em units. |
| `headingGapEm` | `number` | -- | Gap after heading paragraphs in em units, for every level `headingStyles` does not override. Unset, each level takes its `DEFAULT_HEADING_STYLES` gap (1.4 / 1.2 / 1 / 0.8 / 0.6 / 0.6), which the stylesheet also draws, and a heading without a level takes `1.2`. |
| `headingStyles` | `Record<number, HeadingStyle>` | -- | Per-level overrides of `scale` and `gapAfterEm`, keyed by heading level (1--6). A level left out keeps its default. |

### ParagraphMeasure

Each returned `ParagraphMeasure` contains:

| Field | Type | Description |
|-------|------|-------------|
| `lineCount` | `number` | Number of lines (`breakPoints.length + 1`). |
| `linePitch` | `number` | Size of each line in the block direction (px). `fontSize * lineSpacing` for body, `headingFontSize * lineSpacing` for headings. |
| `gapBefore` | `number` | Gap before this paragraph (px), matching the margins the bundled stylesheets draw: the previous paragraph's heading gap after a heading, `1em` after a blockquote, otherwise the paragraph's own kind gap (`0.8em` blockquote, `1.2em` scene break, `1em` figure) or `paragraphGap`. All gaps are in base-font em. Ignored when the paragraph starts a page. |
| `keepWithNext` | `true` \| absent | Set on headings, so `paginate()` keeps a heading on the same page as the first line of the paragraph after it. |

## 3. paginate()

Distributes paragraph lines across pages of fixed block size, splitting paragraphs at page boundaries when necessary. A paragraph marked `keepWithNext` is never left as the last column of a page: when the first line of the paragraph after it would land on the next page, the marked paragraph (or a run of them, such as a chapter title followed by a section heading) moves to that page too, unless the run and that line could not share a page even then.

<!-- doc-example: 07-walkthrough.ts#paginate -->
```ts
import { paginate } from '@libraz/mejiro';

const pages = paginate(400, measures);

// pages[0] = [{ paragraphIndex: 0, lineStart: 0, lineEnd: 5 }, ...]
// pages[1] = [...]
```

### Parameters

| Parameter | Type | Description |
|-----------|------|-------------|
| `pageBlockSize` | `number` | Available size in the block direction per page (px). In vertical-rl, this is the page **width** (columns flow right-to-left). |
| `paragraphs` | `ParagraphMeasure[]` | Measures for each paragraph. |

### Returns: `PageSlice[][]`

An array of pages, each containing an array of paragraph slices:

```ts
interface PageSlice {
  paragraphIndex: number;  // Index in the entries array
  lineStart: number;       // First line (0-based)
  lineEnd: number;         // End line (exclusive)
}
```

A paragraph that spans a page boundary will produce two `PageSlice` entries -- one on each page -- with different `lineStart`/`lineEnd` ranges.

## 4. buildRenderPage()

Converts page slices and render entries into a framework-agnostic `RenderPage` data structure ready for rendering.

<!-- doc-example: 07-walkthrough.ts#render-page -->
```ts
import { buildRenderPage } from '@libraz/mejiro/render';

const renderPage = buildRenderPage(pages[0], entries);
```

### RenderPage Structure

```ts
interface RenderPage {
  readonly paragraphs: readonly RenderParagraph[];
}

interface RenderParagraph {
  readonly lines: readonly RenderLine[];
  readonly headingLevel?: HeadingLevel;
  readonly kind?: ParagraphKind;
  readonly scale?: number;
}

interface RenderLine {
  readonly segments: readonly RenderSegment[];
}

type RenderSegment =
  | { type: 'text'; text: string }
  | { type: 'ruby'; text: string; rubyText: string; children?: readonly RenderSegment[] }
  | {
      type: 'emphasis';
      text: string;
      style: 'sesame' | 'dot' | 'circle';
      children?: readonly RenderSegment[];
    }
  | { type: 'tcy'; text: string; children?: readonly RenderSegment[] }
  | { type: 'em'; text: string; children?: readonly RenderSegment[] }
  | { type: 'strong'; text: string; children?: readonly RenderSegment[] }
  | { type: 'link'; text: string; href: string; title?: string; children?: readonly RenderSegment[] }
  | { type: 'footnote-ref'; text: string; noteId: string; children?: readonly RenderSegment[] };
```

Each line is split into segments. `text` contains plain text, `ruby` contains its base text under `text` and its ruby (furigana) reading under `rubyText`, and other segment types represent inline emphasis, tate-chu-yoko, semantic emphasis, links, and footnote references.

`text` is the span's content flattened to a string, and `children` covers the same range with the annotations nested inside it (ruby inside emphasis, tate-chu-yoko inside a link, and so on). Draw one of the two, never both, or the characters appear twice: when `children` is present, render the children instead of the parent's own `text`. A renderer that only needs plain text reads `text` and ignores `children`. `segmentToInlineNode()` makes that choice for you.

## 5. mejiro.css

Required CSS for layout. Import it in your application:

```ts
import '@libraz/mejiro/render/mejiro.css';
```

### CSS Classes

| Class | Purpose |
|-------|---------|
| `.mejiro-page` | Root container. Sets `writing-mode: vertical-rl; width: 100%`. |
| `.mejiro-paragraph` | Paragraph block; each one opens its own column. `writing-mode: vertical-rl; display: block; white-space: nowrap; font-size: calc(var(--mejiro-paragraph-scale) * 1em); margin-right: calc(0.4em / var(--mejiro-paragraph-scale))`. The scale is `1` on body paragraphs; every paragraph margin divides by it, so gaps stay in the page's base em on headings too. |
| `.mejiro-paragraph:first-child` | Removes the block-start margin (`margin-right: 0`) on the first paragraph. |
| `.mejiro-paragraph--heading` | Heading style. `--mejiro-paragraph-scale: 1.4; font-weight: 700; height: 100%`. `--h1` to `--h6` set the scale to 1.6 / 1.4 / 1.2 / 1.1 / 1 / 1, the default heading sizes. A page built by `ChapterLayout` carries the scale it measured each heading at in `RenderParagraph.scale`, and the page components set it as an inline `--mejiro-paragraph-scale`, so a non-default `headingScale` or `headingStyles` is drawn at the measured size. |
| `.mejiro-paragraph--heading + .mejiro-paragraph` | Gap after a heading (`margin-right: calc(1.2em / var(--mejiro-paragraph-scale))`, 1.2 base em). |
| `.mejiro-paragraph--pre` | Preformatted paragraph. Sets `white-space: pre` only; the body font is kept. |
| `.mejiro-page--static .mejiro-paragraph` | Set on `renderEpubStatic()` output, which has no per-line breaks: `display: block; white-space: normal`, so paragraphs wrap within the page. `pre` paragraphs keep `white-space: pre`. |
| `.mejiro-page ruby` | `ruby-align: center`. |
| `.mejiro-page rt` | `font-size: 0.5em; font-weight: 400`. |

Paragraph gaps are declared as `margin-right` because in `vertical-rl` the block-start
side is the right side: columns flow right to left, so the gap *before* a paragraph sits
on its right. Overriding `margin-left` adds a second gap on the opposite side instead of
changing the existing one.

## 6. Vanilla DOM Rendering

Rendering a `RenderPage` to DOM without a framework. `paragraphClassName()` is the
single source of the `mejiro-paragraph--*` modifiers, so the client renderer and
`renderEpubStatic()` agree on the class list:

<!-- doc-example: 07-render-dom.ts#render-page -->
```ts
import { paragraphClassName, type RenderPage } from '@libraz/mejiro/render';

function renderPageToDOM(container: HTMLElement, page: RenderPage): void {
  container.replaceChildren();
  container.classList.add('mejiro-page');

  for (const paragraph of page.paragraphs) {
    const div = document.createElement('div');
    div.className = paragraphClassName(paragraph.kind, paragraph.headingLevel);
    // The heading size the layout measured, when it differs from the stylesheet default.
    if (paragraph.scale != null) {
      div.style.setProperty('--mejiro-paragraph-scale', String(paragraph.scale));
    }

    for (let li = 0; li < paragraph.lines.length; li++) {
      if (li > 0) div.appendChild(document.createElement('br'));
      for (const segment of paragraph.lines[li].segments) {
        appendInlineNode(div, segmentToInlineNode(segment));
      }
    }

    container.appendChild(div);
  }
}
```

`segmentToInlineNode()` (exported from `@libraz/mejiro/render`) resolves every
`RenderSegment` variant — including nested `children` and unsafe link URLs, which lose
only their anchor — into a small, framework-agnostic element description:

<!-- doc-example: 07-render-dom.ts#inline-node -->
```ts
import { type InlineRenderNode, segmentToInlineNode } from '@libraz/mejiro/render';

function appendInlineNode(parent: Node, node: InlineRenderNode): void {
  if (node.type === 'text') {
    parent.appendChild(document.createTextNode(node.text));
    return;
  }
  const el = document.createElement(node.tag);
  if (node.className) el.className = node.className;
  if (node.href) el.setAttribute('href', node.href);
  if (node.title) el.title = node.title;
  for (const child of node.children) appendInlineNode(el, child);
  parent.appendChild(el);
}
```

The resulting markup per segment type:

| Segment type | Markup |
|--------------|--------|
| `text` | text node |
| `ruby` | `<ruby>base<rt>rubyText</rt></ruby>` |
| `emphasis` | `<span class="mejiro-emphasis mejiro-emphasis--sesame">` (or `--dot` / `--circle`) |
| `tcy` | `<span class="mejiro-tcy">` |
| `em` | `<em>` |
| `strong` | `<strong>` |
| `link` | `<a href>` with an optional `title`; a URL rejected by the sanitizer drops the `<a>` and keeps its content (a lone node as-is, several grouped in a plain `<span>`) |
| `footnote-ref` | `<a class="mejiro-footnote-ref" href="#noteId">` |

Branching on `segment.type` by hand is still fine, but the branch must be exhaustive:
a two-way `text` / `ruby` split emits `<ruby>undefined<rt>undefined</rt></ruby>` for
emphasis, tate-chu-yoko, links and footnote references.

## 7. Complete Example

Full pipeline from text to rendered pages:

<!-- doc-example: 07-pipeline.ts#pipeline -->
```ts
import { paginate } from '@libraz/mejiro';
import { DEFAULT_HEADING_STYLES } from '@libraz/mejiro/book';
import { MejiroBrowser } from '@libraz/mejiro/browser';
import { buildParagraphMeasures, buildRenderPage, type RenderEntry } from '@libraz/mejiro/render';
import '@libraz/mejiro/render/mejiro.css';

// 1. Create a MejiroBrowser instance
const fontSize = 16;
const mejiro = new MejiroBrowser({
  fontFamily: '"Noto Serif JP"',
  fontSize: fontSize,
});

// 2. Lay out a chapter. The level-1 heading is broken at the size
// buildParagraphMeasures() measures it at: its scale, rounded to whole pixels.
const headingSize = Math.round(fontSize * (DEFAULT_HEADING_STYLES[1].scale ?? 1));
const result = await mejiro.layoutParagraphs({
  paragraphs: [
    { text: '第一章', fontSize: headingSize },
    { text: '吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。' },
  ],
  lineWidth: mejiro.verticalLineWidth({ containerHeight: 600 }),
});

// 3. Build render entries
const entries: RenderEntry[] = [
  {
    chars: result.paragraphs[0].chars,
    breakPoints: result.paragraphs[0].breakResult.breakPoints,
    inlineAnnotations: [],
    kind: 'heading',
    headingLevel: 1,
  },
  {
    chars: result.paragraphs[1].chars,
    breakPoints: result.paragraphs[1].breakResult.breakPoints,
    inlineAnnotations: [],
    kind: 'body',
  },
];

// 4. Build measures and paginate
const measures = buildParagraphMeasures(entries, {
  fontSize,
  lineSpacing: 1.8,
});
const pages = paginate(400, measures);

// 5. Render each page, drawing the heading at the size it was broken at
const container = document.getElementById('reader')!;
for (let i = 0; i < pages.length; i++) {
  const pageDiv = document.createElement('div');
  const renderPage = buildRenderPage(pages[i], entries);
  renderPageToDOM(pageDiv, {
    paragraphs: renderPage.paragraphs.map((p) =>
      p.headingLevel != null ? { ...p, scale: headingSize / fontSize } : p,
    ),
  });
  container.appendChild(pageDiv);
}
```

---

## Related Documentation

- [Browser Integration](./05-browser-integration.md) -- MejiroBrowser, font measurement, layoutChapter
- [EPUB](./06-epub.md) -- EPUB parsing and ruby extraction
- [React & Vue](./08-react-and-vue.md) -- Framework components for rendering
- [Core Concepts](./02-core-concepts.md) -- Architecture, data flow, TypedArrays
