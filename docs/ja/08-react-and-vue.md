# React と Vue コンポーネント

React / Vue パッケージには、リーダー、エディタ、本棚、目次、ページ、オーバーレイ系コンポーネントと hooks / composables が含まれています。

- **`MejiroPageView`**（推奨）-- 高レベル API の `PageResult` を表示します。画像がある場合はスロットベース表示へ自動で切り替わります。
- **`useImageOverlay`** -- ドラッグ・リサイズ可能な画像オーバーレイを管理する hook（React）/ composable（Vue）です。移動に合わせてテキストを再レイアウトします。
- **`MejiroPage`**（低レベル）-- `RenderPage` を直接表示します。手動でページ分割する場合に使います。

## 1. React

### インストール

```bash
npm install @libraz/mejiro @libraz/mejiro-react react
npm install -D @types/react
```

peer dependency は `react >= 18` です。TypeScript プロジェクトでは、利用する React バージョンに合う `@types/react >= 18` もインストールしてください。

### コンポーネントの選び方

- **`<MejiroReader>`** -- 「EPUB を渡したらリーダーがそのまま立ち上がる」全部入りコンポーネント。章ナビ、設定パネル、見開き、ページめくり、キーボード操作などをまとめて提供し、`title` を渡すとヘッダーも表示します。投稿サイト等の「公開閲覧画面」用途では、まずこれを使うのが最短です。
- **`<MejiroEditor>` / `<MejiroManuscriptEditor>`** -- 既存 EPUB を編集するエディタと、原稿テキストから EPUB を生成するエディタです。`useEditableEpub` / `useEpubProject` を組み合わせてヘッドレスにも使えます。
- **`<MejiroPageView>`** -- 1 ページ単位の低レベル表示。リーダーの周りの UI（コメント欄、SNS シェア等）を自前で組みたい場合に、自前の見開きレイアウト内に配置します。
- **`<MejiroPage>`** -- 最低レベル。`RenderPage` 1 ページを CSS `writing-mode: vertical-rl` でレンダリングするだけのコンポーネントで、独自のページ分割ロジックを使う場合に利用します。

### MejiroReader（フルリーダー）

ソースの渡し方は4通りあり、TypeScript の判別共用体で混在を防いでいます。

```tsx
import { MejiroReader } from '@libraz/mejiro-react';

// 1. URL から fetch して開く（最短）
<MejiroReader epubUrl="/books/sample.epub" />

// 2. すでに parseEpub 済みの EpubBook を渡す（サーバ事前パース等）
<MejiroReader epub={epubBook} />

// 3. ファイル入力／ドラッグ&ドロップで開かせる
<MejiroReader features={{ dropZone: true }} />

// 4. 原稿の章をそのまま描画する（EPUB を経由しない）
<MejiroReader manuscript={chapters} dialect="mejiro" />
```

原稿モードでは、各章の本文が空行で段落に分割され、`parseManuscript()` を通してからレイアウトされます。自作の原稿エディタでライブプレビューを出す場合はこのモードを使います。

