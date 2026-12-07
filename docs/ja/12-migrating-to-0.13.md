# 0.13 への移行

0.13 は [React と Vue](08-react-and-vue.md) にあるリーダー機能を追加し、同じリリースで、`@libraz/mejiro` に残っていた位置引数のシグネチャを、ほかの API と同じ入力オブジェクトの形に移しました（[API の規約](02-core-concepts.md#6-api-の規約)）。互換用の別名はありません。0.12 向けのコードは、変わった関数を呼ぶ箇所で型検査に失敗します。3 つのパッケージは同じバージョンでインストールしてください。

表は各変更を 0.12 → 0.13 の組で示します。名前はそのままで動作が変わったものは [挙動の変更](#挙動の変更) にまとめています。保存した読書位置・注釈・レイアウトのスナップショットの形式は変わらず、0.12 が書いたデータはそのまま読めます。

## `@libraz/mejiro`

| 0.12 | 0.13 |
|---|---|
| `computeLineWidths(100, 5, zones)` | `computeLineWidths({ baseLineWidth: 100, lineCount: 5, exclusions: zones })` |
| `computeHangingAdjustment(0x3001, 16)` | `computeHangingAdjustment({ codepoint: 0x3001, advance: 16 })` |
| `isUnbreakablePair(0x2026, 0x2026, { kinsoku: rules })` | `isUnbreakablePair({ left: 0x2026, right: 0x2026 }, { kinsoku: rules })` |
| `resizeImageOverlayRect(rect, dx, dy, 60)` | `resizeImageOverlayRect(rect, dx, dy, { minSize: 60 })` |
| 0.12 のキーで書いた `const messages: MejiroMessages = { … }` | 同じオブジェクトに、新しいリーダー機能のキーを足す。`messages` prop に渡す `Partial<MejiroMessages>` は変更不要 |
| `MejiroErrorCode` を網羅検査している `switch` | `'speech-failed'` と `'clipboard-failed'` を足すか、`default` を置く |

入力の型は関数と同じ入口からエクスポートしています。`ComputeLineWidthsInput`、`HangingAdjustmentInput`、`CodepointPair`、`ResizeImageOverlayOptions` です。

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

範囲を渡さない `buildInlineNodes(chars, annotations)` は変わりません。

## `@libraz/mejiro/book`

| 0.12 | 0.13 |
|---|---|
| `ChapterTypography` 型のオブジェクトリテラル | `letterSpacing` を足す |
| `ResolvedBookOptions` 型のオブジェクトリテラル | `letterSpacing` と `showRuby` を足す |

どちらもライブラリが作る型です。影響を受けるのは、テストダブルのように自分で組み立てているコードだけです。

## `@libraz/mejiro/analysis`

| 0.12 | 0.13 |
|---|---|
| `alignMorphemeOffsets(text, normalizedText, morphemes)` | `alignMorphemeOffsets({ text, normalizedText, morphemes })` |

## `@libraz/mejiro-react` と `@libraz/mejiro-vue`

| 0.12 | 0.13 |
|---|---|
| `range.start.chapterIndex`（`ReadingAnchorRange`） | `range.chapterIndex` |
| `{ start: ReadingAnchor, end: ReadingAnchor }` | `{ chapterIndex, start: InChapterAnchor, end: InChapterAnchor }` |
| `add({ chapterIndex: range.start.chapterIndex, start: range.start, end: range.end, color })` | `add({ ...range, color })` |
| 自分で書いた `MejiroReaderHandle` | `goBack()` と `canGoBack()` を足す |
| 自分で組み立てた `MejiroReaderSettingsSlot` | `preferences`、`updatePreferences`、`pagePadding`、`updatePagePadding` を足す |
| `showSettings={false}` (Vue `:show-settings="false"`) | `features={{ settings: false }}` |
| `showStats` | `features={{ stats: true }}` |
| `enableKeyboard={false}` | `features={{ keyboard: false }}` |
| `showPageIndicator={false}` | `features={{ pageIndicator: false }}` |
| `showImageOverlayButton` | `features={{ imageOverlayButton: true }}` |
| `enableDropZone` | `features={{ dropZone: true }}` |
| `enableSurfaceTap={false}` | `features={{ surfaceTap: false }}` |
| `previewProps={{ showStats: true }}` | `previewProps={{ features: { stats: true } }}` |

`ReadingAnchorRange` は `getVisibleRange()` が返し、`ReaderSelection.range` が持つ型です。`start` と `end` は章を繰り返さなくなり、注釈と同じ形になりました。

0.12 で `MejiroReader` の個別の props だった 7 つのスイッチは、1 つの `features` prop のキーになりました。指定しなかったキーは既定のままなので、`features={{ stats: true }}` はほかのコントロールをそのままにします。Vue でも同じキーを `:features` に渡します（例: `:features="{ stats: true }"`。`showStats` は `show-stats` でした）。

## 挙動の変更

- **スワイプの向き**。`MejiroSpread` と `MejiroReader` のスワイプは、ページを引く向きにめくります。`pageProgressionDirection` が既定の `'rtl'`（縦書きの向き）なら、右へのスワイプが `'next'`、左へのスワイプが `'prev'` です。0.12 はどの本でも左へのスワイプを `'next'` と報告していました。`onSwipe` / `swipe` を自分で処理しているホストには、2 つの値が逆に届きます。
- **`MejiroReader` での左から右に進む本**。リーダーは進行方向を EPUB から読みます。左から右に進む本では、ArrowRight と右のタップゾーンが次のページへ進みます。0.12 はどの本にも右から左の割り当てを使っていました。`useSpread` 自身のキー割り当ては変わりません。
- **Vue の位置 prop**。Vue の `MejiroReader` の `chapterIndex`・`spreadIndex`・`anchor` は、対応する `update:` イベントを購読していなければ、React と同じくマウント時に 1 回だけ読みます。0.12 では、購読していない prop でも後から変えるとリーダーが動いていました。prop からリーダーを動かし続けるには、`v-model:chapter-index`・`v-model:spread-index`・`v-model:anchor` で束縛してください。`anchor` を渡した場合は、3 つのイベントのどれか 1 つを購読していればその位置を保ちます。controlled な章は本を差し替えても 0 に戻さず、そのまま保ちます。章の移動は、購読しているイベントごとに、章、見開き 0、章の先頭のアンカーの順で報告します。controlled な `spreadIndex` は、設定した章だけでなく、章や本が変わっても効き続けます。ホストが prop を変えて起こした移動と、受け入れなかった移動のあとで prop の位置へ戻る動きは、`update:spreadIndex` と `update:anchor` で報告しなくなりました。
- **小さいコンテナでの `fitPageSize`**。ページの縦横比に対して幅が足りないコンテナでは、高さを保ったままページを細くします。280×400 の最小値はそれより小さいコンテナに合わせて下がり、最小の高さに足りないコンテナでは、同じ面積の横に広いページになります。0.12 は縦横比を保つために高さを縮め、最小値を下回ることはありませんでした。既定のページが収まるコンテナでは、寸法は変わりません。
- **スマートフォン大のビューポート**。`(max-width: 600px), (max-height: 480px)` に当てはまると、`mejiro-reader.css` が `--mejiro-page-fit: full-bleed` を設定し、ページのパディングを狭め、見開きの影を外すので、ページが読書面いっぱいに広がります。リーダーのルートは `env(safe-area-inset-*)` の分だけ内側に余白を取ります。768px 未満では統計の行を隠し、ヘッダーの操作は横にスクロールします。
- **設定パネル**。`MejiroSettingsPanel` に字間とルビの操作が加わり、`MejiroReader` の中のパネルにはページめくり・自動めくり・用紙・余白のグループも加わりました。`renderSettings` や `settings` スロットでパネルを差し替えているホストには影響しません。
- **注釈の入力を正規化する**。`useAnnotations().add` と `update` は、`start` と `end` を読む順に並べ、`{ paragraphIndex, charIndex }` だけの形にし、0 以上の整数に切り捨てて保存します。空の `id` には生成した id を、有限でない `createdAt` には現在時刻を入れます。保存済みの注釈と同じ `id` で `add` を呼ぶと、2 件目を足さずにその注釈を置き換えます。
- **`useReadingPosition().save`**。アンカーを同じ規則で切り捨ててから保存し、`position` は保存した値を返します。0.12 は小数のアンカーをそのまま保存し、読み戻しに失敗していました。
- **デバウンスのオプション**。負の値や有限でない値の `debounceMs` / `autosaveDebounceMs` は、そのオプションの既定値として扱います。0.12 はそのままタイマーに渡し、すぐに発火していました。
- **小数の添字での `useSpread().anchorAt`**。範囲外の添字と同じく `null` を返します。0.12 は隣のページに解決していました。
- **Vue の取得失敗**。`useEpub`・`useEditableEpub`・`MejiroEditor`・`MejiroReader` は、リクエスト自体の失敗を、React パッケージと同じく、元のエラーを `cause` に持つ `MejiroError` `fetch-failed` として報告します。0.12 は元のエラーをそのまま渡していました。中断したリクエストは、シグナルの reason で reject します。
- **Vue の保存失敗**。直列化できない項目は、書き込みタイマーから例外を投げず、`storage-write-failed` として `onError` に報告し、メモリ上の値を保ちます。`onError` がなければ、Vue のフックはエラーオブジェクトそのものをログに出します。`useMejiroBook` でオプションの変更が失敗したときも、捨てずにログに出します。
- **メッセージの文言**。英語の `editorRubyRange` は `Base: {start}-{end} (chars: {count})` になりました。Vue の保存エラーと、React の `goTo` / `goToSpread` の範囲エラーの `message` は、もう一方のパッケージと同じ文言です。判定には `code` とエラーのクラスを使ってください。

---

[ドキュメント目次に戻る](./README.md)
