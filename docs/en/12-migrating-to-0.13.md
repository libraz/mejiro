# Migrating to 0.13

0.13 adds the reader features described in [React & Vue](08-react-and-vue.md) and, in the same release, moves the remaining positional signatures of `@libraz/mejiro` to the input-object shape the rest of the API has ([API Conventions](02-core-concepts.md#6-api-conventions)). There are no compatibility aliases: code written for 0.12 fails to type-check where it calls a changed function. Install the three packages at the same version.

The tables give each change as a 0.12 → 0.13 pair. [Behaviour changes](#behaviour-changes) lists what keeps its name but acts differently. Stored reading positions, annotations and layout snapshots keep their formats, and data written by 0.12 reads unchanged.

## `@libraz/mejiro`

| 0.12 | 0.13 |
|---|---|
| `computeLineWidths(100, 5, zones)` | `computeLineWidths({ baseLineWidth: 100, lineCount: 5, exclusions: zones })` |
| `computeHangingAdjustment(0x3001, 16)` | `computeHangingAdjustment({ codepoint: 0x3001, advance: 16 })` |
| `isUnbreakablePair(0x2026, 0x2026, { kinsoku: rules })` | `isUnbreakablePair({ left: 0x2026, right: 0x2026 }, { kinsoku: rules })` |
| `resizeImageOverlayRect(rect, dx, dy, 60)` | `resizeImageOverlayRect(rect, dx, dy, { minSize: 60 })` |
| `const messages: MejiroMessages = { … }` with the 0.12 keys | The same object with the keys of the new reader features added; a `Partial<MejiroMessages>` passed to a `messages` prop needs no change |
| A `switch` over `MejiroErrorCode` checked as exhaustive | Add `'speech-failed'` and `'clipboard-failed'`, or a `default` branch |

The input types are exported next to their functions: `ComputeLineWidthsInput`, `HangingAdjustmentInput`, `CodepointPair` and `ResizeImageOverlayOptions`.

## `@libraz/mejiro/browser`

| 0.12 | 0.13 |
|---|---|
| `verticalLineWidth(600, 16)` | `verticalLineWidth({ containerHeight: 600, fontSize: 16 })` |
| `mejiro.verticalLineWidth(600)` | `mejiro.verticalLineWidth({ containerHeight: 600 })` |
| `mejiro.verticalLineWidth(600, 18)` | `mejiro.verticalLineWidth({ containerHeight: 600, fontSize: 18 })` |
| `deriveRubyFont('serif', 16)` | `deriveRubyFont({ fontFamily: 'serif', fontSize: 16 })` |
| `deriveRubyFont('serif', 16, 0.75)` | `deriveRubyFont({ fontFamily: 'serif', fontSize: 16 }, { ratio: 0.75 })` |

## `@libraz/mejiro/render`

| 0.12 | 0.13 |
|---|---|
| `buildInlineNodes(chars, annotations, 3, 16)` | `buildInlineNodes(chars, annotations, { start: 3, end: 16 })` |
| `countPageLines(metrics, 0, pageWidth)` | `countPageLines({ metrics, startIndex: 0, pageWidth })` |
| `getImageXOffset(offsets, spreadStartLine, column)` | `getImageXOffset({ offsets, spreadStartLine, column })` |

`buildInlineNodes(chars, annotations)` without a slice is unchanged.

## `@libraz/mejiro/book`

| 0.12 | 0.13 |
|---|---|
| An object literal typed `ChapterTypography` | Add `letterSpacing` |
| An object literal typed `ResolvedBookOptions` | Add `letterSpacing` and `showRuby` |

Both types are produced by the library; only code that builds one by hand, such as a test double, is affected.

## `@libraz/mejiro/analysis`

| 0.12 | 0.13 |
|---|---|
| `alignMorphemeOffsets(text, normalizedText, morphemes)` | `alignMorphemeOffsets({ text, normalizedText, morphemes })` |

## `@libraz/mejiro-react` and `@libraz/mejiro-vue`

| 0.12 | 0.13 |
|---|---|
| `range.start.chapterIndex` (`ReadingAnchorRange`) | `range.chapterIndex` |
| `{ start: ReadingAnchor, end: ReadingAnchor }` | `{ chapterIndex, start: InChapterAnchor, end: InChapterAnchor }` |
| `add({ chapterIndex: range.start.chapterIndex, start: range.start, end: range.end, color })` | `add({ ...range, color })` |
| A hand-written `MejiroReaderHandle` | Add `goBack()` and `canGoBack()` |
| A hand-built `MejiroReaderSettingsSlot` | Add `preferences`, `updatePreferences`, `pagePadding` and `updatePagePadding` |
| `showSettings={false}` (Vue `:show-settings="false"`) | `features={{ settings: false }}` |
| `showStats` | `features={{ stats: true }}` |
| `enableKeyboard={false}` | `features={{ keyboard: false }}` |
| `showPageIndicator={false}` | `features={{ pageIndicator: false }}` |
| `showImageOverlayButton` | `features={{ imageOverlayButton: true }}` |
| `enableDropZone` | `features={{ dropZone: true }}` |
| `enableSurfaceTap={false}` | `features={{ surfaceTap: false }}` |
| `previewProps={{ showStats: true }}` | `previewProps={{ features: { stats: true } }}` |

`ReadingAnchorRange` is what `getVisibleRange()` returns and what `ReaderSelection.range` holds. Its `start` and `end` no longer repeat the chapter, which is the shape an annotation has.

The seven switches of `MejiroReader` that 0.12 had as separate props are keys of one `features` prop; a key left out keeps its default, so `features={{ stats: true }}` leaves the other controls as they were. In Vue each prop becomes the same key of `:features`, for example `:features="{ stats: true }"`; `showStats` was `show-stats`.

## Behaviour changes

- **Swipe direction.** A swipe on `MejiroSpread` and `MejiroReader` turns the way a page is pulled: with `pageProgressionDirection` `'rtl'`, the default and the direction of vertical text, a rightward swipe reports `'next'` and a leftward one `'prev'`. 0.12 reported a leftward swipe as `'next'` in every book. A host that handles `onSwipe` / `swipe` itself gets the two values the other way round.
- **Left-to-right books in `MejiroReader`.** The reader reads the direction from the EPUB. In a left-to-right book ArrowRight and the right tap zone now go to the next page; 0.12 used the right-to-left mapping for every book. `useSpread`'s own key binding is unchanged.
- **Vue position props.** `chapterIndex`, `spreadIndex` and `anchor` on the Vue `MejiroReader` are read once at mount unless the matching `update:` event is listened to, as in React. In 0.12 a later change of an unlistened prop still moved the reader. Bind the prop with `v-model:chapter-index`, `v-model:spread-index` or `v-model:anchor` to keep driving the reader from it. A given `anchor` is held while any of the three events is listened to, a controlled chapter is kept across a book change instead of being reset to 0, and a chapter change is reported through each listened event: the chapter, then spread 0, then the anchor at the chapter's start. A controlled `spreadIndex` stays in force through a chapter change and a book change instead of applying only where it was set. A move the host makes by changing a prop, and the return to the prop's position after a declined move, are no longer reported through `update:spreadIndex` and `update:anchor`.
- **`fitPageSize` on a small container.** A container too narrow for the page aspect keeps its height and gets a narrower page, the 280×400 minimums give way to a container smaller than that, and a container too short for the minimum height gets a wider page of the same area. 0.12 shrank the height to keep the aspect and never went below the minimums. A container with room for the default page is sized as before.
- **Phone-sized viewports.** Where `(max-width: 600px), (max-height: 480px)` matches, `mejiro-reader.css` sets `--mejiro-page-fit: full-bleed`, narrows the page padding and drops the spread shadow, so the page fills the reading surface. The reader root also pads itself by the `env(safe-area-inset-*)` insets. Below 768px the statistics line is hidden and the header actions scroll sideways.
- **Settings panel.** `MejiroSettingsPanel` shows letter-spacing and ruby controls, and the panel inside `MejiroReader` also shows the page-turn, auto-turn, paper and margin groups. A host that replaces the panel through `renderSettings` or the `settings` slot is not affected.
- **Annotation input is normalized.** `useAnnotations().add` and `update` store `start` and `end` in reading order, as `{ paragraphIndex, charIndex }` only, floored and clamped to non-negative integers. An empty `id` gets a generated one, a non-finite `createdAt` is replaced by the current time, and `add` with the `id` of a stored annotation replaces it instead of adding a second entry.
- **`useReadingPosition().save`.** The anchor is floored and clamped the same way before it is stored, and `position` reports the stored value. 0.12 stored a fractional anchor as given and failed to read it back.
- **Debounce options.** A negative or non-finite `debounceMs` / `autosaveDebounceMs` falls back to the option's default; 0.12 passed it to the timer, which fired at once.
- **`useSpread().anchorAt` with a fractional index** returns `null`, as an out-of-range index does. 0.12 resolved it to a neighbouring page.
- **Vue fetch failures.** `useEpub`, `useEditableEpub`, `MejiroEditor` and `MejiroReader` report a rejected request as `MejiroError` `fetch-failed` with the original error as `cause`, as the React package does; 0.12 passed the raw error through. An aborted request rejects with the signal's reason.
- **Vue storage failures.** An entry that cannot be serialized is reported to `onError` as `storage-write-failed` instead of throwing from the write timer, and the in-memory value is kept. Without `onError` the Vue hooks log the error object itself, and a failed option change in `useMejiroBook` is logged instead of dropped.
- **Message text.** The English `editorRubyRange` reads `Base: {start}-{end} (chars: {count})`. The `message` of the Vue storage errors and of the React `goTo` / `goToSpread` range errors now has the other package's wording; match on `code` and the error class.

---

[Back to documentation index](./README.md)
