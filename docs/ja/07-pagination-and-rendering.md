# ページ分割とレンダリング

> **ヒント:** ほとんどのアプリケーションでは、`@libraz/mejiro/book` の [`MejiroBook`](10-api-reference.md) から使うのがおすすめです。レイアウト、ページ分割、画像回り込みを 1 つの高レベル API で扱えます。このページの手動パイプラインは、より細かく制御したい場合に使います。

行分割が終わったあとの流れは次のとおりです。

1. 段落メジャーの構築（行送り、間隔）
2. ページ分割 -- 行を固定サイズのページへ割り当てる
3. レンダーページの構築 -- ページスライスを表示用データに変換する
4. DOM への描画（vanilla JS、React、Vue）

このページではステップ 1〜3 と vanilla DOM での表示を説明します。React / Vue コンポーネントは [React と Vue](./08-react-and-vue.md) を参照してください。

## 1. RenderEntry

`RenderEntry` は、レイアウト結果をレンダリング処理へ渡すための中間データです。`MejiroBrowser.layoutParagraphs()` の出力から段落ごとに 1 つ作ります。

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

| フィールド | 型 | 説明 |
|-------|------|-------------|
| `chars` | `readonly string[]` | 段落テキストを Unicode コードポイント単位で分けた配列です。`breakPoints` が指すコードポイントの位置と一致します。異体字セレクタや結合文字も独立した要素になりますが、改行位置がそれを基底文字から切り離すことはありません。 |
| `breakPoints` | `Uint32Array` | 行分割アルゴリズムによる分割位置。 |
| `inlineAnnotations` | `readonly InlineAnnotation[]` | この段落のルビ・圏点・縦中横・リンク等の注釈。 |
| `kind` | `ParagraphKind \| undefined` | 段落の構造種別（`'body'` / `'heading'` / `'blockquote'` / `'sceneBreak'` / `'pre'` / `'figure'`）。ページ分割を越えて `RenderParagraph.kind` に残り、`mejiro-paragraph--*` クラスの選択に使われる。既定は `'body'`。 |
| `headingLevel` | `HeadingLevel \| undefined` | 見出しレベル（1〜6）。レベル別の `headingStyles` はこの値で引くため、渡さないと見出しが全て同じ大きさになり、クラスも汎用の `--heading` 修飾子に落ちる。 |

## 2. buildParagraphMeasures()

`RenderEntry` を、`paginate()` に渡す `ParagraphMeasure[]` へ変換します。見出しと本文の違いを考慮して、行送り（フォントサイズ x 行間倍率）と段落間の間隔を計算します。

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

| オプション | 型 | デフォルト | 説明 |
|--------|------|---------|-------------|
| `fontSize` | `number` | （必須） | 基準フォントサイズ（px）。 |
| `lineSpacing` | `number` | `DEFAULT_LINE_SPACING`（1.8） | 行間の倍率。ルビまたは傍点を含む段落は、この値にかかわらず 1 行あたり最低 `1.5`em を確保します。ブラウザがそのような行を描く高さに合わせた値です。 |
| `headingScale` | `number` | `1.4` | 見出しフォントのスケール。レベルのない見出しはこの値をそのまま使う（`16 * 1.4 = 22.4`）。レベル 1〜6 は `DEFAULT_HEADING_STYLES` のサイズ（1.6 / 1.4 / 1.2 / 1.1 / 1 / 1。スタイルシートが描くサイズと同じ）をこの値に比例して拡縮するので、`2.8` にすると全レベルが 2 倍になる。レベル別の `headingStyles` の `scale` が優先される。 |
| `paragraphGapEm` | `number` | `0.4` | 本文段落前の間隔（em単位）。 |
| `headingGapEm` | `number` | -- | 見出し段落後の間隔（em 単位）。`headingStyles` で上書きしていない全レベルに効く。未指定なら各レベルが `DEFAULT_HEADING_STYLES` の間隔（1.4 / 1.2 / 1 / 0.8 / 0.6 / 0.6。スタイルシートも同じ値を描く）を使い、レベルのない見出しは `1.2` になる。 |
| `headingStyles` | `Record<number, HeadingStyle>` | -- | 見出しレベル（1〜6）をキーに `scale` と `gapAfterEm` を上書きする。指定しなかったレベルは既定値のまま。 |

### ParagraphMeasure

返される各 `ParagraphMeasure` には次の情報が入ります。

| フィールド | 型 | 説明 |
|-------|------|-------------|
| `lineCount` | `number` | 行数（`breakPoints.length + 1`）。 |
| `linePitch` | `number` | ブロック方向における各行のサイズ（px）。本文は`fontSize * lineSpacing`、見出しは`headingFontSize * lineSpacing`。 |
| `gapBefore` | `number` | この段落の前の間隔（px）。同梱スタイルシートが描くマージンと一致します。前の段落が見出しならその見出しの後間隔、引用なら `1em`、それ以外は段落自身の種別の間隔（引用 `0.8em`、場面転換 `1.2em`、図 `1em`）か `paragraphGap`。どれも基準フォントサイズの em 単位です。ページ先頭の段落では無視されます。 |
| `keepWithNext` | `true` または省略 | 見出しに付きます。`paginate()` は見出しを、次の段落の 1 行目と同じページに置きます。 |

