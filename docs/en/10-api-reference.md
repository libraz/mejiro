# API Reference

> **Note:** This document covers every export of the `@libraz/mejiro` subpaths, plus the components, hooks and composables of the framework packages. Individual component props are summarized rather than listed exhaustively — see [React & Vue](./08-react-and-vue.md) for the prop tables and the bundled TypeScript definitions for exact parameter types and defaults.

---

## `@libraz/mejiro` — Core

### Line Breaking

| Export | Signature |
|---|---|
| `computeBreaks` | `(input: LayoutInput) => BreakResult` |

Computes line break positions. Greedy O(n) algorithm with kinsoku backtracking and optional hanging punctuation. Throws `RangeError` when `advances`, `clusterIds` or `breakPenalties` do not have one entry per code point, when `lineWidth` or a `lineWidths` entry is not a positive finite number, when an advance is negative or not finite, when a `breakCost` field is out of range, when `kinsoku` names an unknown mode, and when `preprocessRuby` rejects a ruby annotation; `TypeError` when `kinsoku` is neither a mode string nor custom rules.

| Export | Signature |
|---|---|
| `canBreakAt` | `(text: Uint32Array, pos: number, options?: CanBreakAtOptions) => boolean` |

Tests whether a line break is allowed after the given position. `options` carries `kinsoku` and `clusterIds`.

| Export | Signature |
|---|---|
| `toCodepoints` | `(str: string) => Uint32Array` |

Converts a string to a `Uint32Array` of Unicode codepoints for use with `computeBreaks()`.

### Kinsoku (Line Break Prohibition)

| Export | Signature |
|---|---|
| `isLineStartProhibited` | `(cp: number, options?: KinsokuCheckOptions) => boolean` |

Tests if a codepoint is prohibited at the start of a line under `options.kinsoku`: a built-in mode (default `'strict'`) or custom rules.

| Export | Signature |
|---|---|
| `isLineEndProhibited` | `(cp: number, options?: KinsokuCheckOptions) => boolean` |

Tests if a codepoint is prohibited at the end of a line.

| Export | Signature |
|---|---|
| `getDefaultKinsokuRules` | `() => KinsokuRules` |

Returns a copy of the default strict kinsoku rule set. Pass it to `extendKinsokuRules` to add to the defaults.

| Export | Signature |
|---|---|
| `buildKinsokuRules` | `(source: KinsokuRuleSource) => KinsokuRules` |
| `extendKinsokuRules` | `(base: KinsokuRules, additions: Partial<KinsokuRuleSource>) => KinsokuRules` |
| `isUnbreakablePair` | `(pair: CodepointPair, options?: KinsokuCheckOptions) => boolean` |

`buildKinsokuRules` creates a `KinsokuRules` object from raw codepoint lists; the lists are copied and frozen. `extendKinsokuRules` returns rules prohibiting everything `base` does plus `additions`, leaving `base` unchanged. `isUnbreakablePair` tests whether a break between two adjacent codepoints, passed as `CodepointPair` (`left`, `right`), is forbidden by the pair rules (`‥‥`, `……`, `——`, `――` by default).

### Hanging Punctuation

| Export | Signature |
|---|---|
| `isHangingTarget` | `(cp: number) => boolean` |

Tests if a codepoint is eligible for hanging (U+3002, U+3001, U+FF0C, U+FF0E, U+FF61, U+FF64).

| Export | Signature |
|---|---|
| `computeHangingAdjustment` | `(input: HangingAdjustmentInput) => number` |

Computes the hanging protrusion amount. `HangingAdjustmentInput` is `{ codepoint, advance }`. Returns the advance if the character is a hanging target, 0 otherwise.

### Ruby (Furigana) Preprocessing

| Export | Signature |
|---|---|
| `preprocessRuby` | `(text: Uint32Array, advances: Float32Array, annotations: readonly RubyAnnotation[], existingClusterIds?: Uint32Array) => RubyPreprocessResult` |

Distributes ruby text widths across base characters and generates cluster IDs. An annotated span reserves the larger of its base width and its ruby width; ruby is never charged to a neighbouring character's advance. Throws `RangeError` on input it cannot honour: `advances` of the wrong length, a negative or non-finite advance, an empty, non-integral or out-of-range span, annotations that overlap other than as a jukugo aggregate, `rubyAdvances` whose length differs from `rubyText`, or a `mono` annotation over more than one character. Tate-chu-yoko skips a malformed span instead, as described below.

| Export | Signature |
|---|---|
| `isKana` | `(cp: number) => boolean` |

Tests if a codepoint is hiragana (U+3040--U+309F) or katakana (U+30A0--U+30FF).

### Tate-chu-yoko Preprocessing

| Export | Signature |
|---|---|
| `buildTcyAnnotations` | `(source: readonly InlineAnnotation[] \| readonly TcyCandidate[] \| undefined, emSize: number) => TcyAnnotation[] \| undefined` |
| `preprocessTcy` | `(text: Uint32Array, advances: Float32Array, annotations: readonly TcyAnnotation[], existingClusterIds?: Uint32Array) => TcyPreprocessResult` |

`buildTcyAnnotations` picks the `tcy` entries out of a mixed inline-annotation list (or takes `TcyCandidate` spans from `deriveTypographyHints()` as they are) and charges each one a single em, which is what `text-combine-upright: all` renders. `preprocessTcy` then collapses each span to that width and gives it a cluster ID of its own, so the line breaker cannot split it across a column boundary. The em is distributed over the span's characters in proportion to their measured advances, keeping anchor rectangles and hit tests monotonic inside the span.

Tate-chu-yoko is preprocessed *before* ruby, so a ruby span covering a combined box distributes its excess over the collapsed width rather than over the measured widths the box has already replaced. Unlike ruby, a malformed span is skipped rather than rejected — empty, reversed, out of range, non-integral, carrying a non-finite advance, or overlapping a span already applied (earlier start wins, then the longer one). These spans come from arbitrary EPUB markup, and one broken span must not stop a chapter from being laid out.

### Cluster Support

| Export | Signature |
|---|---|
| `resolveClusterNoBreakFlags` | `(text: Uint32Array, clusterIds?: Uint32Array) => Uint8Array` |

Returns one byte per position, `1` where a break after that position is not allowed.

| Export | Signature |
|---|---|
| `isClusterBreakAllowed` | `(clusterIds: Uint32Array \| undefined, pos: number) => boolean` |

Tests if a break after `pos` keeps every cluster whole. The text ends at `clusterIds.length`.

### Pagination

| Export | Signature |
|---|---|
| `paginate` | `(pageBlockSize: number, paragraphs: readonly ParagraphMeasure[]) => PageSlice[][]` |

Distributes paragraph lines across fixed-size pages, splitting at page boundaries. Always returns at least one page, even for empty input.

| Export | Signature |
|---|---|
| `getLineRanges` | `(breakPoints: Uint32Array, charCount: number) => [number, number][]` |

Converts break points into `[start, end)` character index pairs per line.

### Token Boundaries

| Export | Signature |
|---|---|
| `tokenLengthsToBoundaries` | `(tokenLengths: readonly number[]) => Uint32Array` |

Converts morphological analyzer token lengths to boundary indices for `LayoutInput.tokenBoundaries`.

### Typography Hints

| Export | Signature |
|---|---|
| `deriveTypographyHints` | `(analysis: TextAnalysis, options?: TypographyHintOptions) => TypographyHints` |

Turns one paragraph's morphological analysis into line breaking hints. `clusterIds` is emitted by default and everything else is opt-in, so the default output only removes break opportunities that splitting an indivisible unit would have used. A cluster rule fires only when the character class of a morpheme's surface confirms it, which keeps the units it makes indivisible stable across dictionary versions and across analyzers; the penalty rules are free to consult the part of speech, because a penalty the dictionary never earns leaves the position at the value it would have had anyway. The hints address `analysis.text`. Fields whose rules never fired are omitted, so a caller keeps its "no hints, no preprocessing" fast path. See [Line breaking](./03-line-breaking.md) for the rules and the two opt-in stages.

| Export | Value |
|---|---|
| `DEFAULT_KEEP_WHOLE_POS` | `['ADV', 'CONJ', 'DET', 'INTJ', 'PRON']` |

The parts of speech `deriveTypographyHints()` keeps whole by default, as `TypographyHintOptions.keepWholePos`: the closed-class independent words — adverbs, conjunctions, adnominals, interjections and pronouns. Spread it to extend the default rather than replace it.

| Export | Signature |
|---|---|
| `mergeClusterIds` | `(length: number, a?: Uint32Array, b?: Uint32Array) => Uint32Array \| undefined` |

Combines two cluster ID arrays over the same text into their transitive closure, which is what lets typography hints ride alongside ruby or tate-chu-yoko clustering without either side knowing about the other. Returns a fresh array, never one of the inputs. An input whose length does not match `length` describes different text and is ignored rather than rejected: dropping a hint costs a suboptimal break, throwing costs the whole paragraph.

### Text Helpers

| Export | Signature |
|---|---|
| `formatDialogueLineBreaks` | `(text: string) => string` |
| `parseManuscript` | `(text: string, options?: ParseManuscriptOptions) => ParsedManuscript` |
| `tokenizeManuscriptSource` | `(text: string, dialect?: ManuscriptDialect) => ManuscriptToken[]` |

`formatDialogueLineBreaks` normalizes manuscript line breaks around Japanese dialogue quotes without creating extra blank lines. Existing line feeds and indentation are preserved; whitespace is trimmed only beside the breaks it inserts. It never inserts a break that would violate kinsoku: no break leaves a line-start-prohibited character (`、`, `）`, …) at the start of a line or a line-end-prohibited one (`（`, …) at the end of one.

`parseManuscript` turns manuscript notation (ruby, emphasis, TCY, em, strong, link, footnote) into plain text plus `inlineAnnotations` positioned in that text. `ParseManuscriptOptions.dialect` (`ManuscriptDialect`: `'mejiro'` (default), `'narou'` or `'kakuyomu'`) picks the notation; `ParsedManuscript` is `{ text, inlineAnnotations }`.

`tokenizeManuscriptSource` reports notation token ranges (ruby, emphasis, TCY, em, strong, link, footnote) in **source positions**, unlike `parseManuscript` whose annotation positions are in the rendered plain text. Powers the bundled `MejiroNotationHighlighter`.

### Image Exclusion

**`ExclusionEngine`** — Manages image exclusion zones for text layout:

- `constructor(geometry: ExclusionPageGeometry)`
- `setGeometry(geometry: ExclusionPageGeometry): void` — Update page geometry
- `getGeometry(): Readonly<ExclusionPageGeometry>` — Get current geometry
- `addImage(rect: ImageRect): void` — Add an image. The engine keeps the object it is given
- `removeImage(rect: ImageRect): boolean` — Remove by reference: pass the object that was added
- `clearImages(): void` — Remove all images
- `getImages(): readonly ImageRect[]` — Get current images
- `imageCount: number` — Number of images (getter)
- `compute(): ExclusionResult` — Compute per-column slots and line widths. Throws `RangeError` when the geometry or an image rectangle holds a non-finite or out-of-range value (for example a `linePitch` of 0)

**`SpreadExclusionEngine`** — Manages image exclusion across a two-page spread:

