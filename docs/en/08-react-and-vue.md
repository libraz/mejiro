# React and Vue Components

Both packages provide reader, editor, shelf, TOC, page, and overlay components plus hooks/composables:

- **`MejiroPageView`** (recommended) -- Renders a `PageResult` from the high-level `MejiroBook` API, with automatic slot-based rendering when images are present.
- **`useImageOverlay`** -- Hook (React) / composable (Vue) for draggable/resizable image overlays with real-time text reflow.
- **`MejiroPage`** (low-level) -- Renders a raw `RenderPage` directly. For manual pagination workflows.

## 1. React

### Installation

```bash
npm install @libraz/mejiro @libraz/mejiro-react react
npm install -D @types/react
```

Peer dependencies: `react >= 18`; TypeScript projects should install `@types/react >= 18` matching their React version.

### Choosing a component

- **`<MejiroReader>`** -- the all-in-one reader. Hand it an EPUB and you get a working viewer with chapter navigation, settings panel, paged spreads, page turns, and keyboard bindings out of the box; it adds a header when you give it a `title`. Start here for "public reading page" use cases such as a novel-submission site.
- **`<MejiroEditor>` / `<MejiroManuscriptEditor>`** -- editors for an existing EPUB and for plain-text manuscripts respectively. Pair with `useEditableEpub` / `useEpubProject` when you want headless state with your own UI.
- **`<MejiroPageView>`** -- per-page renderer. Use it when you need to embed pages inside a custom layout (comment column, share buttons, etc.) instead of the bundled reader chrome.
- **`<MejiroPage>`** -- lowest-level renderer for a single `RenderPage` under CSS `writing-mode: vertical-rl`. Use it when you drive paginate / buildRenderPage yourself.

### MejiroReader (full reader)

There are four mutually exclusive source modes, enforced by a TypeScript discriminated union:

```tsx
import { MejiroReader } from '@libraz/mejiro-react';

// 1. Fetch and open from a URL (shortest path)
<MejiroReader epubUrl="/books/sample.epub" />

// 2. Pass an already-parsed EpubBook (e.g. parsed on the server)
<MejiroReader epub={epubBook} />

// 3. Let the reader collect a file via drop zone / file picker
<MejiroReader features={{ dropZone: true }} />

// 4. Render manuscript chapters directly, with no EPUB round-trip
<MejiroReader manuscript={chapters} dialect="mejiro" />
```

In manuscript mode each chapter body is split into paragraphs on blank lines and parsed
with `parseManuscript()` before layout, which makes it the mode to use for live preview
inside a custom manuscript editor.