## 3. paginate()

固定サイズのページへ段落の行を割り当てます。ページ境界では、必要に応じて段落を途中で分割します。`keepWithNext` の付いた段落はページの最終列に取り残されません。次の段落の 1 行目が次ページに送られる場合は、その段落（章題に節見出しが続くような連続した見出しはまとめて）も次ページへ移します。ただし、移しても 1 行目と同じページに収まらない場合は移しません。

<!-- doc-example: 07-walkthrough.ts#paginate -->
```ts
import { paginate } from '@libraz/mejiro';

const pages = paginate(400, measures);

// pages[0] = [{ paragraphIndex: 0, lineStart: 0, lineEnd: 5 }, ...]
// pages[1] = [...]
```

### パラメータ

| パラメータ | 型 | 説明 |
|-----------|------|-------------|
| `pageBlockSize` | `number` | 各ページのブロック方向の利用可能サイズ（px）。vertical-rlの場合、これはページの**幅**（列は右から左に流れます）。 |
| `paragraphs` | `ParagraphMeasure[]` | 各段落のメジャー。 |

### 戻り値: `PageSlice[][]`

ページの配列で、各ページは段落スライスの配列を含みます。

```ts
interface PageSlice {
  paragraphIndex: number;  // entries配列内のインデックス
  lineStart: number;       // 開始行（0始まり）
  lineEnd: number;         // 終了行（排他的）
}
```

ページ境界をまたぐ段落は、2つの`PageSlice`エントリを生成します。各ページに1つずつ、異なる`lineStart`/`lineEnd`の範囲を持ちます。

## 4. buildRenderPage()

ページスライスと `RenderEntry` を、フレームワークに依存しない `RenderPage` データ構造へ変換します。React、Vue、vanilla DOM などからそのまま表示に使えます。

<!-- doc-example: 07-walkthrough.ts#render-page -->
```ts
import { buildRenderPage } from '@libraz/mejiro/render';

const renderPage = buildRenderPage(pages[0], entries);
```

### RenderPage構造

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

各行はセグメントに分割されます。`text` はプレーンテキスト、`ruby` は親文字を `text` に、ルビ（ふりがな）の読みを `rubyText` に持ち、その他のセグメントは傍点、縦中横、意味的な強調、リンク、脚注参照を表します。

`text` はその範囲の内容を平坦化した文字列で、`children` は同じ範囲を内側の注釈（傍点の中のルビ、リンクの中の縦中横など）ごとに入れ子で表します。描くのはどちらか一方だけで、両方を描くと文字が二重に出ます。`children` がある場合は、親の `text` ではなく children を描画してください。プレーンテキストだけが必要な描画では `text` を読み、`children` は無視します。`segmentToInlineNode()` を使えばこの選択を任せられます。

## 5. mejiro.css

レイアウトに必要なCSSです。アプリケーションでインポートしてください。

```ts
import '@libraz/mejiro/render/mejiro.css';
```

### CSSクラス

| クラス | 用途 |
|-------|---------|
| `.mejiro-page` | ルートコンテナ。`writing-mode: vertical-rl; width: 100%`を設定。 |
| `.mejiro-paragraph` | 段落ブロック。段落ごとに新しい列から始まる。`writing-mode: vertical-rl; display: block; white-space: nowrap; font-size: calc(var(--mejiro-paragraph-scale) * 1em); margin-right: calc(0.4em / var(--mejiro-paragraph-scale))`。本文ではスケールは `1`。段落のマージンはすべてこのスケールで割るので、見出しでも間隔はページの基準 em のままになる。 |
| `.mejiro-paragraph:first-child` | 最初の段落のブロック開始側マージンを除去（`margin-right: 0`）。 |
| `.mejiro-paragraph--heading` | 見出しスタイル。`--mejiro-paragraph-scale: 1.4; font-weight: 700; height: 100%`。`--h1`〜`--h6` はスケールをそれぞれ既定の見出しサイズ 1.6 / 1.4 / 1.2 / 1.1 / 1 / 1 にする。`ChapterLayout` が作るページは各見出しを計測したスケールを `RenderParagraph.scale` に持ち、ページコンポーネントがそれをインラインの `--mejiro-paragraph-scale` に設定する。そのため既定外の `headingScale` や `headingStyles` も計測どおりのサイズで描かれる。 |
| `.mejiro-paragraph--heading + .mejiro-paragraph` | 見出し後の間隔（`margin-right: calc(1.2em / var(--mejiro-paragraph-scale))`、基準 em で 1.2）。 |
| `.mejiro-paragraph--pre` | 整形済みの段落。設定するのは `white-space: pre` だけで、書体は本文のままです。 |
| `.mejiro-page--static .mejiro-paragraph` | 行ごとの改行を持たない `renderEpubStatic()` の出力に付く。`display: block; white-space: normal` で、段落はページ内で折り返す。`pre` 段落は `white-space: pre` のまま。 |
| `.mejiro-page ruby` | `ruby-align: center`。 |
| `.mejiro-page rt` | `font-size: 0.5em; font-weight: 400`。 |

