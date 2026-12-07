# ブラウザ統合

このページでは、ブラウザ向けのレイヤーである `@libraz/mejiro/browser` を説明します。フォントの読み込み、文字幅の計測、ブラウザ上での縦書きレイアウト補助を担当します。

## 1. MejiroBrowserクラス

`MejiroBrowser` は、ブラウザ上でレイアウトするときの基本 API です。フォント読み込み、文字幅キャッシュ、改行計算への橋渡しを行います。インスタンスを使い回すと、文字幅キャッシュも再利用できます。

```ts
import { MejiroBrowser } from '@libraz/mejiro/browser';

const mejiro = new MejiroBrowser();
```

コンストラクタオプションを渡すと、以降のレイアウト呼び出しで使うデフォルト値を設定できます。

```ts
const mejiro = new MejiroBrowser({
  fontFamily: '"Noto Serif JP"',
  fontSize: 16,
  strictFontCheck: false,
});
```

### コンストラクタオプション (`MejiroBrowserOptions`)

| オプション | 型 | 説明 |
|--------|------|-------------|
| `fontFamily` | `FontFamily` | すべてのレイアウトに適用されるデフォルトのフォントファミリー。 |
| `fontSize` | `number` | すべてのレイアウトに適用されるデフォルトのフォントサイズ（px単位）。 |
| `strictFontCheck` | `boolean` | `true` の場合、指定したファミリーがホストの既定フォントと同じ幅で計測される（フォールバックしている）と、`layout()`・`layoutParagraphs()`・`preloadFont()` がエラーで reject します。`false`（既定）では、フォントの読み込みに失敗してもエラーにはならず、ホストが実際に選んだフォントでレイアウトを続けます。 |
| `onFontsLoaded` | `() => void` | ホストが新しいフォントの読み込み完了を通知し、幅キャッシュを消去した後に呼ばれます。それ以前に計測した結果はフォールバックの幅を含んでいる可能性があるため、ここでレイアウトし直してください。 |

`fontFamily` と `fontSize` を設定しておくと、個別の `layout()` や `layoutParagraphs()` ではそれらを省略できます。空の `fontFamily` にはコンストラクタが `TypeError` を、正の有限数でない `fontSize` には `RangeError` を投げます。

## 2. フォント読み込み

正確に文字幅を測るには、対象フォントが読み込まれている必要があります。`MejiroBrowser` は `layout()` / `layoutParagraphs()` の中でフォントを自動読み込みしますが、初回レイアウトの待ち時間を減らしたい場合は、事前にプリロードできます。

```ts
await mejiro.preloadFont('"Noto Serif JP"', 16);
```

インスタンスにフォントの値がすでに設定されている場合は、引数なしで`preloadFont()`を呼び出せます:

```ts
await mejiro.preloadFont();
```

内部的には、`preloadFont()`は`FontLoader`クラスに処理を委譲し、`document.fonts.load()`を呼び出して指定されたフォントがCanvas計測で利用可能であることを保証します。

`preloadFont()` は `layout()` と同じ `strictFontCheck` の判定を行います。判定はラテン文字の字幅を比べるため、`strictFontCheck` が有効なときは判定の前にそのファミリーのラテン文字の範囲も読み込みます。計測するテキストの範囲は読み込めていてラテン文字のグリフを持たないファミリーは、フォールバック扱いになりません。ブラウザ外（`document.fonts` がない環境）では、フォント読み込みは待たずに完了します。

`MejiroBrowser` は新しいフォントが届いたときに幅キャッシュを消去するため、`document.fonts` を購読しています。使い終わったインスタンスは `dispose()` を呼んで購読を解除してください。解除後もインスタンスは使え、次のレイアウトで再び購読します。`MejiroBook.dispose()` はブックに対して同じことを行い、`useMejiroBook` はアンマウント時にこれを呼びます。

## 3. 文字幅計測

`CharMeasurer`は`Canvas.measureText()`を使用して文字幅を計測します。計測された幅は2階層のマップ構造を持つ`WidthCache`に保存されます:

```
Map<fontSpec, Map<codepoint, width>>
```

- 指定フォントでの文字の初回計測時に`Canvas.measureText()`が呼び出されます。
- 同じ文字とフォントの後続の参照では、キャッシュされた値が即座に返されます。
- `fontSpec`は`'16px "Noto Serif JP"'`のようなCSSフォント指定文字列です。

フォントの変更時やメモリ解放のためにキャッシュをクリアできます:

```ts
mejiro.clearCache();                          // すべてのキャッシュされた幅をクリア
mejiro.clearCache('16px "Noto Serif JP"');    // 特定のフォントのみクリア
```

## 4. layout() -- 単一段落

`layout()`は単一の段落テキストをレイアウトします。フォントを読み込み（まだ読み込まれていない場合）、文字幅を計測し、改行位置を計算します。