The shortest call shows the book with the page indicator, the settings button and the chapter selector; there is no header until you give the reader a `title` (or a `logo`), and no development statistics. The controls and input behaviours are switched in one `features` prop (`MejiroReaderFeatures`): `settings`, `pageIndicator`, `stats`, `imageOverlayButton`, `dropZone`, `keyboard`, `surfaceTap` and the ones introduced under [Reader features](#reader-features). A key left out keeps its default, so `features={{ stats: true }}` turns the statistics on and leaves everything else as it was. `chapterNavMode` (`'none'` hides the chapter navigation) stays a prop of its own:

```tsx
<MejiroReader epubUrl="/books/sample.epub" title="吾輩は猫である" features={{ settings: false }} />
```

The arrow keys and Escape act on the reader root once it has focus, so several readers on one page do not steal each other's keys.

#### Reading position props

`chapterIndex`, `spreadIndex` and `anchor` set where the reader opens. Passing the matching handler — `onChapterIndexChange`, `onSpreadIndexChange`, `onAnchorChange` — makes that value controlled: the reader reports each move through the handler and shows what the prop says. Without the handler the prop is only the starting position. A given `anchor` decides the chapter and spread, and the reader holds it as soon as any of the three handlers is passed. A controlled `spreadIndex` stays in force through a chapter change and a book change, clamped to the spreads there. A move the host makes by changing a prop is not reported back through the handlers; when the host declines a move, the handler has reported the requested position and the return to the prop's position is not reported.

- `spreadIndex` always counts spreads of the chapter layout, also in single-page mode. Given alone in single-page mode, the reader opens the right page of that spread (the first in reading order). Turning from the right to the left page of one spread keeps the spread, so `onSpreadIndexChange` does not fire; follow `onAnchorChange` for page-level changes.
- `anchor` (a `ReadingAnchor`) wins over `chapterIndex` and `spreadIndex` when both are given, and survives re-layout, which a spread index does not.
- A position that is not finite reads as `0`, a fraction is truncated, and an index past the end is clamped.

```tsx
const [chapterIndex, setChapterIndex] = useState(0);

<MejiroReader epub={epub} chapterIndex={chapterIndex} onChapterIndexChange={setChapterIndex} />
```

#### MejiroReader imperative handle

`ref` exposes `MejiroReaderHandle` so the host can drive navigation from custom buttons or persist the reading position to a backend.

```tsx
import { useRef } from 'react';
import type { MejiroReaderHandle } from '@libraz/mejiro-react';

const reader = useRef<MejiroReaderHandle>(null);

<MejiroReader ref={reader} epubUrl="/books/sample.epub" />

reader.current?.goToSpread(12);
```

| Method | Signature | Purpose |
|--------|-----------|---------|
| `goToSpread` | `(spreadIndex: number) => void` | Jump to a layout spread (0-based, clamped to the chapter's spreads; in single-page mode it opens on the spread's right page). Throws `RangeError` for a non-integer. |
| `next` | `() => void` | Advance one spread. |
| `prev` | `() => void` | Go back one spread. |
| `goToChapter` | `(index: number) => void` | Switch chapter (clamped to the book's chapters); resets the spread index to 0. |
| `getSpreadPosition` | `() => SpreadPosition` | Returns `{ chapterIndex, spreadIndex, spreadCount, pageCount }`. |
| `goToAnchor` | `(anchor: ReadingAnchor) => Promise<void>` | Navigate to a `ReadingAnchor`, without the page-turn animation; switches chapters first if needed. A call made before the book has loaded is applied once it has. The promise resolves once the spread is applied, or without moving when the anchor's chapter or position does not exist in the book. If a later `goToAnchor` supersedes the previous call, the earlier promise resolves immediately. The promise also resolves on unmount so `await` cannot hang. Not pushed onto the back stack. |
| `getAnchor` | `() => ReadingAnchor \| null` | Anchor at the start of the text on the current spread, or `null` before layout is ready. When an image covers a whole page, the anchor comes from the next page with text. |
| `getVisibleRange` | `() => ReadingAnchorRange \| null` | Half-open range visible on the current spread, as `{ chapterIndex, start, end }`; `end` points at the start of the text on the next spread that has any (or the end of the chapter). |
| `goBack` | `() => Promise<void>` | Return to the position left by the latest jump (see [Going back](#going-back)) and drop it from the back stack. Resolves like `goToAnchor`, and at once when there is nothing to return to. |
| `canGoBack` | `() => boolean` | Whether `goBack` has a position to return to. It changes on the reader's own jumps, on `goBack` and when the book changes; re-read it on `spreadIndexChange`. No event fires for a jump or `goBack` that stays on the spread shown, nor for a book change. |
| `updateOptions` | `(patch: BookOptionsPatch) => Promise<void>` | Change fonts / sizes at runtime; re-measures and re-lays out asynchronously. |
| `subscribe` | `(event, listener) => () => void` | Subscribe to a lifecycle event; the returned function detaches the listener. |

Lifecycle events available via `subscribe`:

| Event | Payload | Fires |
|-------|---------|-------|
| `spreadIndexChange` | `{ chapterIndex, spreadIndex }` | After the current spread index changes. |
| `turnStart` | `{ from }` | When a turn begins, before the new spread is shown. |
| `turnEnd` | `{ to }` | When a turn completes. Under the `curl` and `slide` effects a drag released without turning also fires it, with `to` the index that stayed on screen. |
| `chapterFinished` | `{ chapterIndex }` | When the reader reaches the last spread of a chapter. Mirrors the `onChapterFinished` prop, which receives the chapter index. |

The first position the reader settles on after loading is the baseline and fires nothing. After that, each change of chapter or spread index fires `spreadIndexChange` once, then `chapterFinished` if the new index is the last one in the chapter, and a re-layout that keeps the index fires nothing. The `onPageRead(anchor, dwellMs)` prop fires on the same transitions, for the spread that was left; a book swap and unmount do not fire it. When an uncontrolled reader on another chapter resets to chapter 0 on a book swap, `onChapterIndexChange` fires with `0`. React and Vue emit the same sequence.

In single-page mode (`spreadMode="single"`, or `"auto"` on a portrait surface) the reader shows one page at a time. `next` and `prev` then move by page and `goToSpread` takes a layout spread, while `spreadIndex`, `onSpreadIndexChange`, the `spreadIndexChange` event and `SpreadPosition` keep counting layout spreads. `getAnchor` and `getVisibleRange` cover the current page. When `"auto"` switches mode, the index is converted so the page on screen stays visible.

#### Persisting the reading position

`useReadingPosition` stores positions as a `ReadingAnchor` (`{ chapterIndex, paragraphIndex, charIndex }`). Unlike a spread index, anchors survive font-size changes and viewport resizes because they reference logical content, so they round-trip cleanly through any reflow.

```tsx
import { MejiroReader, useReadingPosition } from '@libraz/mejiro-react';

const { position, save } = useReadingPosition({
  key: `mejiro:position:${bookId}`,
  // Defaults to `window.localStorage`. For server-backed persistence,
  // pass a custom { getItem, setItem, removeItem } implementation.
});

// The reader opens at the saved anchor and reports every move to save().
<MejiroReader epubUrl={url} anchor={position} onAnchorChange={save} />
```

The hook's `readerProps` is the same pair, so `<MejiroReader epubUrl={url} {...reading.readerProps} />` does the same job when the hook's result is kept as `reading`.

`storage` accepts any implementation of the minimal `localStorage`-shaped interface (`getItem` / `setItem` / `removeItem`). For async, server-backed persistence, the idiomatic pattern is to leave `storage` pointing at an in-memory mirror and use `onPositionChange` to forward each mutation. Send the bytes produced by `serializeReadingPosition` -- that is the same payload the hook writes to `storage`, and `parseReadingPosition` reads it back on the next visit:

```tsx
import { serializeReadingPosition } from '@libraz/mejiro';

const { position, save } = useReadingPosition({
  key: `mejiro:position:${bookId}`,
  onPositionChange: (next) => {
    void fetch(`/api/books/${bookId}/position`, {
      method: next ? 'PUT' : 'DELETE',
      body: next ? serializeReadingPosition(next) : undefined,
    });
  },
});
```

On the next visit, feed the stored string back through `parseReadingPosition` (or hand it to a `storage` whose `getItem` returns it) to get the anchor:

```tsx
import { parseReadingPosition } from '@libraz/mejiro';

const restored = parseReadingPosition(await loadPositionFromServer(bookId));
if (restored) reader.current?.goToAnchor(restored);
```

`onPositionChange` fires synchronously after `save()` or `clear()` (never on initial hydration or `key` changes). Local persistence stays on its own `debounceMs`, so you can pick a different rate for the network call without coordinating the two. A storage that throws, or data it cannot read back, is reported to `onError` (`storage-read-failed`, `storage-write-failed`, `storage-corrupt`); corrupt data is left in place until the first change.

### Reader features

`MejiroReader` carries the controls of a pocket e-book reader: page turns that follow the finger, reader preferences for the turn and the paper, configurable tap zones, page furniture in the margins, a reading-position slider, editable margins, safe-area insets and turning across chapters. Everything except the settings panel groups is off until you ask for it, so the shortest call keeps the plain reader:

```tsx
import type { MejiroReaderPreferences } from '@libraz/mejiro';
import { MejiroReader } from '@libraz/mejiro-react';
import { useState } from 'react';

const [preferences, setPreferences] = useState<MejiroReaderPreferences>({ turnEffect: 'curl' });

<MejiroReader
  epubUrl="/books/sample.epub"
  spreadMode="single"
  immersive
  preferences={preferences}
  onPreferencesChange={setPreferences}
  pageFurniture={{
    header: { left: ['chapterTitle'], right: ['bookTitle'] },
    footer: { left: ['remainingPageCount'], right: ['pageNumber', 'percent'] },
  }}
  features={{ pageSlider: true, chapterAdvance: true }}
/>
```

#### Page turns and swipe direction

`preferences.turnEffect` picks how a page turns:

| Value | Effect |
|---|---|
| `'fade'` | Timed cross-fade (default). |
| `'curl'` | The sheet folds back along a vertical line that follows the finger, showing the next page beneath. |
| `'slide'` | The sheet slides off with the finger, showing the next page beneath. |
| `'none'` | The page changes at once. |

Under `curl` and `slide` a horizontal drag on the page moves the sheet. On release the page turns once it has travelled a fifth of the width on screen (the page, or the whole spread), or on a quick flick, and otherwise springs back; either way it settles with the speed of the release. Tap zones, arrow keys and `MejiroReaderHandle.next()` / `prev()` play the same turn. A vertical drag is left alone. These effects apply in `mode="paginated"`, and under `prefers-reduced-motion: reduce` `curl` and `slide` change the page without motion. The fold shadow and the tint on the back of the turning sheet come from the `--mejiro-turn-shadow` and `--mejiro-turn-flap-shade` custom properties.

A swipe follows the book's page progression, which the reader reads from `EpubBook.pageProgressionDirection`: in a right-to-left book, the usual order for vertical Japanese, a rightward swipe turns forward and a leftward one turns back; in a left-to-right book it is the reverse. This holds for every effect, `fade` included, and the reader has no prop to reverse it. A host drawing `MejiroSpread` itself can reverse the direction its `onSwipe` handler receives.

At a chapter edge no sheet is drawn, since there is no page beneath it; the turn stops there unless chapter advance is on (below).

#### Reader preferences

`MejiroReaderPreferences` holds the appearance a reader changes: `turnEffect`, `paperColor` and `inkColor` (CSS colors) and `paperTexture` (`'grain'` default, `'laid'` or `'none'`). The built-in settings panel shows a page turn group and a paper group (paper and ink colors, each with a reset, and the texture), and edits the value.

`preferences` alone is the starting value, read once at mount, and the reader keeps the edits; passing `onPreferencesChange` makes it controlled, which is how a host saves the reader's choice. The value is plain JSON, so it can go straight into `localStorage` or a server. `paperColor` and `inkColor` override the theme's `--mejiro-bg-paper` and `--mejiro-ink` on the reader root, and the secondary text colors are derived from the two, so the reader stays legible on a custom paper. A custom `renderSettings` form receives `preferences` and `updatePreferences(patch)` in its slot.

The labels come from these `MejiroMessages` keys: `settingsTurnEffect`, `turnEffectCurl`, `turnEffectSlide`, `turnEffectFade`, `turnEffectNone`, `settingsPaper`, `settingsPaperColor`, `settingsInkColor`, `settingsColorReset`, `settingsPaperTexture`, `paperTextureGrain`, `paperTextureLaid` and `paperTextureNone`.

Three props carry the reader's settings, and each setting belongs to one of them. Each is controlled the same way: it is the starting value on its own, and passing its change callback (`onOptionsChange`, `onPreferencesChange`, `onPageGeometryChange`) makes the host the owner. `onOptionsChange` receives the whole next `options`, that is, `options` with the change laid over it, whether the change came from the settings panel, a custom `renderSettings` form or the handle's `updateOptions`.

| Prop | Holds |
|---|---|
| `options` | Type settings (`BookOptions`): `fontFamily`, `fontSize`, `lineSpacing`, `letterSpacing`, `showRuby`, `kinsoku`, `enableHanging`, and the construction-time keys |
| `preferences` | Page turn, auto turn and paper (`MejiroReaderPreferences`): `turnEffect`, `autoTurnSeconds`, `paperColor`, `inkColor`, `paperTexture` |
| `pageGeometry` | Page shape and padding (`FitPageSizeOptions`): `paddingX`, `paddingY`, `paddingBottom`, `aspect`, `minWidth`, `minHeight`, `maxHeight`, `headerOffset`, `gutterOffset`, `fullBleed`, `columns` |

#### Margins

The settings panel also has a margin group: left and right, top and bottom, in pixels from 0 to 200. Each edited field is laid over the matching field of `pageGeometry` and the chapter is laid out again; fields not edited keep following `pageGeometry` or the stylesheet. Pass `onPageGeometryChange` to own the margins instead: it receives `pageGeometry` with the edit merged in, and the edit takes effect when you pass that geometry back. A custom `renderSettings` form gets `pagePadding` (the margins in effect) and `updatePagePadding(patch)`.

The labels come from these `MejiroMessages` keys: `settingsMargins`, `settingsMarginX` (left and right), `settingsMarginY` (top) and `settingsMarginBottom`.

On a phone-sized viewport, where `COMPACT_VIEWPORT_QUERY` from `@libraz/mejiro/render` matches, the reader stylesheet narrows the default padding and gives the page the whole reading surface (`--mejiro-page-fit: full-bleed`). A host can follow the same breakpoint in its own chrome:

```ts
import { COMPACT_VIEWPORT_QUERY } from '@libraz/mejiro/render';

const compact = window.matchMedia(COMPACT_VIEWPORT_QUERY).matches;
```

#### Saving the reader's settings

`useReaderSettings` keeps what the person reading changed about type, paper and margins, so the next visit opens with the same settings. It stores only the keys the reader changed, under one key shared by every book; each key not changed follows `defaults`, which is read on every render and never stored. A default that changes later, such as a phone default, therefore applies wherever the reader kept it. `useCompactViewport()` reports whether the viewport is phone-sized (`COMPACT_VIEWPORT_QUERY`) and follows rotation:

```tsx
import { MejiroReader, useCompactViewport, useReaderSettings } from '@libraz/mejiro-react';

function Reader({ epub }) {
  const compact = useCompactViewport();
  const settings = useReaderSettings({
    key: 'mejiro:settings',
    defaults: { options: { fontSize: compact ? 18 : 16 } },
  });
  return <MejiroReader epub={epub} {...settings.readerProps} />;
}
```

`readerProps` is `{ options, onOptionsChange, preferences, onPreferencesChange, pageGeometry, onPageGeometryChange }`, so it makes all three controlled; each handler stores only the keys that differ from the settings in effect. `settings` holds the settings in effect (`defaults` with the stored keys laid over them), `update(patch)` stores keys from your own UI, with `undefined` handing a key back to `defaults`, and `clear()` forgets everything stored. `storage`, `debounceMs`, `onSettingsChange` and `onError` behave as in `useReadingPosition`; the stored payload is the string `serializeReaderSettings` writes and `parseReaderSettings` reads.

#### Tap zones

`tapZones` sets what a tap on the left, right and center of the page does: `'next'`, `'prev'`, `'chrome'` (show or hide the reader chrome) or `'none'`. Unset fields follow the page progression: in a right-to-left book the left zone turns forward and the right zone back, and the center toggles the chrome (with `features.surfaceTap`, the default). `sideRatio` (default `0.25`, at most `TAP_ZONE_SIDE_RATIO_MAX`, 0.5) is the share of the page width each side zone takes; the reader passes it to the zones as `--mejiro-tap-zone-width`.

The zones' accessible names come from these `MejiroMessages` keys: `nextSpread`, `prevSpread` and `toggleChrome`.

```tsx
<MejiroReader epubUrl="/books/sample.epub" tapZones={{ sideRatio: 0.3, center: 'next' }} />
```

#### Page furniture

`pageFurniture` declares the items printed in the top and bottom margins of each page, by line and by side: `bookTitle`, `chapterTitle`, `pageNumber`, `remainingPageCount` (pages left in the chapter), `percent` (position in the whole book) and `clock`. Items on one side are joined with an ideographic space. A declared `header` replaces the default running head; a `footer` is drawn in the bottom margin, independently of `pageNumbers`. `percent` counts characters over the whole book, so it does not wait for other chapters to be laid out. `clock` updates on the minute and is empty in server rendering. Without `pageFurniture` the default running head is drawn.

#### Page slider

`features.pageSlider` adds a bar under the pages holding a slider over the whole book, labelled with the percentage read and the page within the chapter. Moving the handle only updates the label; releasing it opens that position, in another chapter if need be. The slider runs in the book's page progression (the start is at the right edge of a right-to-left book), hides with the rest of the chrome, and floats over the page under `immersive` on a phone-sized viewport.

The slider's accessible name comes from `pageSlider`, and the percentage in its label from `progressPercent` (`{percent}`).

#### Safe area

The reader root pads itself by the `env(safe-area-inset-*)` insets, and under `immersive` on a phone-sized viewport the floating header and slider bar keep clear of them while the paper color runs under the notch. Browsers report the insets only when the page opts in with `viewport-fit=cover`; without it the padding is 0 and nothing changes:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
```

#### Chapter advance

By default a turn stops at the chapter edge. With `features.chapterAdvance`, a forward turn on the last page opens the next chapter at its start and a backward turn on the first page opens the previous chapter at its end, from a tap, a key, a swipe or a drag. The ends of the book still stop.

#### Building a page turn yourself

The reader is assembled from parts a custom reader can use directly. `usePageTurn` runs the drag and the settle and returns `turn`, `layerProps`, `start(direction)` and `cancel()`; `MejiroPageTurn` draws the layer around the live spread from `{...pageTurn.layerProps}`, with the destination page in `destination` and, for `curl` on a spread, the face of the turning sheet in `flap`; `useSpread().viewAt(index)` returns what to draw for a neighbouring index without moving to it. `onTurn` is where the host moves its index (`goTo(index, { animate: false })`), and `onBoundary` receives a request past the chapter edge. `MejiroPageSlider` with `createReadingProgress` from `@libraz/mejiro/book`, and `resolveTapZones` / `resolvePageFurniture` from `@libraz/mejiro/render`, cover the rest. See the [API reference](./10-api-reference.md) for their signatures.

### Bookmarks, search and selection

The reader also carries the tools for moving around a book and marking it: bookmarks, a search over every chapter, a way back after a jump, text selection with a menu, and a list of highlights and notes. Each is off until its `features` key is set. The reader stores nothing itself; it reports each change through a callback, and `useBookmarks` / `useAnnotations` persist the lists:

```tsx
import { MejiroReader, useAnnotations, useBookmarks } from '@libraz/mejiro-react';

function Reader({ bookId, epub }) {
  const marks = useBookmarks({ key: `mejiro:bookmarks:${bookId}` });
  const notes = useAnnotations({ key: `mejiro:ann:${bookId}` });
  return (
    <MejiroReader
      epub={epub}
      features={{ bookmarks: true, search: true, annotationList: true, selection: true }}
      {...marks.readerProps}
      {...notes.readerProps}
      selectionActions={[{ id: 'dictionary', label: 'Dictionary' }]}
      onSelectionAction={(id, selection) => openDictionary(selection.text)}
    />
  );
}
```

`readerProps` of each hook is the props to spread on the reader: `marks.readerProps` is `{ bookmarks, onBookmarkAdd, onBookmarkRemove }` and `notes.readerProps` is `{ annotations, onAnnotationAdd, onAnnotationUpdate, onAnnotationRemove }`. `useReadingPosition` has one too, `{ anchor, onAnchorChange }`. Each prop stays available on its own when you want to wire it by hand.

`features.bookmarks`, `features.search` and `features.annotationList` each add a header button (`annotationList` is named `…List` because `annotations` already names the highlights being drawn), and the header is drawn for them even without a `title`. The three open one sheet, `aside.mejiro-reader-sheet`, one at a time: beside the page, or over the whole reader on a phone-sized viewport. Its close button and Escape close it.

#### Bookmarks

The bookmark sheet lists `bookmarks` in reading order, each row showing the chapter title and an excerpt; selecting a row opens that position. With `onBookmarkAdd`, the top of the sheet has a button that bookmarks the page on screen: the callback receives a `BookmarkInput` holding the position and, as `excerpt`, the text there. With `onBookmarkRemove`, each row has a remove button. `useBookmarks` returns the sorted list and `add` / `remove` in the shape these props take.

#### Search

The search sheet runs `searchBook` over every chapter 200 ms after the query changes, and not while an input method is composing. Full-width and half-width letters and digits match each other, as do katakana and hiragana; a match never spans two paragraphs, and ruby readings are not searched. Each hit shows its chapter and the text around it. Selecting one opens it and marks the match with the `--mejiro-search-bg` custom property (`rgba(255, 138, 0, 0.4)` by default) until the next move or the next hit.

#### Going back

A jump from the page slider, a bookmark, a search hit, the highlight list or the chapter navigation pushes the position on screen onto a back stack of up to 20 positions, dropping the oldest. Page turns, chapter advance and `goToAnchor()` calls do not; the stack holds only the reader's own jumps. While the stack holds a position, the reader draws the bar under the pages, even without `features.pageSlider`, with a `button.mejiro-reader-back` that returns one step. `goBack()` and `canGoBack()` on the handle do the same from the host's own controls. A new book clears the stack.

#### Text selection and highlights

`features.selection` works in `mode="paginated"`. On a touch screen, holding a finger still for half a second selects the character under it, and dragging extends the selection; a press that moves first turns the page as before. A mouse selects by pressing and dragging on the text, so a mouse drag turns the page only from the margins, while the tap zones and keys keep working. Handles at both ends adjust the range.

When the selection ends, a menu opens above it, or below when there is no room:

| Item | Shown when | Action |
|---|---|---|
| Highlight, with color swatches | `onAnnotationAdd` is given | `onAnnotationAdd({ chapterIndex, start, end, color })`, with the swatch picked or the first of `highlightColors` |
| Note | `onAnnotationAdd` is given | Opens a note editor; saving adds a highlight in the first color with the `note` |
| Copy | always | Writes the text to the clipboard; a failure goes to `onError` as `environment-unsupported` (no Clipboard API) or `clipboard-failed` (the write was refused) |
| Search text | `features.search` | Opens the search sheet with the selected text as the query |
| `selectionActions` items | always | `onSelectionAction(id, { text, range })` |

Closing the menu clears the selection, and a page change closes both. A tap on a highlight that has an `id` opens a menu for that highlight: the swatches and Note with `onAnnotationUpdate`, Delete with `onAnnotationRemove`. A highlight without an `id` is drawn but does not respond to a tap. `highlightColors` replaces the swatches (`DEFAULT_HIGHLIGHT_COLORS` by default).

The highlight list opened by `features.annotationList` shows each `annotations` entry that has an `id`, with its color, chapter, text and note. Selecting a row opens the highlight; with `onAnnotationRemove`, each row has a remove button.

The labels come from these `MejiroMessages` keys, which `messages` overrides: `bookmarksButton`, `bookmarksTitle`, `bookmarkAdd`, `bookmarkRemove`, `bookmarksEmpty`, `searchButton`, `searchTitle`, `searchPlaceholder` (the whole-book search field; the table-of-contents filter uses `tocSearchPlaceholder`), `searchEmpty` (`{query}`), `searchResultCount` (`{count}`), `annotationsButton`, `annotationsTitle`, `annotationsEmpty`, `annotationRemove`, `selectionHighlight`, `selectionNote`, `selectionCopy`, `selectionSearch`, `selectionHandleStart`, `selectionHandleEnd`, `noteEditorPlaceholder`, `noteEditorSave`, `noteEditorCancel`, `goBack` and `closePanel`.

#### Building the panels yourself

The sheets and the menu are components a custom reader can use: `MejiroBookmarkList`, `MejiroSearchPanel` and `MejiroAnnotationList` for the lists, `MejiroSelectionMenu`, which positions itself inside its parent from an `anchorRect` in that parent's coordinates (it uses `placeMenu`), and `MejiroNoteEditor`. `searchBook`, `textOfRange` and `excerptAt` from `@libraz/mejiro/book` read the chapter sources without laying them out. On `MejiroSpread`, `selectionTrigger="long-press"`, `selection`, `onSelectionStart`, `onSelectionEnd` and `onHighlightSelect` give the same selection behaviour as the reader. See the [API reference](./10-api-reference.md) for their props.

### Typesetting settings and reading aids

The reader also lets the person reading change the letter spacing and hide ruby, turn pages automatically at a set interval, and listen to the book with the browser's speech synthesis:

```tsx
import type { MejiroReaderPreferences } from '@libraz/mejiro';
import { MejiroReader } from '@libraz/mejiro-react';
import { useState } from 'react';

const [preferences, setPreferences] = useState<MejiroReaderPreferences>({});

<MejiroReader
  epubUrl="/books/sample.epub"
  options={{ letterSpacing: 0.05 }}
  preferences={preferences}
  onPreferencesChange={setPreferences}
  features={{ readAloud: true }}
/>
```

#### Letter spacing and ruby

`letterSpacing` and `showRuby` are book options, passed in `options` like the font size, because both change where lines break. `letterSpacing` is extra space after every character in em, from 0 to 0.5 (default `0`); `showRuby: false` lays the text out as if it had no ruby, so the lines close up instead of keeping an empty ruby column (default `true`). The settings panel shows both in its layout group: a letter spacing input from 0 to 0.5 in steps of 0.02, and an on/off choice for ruby. Each change lays the chapter out again. Like the other typography fields, they are `EditableSettings` fields, so a custom `renderSettings` form edits them through `update`. The reader does not clamp an `options.letterSpacing` outside 0 to `LETTER_SPACING_MAX_EM`. A change to such a value is reported through `onError` as a `RangeError` and the previous options stay in place; passed at mount, it makes the `MejiroBook` constructor throw. Check a stored value against `LETTER_SPACING_MAX_EM` (0.5) before passing it back; a custom form can use the same constant as the `max` of its input.

`MejiroPageView`, `MejiroSpread` and `MejiroScrollView` draw the spacing through the `--mejiro-letter-spacing` custom property, taking the value from `layout.typography.letterSpacing`. Their `letterSpacing` prop (em) overrides it; leave it unset unless the page is drawn from a layout measured with a different value. See [Browser Integration](./05-browser-integration.md#letter-spacing) for how the stylesheet applies it.

#### Automatic page turning

`preferences.autoTurnSeconds` turns the page every that many seconds. Values from `AUTO_TURN_MIN_SECONDS` (3) to `AUTO_TURN_MAX_SECONDS` (120) are used, a larger finite value counts as 120, and `null`, an absent field, a non-finite value or a value below 3 leaves it off (the default). The settings panel offers Off and 5, 10, 15, 20, 30, 45 and 60 seconds in its page turn group; a saved value that is not in the list is added to it.

At the last page of a chapter, the next turn opens the following chapter at its start, whether or not `features.chapterAdvance` is set. The count waits while a pointer is pressed on the page, while the settings panel, a sheet, a menu or the note editor is open, while the document is hidden, while reading aloud is speaking or paused, and on the last page of the book. When the wait ends, the interval starts over.

Auto turn switches itself off by setting `autoTurnSeconds` to `null` in the preferences, which reaches `onPreferencesChange`, in two cases: on reaching the last page of the book, and when a chapter advance it asked for did not happen by the next tick (a controlled `chapterIndex` that the host kept). While it is on, the bar under the pages holds a `button.mejiro-reader-aid.mejiro-reader-autoturn-stop` that switches it off the same way.

#### Read aloud

`features.readAloud` adds read-aloud buttons to the bar under the pages:

| Button | Class | Shown when |
|---|---|---|
| Read aloud | `mejiro-reader-aid mejiro-reader-read-aloud-start` | Not speaking. While paused it resumes. |
| Pause | `mejiro-reader-aid mejiro-reader-read-aloud-pause` | Speaking |
| Stop | `mejiro-reader-aid mejiro-reader-read-aloud-stop` | Speaking or paused |

Reading starts at the top of the page on screen. The sentence being spoken is marked with the `--mejiro-speech-bg` custom property (`rgba(80, 160, 255, 0.3)` by default), and when it starts on another page the reader turns there. Ruby is read as its reading rather than its base text. At the end of a chapter the reader opens the next one and reads on from its start. Reading stops after the last chapter, when the next chapter did not open (a controlled `chapterIndex` the host kept), and when the chapter or the book changes some other way.

Read aloud depends on the Web Speech API (`speechSynthesis`). Where the browser has none, the start button is disabled and its tooltip is the `readAloudUnsupported` message. A failure while speaking reaches `onError` as `speech-failed`. Each sentence is a separate utterance, so a pause stops the sentence in progress and resuming starts that sentence again from its beginning. Speech pauses when the tab is hidden, and a sentence whose end is not reported within 30 seconds is skipped. The voice is the first whose language starts with `ja-JP`, or the browser's default voice.

The bar under the pages is drawn when any of `features.pageSlider`, `features.readAloud`, an active auto turn or a non-empty back stack calls for it. The buttons share the `mejiro-reader-aid` class: at least 44 px square, dimmed when disabled.

The labels come from these `MejiroMessages` keys: `settingsLetterSpacing`, `settingsRuby`, `settingsAutoTurn`, `autoTurnOff`, `autoTurnInterval` (`{seconds}`), `autoTurnStop`, `readAloudStart`, `readAloudPause`, `readAloudStop` and `readAloudUnsupported`.

#### Building the aids yourself

`useReadAloud` and `useAutoTurn` are the hooks the reader uses, and `buildSpeechSegments` from `@libraz/mejiro/book` splits a chapter into the sentences to speak:

```tsx
import { buildSpeechSegments } from '@libraz/mejiro/book';
import { useAutoTurn, useReadAloud } from '@libraz/mejiro-react';

const readAloud = useReadAloud({
  onSegmentStart: (segment) => setSpoken({ start: segment.start, end: segment.end }),
  onEnd: () => setSpoken(null),
});
readAloud.speak(buildSpeechSegments(epub.chapters[chapterIndex], { from: anchorOnScreen }));

useAutoTurn({ intervalSeconds: 15, paused: menuOpen || readAloud.speaking, onTurn: next });
```

`useReadAloud` options:

| Option | Type | Default | Description |
|---|---|---|---|
| `lang` | `string` | `'ja-JP'` | Language of the utterances; the first voice whose language starts with it is used, else the default voice. |
| `rate` | `number` | `1` | Speech rate, clamped to [`READ_ALOUD_RATE_MIN`, `READ_ALOUD_RATE_MAX`] (0.5 to 2); a non-finite value counts as 1. |
| `onSegmentStart` | `(segment: SpeechSegment, index: number) => void` | — | Called as each segment starts, with its index in the list given to `speak`. |
| `onEnd` | `() => void` | — | Called after the last segment, and at once for an empty list. Not called by `stop` or on an error. |
| `onError` | `(error: MejiroError) => void` | `console.warn` | Called with `speech-failed` when an utterance fails (the event's `error` code as `cause`), or `environment-unsupported` when `speak` runs where there is no speech synthesis. Speaking stops. |

`useReadAloud` return value:

| Key | Type | Description |
|---|---|---|
| `supported` | `boolean` | Whether the environment can speak. `false` until the component has mounted. |
| `speaking` | `boolean` | A segment is being spoken. |
| `paused` | `boolean` | Between `pause` and `resume` or `stop`. |
| `speak` | `(segments: readonly SpeechSegment[]) => void` | Speaks the segments in order, replacing any speech in progress. |
| `pause` | `() => void` | Stops the current segment and keeps its position. Also runs when the document becomes hidden. |
| `resume` | `() => void` | Speaks again from the start of the segment `pause` stopped in. |
| `stop` | `() => void` | Stops speaking and forgets the position. |

Speech is cancelled on unmount.

`useAutoTurn` options:

| Option | Type | Default | Description |
|---|---|---|---|
| `intervalSeconds` | `number \| null` | `null` | Seconds between turns. Above `AUTO_TURN_MAX_SECONDS` (120) counts as 120; absent, `null`, a non-finite value or one below `AUTO_TURN_MIN_SECONDS` (3) keeps it off. |
| `paused` | `boolean` | `false` | No turn fires while it is true; the interval starts over when it clears. |
| `onTurn` | `() => void` | (required) | Called on every tick. |

`useAutoTurn` return value:

| Key | Type | Description |
|---|---|---|
| `running` | `boolean` | A timer is counting: the interval is valid and `paused` is false. |

`buildSpeechSegments(chapter, { from?, useRubyReading? })` ends a sentence after `。！？!?` (a run counts once) with the closing brackets `」』）〉》` that follow, and at the end of each paragraph. Each `SpeechSegment` holds the `text` to speak, with ruby base text replaced by its reading unless `useRubyReading` is `false`, and the `start` / `end` anchors of the sentence in the original text. `from` starts the list at the sentence containing that position.

### MejiroPageView (Recommended)

`MejiroPageView` takes a `PageResult` from `ChapterLayout.getSpread()` and handles rendering automatically -- including slot-based absolute positioning when images are present.

Props:

| Prop | Type | Description |
|------|------|-------------|
| `result` | `PageResult` | Required. Page data from `layout.getSpread()`. |
| `layout` | `ChapterLayout` | Supplies the default `fontFamily`, `lineSpacing` and `letterSpacing` from `layout.typography`. |
| `fontFamily` | `string` | Font family for slot-based rendering. |
| `lineSpacing` | `number` | Line spacing multiplier for slot-based rendering. |
| `letterSpacing` | `number` | Letter spacing in em, set as `--mejiro-letter-spacing` on the page (omitted when 0). Defaults to `layout.typography.letterSpacing`. |
| `slotMode` | `boolean` | Force slot-based rendering (set it from `result.hasImages`). |
| `className` | `string` | Additional CSS class. |
| `style` | `CSSProperties` | Additional inline styles. |

Both modes give each paragraph (flow) or line (slot) the same `mejiro-paragraph--*` class, so blockquote, preformatted, scene-break and figure styling survive a chapter gaining an image. Slot mode positions and sizes each column inline; weight, style and white-space come from the class.

### Complete React Example

A full component using `MejiroBook`, spread navigation, and image overlay:

<!-- doc-example: 08-react-vertical-reader.tsx#reader -->
```tsx
import type { ChapterLayout, SpreadResult } from '@libraz/mejiro/book';
import { MejiroBook } from '@libraz/mejiro/book';
import { MejiroPageView, useImageOverlay } from '@libraz/mejiro-react';
import { useCallback, useEffect, useRef, useState } from 'react';

const book = new MejiroBook({
  fontFamily: '"Noto Serif JP"',
  fontSize: 16,
  lineSpacing: 1.8,
});

function VerticalReader({ paragraphs }: { paragraphs: { text: string }[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<ChapterLayout | null>(null);
  const [spread, setSpread] = useState<SpreadResult | null>(null);
  const [spreadIndex, setSpreadIndex] = useState(0);
  const [pageSize, setPageSize] = useState({ width: 0, height: 0 });

  // Image overlays: every change re-flows the spread around them
  const { currentImages, addOverlay, clearOverlays, onOverlayPointerDown, onResizePointerDown } =
    useImageOverlay(layout, { spreadIndex, onReflow: setSpread });
  const overlay = currentImages[0];

  // Measure the container and lay out the chapter
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const { pageWidth, pageHeight } = book.fitPageSize(el);
    setPageSize({ width: pageWidth, height: pageHeight });

    book.layoutChapter({ paragraphs }).then((lo) => {
      setLayout(lo);
      setSpread(lo.getSpread(0));
      setSpreadIndex(0);
    });
  }, [paragraphs]);

  // Navigate spreads
  const goTo = useCallback(
    (index: number) => {
      if (!layout) return;
      setSpreadIndex(index);
      setSpread(layout.getSpread(index));
    },
    [layout],
  );

  // The measured container renders on every path, so the effect finds it on first commit.
  if (!spread) return <div ref={containerRef}>Loading...</div>;

  const spreadCount = Math.ceil(spread.pageCount / 2);

  return (
    <div ref={containerRef}>
      <div style={{ display: 'flex', gap: 4, justifyContent: 'center' }}>
        {/* Right page (first in vertical-rl order) */}
        <div style={{ width: pageSize.width, height: pageSize.height, position: 'relative' }}>
          <MejiroPageView
            result={spread.right}
            fontFamily='"Noto Serif JP"'
            lineSpacing={1.8}
            slotMode={spread.right.hasImages}
            style={{ width: '100%', height: '100%' }}
          />
          {/* Image overlay on the right page */}
          {overlay && (
            <div
              style={{
                position: 'absolute',
                left: overlay.rect.x,
                top: overlay.rect.y,
                width: overlay.rect.width,
                height: overlay.rect.height,
                background: 'rgba(0,0,0,0.1)',
                border: '2px dashed #888',
                cursor: 'move',
              }}
              onPointerDown={(e) => onOverlayPointerDown(overlay.id, e)}
            >
              {/* Resize handle */}
              <div
                style={{
                  position: 'absolute',
                  right: 0,
                  bottom: 0,
                  width: 16,
                  height: 16,
                  cursor: 'nwse-resize',
                }}
                onPointerDown={(e) => onResizePointerDown(overlay.id, e)}
              />
            </div>
          )}
        </div>

        {/* Left page */}
        <div style={{ width: pageSize.width, height: pageSize.height }}>
          <MejiroPageView
            result={spread.left}
            fontFamily='"Noto Serif JP"'
            lineSpacing={1.8}
            slotMode={spread.left.hasImages}
            style={{ width: '100%', height: '100%' }}
          />
        </div>
      </div>

      <div style={{ textAlign: 'center', marginTop: 8 }}>
        <button type="button" onClick={() => goTo(spreadIndex - 1)} disabled={spreadIndex === 0}>
          Previous
        </button>
        <span style={{ margin: '0 1em' }}>
          {spreadIndex + 1} / {spreadCount}
        </span>
        <button
          type="button"
          onClick={() => goTo(spreadIndex + 1)}
          disabled={spreadIndex >= spreadCount - 1}
        >
          Next
        </button>
        <button
          type="button"
          onClick={() => (overlay ? clearOverlays(spreadIndex) : addOverlay())}
          style={{ marginLeft: '1em' }}
        >
          {overlay ? 'Remove Image' : 'Add Image'}
        </button>
      </div>
    </div>
  );
}
```

### Keeping the reading position across a re-flow

`useChapterLayout` lays the chapter out again whenever the surface resizes or a metric option changes; a resize observation that reports the box the current layout was measured with does not re-flow. The book replays the line-breaking hints it already derived, so this never re-runs the analyzer, but the result is a brand-new `ChapterLayout`, which resets any downstream spread index to 0. The hook carries the reading position across the swap in three steps, and the Vue composable has exactly the same shape:

- `capturePosition(layout)` is called on the outgoing layout just before a re-flow and returns the anchor to keep (or `null`). It is never called for a blank (content-change) re-layout.
- `pendingRestore.current` (Vue: `pendingRestore.value`) holds that anchor until the new layout is in place.
- `restorePosition(layout, anchor)`, when given, is called once the new layout is in place (React: after it commits, before paint), with `pendingRestore` already cleared.

<!-- doc-example: 08-reflow-options.tsx#react -->
```tsx
const layout = useChapterLayout(book, {
  epub,
  chapterIndex,
  surface,
  capturePosition: (l) => l.anchorAt(spreadIndex),
  restorePosition: (l, anchor) => setSpreadIndex(l.locateAnchor(anchor)?.spreadIndex ?? 0),
});
```

<!-- doc-example: 08-reflow-options-vue.ts#vue -->
```ts
// Vue: the same options, which also take Refs; `layout.layout` is a Ref.
const layout = useChapterLayout(book, {
  epub,
  chapterIndex,
  surface,
  capturePosition: (l) => l.anchorAt(spreadIndex.value),
  restorePosition: (l, anchor) => {
    spreadIndex.value = l.locateAnchor(anchor)?.spreadIndex ?? 0;
  },
});
```

When the spread index lives in `useSpread`, one option does all of this: `useSpread(layout, { preservePosition: true })` opens each replacement layout at the text the old one showed.

Without `restorePosition`, read `pendingRestore.current` (Vue: `.value`) yourself once the new layout is in place and set it back to `null`; this suits a component that resets its spread index in its own layout effect and must restore after that reset. `useManuscriptLayout` takes the same options and returns the same `pendingRestore` for manuscript previews.

### useImageOverlay Hook

`useImageOverlay` manages draggable, resizable image overlays per spread and syncs them with the layout engine for real-time text reflow. Each overlay change re-flows its spread through `ChapterLayout.setImages`, and the overlays are re-applied when the layout is replaced, so the text keeps flowing around them after a resize. In React a change of the `margin` option re-applies them as well; the Vue composable reads its options once, when it is called. A drag starts only on a press `isPrimaryPointerPress` accepts (touch, pen or the primary mouse button), and `MejiroSpread` does not turn the page for a press on an overlay. With `features.imageOverlayButton`, `MejiroReader` clears its overlays when a book loads or the chapter changes.

```ts
const nav = useSpread(layout);
const overlays = useImageOverlay(layout, {
  spreadIndex: nav.spreadIndex,
  onReflow: () => nav.refresh(),
});
```

Options (`UseImageOverlayOptions`):

| Option | Type | Description |
|--------|------|-------------|
| `spreadIndex` | `number` | Required. Layout spread `addOverlay` places overlays on. |
| `onReflow` | `(spread: SpreadResult) => void` | Called with each spread re-flowed after an overlay change. Pair it with `useSpread().refresh()`. Defaults to a no-op. |
| `defaultWidth` / `defaultHeight` / `defaultX` / `defaultY` | `number` | Size and position of a new overlay (120 × 160 at 80, 100). |
| `margin` | `number` | Margin around each overlay; defaults to the book's font size. |

Returns (`UseImageOverlayReturn`):

| Field | Type | Description |
|-------|------|-------------|
| `imagesBySpread` | `ReadonlyMap<number, readonly MultiImageItem[]>` | Overlays keyed by spread index. |
| `currentImages` | `readonly MultiImageItem[]` | Overlays on `spreadIndex`; pass them to `MejiroSpread`'s `images`. |
| `hasOverlays` | `boolean` | Whether any spread holds an overlay. |
| `addOverlay` | `(overrides?: Partial<ImageOverlayRect>) => MultiImageItem` | Add an overlay on the current spread. |
| `removeOverlay` / `updateOverlay` | `(id) => void` / `(id, rect) => void` | Remove an overlay, or merge a rectangle into it. |
| `clearOverlays` | `(spreadIndex?: number) => void` | Remove every overlay, or those of one spread. |
| `onOverlayPointerDown` / `onResizePointerDown` | `(id: string, e: PointerEvent) => void` | Attach to an overlay body for dragging, and to its corner handle for resizing. |

### MejiroPage (Low-Level)

For the low-level `MejiroPage` component and manual pagination, see the [API Reference](./10-api-reference.md).

---

## 2. Vue

### Installation

```bash
npm install @libraz/mejiro @libraz/mejiro-vue vue
```

Peer dependency: `vue >= 3.3`.

### Choosing a component

Same layering as the React package — `<MejiroReader>` is the all-in-one reader, `<MejiroEditor>` / `<MejiroManuscriptEditor>` are editors, `<MejiroPageView>` renders a single page, and `<MejiroPage>` is the lowest-level renderer for one `RenderPage`.

### MejiroReader (full reader)

```vue
<script setup lang="ts">
import { ref } from 'vue';
import { MejiroReader, type MejiroReaderHandle } from '@libraz/mejiro-vue';

const reader = ref<MejiroReaderHandle | null>(null);

function jump(): void {
  reader.value?.goToSpread(12);
}
</script>

<template>
  <MejiroReader ref="reader" epub-url="/books/sample.epub" />
  <button @click="jump">Jump to spread 12</button>
</template>
```

Source props mirror the React package: `epub-url`, `epub`, `manuscript` (with the optional `dialect` prop), or none of them (the reader renders its own drop zone). The position props bind with `v-model:chapter-index`, `v-model:spread-index` and `v-model:anchor`; a value bound without listening to its `update:` event is only the starting position, as in React. `MejiroReaderHandle` exposes the same surface as the React handle — see [the React handle table](#mejiroreader-imperative-handle) for the full list. Vue callers reach it through the `ref`'s `.value`.

Persist the reading position the same way as in React: bind the `ReadingAnchor` that `useReadingPosition` stores to `anchor` and save each move. A spread index does not survive reflow, so it is not a persistence format.

```vue
<script setup lang="ts">
import { MejiroReader, useReadingPosition } from '@libraz/mejiro-vue';

const props = defineProps<{ bookId: string; url: string }>();
const { position, save } = useReadingPosition({ key: `mejiro:position:${props.bookId}` });
</script>

<template>
  <MejiroReader :epub-url="url" :anchor="position" @update:anchor="save" />
</template>
```

The [reader features](#reader-features) are the same props in Vue. `preferences` binds with `v-model:preferences`, the React `onPageGeometryChange` is the `update:pageGeometry` event, and `MejiroPageTurn` takes the destination and the flap in its `destination` and `flap` slots, with the rest bound from `usePageTurn` as `v-bind="pageTurn.layerProps.value"`. The slots that receive a context are typed, so a template sees the shape of what it is given. Without an `update:preferences` listener, `preferences` is read once, at mount:

```vue
<script setup lang="ts">
import type { MejiroReaderPreferences } from '@libraz/mejiro';
import { MejiroReader } from '@libraz/mejiro-vue';
import { ref } from 'vue';

const preferences = ref<MejiroReaderPreferences>({ turnEffect: 'curl' });
</script>

<template>
  <MejiroReader
    epub-url="/books/sample.epub"
    spread-mode="single"
    immersive
    v-model:preferences="preferences"
    :page-furniture="{ header: { left: ['chapterTitle'], right: ['bookTitle'] } }"
    :features="{ pageSlider: true, chapterAdvance: true }"
  />
</template>
```

[Bookmarks, search and selection](#bookmarks-search-and-selection) take the same props in Vue, and the callbacks are events: `bookmark-add`, `bookmark-remove`, `selection-action`, `annotation-add`, `annotation-update` and `annotation-remove`. A control that React draws only when its callback is given — the add and remove buttons, the highlight and note items, the highlight menu — is drawn while the event is listened to. `useBookmarks` and `useAnnotations` return their lists as refs:

```vue
<script setup lang="ts">
import { MejiroReader, useAnnotations, useBookmarks } from '@libraz/mejiro-vue';

const props = defineProps<{ bookId: string; url: string }>();
const marks = useBookmarks({ key: () => `mejiro:bookmarks:${props.bookId}` });
const notes = useAnnotations({ key: () => `mejiro:ann:${props.bookId}` });
const { bookmarks } = marks;
const { annotations } = notes;
</script>

<template>
  <MejiroReader
    :epub-url="url"
    :features="{ bookmarks: true, search: true, annotationList: true, selection: true }"
    :bookmarks="bookmarks"
    :annotations="annotations"
    @bookmark-add="marks.add"
    @bookmark-remove="marks.remove"
    @annotation-add="notes.add"
    @annotation-update="notes.update"
    @annotation-remove="notes.remove"
  />
</template>
```

Saving the reader's settings works the same way ([Saving the reader's settings](#saving-the-readers-settings)). `readerProps` is a readonly ref, bound with `v-bind`; its listeners are `onUpdate:options`, `onUpdate:preferences` and `onUpdate:pageGeometry`, so `options` is controlled through the `update:options` event like `preferences`. `useCompactViewport()` returns a readonly ref, and `defaults` takes a getter:

```vue
<script setup lang="ts">
import { MejiroReader, useCompactViewport, useReaderSettings } from '@libraz/mejiro-vue';

const compact = useCompactViewport();
const settings = useReaderSettings({
  key: 'mejiro:settings',
  defaults: () => ({ options: { fontSize: compact.value ? 18 : 16 } }),
});
</script>

<template>
  <MejiroReader epub-url="/books/sample.epub" v-bind="settings.readerProps.value" />
</template>
```

`useBookmarks`, `useAnnotations` and `useReadingPosition` return a `readerProps` ref the same way (`v-bind="marks.readerProps.value"`), with the reader's own listener names: `onBookmarkAdd`, `onAnnotationAdd` and `'onUpdate:anchor'`.

[Typesetting settings and reading aids](#typesetting-settings-and-reading-aids) work the same way in Vue: `letterSpacing` and `showRuby` go in `options`, `autoTurnSeconds` in the `v-model:preferences` value, and `:features="{ readAloud: true }"` adds the read-aloud buttons. When auto turn switches itself off, the new preferences arrive through `update:preferences`. `useReadAloud` and `useAutoTurn` take the same options; `lang`, `rate`, `intervalSeconds` and `paused` also accept a ref or a getter, and the returned `supported`, `speaking`, `paused` and `running` are readonly refs:

```vue
<script setup lang="ts">
import { useAutoTurn, useReadAloud } from '@libraz/mejiro-vue';
import { ref } from 'vue';

const menuOpen = ref(false);
const readAloud = useReadAloud({ rate: 1.2 });
const { running } = useAutoTurn({
  intervalSeconds: 15,
  paused: () => menuOpen.value || readAloud.speaking.value,
  onTurn: next,
});
</script>
```

### MejiroPageView (Recommended)

Same functionality as the React version. Automatically switches between CSS `writing-mode` rendering and slot-based absolute positioning.

Props:

| Prop | Type | Description |
|------|------|-------------|
| `result` | `PageResult` | Required. Page data from `layout.getSpread()`. |
| `layout` | `ChapterLayout` | Supplies the default `fontFamily`, `lineSpacing` and `letterSpacing` from `layout.typography`. |
| `fontFamily` | `string` | Font family for slot-based rendering. |
| `lineSpacing` | `number` | Line spacing multiplier for slot-based rendering. |
| `letterSpacing` | `number` | Letter spacing in em, set as `--mejiro-letter-spacing` on the page (omitted when 0). Defaults to `layout.typography.letterSpacing`. |
| `slotMode` | `boolean` | Force slot-based rendering. |

### Complete Vue Example

A full component using `MejiroBook`, spread navigation, and image overlay:

<!-- doc-example: 08-vue-reader.vue -->
```vue
<script setup lang="ts">
import type { ChapterLayout, SpreadResult } from '@libraz/mejiro/book';
import { MejiroBook } from '@libraz/mejiro/book';
import { MejiroPageView, useImageOverlay } from '@libraz/mejiro-vue';
import { computed, onMounted, ref, shallowRef } from 'vue';

const props = defineProps<{ paragraphs: { text: string }[] }>();

const book = new MejiroBook({
  fontFamily: '"Noto Serif JP"',
  fontSize: 16,
  lineSpacing: 1.8,
});

const containerRef = ref<HTMLElement | null>(null);
const layout = shallowRef<ChapterLayout | null>(null);
const spread = shallowRef<SpreadResult | null>(null);
const spreadIndex = ref(0);
const pageSize = ref({ width: 0, height: 0 });

// Image overlays: every change re-flows the spread around them (layout and spreadIndex are Refs)
const { currentImages, addOverlay, clearOverlays, onOverlayPointerDown, onResizePointerDown } =
  useImageOverlay(layout, {
    spreadIndex,
    onReflow: (s) => {
      spread.value = s;
    },
  });
const overlay = computed(() => currentImages.value[0]);

const spreadCount = computed(() => (spread.value ? Math.ceil(spread.value.pageCount / 2) : 0));

function goTo(index: number): void {
  if (!layout.value) return;
  spreadIndex.value = index;
  spread.value = layout.value.getSpread(index);
}

function toggleOverlay(): void {
  if (overlay.value) clearOverlays(spreadIndex.value);
  else addOverlay();
}

onMounted(async () => {
  const el = containerRef.value;
  if (!el) return;

  const { pageWidth, pageHeight } = book.fitPageSize(el);
  pageSize.value = { width: pageWidth, height: pageHeight };

  const lo = await book.layoutChapter({ paragraphs: props.paragraphs });
  layout.value = lo;
  spread.value = lo.getSpread(0);
});
</script>

<template>
  <div ref="containerRef">
    <template v-if="spread">
      <div style="display: flex; gap: 4px; justify-content: center">
        <!-- Right page (first in vertical-rl order) -->
        <div
          :style="{ width: pageSize.width + 'px', height: pageSize.height + 'px', position: 'relative' }"
        >
          <MejiroPageView
            :result="spread.right"
            font-family='"Noto Serif JP"'
            :line-spacing="1.8"
            :slot-mode="spread.right.hasImages"
            :style="{ width: '100%', height: '100%' }"
          />
          <!-- Image overlay on the right page -->
          <div
            v-if="overlay"
            :style="{
              position: 'absolute',
              left: overlay.rect.x + 'px',
              top: overlay.rect.y + 'px',
              width: overlay.rect.width + 'px',
              height: overlay.rect.height + 'px',
              background: 'rgba(0,0,0,0.1)',
              border: '2px dashed #888',
              cursor: 'move',
            }"
            @pointerdown="onOverlayPointerDown(overlay.id, $event)"
          >
            <!-- Resize handle -->
            <div
              :style="{
                position: 'absolute',
                right: 0,
                bottom: 0,
                width: '16px',
                height: '16px',
                cursor: 'nwse-resize',
              }"
              @pointerdown="onResizePointerDown(overlay.id, $event)"
            />
          </div>
        </div>

        <!-- Left page -->
        <div :style="{ width: pageSize.width + 'px', height: pageSize.height + 'px' }">
          <MejiroPageView
            :result="spread.left"
            font-family='"Noto Serif JP"'
            :line-spacing="1.8"
            :slot-mode="spread.left.hasImages"
            :style="{ width: '100%', height: '100%' }"
          />
        </div>
      </div>

      <div style="text-align: center; margin-top: 8px">
        <button :disabled="spreadIndex === 0" @click="goTo(spreadIndex - 1)">Previous</button>
        <span style="margin: 0 1em">{{ spreadIndex + 1 }} / {{ spreadCount }}</span>
        <button :disabled="spreadIndex >= spreadCount - 1" @click="goTo(spreadIndex + 1)">
          Next
        </button>
        <button style="margin-left: 1em" @click="toggleOverlay">
          {{ overlay ? 'Remove Image' : 'Add Image' }}
        </button>
      </div>
    </template>
    <div v-else>Loading...</div>
  </div>
</template>
```

### useImageOverlay Composable

The same options and return keys as the React hook. `layout` and `options.spreadIndex` accept a value, a `Ref` or a getter; `imagesBySpread`, `currentImages` and `hasOverlays` are returned as refs; the other options are read once.

```ts
const nav = useSpread(layout);
const overlays = useImageOverlay(layout, {
  spreadIndex: nav.spreadIndex,
  onReflow: () => nav.refresh(),
});
overlays.addOverlay();
```

### MejiroPage (Low-Level)

For the low-level `MejiroPage` component and manual pagination, see the [API Reference](./10-api-reference.md).

---

## 3. MejiroEditor vs MejiroManuscriptEditor

When adopting mejiro for a posting site, the two editors trade off across the same axes regardless of framework:

| Axis | `MejiroEditor` | `MejiroManuscriptEditor` |
|---|---|---|
| Input | An EPUB URL (`epubUrl`) or a dropped file; the buffer is parsed into an editable book | Manuscript text (chapter `body` array) |
| Edit granularity | Paragraphs, inline annotations (ruby), image insertion | Chapter body text (mejiro notation), title, author, cover |
| Output | A re-serialized EPUB (bytes) | Manuscript chapter array → exported to EPUB |
| State hook | `useEditableEpub` | `useManuscriptDraft` |
| Preview | Paragraph list + Reader synced to selection | Chapter body textarea + Reader driven by the manuscript |
| Notation aids | Ruby/annotation tools applied to paragraph selections. On a selected scene break the text area is read-only and Apply text / Apply ruby are disabled, since a scene break carries no text | `MejiroNotationHighlighter` + emphasis-dot / TCY / em / strong buttons; the buttons appear only for the `mejiro` dialect, the one that recognizes those markers |
| Intended use | Proofing published EPUBs, editorial workflows | New writing, novel posting sites, draft-to-publish pipelines |
| Headless decomposition | `useEditableEpub` lets you replace the UI | `useManuscriptDraft` + `MejiroReader(manuscript=...)` lets you replace the UI |
| Controlled mode | Drive `useEditableEpub` selection from external state | `title` / `author` / `cover` are individually controllable (React: pass `onXxxChange`; Vue: use `v-model:xxx`) |

Quick decision:

- **"Already shipped an EPUB and need to patch the text"** → `MejiroEditor`
- **"New writing or a posting form that publishes after each draft"** → `MejiroManuscriptEditor`
- **"Site already has the title/author fields edited elsewhere"** → `MejiroManuscriptEditor` in controlled mode

### MejiroManuscriptEditor controlled mode

`title` / `author` / `cover` / `chapters` work as both uncontrolled (initial value) and controlled (parent-owned) props. Attaching `onXxxChange` (React) or `v-model:xxx` (Vue) flips that field into controlled mode — the input value tracks the prop until the parent updates it.

This is the rule for every value prop in both packages: the prop is the starting value, and the handler is what makes it controlled. It differs from the common `value` + `onChange` / `defaultValue` split, so that a host can take over one field — a title edited on another screen, say — without the others leaving their uncontrolled default, and so that each value keeps a single prop name.

```tsx
// React: wiring the editor into a post-form's shared state
const [title, setTitle] = useState('');
const [author, setAuthor] = useState('');
const [cover, setCover] = useState<File | null>(null);

<MejiroManuscriptEditor
  title={title}
  onTitleChange={setTitle}
  author={author}
  onAuthorChange={setAuthor}
  cover={cover}
  onCoverChange={setCover}
/>
```

```vue
<!-- Vue: v-model pattern -->
<MejiroManuscriptEditor
  v-model:title="title"
  v-model:author="author"
  v-model:cover="cover"
/>
```

Without handlers the fields stay uncontrolled.

---

## 4. Styling

Both `MejiroPageView` and `MejiroPage` render using `mejiro-` prefixed CSS classes. Override them in your stylesheet:

```css
/* Custom page background */
.mejiro-page {
  background: #f5f0e8;
  padding: 2em;
}

/* Custom paragraph spacing.
   In vertical-rl the block-start side is the right side, so the gap before a
   paragraph is `margin-right` — overriding `margin-left` adds a gap on the
   opposite side instead of changing this one. */
.mejiro-paragraph {
  margin-right: 0.6em;
}

/* Custom heading style. Size and the gaps around a heading follow
   --mejiro-paragraph-scale, so change the scale rather than font-size. */
.mejiro-paragraph--heading {
  color: #333;
}

/* renderEpubStatic output takes heading sizes from the stylesheet. */
.mejiro-page--static .mejiro-paragraph--h1 {
  --mejiro-paragraph-scale: 1.8;
}

/* Custom ruby size */
.mejiro-page rt {
  font-size: 0.45em;
  color: #666;
}
```

Heading sizes on pages from a `ChapterLayout` are not a stylesheet setting: the page components set `--mejiro-paragraph-scale` inline from the scale the layout measured, so change them through `headingScale` / `headingStyles` in the book options, which keeps measurement and rendering in step.

### CSS cascade layers (host resets can clobber the reader chrome)

The reader's chrome stylesheet (`MejiroReader` header, settings panel, controls)
ships inside a CSS cascade layer:

```css
@layer mejiro.base, mejiro.chrome, mejiro.print;
```

Layering lets you override mejiro's chrome from your own **unlayered** styles
without specificity wars — any unlayered rule wins. But that same precedence
rule cuts the other way: an unlayered global **reset** in the host app also beats
mejiro's layered rules, regardless of selector specificity. VitePress,
normalize.css, and Tailwind's preflight all ship something like:

```css
button, input, optgroup, select, textarea { padding: 0; ... }  /* unlayered */
```

which strips the padding mejiro reserves for the settings `<select>` dropdown
arrows (the arrow then overlaps the option text). mejiro reasserts the few
box-model properties its controls depend on with `!important` so they survive
this, but the general guidance for a clean embed is to **put your own resets in a
layer** so they participate in the cascade order instead of trumping everything:

```css
@layer reset, mejiro, app;

@layer reset {
  /* normalize / preflight / your reset here */
}
```

With the reset layered before `mejiro`, the reader's chrome styles win as
intended, and your `app` layer can still override them on top.

### Embedding in page flow (`fit="width"`)

By default `MejiroReader` fills its container's height (`fit="fill"`), so the
container needs an explicit height. To drop the reader into normal document flow
(a blog post, a docs page) without computing a height, use `fit="width"`: the
reader derives its own height from its measured width and the page aspect ratio,
the spread fills edge-to-edge with no letterbox, and you only constrain the
width.

```tsx
// React
<div style={{ width: '100%', maxWidth: 720 }}>
  <MejiroReader epubUrl="/book.epub" fit="width" />
</div>
```

```vue
<!-- Vue -->
<div style="width: 100%; max-width: 720px;">
  <MejiroReader epub-url="/book.epub" fit="width" />
</div>
```

### Page numbers (`pageNumbers`)

Each page of a spread prints its own page number in the running head — the right
page odd, the left page even. Use `pageNumbers` to choose which pages show one. It applies in every reader mode: `mode="scroll"` numbers its page stack by the same rule, with the first page on the right, and shows the `features.pageIndicator` badge as well.

| Value | Effect |
|---|---|
| `'both'` | Number every page (default). |
| `'right'` | Only the right page. |
| `'left'` | Only the left page. |
| `'none'` | Hide page numbers. The `features.pageIndicator` "n / total" badge is independent. |

```tsx
// React
<MejiroReader epubUrl="/book.epub" pageNumbers="right" />
```

```vue
<!-- Vue -->
<MejiroReader epub-url="/book.epub" page-numbers="right" />
```

---

## 5. Building a fully custom editor

`MejiroManuscriptEditor` is a finished component, but if you're embedding mejiro in a posting site you'll usually want to **assemble the editor from primitives**. The pieces below let you skip the EPUB ZIP round-trip entirely.

| What you need | API |
|---|---|
| Draft state (chapter array + autosave) | `useManuscriptDraft({ onAutosave, autosaveDebounceMs })` |
| Lay out a single manuscript chapter for preview | `useManuscriptLayout(book, { chapter, surface, dialect })` |
| Full-chrome preview (chapter nav + settings) | `<MejiroReader manuscript={chapters} dialect="mejiro" />` |
| Notation highlight overlay for an editing textarea | `<MejiroNotationHighlighter value onValueChange />` |
| Final EPUB export | `EpubProject.fromManuscript(...).export(...)` |

### Drive MejiroReader from manuscript chapters directly

The shortest path to a full-chrome preview without going through a real EPUB. Pass `manuscript` to the same Reader you'd ship to readers.

```tsx
import { MejiroReader, useManuscriptDraft } from '@libraz/mejiro-react';

function MyEditor() {
  const draft = useManuscriptDraft({
    onAutosave: async (chapters) => {
      await fetch('/api/draft', { method: 'PUT', body: JSON.stringify(chapters) });
    },
  });
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 360px', height: '100vh' }}>
      <MejiroReader
        manuscript={draft.chapters}
        chapterIndex={draft.selectedChapterIndex}
        onChapterIndexChange={draft.setSelectedChapterIndex}
        dialect="mejiro"
      />
      <YourSidePanel draft={draft} />
    </div>
  );
}
```

### Drive MejiroSpread directly with `useManuscriptLayout`

Skip the Reader chrome entirely and embed only the spread in your own UI.

<!-- doc-example: 08-custom-preview.tsx#custom-preview -->
```tsx
import type { ManuscriptChapter } from '@libraz/mejiro/book';
import { MejiroSpread, useManuscriptLayout, useMejiroBook } from '@libraz/mejiro-react';
import { useRef } from 'react';

function CustomPreview({ chapter }: { chapter: ManuscriptChapter }) {
  const { book } = useMejiroBook({ fontFamily: '"Noto Serif JP"', fontSize: 16 });
  const surface = useRef<HTMLDivElement>(null);
  const layout = useManuscriptLayout(book, { chapter, surface });
  return (
    <div ref={surface} style={{ height: '100%' }}>
      {layout.layout && (
        <MejiroSpread
          spread={layout.layout.getSpread(0)}
          pageWidth={layout.pageWidth}
          pageHeight={layout.pageHeight}
          contentHeight={layout.contentHeight}
        />
      )}
    </div>
  );
}
```

### Add notation highlighting to your manuscript textarea

`MejiroNotationHighlighter` places an overlay behind a textarea and tints the background of manuscript notation tokens (ruby, emphasis dots, tate-chu-yoko, em/strong, links, footnotes). The textarea stays fully interactive. `onValueChange` receives the new text; other textarea attributes, a native `onChange` included, reach the textarea (Vue: `v-model:value`, with the attributes passed through).

```tsx
import { MejiroNotationHighlighter } from '@libraz/mejiro-react';
import { useState } from 'react';

function Notation() {
  const [text, setText] = useState('｜漢字《かんじ》 is a ruby example.');
  return <MejiroNotationHighlighter value={text} onValueChange={setText} dialect="mejiro" />;
}
```

Token colors are plain `background` declarations selected by the `data-token` attribute, not custom properties. Override them by re-declaring the same selector (in an unlayered rule, so it wins over `mejiro-editor.css`):

```css
.mejiro-notation-token[data-token="ruby"] { background: rgba(255, 200, 200, 0.55); }
```

The token values are `ruby`, `emphasis`, `tcy`, `em`, `strong`, `link` and `footnote`; `.mejiro-notation-token` itself only sets `border-radius`.

## 6. Highlights / comments / bookmarks

Pair `useAnnotations` with the `annotations` prop on `MejiroReader` to persist highlights with about ten lines of glue.

```tsx
import { MejiroReader, type MejiroReaderHandle, useAnnotations } from '@libraz/mejiro-react';
import { useRef } from 'react';

function Reader({ bookId, epub }) {
  const handle = useRef<MejiroReaderHandle>(null);
  const { annotations, add, remove } = useAnnotations({ key: `mejiro:ann:${bookId}` });
  return (
    <MejiroReader
      ref={handle}
      epub={epub}
      annotations={annotations}
      onPageRead={(anchor) => console.log('read', anchor)}
    />
  );
}
```

`annotations` is an array of `ReaderAnnotation` (`{ chapterIndex, start, end, color?, id?, note? }`). The Reader filters by current chapter, computes highlight rectangles via `ChapterLayout.selectionRects`, and forwards them to `MejiroSpread`. An entry needs its `id` to be tapped or listed. The `storage` option follows the same interface as `useReadingPosition`, so swapping `localStorage` for a server-backed store is a drop-in change. To let the reader create, edit and delete highlights and bookmarks from the page, wire the callbacks shown in [Bookmarks, search and selection](#bookmarks-search-and-selection); `useBookmarks` stores bookmarks with the same options and the same `onBookmarksChange` / `serializeBookmarks` pattern as below.

For asynchronous server sync, use `onAnnotationsChange` to forward each mutation (it fires synchronously after `add` / `remove` / `update` / `clear` and never on initial hydration or `key` changes; `clear()` on an empty list is a no-op and does not fire it). As with the reading position, send the bytes produced by `serializeAnnotations` so `parseAnnotations` accepts them on the next visit:

```tsx
import { serializeAnnotations } from '@libraz/mejiro';

const { annotations, add, remove } = useAnnotations({
  key: `mejiro:ann:${bookId}`,
  onAnnotationsChange: (next) => {
    void fetch(`/api/books/${bookId}/annotations`, {
      method: 'PUT',
      body: serializeAnnotations(next),
    });
  },
});
```

---

## Related Documentation

- [Getting Started](./01-getting-started.md) -- Installation and basic usage
- [Book API](./10-api-reference.md) -- MejiroBook, ChapterLayout, image exclusion
- [Pagination & Rendering](./07-pagination-and-rendering.md) -- Low-level paginate, buildRenderPage, CSS
- [API Reference](./10-api-reference.md) -- Complete API listing