- `constructor(geometry: SpreadGeometry)`
- `setGeometry(geometry: SpreadGeometry): void` — Update spread geometry
- `getGeometry(): Readonly<SpreadGeometry>` — Get current geometry
- `addImage(rect: SpreadImageRect): void` — Add an image (position relative to the right page's top-left; negative `x` = left page)
- `removeImage(rect: SpreadImageRect): boolean` — Remove by reference
- `clearImages(): void` — Remove all images
- `getImages(): readonly SpreadImageRect[]` — Get current images
- `imageCount: number` — Number of images (getter)
- `compute(): SpreadExclusionResult` — Compute slots and lineWidths for both pages

Handles gutter (page padding) coordinate conversion automatically. Text flows continuously from right page to left page.

| Export | Signature |
|---|---|
| `computeExclusionSlots` | `(options: ComputeExclusionSlotsInput) => ExclusionResult` |

Convenience function. Equivalent to creating an `ExclusionEngine`, adding all images, and calling `compute()`. `ComputeExclusionSlotsInput` is `ExclusionPageGeometry` plus `images: readonly ImageRect[]`.

| Export | Signature |
|---|---|
| `computeLineWidths` | `(input: ComputeLineWidthsInput) => Float32Array` |

Low-level API. Computes per-line widths by subtracting exclusion zones from the base width. `ComputeLineWidthsInput` is `{ baseLineWidth, lineCount, exclusions }`; every width is finite and at least 1px. Throws `RangeError` when `baseLineWidth` is not finite or is below 1px, when a zone's `blockStart` or `blockEnd` is `NaN`, or when a zone's `inlineSize` is not finite or is negative.

### Overlay Helpers

| Export | Signature |
|---|---|
| `moveImageOverlayRect` | `(rect: ImageOverlayRect, deltaX: number, deltaY: number) => ImageOverlayRect` |
| `resizeImageOverlayRect` | `(rect: ImageOverlayRect, deltaX: number, deltaY: number, options?: ResizeImageOverlayOptions) => ImageOverlayRect` |

Pure helpers used by image overlay UIs to move and resize overlay rectangles without mutating the input. `ResizeImageOverlayOptions.minSize` is the lower bound for width and height (default 40).

Only the rectangle arithmetic lives here: it is DOM-free, so it belongs in core. The gesture that drives it — `createOverlayDragSession` — touches `document`, `requestAnimationFrame` and `setPointerCapture`, so it ships from `@libraz/mejiro/browser` instead.

### Persistence

| Export | Signature |
|---|---|
| `serializeReadingPosition` | `(value: ReadingAnchor) => string` |
| `parseReadingPosition` | `(raw: string \| null) => ReadingAnchor \| null` |
| `serializeAnnotations` | `(annotations: readonly Annotation[]) => string` |
| `parseAnnotations` | `(raw: string \| null) => Annotation[] \| null` |
| `toSortedAnnotations` | `(annotations: readonly Annotation[]) => Annotation[]` |
| `createAnnotationId` | `() => string` |
| `serializeBookmarks` | `(bookmarks: readonly Bookmark[]) => string` |
| `parseBookmarks` | `(raw: string \| null) => Bookmark[] \| null` |
| `toSortedBookmarks` | `(bookmarks: readonly Bookmark[]) => Bookmark[]` |
| `createBookmarkId` | `() => string` |
| `serializeReaderSettings` | `(settings: ReaderSettings) => string` |
| `parseReaderSettings` | `(raw: string \| null) => ReaderSettings \| null` |

Versioned payload helpers shared by the framework persistence hooks. The serializers write version 3: `{ version: 3, chapterIndex, paragraphIndex, charIndex }` for a reading position and `{ version: 3, annotations: [...] }` for annotations. The parsers also read the earlier formats — an unversioned or version 2 reading position, version 1 annotations — and return them in the current shape. `parseReadingPosition` returns `null` for no data, for an unknown version and unless `chapterIndex` / `paragraphIndex` / `charIndex` are non-negative safe integers. `parseAnnotations` returns `[]` for no data and `null` for data it cannot read, so a caller can tell an empty list from a corrupt one; well-formed payloads drop only the entries that are malformed. `toSortedAnnotations` returns a sorted copy (by chapter, then start anchor) and leaves the input as it is.

Bookmarks have their own payload, `{ version: 1, bookmarks: [...] }`. `parseBookmarks` also reads a bare bookmark array, returns `[]` for no data and `null` for invalid JSON, a non-object or an unknown version. It drops an entry whose position fields are not non-negative safe integers, whose `label` or `excerpt` is not a string, whose `createdAt` is not finite, or whose `id` repeats an earlier entry's. A well-formed entry keeps fields `Bookmark` does not define, as one read by `parseAnnotations` does. `toSortedBookmarks` returns a copy ordered by chapter, paragraph and character index; bookmarks at the same position keep their input order. `createBookmarkId` uses the same generator as `createAnnotationId`.

Reader settings are `{ version: 1, options, preferences, pagePadding }`, where `ReaderSettings` holds the three groups the reader's settings panel edits, each as the keys that were changed: `options: Partial<EditableSettings>`, `preferences: MejiroReaderPreferences` and `pagePadding: Partial<PagePadding>`. `parseReaderSettings` returns empty groups for no data and `null` for invalid JSON, a non-object or an unknown version. It drops each invalid field on its own, so one bad value does not cost the rest: a `fontSize` or `lineSpacing` that is not a positive finite number, a `letterSpacing` outside 0 to `LETTER_SPACING_MAX_EM`, a `fontFamily` that is neither a string nor an array of strings, an unknown `kinsoku`, `turnEffect` or `paperTexture`, an `autoTurnSeconds` that is neither a finite number nor `null`, and a margin that is not a finite number of at least 0.

When forwarding state to a server through the `onPositionChange` callback of `useReadingPosition`, the `onAnnotationsChange` callback of `useAnnotations`, the `onBookmarksChange` callback of `useBookmarks` or the `onSettingsChange` callback of `useReaderSettings`, send the string produced by `serializeReadingPosition` / `serializeAnnotations` / `serializeBookmarks` / `serializeReaderSettings` so the matching parser accepts it on the next visit.

### Internationalization

| Export | Signature |
|---|---|
| `enMessages` / `jaMessages` | `MejiroMessages` |
| `messageCatalogs` | `Record<MejiroLocale, MejiroMessages>` |
| `resolveMessages` | `(locale: MejiroLocale \| undefined, overrides: Partial<MejiroMessages> \| undefined, fallback?: MejiroMessages) => MejiroMessages` |
| `formatMessage` | `(template: string, vars: Record<string, string \| number>) => string` |

UI string catalogs for the bundled components. The catalogs are frozen. `resolveMessages` merges partial overrides on top of a built-in catalog and returns a frozen result; `formatMessage` substitutes `{name}` placeholders. The reader / editor components take the same values through their `locale` and `messages` props, so a host rarely calls these directly. An override key whose value is `undefined` keeps the catalog string. `@libraz/mejiro-react` and `@libraz/mejiro-vue` re-export both functions under the same names.

### Text and URL Helpers

| Export | Signature |
|---|---|
| `normalizeText` | `(str: string) => string` |
| `sanitizeUrl` | `(raw: string) => string \| null` |

`normalizeText` applies the NFC normalization the layout pipeline expects. `sanitizeUrl`
returns `null` for URLs that must not become an `href`; the render layer uses it to drop the
anchor of an unsafe link while keeping its content, nested ruby and emphasis included.

### Reader Preferences

| Export | Signature |
|---|---|
| `resolvePageProgressionDirection` | `(pageProgressionDirection: 'rtl' \| 'ltr' \| 'default' \| undefined) => PageProgressionDirection` |
| `AUTO_TURN_MIN_SECONDS` | `3` — shortest automatic page turn interval in seconds; a shorter one keeps it off |
| `AUTO_TURN_MAX_SECONDS` | `120` — longest automatic page turn interval in seconds; a longer finite one counts as this |
| `LETTER_SPACING_MAX_EM` | `0.5` — largest letter spacing, in em; `BookOptions.letterSpacing` and `LayoutOptions.letterSpacing` accept 0 to this value |
| `READ_ALOUD_RATE_MIN` | `0.5` — slowest read-aloud speech rate; a lower one counts as this |
| `READ_ALOUD_RATE_MAX` | `2` — fastest read-aloud speech rate; a higher one counts as this |
| `TAP_ZONE_SIDE_RATIO_MAX` | `0.5` — largest `MejiroTapZones.sideRatio`; a larger one counts as this |

Resolves the page progression an EPUB declares (`EpubBook.pageProgressionDirection`) to a concrete one: `'ltr'` stays `'ltr'`, and every other value, `'default'` and `undefined` included, is `'rtl'`. `MejiroReader` uses it to pick the swipe direction, the default tap zones and the direction of the page slider, so a left-to-right book turns the other way without a prop. `MejiroReaderPreferences.autoTurnSeconds`, `useAutoTurn` and the reader share the two interval bounds, `useReadAloud` clamps `rate` to the two rate bounds, and `resolveTapZones` clamps `sideRatio` to `TAP_ZONE_SIDE_RATIO_MAX`. The preference types below are the values the reader's settings panel edits; see [Reader preferences](./08-react-and-vue.md#reader-preferences).

### Selection Menu

| Export | Value |
|---|---|
| `SELECTION_ACTION_IDS` | `['highlight', 'note', 'copy', 'search', 'remove']` — ids of the built-in selection menu items; frozen |
| `DEFAULT_HIGHLIGHT_COLORS` | `readonly string[]` — the highlight colors offered when a host passes none: `'rgba(255, 213, 79, 0.45)'`, `'rgba(129, 199, 132, 0.45)'`, `'rgba(100, 181, 246, 0.45)'`, `'rgba(240, 98, 146, 0.4)'` |

A host item added to the reader's selection menu (`SelectionMenuItem`) whose `id` is one of `SELECTION_ACTION_IDS` is dropped. `DEFAULT_HIGHLIGHT_COLORS` is frozen too; the reader uses its first entry when a highlight is made without picking a swatch.

### Types

**`LayoutInput`** -- Input for `computeBreaks()`:

- `text: Uint32Array` -- Unicode codepoints
- `advances: Float32Array` -- Per-character advance widths (px)
- `lineWidth: number` -- Available line width (px)
- `lineWidths?: Float32Array` -- Per-line widths overriding `lineWidth`
- `kinsoku?: KinsokuMode | KinsokuRules` -- `'strict'` (default), `'loose'`, or custom rules from `buildKinsokuRules()` / `extendKinsokuRules()`, which replace the built-in ones entirely
- `enableHanging?: boolean` -- Enable hanging punctuation (default: `true`)
- `clusterIds?: Uint32Array` -- Indivisible character groups
- `rubyAnnotations?: readonly RubyAnnotation[]` -- Core-level ruby annotations used by the line breaker
- `tcyAnnotations?: readonly TcyAnnotation[]` -- Tate-chu-yoko spans, each collapsed to one indivisible box of its own width before breaking
- `tokenBoundaries?: Uint32Array | readonly number[]` -- Preferred break positions
- `breakPenalties?: Uint8Array` -- Cost of breaking *after* each index, one entry per code point. `0` is unpenalised, larger values are avoided more strongly. When present, the backward search picks the lowest-cost position within `breakCost.maxBacktrackChars` instead of the nearest valid one, and supersedes both `tokenBoundaries` and the word preference
- `breakCost?: BreakCostOptions` -- Weights for the penalty search. Ignored unless `breakPenalties` is given

**`BreakResult`** -- Output of `computeBreaks()`:

- `breakPoints: Uint32Array` -- Index of last character before each break
- `hangingAdjustments: Float32Array` -- Hanging overhang per line (px), one entry per line; all zeros when `enableHanging` is false
- `effectiveAdvances?: Float32Array` -- Per-char advances after tate-chu-yoko collapsing and ruby width distribution, the widths the breaks were computed from. Present when `tcyAnnotations` or `rubyAnnotations` is non-empty
- `lineWidths?: Float32Array` -- Actual width used per line (present when `lineWidths` input was provided)

**`BreakCostOptions`** -- Weights trading a penalised break position against the line it leaves behind. The cost of breaking after position `p` is `penaltyWeight * breakPenalties[p] + shortfallWeight * shortfall(p)`, where `shortfall(p)` is how far short of the line width the line ends, measured in em. Only the ratio of the two weights affects which position wins, so `{ penaltyWeight: 0.5, shortfallWeight: 1 }` and `{ penaltyWeight: 1, shortfallWeight: 2 }` break identically:

- `penaltyWeight?: number` -- Multiplier on the penalty value (default: `1`)
- `shortfallWeight?: number` -- Multiplier on the em-measured shortfall (default: `1.5`). This caps the worst trade the search can make: escaping a position carrying penalty `P` buys at most `P / shortfallWeight` em of empty line, and `deriveTypographyHints()` emits at most `TypographyHintOptions.keepWholePenalty`, 4 by default, so the default weight caps that trade at 2.67 em
- `maxBacktrackChars?: number` -- How many positions the cost search may walk back from the overflowing character; bounding it keeps line breaking linear (default: `6`). A position `k` steps further back gives up at least `0.5k` em, so it can win only while `k < 2 * penaltyWeight * P / shortfallWeight` for the largest penalty `P` in the array — `k < 5.33` at the default weights and the penalties `deriveTypographyHints()` emits, which is why six covers the search completely and a wider window costs search time without changing the outcome
- `emSize?: number` -- Pixel size of one em (default: the largest measured advance in the paragraph, which is one em for any text containing a full-width character)

**`KinsokuMode`** -- `'strict' | 'loose'`

**`KinsokuRules`** -- Custom prohibition rules, built by `buildKinsokuRules()` and read-only once built:

- `lineStartProhibited: readonly number[]` / `lineEndProhibited: readonly number[]`
- `unbreakablePairs: readonly (readonly [number, number])[]`

**`KinsokuRuleSource`** -- Input for `buildKinsokuRules()`: `lineStartProhibited: readonly number[]` / `lineEndProhibited: readonly number[]` / `unbreakablePairs?: readonly (readonly [number, number])[]`.

**`KinsokuCheckOptions`** -- Options of the kinsoku predicates: `kinsoku?: KinsokuMode | KinsokuRules` (default `'strict'`).

**`CanBreakAtOptions`** -- `KinsokuCheckOptions` plus `clusterIds?: Uint32Array`, for `canBreakAt()`.

**`RubyAnnotation`** -- Core-level ruby annotation:

- `startIndex: number` / `endIndex: number` -- Range in base text
- `rubyText: Uint32Array` / `rubyAdvances: Float32Array`
- `rubyType?: RubyType`
- `jukugoSplitPoints?: readonly number[]`

**`RubyType`** -- `'mono' | 'group' | 'jukugo'`. Distribution policy for a ruby span.

**`RubyPreprocessResult`** -- Output of `preprocessRuby()`: `effectiveAdvances: Float32Array` / `clusterIds: Uint32Array`.

**`TcyAnnotation`** -- Core-level tate-chu-yoko annotation:

- `startIndex: number` / `endIndex: number` -- Range in base text
- `advance: number` -- Inline extent of the combined box (px); one em of the font the span is drawn with

**`TcyPreprocessResult`** -- Output of `preprocessTcy()`: `effectiveAdvances: Float32Array` / `clusterIds: Uint32Array`.

**`TypographyHints`** -- Output of `deriveTypographyHints()`. The fields are independent, so a caller can take the indivisible units and leave the penalties off:

- `clusterIds?: Uint32Array` -- Indivisible units, to be merged into `LayoutInput.clusterIds`
- `breakPenalties?: Uint8Array` -- Per-position break penalties for `LayoutInput.breakPenalties`
- `tokenBoundaries?: Uint32Array` -- Morpheme end positions, for `LayoutInput.tokenBoundaries`. Emitted only on request: passing token boundaries alone makes the engine break at word edges, which is not how Japanese body text is set
- `tcyCandidates?: readonly TcyCandidate[]` -- Automatic tate-chu-yoko candidates (free-standing two-digit numbers). Whether to set them is the caller's call

**`TypographyHintOptions`** -- Which hints `deriveTypographyHints()` emits, and how far its rules reach:

- `clusters?: boolean` -- Emit `clusterIds` (default: `true`)
- `penalties?: boolean` -- Emit `breakPenalties` (default: `false`)
- `tokenBoundaries?: boolean` -- Emit `tokenBoundaries` (default: `false`)
- `tcy?: boolean` -- Emit `tcyCandidates` (default: `false`)
- `maxHardClusterChars?: number` -- Longest run a single hard cluster may cover; a longer unit is left breakable, because a cluster that cannot fit a line is split by the forced-break rule, which disregards kinsoku (default: `6`)
- `keepWholePos?: readonly string[]` -- Parts of speech whose morphemes a break should avoid landing inside (default: `DEFAULT_KEEP_WHOLE_POS`). A code matches a morpheme when it equals either its `extendedPos` or its `pos`, so `'VERB'` selects every verb while `'VERB_連用'` selects one conjugation. Pass `[]` to switch the rule off, or spread `DEFAULT_KEEP_WHOLE_POS` to extend it. Unlike the cluster rules this one does consult the part of speech, which is safe because a word the dictionary does not know keeps the penalty it would have had anyway: a gap costs an improvement, never a different layout
- `keepWholePenalty?: number` -- Penalty given to a break strictly inside one of those morphemes, in place of the ordinary inside-a-morpheme penalty of 2 (default: `4`). A preference, not a prohibition: the cost search gives up at most `keepWholePenalty / shortfallWeight` em of line to escape the morpheme. In full-width text the scale moves in effective steps of two, since one point buys 0.67 em at the default weight and a full-width character is a whole em, so 4 is the first value that behaves differently from the 2 it replaces. Raising it much further needs `BreakCostOptions.maxBacktrackChars` widened to match, or the search cannot reach the position that would win. There is deliberately no length cap of the kind `maxHardClusterChars` puts on clusters, because an escape the search cannot afford is simply not taken

**`TcyCandidate`** -- A run a renderer may set as tate-chu-yoko: `startIndex: number` (inclusive) / `endIndex: number` (exclusive).

**`MorphemeLike`** -- A morpheme as the layout engine consumes it, independent of which analyzer produced it. Offsets are code point indices into the same NFC text the layout engine is given:

- `surface: string` -- Surface form. Used to verify character classes, not to re-locate the span
- `startIndex: number` / `endIndex: number` -- Inclusive start and exclusive end, in code points
- `pos: string` -- Coarse part-of-speech code
- `extendedPos: string` -- Fine-grained part-of-speech code, the main input to the hint rules

**`AnalyzerIdentity`** -- `{ name: string; version: string }`. Identifies one analyzer for cache keys and snapshot validation; two identities equal field by field stand for analyzers whose findings are interchangeable.

**`TextAnalysis`** -- One paragraph's analysis, already aligned to the text: `text: string` (the exact NFC text the offsets address) / `morphemes: readonly MorphemeLike[]` (document order, non-overlapping) / `analyzer: AnalyzerIdentity` / `warnings: readonly MejiroWarning[]` (empty when clean; `alignment-failed` or `morphemes-dropped` when the analyzer output did not line up with the text).

**`TextAnalyzer`** -- Produces a `TextAnalysis` for a paragraph:

- `identity: AnalyzerIdentity` -- Who this analyzer is; equal to the `analyzer` of every analysis it returns, so hints of unknown provenance can be attributed without analysing anything
- `analyze(text: string): TextAnalysis` -- Analyses one paragraph of NFC text
- `dispose(): void` -- Releases any native resources held by the analyzer. Terminal: an analyzer cannot be used after it is disposed

Implementations are synchronous by design: line breaking runs synchronously, so asynchronous setup belongs in the factory that returns the analyzer. The `@libraz/mejiro/analysis` chapter below has the bundled implementation.

**`ParagraphMeasure`** -- Pagination input:

- `lineCount: number` / `linePitch: number` / `gapBefore: number` / `keepWithNext?: boolean`

**`PageSlice`** -- Pagination output:

- `paragraphIndex: number` / `lineStart: number` / `lineEnd: number`

**`ExclusionPageGeometry`** — Page geometry for exclusion computation:

- `lineWidth: number` — Base line width (px)
- `lineCount: number` — Number of columns
- `linePitch: number` — Column pitch (fontSize × lineHeight) (px)
- `contentWidth: number` — Content width in block direction (px)
- `minGapHeight?: number` — Smallest gap usable for text (px). Defaults to `linePitch`

**`ImageRect`** — Image rectangle in content-area coordinates:

- `x: number` / `y: number` — Position from content area origin (px)
- `width: number` / `height: number` — Size (px)
- `inlineMargin?: number` — Margin in the inline direction (top/bottom in vertical-rl), applied to both sides (px). Defaults to `0`
- `blockMargin?: number` — Margin in the block direction (left/right in vertical-rl), applied to both sides (px). Defaults to `0`

**`SpreadImageRect`** — Image rectangle for `SpreadExclusionEngine`, positioned from the right page's top-left corner with the page padding included (unlike `ImageRect`, whose origin is the content area). A negative `x` places the image on the left page:

- `x: number` / `y: number` — Position from the right page's top-left corner (px)
- `width: number` / `height: number` — Size (px)
- `inlineMargin?: number` / `blockMargin?: number` — Margins applied to both sides (px). Default to `0`

**`ImageOverlayRect`** — UI overlay rectangle:

- `x: number` / `y: number` — Overlay position (px), relative to the right page's top-left corner — the frame `useImageOverlay` and `ChapterLayout.setImages` apply. A negative `x` reaches the left page
- `width: number` / `height: number` — Overlay size (px)

`ImageOverlayRect` is the only overlay-rectangle type in the package family; `@libraz/mejiro-react` and `@libraz/mejiro-vue` re-export it. The layout-side `ImageRect` above is a different type — it carries margins.

**`ColumnSlot`** — Rendering slot for one laid-out line:

- `xPos: number` — Offset from right edge of content area (px)
- `yStart: number` — Vertical offset from content top (px)
- `height: number` — Available text height (px)
- `columnIndex?: number` — Physical column the slot belongs to (0 = nearest the right content edge). Several slots share a `columnIndex` when an image splits a column into multiple gaps. Every slot produced by this package carries it; it is optional only so hand-built slot arrays stay assignable

Slots come out in reading order, and a column may contribute several slots or none, so a slot's array index is a line index — not a column index. Use `columnIndex` to identify the physical column, not `xPos`.

**`ExclusionResult`** — Output of `ExclusionEngine.compute()` and `computeExclusionSlots()`:

- `slots: readonly ColumnSlot[]` — Text placements in reading order
- `lineWidths: Float32Array` — Inline size of each slot, entry for entry, as the `lineWidths` input of `computeBreaks()`
- `affected: boolean` — Whether any column's slot coverage differs from the unobstructed layout (one full-height slot per column), including a column blocked entirely

**`ComputeExclusionSlotsInput`** — `ExclusionPageGeometry` plus `images: readonly ImageRect[]`.

**`ExclusionZone`** — Low-level exclusion zone:

- `blockStart: number` / `blockEnd: number` — Affected line range
- `inlineSize: number` — Space consumed (px)

**`SpreadGeometry`** — Two-page spread geometry:

- `pageWidth: number` — Width of each page (px)
- `paddingX: number` — Horizontal padding per side (px)
- `paddingY: number` — Vertical padding at top (px)
- `lineWidth: number` — Base line width (px)
- `linePitch: number` — Column pitch (px)

**`SpreadExclusionResult`** — Result of spread exclusion computation:

- `rightSlots: readonly ColumnSlot[]` — Slots for right page
- `leftSlots: readonly ColumnSlot[]` — Slots for left page
- `lineWidths: Float32Array` — Combined line widths for `computeBreaks()`: one entry per right-page slot, then one per left-page slot, so the first `rightSlots.length` lines belong to the right page
- `rightAffected: boolean` — Whether any right-page column's slot coverage differs from the unobstructed layout, including a column blocked entirely
- `leftAffected: boolean` — Same as `rightAffected`, for the left page

**`MejiroStorage`** — Storage interface accepted by the persistence hooks, a subset of the Web Storage API, so `localStorage` and `sessionStorage` satisfy it. An implementation may throw; the framework hooks catch the failure and report it through `onError`:

- `getItem(key: string): string | null` / `setItem(key: string, value: string): void` / `removeItem(key: string): void`

**`Annotation`** — Persisted user annotation:

- `id: string` / `chapterIndex: number`
- `start: InChapterAnchor` / `end: InChapterAnchor`
- `color?: string` / `note?: string` / `createdAt?: number`

**`AnnotationInput`** — What `useAnnotations().add` and the reader's `onAnnotationAdd` take: every `Annotation` field, with `id` and `createdAt` optional so the store can fill them in. **`AnnotationPatch`** — `Partial<Omit<Annotation, 'id'>>`, the fields `update` changes; the `id` cannot be patched.

**`Bookmark`** — Persisted bookmark, one reflow-independent position in a book:

- `id: string` — Non-empty, unique within a book; generated by `createBookmarkId()` unless the host assigns its own
- `chapterIndex: number` / `paragraphIndex: number` / `charIndex: number` — The position, as in `ReadingAnchor`
- `label?: string` — Host-defined title
- `excerpt?: string` — Text at the position, for a list
- `createdAt?: number` — Creation time as a millisecond epoch; not used for ordering

**`BookmarkInput`** — What `useBookmarks().add` and the reader's `onBookmarkAdd` take: every `Bookmark` field, with `id` and `createdAt` optional so the store can fill them in. **`BookmarkPatch`** — `Partial<Omit<Bookmark, 'id'>>`.

**`MejiroLocale`** — `'en' | 'ja'`. **`MejiroMessages`** — UI string catalog shape.

**`FontChoice`** — `{ value: string; label: string }` entry for settings-panel font pickers.

**`EditableSettings`** — The typography the bundled settings panels edit: `fontFamily: string | readonly string[]` / `fontSize: number` / `lineSpacing?: number` / `kinsoku?: KinsokuMode` / `enableHanging?: boolean` / `letterSpacing?: number` (em, 0 to 0.5; shown as 0 when absent) / `showRuby?: boolean` (shown as on when absent).

**`PageHeaderData`** — `{ title?: string; pageNumber?: number | null }` for running headers.

**`PageTurnEffect`** — `'curl' | 'slide' | 'fade' | 'none'`. `curl` and `slide` draw the destination page under a sheet that follows the finger; `fade` is the timed cross-fade; `none` turns at once.

**`PageProgressionDirection`** — `'rtl' | 'ltr'`, the direction in which pages advance. `rtl` is the right-bound order of a vertical book.

**`TurnDirection`** — `'next' | 'prev'`, which way a page turn goes: toward the following page or the preceding one.

**`SelectionTrigger`** — `'press' | 'long-press'`, what starts a text selection: a press-and-drag, or a long press.

**`PaperTexture`** — `'grain' | 'laid' | 'none'`, the texture drawn on the paper behind the text.

**`MejiroReaderPreferences`** — Appearance settings a reader changes, edited by the settings panel. An absent color follows the theme; every other field takes its default:

- `turnEffect?: PageTurnEffect` — Page turn animation (default `'fade'`)
- `paperColor?: string` — Paper color as a CSS color
- `inkColor?: string` — Text color as a CSS color
- `paperTexture?: PaperTexture` — Paper texture (default `'grain'`)
- `autoTurnSeconds?: number | null` — Seconds between automatic page turns, from `AUTO_TURN_MIN_SECONDS` to `AUTO_TURN_MAX_SECONDS`; larger finite values count as the maximum, and `null`, absence, a non-finite value or one below the minimum keeps it off (default `null`)

**`PagePadding`** — Page padding in pixels, the space between the page edge and the text, as the settings panel edits it:

- `paddingX: number` — Horizontal padding on each side
- `paddingY: number` — Padding at the top
- `paddingBottom: number` — Padding at the bottom

**`MejiroReaderFeatures`** — Which controls and input behaviours a reader turns on; it is the `features` prop of `MejiroReader`. A key left out takes its default:

| Key | Default | Turns on |
|---|---|---|
| `settings` | `true` | The settings panel and its header toggle |
| `stats` | `false` | The layout statistics in the header |
| `keyboard` | `true` | ArrowLeft / ArrowRight navigation while focus is inside the reader; the reader root takes focus for this |
| `pageIndicator` | `true` | The "n / total" indicator |
| `imageOverlayButton` | `false` | The header button that places a sample image overlay |
| `dropZone` | `false` | The drop zone and Open button, to accept user-supplied books |
| `surfaceTap` | `true` | Tapping the center of the spread hides or shows the header and chapter panel |
| `pageSlider` | `false` | A reading-position slider over the whole book in a bar under the pages |
| `chapterAdvance` | `false` | Page turns that cross chapters: a next turn on the last page opens the next chapter at its start, a previous turn on the first page opens the previous chapter at its end |
| `bookmarks` | `false` | A header button that opens the bookmark sheet |
| `search` | `false` | A header button that opens the search sheet; also adds search to the selection menu |
| `selection` | `false` | Text selection in `paginated` mode and its menu |
| `annotationList` | `false` | A header button that opens the list of highlights and notes (only annotations with an `id`) |
| `readAloud` | `false` | Read-aloud buttons in a bar under the pages |

`bookmarks`, `search` and `annotationList` draw the header even without a `title` or `logo`.

**`ReaderSettings`** — What `useReaderSettings` stores: `{ options: Partial<EditableSettings>; preferences: MejiroReaderPreferences; pagePadding: Partial<PagePadding> }`. Each group holds only the keys that were set.

**`ReadingAnchorRange`** — A half-open range of text inside one chapter, in reading order, as `MejiroReaderHandle.getVisibleRange()` returns it. It has the fields `useAnnotations().add` takes, so `add({ ...range, color })` annotates it:

- `chapterIndex: number` — Zero-based index of the chapter the range lies in
- `start: InChapterAnchor` — First position (inclusive)
- `end: InChapterAnchor` — Position just past the last character (exclusive)

**`ReaderSelection`** — The text a reader selected, passed to the reader's `onSelectionAction`:

- `text: string` — The selected text; paragraphs it crosses are joined with `\n`
- `range: ReadingAnchorRange` — The range it covers

**`SelectionMenuItem`** — An item a host adds to the selection menu:

- `id: string` — Passed back when the item is chosen; not one of `SELECTION_ACTION_IDS`
- `label: string` — Text on the item

**`MenuAnchorRect`** — The rectangle a floating menu points at, in the local coordinates of the element the menu is placed in:

- `x: number` / `y: number` / `width: number` / `height: number`

**`ManuscriptToken` / `ManuscriptTokenKind`** — Source-position notation ranges returned by `tokenizeManuscriptSource()`. Each token spans `startOffset` (inclusive) to `endOffset` (exclusive) in UTF-16 offsets of the source.

**`BinaryInput`** — `ArrayBuffer | Uint8Array`, the byte input of every entry point that reads bytes. A `Uint8Array` is read within its own view (`byteOffset`, `byteLength`), so a Node `Buffer` slice works as it is; the input is neither kept nor modified. Byte output is always a `Uint8Array`.

**`HeadingLevel`** — `1 | 2 | 3 | 4 | 5 | 6`.

**`ParagraphKind`** — `'body' | 'heading' | 'blockquote' | 'sceneBreak' | 'pre' | 'figure'`.

**`BookParagraph`** — One paragraph of a chapter, as `MejiroBook.layoutChapter()` and the renderers take it: `text: string` / `kind?: ParagraphKind` / `inlineAnnotations?: readonly InlineAnnotation[]` / `headingLevel?: HeadingLevel` / `hints?: TypographyHints`. A paragraph is a heading when it has a `headingLevel` or its `kind` is `'heading'`.

**`ChapterSource`** — `{ paragraphs: readonly BookParagraph[] }`, the chapter shape `layoutChapter()`, `estimateReadingTime()` and `renderEpubStatic()` accept. An `EpubChapter` is one.

**`ManuscriptChapter`** — One chapter of a plain-text manuscript: `id?: string` / `title: string` / `body: string`. Shared by `MejiroBook.layoutManuscript()`, `manuscriptToEpubBook()`, `EpubProject` and the manuscript components and hooks.

**`InChapterAnchor`** — A reading position inside one chapter that survives reflow: `paragraphIndex: number` / `charIndex: number` (code point offset in the paragraph's NFC text).

**`ReadingAnchor`** — `InChapterAnchor` plus `chapterIndex: number`; the shape `serializeReadingPosition()` stores.

**`InlineAnnotation`** — Discriminated union of the seven inline annotation kinds, keyed by `type`. Every member carries `startIndex` (inclusive) and `endIndex` (exclusive) in NFC code point offsets, plus the fields below. The `ruby` and `tcy` variants reach the line breaker; the rest are render-only:

| Type | `type` | Extra fields |
|---|---|---|
| `InlineRubyAnnotation` | `'ruby'` | `rubyText: string`, `rubyType?: RubyType`, `jukugoSplitPoints?: readonly number[]` |
| `InlineEmphasisAnnotation` | `'emphasis'` | `style?: 'sesame' \| 'dot' \| 'circle'` — emphasis-dot (傍点) mark |
| `InlineTcyAnnotation` | `'tcy'` | — tate-chu-yoko (縦中横): the span is drawn horizontally inside the vertical column, and reaches the line breaker as one indivisible 1 em cluster |
| `InlineEmAnnotation` | `'em'` | — italic emphasis, rendered as `<em>` |
| `InlineStrongAnnotation` | `'strong'` | — strong emphasis, rendered as `<strong>` |
| `InlineLinkAnnotation` | `'link'` | `href: string`, `title?: string` |
| `InlineFootnoteAnnotation` | `'footnote-ref'` | `noteId: string` |

**`DEFAULT_LINE_SPACING`** — `1.8`, the line spacing every layer defaults to (`MeasureOptions.lineSpacing`, `BookOptions.lineSpacing`, the framework components). Re-exported from `@libraz/mejiro/render` and `@libraz/mejiro/book`.

### Errors

| Export | Signature |
|---|---|
| `MejiroError` | `class extends Error { readonly code: MejiroErrorCode }`, `constructor(code: MejiroErrorCode, message: string, options?: ErrorOptions)` |

The one error class every package throws for a failure that is not a programming error. Branch on `code`, not on `message`. Invalid arguments throw `TypeError` or `RangeError`, and an aborted operation rejects with its `signal.reason`. Every subpath and both framework packages re-export `MejiroError`, `MejiroErrorCode`, `MejiroWarning` and `MejiroWarningCode`, so an `instanceof` check works whichever entry point the error came from. See [Core concepts](./02-core-concepts.md#6-api-conventions) for the full table of codes.

**`MejiroErrorCode`** — The union of failure codes: `'epub-invalid-archive' | 'epub-invalid-package' | 'epub-limit-exceeded' | 'epub-unsupported-content' | 'dom-unavailable' | 'environment-unsupported' | 'font-unavailable' | 'font-load-failed' | 'page-size-unset' | 'fetch-failed' | 'asset-fetch-failed' | 'analyzer-unavailable' | 'analyzer-disposed' | 'analyzer-failed' | 'image-decode-failed' | 'image-encode-failed' | 'storage-read-failed' | 'storage-write-failed' | 'storage-corrupt' | 'snapshot-invalid' | 'regex-unsafe' | 'speech-failed' | 'clipboard-failed'`. `environment-unsupported` covers every missing browser API: `createImageBitmap`, canvas, the FontFace API, `speechSynthesis` and the Clipboard API. `speech-failed` is an utterance speech synthesis failed to speak, and `clipboard-failed` a clipboard write that was refused. The union grows in minor releases; a `switch` over it keeps a `default` branch.

**`MejiroWarning`** — A non-fatal degradation: `code: MejiroWarningCode` / `message: string`.

**`MejiroWarningCode`** — `'alignment-failed' | 'morphemes-dropped' | 'max-bytes-exceeded'`.

---

## `@libraz/mejiro/browser` — Browser Integration

`MejiroError`, `MejiroErrorCode`, `MejiroWarning` and `MejiroWarningCode` are re-exported from `@libraz/mejiro`.

### High-Level API

**`MejiroBrowser`** -- Main class:

- `constructor(options?: MejiroBrowserOptions)` -- Throws `TypeError` for an empty `fontFamily` and `RangeError` for a `fontSize` that is not a positive finite number
- `layout(options: LayoutOptions): Promise<BreakResult>` -- Layout single paragraph. Rejects with `TypeError` when no font family or size is given here or on the instance, with `MejiroError` `font-unavailable` under `strictFontCheck` when the font falls back, and with `environment-unsupported` when no canvas is available, and with `TypeError` for a non-number `letterSpacing` or `RangeError` for a non-finite or out-of-range one, before any font is loaded
- `layoutParagraphs(options: ChapterLayoutOptions): Promise<ParagraphsLayoutResult>` -- Layout multiple paragraphs
- `preloadFont(fontFamily?: FontFamily, fontSize?: number): Promise<void>` -- Preload font
- `verticalLineWidth(input: BrowserVerticalLineWidthInput): number` -- Compute effective line width from `{ containerHeight, fontSize? }`
- `clearCache(fontSpec?: string): void` -- Clear the width cache, for one CSS font specification or entirely
- `cacheStats(): WidthCacheStats` -- Current width cache size
- `dispose(): void` -- Release the `document.fonts` subscription so an unused instance can be collected with its width cache. The instance stays usable and subscribes again on its next layout, refreshing its widths once on that reuse, since a font may have loaded while it was not listening. Idempotent

| Export | Signature |
|---|---|
| `layoutText` | `(options: LayoutTextOptions) => Promise<BreakResult>` |

`LayoutTextOptions` is `LayoutOptions` with `fontFamily` and `fontSize` required. Standalone one-shot layout function that does not require creating a `MejiroBrowser` instance. It creates its own measurer internally, so there is no caching across calls, then measures the text and computes breaks in a single call.

| Export | Signature |
|---|---|
| `verticalLineWidth` | `(input: VerticalLineWidthInput) => number` |

Compute effective line width for vertical text from `VerticalLineWidthInput` (`containerHeight`, `fontSize`). Formula: `containerHeight - fontSize * 0.5`.

### Font and Measurement

- `FontLoader` -- Font loading via FontFace API; see below
- `CharMeasurer` -- Character measurement via Canvas.measureText with codepoint caching
- `WidthCache` -- `Map<fontSpec, Map<codepoint, width>>`; see below
- `deriveRubyFont(input: DeriveRubyFontInput, options?: DeriveRubyFontOptions): string` -- Ruby font spec from `{ fontFamily, fontSize }`; `options.ratio` defaults to 0.5
- `normalizeFontFamily(family: FontFamily): string` -- Normalize a string or family-name array to a CSS font-family string
- `toFontSpec(fontFamily: FontFamily, fontSize: number): string` -- CSS font spec

**`CharMeasurer`** -- Measures code points with `Canvas.measureText`:

- `constructor(options?: CharMeasurerOptions)` -- Throws `MejiroError` `environment-unsupported` when `options.canvas` has no 2D context
- `measure(fontSpec: string, codepoint: number): number` / `measureAll(fontSpec: string, text: Uint32Array): Float32Array`
- `getCache(): WidthCache`

**`CharMeasurerOptions`** -- `canvas?: HTMLCanvasElement` (validated at construction; created lazily otherwise) / `cache?: WidthCache` (a shared cache; a private unbounded one by default).

**`WidthCache`** -- Width cache keyed by CSS font specification and code point:

- `constructor(options?: WidthCacheOptions)`
- `get(fontSpec: string, codepoint: number): number | undefined` / `set(fontSpec: string, codepoint: number, width: number): void`
- `clear(fontSpec?: string): void` / `size(fontSpec?: string): number` -- For one font specification, or the whole cache
- `fontCount(): number` / `stats(): WidthCacheStats`

**`WidthCacheStats`** -- `fonts: number` (font specifications with entries) / `codepoints: number` (cached widths across them).

**`FontLoader`** -- Waits for web fonts before measurement:

- `constructor(options?: FontLoaderOptions)` -- Subscribes to the document's `loadingdone` event; `FontLoaderOptions.onFontsLoaded` fires after each one
- `ensureLoaded(fontSpec: string, text?: string): Promise<void>` -- Loads the font for the ranges `text` covers. Concurrent calls for the same spec share one request. Rejects with `MejiroError` `font-load-failed` when the font does not become usable; `MejiroBrowser` catches that and rejects only under `strictFontCheck`
- `isLoaded(fontSpec: string, text?: string): boolean` -- Whether `ensureLoaded` has confirmed the font for those ranges
- `isAvailable(fontSpec: string, text?: string): boolean` -- Whether the host can render the font for those ranges
- `dispose(): void` -- Removes the `loadingdone` subscription and forgets every readiness answer. The loader stays usable and subscribes again on its next `ensureLoaded`, running `onFontsLoaded` once on that reuse so the host refreshes widths measured while it was not listening. Idempotent

### Overlay Drag Sessions

| Export | Signature |
|---|---|
| `createOverlayDragSession` | `(options: OverlayDragSessionOptions) => OverlayDragSession` |
| `isPrimaryPointerPress` | `(event: Pick<PointerEvent, 'pointerType' \| 'button'>) => boolean` |

Drives an image-overlay drag or resize from a pointer-down handler: it listens for `pointermove` / `pointerup` on the document, coalesces updates into an animation frame where the runtime provides one, and re-derives each rectangle from the pointer-down rectangle plus the cumulative delta, so rounding never accumulates during a gesture.

Start a session only for a press `isPrimaryPointerPress` accepts: a touch or pen contact, or the primary mouse button. A secondary or auxiliary button opens a context menu or autoscroll, and the browser may never deliver its `pointerup`.

It lives in the browser layer rather than in core because it owns pointer capture and document-level listeners — `document`, `requestAnimationFrame` and `setPointerCapture`. The rectangle arithmetic it delegates to (`moveImageOverlayRect` / `resizeImageOverlayRect`, over `ImageOverlayRect`) is DOM-free and stays in `@libraz/mejiro`.

**`OverlayDragMode`** — `'move' | 'resize'`. `'move'` translates the captured rectangle; `'resize'` grows or shrinks it from the bottom-right corner.

**`OverlayDragSessionOptions`** — Input for `createOverlayDragSession()`:

- `mode: OverlayDragMode` — Gesture to apply to `rect`
- `rect: ImageOverlayRect` — Rectangle captured at pointer-down; never mutated
- `startX: number` / `startY: number` — Pointer position at pointer-down, in client coordinates (px)
- `pointerId?: number` — Pointer that owns the gesture. Together with `captureElement` the element captures it, so the gesture survives the pointer leaving the overlay
- `captureElement?: HTMLElement | null` — Element the pointer is captured on, usually the pointer-down target
- `activeElement?: HTMLElement | null` — Element carrying `dragClass` while the gesture runs, often the overlay itself even when the gesture started on a child handle
- `dragClass?: string` — Class toggled on `activeElement` for the duration of the gesture
- `minSize?: number` — Minimum width and height in `'resize'` mode (px, default `40`)
- `onRectChange: (rect: ImageOverlayRect) => void` — Receives a fresh rectangle per update
- `onEnd?: () => void` — Called exactly once when the gesture ends, however it ended
- `registry?: Set<() => void>` — Set the session registers its disposer in for the gesture's lifetime, so a host can end every in-flight gesture on unmount. The entry removes itself once the gesture ends

**`OverlayDragSession`** — Handle returned by `createOverlayDragSession()`:

- `active: boolean` — Whether the gesture is still running (readonly)
- `dispose(): void` — Ends the gesture for good and releases every listener, dropping any update not yet delivered. A session cannot be restarted; idempotent

### Types

**`FontFamily`** -- `string | readonly string[]`. A CSS-ready string (`'"Noto Serif JP", serif'`) or an array of family names, escaped and joined by `normalizeFontFamily()`. Every `fontFamily` option below takes this type.

**`MejiroBrowserOptions`**:

- `fontFamily?: FontFamily` -- Font family used when a layout call omits one
- `fontSize?: number` -- Font size used when a layout call omits one
- `strictFontCheck?: boolean` -- Reject with `font-unavailable` when the font measures like the fallback
- `onFontsLoaded?: () => void` -- Called after the host reports newly loaded fonts and the width cache has been cleared; lay out earlier results again here

**`LayoutOptions`**:

- `text: string`
- `fontFamily?: FontFamily`
- `fontSize?: number`
- `lineWidth: number`
- `kinsoku?: KinsokuMode`
- `enableHanging?: boolean`
- `inlineAnnotations?: readonly InlineAnnotation[]`
- `tokenBoundaries?: Uint32Array | readonly number[]`
- `hints?: TypographyHints`
- `breakCost?: BreakCostOptions`
- `letterSpacing?: number` -- Extra space after every character in em of `fontSize`, from 0 to 0.5 (default `0`). `layout()` and `layoutText()` reject with `RangeError` for a value outside that range or not finite, and with `TypeError` for a non-number

**`ChapterLayoutOptions`**:

- `paragraphs: readonly ParagraphInput[]`
- `fontFamily?: FontFamily`
- `fontSize?: number`
- `lineWidth: number`
- `kinsoku?: KinsokuMode`
- `enableHanging?: boolean`
- `breakCost?: BreakCostOptions`
- `letterSpacing?: number` -- Extra space after every character in em of each paragraph's font size; same range and checks as in `LayoutOptions` (default `0`)

**`LayoutTextOptions`** -- `LayoutOptions` with `fontFamily: FontFamily` and `fontSize: number` required, for `layoutText()`.

**`ParagraphsLayoutResult`**:

- `paragraphs: readonly ParagraphLayoutResult[]`

**`ParagraphLayoutResult`**:

- `breakResult: BreakResult`
- `chars: readonly string[]`

**`ParagraphInput`**:

- `text: string`
- `inlineAnnotations?: readonly InlineAnnotation[]`
- `fontFamily?: FontFamily`
- `fontSize?: number`
- `tokenBoundaries?: Uint32Array | readonly number[]`
- `hints?: TypographyHints`

**`InlineAnnotation`** and its variants `InlineRubyAnnotation`, `InlineEmphasisAnnotation`, `InlineTcyAnnotation`, `InlineEmAnnotation`, `InlineStrongAnnotation`, `InlineLinkAnnotation` and `InlineFootnoteAnnotation` — Re-exported from `@libraz/mejiro`, where the table of variants is.

**`WidthCacheOptions`** — Bounds for `WidthCache`:

- `maxFonts?: number` — Maximum number of cached font specifications
- `maxCodepointsPerFont?: number` — Maximum number of cached codepoints per font specification

Both default to `Infinity`, which switches LRU bookkeeping off entirely rather than merely never evicting — setting a finite value changes the read path as well.

---

## `@libraz/mejiro/epub` — EPUB Parsing and Authoring

| Export | Signature |
|---|---|
| `parseEpub` | `(data: BinaryInput, options?: EpubParseOptions) => Promise<EpubBook>` |
| `parseEditableEpub` | `(data: BinaryInput, options?: EpubParseOptions) => Promise<EditableEpub>` |
| `DEFAULT_EPUB_PARSE_LIMITS` | Default resource limits applied to untrusted archives |
| `assertEpubInputSize` | `(byteLength: number, limits?: Partial<EpubParseLimits>) => void`. Throws `MejiroError` `epub-limit-exceeded` when `byteLength` exceeds the resolved `maxInputBytes`, so a `File` can be rejected by its `size` before its bytes are read |
| `EditableEpub` | Editing session over a parsed EPUB: block-level edits, undo history and export |
| `editableEpubToEpubBook` | `(epub: EditableEpubBook) => EpubBook`. Projects an editable book into the `EpubBook` shape a reader lays out, for live preview: the paragraphs `parseEpub` would read from the exported book, chapters index-aligned with `epub.chapters` |
| `EpubProject` | Class for creating a new EPUB 3 package from manuscript chapters |
| `parseManuscript` | Re-exported from `@libraz/mejiro`. `ManuscriptDialect`, `ParseManuscriptOptions`, `ParsedManuscript` and `ManuscriptChapter` are re-exported with it |
| `manuscriptToEpubBook` | `(chapters: readonly ManuscriptChapter[], options?: ManuscriptToEpubBookOptions) => EpubBook`. Synthesizes an `EpubBook` from manuscript chapters without a ZIP round-trip — designed for live preview. A chapter's `id` does not appear in the result |

`MejiroError`, `MejiroErrorCode`, `MejiroWarning` and `MejiroWarningCode` are re-exported from `@libraz/mejiro`.

`parseEpub` parses an EPUB file into structured chapters with ruby annotations. Both parsers read a `Uint8Array` within its own view (a Node `Buffer` slice included) and neither keep nor modify the input. They throw `MejiroError` with `epub-invalid-archive` when the input is not a readable ZIP archive (an empty or one-byte input included), `epub-invalid-package` when the container, package document or a chapter is malformed or no chapter is readable, `epub-limit-exceeded` when the archive passes one of the limits, and `dom-unavailable` when the host has no DOM implementation. `TypeError` reports an input that is not an `ArrayBuffer` or `Uint8Array`, and `RangeError` a limit that is not a positive integer.

Both parsers need a DOM XML parser: they require global `DOMParser`, `XMLSerializer` and `Node`. Browsers provide them; on Node install a DOM implementation and expose it on `globalThis` before calling in.

`EpubParseOptions` takes `limits` and `signal`. `limits` overrides the archive resource limits applied to untrusted input (`DEFAULT_EPUB_PARSE_LIMITS`): `maxInputBytes` (100 MiB), `maxEntries` (10,000), `maxEntryBytes` (50 MiB), `maxTotalBytes` (200 MiB) and `maxCompressionRatio` (1,000). A key left out or set to `undefined` keeps its default. `signal` cancels the parse: the promise rejects with `signal.reason`, also when the signal is already aborted at the call.

| Export | Signature |
|---|---|
| `extractRubyContent` | `(xhtml: string) => AnnotatedParagraph[]` |

Extracts paragraphs and ruby annotations from an XHTML document string. Throws `MejiroError` `dom-unavailable` when the host has no DOM implementation.

| Export | Signature |
|---|---|
| `cloneEditableEpubBook` | `(epub: EditableEpubBook) => EditableEpubBook` |
| `clampEditableEpubSelection` | `(epub: EditableEpubBook \| null, selection: EditableEpubSelection) => EditableEpubSelection` |

`cloneEditableEpubBook` deep-copies an editable book so preview rendering and export-only transforms never reach the document the editor owns. `clampEditableEpubSelection` confines a `{ chapterIndex, blockId }` selection to the book: the chapter index is truncated and clamped, and a block id the chapter does not hold moves to the chapter's first block (`null` when it has none).

### EditableEpub

**`EditableEpub`** — Editing session over a parsed EPUB, with undo history. Created by `parseEditableEpub()`. Existing blocks are addressed by `(chapterIndex, blockId)`; an index appears only where a block is put. An unknown chapter index or block id, or the id of a block of the wrong kind, throws `RangeError`. An edit that throws changes and records nothing.

- `epub: EditableEpubBook` — The live document model (readonly). Changing it directly bypasses the undo history and the change notifications, so route edits through the session's methods
- `title: string` / `author: string | undefined` — Package metadata (getters)
- `chapters: readonly EditableEpubChapter[]` — Chapters in spine order (getter). The live array, not a copy
- `subscribe(listener: () => void): () => void` — Calls `listener` after every change: each edit, each completed transaction (once), each undo and redo. Returns the function that removes it. A listener that throws does not stop the others; its error is rethrown on a microtask
- `transaction<T>(fn: () => T): T` — Group a sequence of edits into one history entry and one change notification. Nested calls fold into the outermost transaction; a throw inside `fn` rewinds the edits made inside it. `fn` runs synchronously, and a callback returning a promise is rejected by the type
- `undo(): boolean` / `redo(): boolean` — Revert or re-apply one committed change (or transaction). `false` when the corresponding stack is empty
- `history: EditHistoryState` — Snapshot of the undo/redo state (getter)
- `insertParagraph(chapterIndex: number, index: number, paragraph: NewParagraph): EditableParagraphBlock` — Insert at `index` in `chapter.blocks` (clamped; pass `chapter.blocks.length` to append) and return the stored block with its generated `id`. Throws `RangeError` when `headingLevel` is not an integer from 1 to 6, and `TypeError` when a heading has no level, a non-heading has one, or a scene break carries text; annotations outside `text` are dropped
- `updateParagraph(chapterIndex: number, blockId: string, patch: ParagraphPatch): void` — Change text, annotations, heading level or kind. When `text` changes without new `inlineAnnotations`, existing annotations are re-anchored onto the new text: each one either keeps covering exactly the same base characters or is dropped
- `setInlineAnnotations(chapterIndex: number, blockId: string, inlineAnnotations: readonly InlineAnnotation[]): void` — Replace a paragraph's annotations; entries outside the current text are dropped
- `deleteBlock(chapterIndex: number, blockId: string): void` — Remove a paragraph or image block. An image's asset goes with it when no other block references it
- `splitParagraph(chapterIndex: number, blockId: string, charIndex: number): EditableParagraphBlock` — Split at a code point index; the block keeps its id and the text before the split, and the returned new block takes the rest. A fractional index is truncated, an out-of-range one is clamped and a non-finite one throws. Annotations straddling the cut are dropped
- `mergeParagraphs(chapterIndex: number, pair: MergeParagraphsInput): EditableParagraphBlock` — Join `pair.rightId` into `pair.leftId`, which must immediately precede it, and return the merged block
- `moveBlock(chapterIndex: number, blockId: string, toIndex: number): void` — Move a block to a new index in `chapter.blocks` (clamped)
- `addImage(chapterIndex: number, image: AddImageInput): EditableImageBlock` — Add an image asset and an image block referencing it, and return the block; `block.assetKey` names the asset. The bytes of a `data` input are copied
- `removeImageAsset(assetKey: string): void` — Remove an asset together with every image block that references it, as one history entry
- `updateImage(chapterIndex: number, blockId: string, patch: Partial<Omit<EditableImageBlock, 'kind' | 'id' | 'assetKey'>>): void` — Update alt text, caption or placement
- `setImageCaption(chapterIndex: number, blockId: string, caption: string | null): void` — Set the caption, or remove it with `null`
- `export(options?: EditableEpubExportOptions): Promise<Uint8Array>` — Serialize the edited EPUB. The document is captured synchronously on entry, so an edit made while the export is still awaiting asset bytes lands in the next export, never part-way through this one. Rejects with `MejiroError` `epub-unsupported-content` when an edited chapter holds content the block model cannot write back, `asset-fetch-failed` when the default fetch of a URL-only asset fails, and with `signal.reason` when `options.signal` aborts

### EpubProject

**`EpubProject`** — Builds a new EPUB 3 package from manuscript chapters. Its state is read-only from outside; every change goes through a method.

- `constructor(options: EpubProjectOptions)` — Applies the defaults, then registers `chapters` and `cover`, so an invalid cover throws here rather than at export time
- `static fromManuscript(options: EpubProjectOptions): EpubProject` — Named-constructor spelling of `new EpubProject(options)`
- `metadata: Readonly<EpubProjectMetadata>` — Package metadata with defaults applied (`language` falls back to `'ja'`, a blank `identifier` is replaced by a fresh `urn:uuid:` value, `modified` defaults to construction time)
- `chapters: readonly Readonly<ProjectChapter>[]` — Chapters in spine order, each with the manifest id assigned at insert time
- `assets: readonly Readonly<EpubProjectAsset>[]` — Manifest assets in insertion order, with resolved id / href / media type. A cover is always the last entry
- `includeTitlePage: boolean` / `includeTitleInFirstChapter: boolean` / `pageProgressionDirection: 'rtl' | 'ltr' | 'default'` / `dialect: ManuscriptDialect` — Settled from the constructor options
- `stylesheet: string` — CSS written to `OPS/Styles/style.css`
- `updateMetadata(patch: Partial<EpubProjectMetadata>): void` — Merge into the metadata. Fields left out or set to `undefined` keep their value
- `setStylesheet(css: string): void` — Replace the stylesheet
- `addChapter(chapter: ManuscriptChapter): Readonly<ProjectChapter>` — Append to the spine and return the stored chapter. The id is sanitized to an XML-safe manifest id and suffixed on collision, so the stored id may differ from `chapter.id`
- `updateChapter(index: number, patch: Partial<Omit<ManuscriptChapter, 'id'>>): void` — Omitted fields keep their previous value. Inline image assets the new body no longer references are dropped
- `removeChapter(index: number): void` — Remove by index, dropping the inline image assets only that chapter referenced
- `reorderChapters(from: number, to: number): void` — An out-of-range `from` is a no-op and `to` is clamped, because drag-and-drop reorder UIs routinely emit both
- `addImage(chapterIndex: number, image: EpubProjectImageInput): Readonly<EpubProjectAsset>` — Store the image under `OPS/Images/<filename>`, embed a reference to it in the chapter body at `atParagraphIndex` (rendered as a `<figure>` during export), and return the stored asset
- `setCover(cover: CoverInput): Readonly<EpubProjectAsset>` — Register the cover under `OPS/Images/<filename>` (`cover.jpg` by default), replacing any previous one, and return it as stored
- `addAsset(asset: EpubProjectAsset): Readonly<EpubProjectAsset>` — Add a manifest asset and return the stored copy. The href is renamed with a `-2`, `-3`, … suffix on collision, so link the returned `href` rather than the one passed in. Throws `TypeError` when the href is not a clean relative path inside the archive
- `export(options?: EpubExportOptions): Promise<Uint8Array>` — Serialize to an EPUB 3 ZIP: `mimetype` first and uncompressed, then the container, package, nav document, stylesheet, optional title page, one XHTML document per chapter, and every asset. Asset bytes come from `data`, or from `url` through `options.assetResolver` (the runtime `fetch` when no resolver is given). Rejects with `MejiroError` `epub-invalid-package` when the project has no chapters, `asset-fetch-failed` when the default fetch fails, and with `signal.reason` when `options.signal` aborts

Mutators that throw on a bad address — `updateChapter` and `removeChapter` on an unknown index, `addImage` on an unknown chapter or a non-integral `atParagraphIndex` — throw `RangeError`; an image or cover with neither `data` nor `url`, or a `filename` that is not a plain file name, throws `TypeError`.

### Types

**`EpubBook`** (read-only):

- `title: string`
- `author?: string` — Display string of the book's creators
- `chapters: readonly EpubChapter[]`
- `pageProgressionDirection?: 'rtl' | 'ltr' | 'default'`

**`EpubChapter`** (read-only):

- `title?: string`
- `paragraphs: readonly AnnotatedParagraph[]`

**`AnnotatedParagraph`**:

- `text: string`
- `inlineAnnotations: readonly InlineAnnotation[]`
- `headingLevel?: HeadingLevel`

**`ParagraphKind`** — Re-exported from `@libraz/mejiro`.

**`EditableBlock`** — Union of `EditableParagraphBlock` and `EditableImageBlock`, discriminated by `kind`:

- **`EditableParagraphBlock`**: `kind: 'paragraph'`, `id: string`, `text: string`, `inlineAnnotations: readonly InlineAnnotation[]`, `paragraphKind?: Exclude<ParagraphKind, 'figure'>`, `headingLevel?: HeadingLevel` (present exactly when `paragraphKind` is `'heading'`)
- **`EditableImageBlock`**: `kind: 'image'`, `id: string`, `assetKey: string`, `alt?: string`, `caption?: string`, `placement?: 'inline' | 'fullspread'`

**`NewParagraph`** — Input of `insertParagraph()`, a union keyed by `paragraphKind`: body text, a blockquote or preformatted text (`paragraphKind?: 'body' | 'blockquote' | 'pre'`, `text`, `inlineAnnotations?`), a heading (`paragraphKind: 'heading'`, `headingLevel: HeadingLevel`, `text`, `inlineAnnotations?`), or a scene break (`paragraphKind: 'sceneBreak'`, no text). `insertParagraph(0, 0, { text })` inserts a body paragraph.

**`ParagraphPatch`** — Input of `updateParagraph()`. Without `paragraphKind` the kind is kept, and `text`, `inlineAnnotations` and `headingLevel` (headings only) may change. With `paragraphKind`, the fields the new kind needs come along: `'heading'` requires `headingLevel`, and `'sceneBreak'` takes no text.

**`MergeParagraphsInput`** — `{ leftId: string; rightId: string }` for `mergeParagraphs()`: the surviving paragraph and the one immediately after it.

**`EditHistoryState`** — `canUndo: boolean` / `canRedo: boolean` / `depth: number` / `redoDepth: number`, read from `EditableEpub.history`.

**`EditableEpubBook`** — `EpubBook` whose `chapters` are `readonly EditableEpubChapter[]`.

**`EditableEpubChapter`** — Chapter with enough source metadata to be written back:

- `title?: string` — Chapter title, from heading elements or the table of contents
- `href: string` — ZIP path of the source chapter document
- `originalXhtml: string` — Source markup, reused for chapters that were never edited
- `blocks: readonly EditableBlock[]` — The editable content, in document order
- `imageAssets: ReadonlyMap<string, EditableImageAsset>` — Assets keyed by `assetKey`

**`EditableImageAsset`** — Image attached to an editable chapter, looked up by `assetKey` from one or more image blocks (several blocks may share one asset). A union of a bytes variant (`data: Uint8Array`) and a URL variant (`url: string`, fetched at export time through `EpubExportOptions.assetResolver`); both carry `filename: string`, `href?: string` (kept when the image came from the source EPUB) and `mediaType?: string`.

**`AddImageInput`** — Input for `EditableEpub.addImage()`. A union of `AddImageInputBytes` (`data: BinaryInput`, no `url`) and `AddImageInputUrl` (`url: string`, no `data`), both extending **`AddImageInputCommon`**: `filename: string`, `mediaType?: string`, `alt?: string`, `caption?: string`, `placement?: 'inline' | 'fullspread'`, `afterBlockId?: string`.

**`EditableEpubSelection`** — `{ chapterIndex: number; blockId: string | null }`, the block an editor UI currently targets, or `null` when no block is selected.

**`EpubExportOptions`** — Options both export paths honour:

- `onProgress?: (phase: 'serialize' | 'zip', ratio: number) => void` — `ratio` runs from 0 to 1 within each phase and starts again from 0 when the next phase begins. Not called once the export has been aborted
- `signal?: AbortSignal` — Cancels the export; the promise rejects with `signal.reason`
- `assetResolver?: AssetResolver` — Resolves URL-only assets; the runtime `fetch(url, { signal })` when omitted

**`EditableEpubExportOptions`** — `EpubExportOptions` plus `watermark?: string`: the text of a paragraph inserted at the top of every exported chapter. Only the exported copy carries it; the edited document is left as it is, and an empty string inserts nothing.

**`AssetResolver`** — `(request: AssetResolverRequest) => Promise<BinaryInput> | BinaryInput`. Called once per asset that declares a `url` and carries no inline `data`. Throw to abort the export.

**`AssetResolverRequest`**:

- `url: string` — URL declared on the asset
- `href: string` — ZIP path the resolved bytes are written to inside the exported EPUB. The same on both export paths, so one resolver serves both
- `mediaType?: string` — Media type declared on the asset, when it has one
- `signal?: AbortSignal` — The export's `AbortSignal`, when one was passed

**`EpubParseLimits`** — Resource limits applied while opening an untrusted archive: `maxInputBytes`, `maxEntries`, `maxEntryBytes`, `maxTotalBytes`, `maxCompressionRatio` (all required; `DEFAULT_EPUB_PARSE_LIMITS` supplies the values above).

**`EpubParseOptions`** — `limits?: Partial<EpubParseLimits>` / `signal?: AbortSignal`, for both parsers.

**`ManuscriptToEpubBookOptions`** — `dialect?: ManuscriptDialect` / `metadata?: Partial<EpubProjectMetadata>` for `manuscriptToEpubBook()`. `EpubBook.author` joins the `aut` creators with `', '`.

**`EpubProjectOptions`** — Constructor options for `EpubProject`:

- `metadata: EpubProjectMetadata` — Required
- `chapters?: readonly ManuscriptChapter[]` / `cover?: CoverInput` — Registered through `addChapter()` / `setCover()` during construction
- `dialect?: ManuscriptDialect` — Notation dialect chapter bodies are parsed with (default `'mejiro'`)
- `stylesheet?: string` — Replaces the bundled default stylesheet
- `pageProgressionDirection?: 'rtl' | 'ltr' | 'default'` — Default `'rtl'`
- `includeTitlePage?: boolean` — Default `true`
- `includeTitleInFirstChapter?: boolean` — Default `false`

**`ProjectChapter`** — A chapter as stored on a project: `id: string` (resolved and de-duplicated), `title: string`, `body: string`.

**`EpubProjectAsset`** — A binary file packaged alongside the chapters. A union of a bytes variant (`data: BinaryInput`, copied on add) and a URL variant (`url: string`, fetched at export time); both carry:

- `href: string` — ZIP path, relative and inside the archive. It is the literal file name: a `%` is part of the name, not an escape, and the path is percent-encoded when written to the manifest and to `src` attributes
- `id?: string` / `mediaType?: string` — Derived from `href` when omitted
- `properties?: string` — Manifest properties; the cover carries `'cover-image'`

**`CoverInput`** — Input of `setCover()` and `EpubProjectOptions.cover`: `data: BinaryInput` or `url: string` (never both), `mediaType: string`, `filename?: string` (default `'cover.jpg'`, inside `OPS/Images/`).

**`EpubProjectImageInput`** — Input of `EpubProject.addImage()`: `filename: string`, `data: BinaryInput` or `url: string` (never both), `mediaType?: string`, `alt?: string`, `atParagraphIndex: number` (counted in the blank-line separated blocks of the chapter body; values past the end append).

**`EpubProjectMetadata`** includes `title` (required), `subtitle`, `description`, `language`, `identifier`, `publisher`, `rights`, `date`, `modified`, `creators`, `contributors`, `subjects` and `collections`. **`EpubContributor`** is `{ name: string; role?: string; fileAs?: string }` and **`EpubCollection`** is `{ name: string; type?: 'series' | 'set'; index?: number }`.

---

## `@libraz/mejiro/render` — Render Data

| Export | Signature |
|---|---|
| `buildParagraphMeasures` | `(entries: readonly RenderEntry[], options: MeasureOptions) => ParagraphMeasure[]` |

Computes paragraph measures for pagination. A paragraph containing ruby or emphasis budgets at least `1.5` em per line, whatever `lineSpacing` is; `buildLineMetrics` applies the same rule.

| Export | Signature |
|---|---|
| `buildRenderPage` | `(slices: readonly PageSlice[], entries: readonly RenderEntry[]) => RenderPage` |
| `renderEpubStatic` | `(chapter: ChapterSource, options?: RenderEpubStaticOptions) => string` |
| `buildLineMetrics` | `(entries: readonly RenderEntry[], options: MeasureOptions) => LineMetricsResult` |
| `countPageLines` | `(input: CountPageLinesInput) => number` |
| `buildColumnSlots` | `(input: BuildColumnSlotsInput) => ColumnSlot[]` |
| `adjustExclusionSlots` | `(input: AdjustExclusionSlotsInput) => ColumnSlot[]` |
| `getImageXOffset` | `(input: ImageXOffsetInput) => number` |
| `findPhysicalColumn` | `(input: FindPhysicalColumnInput) => number` |
| `paragraphClassName` | `(kind: ParagraphKind \| undefined, headingLevel?: HeadingLevel) => string` |
| `pageNumberFor` | `(pageNumbers: PageNumberDisplay, pageIndex: number) => number \| null` |
| `COMPACT_VIEWPORT_QUERY` | `string` — the media query for a phone-sized viewport, `'(max-width: 600px), (max-height: 480px)'`, where `mejiro-reader.css` gives the page the whole reading surface |

Converts page slices + entries into a renderable page structure. `renderEpubStatic`
returns framework-agnostic HTML for a single chapter, suitable for SSR fallback
markup before the client reader hydrates. Its wrapper carries `mejiro-page--static`, under
which the bundled `mejiro.css` lets paragraphs wrap natively, and annotation offsets index
each paragraph's text as given, normalized to NFC together with it exactly as `MejiroBook`
does.
The metric/slot helpers are low-level utilities for slot-based rendering and image-exclusion layout. `countPageLines` returns how many lines from `startIndex` fit in `pageWidth`. The object inputs are `CountPageLinesInput` (`metrics: readonly LineMetric[]`, `startIndex`, `pageWidth`), `ImageXOffsetInput` (`offsets`, `spreadStartLine`, `column`), `BuildColumnSlotsInput` (`metrics`, `startIndex`, `count`, `columnHeight`), `AdjustExclusionSlotsInput` (`slots`, `metrics`, `startIndex`, `basePitch`, `contentWidth?`) and `FindPhysicalColumnInput` (`offsets`, `spreadStartLine`, `fromRight`, `basePitch`). Pass `contentWidth` to `adjustExclusionSlots`; without it a slot whose column is widened by a heading can overflow the page edge.
`paragraphClassName` builds the `mejiro-paragraph …` class string the bundled stylesheets
expect from a paragraph's `kind` and `headingLevel` — use it instead of assembling the
modifier names by hand.
`pageNumberFor` returns the one-based page number that the running head of the page at zero-based `pageIndex` prints, or `null` when `pageNumbers` (`PageNumberDisplay`: `'both' | 'right' | 'left' | 'none'`) hides it. Even indices are right-hand pages. Paginated and scroll readers share this rule.
`renderEpubStatic` takes a `ChapterSource` — `{ paragraphs: readonly BookParagraph[] }`, re-exported here from `@libraz/mejiro` — so an `EpubChapter` or a hand-built object both satisfy it.

`MejiroError`, `MejiroErrorCode`, `MejiroWarning`, `MejiroWarningCode` and `DEFAULT_LINE_SPACING` are re-exported from `@libraz/mejiro`, and so are the types the functions below take: `MejiroMessages`, `MenuAnchorRect`, `PageProgressionDirection`, `PageTurnEffect` and `TurnDirection`.

### Inline Segment Rendering

| Export | Signature |
|---|---|
| `segmentToInlineNode` | `(segment: RenderSegment) => InlineRenderNode` |
| `buildInlineNodes` | `(chars: readonly string[], annotations: readonly InlineAnnotation[], options?: BuildInlineNodesOptions) => InlineNode[]` |

`segmentToInlineNode` resolves any of the eight `RenderSegment` variants — nested
`children` and unsafe link URLs included — into an `InlineRenderNode` tree
(`{ type: 'text' }` or `{ type: 'element', tag, className?, href?, title?, children }`),
so a third-party renderer reuses mejiro's annotation policy instead of re-deriving it:

```ts
import { segmentToInlineNode } from '@libraz/mejiro/render';
import type { InlineRenderNode } from '@libraz/mejiro/render';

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

`buildInlineNodes` is the layer below (`BuildInlineNodesOptions` is `{ start?, end? }`, the whole paragraph by default): it turns a character range plus its annotations
into the nested `InlineNode` tree that `buildRenderPage()` converts into segments. `InlineNode` keys its variants by `type` like `RenderSegment` does, with `children` always present. Which
annotations survive is decided on the whole paragraph, so a partially overlapping pair is
dropped identically however the paragraph is split into lines.

### Page Turns

| Export | Signature |
|---|---|
| `resolveTurnEffect` | `(effect: PageTurnEffect, options?: ResolveTurnEffectOptions) => PageTurnEffect` |
| `turnDirectionOfDrag` | `(deltaX: number, pageProgressionDirection: PageProgressionDirection) => TurnDirection` |
| `turnProgressOfDrag` | `(input: TurnDragInput) => number` |
| `shouldCommitTurn` | `(input: TurnReleaseInput) => boolean` |
| `turnFrame` | `(input: TurnFrameInput) => TurnFrame` |
| `applyTurnFrame` | `(layer: HTMLElement, frame: TurnFrame \| null) => void` |
| `TURN_COMMIT_PROGRESS` | `0.2` — share of the layer width past which a released drag turns the page |
| `TURN_BOUNDARY_SWIPE_PX` | `40` — travel in pixels that makes a drag at a chapter edge a request to move on |

The framework-free arithmetic of a page turn that follows the finger. `usePageTurn` in both framework packages is built on it, and a host can drive its own turn layer with the same functions.

- `resolveTurnEffect` turns `curl` and `slide` into `none` when `options.reducedMotion` is set; `fade` and `none` pass through.
- `turnDirectionOfDrag` maps a horizontal movement to a direction. It follows the page progression: under `rtl` a rightward drag (`deltaX > 0`) is `'next'`, under `ltr` a leftward one; a zero or non-finite drag is `'next'`.
- `turnProgressOfDrag` divides the travel along the turn by the layer width and clamps it to 0..1; it is 0 when the width is not positive or an input is not finite.
- `shouldCommitTurn` decides a release. A flick — at least `FLING_SPEED` over at least `FLING_MIN_PX` — commits when its velocity points along the turn and cancels otherwise; any other release commits once `turnProgressOfDrag` of its `travel` and `layerWidth` reaches `TURN_COMMIT_PROGRESS`. Non-finite input cancels.
- `turnFrame` computes the offsets of the moving elements at a given progress. With `q` the fold progress (`progress` for `'next'`, `1 − progress` for `'prev'`) and `m = q × pageWidth`, `curl` moves the upper sheet to `m` with its content at `−m`, the flap to `m` with its content at `m − layerWidth`, and the shadow to `m`; `slide` moves the upper sheet and the shadow by `q × layerWidth`. The shade is `4q(1 − q)`, and `ltr` mirrors every offset. The frame carries the input's `direction`. `progress` is clamped to 0..1. A non-positive `pageWidth`, a non-finite input, or an `effect` of `'fade'` or `'none'` gives a frame whose offsets are all zero.
- `applyTurnFrame` writes a frame to a turn layer as inline `transform: translate3d(…)` and the shadow's `opacity`. The layer is the structure `MejiroPageTurn` renders: `.mejiro-turn` holding `.mejiro-turn-destination`, `.mejiro-turn-current`, `.mejiro-turn-flap` (each with an `-inner` child) and `.mejiro-turn-shadow`. The upper sheet is `.mejiro-turn-current` for a frame whose `direction` is `'next'` and `.mejiro-turn-destination` for `'prev'`; the lower sheet never moves. `null` removes the inline styles, and a missing element is skipped.

### Gestures

| Export | Signature |
|---|---|
| `lockAxis` | `(dx: number, dy: number) => GestureAxis \| null` |
| `springOffset` | `(input: SpringInput) => number` |
| `isSpringSettled` | `(input: SpringInput) => boolean` |
| `createVelocityTracker` | `() => VelocityTracker` |
| `createLongPress` | `(onFire: () => void) => LongPress` |
| `AXIS_SLOP_PX` | `8` — distance in CSS pixels a press moves before its axis is decided |
| `HORIZONTAL_BIAS` | `1.2` — a drag is sideways only when it runs this many times farther across than along |
| `FLING_SPEED` | `0.4` — speed in px/ms that makes a release a flick |
| `FLING_MIN_PX` | `24` — shortest travel a flick turns from |
| `SETTLE_OMEGA` | `0.026` — natural frequency in 1/ms of the critically damped settle |
| `SETTLE_REST_PX` | `0.5` — a settle this close to its target is at rest |
| `SETTLE_TIMEOUT_MS` | `1000` — longest a settle runs before it is placed on its target |
| `VELOCITY_WINDOW_MS` | `100` — span of recent samples a speed is measured over |
| `LONG_PRESS_MS` | `500` — hold time that makes a press a long press |

DOM-free gesture parts shared by the page turn.

- `lockAxis` returns `null` while the movement is inside `AXIS_SLOP_PX` or an input is not finite, `'x'` when the movement runs `HORIZONTAL_BIAS` times farther across than along, and `'y'` otherwise.
- `springOffset` is the remaining displacement `elapsedMs` into a critically damped settle that starts `offset` px from its target at `velocity` px/ms. A start toward the target is capped so the motion never crosses it; non-finite input gives 0. `isSpringSettled` is true once the offset is under `SETTLE_REST_PX` and stays there 16 ms later, and for non-finite input.
- `createVelocityTracker` measures speed between the first and last samples of the last `VELOCITY_WINDOW_MS`; fewer than two samples, or no time between them, give 0.
- `createLongPress` calls `onFire` once a press is held for `LONG_PRESS_MS`. Moving `AXIS_SLOP_PX` or more from the start, or to a non-finite position, cancels it, and a press that starts at a non-finite position is never armed, so a drag and a long press never share a press. `menu()` treats a `contextmenu` as the hold, and `takeClick()` reports, once, that the click following a fired press must be swallowed. `dispose()` ends the detector for good.

### Tap Zones

| Export | Signature |
|---|---|
| `resolveTapZones` | `(zones: MejiroTapZones \| undefined, pageProgressionDirection: PageProgressionDirection) => ResolvedTapZones` |
| `tapZoneAt` | `(xRatio: number, zones: ResolvedTapZones) => TapZoneAction` |

`resolveTapZones` applies the defaults to the host's tap zone settings. Each side zone takes `sideRatio` of the page surface (default `0.25`, clamped to 0..`TAP_ZONE_SIDE_RATIO_MAX` (0.5); a non-finite value takes the default). Under `rtl` the left zone turns to the next page and the right zone to the previous one, under `ltr` the reverse; the center toggles the reader chrome. An action outside the four known values becomes `'none'`. `tapZoneAt` returns the action under a horizontal position given from 0 (left edge) to 1 (right edge); a non-finite position is in the center.

### Page Furniture

| Export | Signature |
|---|---|
| `resolvePageFurniture` | `(furniture: MejiroPageFurniture, context: PageFurnitureContext) => ResolvedPageFurniture` |

Turns a declaration of header and footer items into text. Items on one side are joined with an ideographic space (U+3000). An item whose text is empty, a `percent` of `null` or non-finite and an unknown item are skipped; a repeated item is kept. `remainingPageCount` and `percent` are formatted with the `remainingPages` and `progressPercent` messages of `context.messages`, the percentage clamped to 0..100 and rounded to an integer. A non-finite `pageNumber` or `remainingPageCount` skips the item; finite values are rounded down, with `pageNumber` at least 1 and `remainingPageCount` at least 0. An undeclared line resolves to `null`; a declared line with no items resolves to empty sides. The reader draws its default running head for a `null` header and nothing for a `null` footer.

### Menu Placement

| Export | Signature |
|---|---|
| `placeMenu` | `(input: PlaceMenuInput) => MenuPosition` |

Positions a floating menu inside its parent element: 8 px above `input.anchor` when it fits there, otherwise 8 px below, centred on `anchor` horizontally and clamped to the parent's width and height. All three rectangles are in the parent's local coordinates; an infinite parent side is not clamped. `MejiroSelectionMenu` places itself with it.

### CSS

```ts
import '@libraz/mejiro/render/mejiro.css';
import '@libraz/mejiro/render/mejiro-reader.css';
import '@libraz/mejiro/render/mejiro-editor.css';
import '@libraz/mejiro/render/mejiro-print.css';
import '@libraz/mejiro/render/mejiro-fonts.css';
```

The first four are the page, reader chrome, editor chrome and print stylesheets.
`mejiro-fonts.css` is optional: it pulls the demo webfonts from Google Fonts and rebinds
`--mejiro-font-body` / `--mejiro-font-ui` to them — skip it when self-hosting fonts or
avoiding external requests.

### Types

**`RenderEntry`**:

- `chars: readonly string[]`
- `breakPoints: Uint32Array`
- `inlineAnnotations: readonly InlineAnnotation[]`
- `headingLevel?: HeadingLevel` — Heading level; undefined for body text
- `kind?: ParagraphKind` — Structural classification of the source paragraph (default `'body'`)

**`RenderPage`**:

- `paragraphs: readonly RenderParagraph[]`

**`RenderParagraph`** (read-only) — a heading is a paragraph with a `headingLevel` or with `kind: 'heading'`:

- `lines: readonly RenderLine[]`
- `headingLevel?: HeadingLevel`
- `kind?: ParagraphKind` — Structural classification of the source paragraph, mapped to a `mejiro-paragraph--*` class by the page components
- `scale?: number` — Font scale a `ChapterLayout` measured this heading at. The page components set it as `--mejiro-paragraph-scale`, so the drawn size is the measured one. Absent on body paragraphs and on pages built directly with `buildRenderPage()`, where the stylesheet's per-level scale applies

**`RenderLine`**:

- `segments: readonly RenderSegment[]`

**`RenderSegment`** — every variant except `text` also accepts `children?: readonly RenderSegment[]` for nested annotations. `text` is the span's content flattened to a string, and `children` covers the same range with the annotations nested inside it: draw one of the two, never both, or the characters appear twice. `segmentToInlineNode()` makes that choice for you:

- `{ type: 'text'; text: string }`
- `{ type: 'ruby'; text: string; rubyText: string; children? }` — `text` is the base text
- `{ type: 'emphasis'; text: string; style: 'sesame' | 'dot' | 'circle'; children? }`
- `{ type: 'tcy'; text: string; children? }`
- `{ type: 'em'; text: string; children? }`
- `{ type: 'strong'; text: string; children? }`
- `{ type: 'link'; text: string; href: string; title?: string; children? }`
- `{ type: 'footnote-ref'; text: string; noteId: string; children? }`

**`InlineRenderNode`** — output of `segmentToInlineNode()`:

- `{ type: 'text'; text: string }`
- `{ type: 'element'; tag: InlineRenderTag; className?: string; href?: string; title?: string; children: InlineRenderNode[] }`

**`InlineRenderTag`** — `'ruby' | 'rt' | 'span' | 'em' | 'strong' | 'a'`

**`MeasureOptions`**:

- `fontSize: number`
- `lineSpacing?: number` — Line spacing multiplier (default: `DEFAULT_LINE_SPACING`, 1.8)
- `headingScale?: number` (default: 1.4) — A heading without a level takes it as is; levels 1–6 scale their `DEFAULT_HEADING_STYLES` size in proportion to it, unless `headingStyles` sets the level's `scale`
- `paragraphGapEm?: number` (default: 0.4)
- `headingGapEm?: number` — Gap after every heading level `headingStyles` does not override. Unset, each level takes its `DEFAULT_HEADING_STYLES` gap (`1.2` without a level)
- `headingStyles?: Record<number, HeadingStyle>` — Per-level overrides of `scale` / `gapAfterEm` for levels 1–6; a level left out keeps its default. `ChapterLayout` pages carry the measured scale to the page components; when rendering `buildRenderPage()` output yourself with non-default heading sizes, set `--mejiro-paragraph-scale` to the same scale, or measuring and rendering disagree on heading size

**`HeadingStyle`**:

- `scale?: number` / `gapAfterEm?: number`

**`TurnDragInput`** — Input of `turnProgressOfDrag()`. Movement along the turn is positive: +x when `turnDirectionOfDrag(1, pageProgressionDirection)` equals the turn's direction, −x otherwise:

- `travel: number` — Distance in pixels moved along the turn since the drag was recognized; negative against it
- `layerWidth: number` — Width in pixels of the turn layer

**`TurnReleaseInput`** — Input of `shouldCommitTurn()`: a `TurnDragInput` at release, with the same sign, plus the velocity:

- `travel: number` / `layerWidth: number` — As in `TurnDragInput`
- `velocity: number` — Release velocity in px/ms, positive along the turn

**`ResolveTurnEffectOptions`** — Options of `resolveTurnEffect()`:

- `reducedMotion?: boolean` — Whether the reader prefers reduced motion (default `false`)

**`TurnFrameInput`** — Input of `turnFrame()`:

- `effect: PageTurnEffect` — The overlay effect; `'fade'` and `'none'` draw no frame, so their frame is all zeros
- `direction: TurnDirection`
- `pageProgressionDirection: PageProgressionDirection`
- `progress: number` — Drag progress, 0..1
- `pageWidth: number` — Width in pixels of one page
- `layerWidth: number` — Width in pixels of the turn layer: one page, or two for a spread

**`TurnFrame`** — Offsets in pixels of the turn layer's moving elements:

- `direction: TurnDirection` — Direction of the turn, which decides the upper sheet (read-only)
- `sheetOuterX: number` / `sheetInnerX: number` — The upper sheet and its content
- `flapOuterX: number` / `flapInnerX: number` — The curl flap and its content
- `shadowX: number` — The shadow
- `shade: number` — Shadow opacity, 0..1

**`GestureAxis`** — `'x' | 'y'`.

**`SpringInput`** — Input of `springOffset()` and `isSpringSettled()`:

- `offset: number` — Initial distance from the target in CSS pixels
- `velocity: number` — Initial velocity in px/ms, positive in the direction of positive `offset`
- `elapsedMs: number` — Elapsed time in milliseconds; negative values count as 0

**`VelocityTracker`** — Speed of a pointer along one axis, from timed samples of its coordinate:

- `add(at: number, coord: number): void` — Record a sample; a non-finite value is ignored
- `velocity(now: number): number` — Speed in px/ms over the window ending at `now`, positive as the coordinate grows
- `reset(): void` — Drop every sample

**`LongPress`** — Tells a long press from a tap, for one pointer at a time:

- `down(x: number, y: number): void` — Start the hold for a primary press
- `move(x: number, y: number): void` — Cancel the hold once the pointer has moved `AXIS_SLOP_PX` or more
- `end(): void` — End the press; a hold not yet over is dropped
- `menu(): boolean` — Handle a `contextmenu` as the hold; true when it fired now
- `takeClick(): boolean` — True once for the click that follows a fired press
- `dispose(): void` — End the detector for good: afterwards every method does nothing, `menu()` and `takeClick()` return false, and `onFire` is never called. Idempotent

**`TapZoneAction`** — `TurnDirection | 'chrome' | 'none'`: turn forward, turn back, toggle the reader chrome, or nothing.

**`MejiroTapZones`** — Tap zone settings from the host; an absent field takes its default:

- `sideRatio?: number` — Width of each side zone as a fraction of the page surface, clamped to 0..`TAP_ZONE_SIDE_RATIO_MAX` (0.5) (default `0.25`)
- `left?: TapZoneAction` — Default `'next'` under `rtl`, `'prev'` under `ltr`
- `right?: TapZoneAction` — Default `'prev'` under `rtl`, `'next'` under `ltr`
- `center?: TapZoneAction` — Default `'chrome'`

**`ResolvedTapZones`** — `MejiroTapZones` with every default applied:

- `sideRatio: number`
- `left: TapZoneAction`
- `right: TapZoneAction`
- `center: TapZoneAction`

**`PageFurnitureItem`** — `'bookTitle' | 'chapterTitle' | 'pageNumber' | 'remainingPageCount' | 'percent' | 'clock'`.

**`PageFurnitureLine`** — The items of one header or footer line, by physical side. Both pages of a spread draw the same line; it is not mirrored:

- `left?: readonly PageFurnitureItem[]`
- `right?: readonly PageFurnitureItem[]`

**`MejiroPageFurniture`** — The header and footer content of a page. An undefined header keeps the default running head and an undefined footer draws nothing; pass `header: {}` for an empty header:

- `header?: PageFurnitureLine`
- `footer?: PageFurnitureLine`

**`PageFurnitureText`** — The text of one resolved line; a side with no items is empty:

- `left: string`
- `right: string`

**`ResolvedPageFurniture`** — The resolved lines; a line is `null` when it was not declared:

- `header: PageFurnitureText | null` — `null` means the default running head is used
- `footer: PageFurnitureText | null`

**`PageFurnitureContext`** — The values the items are drawn from:

- `bookTitle: string`
- `chapterTitle: string`
- `pageNumber: number` — Page number within the current chapter, one-based; rounded down to at least 1, and a non-finite value skips the item
- `remainingPageCount: number` — Pages remaining in the current chapter; rounded down to at least 0, and a non-finite value skips the item
- `percent: number | null` — Progress through the whole book, 0..100; `null` when it cannot be computed
- `clock: string` — Formatted time of day
- `messages: MejiroMessages` — Catalog whose `remainingPages` and `progressPercent` messages format `remainingPageCount` and `percent`

**`BoxSize`** — The width and height of a box in CSS pixels, for `placeMenu()`:

- `width: number` / `height: number`

**`PlaceMenuInput`** — Input of `placeMenu()`:

- `anchor: MenuAnchorRect` — Rectangle the menu points at, in the parent's local coordinates
- `menu: BoxSize` — Measured size of the menu
- `parent: BoxSize` — Size of the element the menu is positioned in; an infinite side is not clamped

**`MenuPosition`** — Where `placeMenu()` puts the menu:

- `left: number` / `top: number` — Offsets in the parent's local coordinates; a non-finite result on an axis is `0`

---

## `@libraz/mejiro/book` — High-Level API

The recommended entry point for most applications. Orchestrates font loading, layout, pagination, and image exclusion in a simple class-based API.

`MejiroError`, `MejiroErrorCode`, `MejiroWarning`, `MejiroWarningCode`, `DEFAULT_LINE_SPACING`, `BookParagraph`, `ChapterSource`, `HeadingLevel`, `ParagraphKind`, `InlineAnnotation`, `ManuscriptChapter`, `InChapterAnchor`, `ReadingAnchor` and `PagePadding` are re-exported from `@libraz/mejiro`, and `WidthCacheStats` from `@libraz/mejiro/browser`.

### Constants

| Export | Description |
|---|---|
| `DEFAULT_HEADING_STYLES` | Default heading style for levels 1–6 (`{ 1: { scale: 1.6, gapAfterEm: 1.4 }, ... 6: { scale: 1.0, gapAfterEm: 0.6 } }`), matching the per-level sizes and gaps of the bundled stylesheets. Applied when `headingStyles` leaves a level out, with each `scale` proportional to `headingScale`, so a book needs no `headingStyles` to get them |
| `DEFAULT_BOOK_OPTIONS` | Default font, spacing and kinsoku options. Carries no `headingStyles`, so `headingScale` resizes every heading level |
| `DEFAULT_PAGE_GEOMETRY` | Defaults `fitPageSize()` fits pages with: the `aspect` ratio (height / width), `minWidth` / `minHeight` / `maxHeight`, and the container space reserved for the header (`headerOffset`) and spread gutter (`gutterOffset`); lengths in pixels |
| `DEFAULT_PAGE_PADDING` | `Readonly<PagePadding>`, the default page padding in pixels under the `FitPageSizeOptions` keys: `{ paddingX: 52, paddingY: 56, paddingBottom: 40 }` |

### MejiroBook

**`MejiroBook`** — Main orchestrator class:

- `constructor(options: BookOptions)` — Record the typography and, when `options.pageSize` is given, the page geometry. Nothing is measured until the first layout. Throws `TypeError` when `fontFamily` is absent or empty, `fontSize` is absent, `letterSpacing` is given but not a number or `showRuby` is given but not a boolean, and `RangeError` when `fontSize` is not a positive finite number, `letterSpacing` is not finite or lies outside [0, `LETTER_SPACING_MAX_EM`] (0.5), or `pageSize` fails the `setPageSize` checks
- `getOptions(): ResolvedBookOptions` — The options the book is using, every default resolved, construction-time keys included
- `updateOptions(patch: BookOptionsPatch): Promise<void>` — Merge `patch` into the options and propagate the change to live layouts. `lineSpacing` / `kinsoku` / `enableHanging` apply synchronously and the returned promise is already resolved. `fontFamily` / `fontSize` / `headingStyles` / `headingScale` / `letterSpacing` / `showRuby` need re-measurement: the values are staged and become visible to `getOptions()` only after the font has loaded, so every live layout always holds advances measured with the font recorded in its own config. Overlapping calls converge on the last one. A live layout re-breaks on its next read, so one replaced before it is read never re-breaks. With `strictFontCheck`, a staged font that measures as a fallback rejects with `font-unavailable` (or `font-load-failed`) and leaves the previous options in place; without it, a font that fails to load is committed and measured as the host resolves it. A `letterSpacing` that is not a number rejects with `TypeError`, and one that is not finite or lies outside [0, `LETTER_SPACING_MAX_EM`] rejects with `RangeError`; a `showRuby` that is not a boolean rejects with `TypeError`; `null` leaves either unchanged
- `subscribe(listener: () => void): () => void` — Call `listener` whenever the book changes its live layouts: after an `updateOptions` takes effect and after newly loaded fonts re-measure them. Read what changed from the layouts. Returns the function that removes the listener. A listener that throws does not stop the others; its error is rethrown on a microtask
- `setPageSize(size: PageSize): void` — Set the page geometry without measuring anything. Throws `RangeError` when `pageWidth` or `lineWidth` is absent or not a positive finite number, a padding is negative or not finite, or `paddingX` is not below half of `pageWidth`; the previous size is kept
- `fitPageSize(container: HTMLElement, options?: FitPageSizeOptions): PageGeometry` — Measure `container`, save the result as this book's page size, and return it. A container with room for it gets a page of the 1.45 aspect ratio, up to 780 high. One too narrow for that shape keeps the height and narrows the page, so an upright phone is filled instead of letterboxed. The 280×400 minimums give way to a smaller container, where a larger page would be clipped; a container too short for the minimum height gets a wider page of the same area, and one too small to read in keeps the minimum page. Padding not passed in `options` follows the `--mejiro-page-pad-*` custom properties the container inherits from the reader stylesheet, and `fullBleed` follows `--mejiro-page-fit`, so the layout matches what the stylesheet draws; without them they are `DEFAULT_PAGE_PADDING` and `false`. Throws `RangeError` when the container measures zero wide or high (not attached, or `display: none`); nothing is saved
- `layoutChapter(chapter: ChapterSource): Promise<ChapterLayout>` — Lay out a chapter (an `EpubChapter` is one). Rejects with `MejiroError` `page-size-unset` when no page size has been given, and `font-unavailable` / `font-load-failed` as `updateOptions` describes
- `layoutManuscript(options: LayoutManuscriptOptions): Promise<ChapterLayout[]>` — Lay out manuscript chapters directly, skipping the EPUB ZIP round-trip. Returns one layout per chapter, at the chapter's index in `options.chapters`. Each body is split into paragraphs on blank lines, the same way EPUB export splits it, and parsed with `parseManuscript()`. U+3000 indents and U+3000-only scene dividers are kept, and blocks that are inline-image markers are skipped, so paragraph indices match the exported EPUB
- `layoutFromSnapshot(snapshot: ChapterLayoutSnapshot): ChapterLayout` — Restore a layout snapshot without measuring again. The restored layout keeps the snapshot's config and page geometry, and its advances are taken to be measured in this book's font family, which the snapshot does not record. The next `updateOptions` re-measures it when the snapshot's font size or heading scales differ from the book's. Reads the current format and the previous one (version 2). Throws `MejiroError` `snapshot-invalid` on a non-object, an unknown format version or a malformed snapshot: an advance array whose length is not the paragraph's codepoint count, break points that are not strictly increasing inside the paragraph, an annotation span outside it, a missing or non-finite field, text that is not NFC-normalized, a `headingLevel` outside the integers 1 to 6, an unknown `kind`, or malformed `headingStyles` (`scale`, `gapAfterEm`), `breakCost` or `analyzer` in the config. A later font load re-measures the layout but keeps the snapshot's config
- `clearCache(fontSpec?: string): void` — Clear the character width cache, for one CSS font specification or entirely
- `cacheStats(): WidthCacheStats` — Current measurement cache size, for capacity monitoring across long reader sessions
- `dispose(): void` — Release the book's `document.fonts` subscription so the book, its width cache and its layouts can be collected once the host drops them. The book stays usable and subscribes again on its next layout or font change, re-measuring its widths once on that reuse. Idempotent; `useMejiroBook` calls it on unmount

**`LayoutManuscriptOptions`** — `chapters: readonly ManuscriptChapter[]` / `dialect?: ManuscriptDialect` (default `'mejiro'`).

### ChapterLayout

**`ChapterLayout`** — Manages pagination and image exclusion for a laid-out chapter. Exported as a type only: layouts come from `MejiroBook.layoutChapter()`, `layoutManuscript()` and `layoutFromSnapshot()`.

- `pageCount: number` — Page count (getter, triggers lazy computation)
- `hasImages: boolean` — Whether any spread has image exclusions
- `geometry: PageGeometry` — The page geometry the layout breaks and paginates for: the size it was last laid out or resized to (getter)
- `typography: ChapterTypography` — The font family, font size, line spacing and letter spacing the layout was last measured with (getter). `MejiroSpread`, `MejiroScrollView` and `MejiroPageView` default to it and to `geometry`
- `resize(size: Partial<PageGeometry> & Pick<BookOptionsPatch, 'lineSpacing'>): void` — Update geometry; re-breaks lines if `lineWidth` changes. A `PageGeometry` from `fitPageSize()` can be passed as it is. Applied as a unit: a size that fails the `setPageSize` checks throws `RangeError` and leaves the layout untouched
- `setImages(spreadIndex: number, images: readonly BookImage[]): SpreadResult` — Set the image exclusions of a spread, reflow from it, and return that spread. An empty array removes the spread's images. Each call reflows; restoring several spreads at once is what `layoutFromSnapshot()` does
- `clearImages(spreadIndex?: number): void` — Remove the image exclusions of one spread, or of every spread
- `getSpread(spreadIndex: number): SpreadResult` — Get layout data for a two-page spread
- `getPage(pageIndex: number): PageResult` — Get layout data for a single page
- `findText(query: string | RegExp, options?: FindTextOptions): SearchMatch[]` — A string is matched literally after the NFC normalization the layout text takes, so a decomposed `か\u3099` finds `が`; an empty string returns no matches. A `RegExp` is matched with its own flags; its `g` and `y` flags are ignored and its `lastIndex` is neither read nor written. `caseSensitive` applies to a string query only. `maxResults` caps the hits and must be at least `1` (`RangeError` otherwise). A `RegExp` goes through a safety guard that throws `MejiroError` `regex-unsafe` on catastrophic-backtracking shapes and on oversized patterns or text. **Scope is the current `ChapterLayout` only.** To search every chapter of the book in memory, use `searchBook()` below. For cross-book search (e.g. a novel-site search index), keep an external full-text index server-side (Meilisearch / Elasticsearch / pg_trgm / SQLite FTS5) and hand the resolved anchors to `MejiroReaderHandle.goToAnchor()` to navigate to the hit
- `locateAnchor(anchor: InChapterAnchor): AnchorLocation | null` — Resolve an anchor to the spread / page / line containing it; `null` when out of range
- `anchorAt(spreadIndex: number, options?: AnchorAtOptions): InChapterAnchor | null` — Anchor of the first character of a spread page (`options.side`, default `'right'`), for converting a spread index into a reflow-stable position
- `endAnchor(): InChapterAnchor | null` — Anchor just past the chapter's last character, counted in the NFC code points the layout works from; `null` for a chapter with no paragraphs
- `coordOfAnchor(anchor: InChapterAnchor): AnchorRect | null` — Convert a reading anchor to spread/page coordinates
- `anchorAtCoord(spreadIndex: number, point: SpreadPoint): InChapterAnchor | null` — Convert a spread-local point back to an anchor
- `selectionRects(range: AnchorRange): AnchorRect[]` — Build highlight rectangles for a text range
- `snapshot(): ChapterLayoutSnapshot` — Serialize layout data for SSR/build caches

### Reading Time

| Export | Signature |
|---|---|
| `estimateReadingTime` | `(chapter: ChapterSource, options?: ReadingTimeOptions) => number` |
| `formatReadingTime` | `(ms: number, options?: FormatReadingTimeOptions) => string` |

`estimateReadingTime` returns milliseconds. `ReadingTimeOptions` takes `charsPerMinute?: number` (default `600`) and `includeHeadings?: boolean`. `formatReadingTime` renders the duration with the reading-time templates of `FormatReadingTimeOptions.messages` (default `jaMessages`).

### Reading Progress

| Export | Signature |
|---|---|
| `createReadingProgress` | `(chapters: readonly ChapterSource[]) => ReadingProgress` |

Builds a model of the position in the whole book by character count, without laying out any chapter. A paragraph counts its NFC code points, the unit anchors use, and a chapter with no text (an image-only chapter) weighs 1 so that it keeps a position of its own. The model reads the chapters once and does not follow later changes. `MejiroReader` uses it for the page slider and the `percent` page furniture item.

**`ReadingProgress`** — Maps reading positions to a fraction of the book:

- `weight: number` — Denominator of the fractions: NFC code points, with each empty chapter counted as 1 (read-only)
- `fractionAt(anchor: ReadingAnchor): number` — Fraction of the book before `anchor`, 0..1. Out-of-range parts snap to the nearest valid position and fractions are floored; 0 for a book with no chapters
- `anchorAt(fraction: number): ReadingAnchor` — The anchor at `fraction`, clamped to 0..1 (non-finite is 0); 1 is the end of the last paragraph

### Book Search and Excerpts

| Export | Signature |
|---|---|
| `searchBook` | `(chapters: readonly ChapterSource[], query: string, options?: SearchBookOptions) => BookSearchMatch[]` |
| `textOfRange` | `(chapter: ChapterSource, range: AnchorRange) => string` |
| `excerptAt` | `(chapter: ChapterSource, anchor: InChapterAnchor, options?: ExcerptOptions) => string` |
| `orderAnchorRange` | `(range: AnchorRange) => AnchorRange` |

These read the chapter sources and lay nothing out, so they work on chapters that have not been laid out yet. Positions are NFC code point offsets, the unit anchors use.

- `searchBook` finds a plain string in the paragraph text of every chapter (`epub.chapters`, for example). The query is normalized to NFC; an empty query finds nothing. A match never spans two paragraphs, ruby readings are not searched, and matches do not overlap and come in reading order. With `foldWidthAndKana` on (the default), full-width Latin letters and digits match their ASCII forms and katakana matches hiragana; the folding maps one code point to one, so offsets stay those of the text. A hit's `chapterIndex` and `paragraphIndex` / `startIndex` form an anchor that `MejiroReaderHandle.goToAnchor()` or `ChapterLayout.locateAnchor()` accepts. Throws `RangeError` when `maxResults` is below 1 or `contextLength` below 0, or either is `NaN`.
- `textOfRange` returns the text of a range in one chapter. `start` and `end` may come in either order, positions outside the chapter snap to its nearest edge, and paragraphs the range crosses are joined with `\n`.
- `excerptAt` returns up to `options.length` code points starting at `anchor`, and stops at the end of the anchor's paragraph. The reader stores it as a bookmark's `excerpt`. Throws `RangeError` when `length` is below 0 or `NaN`.
- `orderAnchorRange` puts a range in reading order, comparing the paragraph index, then the character index. It returns a new range with `start` and `end` swapped when `start` lies after `end`, and `range` itself otherwise; the input is not modified.

### Speech Segments

| Export | Signature |
|---|---|
| `buildSpeechSegments` | `(chapter: ChapterSource, options?: SpeechSegmentOptions) => SpeechSegment[]` |

Splits a chapter into sentences for speech synthesis, without laying it out. A sentence ends after `。`, `！`, `？`, `!` or `?` (a run of them counts once) together with the closing brackets `」』）〉》` that follow, and at the end of a paragraph. Whitespace around a sentence is left out of its range, and a sentence of whitespace only is dropped. `MejiroReader` speaks these segments one utterance each under `features.readAloud`; `useReadAloud` takes them in `speak`.

**`SpeechSegment`** — One sentence:

- `text: string` — Text to speak; with ruby readings on, a ruby base is replaced by its reading
- `start: InChapterAnchor` — Position of the sentence's first character in the original text
- `end: InChapterAnchor` — Position just after its last character (exclusive)

**`SpeechSegmentOptions`** — Options of `buildSpeechSegments`:

- `from?: InChapterAnchor` — Position to start from; the sentence containing it comes first. Positions outside the chapter snap to the nearest valid one, and one past the last paragraph yields `[]` (default: the start of the chapter)
- `useRubyReading?: boolean` — Speak ruby readings in place of their base text (default: `true`)

### Types

**`BookOptions`** — Configuration for `MejiroBook`. The typography keys in `BookOptionsPatch` can change later through `updateOptions()`; the rest are read once, at construction:

- `fontFamily: FontFamily` — CSS-ready string or array of family names
- `fontSize: number` — Base font size (px)
- `lineSpacing?: number` — Line spacing multiplier (default: `DEFAULT_LINE_SPACING`, 1.8)
- `kinsoku?: KinsokuMode` — Kinsoku mode (default: `'strict'`)
- `enableHanging?: boolean` — Hanging punctuation (default: `true`)
- `headingStyles?: Record<number, HeadingStyle>` — Per-level heading overrides; a level left out keeps its `DEFAULT_HEADING_STYLES` style, scaled by `headingScale`
- `headingScale?: number` — Heading scale (default: 1.4). Levels 1–6 scale their default size in proportion to it unless `headingStyles` sets the level's `scale`; a heading without a level takes it as is
- `letterSpacing?: number` — Extra space after every character, in em of each paragraph's font size, as CSS `letter-spacing` adds it (default: `0`). A tate-chu-yoko group takes it once, and the gap after a line's last character does not count against the line width. Range [0, `LETTER_SPACING_MAX_EM`]: a value outside it or not finite makes the constructor throw `RangeError` and `updateOptions` reject with it, and a non-number makes the constructor throw `TypeError` and `updateOptions` reject with it
- `showRuby?: boolean` — Whether ruby is laid out and drawn (default: `true`). With `false`, ruby takes no part in line breaking, line pitch or render data; the source annotations are kept, so `true` restores them
- `analyzer?: TextAnalyzer` — Morphological analyzer used to derive line breaking hints. Consulted only when `wordAwareBreaking` asks for hints, and once per paragraph at layout time; a re-break (resize, font change, exclusion reflow) replays what the first pass produced. Construction-time
- `wordAwareBreaking?: 'off' | 'clusters' | 'full'` — How far the analyzer's findings reach into line breaking (default: `'off'`). `'clusters'` keeps break positions as the character-class rules would choose them, except where a break would have split a unit it is a typesetting error to split; `'full'` adds per-position penalties, which do move break positions. Construction-time
- `keepWholePos?: readonly string[]` — Parts of speech a break should avoid landing inside, forwarded to `deriveTypographyHints()` as `TypographyHintOptions.keepWholePos` (default: `DEFAULT_KEEP_WHOLE_POS`). Read only under `'full'`, the only stage that emits penalties. Construction-time
- `keepWholePenalty?: number` — Price of a break inside one of `keepWholePos`, forwarded to `deriveTypographyHints()` as `TypographyHintOptions.keepWholePenalty` (default: `4`). Construction-time
- `breakCost?: BreakCostOptions` — Weights for the penalty search. Forwarded to the line breaker, which ignores it unless break penalties are in play. Construction-time
- `strictFontCheck?: boolean` — Reject layout and font changes with `font-unavailable` when the font measures exactly like the host's default (default: `false`). Construction-time
- `pageSize?: PageSize` — Page geometry to lay out for, so no separate `setPageSize()` call is needed. Validated like `setPageSize`. Construction-time
- `onError?: (error: MejiroError) => void` — Receives the failures the book recovers from: an analyzer that throws while a chapter is laid out arrives as `analyzer-failed` with the analyzer's error as `cause`, and the paragraph is laid out on the character-class rules alone. Reported once per book; without it the failure goes to `console.warn`. Construction-time

**`BookOptionsPatch`** — The keys `updateOptions()` can change: `Partial<Pick<BookOptions, 'fontFamily' | 'fontSize' | 'lineSpacing' | 'kinsoku' | 'enableHanging' | 'headingStyles' | 'headingScale' | 'letterSpacing' | 'showRuby'>>`. A construction-time key in a patch is a type error.

**`ResolvedBookOptions`** — What `getOptions()` returns: the `BookOptions` typography and `wordAwareBreaking` with every default resolved, plus `headingStyles`, `analyzer`, `keepWholePos`, `keepWholePenalty` and `breakCost` as given.

**`PageSize`**:

- `pageWidth: number` — Page width (px)
- `lineWidth: number` — Line width / column height (px)
- `paddingX?: number` — Horizontal padding on each side (default: 0)
- `paddingY?: number` — Vertical padding at the top (default: 0)

**`PageGeometry`** — A `PageSize` with every padding resolved and the page's vertical extent, as `fitPageSize()` returns and `ChapterLayout.geometry` reports it. Pass it to `setPageSize()` or `ChapterLayout.resize()` as it is:

- `pageWidth: number` / `lineWidth: number`
- `paddingX: number` / `paddingY: number`
- `pageHeight: number` — Page height, padding included (px)
- `contentHeight: number` — Height of the content box: the page height less its vertical padding (px)

**`FitPageSizeOptions`** — Overrides for `fitPageSize()`: `paddingX?` / `paddingY?` / `paddingBottom?` (default: the drawn `--mejiro-page-pad-*` values, then `DEFAULT_PAGE_PADDING`), `aspect?` (1.45; the shape in a container with room for it), `minWidth?` (280) and `minHeight?` (400; both give way to a smaller container that is still large enough to read in), `maxHeight?` (780), `headerOffset?` (56), `gutterOffset?` (48), `fullBleed?` (the page takes the whole container: no aspect, and no `maxHeight` / `headerOffset` / `gutterOffset` unless given; default: whether the inherited `--mejiro-page-fit` is `full-bleed`, as the reader stylesheet sets it under `COMPACT_VIEWPORT_QUERY` from `@libraz/mejiro/render`, then `false`), `columns?: 1 | 2` (2; `1` derives the page width from the full container width for a single-page reader).

**`ChapterTypography`** — `fontFamily: FontFamily` / `fontSize: number` / `lineSpacing: number` / `letterSpacing: number` (em, in [0, 0.5]), read from `ChapterLayout.typography`.

**`AnchorAtOptions`** — `side?: 'right' | 'left'` (default `'right'`, the first page in reading order), for `anchorAt()`.

**`SpreadPoint`** — `{ x: number; y: number }` in spread-local pixels relative to the right page's content top-left, as `AnchorRect` describes; `x` is negative on the left page.

**`BookImage`**:

- `x: number` / `y: number` — Position relative to right page top-left (px)
- `width: number` / `height: number` — Size (px)
- `margin?: number` — Inline margin (default: base fontSize)

**`SpreadResult`** (read-only):

- `right: PageResult` — Right page (first in vertical-rl reading order)
- `left: PageResult` — Left page
- `pageCount: number` — Page count of the layout

**`PageResult`** (read-only):

- `page: RenderPage` — Paragraph-structured data (for CSS `vertical-rl` rendering)
- `lines: readonly PageLine[]` — Flat line list (for slot-based absolute rendering)
- `slots: readonly ColumnSlot[]` — Per-line position and dimensions
- `hasImages: boolean` — Whether this page has image exclusions

**`PageLine`** (read-only):

- `segments: readonly RenderSegment[]` — Text and inline annotation segments
- `headingLevel?: HeadingLevel` — Heading level (undefined for body)
- `kind?: ParagraphKind` — The line's paragraph kind (`'heading'` for a heading without a kind of its own); slot-mode page components pass it to `paragraphClassName()`
- `fontSize: number` — Computed font size (px, accounts for heading scale)

**`HeadingStyle`** — `scale?: number` / `gapAfterEm?: number`, re-exported from `@libraz/mejiro/render`.

**`AnchorLocation`** — Where an anchor sits in the layout: `spreadIndex: number` / `pageIndex: number` / `lineIndex: number` / `side: 'right' | 'left'`.

**`AnchorRect`** — `spreadIndex: number` / `pageIndex: number` / `side: 'right' | 'left'` / `x: number` / `y: number` / `width: number` / `height: number`, in spread-local pixels relative to the right page's content top-left.

**`AnchorRange`** — `{ start: InChapterAnchor; end: InChapterAnchor }`, in either order; `orderAnchorRange()` puts it in reading order.

**`FindTextOptions`** — `caseSensitive?: boolean` (string queries only, default `false`) / `maxResults?: number` (at least `1`; `Infinity` means no cap).

**`SearchMatch`** — An `AnchorLocation` plus `paragraphIndex: number`, `startIndex: number` / `endIndex: number` (code point offsets, compatible with `InChapterAnchor.charIndex`) and `match: string`.

**`SearchBookOptions`** — Options of `searchBook()`:

- `caseSensitive?: boolean` — Distinguish upper and lower case (default: `false`)
- `foldWidthAndKana?: boolean` — Match full-width Latin letters and digits as ASCII and katakana as hiragana (default: `true`)
- `maxResults?: number` — Cap on the matches returned, rounded down; at least `1`, and `Infinity` means no cap (default: `200`). A whole-book scan can return thousands of hits, so unlike the unlimited `ChapterLayout.findText`, the default is capped
- `contextLength?: number` — Code points of context kept on each side of a match, rounded down; at least `0`, and `Infinity` reaches the paragraph edge (default: `24`)

**`BookSearchMatch`** — One hit of `searchBook()`:

- `chapterIndex: number` — Index of the chapter in the searched list
- `paragraphIndex: number` — Paragraph containing the match
- `startIndex: number` / `endIndex: number` — Code point offsets of the match, compatible with `InChapterAnchor.charIndex`
- `match: string` — The matched text as it appears in the book, before folding
- `before: string` / `after: string` — Up to `contextLength` code points on each side, within the paragraph

**`ExcerptOptions`** — Options of `excerptAt()`:

- `length?: number` — Code points in the whole excerpt, rounded down; at least `0`, and `Infinity` reaches the paragraph end (default: `30`)

**`ReadingTimeOptions`** — `charsPerMinute?: number` / `includeHeadings?: boolean`. **`FormatReadingTimeOptions`** — `messages?: MejiroMessages`.

**`ChapterLayoutSnapshot`** — Serialized layout produced by `ChapterLayout.snapshot()` and consumed by `MejiroBook.layoutFromSnapshot()`: `version: 3`, `config`, `size`, `paragraphs`, `images?`. Its parts are exported so a host can store them:

- **`ChapterLayoutSnapshotConfig`** — Serializable subset of the layout config: `fontSize`, `lineSpacing`, `headingScale`, `kinsoku`, `enableHanging`, `headingStyles?`, `breakCost?`, `analyzer?`, `letterSpacing?`, `showRuby?`. `letterSpacing` and `showRuby` are written only when they differ from `0` and `true`, and read as those defaults when absent; on restore a finite `letterSpacing` is clamped to [0, 0.5], and a non-finite one or a non-boolean `showRuby` rejects the snapshot with `snapshot-invalid`
- **`ParagraphSnapshot`** — Per-paragraph entry: `text`, `advances: readonly number[]`, `breakPoints: readonly number[]`, `inlineAnnotations`, `headingLevel?`, `kind?`, `layoutRubyAnnotations?`, `layoutTcyAnnotations?`, `hintClusterIds?`, `hintBreakPenalties?`
- **`LayoutRubySnapshot`** — `RubyAnnotation` with the typed arrays widened to plain `number[]` so the snapshot survives `JSON.stringify`
- **`SpreadImagesSnapshot`** — `{ spreadIndex: number; images: readonly BookImage[] }`, the image exclusions of one spread

---

## `@libraz/mejiro/image` — Image Helpers

| Export | Signature |
|---|---|
| `prepareImage` | `(file: Blob \| File, options?: PrepareImageOptions) => Promise<PrepareImageResult>` |

Decodes a browser image file, optionally downscales it, re-encodes it, and returns binary data plus dimensions for EPUB embedding. Browser-only: it uses `createImageBitmap`, `OffscreenCanvas` and `HTMLCanvasElement`. Rejects with `MejiroError` `environment-unsupported` when those APIs are missing, `image-decode-failed` (the platform's error as `cause`) when the file cannot be decoded, and `image-encode-failed` when the canvas cannot encode it; `RangeError` for a bound that is not a positive number. `MejiroError`, `MejiroErrorCode`, `MejiroWarning` and `MejiroWarningCode` are re-exported here; `MejiroError` is the one thing this subpath imports from the core.

**`PrepareImageOptions`** — All fields optional, so `prepareImage(file)` is safe:

- `maxBytes?: number` — Target size after re-encoding (default 2 MiB). When the encoded image still exceeds it, JPEG/WebP quality keeps dropping (down to `0.4`) before a warning is emitted
- `maxWidth?: number` / `maxHeight?: number` — Pixel bounds after downscale (default `2048` each)
- `convertTo?: 'auto' | 'webp' | 'jpeg' | 'png'` — Output format (default `'auto'`, which keeps JPEG / PNG / WebP sources, re-encodes GIF as `image/png` with animation flattened, and falls back to `image/jpeg` for anything else). The request is not a guarantee: a platform that cannot encode the requested format silently produces another one
- `quality?: number` — Initial JPEG/WebP quality (default `0.85`)
- `signal?: AbortSignal` — Cancels the work; the promise rejects with `signal.reason`, also when the signal is already aborted at the call

**`PrepareImageResult`**:

- `data: Uint8Array` — Re-encoded payload, ready to drop into an EPUB
- `mediaType: string` — MIME type of `data`, taken from the encoder's output rather than from the requested format
- `width: number` / `height: number` — Decoded pixel size after any downscale
- `warnings: readonly MejiroWarning[]` — `max-bytes-exceeded` when the image could not be brought under `maxBytes`; `data` is then the smallest encoding produced. Downscaling, quality drops and format fallbacks are not warnings: they show in `width`, `height` and `mediaType`

---

## `@libraz/mejiro/analysis` — Morphological Analysis

Supplies a `TextAnalyzer` for `deriveTypographyHints()` and `BookOptions.analyzer`. The subpath is always present, but the analyzer it builds is backed by `@libraz/suzume`, an **optional peer dependency**: install it only if you want analysis-driven line breaking.

```bash
npm install @libraz/suzume
```

Nothing else in the package imports it. Without it, layout runs on the character-class rules alone and every other subpath behaves exactly as before.

| Export | Signature |
|---|---|
| `createSuzumeAnalyzer` | `(options?: SuzumeAnalyzerOptions) => Promise<TextAnalyzer>` |

Creates an analyzer backed by the suzume WebAssembly tokenizer. The module and its dictionaries load here, once, because `TextAnalyzer.analyze()` is synchronous — every asynchronous step has to happen before the analyzer exists. The returned promise **rejects** with `MejiroError` `analyzer-unavailable` when `@libraz/suzume` is not installed or its module fails to load: calling this factory is an explicit request for that analyzer, so a caller that would rather fall back to character-class-only breaking catches the rejection and does so itself. Dispose the analyzer when you are done with it; an adopted `instance` is left alone, because its lifetime belongs to whoever created it.

**`SuzumeAnalyzerOptions`**:

- `instance?: SuzumeInstance` — Pre-created Suzume instance to adopt instead of creating one. Checked at creation: an object without a string `version` or an `analyzeWithNormalizedText` or `destroy` method throws `TypeError`
- `wasmPath?: string` — Override for the WebAssembly binary location, forwarded to the instance factory

| Export | Signature |
|---|---|
| `alignMorphemeOffsets` | `(input: AlignMorphemeOffsetsInput) => Pick<TextAnalysis, 'morphemes' \| 'warnings'> \| null` |

Maps morpheme offsets from an analyzer's normalized text back onto the text the layout engine will break. `AlignMorphemeOffsetsInput` is `{ text, normalizedText, morphemes }`. An analyzer indexes its output against the text its own normalizer produced, and that normalizer can only shorten its input, so the mapping is either the identity — the fast path ordinary prose takes — or a single monotone walk. It succeeds completely or not at all: a partial mapping would move hints onto the wrong characters, so `null` comes back instead. Morphemes whose mapped span falls outside the text or fails to describe its own surface are dropped and reported in `warnings`. Use it when adapting an analyzer of your own to the `TextAnalyzer` interface.

**`SuzumeInstance`** — The part of a suzume instance the analyzer uses: `version: string`, `analyzeWithNormalizedText(text: string): SuzumeAnalysis`, `destroy(): void`. **`SuzumeAnalysis`** — `normalizedText: string` / `morphemes: readonly SuzumeMorpheme[]`. **`SuzumeMorpheme`** — `surface`, `pos`, `extendedPos`, and `start` / `end` as suzume reports them, indexed into `normalizedText`.

The analyzer reports `alignment-failed` and `morphemes-dropped` in `TextAnalysis.warnings`. `analyze()` after `dispose()` throws `MejiroError` `analyzer-disposed`; disposing is terminal, because it releases the WebAssembly instance.

This subpath also re-exports `AnalyzerIdentity`, `MorphemeLike`, `TextAnalysis`, `TextAnalyzer`, `MejiroError`, `MejiroErrorCode`, `MejiroWarning` and `MejiroWarningCode`, so an analyzer implementation does not have to reach into the core subpath for them.

```ts
import { MejiroBook } from '@libraz/mejiro/book';
import { createSuzumeAnalyzer } from '@libraz/mejiro/analysis';

const analyzer = await createSuzumeAnalyzer();
const book = new MejiroBook({
  fontFamily: '"Noto Serif JP"',
  fontSize: 16,
  analyzer,
  wordAwareBreaking: 'clusters',
});
```

---

## `@libraz/mejiro-react` — React Component

```bash
npm install @libraz/mejiro @libraz/mejiro-react react
npm install -D @types/react
```

Peer dependencies: `react >= 18`; TypeScript projects should install `@types/react >= 18` matching their React version.

`MejiroError`, `MejiroErrorCode`, `MejiroWarning`, `MejiroWarningCode`, `MejiroStorage`, `ManuscriptChapter` and `ReadingAnchor` are re-exported from `@libraz/mejiro`, so a React-only host imports them from one place. So are the types the components and hooks take and return: `AnnotationInput`, `AnnotationPatch`, `BookmarkInput`, `BookmarkPatch`, `MenuAnchorRect`, `MejiroReaderPreferences`, `PagePadding`, `PageProgressionDirection`, `PageTurnEffect`, `PaperTexture`, `ReaderSelection`, `ReadingAnchorRange`, `SelectionMenuItem`, `SelectionTrigger` and `TurnDirection` from `@libraz/mejiro`, `AnchorRange`, `BookSearchMatch`, `SpeechSegment` and `SpreadResult` from `@libraz/mejiro/book`, `EpubBook` from `@libraz/mejiro/epub`, and `MejiroPageFurniture`, `MejiroTapZones`, `PageFurnitureItem`, `PageFurnitureLine`, `ResolvedPageFurniture` and `TapZoneAction` from `@libraz/mejiro/render`. Every other core type a public signature uses is re-exported too, as types only: `AddImageInput`, `AnchorRect`, `AssetResolver`, `BinaryInput`, `BookOptions`, `BookOptionsPatch`, `ChapterLayout`, `CoverInput`, `EditableEpub`, `EditableEpubBook`, `EditableEpubExportOptions`, `EditableImageBlock`, `EditableParagraphBlock`, `EditHistoryState`, `EpubChapter`, `EpubParseLimits`, `EpubProject`, `EpubProjectAsset`, `EpubProjectMetadata`, `FitPageSizeOptions`, `FontFamily`, `InChapterAnchor`, `InlineAnnotation`, `ManuscriptDialect`, `MejiroBook` (as a type only), `PageResult`, `ParagraphPatch`, `RenderPage` and `SpreadPoint`. Errors reach `onError` and the hooks' `error` as the `MejiroError` the core threw, not wrapped.

### Components

Every component exports a matching props type; `MejiroSettingsPanel` additionally exports the value types its form edits. The low-level components (`MejiroPage`, `MejiroPageView`, `MejiroSpread`, `MejiroScrollView`, `MejiroSelectionLayer`, …) forward a `ref` to their root element and accept the `div` attributes of `ComponentPropsWithoutRef<'div'>`.

| Component | Props type | Purpose |
|---|---|---|
| `MejiroReader` | `MejiroReaderProps` | Full reader: chrome, navigation, settings, persistence hooks |
| `MejiroEditor` | `MejiroEditorProps` | Block editor over an `EditableEpub`, with an `ExportPolicy` |
| `MejiroManuscriptEditor` | `MejiroManuscriptEditorProps` | Manuscript authoring surface with live preview |
| `MejiroNotationHighlighter` | `MejiroNotationHighlighterProps` | Textarea with notation-token tinting |
| `MejiroShelf` | `MejiroShelfProps` | Multi-volume shelf, pairs with `useLibrary` |
| `MejiroToc` | `MejiroTocProps` | Table of contents |
| `MejiroScrollView` | `MejiroScrollViewProps` | Continuous-scroll page stack |
| `MejiroSelectionLayer` | `MejiroSelectionLayerProps` | Selection / highlight overlay |
| `MejiroPageView` | `MejiroPageViewProps` | Single page from a `PageResult` |
| `MejiroPage` | `MejiroPageProps` | Single page from a `RenderPage` |
| `MejiroSpread` | `MejiroSpreadProps` | Two-page spread; running heads use `PageHeaderData` |
| `MejiroPageTurn` | `MejiroPageTurnProps` | Turn layer around the live spread for `curl` / `slide` turns; pairs with `usePageTurn` |
| `MejiroPageSlider` | `MejiroPageSliderProps` | Reading-position slider over the whole book |
| `MejiroBookmarkList` | `MejiroBookmarkListProps` | Bookmarks in reading order, with jump and remove buttons |
| `MejiroSearchPanel` | `MejiroSearchPanelProps` | Search field, result count and hit list for `searchBook` results |
| `MejiroAnnotationList` | `MejiroAnnotationListProps` | Highlights and notes in reading order, with jump and remove buttons |
| `MejiroSelectionMenu` | `MejiroSelectionMenuProps` | Floating menu of actions and highlight swatches for a selection |
| `MejiroNoteEditor` | `MejiroNoteEditorProps` | Note editor for a highlight |
| `MejiroSettingsPanel` | `MejiroSettingsPanelProps` | Font / size / spacing / kinsoku / ruby form over `EditableSettings` and `FontChoice`, plus page turn, paper and margin groups |
| `MejiroChapterNav` | `MejiroChapterNavProps` | Chapter picker (`chapterIndex` + `onChapterIndexChange`); `MejiroChapterNavVariant` is `'select' \| 'panel'` |
| `MejiroStats` | `MejiroStatsProps` | Layout statistics line (`chapter`, `pageCount`, `elapsedMs`, `charsPerMinute?`, `locale?`) |
| `MejiroPageIndicator` | `MejiroPageIndicatorProps` | "current / total" position: zero-based `index` and `count`, displayed one-based |
| `MejiroDropZone` | `MejiroDropZoneProps` | EPUB drop target / file picker; `onReject(file, reason)` with `reason` `'type'` or `'validation'` |
| `MejiroImagePlaceholder` | `MejiroImagePlaceholderProps` | Draggable, resizable image placeholder (CSS class `mejiro-image-overlay`) |
| `MejiroI18nProvider` | `MejiroI18nProviderProps` | Scopes a message catalog (`locale?`, `messages?`) to its descendants |

`MejiroSpread` also exports `ReaderAnnotation` — `{ id?, note?, chapterIndex, start, end, color? }`, the highlight shape the `annotations` prop takes, where an entry without `id` is drawn but cannot be tapped and `note` is the text the reader's note editor opens with — and `SelectionRect`, an `AnchorRect` with an optional `color`, an optional `id` (the highlight the rectangle belongs to; a tap inside it reaches `onHighlightSelect`) and an optional `live` (the rectangle of the selection in progress, drawn with `data-mejiro-selection="live"`).

### Hooks

| Hook | Options / return types | Other exported types |
|---|---|---|
| `useEpub` | `UseEpubOptions` / `UseEpubReturn` | `FetchEpubOptions` |
| `useEditableEpub` | `UseEditableEpubOptions` / `UseEditableEpubReturn` | `EditableEpubSelection` |
| `useEpubProject` | `UseEpubProjectOptions` / `UseEpubProjectReturn` | — |
| `useLibrary` | `UseLibraryOptions` / `UseLibraryReturn` | `VolumeInfo` |
| `useManuscriptDraft` | `UseManuscriptDraftOptions` / `UseManuscriptDraftReturn` | — |
| `useManuscriptLayout` | `UseManuscriptLayoutOptions` / `UseManuscriptLayoutReturn` | `ChapterLayoutRecomputeOptions` |
| `useAnnotations` | `UseAnnotationsOptions` / `UseAnnotationsReturn` | `Annotation`, `AnnotationsReaderProps` |
| `useBookmarks` | `UseBookmarksOptions` / `UseBookmarksReturn` | `Bookmark`, `BookmarksReaderProps` |
| `useMejiroBook` | `UseMejiroBookOptions` / `UseMejiroBookReturn` | — |
| `useChapterLayout` | `UseChapterLayoutOptions` / `UseChapterLayoutReturn` | `ChapterLayoutRecomputeOptions` |
| `useSpread` | `UseSpreadOptions` / `UseSpreadReturn` | `ResolvedSpreadMode`, `GoToOptions`, `SpreadView` |
| `usePageTurn` | `UsePageTurnOptions` / `UsePageTurnReturn` | `PageTurnState`, `PageTurnHandlers`, `PageTurnLayerProps` |
| `useReadAloud` | `UseReadAloudOptions` / `UseReadAloudReturn` | — |
| `useAutoTurn` | `UseAutoTurnOptions` / `UseAutoTurnReturn` | — |
| `useReadingPosition` | `UseReadingPositionOptions` / `UseReadingPositionReturn` | `ReadingPositionReaderProps` |
| `useReaderSettings` | `UseReaderSettingsOptions` / `UseReaderSettingsReturn` | `ReaderSettings`, `ReaderSettingsReaderProps` |
| `useCompactViewport` | — / `boolean` | — |
| `useI18n` | `UseI18nOptions` | `MejiroLocale`, `MejiroMessages`; `enMessages`, `jaMessages`, `resolveMessages`, `formatMessage` |
| `useImageOverlay` | `UseImageOverlayOptions` / `UseImageOverlayReturn` | `ImageOverlayRect`, `MultiImageItem` |

`resolveMessages` and `formatMessage` are the core functions of the same names. `VolumeInfo` is `{ id, label, author?, cover?, meta? }` and `MultiImageItem` is `{ id, rect }`. `ChapterLayoutRecomputeOptions` is `{ blank?: boolean }`, taken by the `recompute` of both layout hooks. The `debounceMs` of `useAnnotations`, `useBookmarks`, `useReadingPosition`, `useReaderSettings`, `useEpubProject` and `useMejiroBook`, and the `resizeDebounceMs` of `useChapterLayout`, treat a negative or non-finite value as their default.

- `useEpub({ url?, onLoad?, onError?, fetchOptions?, fetchEpub?, limits? })` returns `epub`, `loading`, `error`, `loadBuffer`, `loadFile`, `loadUrl` and `setEpub`. `url` is followed: a new value loads that book. `fetchEpub(url, { signal })` receives a `FetchEpubOptions` whose `signal` aborts when a newer load starts or the component unmounts. `loadFile` rejects a file larger than `limits.maxInputBytes` by its `size`, before reading it. A non-2xx response is reported as `MejiroError` `fetch-failed`.
- `useEditableEpub({ url?, onLoad?, onError?, onExport?, fetchOptions?, fetchEpub?, limits?, assetResolver? })` returns `editor`, `epub`, `previewEpub`, `loading`, `exporting`, `error`, `revision`, `history`, `selection`, `selectedParagraph`, `setSelection`, `loadBuffer`, `loadFile`, `loadUrl`, `updateParagraph`, `setInlineAnnotations`, `addImage`, `undo`, `redo` and `exportEpub(options?)`. The hook subscribes to `editor`, so an edit made on it directly advances `revision` like the hook's own. `previewEpub` is `editableEpubToEpubBook(epub)`, rebuilt on every change. `selection` is `{ chapterIndex, blockId }`; `updateParagraph(patch)` and `setInlineAnnotations` act on the selected paragraph, and `addImage(input)` returns the stored `EditableImageBlock` (`null` before a load). `exportEpub` resolves to a `Uint8Array`; a failure is stored in `error`, passed to `onError` and rejects. `assetResolver` is applied to every `exportEpub` call whose options carry none of their own.
- `useEpubProject({ initialMetadata?, initialChapters?, initialCover?, initialAssets?, assetResolver?, debounceMs?, onPreview?, onExport?, onError?, defaultChapterTitle?, defaultChapterBody? })` returns `metadata`, `chapters`, `selectedChapterIndex`, `currentChapter`, `cover`, `assets`, `previewEpub`, `previewError`, `previewing`, `exporting`, `error`, plus `updateMetadata`, `setChapters`, `setSelectedChapterIndex`, `setCover`, `setAssets`, `addChapter`, `removeChapter(index)`, `updateChapter`, `reorderChapters`, `buildProject` and `exportEpub`. `currentChapter` is the selected chapter (or `null`); `setCover(null)` drops the cover, and both the debounced preview and `exportEpub` reflect cover/asset changes, including ones made earlier in the same tick. The preview resolves URL-only assets through `assetResolver` too, and aborts that work through the request `signal` when a newer edit supersedes it or the component unmounts. A `metadata.identifier` is generated once when none is given, so every preview and export of one project shares it. An export failure is stored in `error`, passed to `onError` and rejects.
- `useManuscriptDraft({ initialChapters?, onAutosave?, autosavePayload?, autosaveDeps?, autosaveDebounceMs?, defaultChapterTitle?, defaultChapterBody? })` returns `chapters`, `selectedChapterIndex`, `setSelectedChapterIndex`, `setChapters`, `updateChapter`, `addChapter`, `removeChapter(index)`, `reorderChapters`, `autosaveError` and `flushAutosave`. The draft starts with one empty chapter unless `initialChapters` is given. `autosaveDeps` lists extra values whose change schedules an autosave; asynchronous persistence belongs in `onAutosave`.
- `useChapterLayout(book, { epub, chapterIndex, surface, enableResize?, resizeDebounceMs?, pageGeometry?, capturePosition?, restorePosition?, onError? })` lays out the selected chapter and lays it out again when the surface resizes; a resize observation reporting the box the current layout was measured with does not re-flow, and a surface that measures zero is not laid out until it reports a size. Returns `{ layout, pageWidth, pageHeight, contentHeight, elapsedMs, error, recompute, pendingRestore }`. A re-layout replays the line-breaking hints the book already derived, so it never re-runs the analyzer. For the reading position across a re-flow, see [Keeping the reading position across a re-flow](./08-react-and-vue.md#keeping-the-reading-position-across-a-re-flow). A failed layout of the current request is stored in `error` and passed to `onError` once, whichever path started it (source change, resize or `recompute`); a superseded layout reports nothing. With `onError`, `recompute` resolves; without it, an awaited `recompute` rejects and the hook's own triggers drop the failure.
- `useManuscriptLayout(book, { chapter, surface, dialect?, enableResize?, resizeDebounceMs?, capturePosition?, restorePosition?, onError? })` lays out a single manuscript chapter directly, with no EPUB ZIP round-trip. Returns the same shape as `useChapterLayout` and reports failures the same way. Designed for live preview surfaces.
- `useMejiroBook(options, hookOptions?)` owns one `MejiroBook` and returns `{ book, options, updateOptions }`. `hookOptions` is `UseMejiroBookOptions`: `{ debounceMs?, onError? }`. A later change to a key `updateOptions` accepts — compared by value, so an object literal recreated every render is fine — is applied to the book; a change to a construction-time key (`strictFontCheck`, `analyzer`, `pageSize`, …) is ignored and the book is not recreated. Give the component a new `key` to start over with a new book. `updateOptions(patch)` updates the `options` snapshot synchronously; once the latest change settles, the snapshot resets to the options the book applied, so a rejected change rolls back. With `onError`, a failed application is reported there and `updateOptions` resolves instead of rejecting.
- `useSpread(layout, { spreadMode?, enableKeyboard?, turnDurationMs?, preservePosition?, onIndexChange? })` navigates a layout. `index` / `count` are the navigation position — pages under `spreadMode: 'single'`, spreads otherwise — and `spreadIndex` / `spreadCount` the layout spread on screen; `pageCount`, `spread`, `firstPage`, `singleSide` and `turning` describe the page shown. `goTo(index, { animate? })` clamps to `0 … count − 1`, throws `RangeError` for a non-integer, is a no-op without a layout, and during a turn replaces that turn's target. `preservePosition: true` opens a replacement layout at the text the old one showed. `indexOfPage(pageIndex)`, `anchorAt(index)`, `next`, `prev` and `refresh` complete the set; `anchorAt` returns `null` for an index that is not an integer. `viewAt(index)` returns the `SpreadView` (`{ spread, singleSide }`) drawn at a navigation index, without moving there — the current index gives the spread on screen — or `null` without a layout or for an index outside `0 … count − 1`; a turn layer draws its destination from it.
- `usePageTurn({ effect, pageProgressionDirection?, pageWidth, canTurn, onTurn, onBoundary?, onTurnStart?, onTurnEnd?, canStartDrag? })` runs a page turn that follows the finger, for a `MejiroPageTurn` layer. Returns `{ turn, layerProps, start, cancel }`; spread `layerProps` (a `PageTurnLayerProps`: the layer's handlers, `effect`, `pageWidth`, the resolved `pageProgressionDirection`, `turn` and a `layerRef` callback that stays the same across renders) on the layer: `<MejiroPageTurn {...pageTurn.layerProps} destination={d} flap={f}>`. `effect` is used as given; pass it through `resolveTurnEffect(effect, { reducedMotion })` from `@libraz/mejiro/render` to honour reduced motion. Under `curl` and `slide` a horizontal drag moves the page, and on release `shouldCommitTurn` decides whether it turns; the page then settles with a spring that keeps the release velocity. A drag toward a direction `canTurn` refuses starts no turn: dragged `TURN_BOUNDARY_SWIPE_PX` or more, it calls `onBoundary` once. `start(direction)` turns one page from a button or key: animated under `curl` and `slide`, at once under `none` and `fade`, and through `onBoundary` when `canTurn` refuses; a turn in flight lands first. `onTurn(direction)` is the host's cue to move its index without animating, `onTurnStart` fires once per turn and `onTurnEnd(direction, committed)` once per landing, cancelled turns included. The callbacks run in order: `onTurnStart`, then `onTurn` as a committed turn lands, then `onTurnEnd` one frame later; under `none` and `fade`, `start` calls all three synchronously. A `start` during a turn in flight first lands that turn synchronously, with its `onTurn` when it was settling toward a commit and its `onTurnEnd`, before the next `onTurnStart`; a drag in flight ends uncommitted. `cancel()` ends the turn in flight at once without committing it: the layer shows the current page again, `turn` becomes `null` and `onTurnEnd(direction, false)` is called. During the frame after `onTurn`, when the turn has already committed, it does nothing and `onTurnEnd(direction, true)` follows as usual. A vertical drag, a drag while `canStartDrag()` returns false and a press on an image overlay are left alone, and the click that ends a drag is swallowed. A change of `effect`, `pageWidth` or `pageProgressionDirection`, and unmount, end the turn in flight at once: with `onTurnEnd(direction, false)` before it lands, and `onTurnEnd(direction, true)` during the frame after `onTurn`.
- `useReadAloud({ lang?, rate?, onSegmentStart?, onEnd?, onError? })` speaks a list of `SpeechSegment`s one utterance per sentence with the Web Speech API. Returns `{ supported, speaking, paused, speak, pause, resume, stop }`. `lang` (default `'ja-JP'`) picks the first voice whose language starts with it, else the default voice; `rate` is clamped to [`READ_ALOUD_RATE_MIN`, `READ_ALOUD_RATE_MAX`] (0.5 to 2; non-finite is 1). `speak(segments)` replaces any speech in progress and calls `onSegmentStart(segment, index)` as each sentence starts and `onEnd()` after the last one (at once for an empty list). `pause()` cancels the sentence in progress and `resume()` speaks it again from its start; `stop()` forgets the position and calls no `onEnd`. Speech pauses when the document becomes hidden, and a sentence whose end is not reported within 30 seconds is skipped. `supported` is `false` until mount and stays `false` without `speechSynthesis`. `onError(error: MejiroError)` receives a failure, and speaking stops: `environment-unsupported` when `speak` runs without speech synthesis, `speech-failed` when an utterance fails, with the event's `error` code as `cause`. Without `onError` the error goes to `console.warn`. Unmount cancels speech.
- `useAutoTurn({ intervalSeconds?, paused?, onTurn })` calls `onTurn` every `intervalSeconds` seconds while `paused` is false. Values above `AUTO_TURN_MAX_SECONDS` (120) count as it; absence, `null`, a non-finite value or one below `AUTO_TURN_MIN_SECONDS` (3) keeps it off. When `paused` clears, the interval starts over. Returns `{ running }`, true while a timer is counting.
- `useImageOverlay(layout, { spreadIndex, defaultWidth?, defaultHeight?, defaultX?, defaultY?, margin?, onReflow? })` manages draggable, resizable image overlays per spread and re-flows the text around them through `ChapterLayout.setImages`. Returns `imagesBySpread`, `currentImages`, `hasOverlays`, `addOverlay(overrides?)`, `removeOverlay(id)`, `updateOverlay(id, rect)`, `clearOverlays(spreadIndex?)`, `onOverlayPointerDown(id, event)` and `onResizePointerDown(id, event)`. `onReflow(spread)` is called with every spread re-flowed after a change; pair it with `useSpread().refresh()`.
- `useAnnotations({ key, storage?, debounceMs?, onAnnotationsChange?, onError? })` persists highlights / bookmarks / comments. Returns `{ annotations, add, remove, update, clear, readerProps }`. `add(input: AnnotationInput)` and `update(id, patch)` take `start` and `end` in either order and store them in reading order; `id` and `createdAt` are filled in when omitted, an empty `id` or a non-finite `createdAt` counts as omitted, positions are rounded down and clamped to 0..`Number.MAX_SAFE_INTEGER` (`NaN` counts as 0) in `add` and `update`, `update` ignores a non-finite `createdAt` (the stored value stays), so a stored entry always parses back, and an existing annotation with the same `id` is replaced. `onAnnotationsChange(next)` fires synchronously after `add` / `remove` / `update` / `clear` (skipped on initial hydration and `key` changes, and on no-ops such as `clear()` on an empty list) — handy for forwarding each mutation to a server. `debounceMs` (default 250) delays the write until that long after the last change; a pending write is flushed on page hide, `key` change and unmount. A storage that throws is reported to `onError` as `storage-read-failed` / `storage-write-failed`, unreadable data as `storage-corrupt` (left in place until the first change); without `onError` the failure goes to `console.warn`. `readerProps` is `AnnotationsReaderProps`, `{ annotations, onAnnotationAdd, onAnnotationUpdate, onAnnotationRemove }`.
- `useBookmarks({ key, storage?, debounceMs?, onBookmarksChange?, onError? })` persists bookmarks the same way. Returns `{ bookmarks, add, remove, update, clear, readerProps }`; `bookmarks` is sorted by position, and `add(input: BookmarkInput)` returns the stored `Bookmark`. `id` and `createdAt` are filled in when omitted, an empty `id` or a non-finite `createdAt` counts as omitted, positions are rounded down and clamped to 0..`Number.MAX_SAFE_INTEGER` (`NaN` counts as 0) in `add` and `update`, `update` ignores a non-finite `createdAt` (the stored value stays), so a stored entry always parses back, and an existing bookmark with the same `id` is replaced. `onBookmarksChange(next)`, `debounceMs` and `onError` behave as in `useAnnotations`. `readerProps` is `BookmarksReaderProps`, `{ bookmarks, onBookmarkAdd, onBookmarkRemove }`; spread it on the reader, `<MejiroReader {...bookmarks.readerProps} />`.
- `useReadingPosition({ key, storage?, debounceMs?, onPositionChange?, onError? })` returns `{ position, save, clear, readerProps }` and fires `onPositionChange(next | null)` right after `save` / `clear`. `save` rounds the three positions down and clamps them to 0..`Number.MAX_SAFE_INTEGER` (`NaN` counts as 0), so the stored position always parses back; `position` and `onPositionChange` report the same snapped value. `debounceMs` and `onError` behave as in `useAnnotations`. `readerProps` is `ReadingPositionReaderProps`, `{ anchor: position, onAnchorChange: save }`.
- `useReaderSettings({ key, storage?, debounceMs?, defaults?, onSettingsChange?, onError? })` persists what the reader changes about itself: the type settings, the appearance preferences and the page margins. Returns `{ settings, update, clear, readerProps }`. Only the keys the reader changed are stored, under the one `key`; every other key follows `defaults` (a `Partial<ReaderSettings>`), which is read on every render and never stored, so a default that changes applies at once wherever the reader kept it. `settings` is `defaults` with the stored settings laid over them, group by group and key by key. `update(patch)` lays the given keys over the stored settings, group by group, and a key whose value is `undefined` is removed so it follows `defaults` again; `clear()` removes everything stored. `onSettingsChange(next)` receives the stored settings, not the effective ones, after `update` / `clear` (not on initial hydration or a `key` change). `readerProps` is `ReaderSettingsReaderProps`, `{ options, onOptionsChange, preferences, onPreferencesChange, pageGeometry, onPageGeometryChange }`: it makes `options`, `preferences` and `pageGeometry` controlled, and each handler stores only the keys that differ from what is in effect. `debounceMs` and `onError` behave as in `useAnnotations`; an unreadable stored value starts the settings empty. The result is stored with `serializeReaderSettings` and read with `parseReaderSettings`.
- `useCompactViewport()` returns whether the viewport matches `COMPACT_VIEWPORT_QUERY`, following changes such as a rotation. It is `false` during server rendering and where `matchMedia` is absent. Use it for a `defaults` value that differs on a phone.
- `useLibrary({ volumes, initialVolumeId?, onVolumeChange? })` returns `{ list, volume, volumeIndex, next, prev, selectVolume(id) }`. It prefers `initialVolumeId` whenever the current `volumes` list contains it, including a list that arrives after mount, until `next` / `prev` / `selectVolume` is called. A list change that drops the current volume falls back to the first entry and calls `onVolumeChange` with it. `MejiroShelf` also works outside `MejiroReader`: `mejiro-reader.css` declares the default palette on a standalone `.mejiro-shelf`.

### MejiroReader types

- **`MejiroReaderProps`** — Discriminated union of the four source modes, so TypeScript rejects passing more than one source at once: `MejiroReaderParsedProps` (`epub: EpubBook | null`), `MejiroReaderUrlProps` (`epubUrl: string`), `MejiroReaderPickerProps` (no source; the reader exposes its drop zone / file picker), and `MejiroReaderManuscriptProps` (`manuscript: readonly ManuscriptChapter[]`, `dialect?: ManuscriptDialect`). Each variant extends **`MejiroReaderCommonProps`**, which carries everything else. A source given by the host (`epub` or `manuscript`) owns the book, so the reader then hides its drop zone and its Open button, even with `features.dropZone`.
- **`MejiroReaderCommonProps.options`** — `Partial<BookOptions>`, the book options; unset fields take `DEFAULT_BOOK_OPTIONS`. Construction-time keys (`strictFontCheck`, `analyzer`, `wordAwareBreaking`, `keepWholePos`, `keepWholePenalty`, `breakCost`, `pageSize`, `onError`) are read once, when the reader mounts. `onOptionsChange?: (options: Partial<BookOptions>) => void` receives the whole next options — `options` with the change laid over it — when the reader changes type settings: from the settings panel, the `update` of the settings slot, or the handle's `updateOptions`. Passing it makes `options` controlled, like `preferences` and `pageGeometry`: the change is only reported, the reader lays out what `options` holds, and `updateOptions` resolves at once. A controlled settings panel reports only the keys it changed.
- **`MejiroReaderCommonProps.features`** — `MejiroReaderFeatures`, the controls and input behaviours the reader turns on, for example `features={{ bookmarks: true, search: true }}`; see the `MejiroReaderFeatures` table under Types. A key left out keeps its default, so a partial object never switches the other controls off.
- **Position props** — `chapterIndex` / `onChapterIndexChange`, `spreadIndex` / `onSpreadIndexChange` and `anchor` / `onAnchorChange`. A value prop alone is the starting position; passing its `on…Change` handler makes the reader controlled for that value, and a given `anchor` is held once any of the three handlers is passed. `spreadIndex` always counts layout spreads, also in single-page mode; see [React & Vue](./08-react-and-vue.md#reading-position-props).
- **`MejiroReaderHandle`** — Imperative handle from `ref`: `goToSpread`, `next`, `prev`, `goToChapter`, `getSpreadPosition(): SpreadPosition`, `goToAnchor(): Promise<void>`, `getAnchor()`, `getVisibleRange(): ReadingAnchorRange | null`, `goBack(): Promise<void>`, `canGoBack(): boolean`, `updateOptions(): Promise<void>`, `subscribe()`. `goToAnchor` is not pushed onto the back stack; `goBack` returns only from the reader's own jumps. `canGoBack()` changes when the reader makes such a jump, on `goBack`, and when the book changes, which clears the stack; re-read it on `spreadIndexChange`. No event fires for a jump or `goBack` that stays on the spread shown, nor for a book change.
- **`MejiroReaderEventMap`** — Listeners for `subscribe`: `spreadIndexChange(event: MejiroReaderSpreadIndexChangeEvent)` (`{ chapterIndex, spreadIndex }`), `turnStart(event: MejiroReaderTurnStartEvent)` (`{ from }`), `turnEnd(event: MejiroReaderTurnEndEvent)` (`{ to }`), `chapterFinished(event: MejiroReaderChapterFinishedEvent)` (`{ chapterIndex }`). An event name is the matching prop name without `on`.
- **`SpreadPosition`** — `{ chapterIndex, spreadIndex, spreadCount, pageCount }` returned by `getSpreadPosition()`.
- **`ReadingAnchorRange`** — `{ chapterIndex: number; start: InChapterAnchor; end: InChapterAnchor }` returned by `getVisibleRange()`.
- **`MejiroReaderSettingsSlot`** — Context for the `renderSettings` render prop: `{ settings: EditableSettings; update; open; toggle; preferences; updatePreferences; pagePadding; updatePagePadding }`. `settings` holds the type settings (font, size, line spacing, letter spacing, ruby, kinsoku, hanging punctuation), `preferences` the page turn, auto turn and paper, and `pagePadding` the page padding in effect. `updatePreferences(patch)` merges the patch into the preferences, and `updatePagePadding(patch)` into the page padding before laying the chapter out again. When the host controls `options`, `preferences` or `pageGeometry`, the merged value is only reported through the change callback.
- **`MejiroTheme`** — `MejiroThemeName` or `{ name, override }` to layer custom CSS variables on a preset. **`MejiroThemeName`** is `'light' | 'dark' | 'sepia' | 'high-contrast' | 'auto'`.
- **`MejiroReaderMode`** — `'paginated' | 'scroll'`. **`MejiroSpreadMode`** — `'double' | 'single' | 'auto'`; the reader resolves `'auto'` and hands `useSpread` / `MejiroSpread` a `ResolvedSpreadMode` (`'single' | 'double'`). **`MejiroReaderFit`** — `'fill' | 'width'`. **`PageNumberDisplay`** — `'both' | 'right' | 'left' | 'none'`. **`MejiroChapterNavMode`** — `'select' | 'panel' | 'both' | 'none'`.

**`MejiroReader` presentation props** -- `theme?: MejiroTheme` (reflected as `data-mejiro-theme` on the reader root, which the bundled CSS reads to swap palettes), `mode?: MejiroReaderMode` (`'paginated'` default / `'scroll'` stacks every page in a vertical scroller), `spreadMode?: MejiroSpreadMode` (`'double'` default / `'single'` / `'auto'`), `fit?: MejiroReaderFit` (`'fill'` default / `'width'`), `immersive?: boolean` (default `false`; on a phone-sized viewport the header and settings panel float over the page and start hidden, and a tap on the spread center shows them; ignored without `features.surfaceTap`), `pageNumbers?: PageNumberDisplay`, `locale?: MejiroLocale` and `messages?: Partial<MejiroMessages>` for UI strings, `title?` / `subtitle?` / `logo?` for the header, which is drawn only when there is a title or a logo, and `renderSettings?: (slot: MejiroReaderSettingsSlot) => ReactNode` to replace the settings panel body with a custom form. A `showXxx` prop adds a visible control; an `enableXxx` prop turns on an input behaviour. The on/off switches of the controls and input behaviours are the keys of `features` (`MejiroReaderFeatures`), not separate props: `settings`, `pageIndicator`, `stats`, `imageOverlayButton`, `dropZone`, `keyboard` (arrow keys and Escape on the focused reader root) and `surfaceTap` here, the rest below. `chapterNavMode` (`'none'` hides the chapter navigation) stays a prop.

**`MejiroReader` reading props** -- `preferences?: MejiroReaderPreferences` (default `{}`; the page turn effect, auto turn interval, paper and ink colors and paper texture; controlled once `onPreferencesChange?: (preferences: MejiroReaderPreferences) => void` is given, and otherwise read once, at mount, as the initial value; edited by the built-in settings panel either way), `tapZones?: MejiroTapZones` (width and actions of the left, right and center tap zones; defaults follow the book's page progression), `pageFurniture?: MejiroPageFurniture` (items drawn in the header and footer margins of each page; a declared header replaces the default running head), `onOptionsChange?: (options: Partial<BookOptions>) => void` (see `options` above), the `features.pageSlider` switch (a reading-position slider in a bar under the pages), the `features.chapterAdvance` switch (a next turn on the last page opens the next chapter at its start, a previous turn on the first page opens the previous chapter at its end) and `onPageGeometryChange?: (pageGeometry: FitPageSizeOptions) => void` (receives `pageGeometry` with the margins edited in the settings panel merged in, and leaves applying them to the host; without it the reader keeps the edits on top of `pageGeometry`). The `curl`, `slide` and `none` effects apply in `mode="paginated"`; under `prefers-reduced-motion: reduce`, `curl` and `slide` turn without motion. The page progression comes from `EpubBook.pageProgressionDirection` through `resolvePageProgressionDirection`, and a swipe follows it: in a right-to-left book a rightward swipe turns forward. Under `curl` and `slide`, `turnEnd` also fires for a cancelled drag, with `to` set to the index that stayed on screen. See [Reader features](./08-react-and-vue.md#reader-features).

**`MejiroReader` navigation and selection props** -- `bookmarks?: readonly Bookmark[]` (default `[]`), `onBookmarkAdd?: (input: BookmarkInput) => void` (receives the position on screen with `excerptAt()` as its `excerpt`; without it the sheet has no add button), `onBookmarkRemove?: (id: string) => void`, `selectionActions?: readonly SelectionMenuItem[]` (default `[]`; host items appended to the menu) with `onSelectionAction?: (id: string, selection: ReaderSelection) => void`, `highlightColors?: readonly string[]` (default `DEFAULT_HIGHLIGHT_COLORS`; an empty array also means the defaults), and `onAnnotationAdd?: (input: AnnotationInput) => void`, `onAnnotationUpdate?: (id: string, patch: AnnotationPatch) => void` and `onAnnotationRemove?: (id: string) => void`, which the selection menu, the highlight menu and the list call. The switches are `features.bookmarks` (a header button opening the bookmark sheet), `features.search` (a header button opening the search sheet, which runs `searchBook` over every chapter), `features.annotationList` (a header button opening the list of the `annotations` that carry an `id`) and `features.selection` (long-press selection and its menu, in `mode="paginated"`). `bookmarks`, `search` and `annotationList` each draw the header without a `title` or `logo`. The sheets share one `aside.mejiro-reader-sheet`, beside the page or over the whole reader on a phone-sized viewport. A jump from the page slider, a bookmark, a search hit, the highlight list or the chapter navigation is remembered on a back stack of up to 20 positions, which `goBack()` pops; page turns, chapter advance and `goToAnchor()` calls are not remembered, and a new book clears the stack. A failed copy from the selection menu reaches `onError` as a `MejiroError`: `environment-unsupported` without the Clipboard API, `clipboard-failed` with the original error as `cause` when the write is refused; without `onError` it is dropped. See [Bookmarks, search and selection](./08-react-and-vue.md#bookmarks-search-and-selection).

**`MejiroReader` reading aids** -- `features.readAloud` adds read-aloud buttons to the bar under the pages: `button.mejiro-reader-aid.mejiro-reader-read-aloud-start` (also resumes after a pause), `…-read-aloud-pause` and `…-read-aloud-stop`. Reading starts at the top of the page on screen, marks the sentence being spoken with `--mejiro-speech-bg`, turns to the page the sentence starts on and continues into the next chapter; it ends after the last chapter, when the next chapter does not open, or when the chapter or book changes some other way. Without `speechSynthesis` the start button is disabled with the `readAloudUnsupported` message as its title. A read-aloud failure reaches `onError` as a `MejiroError` (`environment-unsupported` or `speech-failed`); without `onError` it is dropped. `preferences.autoTurnSeconds` turns pages automatically, crossing into the next chapter whether or not `features.chapterAdvance` is set. It waits while a pointer is pressed on the page, a panel, sheet, menu or note editor is open, the document is hidden, reading aloud is speaking or paused, or the last page of the book is on screen. It switches itself off by setting `autoTurnSeconds` to `null` through the preferences on reaching the last page of the book, or when a chapter advance it asked for did not happen by the next tick. While it runs, `button.mejiro-reader-aid.mejiro-reader-autoturn-stop` stops it. The bar under the pages is drawn for `features.pageSlider`, `features.readAloud`, an active auto turn or a non-empty back stack. `options.letterSpacing` and `options.showRuby` are edited by the settings panel like the other typography fields. The reader does not clamp an `options.letterSpacing` outside [0, 0.5]; `MejiroBook` rejects it with a `RangeError`. See [Typesetting settings and reading aids](./08-react-and-vue.md#typesetting-settings-and-reading-aids).

**`MejiroReader` manuscript source** -- A fourth source mode alongside `epub` / `epubUrl`. Pass `manuscript: ManuscriptChapter[]` plus `dialect?: ManuscriptDialect` and the Reader renders the chapters directly, skipping the EPUB ZIP entirely.

**`MejiroReader` `annotations` prop** -- Pass an array of `ReaderAnnotation` (`{ chapterIndex, start, end, color?, id?, note? }`) and the Reader converts entries on the current chapter into highlight rectangles via `ChapterLayout.selectionRects`, forwarding them to `MejiroSpread`. Typically paired with `useAnnotations`, whose `Annotation` satisfies it. An entry without an `id` is drawn, but a tap on it does nothing and the highlight list leaves it out, because both find a highlight by its `id`.

**`MejiroScrollView`** -- The page stack behind `mode="scroll"`. It draws highlights and image overlays like `MejiroSpread`: `selectionRects` are painted on the page each entry's `pageIndex` addresses, and `images` (the overlays of the spread at `spreadIndex`) each render on the page containing their centre, with `onImagePointerDown`, `onImageResizePointerDown` and `onImageClose` for the handles. A new `images` array is also what makes the view re-read reflowed pages; `useImageOverlay`'s `currentImages` provides one on every change. `onVisiblePageChange(pageIndex, source)` reports the page in view. `pageNumbers?: PageNumberDisplay` (default `'both'`) chooses which pages print their number, by the same rule as `pageNumberFor`.

**`MejiroSpread`** -- Draws a `SpreadResult` as two pages, or one under `spreadMode: 'single'` (`singleSide` picks the page). Given `layout`, it takes the page size and typography from `layout.geometry` / `layout.typography`, letter spacing included; explicit props win. `anchorAtCoord?: (point: SpreadPoint) => InChapterAnchor | null` resolves text selection. `pageProgressionDirection?: PageProgressionDirection` (default `'rtl'`) sets the swipe direction and the default tap zones: `onSwipe(direction: TurnDirection)` receives `'next'` for a rightward swipe under `'rtl'` and for a leftward one under `'ltr'`; a host that wants the opposite reverses the argument. `tapZones?: MejiroTapZones` sets the navigation zones, `rightFurniture?` / `leftFurniture?: ResolvedPageFurniture` the header and footer text of each page (`renderPageHeader` wins over a furniture header), and `interactive={false}` draws a decorative copy with no zones, gestures or selection, hidden from assistive technology and focus. Selection runs while `anchorAtCoord` and `onSelectionChange` are both given. `selectionTrigger?: SelectionTrigger` (default `'press'`) picks how it starts: `'press'` on any press on the text, `'long-press'` from a touch or pen held still for `LONG_PRESS_MS` anywhere `anchorAtCoord` finds text, while a mouse still starts on press. Under `'long-press'` the root gets `.mejiro-reader-spread--selectable`, which takes the pointer events off the zone buttons (they stay reachable by keyboard and assistive technology), and a tap is resolved by its position with `tapZoneAt`. `selection?: AnchorRange | null` draws a `button.mejiro-selection-handle` at each end (`--start` / `--end`) when `layout` is given; dragging one moves only that end. `onSelectionStart()` and `onSelectionEnd(range)` fire once per selection or handle drag, the latter with `null` for an empty range. That range is in drag order, not reading order: after a backward drag, or a handle dragged past the other end, `end` lies before `start`. `onHighlightSelect(id)` replaces the zone action of a tap that lands inside a `selectionRects` entry carrying an `id`.

**`MejiroPageTurn`** -- The turn layer for `curl` and `slide`. Props: `effect` (used as given; resolve it with `resolveTurnEffect` for reduced motion), `turn?` (the turn in flight; default `null`), `pageWidth` (the width of one page), `pageProgressionDirection?` (default `'rtl'`), `layerRef?: (element: HTMLElement | null) => void` (receives the root element), `destination?` (the page the turn lands on, drawn only while a turn is in flight), `flap?` (the face of the turning sheet under `curl`; a plain paper face without it) and `children` (the live spread). `usePageTurn().layerProps` supplies every prop but `destination`, `flap` and `children`: `<MejiroPageTurn {...pageTurn.layerProps} destination={d} flap={f}>`. The root `.mejiro-turn` is always rendered and other `div` attributes, the turn handlers included, go to it, so the live spread is never remounted when the effect changes or a turn starts. A forwarded `ref` receives the same root element as `layerRef`.

**`MejiroPageSlider`** -- A range input over the whole book. Props: `fraction` (0..1; clamped, non-finite reads as 0), `onFractionCommit(fraction)` (called once when the handle is released, not while it moves), `pageProgressionDirection?` (default `'rtl'`, which puts the start at the right edge), `label?: string | ((fraction: number) => string)` (shown beside the handle and used as its value text; a function receives the fraction under the handle, during a drag too; without it nothing is shown and the value text is the percentage, e.g. `'42%'`) and `disabled?` (default `false`). Classes: `.mejiro-reader-page-slider`, `.mejiro-reader-page-slider-input` and `.mejiro-reader-page-slider-label`. Pair it with `createReadingProgress` to convert between anchors and fractions.

**`MejiroBookmarkList`**, **`MejiroSearchPanel`**, **`MejiroAnnotationList`** -- The lists inside the reader's sheets, usable on their own. Each row is a button showing the chapter title from `epub` and an excerpt. `MejiroBookmarkList` takes `bookmarks`, `epub`, `onBookmarkSelect(bookmark)` and `onBookmarkRemove?(id)`; the excerpt is the bookmark's `excerpt`, else `excerptAt()` at its position. `MejiroSearchPanel` takes `query` with `onQueryChange(query)` (not called during IME composition), `matches`, `epub` and `onMatchSelect(match)`; it runs no search itself, and shows each hit as `before`, the `match` in `mark.mejiro-reader-search-hit`, and `after`. `MejiroAnnotationList` takes `annotations`, `epub`, `onAnnotationSelect(annotation)` and `onAnnotationRemove?(id)`, and shows the highlight's color, the first 40 code points of its text and its note. Bookmarks and annotations are listed in reading order, search hits in the order given, and a remove button is drawn only with its handler. The CSS hooks are `.mejiro-reader-list`, `.mejiro-reader-list-item`, `.mejiro-reader-list-main`, `.mejiro-reader-list-chapter`, `.mejiro-reader-list-excerpt`, `.mejiro-reader-list-note`, `.mejiro-reader-list-swatch`, `.mejiro-reader-list-remove`, `.mejiro-reader-list-empty`, `.mejiro-reader-search`, `.mejiro-reader-search-input` and `.mejiro-reader-search-count`. The hit list of `MejiroSearchPanel` is a `ul` named by the `searchTitle` message, like the lists of the other two.

**`MejiroSelectionMenu`** -- A `role="menu"` of `role="menuitem"` buttons. Props: `anchorRect` (a `MenuAnchorRect` in the local coordinates of the menu's parent; the menu positions itself inside that parent with `placeMenu`), `items` (drawn in order, only the first of items sharing an id), `colors?` (highlight swatches, none when absent or empty), `onItemSelect(id)`, `onColorSelect?(color)` and `onDismiss()` (Escape or a press outside). It takes focus on mount and moves it with the arrow keys. Classes: `.mejiro-selection-menu`, `.mejiro-selection-menu-item`, `.mejiro-selection-menu-colors`, `.mejiro-selection-menu-color`.

**`MejiroNoteEditor`** -- A textarea with save and cancel. Props: `note` (read once; remount with a `key` to edit another note), `onNoteSave(note)` (Save or Ctrl/Cmd+Enter), `onCancel()` (Cancel or Escape) and `annotationId?` (the highlight the note belongs to) and `onAnnotationRemove?(id)`, which together add a delete button that reports `annotationId`, the payload of `MejiroAnnotationList` and `MejiroReader`, so `onAnnotationRemove={notes.remove}` works; to clear only the note, save an empty text. A press outside does not close it. Classes: `.mejiro-note-editor`, `.mejiro-note-editor-input`, `.mejiro-note-editor-actions`.

**`MejiroSettingsPanel`** -- The typography form includes letter spacing (0 to 0.5 in steps of 0.02) and a ruby on/off choice. `preferences?` with `onPreferencesChange?(next)` adds the page turn and paper groups (turn effect and auto page turn interval, paper and ink colors with a reset each, paper texture); choosing Off for auto page turn sets `autoTurnSeconds` to `null`, and `pagePadding?` with `onPagePaddingChange?(next)` adds the margin inputs (0–200 px; an empty or non-finite entry is not reported). Each group renders only when its handler is given, and the handler receives the whole next value.

**`MejiroNotationHighlighter`** -- Textarea wrapped with an overlay that tints notation tokens (ruby, emphasis, TCY, em, strong, link, footnote). Props: `{ value, onValueChange, dialect?, wrapperClassName?, wrapperStyle? }` plus textarea attributes, which reach the textarea (a native `onChange` included). Override per-token colors via CSS on `.mejiro-notation-token[data-token="…"]`.

**`MejiroPageView`** -- Recommended lower-level page renderer. Renders a `PageResult` from `ChapterLayout`. Automatically switches between CSS vertical-rl and slot-based rendering.

Props:

- `result: PageResult` -- Required
- `layout?: ChapterLayout` -- Source of the default `fontFamily`, `lineSpacing` and `letterSpacing`
- `fontFamily?: string` -- CSS font family (for slot-based mode)
- `lineSpacing?: number` -- Line spacing multiplier (for slot-based mode)
- `letterSpacing?: number` -- Letter spacing in em, set as `--mejiro-letter-spacing` on the root (omitted when 0)
- `slotMode?: boolean` -- Force slot-based rendering (set when the page has images)
- `className?: string`
- `style?: CSSProperties`

**`MejiroPage`** -- Low-level. Renders a `RenderPage` using CSS `writing-mode: vertical-rl`.

Props:

- `page: RenderPage` -- Required
- `className?: string`
- `style?: CSSProperties`

Paragraph classes come from the shared `paragraphClassName(kind, headingLevel)` helper, so `blockquote` / `sceneBreak` / `pre` / `figure` paragraphs get the same `mejiro-paragraph--*` modifiers the static renderer emits.

### MejiroManuscriptEditor types

- **`ManuscriptAutosaveDraft`** — Autosave payload: `{ title, author, cover: File | null, chapters }`.
- **`ManuscriptPreviewProps`** — The subset of `MejiroReader` props forwarded to the live preview through `previewProps`; the reader's controls are set through its `features` key, as `previewProps={{ features: { stats: true } }}`.
- `chapters` / `onChaptersChange`, `title` / `onTitleChange`, `author` / `onAuthorChange` and `cover` / `onCoverChange` follow the same rule as the reader's position props: the value is the starting value, and the handler makes it controlled.

### MejiroEditor types

- **`ExportPolicy`** — `{ download?, transform?, watermark? }`, applied in order: `watermark` (passed to `EditableEpub.export()`, so only the exported copy carries it) → `transform` (`(bytes: Uint8Array) => Uint8Array | Promise<Uint8Array>`, replaces the bytes) → `download` (skips the browser download when `false`). `showExportButton` shows the export button. `previewProps` passes `ManuscriptPreviewProps` to the preview reader, whose title defaults to the book's.

---

## `@libraz/mejiro-vue` — Vue Component

```bash
npm install @libraz/mejiro @libraz/mejiro-vue vue
```

Peer dependency: `vue >= 3.3`.

The Vue package exports the same names as the React package, with the same shapes; the differences are listed below. `MejiroError`, `MejiroErrorCode`, `MejiroWarning`, `MejiroWarningCode`, `MejiroStorage`, `ManuscriptChapter` and `ReadingAnchor` are re-exported from `@libraz/mejiro`, and `enMessages`, `jaMessages`, `resolveMessages` and `formatMessage` alongside `useI18n`. The types the components and composables take and return are re-exported as in React: `AnnotationInput`, `AnnotationPatch`, `BookmarkInput`, `BookmarkPatch`, `MenuAnchorRect`, `MejiroReaderPreferences`, `PagePadding`, `PageProgressionDirection`, `PageTurnEffect`, `PaperTexture`, `ReaderSelection`, `ReadingAnchorRange`, `SelectionMenuItem`, `SelectionTrigger` and `TurnDirection` from `@libraz/mejiro`, `AnchorRange`, `BookSearchMatch`, `SpeechSegment` and `SpreadResult` from `@libraz/mejiro/book`, `EpubBook` from `@libraz/mejiro/epub`, and `MejiroPageFurniture`, `MejiroTapZones`, `PageFurnitureItem`, `PageFurnitureLine`, `ResolvedPageFurniture` and `TapZoneAction` from `@libraz/mejiro/render`. Every other core type a public signature uses is re-exported too, as types only: `AddImageInput`, `AnchorRect`, `AssetResolver`, `BinaryInput`, `BookOptions`, `BookOptionsPatch`, `ChapterLayout`, `CoverInput`, `EditableEpub`, `EditableEpubBook`, `EditableEpubExportOptions`, `EditableImageBlock`, `EditableParagraphBlock`, `EditHistoryState`, `EpubChapter`, `EpubParseLimits`, `EpubProject`, `EpubProjectAsset`, `EpubProjectMetadata`, `FitPageSizeOptions`, `FontFamily`, `InChapterAnchor`, `InlineAnnotation`, `ManuscriptDialect`, `MejiroBook` (as a type only), `PageResult`, `ParagraphPatch`, `RenderPage` and `SpreadPoint`.

### Components and prop types

Each component exports a props alias declared as `InstanceType<typeof Component>['$props']`, so it always tracks the component's own `props` block — including the `default` values, which is why every field appears optional even when the runtime default is `undefined`.

| Component | Props alias |
|---|---|
| `MejiroReader` | `MejiroReaderProps` |
| `MejiroEditor` | `MejiroEditorProps` |
| `MejiroManuscriptEditor` | `MejiroManuscriptEditorProps` |
| `MejiroNotationHighlighter` | `MejiroNotationHighlighterProps` |
| `MejiroShelf` | `MejiroShelfProps` |
| `MejiroToc` | `MejiroTocProps` |
| `MejiroScrollView` | `MejiroScrollViewProps` |
| `MejiroSelectionLayer` | `MejiroSelectionLayerProps` |
| `MejiroPageView` | `MejiroPageViewProps` |
| `MejiroPage` | `MejiroPageProps` |
| `MejiroSpread` | `MejiroSpreadProps` |
| `MejiroPageTurn` | `MejiroPageTurnProps` |
| `MejiroPageSlider` | `MejiroPageSliderProps` |
| `MejiroBookmarkList` | `MejiroBookmarkListProps` |
| `MejiroSearchPanel` | `MejiroSearchPanelProps` |
| `MejiroAnnotationList` | `MejiroAnnotationListProps` |
| `MejiroSelectionMenu` | `MejiroSelectionMenuProps` |
| `MejiroNoteEditor` | `MejiroNoteEditorProps` |
| `MejiroSettingsPanel` | `MejiroSettingsPanelProps` |
| `MejiroChapterNav` | `MejiroChapterNavProps` |
| `MejiroStats` | `MejiroStatsProps` |
| `MejiroPageIndicator` | `MejiroPageIndicatorProps` |
| `MejiroDropZone` | `MejiroDropZoneProps` |
| `MejiroImagePlaceholder` | `MejiroImagePlaceholderProps` |
| `MejiroI18nProvider` | `MejiroI18nProviderProps` |
| `MejiroManuscriptEditor` (preview passthrough) | `ManuscriptPreviewProps` |

Props and events correspond to React by one rule: a React `onXxxChange` is the Vue `update:xxx` event, so `v-model:xxx` binds it (`v-model:chapter-index`, `v-model:spread-index`, `v-model:anchor`, `v-model:preferences` on `MejiroReader`, `v-model:value` on `MejiroNotationHighlighter`, `v-model:settings`, `v-model:preferences` and `v-model:page-padding` on `MejiroSettingsPanel`, `v-model:chapters` on `MejiroManuscriptEditor`); any other React `onXxx` is the kebab-case event `xxx` (`chapter-select`, `volume-select`, `chapter-finished`, `page-read`, `image-pointer-down`, `fraction-commit`, …), emitted with a typed payload. A component is controlled for a value when the parent listens to its `update:xxx` event. React `className` / `style` are the fallthrough `class` / `style` attributes, React `xxxClassName` is Vue `xxxClass`, `children` is the default slot, and a React node prop is a named slot: `MejiroSpread` `renderPageHeader` / `indicator` are the `pageHeader` / `indicator` slots, `MejiroPageTurn` `destination` / `flap` are the `destination` / `flap` slots, and `MejiroReader` `renderSettings`, `logo` and `fallback` are the `settings`, `logo` and `fallback` slots (put `renderEpubStatic()` output in `fallback` with `v-html`).

The reader's source type names exist in Vue too — `MejiroReaderCommonProps`, `MejiroReaderParsedProps`, `MejiroReaderUrlProps`, `MejiroReaderPickerProps`, `MejiroReaderManuscriptProps` — but `MejiroReaderProps` is a single object type rather than a discriminated union, so the source props are not mutually exclusive at the type level: `epub` wins over `epubUrl`, and `manuscript` cannot be combined with either.

The Vue `MejiroShelf` is not generic: `defineComponent` cannot carry a type parameter into `h()` or `.ts` render functions, so `volumes` is typed `readonly VolumeInfo[]` and the `volume-select` payload is `VolumeInfo<unknown>`. Narrow `meta` in the handler where the React `MejiroShelf<T>` would infer it.

`ReaderAnnotation` and `SelectionRect` are exported as in React. The Vue `MejiroSpread` binds the selection with `v-model:selection` and emits `selection-start`, `selection-end` and `highlight-select` for the React `onSelectionStart`, `onSelectionEnd` and `onHighlightSelect`. `MejiroNotationHighlighter` passes its attributes to the textarea (`inheritAttrs: false`) and takes `wrapperClass` / `wrapperStyle` for the wrapper.

### Composables

The Vue composables take the same arguments and return the same keys as the React hooks, under the same option / return type names: `useEpub`, `useEditableEpub`, `useEpubProject`, `useLibrary`, `useManuscriptDraft`, `useManuscriptLayout`, `useAnnotations`, `useBookmarks`, `useMejiroBook`, `useChapterLayout`, `useSpread`, `usePageTurn`, `useReadAloud`, `useAutoTurn`, `useReadingPosition`, `useReaderSettings`, `useCompactViewport`, `useI18n` and `useImageOverlay`, with `UseEpubOptions` / `UseEpubReturn`, `FetchEpubOptions`, `UseEditableEpubOptions` / `UseEditableEpubReturn`, `EditableEpubSelection`, `UseEpubProjectOptions` / `UseEpubProjectReturn`, `UseLibraryOptions` / `UseLibraryReturn`, `VolumeInfo`, `UseManuscriptDraftOptions` / `UseManuscriptDraftReturn`, `UseManuscriptLayoutOptions` / `UseManuscriptLayoutReturn`, `ChapterLayoutRecomputeOptions`, `UseAnnotationsOptions` / `UseAnnotationsReturn`, `Annotation`, `UseBookmarksOptions` / `UseBookmarksReturn`, `Bookmark`, `UseMejiroBookOptions` / `UseMejiroBookReturn`, `UseChapterLayoutOptions` / `UseChapterLayoutReturn`, `UseSpreadOptions` / `UseSpreadReturn`, `ResolvedSpreadMode`, `GoToOptions`, `SpreadView`, `UsePageTurnOptions` / `UsePageTurnReturn`, `PageTurnState`, `PageTurnHandlers`, `PageTurnLayerProps`, `UseReadAloudOptions` / `UseReadAloudReturn`, `UseAutoTurnOptions` / `UseAutoTurnReturn`, `UseReadingPositionOptions` / `UseReadingPositionReturn`, `UseReaderSettingsOptions` / `UseReaderSettingsReturn`, `ReaderSettings`, `AnnotationsReaderProps`, `BookmarksReaderProps`, `ReadingPositionReaderProps`, `ReaderSettingsReaderProps`, `UseI18nOptions`, `MejiroLocale`, `MejiroMessages`, `UseImageOverlayOptions` / `UseImageOverlayReturn`, `ImageOverlayRect` and `MultiImageItem`.

Reactive inputs take `MaybeRefOrGetter<T>` — a plain value, a `Ref` or a getter — and are read with `toValue()`, so a change is followed. State a composable manages is returned as a readonly `Ref` / `ComputedRef`; `pendingRestore` is a writable `Ref<InChapterAnchor | null>`. `useMejiroBook(options, hookOptions?)` takes `MaybeRefOrGetter<BookOptions>` and applies changes to its runtime keys through `updateOptions`, ignoring construction-time keys as in React. `useLibrary` re-resolves the current volume on an in-place mutation of a reactive `volumes` array as well as on reassignment. `usePageTurn` returns `turn` as a readonly ref and `layerProps` as a `Readonly<Ref<PageTurnLayerProps>>`, bound with `v-bind`, not `v-on`: `<MejiroPageTurn v-bind="pageTurn.layerProps.value">`, or `v-bind="layerProps"` after destructuring in `<script setup>`. Its `PageTurnHandlers` are spelled the way `h()` and `v-bind` read them — `onPointerdown`, `onPointermove`, `onPointerup`, `onPointercancel`, `onLostpointercapture` and `onClickCapture` — and fall through to the layer's root. `useReadAloud` takes `lang` and `rate`, and `useAutoTurn` takes `intervalSeconds` and `paused`, as `MaybeRefOrGetter`; `supported`, `speaking`, `paused` and `running` come back as readonly refs. `useReaderSettings` takes `key` and `defaults` as `MaybeRefOrGetter` too (a ref or getter `key` re-hydrates; `defaults` is read reactively), returns `settings` as a readonly ref, and `useCompactViewport()` returns `Readonly<Ref<boolean>>`.

The `readerProps` of `useBookmarks`, `useAnnotations`, `useReadingPosition` and `useReaderSettings` are `Readonly<Ref<…>>` objects of props and event listeners, bound with `v-bind="bookmarks.readerProps.value"` (after destructuring in `<script setup>`, `v-bind="readerProps"`). Their keys are the reader's own: `bookmarks` / `onBookmarkAdd` / `onBookmarkRemove`, `annotations` / `onAnnotationAdd` / `onAnnotationUpdate` / `onAnnotationRemove`, `anchor` / `'onUpdate:anchor'`, and `options` / `'onUpdate:options'`, `preferences` / `'onUpdate:preferences'`, `pageGeometry` / `'onUpdate:pageGeometry'`. Binding them makes the reader controlled for those values, as listening to the events does.

`MejiroBook`, `ChapterLayout`, `EditableEpub` and `EpubProject` keep internal state keyed on the raw instance. The Vue binding accepts them inside reactive state — a `reactive()` object, a deep `ref()`, a component prop — and unwraps them before calling the core, and the instances its composables create (`useMejiroBook`'s book, the layouts of `useChapterLayout` / `useManuscriptLayout`, `useEditableEpub`'s editor, `useEpubProject`'s `buildProject()` result) are `markRaw`ed. A host that calls a core API directly with an instance it holds in reactive state — a method on it, or a function taking it — goes through `toRaw(instance)`.

### `MejiroReader`

The props are the React `MejiroReaderCommonProps` and source props, declared as Vue props: `theme`, `mode`, `spreadMode`, `fit`, `pageNumbers`, `chapterNavMode`, `locale`, `messages`, `title`, `subtitle`, `features`, `immersive`, `fetchOptions`, `fetchEpub`, `limits`, `annotations`, `options`, `pageGeometry`, `fonts`, `preferences`, `tapZones`, `pageFurniture`, `bookmarks`, `selectionActions`, `highlightColors`, and the position props `chapterIndex`, `spreadIndex` and `anchor` with their `v-model` events. Non-finite position values read as `0` and fractions are truncated, silently, as in React. `features` is one object prop with the keys of `MejiroReaderFeatures`, written `:features="{ bookmarks: true, search: true }"`; a key left out keeps its default.

Slots: `settings` (receives the `MejiroReaderSettingsSlot` context), `header`, `logo`, `dropZone` (receives the `MejiroReaderDropZoneSlot` context), `fallback` and `loading`. The slots that receive a context are typed, so a template sees the shape of what it is given: `settings` (`MejiroReaderSettingsSlot`), `pageHeader` on `MejiroSpread` (`MejiroSpreadPageHeaderSlot`) and `dropZone` (`MejiroReaderDropZoneSlot`). The `MejiroPageTurn` slots take no context.

Events: `load`, `error`, `update:chapterIndex`, `update:spreadIndex`, `update:anchor`, `update:options` (`v-model:options`; the React `onOptionsChange`, so listening makes `options` controlled), `update:preferences` (`v-model:preferences`; listening makes `preferences` controlled), `update:pageGeometry` (the React `onPageGeometryChange`), `page-read`, `chapter-finished`, `bookmark-add`, `bookmark-remove`, `selection-action`, `annotation-add`, `annotation-update` and `annotation-remove`. A control that React draws only when its callback prop is given — the add and remove buttons of the bookmark sheet, the remove buttons of the highlight list, the highlight and note items of the selection menu, the items of the highlight menu — is drawn in Vue while the matching event is listened to. `MejiroReaderEventMap` describes the payloads of the imperative `MejiroReaderHandle.subscribe()`, with the event types `MejiroReaderSpreadIndexChangeEvent`, `MejiroReaderTurnStartEvent`, `MejiroReaderTurnEndEvent` and `MejiroReaderChapterFinishedEvent`. `MejiroReaderHandle` exposes the same methods as in React (`goToSpread`, `next`, `prev`, `goToChapter`, `getSpreadPosition(): SpreadPosition`, `goToAnchor`, `getAnchor`, `getVisibleRange(): ReadingAnchorRange | null`, `goBack`, `canGoBack`, `updateOptions`, `subscribe`). The theme, mode and chapter-navigation types are the same: `MejiroTheme`, `MejiroThemeName`, `MejiroReaderMode`, `MejiroSpreadMode`, `MejiroReaderFit`, `PageNumberDisplay`, `MejiroChapterNavMode`, `MejiroReaderSettingsSlot`, `MejiroSpreadPageHeaderSlot`, `MejiroReaderDropZoneSlot`.

The Vue `MejiroScrollView` takes the same `selectionRects`, `spreadIndex` and `images` props as React, and emits `update:visiblePage`, `image-pointer-down`, `image-resize-pointer-down` and `image-close` where React takes callback props.

The Vue `MejiroPageTurn` takes `effect`, `turn`, `pageWidth`, `pageProgressionDirection` and `layerRef` (a function, as in React) as props and renders the live spread in its default slot, the destination in the `destination` slot and the curl face in the `flap` slot. The Vue `MejiroPageSlider` takes the React props, `label` as a string or a function, except `onFractionCommit`, which is the `fraction-commit` event. The list, menu and note editor components emit their React callbacks as events: `bookmark-select` and `bookmark-remove` (`MejiroBookmarkList`), `update:query` and `match-select` (`MejiroSearchPanel`, so `v-model:query` binds the field), `annotation-select` and `annotation-remove` (`MejiroAnnotationList`), `item-select`, `color-select` and `dismiss` (`MejiroSelectionMenu`), and `note-save`, `cancel` and `annotation-remove` (`MejiroNoteEditor`). A remove button is drawn while the component's remove event is listened to. The Vue `MejiroSettingsPanel` shows the page turn and paper groups while `update:preferences` is listened to, and the margin inputs while `update:pagePadding` is.

### `MejiroManuscriptEditor` and `MejiroEditor`

`ManuscriptAutosaveDraft`, `ManuscriptPreviewProps` and `ExportPolicy` have the same shapes as in the React package. `MejiroManuscriptEditor` binds `v-model:title`, `v-model:author`, `v-model:cover` and `v-model:chapters`, and its `settings` slot receives the typed `MejiroReaderSettingsSlot` context.

### Supporting types

The Vue barrel exports these alongside the components, with the same shapes as their React counterparts, so a Vue-only host never has to import from the React package:

- `MejiroChapterNavVariant` — `'select' | 'panel'`, the layout `MejiroChapterNav` renders in
- `EditableSettings` and `FontChoice` — the value and option types `MejiroSettingsPanel` edits
- `PageHeaderData` — `{ title?, pageNumber? }` for the running heads `MejiroSpread` draws
- `SpreadPosition` — `{ chapterIndex, spreadIndex, spreadCount, pageCount }` from `MejiroReaderHandle.getSpreadPosition()`
- `ImageOverlayRect` — the core overlay rectangle, re-exported so `useImageOverlay` callers get it from one place

**`MejiroPageView`** -- Recommended lower-level page renderer. Renders a `PageResult` from `ChapterLayout`. Automatically switches between CSS vertical-rl and slot-based rendering.

Props:

- `result: PageResult` -- Required
- `layout?: ChapterLayout` -- Source of the default `fontFamily`, `lineSpacing` and `letterSpacing`
- `fontFamily?: string` -- CSS font family (for slot-based mode)
- `lineSpacing?: number` -- Line spacing multiplier (for slot-based mode)
- `letterSpacing?: number` -- Letter spacing in em, set as `--mejiro-letter-spacing` on the root (omitted when 0)
- `slotMode?: boolean` -- Force slot-based rendering (set when the page has images)

**`useImageOverlay(layout, options)`** -- Composable for draggable, resizable image overlays with automatic text reflow. `layout` is a `MaybeRefOrGetter<ChapterLayout | null>` and `options.spreadIndex` a `MaybeRefOrGetter<number>`; the other options are read once. Returns the same keys as the React hook, with `imagesBySpread`, `currentImages` and `hasOverlays` as refs.

**`MejiroPage`** -- Low-level. Renders a `RenderPage` using CSS `writing-mode: vertical-rl`.

Props:

- `page: RenderPage` -- Required

Paragraph classes come from the same shared `paragraphClassName(kind, headingLevel)` helper the React component uses, so `blockquote` / `sceneBreak` / `pre` / `figure` paragraphs get identical `mejiro-paragraph--*` modifiers in both frameworks and in `renderEpubStatic` output.

---

[Back to documentation index](./README.md)