最短の呼び出しでは、ページインジケーター、設定ボタン、章の選択が表示されます。ヘッダーはリーダーに `title`（または `logo`）を渡すまで出ず、開発用の統計も出ません。コントロールと入力のふるまいは、1 つの `features` prop（`MejiroReaderFeatures`）で切り替えます: `settings`、`pageIndicator`、`stats`、`imageOverlayButton`、`dropZone`、`keyboard`、`surfaceTap`、そして [リーダーの機能](#リーダーの機能) で紹介するキーです。指定しなかったキーは既定のままなので、`features={{ stats: true }}` は統計だけを有効にして、ほかは変えません。`chapterNavMode`（`'none'` で章ナビゲーションを隠す）は引き続き独立した prop です。

```tsx
<MejiroReader epubUrl="/books/sample.epub" title="吾輩は猫である" features={{ settings: false }} />
```

矢印キーと Escape は、フォーカスを持ったリーダーのルートで働きます。そのため、1 ページに複数のリーダーがあってもキーを奪い合いません。

#### 読書位置の props

`chapterIndex`、`spreadIndex`、`anchor` はリーダーを開く位置を決めます。対応するハンドラ（`onChapterIndexChange`、`onSpreadIndexChange`、`onAnchorChange`）を渡すと、その値は controlled になります。リーダーは移動のたびにハンドラで報告し、prop が示す位置を表示します。ハンドラがなければ、prop は開始位置にすぎません。`anchor` を渡すと章と見開きは `anchor` で決まり、3 つのハンドラのどれか 1 つを渡した時点で、リーダーはその位置を保ちます。controlled な `spreadIndex` は、章や本が変わっても、その先の見開き数に収めたうえで効き続けます。ホストが prop を変えて起こした移動は、ハンドラには返しません。ホストが移動を受け入れなかった場合、ハンドラには要求された位置が届いていて、prop の位置へ戻る動きは報告しません。

- `spreadIndex` は単ページ表示でも常に章レイアウト上の見開きを数えます。単ページ表示で `spreadIndex` だけを渡すと、その見開きの右ページ（読み順で先）を開きます。1 つの見開きの中で右ページから左ページへ送っても見開きは変わらないので、`onSpreadIndexChange` は発火しません。ページ単位で追従したいときは `onAnchorChange` を使ってください。
- `anchor`（`ReadingAnchor`）は `chapterIndex` と `spreadIndex` に優先し、見開きの番号と違って再レイアウトしても失われません。
- 非有限の位置は `0` として読み、小数は切り捨て、末尾を超える添字は丸めます。

```tsx
const [chapterIndex, setChapterIndex] = useState(0);

<MejiroReader epub={epub} chapterIndex={chapterIndex} onChapterIndexChange={setChapterIndex} />
```

#### MejiroReader の imperative handle

`ref` には `MejiroReaderHandle` が渡り、ホスト側のボタン UI から操作したり、読書位置をサーバへ永続化したりするのに使えます。

```tsx
import { useRef } from 'react';
import type { MejiroReaderHandle } from '@libraz/mejiro-react';

const reader = useRef<MejiroReaderHandle>(null);

<MejiroReader ref={reader} epubUrl="/books/sample.epub" />

reader.current?.goToSpread(12);
```

| メソッド | シグネチャ | 用途 |
|----------|-----------|------|
| `goToSpread` | `(spreadIndex: number) => void` | レイアウト上の見開きへジャンプ（0 始まり、章の見開きの範囲にクランプ。単ページ表示ではその見開きの右ページを開く）。整数でなければ `RangeError`。 |
| `next` | `() => void` | 1 見開き進める。 |
| `prev` | `() => void` | 1 見開き戻す。 |
| `goToChapter` | `(index: number) => void` | 章へ移動し（インデックスは書籍の章の範囲に丸める）、見開きを 0 にリセット。 |
| `getSpreadPosition` | `() => SpreadPosition` | 現在の `{ chapterIndex, spreadIndex, spreadCount, pageCount }` を取得。 |
| `goToAnchor` | `(anchor: ReadingAnchor) => Promise<void>` | `ReadingAnchor` へ、ページめくりのアニメーションなしで移動。章が異なれば章を切り替えてからアンカー解決。書籍の読み込み前に呼んだ場合は、読み込み後に適用されます。Promise は見開きが適用された時点で resolve し、アンカーの章や位置が書籍に存在しない場合は移動せずに resolve します。続けて別の `goToAnchor` が呼ばれた場合、先の Promise は即座に resolve（supersede）。アンマウント時も resolve するので `await` がハングしません。戻るスタックには積みません。 |
| `getAnchor` | `() => ReadingAnchor \| null` | 現在の見開きに表示中の本文の先頭の `ReadingAnchor`。レイアウト未確定時は `null`。画像がページ全体を覆っているときは、本文のある次のページから取ります。 |
| `getVisibleRange` | `() => ReadingAnchorRange \| null` | 見開きに表示中の半開区間で、形は `{ chapterIndex, start, end }`（`end` は本文のある次の見開きの本文先頭、なければ章末）。 |
| `goBack` | `() => Promise<void>` | 直前の移動で離れた位置に戻り（[戻る](#戻る) を参照）、その位置を戻るスタックから取り除きます。`goToAnchor` と同じように解決し、戻る先がなければすぐに解決します。 |
| `canGoBack` | `() => boolean` | `goBack` で戻れる位置があるかどうか。リーダー自身のジャンプ、`goBack`、本の差し替えで変わるので、`spreadIndexChange` の購読の中で読み直してください。表示中の見開きから動かないジャンプや `goBack`、本の差し替えではイベントが出ません。 |
| `updateOptions` | `(patch: BookOptionsPatch) => Promise<void>` | フォントや行間などを実行時変更。再計測・再レイアウトを伴います。 |
| `subscribe` | `(event, listener) => () => void` | ライフサイクルイベントを購読。返り値で解除。 |

`subscribe` で購読できるイベント:

| イベント | ペイロード | 発火タイミング |
|---------|-----------|---------------|
| `spreadIndexChange` | `{ chapterIndex, spreadIndex }` | 見開きが切り替わった後。 |
| `turnStart` | `{ from }` | めくりの開始時（新しい見開きの表示前）。 |
| `turnEnd` | `{ to }` | めくりの完了時。`curl` と `slide` の効果では、めくらずに指を離したドラッグでも発火し、`to` には表示が変わらなかった位置が入る。 |
| `chapterFinished` | `{ chapterIndex }` | 章の最終見開きに到達したとき。章の添字を受け取る `onChapterFinished` プロップと同等。 |

読み込み後に最初に落ち着いた位置は基準点として扱い、イベントは発火しません。以降は章か見開きインデックスが変わるたびに `spreadIndexChange` が 1 回発火し、新しいインデックスが章の最後であれば続けて `chapterFinished` が発火します。インデックスが変わらない再レイアウトでは何も発火しません。`onPageRead(anchor, dwellMs)` プロップも同じ遷移で呼ばれ、離れた側の見開きを受け取ります。書籍の差し替えとアンマウントでは呼ばれません。非制御のリーダーが別の章にいるときに書籍を差し替えると、章 0 へリセットされ、`onChapterIndexChange` が `0` で発火します。React と Vue は同じ順序でイベントを発火します。

単ページ表示（`spreadMode="single"`、または縦長の表示面での `"auto"`）では 1 ページずつ表示します。`next`・`prev` はページ単位で動き、`goToSpread` はレイアウト上の見開きを取り、`spreadIndex`・`onSpreadIndexChange`・`spreadIndexChange` イベント・`SpreadPosition` は引き続きレイアウト上の見開きを数えます。`getAnchor` と `getVisibleRange` は現在のページを対象にします。`"auto"` がモードを切り替えるときは、表示中のページが見えたままになるようインデックスを換算します。

#### 読書位置の永続化

`useReadingPosition` は `ReadingAnchor`（`{ chapterIndex, paragraphIndex, charIndex }`）形式で位置を保存します。スプレッド番号と違い、フォントサイズ変更や画面リサイズで再ページネーションされてもアンカーは保持されるため、リフロー耐性のある永続化に向いています。

```tsx
import { MejiroReader, useReadingPosition } from '@libraz/mejiro-react';

const { position, save } = useReadingPosition({
  key: `mejiro:position:${bookId}`,
  // storage を省略すると window.localStorage を使用。
  // サーバ保存にする場合は { getItem, setItem, removeItem } を実装して渡す。
});

// リーダーは保存されたアンカーで開き、移動のたびに save() に報告する。
<MejiroReader epubUrl={url} anchor={position} onAnchorChange={save} />
```

フックの `readerProps` も同じ組なので、フックの結果を `reading` に取っておけば、`<MejiroReader epubUrl={url} {...reading.readerProps} />` でも同じ働きになります。

`storage` は `localStorage` 互換の最小インターフェース（`getItem` / `setItem` / `removeItem`）を持つ任意の実装を受け付けます。サーバへ非同期書き込みする場合は、`storage` を局所的なメモリミラーにしつつ `onPositionChange` でサーバへ送る形が定石です。送信するバイト列は `serializeReadingPosition` で作ります。これは `storage` に書き込まれるものと同じペイロードで、次回訪問時に `parseReadingPosition` がそのまま読み戻せます。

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

次回訪問時は、保存しておいた文字列を `parseReadingPosition` に通せばアンカーが得られます（`getItem` がその文字列を返す `storage` を渡しても同じです）。

```tsx
import { parseReadingPosition } from '@libraz/mejiro';

const restored = parseReadingPosition(await loadPositionFromServer(bookId));
if (restored) reader.current?.goToAnchor(restored);
```

`onPositionChange` は `save()` / `clear()` の直後に同期的に呼ばれます（初回ハイドレートと `key` の変更では発火しません）。ローカル永続化（`storage`）は `debounceMs` のままなので、サーバ側で別レートに調整したい場合はこちらに任せます。例外を投げたストレージや読み戻せないデータは `onError` に報告されます（`storage-read-failed`、`storage-write-failed`、`storage-corrupt`）。壊れたデータは最初の変更まで上書きしません。

### リーダーの機能

`MejiroReader` は、手のひらで読む電子書籍リーダーの操作をひととおり備えています。指に付いてくるページめくり、めくりと紙の見た目を読み手が選ぶ設定、割り当てを変えられるタップ領域、余白に出す柱、読書位置のスライダー、編集できる余白、セーフエリアへの対応、章をまたぐめくりです。設定パネルの項目を除いて、どれも指定するまでは働かないので、最短の呼び出しでは素のリーダーのままです:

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

#### ページめくりとスワイプの向き

めくり方は `preferences.turnEffect` で選びます:

| 値 | 効果 |
|---|---|
| `'fade'` | 時間で切り替わるクロスフェード（既定）。 |
| `'curl'` | 指に付いてくる垂直の折り線で紙がめくれ、下から次のページが現れる。 |
| `'slide'` | 紙が指と一緒に滑って抜け、下から次のページが現れる。 |
| `'none'` | すぐに切り替わる。 |

`curl` と `slide` では、紙面を横にドラッグすると紙が動きます。指を離したとき、画面上の幅（1 ページ、または見開き全体）の 5 分の 1 以上動いていれば、または素早くはじけばページがめくれ、そうでなければ元に戻ります。どちらの場合も、離したときの速さを引き継いで落ち着きます。タップ領域、矢印キー、`MejiroReaderHandle.next()` / `prev()` も同じめくりを再生します。縦のドラッグには反応しません。これらの効果は `mode="paginated"` で働き、`prefers-reduced-motion: reduce` では `curl` と `slide` も動きなしで切り替わります。折り目の影とめくれた紙の裏の色は、カスタムプロパティ `--mejiro-turn-shadow` と `--mejiro-turn-flap-shade` で決まります。

スワイプの向きは本のページ進行方向に従います。リーダーはこれを `EpubBook.pageProgressionDirection` から読みます。縦書きの日本語の本で一般的な右から左へ進む本では、右へのスワイプで先へ、左へのスワイプで前へめくれます。左から右へ進む本ではその逆です。この規則は `fade` を含むすべての効果に当てはまり、リーダーには向きを反転する prop はありません。`MejiroSpread` を自分で描くホストは、`onSwipe` のハンドラが受け取る向きを反転できます。

章の端では、下に描くページがないので紙を描きません。後述の章送りを有効にしない限り、めくりはそこで止まります。

#### 読み手の設定

`MejiroReaderPreferences` は、読み手が変える見た目をまとめた値です。`turnEffect`、`paperColor` と `inkColor`（CSS の色）、`paperTexture`（既定 `'grain'`、ほかに `'laid'` と `'none'`）を持ちます。組み込みの設定パネルには、めくりの項目と紙の項目（紙と文字の色、それぞれの解除ボタン、地紋）が出て、この値を編集します。

`preferences` だけを渡すとマウント時に 1 回だけ初期値として読み、編集はリーダーが保持します。`onPreferencesChange` も渡すと controlled になるので、読み手の選択を保存したいホストはこちらを使います。値は素の JSON なので、そのまま `localStorage` やサーバに保存できます。`paperColor` と `inkColor` はリーダーのルートでテーマの `--mejiro-bg-paper` と `--mejiro-ink` を上書きし、補助的な文字色はこの 2 色から導くので、好みの紙色でも読みやすさが保たれます。独自の `renderSettings` フォームには、スロット経由で `preferences` と `updatePreferences(patch)` が渡ります。

表示する文字列は次の `MejiroMessages` のキーから取ります: `settingsTurnEffect`、`turnEffectCurl`、`turnEffectSlide`、`turnEffectFade`、`turnEffectNone`、`settingsPaper`、`settingsPaperColor`、`settingsInkColor`、`settingsColorReset`、`settingsPaperTexture`、`paperTextureGrain`、`paperTextureLaid`、`paperTextureNone`。

リーダーの設定は 3 つの props に分かれ、各項目はそのどれか 1 つに属します。どれも制御の仕方は同じです。単独で渡せば初期値で、変更のコールバック（`onOptionsChange`、`onPreferencesChange`、`onPageGeometryChange`）も渡すと、ホストが値を持ちます。`onOptionsChange` が受け取るのは、変更を重ねた次の `options` 全体です。設定パネル、独自の `renderSettings` フォーム、ハンドルの `updateOptions` のどれによる変更でも同じです:

| prop | 持つもの |
|---|---|
| `options` | 組版の設定（`BookOptions`）: `fontFamily`、`fontSize`、`lineSpacing`、`letterSpacing`、`showRuby`、`kinsoku`、`enableHanging` と、構築時だけ読むキー |
| `preferences` | めくり・自動めくり・紙（`MejiroReaderPreferences`）: `turnEffect`、`autoTurnSeconds`、`paperColor`、`inkColor`、`paperTexture` |
| `pageGeometry` | ページの形とパディング（`FitPageSizeOptions`）: `paddingX`、`paddingY`、`paddingBottom`、`aspect`、`minWidth`、`minHeight`、`maxHeight`、`headerOffset`、`gutterOffset`、`fullBleed`、`columns` |

#### 余白

設定パネルには余白の項目もあり、左右・上・下を 0〜200 px で編集できます。編集した項目は `pageGeometry` の同じ項目に重ねられ、章を組み直します。編集していない項目は引き続き `pageGeometry` かスタイルシートに従います。余白をホストで管理したい場合は `onPageGeometryChange` を渡してください。編集を重ねた `pageGeometry` を受け取るので、その値を `pageGeometry` に渡し返したときに反映されます。独自の `renderSettings` フォームには、`pagePadding`（実際に効いている余白）と `updatePagePadding(patch)` が渡ります。

表示する文字列は次の `MejiroMessages` のキーから取ります: `settingsMargins`、`settingsMarginX`（左右）、`settingsMarginY`（上）、`settingsMarginBottom`。

スマートフォン大のビューポート、つまり `@libraz/mejiro/render` の `COMPACT_VIEWPORT_QUERY` が一致する画面では、リーダーのスタイルシートが既定のパディングを狭め、ページに読書面の全体を使わせます（`--mejiro-page-fit: full-bleed`）。ホストが自分の UI を同じ区切りで切り替えるには、この定数を使います:

```ts
import { COMPACT_VIEWPORT_QUERY } from '@libraz/mejiro/render';

const compact = window.matchMedia(COMPACT_VIEWPORT_QUERY).matches;
```

#### リーダーの設定を保存する

`useReaderSettings` は、読み手が変えた組版・紙・余白の設定を保存し、次の訪問でも同じ設定で開けるようにします。保存するのはリーダーが変えたキーだけで、本ごとではなく 1 つのキーにまとめます。変えていないキーは `defaults` に従います。`defaults` は描画のたびに読み、保存しないので、スマートフォン向けの既定のようにあとから変わる値も、リーダーが既定のままにしているキーにはそのまま反映されます。`useCompactViewport()` はビューポートがスマートフォン大（`COMPACT_VIEWPORT_QUERY`）かどうかを返し、回転にも追従します:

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

`readerProps` は `{ options, onOptionsChange, preferences, onPreferencesChange, pageGeometry, onPageGeometryChange }` なので、3 つの props がすべて controlled になり、各ハンドラは効いている設定と違うキーだけを保存します。`settings` は効いている設定（`defaults` に保存済みのキーを重ねたもの）、`update(patch)` は自前の UI から保存するときに使い（値が `undefined` のキーは `defaults` に戻ります）、`clear()` は保存したものをすべて消します。`storage`、`debounceMs`、`onSettingsChange`、`onError` は `useReadingPosition` と同じです。保存される文字列は、`serializeReaderSettings` が書き、`parseReaderSettings` が読むものです。

#### タップ領域

`tapZones` は、紙面の左・右・中央をタップしたときの動作を決めます。値は `'next'`、`'prev'`、`'chrome'`（リーダーの UI の表示を切り替える）、`'none'` のいずれかです。指定しない項目はページ進行方向に従い、右から左へ進む本では左の領域で先へ、右の領域で前へめくり、中央で UI の表示を切り替えます（中央は既定で有効な `features.surfaceTap` のときだけ働きます）。`sideRatio`（既定 `0.25`、最大 `TAP_ZONE_SIDE_RATIO_MAX`（0.5））は左右それぞれの領域が紙面の幅に占める割合で、リーダーはこれを `--mejiro-tap-zone-width` として領域に渡します。

領域のアクセシブルネームは次の `MejiroMessages` のキーから取ります: `nextSpread`、`prevSpread`、`toggleChrome`。

```tsx
<MejiroReader epubUrl="/books/sample.epub" tapZones={{ sideRatio: 0.3, center: 'next' }} />
```

#### 柱

`pageFurniture` は、各ページの上下の余白に出す項目を、行と左右ごとに宣言します。項目は `bookTitle`、`chapterTitle`、`pageNumber`、`remainingPageCount`（章の残りページ数）、`percent`（本全体での位置）、`clock` です。同じ側の項目は全角空白でつなぎます。`header` を宣言すると既定の柱を置き換え、`footer` は `pageNumbers` とは別に下の余白に描きます。`percent` は本全体の文字数で数えるので、ほかの章のレイアウトを待ちません。`clock` は分が変わるたびに更新し、サーバレンダリングでは空です。`pageFurniture` を渡さなければ既定の柱を描きます。

#### ページスライダー

`features.pageSlider` を指定すると、紙面の下に本全体のスライダーを載せたバーが出ます。ラベルには読んだ割合と章内のページ番号が出ます。つまみを動かしている間はラベルだけが変わり、離すとその位置を開きます。必要なら別の章へ移ります。スライダーは本のページ進行方向に沿って並び（右から左へ進む本では先頭が右端）、ほかの UI と一緒に隠れ、スマートフォン大のビューポートで `immersive` のときは紙面の上に浮きます。

スライダーのアクセシブルネームは `pageSlider` から、ラベルの割合は `progressPercent`（`{percent}`）から取ります。

#### セーフエリア

リーダーのルートは `env(safe-area-inset-*)` の分だけ内側に余白を取ります。スマートフォン大のビューポートで `immersive` のときは、浮いているヘッダとスライダーのバーがセーフエリアを避け、紙の色はノッチの下まで続きます。ブラウザがこの値を報告するのは、ページが `viewport-fit=cover` を指定したときだけです。指定しなければ余白は 0 で、何も変わりません:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
```

#### 章送り

既定では、めくりは章の端で止まります。`features.chapterAdvance` を指定すると、最終ページで先へめくれば次の章の先頭を、最初のページで前へめくれば前の章の末尾を開きます。タップ、キー、スワイプ、ドラッグのどれでも同じです。本の最初と最後では止まります。

#### ページめくりを自分で組む

リーダーは、独自のリーダーでもそのまま使える部品から組み立てられています。`usePageTurn` はドラッグと着地を動かし、`turn`、`layerProps`、`start(direction)`、`cancel()` を返します。`MejiroPageTurn` は `{...pageTurn.layerProps}` を受け取って生きた見開きを包む層を描き、行き先のページを `destination` に、見開きで `curl` を使うときはめくれる紙の面を `flap` に受け取ります。`useSpread().viewAt(index)` は、隣の位置に描くものを移動せずに返します。ホストは `onTurn` で位置を動かし（`goTo(index, { animate: false })`）、章の端を越える要求を `onBoundary` で受け取ります。残りは、`@libraz/mejiro/book` の `createReadingProgress` と組み合わせる `MejiroPageSlider`、`@libraz/mejiro/render` の `resolveTapZones` / `resolvePageFurniture` で賄えます。シグネチャは [API リファレンス](./10-api-reference.md) を参照してください。

### しおり・検索・選択

リーダーには、本の中を移動したり印を付けたりする道具もあります。しおり、すべての章の検索、移動した後に戻る操作、メニュー付きのテキスト選択、マーカーとメモの一覧です。どれも `features` のキーを指定するまで無効です。リーダー自身は何も保存せず、変更をコールバックで知らせます。一覧の永続化は `useBookmarks` / `useAnnotations` が受け持ちます:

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

各フックの `readerProps` は、リーダーに展開して渡す props です。`marks.readerProps` は `{ bookmarks, onBookmarkAdd, onBookmarkRemove }`、`notes.readerProps` は `{ annotations, onAnnotationAdd, onAnnotationUpdate, onAnnotationRemove }` で、`useReadingPosition` にも `{ anchor, onAnchorChange }` があります。1 つずつ自分で結ぶこともできます。

`features.bookmarks`、`features.search`、`features.annotationList` はそれぞれヘッダにボタンを 1 つ足し（`annotationList` が `…List` という名前なのは、`annotations` がすでに描画するマーカーを指しているためです）、`title` がなくてもヘッダを描きます。3 つのボタンは 1 つのシート `aside.mejiro-reader-sheet` を切り替えて開きます。シートは紙面の横に出し、スマートフォン大のビューポートではリーダー全体に重ねます。閉じるボタンか Escape で閉じます。

#### しおり

しおりのシートは `bookmarks` を読む順に並べ、各行に章題と抜粋を出します。行を選ぶとその位置を開きます。`onBookmarkAdd` を渡すと、シートの先頭に表示中のページにしおりをはさむボタンが出ます。コールバックは、位置と、その位置の本文を `excerpt` に入れた `BookmarkInput` を受け取ります。`onBookmarkRemove` を渡すと、各行に削除ボタンが出ます。`useBookmarks` は並べ替えた一覧と、これらの props がそのまま受け取れる形の `add` / `remove` を返します。

#### 検索

検索のシートは、検索語が変わってから 200 ms 後に、すべての章を `searchBook` で検索します。IME の変換中は検索しません。全角と半角の英数字、カタカナとひらがなは互いに一致します。一致は段落をまたがず、ルビの読みは検索しません。各結果には章と前後の本文を出します。結果を選ぶとその位置を開き、次に移動するか別の結果を選ぶまで、一致箇所を CSS カスタムプロパティ `--mejiro-search-bg`（既定 `rgba(255, 138, 0, 0.4)`）で塗ります。

#### 戻る

ページスライダー・しおり・検索結果・マーカーの一覧・章ナビゲーションによる移動では、移動前に表示していた位置を戻るスタックに積みます。スタックは最大 20 件で、超えると古いものから捨てます。ページめくり、章送り、`goToAnchor()` の呼び出しでは積まず、スタックにはリーダー自身のジャンプだけが入ります。スタックに位置がある間は、`features.pageSlider` がなくても紙面の下のバーを描き、1 つ戻る `button.mejiro-reader-back` を置きます。ハンドルの `goBack()` と `canGoBack()` を使えば、ホスト側の操作からも同じことができます。本が変わるとスタックは空になります。

#### テキスト選択とマーカー

`features.selection` は `mode="paginated"` で働きます。タッチ画面では、指を 0.5 秒動かさずに押し続けるとその位置の 1 文字を選択し、そのままドラッグすると選択が伸びます。先に動いた押下は従来どおりページをめくります。マウスは本文の上で押してドラッグすると選択になるので、マウスでのドラッグめくりは余白からしか始まりません。タップ領域とキーはそのまま使えます。選択の両端にはハンドルが付き、範囲を調整できます。

選択を終えると、その上（入らなければ下）にメニューを出します:

| 項目 | 出る条件 | 動作 |
|---|---|---|
| マーカー（色見本付き） | `onAnnotationAdd` がある | `onAnnotationAdd({ chapterIndex, start, end, color })`。色は選んだ色見本か `highlightColors` の先頭 |
| メモ | `onAnnotationAdd` がある | メモの編集欄を開き、保存すると先頭の色で `note` 付きのマーカーを足す |
| コピー | 常に | 本文をクリップボードに書く。失敗は `environment-unsupported`（Clipboard API が無い）か `clipboard-failed`（書き込みが拒否された）として `onError` に渡す |
| 本文検索 | `features.search` | 選択した本文を検索語にして検索のシートを開く |
| `selectionActions` の項目 | 常に | `onSelectionAction(id, { text, range })` |

メニューを閉じると選択も解除し、ページが変わると両方を閉じます。`id` を持つマーカーをタップすると、そのマーカーのメニューを出します。`onAnnotationUpdate` があれば色見本とメモ、`onAnnotationRemove` があれば削除が並びます。`id` のないマーカーは描きますが、タップしても反応しません。色見本は `highlightColors` で差し替えます（既定は `DEFAULT_HIGHLIGHT_COLORS`）。

`features.annotationList` で開くマーカーの一覧には、`annotations` のうち `id` を持つエントリを、色・章・本文・メモとともに並べます。行を選ぶとそのマーカーの位置を開き、`onAnnotationRemove` があれば各行に削除ボタンが出ます。

表示する文字列は次の `MejiroMessages` のキーから取り、`messages` で上書きできます: `bookmarksButton`、`bookmarksTitle`、`bookmarkAdd`、`bookmarkRemove`、`bookmarksEmpty`、`searchButton`、`searchTitle`、`searchPlaceholder`（本全体の検索欄。目次の絞り込み欄は `tocSearchPlaceholder`）、`searchEmpty`（`{query}`）、`searchResultCount`（`{count}`）、`annotationsButton`、`annotationsTitle`、`annotationsEmpty`、`annotationRemove`、`selectionHighlight`、`selectionNote`、`selectionCopy`、`selectionSearch`、`selectionHandleStart`、`selectionHandleEnd`、`noteEditorPlaceholder`、`noteEditorSave`、`noteEditorCancel`、`goBack`、`closePanel`。

#### パネルを自分で組む

シートとメニューは、独自のリーダーでも使えるコンポーネントです。一覧には `MejiroBookmarkList`、`MejiroSearchPanel`、`MejiroAnnotationList` を、メニューには、親の座標での `anchorRect` から親の中に自分で位置を決める（`placeMenu` を使う）`MejiroSelectionMenu` を、メモには `MejiroNoteEditor` を使います。`@libraz/mejiro/book` の `searchBook`、`textOfRange`、`excerptAt` は、章を組まずにソースを読みます。`MejiroSpread` に `selectionTrigger="long-press"`、`selection`、`onSelectionStart`、`onSelectionEnd`、`onHighlightSelect` を渡すと、リーダーと同じ選択の動きになります。props は [API リファレンス](./10-api-reference.md) を参照してください。

### 組版の設定と読書補助

リーダーでは、読む人が字間を変えたりルビを隠したりできるほか、一定の間隔でページを自動でめくることや、ブラウザの音声合成で本文を読み上げることもできます。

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

#### 字間とルビ

`letterSpacing` と `showRuby` は本の設定で、文字サイズと同じく `options` に渡します。どちらも改行位置を変えるためです。`letterSpacing` は各文字の後ろに足す字間で、単位は em、範囲は 0〜0.5（既定 `0`）です。`showRuby: false` にすると、ルビが無いものとして組むので、空のルビ欄を残さずに行が詰まります（既定 `true`）。設定パネルのレイアウトの欄には、字間の入力（0〜0.5、0.02 刻み）とルビ表示のオン・オフが並びます。変更するたびに章を組み直します。ほかの組版の項目と同じく `EditableSettings` のフィールドなので、独自の `renderSettings` のフォームからは `update` で変更できます。0〜`LETTER_SPACING_MAX_EM` の外にある `options.letterSpacing` をリーダーは丸めません。そのような値への変更は `RangeError` として `onError` に届き、以前の設定が残ります。マウント時に渡した場合は `MejiroBook` のコンストラクタが例外を投げます。保存しておいた値は、渡す前に `LETTER_SPACING_MAX_EM`（0.5）と照らして確かめてください。独自のフォームでも、この定数を入力の `max` に使えます。

`MejiroPageView`・`MejiroSpread`・`MejiroScrollView` は、`layout.typography.letterSpacing` の値を `--mejiro-letter-spacing` カスタムプロパティとして描画に反映します。`letterSpacing` prop（em）を渡すとそちらが優先されます。レイアウトを測ったときと違う値で描く理由がない限り、指定しないでください。スタイルシートでの扱いは [ブラウザ統合](./05-browser-integration.md#字間) を参照してください。

#### 自動ページめくり

`preferences.autoTurnSeconds` を指定すると、その秒数ごとにページをめくります。使われるのは `AUTO_TURN_MIN_SECONDS`（3）〜`AUTO_TURN_MAX_SECONDS`（120）の値で、120 を超える有限の値は 120 として扱います。`null`、未指定、有限でない値、3 未満の値では自動めくりは止まったままです（既定）。設定パネルのページめくりの欄では、なし・5・10・15・20・30・45・60 秒から選べます。保存した値が選択肢に無い場合は、その値も選択肢に加わります。

章の最後のページでは、`features.chapterAdvance` の有無にかかわらず、次の周期で次の章を先頭から開きます。ページを指やマウスで押している間、設定パネル・シート・メニュー・メモ編集のいずれかが開いている間、文書が非表示の間、読み上げ中または読み上げの一時停止中、本の最後のページにいる間は、めくりを待ちます。待つ状態が終わると、間隔を最初から数え直します。

自動めくりは、次の 2 つの場合に preferences の `autoTurnSeconds` を `null` にして自ら止まります。この変更は `onPreferencesChange` に届きます。1 つは本の最後のページに着いたとき、もう 1 つは自分が要求した章送りが次の周期までに起きなかったとき（`chapterIndex` を controlled にしたホストが章を変えなかった場合）です。自動めくりが動いている間、ページの下のバーに `button.mejiro-reader-aid.mejiro-reader-autoturn-stop` が出て、同じ方法で止められます。

#### 読み上げ

`features.readAloud` を指定すると、ページの下のバーに読み上げのボタンが出ます。

| ボタン | クラス | 表示される条件 |
|---|---|---|
| 読み上げ | `mejiro-reader-aid mejiro-reader-read-aloud-start` | 読み上げていないとき。一時停止中は再開します。 |
| 一時停止 | `mejiro-reader-aid mejiro-reader-read-aloud-pause` | 読み上げ中 |
| 停止 | `mejiro-reader-aid mejiro-reader-read-aloud-stop` | 読み上げ中または一時停止中 |

読み上げは、画面に出ているページの先頭から始まります。読んでいる文は `--mejiro-speech-bg` カスタムプロパティ（既定 `rgba(80, 160, 255, 0.3)`）で塗られ、その文が別のページから始まるときはそのページへめくります。ルビの付いた語は、親文字ではなくルビの読みで読み上げます。章の終わりまで来ると次の章を開き、その先頭から読み続けます。最後の章を読み終えたとき、次の章が開かなかったとき（`chapterIndex` を controlled にしたホストが章を変えなかった場合）、ほかの操作で章や本が変わったときは、読み上げを終えます。

読み上げは Web Speech API（`speechSynthesis`）を使います。ブラウザがこれを持たない場合、開始ボタンは押せなくなり、ツールチップに `readAloudUnsupported` の文言が出ます。読み上げ中の失敗は `speech-failed` として `onError` に届きます。1 文を 1 回の発話として読むので、一時停止するとその文の途中で止まり、再開するとその文の頭から読み直します。タブが非表示になると一時停止し、30 秒たっても終わりが通知されない文は飛ばします。音声は、言語が `ja-JP` で始まる最初の音声を選び、無ければブラウザの既定の音声を使います。

ページの下のバーは、`features.pageSlider`、`features.readAloud`、動いている自動めくり、空でない戻るスタックのいずれかがあると描かれます。ボタンは共通の `mejiro-reader-aid` クラスを持ち、縦横 44 px 以上で、押せないときは薄く表示されます。

表示する文字列は次の `MejiroMessages` のキーから取ります: `settingsLetterSpacing`、`settingsRuby`、`settingsAutoTurn`、`autoTurnOff`、`autoTurnInterval`（`{seconds}`）、`autoTurnStop`、`readAloudStart`、`readAloudPause`、`readAloudStop`、`readAloudUnsupported`。

#### 読書補助を自分で組む

リーダーが使っているフックは `useReadAloud` と `useAutoTurn` です。読み上げる文への分割は、`@libraz/mejiro/book` の `buildSpeechSegments` が行います。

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

`useReadAloud` のオプション:

| オプション | 型 | デフォルト | 説明 |
|---|---|---|---|
| `lang` | `string` | `'ja-JP'` | 発話の言語。言語がこれで始まる最初の音声を使い、無ければ既定の音声を使います。 |
| `rate` | `number` | `1` | 読む速さ。[`READ_ALOUD_RATE_MIN`, `READ_ALOUD_RATE_MAX`]（0.5〜2）に丸め、有限でない値は 1 として扱います。 |
| `onSegmentStart` | `(segment: SpeechSegment, index: number) => void` | — | 各文を読み始めたときに、`speak` に渡した配列での位置とともに呼ばれます。 |
| `onEnd` | `() => void` | — | 最後の文を読み終えたときに呼ばれます。空の配列ならすぐに呼ばれます。`stop` やエラーでは呼ばれません。 |
| `onError` | `(error: MejiroError) => void` | `console.warn` | 発話に失敗すると `speech-failed`（`cause` はイベントの `error` コード）、音声合成の無い環境で `speak` を呼ぶと `environment-unsupported` を受け取ります。読み上げは止まります。 |

`useReadAloud` の戻り値:

| キー | 型 | 説明 |
|---|---|---|
| `supported` | `boolean` | 読み上げられる環境かどうか。コンポーネントのマウントまでは `false`。 |
| `speaking` | `boolean` | 文を読み上げている間 `true`。 |
| `paused` | `boolean` | `pause` から `resume` か `stop` までの間 `true`。 |
| `speak` | `(segments: readonly SpeechSegment[]) => void` | 文を順に読み上げます。読み上げ中のものは置き換えます。 |
| `pause` | `() => void` | 読んでいる文を止め、位置を覚えます。文書が非表示になったときにも実行されます。 |
| `resume` | `() => void` | `pause` で止めた文の頭から読み直します。 |
| `stop` | `() => void` | 読み上げを止め、位置を捨てます。 |

アンマウントすると読み上げは取り消されます。

`useAutoTurn` のオプション:

| オプション | 型 | デフォルト | 説明 |
|---|---|---|---|
| `intervalSeconds` | `number \| null` | `null` | めくる間隔の秒数。`AUTO_TURN_MAX_SECONDS`（120）を超える値は 120。未指定、`null`、有限でない値、`AUTO_TURN_MIN_SECONDS`（3）未満の値では止まったままです。 |
| `paused` | `boolean` | `false` | `true` の間はめくりません。`false` に戻ると間隔を最初から数え直します。 |
| `onTurn` | `() => void` | (必須) | 間隔ごとに呼ばれます。 |

`useAutoTurn` の戻り値:

| キー | 型 | 説明 |
|---|---|---|
| `running` | `boolean` | タイマーが動いているかどうか。間隔が有効で、`paused` が偽のとき `true`。 |

`buildSpeechSegments(chapter, { from?, useRubyReading? })` は、`。！？!?`（続けて並んでいれば 1 つとみなします）とその後に続く閉じ括弧 `」』）〉》` の後ろ、および各段落の終わりで文を区切ります。各 `SpeechSegment` は、読み上げる `text` と、元の本文での文の位置 `start` / `end` を持ちます。`text` では、`useRubyReading` が `false` でない限り、ルビの親文字が読みに置き換わります。`from` を渡すと、その位置を含む文から始まる配列を返します。

### MejiroPageView（推奨）

`MejiroPageView` は `ChapterLayout.getSpread()` から取得した `PageResult` を受け取り、ページを表示します。画像があるページではスロットベースの絶対配置を使います。

Props:

| Prop | 型 | 説明 |
|------|------|-------------|
| `result` | `PageResult` | 必須。`layout.getSpread()` から取得したページデータ。 |
| `layout` | `ChapterLayout` | `layout.typography` から `fontFamily`、`lineSpacing`、`letterSpacing` の既定値を与える。 |
| `fontFamily` | `string` | スロットベースレンダリング用のフォントファミリー。 |
| `lineSpacing` | `number` | スロットベースレンダリング用の行間倍率。 |
| `letterSpacing` | `number` | 字間（em）。ページに `--mejiro-letter-spacing` として設定します（0 のときは設定しません）。既定は `layout.typography.letterSpacing`。 |
| `slotMode` | `boolean` | スロットベースレンダリングを強制（`result.hasImages` から設定する）。 |
| `className` | `string` | 追加のCSSクラス。 |
| `style` | `CSSProperties` | 追加のインラインスタイル。 |

どちらのモードでも、段落（フロー）や行（スロット）には同じ `mejiro-paragraph--*` クラスが付きます。章に画像が入っても、引用・整形済みテキスト・場面転換・図版のスタイルはそのまま残ります。スロットモードで各列の位置とサイズはインラインで指定し、太さ・書体スタイル・空白の扱いはクラスから受け取ります。

### React の例

`MejiroBook`、見開きナビゲーション、画像オーバーレイを組み合わせたコンポーネント例です。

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

  // 画像オーバーレイ: 変更のたびに周囲の本文を再流し込みします
  const { currentImages, addOverlay, clearOverlays, onOverlayPointerDown, onResizePointerDown } =
    useImageOverlay(layout, { spreadIndex, onReflow: setSpread });
  const overlay = currentImages[0];

  // コンテナを測って章をレイアウト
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

  // 計測するコンテナはどの分岐でも描画するので、最初のコミットで effect が取得できる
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

### リフローをまたいで読書位置を保つ

`useChapterLayout` は、サーフェスのリサイズや組版に影響するオプション変更のたびに章をレイアウトし直します。ただし、現在のレイアウトを計測したときと同じボックスを報告するリサイズ通知ではリフローしません。book はすでに導出した改行ヒントを再利用するので、アナライザーが再実行されることはありません。ただし結果は新しい `ChapterLayout` インスタンスになり、下流の見開きインデックスは 0 に戻ります。フックは次の 3 段階で読書位置を引き継ぎます。Vue のコンポーザブルもまったく同じ形です。

- `capturePosition(layout)` はリフロー直前に差し替えられるレイアウトを受け取り、残すアンカー（または `null`）を返します。内容の切り替えに伴う空白化した再レイアウトでは呼ばれません。
- `pendingRestore.current`（Vue では `pendingRestore.value`）は、新しいレイアウトが揃うまでそのアンカーを保持します。
- `restorePosition(layout, anchor)` を渡した場合、新しいレイアウトが揃った時点で呼ばれます（React ではコミット後、描画前）。呼ばれる時点で `pendingRestore` はすでに空です。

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
// Vue: 同じオプションで、Ref も渡せます。`layout.layout` は Ref です。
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

見開きの添字を `useSpread` が持っている場合は、1 つのオプションで済みます。`useSpread(layout, { preservePosition: true })` は、置き換えたレイアウトを旧レイアウトが表示していた本文の位置で開きます。

`restorePosition` を渡さない場合は、新しいレイアウトが揃ったあとに `pendingRestore.current`（Vue では `.value`）を自分で読み、`null` に戻します。見開きインデックスを自前のレイアウトエフェクトでリセットし、そのあとで復元したいコンポーネントにはこちらが向いています。原稿プレビュー用の `useManuscriptLayout` も同じオプションを受け取り、同じ `pendingRestore` を返します。

### useImageOverlay フック

`useImageOverlay` は見開きごとのドラッグ・リサイズ可能な画像オーバーレイを管理し、レイアウトエンジンと同期してリアルタイムのテキストリフローを行います。オーバーレイを変更するたびにその見開きを `ChapterLayout.setImages` で流し直し、レイアウトが差し替わったときにはオーバーレイを適用し直すので、リサイズのあともテキストは画像を避けて流れます。React では `margin` オプションの変更でも適用し直します。Vue のコンポーザブルはオプションを呼び出し時に一度だけ読みます。ドラッグは `isPrimaryPointerPress` が受け付ける押下（タッチ、ペン、マウスの主ボタン）でだけ始まり、`MejiroSpread` はオーバーレイ上の押下ではページをめくりません。`features.imageOverlayButton` を有効にした `MejiroReader` は、本の読み込みや章の切り替えでオーバーレイを消去します。

```ts
const nav = useSpread(layout);
const overlays = useImageOverlay(layout, {
  spreadIndex: nav.spreadIndex,
  onReflow: () => nav.refresh(),
});
```

オプション（`UseImageOverlayOptions`）:

| オプション | 型 | 説明 |
|--------|------|-------------|
| `spreadIndex` | `number` | 必須。`addOverlay` がオーバーレイを置くレイアウト上の見開き。 |
| `onReflow` | `(spread: SpreadResult) => void` | オーバーレイの変更後に流し直した見開きごとに呼ばれる。`useSpread().refresh()` と組み合わせる。既定は何もしない。 |
| `defaultWidth` / `defaultHeight` / `defaultX` / `defaultY` | `number` | 新しいオーバーレイのサイズと位置（80, 100 に 120 × 160）。 |
| `margin` | `number` | 各オーバーレイの周囲の余白。既定は book のフォントサイズ。 |

戻り値（`UseImageOverlayReturn`）:

| フィールド | 型 | 説明 |
|-------|------|-------------|
| `imagesBySpread` | `ReadonlyMap<number, readonly MultiImageItem[]>` | 見開きの添字をキーにしたオーバーレイ。 |
| `currentImages` | `readonly MultiImageItem[]` | `spreadIndex` のオーバーレイ。`MejiroSpread` の `images` に渡す。 |
| `hasOverlays` | `boolean` | どれかの見開きにオーバーレイがあるか。 |
| `addOverlay` | `(overrides?: Partial<ImageOverlayRect>) => MultiImageItem` | 現在の見開きにオーバーレイを追加する。 |
| `removeOverlay` / `updateOverlay` | `(id) => void` / `(id, rect) => void` | オーバーレイを削除する、または矩形をマージする。 |
| `clearOverlays` | `(spreadIndex?: number) => void` | すべてのオーバーレイ、または 1 つの見開きのものを削除する。 |
| `onOverlayPointerDown` / `onResizePointerDown` | `(id: string, e: PointerEvent) => void` | ドラッグ用にオーバーレイ本体へ、リサイズ用に角のハンドルへ付ける。 |

### MejiroPage（低レベル）

低レベルの `MejiroPage` コンポーネントと手動ページ分割については、[API リファレンス](./10-api-reference.md)を参照してください。

---

## 2. Vue

### インストール

```bash
npm install @libraz/mejiro @libraz/mejiro-vue vue
```

peer dependency は `vue >= 3.3` です。

### コンポーネントの選び方

React 版と同じ階層の高レベル → 低レベル順です。`<MejiroReader>` が「リーダー全部入り」、`<MejiroEditor>` / `<MejiroManuscriptEditor>` がエディタ、`<MejiroPageView>` がページ単位の表示、`<MejiroPage>` が最低レベル（`RenderPage` を直接レンダリング）です。

### MejiroReader（フルリーダー）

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
  <button @click="jump">12 見開き目へ</button>
</template>
```

ソース指定は React 版と同じ4通り（`epub-url` / `epub` / `manuscript`（任意で `dialect`）/ 未指定で drop-zone）です。位置 props は `v-model:chapter-index`、`v-model:spread-index`、`v-model:anchor` で結べます。React と同じく、`update:` イベントを購読せずに結んだ値は開始位置にすぎません。`MejiroReaderHandle` は React 版と同じシグネチャを公開しているため、メソッド一覧は [React 側の表](#mejiroreader-の-imperative-handle) を参照してください。Vue 版では `ref` の `.value` 経由で呼び出します。

読書位置の永続化は React 版と同じ方法で行います。`useReadingPosition` が保存する `ReadingAnchor` を `anchor` に結び、移動のたびに保存します。見開き番号はリフローで変わるため、保存形式には使えません。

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

[リーダーの機能](#リーダーの機能) は Vue でも同じ props です。`preferences` は `v-model:preferences` で結び、React の `onPageGeometryChange` は `update:pageGeometry` イベントになります。`MejiroPageTurn` は行き先とめくれ面を `destination` と `flap` スロットで受け取り、残りは `usePageTurn` から `v-bind="pageTurn.layerProps.value"` で渡します。文脈を受け取るスロットは型付きなので、テンプレートから渡される値の形が分かります。`update:preferences` を購読しなければ、`preferences` はマウント時に 1 回だけ読みます:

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

[しおり・検索・選択](#しおり検索選択) も Vue で同じ props を取り、コールバックはイベントになります: `bookmark-add`、`bookmark-remove`、`selection-action`、`annotation-add`、`annotation-update`、`annotation-remove`。React でコールバックを渡したときだけ描く操作（追加・削除のボタン、マーカーとメモの項目、マーカーのメニュー）は、そのイベントを購読している間だけ描きます。`useBookmarks` と `useAnnotations` は一覧を ref で返します:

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

[リーダーの設定を保存する](#リーダーの設定を保存する) も同じです。`readerProps` は読み取り専用の ref で `v-bind` に渡し、リスナーは `onUpdate:options`、`onUpdate:preferences`、`onUpdate:pageGeometry` なので、`options` も `preferences` と同じく `update:options` イベントで controlled になります。`useCompactViewport()` は読み取り専用の ref を返し、`defaults` には getter を渡せます:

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

`useBookmarks`、`useAnnotations`、`useReadingPosition` も同じように `readerProps` の ref を返し（`v-bind="marks.readerProps.value"`）、リスナー名はリーダー自身のもの（`onBookmarkAdd`、`onAnnotationAdd`、`'onUpdate:anchor'`）です。

[組版の設定と読書補助](#組版の設定と読書補助) も Vue で同じように使えます。`letterSpacing` と `showRuby` は `options` に、`autoTurnSeconds` は `v-model:preferences` の値に入れ、`:features="{ readAloud: true }"` で読み上げのボタンが出ます。自動めくりが自ら止まったときは、新しい preferences が `update:preferences` で届きます。`useReadAloud` と `useAutoTurn` は同じオプションを取ります。`lang`、`rate`、`intervalSeconds`、`paused` には ref や getter も渡せ、戻り値の `supported`、`speaking`、`paused`、`running` は読み取り専用の ref です。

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

### MejiroPageView（推奨）

React 版と同じ機能を使えます。通常の CSS `writing-mode` 表示と、スロットベースの絶対配置表示を自動で切り替えます。

Props:

| Prop | 型 | 説明 |
|------|------|-------------|
| `result` | `PageResult` | 必須。`layout.getSpread()` から取得したページデータ。 |
| `layout` | `ChapterLayout` | `layout.typography` から `fontFamily`、`lineSpacing`、`letterSpacing` の既定値を与える。 |
| `fontFamily` | `string` | スロットベースレンダリング用のフォントファミリー。 |
| `lineSpacing` | `number` | スロットベースレンダリング用の行間倍率。 |
| `letterSpacing` | `number` | 字間（em）。ページに `--mejiro-letter-spacing` として設定します（0 のときは設定しません）。既定は `layout.typography.letterSpacing`。 |
| `slotMode` | `boolean` | スロットベースレンダリングを強制。 |

### Vue の例

`MejiroBook`、見開きナビゲーション、画像オーバーレイを組み合わせたコンポーネント例です。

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

// 画像オーバーレイ: 変更のたびに周囲の本文を再流し込みします（layout と spreadIndex は Ref）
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

### useImageOverlay コンポーザブル

オプションと戻り値のキーは React のフックと同じです。`layout` と `options.spreadIndex` は値、`Ref`、getter のいずれでも受け取り、`imagesBySpread`・`currentImages`・`hasOverlays` は ref で返します。その他のオプションは一度だけ読みます。

```ts
const nav = useSpread(layout);
const overlays = useImageOverlay(layout, {
  spreadIndex: nav.spreadIndex,
  onReflow: () => nav.refresh(),
});
overlays.addOverlay();
```

### MejiroPage（低レベル）

低レベルの `MejiroPage` コンポーネントと手動ページ分割については、[API リファレンス](./10-api-reference.md)を参照してください。

---

## 3. MejiroEditor と MejiroManuscriptEditor の使い分け

「投稿サイトに採用する」観点で **どちらのエディタを選ぶか** を整理した表です。フレームワークを問わず同じ判定基準で選べます。

| 観点 | `MejiroEditor` | `MejiroManuscriptEditor` |
|---|---|---|
| 入力 | 既存の EPUB（URL `epubUrl` またはドロップしたファイル。バッファは編集可能な書籍にパースされる） | 原稿テキスト（章の `body` 配列） |
| 編集の単位 | 段落・インライン注釈（ルビ等）・画像差し込み | 章本文（mejiro 記法のテキスト）・タイトル・著者・カバー |
| 出力 | 編集後の EPUB（バイト） | 原稿チャプター配列 → EPUB へエクスポート |
| 状態管理フック | `useEditableEpub` | `useManuscriptDraft` |
| プレビュー | 段落単位のリスト + Reader 同期 | 章単位のテキストエディタ + 装飾付き `MejiroReader` |
| ノーテーション補助 | 段落の選択範囲にルビ／注釈を当てる。場面転換はテキストを持たないため、場面転換を選択している間はテキスト欄が読み取り専用になり、テキストとルビの適用ボタンは無効になる | `MejiroNotationHighlighter` 連携のテキストエディタ・圏点／TCY／em／strong ボタン。これらの記法を認識するのは `mejiro` 方言だけなので、ボタンは `mejiro` 方言のときだけ表示される |
| 想定ユースケース | 既刊 EPUB の校正・差し替え、編集者向けワークフロー | 新規執筆、小説投稿サイト、原稿アップロード → 公開 |
| ヘッドレス分解 | `useEditableEpub` で UI を自前化可 | `useManuscriptDraft` + `MejiroReader(manuscript=...)` で UI 自前化可 |
| controlled モード | `useEditableEpub` のセレクション等を外部 state に同期 | `title` / `author` / `cover` をそれぞれ controlled prop 化可（React: `onXxxChange` を渡す／ Vue: `v-model:xxx`） |

判断のショートカット:

- **「すでに EPUB を出版済みで、後から本文を直したい」** → `MejiroEditor`
- **「新規執筆／投稿フォームから連載 → 公開」** → `MejiroManuscriptEditor`
- **「サイト側でタイトル・著者欄を別の場所で編集している（メタデータは外部 state）」** → `MejiroManuscriptEditor` を controlled モードで使う

### MejiroManuscriptEditor の controlled モード

`title` / `author` / `cover` / `chapters` は uncontrolled（初期値）と controlled（親が所有）のどちらとしても使えます。`onXxxChange`（React）または `v-model:xxx`（Vue）を付けると controlled に切り替わり、親が prop を更新するまで入力値は親側の値に追従します。

これは両パッケージのすべての値の prop に共通する規則で、prop は開始値、ハンドラが controlled にするものです。一般的な `value` + `onChange` / `defaultValue` の分け方とは異なります。たとえば別の画面で編集するタイトルのように、1 つのフィールドだけをホストが引き取っても、他のフィールドは uncontrolled の既定のままにでき、値ごとの prop 名も 1 つで済むようにするためです。

```tsx
// React: 投稿フォームの状態と統合する例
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
<!-- Vue: v-model パターン -->
<MejiroManuscriptEditor
  v-model:title="title"
  v-model:author="author"
  v-model:cover="cover"
/>
```

ハンドラを付けなければ、そのフィールドはエディタ内部で状態管理されます。

---

## 4. スタイリング

`MejiroPageView` と `MejiroPage` は、どちらも `mejiro-` プレフィックス付きの CSS クラスを使います。必要に応じてスタイルシートで上書きできます。

```css
/* ページ背景のカスタマイズ */
.mejiro-page {
  background: #f5f0e8;
  padding: 2em;
}

/* 段落間隔のカスタマイズ。
   vertical-rl ではブロック開始側が右側なので、段落前の間隔は margin-right です。
   margin-left を上書きしても既存の間隔は変わらず、反対側に余白が足されるだけです。 */
.mejiro-paragraph {
  margin-right: 0.6em;
}

/* 見出しスタイルのカスタマイズ。見出しのサイズと前後の間隔は
   --mejiro-paragraph-scale に従うので、font-size ではなくスケールを変えます。 */
.mejiro-paragraph--heading {
  color: #333;
}

/* renderEpubStatic の出力は見出しサイズをスタイルシートから受け取ります。 */
.mejiro-page--static .mejiro-paragraph--h1 {
  --mejiro-paragraph-scale: 1.8;
}

/* ルビサイズのカスタマイズ */
.mejiro-page rt {
  font-size: 0.45em;
  color: #666;
}
```

`ChapterLayout` から作ったページの見出しサイズは、スタイルシートでは決まりません。ページコンポーネントがレイアウトの計測に使ったスケールを `--mejiro-paragraph-scale` としてインラインで設定するためです。サイズは book オプションの `headingScale` / `headingStyles` で変えてください。そうすれば計測と描画が食い違いません。

### CSS カスケードレイヤー（ホスト側リセットがリーダー UI を壊しうる）

リーダーの UI スタイルシート（`MejiroReader` のヘッダ・設定パネル・コントロール）は CSS カスケードレイヤー内で出荷されます。

```css
@layer mejiro.base, mejiro.chrome, mejiro.print;
```

レイヤー化のおかげで、ホスト側の**レイヤー外**スタイルから詳細度の戦いなしに mejiro の UI を上書きできます（レイヤー外の宣言は常に勝つ）。ただしこの優先順位は逆にも働きます。ホストアプリのレイヤー外の**グローバルリセット**もまた、詳細度に関係なく mejiro のレイヤー内ルールに勝ってしまいます。VitePress・normalize.css・Tailwind の preflight はいずれも次のようなリセットを出荷します。

```css
button, input, optgroup, select, textarea { padding: 0; ... }  /* レイヤー外 */
```

これは設定パネルの `<select>` のドロップダウン矢印用に mejiro が確保している padding を剥がし、矢印が選択肢のテキストに重なってしまいます。mejiro はコントロールが依存する最小限のボックスモデルを `!important` で再宣言してこれに耐えていますが、きれいに埋め込むための一般的な指針は、**自前のリセットもレイヤーに入れる**ことです。そうすればリセットがすべてを踏み潰すのではなく、カスケード順序に従って参加します。

```css
@layer reset, mejiro, app;

@layer reset {
  /* normalize / preflight / 自前リセットはここに */
}
```

リセットを `mejiro` より前のレイヤーに置けば、リーダーの UI スタイルが意図どおり勝ち、`app` レイヤーからはさらにその上で上書きできます。

### ページフローへの埋め込み（`fit="width"`）

デフォルトの `MejiroReader` はコンテナの高さいっぱいに広がる（`fit="fill"`）ため、コンテナに明示的な高さが必要です。ブログ記事やドキュメントページなど通常のドキュメントフローに高さ計算なしで置きたい場合は `fit="width"` を使います。リーダーは計測した幅とページのアスペクト比から自分の高さを導出し、見開きがレターボックスなしで端まで埋まります。指定するのは幅だけです。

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

### ページ番号（`pageNumbers`）

見開きの各ページは、柱（ランニングヘッド）にそのページ自身のノンブルを表示します（右ページが奇数、左ページが偶数）。どのページに番号を出すかは `pageNumbers` で切り替えます。設定はすべてのリーダーモードに効きます。`mode="scroll"` でも同じ規則（先頭ページが右）でページ番号を付け、`features.pageIndicator` の表示も出ます。

| 値 | 効果 |
|---|---|
| `'both'` | 全ページに番号（デフォルト）。 |
| `'right'` | 右ページのみ。 |
| `'left'` | 左ページのみ。 |
| `'none'` | 番号を非表示。`features.pageIndicator` の「n / total」表示は独立しています。 |

```tsx
// React
<MejiroReader epubUrl="/book.epub" pageNumbers="right" />
```

```vue
<!-- Vue -->
<MejiroReader epub-url="/book.epub" page-numbers="right" />
```

---

## 5. フルカスタムエディタを組む

`MejiroManuscriptEditor` は便利な完成品ですが、投稿サイトに本格採用するなら **プリミティブから組み立てる**のが筋です。以下の素材を組み合わせれば EPUB を経由しない原稿エディタが書けます。

| 必要なもの | API |
|---|---|
| 原稿の状態管理 (章配列・autosave) | `useManuscriptDraft({ onAutosave, autosaveDebounceMs })` |
| 1 章をプレビュー用にレイアウト | `useManuscriptLayout(book, chapter, surfaceRef, { dialect })` |
| 装飾付きプレビュー (チャプタナビ・設定込み) | `<MejiroReader manuscript={chapters} dialect="mejiro" />` |
| 自前 textarea のルビ/圏点ハイライト | `<MejiroNotationHighlighter value onValueChange />` |
| 完成時の EPUB 書き出し | `EpubProject.fromManuscript(...).export(...)` |

### MejiroReader を原稿でそのまま駆動する

EPUB の ZIP 経由を完全に外す最短経路です。`manuscript` を渡すだけで、装飾付きの Reader が直接プレビューになります。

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

### `useManuscriptLayout` で MejiroSpread を直接動かす

Reader のクロームを切って、見開きだけ自分の UI に埋め込みたいときに使います。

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

### 原稿入力 textarea にルビ可視化を載せる

`MejiroNotationHighlighter` は textarea 背後にオーバーレイを置き、ルビ/圏点/縦中横/em/strong/リンク/脚注の各トークンを背景色で示します。textarea は完全にインタラクティブなまま使えます。`onValueChange` は新しいテキストを受け取り、それ以外の textarea の属性は（ネイティブの `onChange` も含めて）textarea に届きます（Vue では `v-model:value` を使い、属性はそのまま透過します）。

```tsx
import { MejiroNotationHighlighter } from '@libraz/mejiro-react';
import { useState } from 'react';

function Notation() {
  const [text, setText] = useState('｜漢字《かんじ》のルビ例です。');
  return <MejiroNotationHighlighter value={text} onValueChange={setText} dialect="mejiro" />;
}
```

トークンの色は CSS 変数ではなく、`data-token` 属性セレクタに対する `background` 宣言です。同じセレクタを（`mejiro-editor.css` のレイヤーに勝つよう、レイヤー外の規則として）再宣言して上書きします。

```css
.mejiro-notation-token[data-token="ruby"] { background: rgba(255, 200, 200, 0.55); }
```

`data-token` の値は `ruby` / `emphasis` / `tcy` / `em` / `strong` / `link` / `footnote` です。`.mejiro-notation-token` 自体は `border-radius` だけを設定しています。

## 6. 章ハイライト / コメント / しおり

`useAnnotations` と `MejiroReader` の `annotations` prop を組み合わせると、永続化付きハイライトを 10 行ほどで実装できます。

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

`annotations` は `ReaderAnnotation`（`{ chapterIndex, start, end, color?, id?, note? }`）の配列です。Reader は現在の章のエントリだけを `ChapterLayout.selectionRects` でハイライト矩形に変換し、`MejiroSpread` に渡します。タップや一覧の対象になるのは `id` を持つエントリだけです。`storage` オプションは `useReadingPosition` と同じインターフェースなので、`localStorage` をサーバー側のストアに差し替えるだけで済みます。紙面からマーカーやしおりを作成・編集・削除できるようにするには、[しおり・検索・選択](#しおり検索選択) のコールバックを結びます。`useBookmarks` は同じオプションでしおりを保存し、下と同じ `onBookmarksChange` / `serializeBookmarks` の組み合わせが使えます。

サーバーと非同期に同期するには、`onAnnotationsChange` で変更を 1 件ずつ転送します。`onAnnotationsChange` は `add` / `remove` / `update` / `clear` の直後に同期的に呼ばれ、初回のハイドレーションと `key` の変更では呼ばれません。空のリストへの `clear()` は何もせず、`onAnnotationsChange` も呼ばれません。読書位置と同様に、送信するバイト列は `serializeAnnotations` で作ってください。次回の訪問時に `parseAnnotations` がそのまま受け付けます。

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

## 関連ドキュメント

- [はじめに](./01-getting-started.md) -- インストールと基本的な使い方
- [Book API](./10-api-reference.md) -- MejiroBook、ChapterLayout、画像回り込み
- [ページ分割とレンダリング](./07-pagination-and-rendering.md) -- 低レベルの paginate、buildRenderPage、CSS
- [API リファレンス](./10-api-reference.md) -- 公開 API 一覧