<!-- doc-example: 05-browser-layout.ts#layout -->
```ts
const result = await mejiro.layout({
  text: '吾輩は猫である。名前はまだ無い。',
  fontFamily: '"Noto Serif JP"', // MejiroBrowser に fontFamily を指定していれば省略可
  fontSize: 16, // MejiroBrowser に fontSize を指定していれば省略可
  lineWidth: verticalLineWidth({ containerHeight: 600, fontSize: 16 }),
  kinsoku: 'strict',
  enableHanging: true,
  inlineAnnotations: [],
  tokenBoundaries: undefined,
});
// result: BreakResult { breakPoints, hangingAdjustments, effectiveAdvances? }
```

### LayoutOptions

| フィールド | 型 | デフォルト | 説明 |
|-------|------|---------|-------------|
| `text` | `string` | (必須) | レイアウトするテキスト。 |
| `fontFamily` | `FontFamily` | インスタンスの `fontFamily` | CSSフォントファミリー。インスタンスのデフォルトを上書きします。 |
| `fontSize` | `number` | インスタンスの `fontSize` | フォントサイズ（px単位）。インスタンスのデフォルトを上書きします。 |
| `lineWidth` | `number` | (必須) | 利用可能な行幅（px単位）。 |
| `kinsoku` | `'strict' \| 'loose'` | `'strict'` | 禁則処理モード。 |
| `enableHanging` | `boolean` | `true` | ぶら下げ組みを有効にする。 |
| `inlineAnnotations` | `readonly InlineAnnotation[]` | `[]` | 文字列ベースのインデックスを使用したルビ・圏点・縦中横・リンク等の注釈。 |
| `tokenBoundaries` | `Uint32Array \| readonly number[]` | `undefined` | 改行改善のためのトークン境界インデックス。 |
| `hints` | `TypographyHints` | `undefined` | `deriveTypographyHints()` で作った改行ヒント。オフセットは NFC 正規化後のテキストを指す。 |
| `breakCost` | `BreakCostOptions` | `undefined` | ペナルティ探索の重み。`hints` に改行ペナルティが含まれていなければ効果はない。 |
| `letterSpacing` | `number` | `0` | 各文字の後ろに足す字間。`fontSize` に対する em 単位。0〜0.5 で、範囲外や有限でない値は `RangeError`、数値以外は `TypeError` で reject する。[字間](#字間) を参照。 |

## 5. layoutParagraphs() -- 複数段落

`layoutParagraphs()`は章全体を段落の列としてレイアウトします。各段落はベースのフォントファミリーとフォントサイズを上書きでき、見出しやその他のスタイルバリエーションに便利です。

<!-- doc-example: 05-browser-layout.ts#layout-chapter -->
```ts
const result = await mejiro.layoutParagraphs({
  paragraphs: [
    { text: '第一章', fontSize: 22 },
    { text: '吾輩は猫である。名前はまだ無い。' },
    {
      text: '漢字を読む',
      // 複数の親文字にかかるルビは type を指定する
      inlineAnnotations: [
        { type: 'ruby', startIndex: 0, endIndex: 2, rubyText: 'かんじ', rubyType: 'group' },
      ],
    },
  ],
  fontFamily: '"Noto Serif JP"',
  fontSize: 16,
  lineWidth: verticalLineWidth({ containerHeight: 600, fontSize: 16 }),
  kinsoku: 'strict',
  enableHanging: true,
});

// result.paragraphs[i].breakResult -- 段落iのBreakResult
// result.paragraphs[i].chars       -- string[]の文字配列
```

### ChapterLayoutOptions

| フィールド | 型 | デフォルト | 説明 |
|-------|------|---------|-------------|
| `paragraphs` | `readonly ParagraphInput[]` | (必須) | レイアウトする段落の配列。 |
| `fontFamily` | `FontFamily` | インスタンスの `fontFamily` | すべての段落に適用されるベースのフォントファミリー。 |
| `fontSize` | `number` | インスタンスの `fontSize` | すべての段落に適用されるベースのフォントサイズ。 |
| `lineWidth` | `number` | (必須) | 行幅（px単位）。 |
| `kinsoku` | `'strict' \| 'loose'` | `'strict'` | 禁則処理モード。 |
| `enableHanging` | `boolean` | `true` | ぶら下げ組みを有効にする。 |
| `breakCost` | `BreakCostOptions` | `undefined` | ペナルティ探索の重み。全段落に適用される。段落の `hints` に改行ペナルティが含まれていなければ効果はない。 |
| `letterSpacing` | `number` | `0` | 各文字の後ろに足す字間。段落ごとの文字サイズに対する em 単位。範囲と扱いは `LayoutOptions` と同じ。 |

### ParagraphInput

| フィールド | 型 | デフォルト | 説明 |
|-------|------|---------|-------------|
| `text` | `string` | (必須) | 段落テキスト。 |
| `inlineAnnotations` | `readonly InlineAnnotation[]` | `[]` | この段落のインライン注釈。 |
| `fontFamily` | `string` | (継承) | この段落のベースフォントファミリーを上書きする。 |
| `fontSize` | `number` | (継承) | この段落のベースフォントサイズを上書きする。 |
| `tokenBoundaries` | `Uint32Array \| readonly number[]` | `undefined` | トークン境界インデックス。 |
| `hints` | `TypographyHints` | `undefined` | `deriveTypographyHints()` で作った改行ヒント。オフセットはこの段落の NFC 正規化後のテキストを指す。 |

### 字間

`letterSpacing` を指定すると、測った各文字の送りに `fontSize × letterSpacing` が足されます。CSS の `letter-spacing` が各文字の後ろに空ける量と同じです。縦中横の 1 組は 1em の箱 1 つなので、字間も組の最後の文字の後ろに 1 回だけ入ります。行末の文字の後ろの字間は `lineWidth` に数えません。1 行に収まるのは、文字と文字のあいだの字間までです。行分割での扱いは [改行処理](./03-line-breaking.md#字間) で説明しています。

描画側でも同じ量を空けないと、レイアウトが決めた行の長さと実際の文字の並びが合いません。`mejiro.css` は `--mejiro-letter-spacing` カスタムプロパティから値を読み、本文の行に `letter-spacing: var(--mejiro-letter-spacing, 0)` を当てます。例外は 2 つあります。ルビ（`rt`）は行に測り込まずに親文字の脇に置くので、`letter-spacing: 0` のままです。縦中横の箱（`.mejiro-tcy`）も中は `letter-spacing: 0` で、代わりに `margin-inline-end: var(--mejiro-letter-spacing, 0)` を持ちます。箱の後ろに 1 回だけ字間が空き、レイアウトの計算と一致します。

React と Vue の `MejiroPageView`・`MejiroSpread`・`MejiroScrollView` は、`layout.typography.letterSpacing`（`letterSpacing` prop があればそちら）からこのプロパティをページの本文に設定します。ページを自前で描く場合は、行を含む要素に設定してください。

```ts
pageElement.style.setProperty('--mejiro-letter-spacing', `${letterSpacing}em`);
```

## 6. verticalLineWidth()

縦書きレイアウトで実際に使う行幅を計算します。Canvas の水平計測と CSS 縦書き表示の差を吸収するため、コンテナの高さからフォントサイズの半分を安全マージンとして差し引きます。

```ts
import { verticalLineWidth } from '@libraz/mejiro/browser';

const lineWidth = verticalLineWidth({ containerHeight: 600, fontSize: 16 });
// 返却値: 600 - 16 * 0.5 = 592
```

**計算式:** `containerHeight - fontSize * 0.5`

`MejiroBrowser`インスタンスは、`fontSize`が設定されている場合にそれを使用するメソッドとしてもこれを公開しています:

```ts
const lineWidth = mejiro.verticalLineWidth({ containerHeight: 600 });
```

## 7. layoutText() -- スタンドアロン関数

`layoutText()`は`MejiroBrowser`インスタンスの作成を必要としないワンショットのレイアウト関数です。内部で独自のメジャラーを作成するため、呼び出し間でのキャッシュはありません。

```ts
import { layoutText } from '@libraz/mejiro/browser';

const result = await layoutText({
  text: '吾輩は猫である。',
  fontFamily: '"Noto Serif JP"',
  fontSize: 16,
  lineWidth: 128,
});
```

`layoutText()` は `fontFamily` と `fontSize` を必須にした `LayoutOptions` である `LayoutTextOptions` を受け取ります。一度だけレイアウトしたい場合に便利です。何度もレイアウトする場合は `MejiroBrowser` を使ってください。幅キャッシュを再利用でき、フォント読み込みや計測の重複を避けられます。

## 8. その他のエクスポート

`@libraz/mejiro/browser`サブパスは、より低レベルのビルディングブロックもエクスポートしています:

| エクスポート | 説明 |
|--------|-------------|
| `FontLoader` | FontFace API（`document.fonts.load`）を使用した低レベルのフォント読み込み。 |
| `CharMeasurer` | `Canvas.measureText()`を使用した低レベルの文字幅計測。 |
| `MejiroError` | 引数の誤り以外の失敗を表すエラークラス。`strictFontCheck` のもとでの `font-unavailable`、`FontLoader` の `font-load-failed`、canvas が使えないときの `environment-unsupported`。 |
| `WidthCache` | `Map<fontSpec, Map<codepoint, width>>`構造の幅キャッシュ。 |
| `deriveRubyFont({ fontFamily, fontSize }, options?)` | ルビ用フォント指定を導出する（通常はベースフォントサイズの半分）。 |
| `toFontSpec(fontFamily, fontSize)` | CSSフォント指定文字列を生成する（例: `'16px "Noto Serif JP"'`）。 |

---

## 関連ドキュメント

- [はじめに](./01-getting-started.md)
- [コアコンセプト](./02-core-concepts.md)