段落間の間隔を `margin-right` で宣言しているのは、`vertical-rl` ではブロック開始側が右側になるためです。カラムは右から左へ流れるので、段落の「前」の間隔はその右側に入ります。`margin-left` を上書きしても既存の間隔は変わらず、反対側に別の余白が足されるだけになります。

## 6. Vanilla DOM で表示する

フレームワークを使わずに、`RenderPage` を DOM へ描画する例です。`mejiro-paragraph--*` 修飾子の出所は `paragraphClassName()` に一本化されているので、これを使えばクライアント描画と `renderEpubStatic()` のクラス列が一致します。

<!-- doc-example: 07-render-dom.ts#render-page -->
```ts
import { paragraphClassName, type RenderPage } from '@libraz/mejiro/render';

function renderPageToDOM(container: HTMLElement, page: RenderPage): void {
  container.replaceChildren();
  container.classList.add('mejiro-page');

  for (const paragraph of page.paragraphs) {
    const div = document.createElement('div');
    div.className = paragraphClassName(paragraph.kind, paragraph.headingLevel);
    // レイアウトが計測した見出しサイズ（スタイルシートの既定と異なる場合）。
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

`segmentToInlineNode()`（`@libraz/mejiro/render` から export）は、`RenderSegment` の全バリアントを、入れ子の `children` や安全でないリンク URL（アンカーだけを外します）まで含めて解決し、フレームワーク非依存の小さな要素記述に変換します。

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

セグメント種別ごとの出力は次のとおりです。

| セグメント種別 | 出力 |
|--------------|------|
| `text` | テキストノード |
| `ruby` | `<ruby>base<rt>rubyText</rt></ruby>` |
| `emphasis` | `<span class="mejiro-emphasis mejiro-emphasis--sesame">`（`--dot` / `--circle` も同様） |
| `tcy` | `<span class="mejiro-tcy">` |
| `em` | `<em>` |
| `strong` | `<strong>` |
| `link` | `<a href>`（`title` は任意）。サニタイザに弾かれた URL は `<a>` だけを外し、中身は残します（1 ノードならそのまま、複数なら素の `<span>` でまとめます） |
| `footnote-ref` | `<a class="mejiro-footnote-ref" href="#noteId">` |

`segment.type` で自前に分岐しても構いませんが、その分岐は全バリアントを網羅する必要があります。`text` と `ruby` の 2 分岐だけにすると、傍点・縦中横・リンク・脚注参照が `<ruby>undefined<rt>undefined</rt></ruby>` として出力されます。

## 7. 完全な例

テキストから表示用ページを作るまでの一連の流れです。

<!-- doc-example: 07-pipeline.ts#pipeline -->
```ts
import { paginate } from '@libraz/mejiro';
import { DEFAULT_HEADING_STYLES } from '@libraz/mejiro/book';
import { MejiroBrowser } from '@libraz/mejiro/browser';
import { buildParagraphMeasures, buildRenderPage, type RenderEntry } from '@libraz/mejiro/render';
import '@libraz/mejiro/render/mejiro.css';

// 1. MejiroBrowserインスタンスを作成
const fontSize = 16;
const mejiro = new MejiroBrowser({
  fontFamily: '"Noto Serif JP"',
  fontSize: fontSize,
});

// 2. 章をレイアウト。レベル 1 の見出しは buildParagraphMeasures() が計測する
// サイズ（倍率を整数ピクセルに丸めたもの）で改行する
const headingSize = Math.round(fontSize * (DEFAULT_HEADING_STYLES[1].scale ?? 1));
const result = await mejiro.layoutParagraphs({
  paragraphs: [
    { text: '第一章', fontSize: headingSize },
    { text: '吾輩は猫である。名前はまだ無い。どこで生れたかとんと見当がつかぬ。' },
  ],
  lineWidth: mejiro.verticalLineWidth({ containerHeight: 600 }),
});

// 3. RenderEntry を作る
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

// 4. 段落メジャーを作り、ページ分割する
const measures = buildParagraphMeasures(entries, {
  fontSize,
  lineSpacing: 1.8,
});
const pages = paginate(400, measures);

// 5. 各ページを描画。見出しは改行したときのサイズで描く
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

## 関連ドキュメント

- [ブラウザ統合](./05-browser-integration.md) -- MejiroBrowser、フォント計測、layoutChapter
- [EPUB](./06-epub.md) -- EPUB解析とルビ抽出
- [React & Vue](./08-react-and-vue.md) -- レンダリング用フレームワークコンポーネント
- [コアコンセプト](./02-core-concepts.md) -- アーキテクチャ、データフロー、TypedArrays
