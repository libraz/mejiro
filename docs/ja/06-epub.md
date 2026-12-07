# EPUB解析と生成

`@libraz/mejiro/epub` は、EPUB を扱うためのエントリポイントです。EPUB ファイルを本文とインライン注釈の構造化データへ変換し、既存 EPUB の編集・書き戻しや、原稿テキストからの EPUB 3 生成にも使えます。

## parseEpub()

`parseEpub()` は EPUB 解析の基本 API です。EPUB ファイル（ZIP アーカイブ）を `BinaryInput`（`ArrayBuffer` または `Uint8Array`。Node の `Buffer` を含む）として受け取り、`EpubBook` を返します。入力はそのビューの範囲だけを読み、保持も変更もしません。

```ts
import { parseEpub } from '@libraz/mejiro/epub';

const epub = await parseEpub(epubBytes);
console.log(epub.title);   // OPFメタデータから取得した書名
console.log(epub.author);  // 著者（省略可）
console.log(epub.chapters.length);
```

## 内部フロー

`parseEpub()` は、おおまかに次の流れで EPUB を段落データへ変換します。

![parseEpub が EPUB を読む 6 ステップ: 上限を確認しながらの展開、container.xml、OPF パッケージ、spine の XHTML 文書、extractRubyContent による段落、章へのまとめ。ナビゲーション文書と NCX は章題だけを補う破線の側枝になっている](../images/epub-parse-flow-ja.svg)

処理手順は次のとおりです。

1. **ZIP 展開** -- 後述の読込上限に照らしてアーカイブを検査したうえで、JSZip で EPUB ファイルを展開します。
2. **container.xml** -- `META-INF/container.xml` を読み取り、ルートファイルパス（OPFファイル）を特定します。
3. **OPF 解析** -- OPF ファイルを解析し、メタデータ（`dc:title`、`dc:creator`）、spine（コンテンツ文書の読み順）、目次文書（EPUB 3 のナビゲーション文書と EPUB 2 の NCX）を取り出します。manifest の id から href への対応を作り、spine の itemref をファイルパスへ解決します。
4. **XHTML 抽出** -- spine の各項目について、対応する XHTML コンテンツ文書を ZIP から読み取ります。
5. **段落抽出** -- `extractRubyContent()` が各 XHTML 文書の DOM を走査し、本文テキストとルビ注釈を `AnnotatedParagraph[]` にまとめます。
6. **章としてまとめる** -- 段落を `EpubChapter` にまとめ、OPF メタデータの書名と著者を添えた `EpubBook` として返します。

章タイトルは、文書内に `id="chapter-title"` の要素があればそれを、なければ最初の `h1`、`h2`、`h3` を、それもなければ目次を使います。目次はナビゲーション文書を優先し、そこに載っていない章は NCX の `navMap` から補います。

段落が 1 つもない章は結果から除外されます。

失敗は `MejiroError` で、`code` が原因を表します。読める ZIP アーカイブでない入力は `epub-invalid-archive`、コンテナ・パッケージ文書・章が不正（または読める章がない）なら `epub-invalid-package`、下記の上限を超えたアーカイブは `epub-limit-exceeded`、DOM 実装のないホストでは `dom-unavailable` です。

```ts
import { MejiroError, parseEpub } from '@libraz/mejiro/epub';

try {
  await parseEpub(bytes);
} catch (error) {
  if (error instanceof MejiroError && error.code === 'epub-invalid-archive') {
    showMessage('EPUB ファイルではありません。');
  } else {
    throw error;
  }
}
```

解析を中断するには `signal` を渡します。`parseEpub(bytes, { signal })` はシグナルが発火すると `signal.reason` で reject します。

### 未信頼 EPUB の読込上限

`parseEpub()` と `parseEditableEpub()` は、圧縮入力サイズ、entry 数、entry ごとの展開サイズ、合計展開サイズ、圧縮率の安全な既定上限を超える archive を拒否します。信頼できる環境だけで上限を変更してください。

```ts
const epub = await parseEpub(data, {
  limits: { maxTotalBytes: 300 * 1024 * 1024 },
});
```

`DEFAULT_EPUB_PARSE_LIMITS` と `EpubParseLimits` / `EpubParseOptions` は `@libraz/mejiro/epub` から export されます。`assertEpubInputSize(file.size, limits)` を使うと、`File` を読み込む前に `maxInputBytes` の検査ができます。`useEpub`、`useEditableEpub`、`MejiroEditor` の `loadFile` はこの検査を済ませてから読み込みます。

## データモデル

```ts
interface EpubBook {
  title: string;          // OPFのdc:titleから取得
  author?: string;        // OPFのdc:creatorから取得
  chapters: EpubChapter[];
}

interface EpubChapter {
  title?: string;         // XHTML内のh1/h2/h3から取得
  paragraphs: AnnotatedParagraph[];
}

interface AnnotatedParagraph {
  text: string;                             // 本文テキスト（ルビテキストは除去済み）
  inlineAnnotations: InlineAnnotation[];    // ルビ / 圏点 / 縦中横 / リンク / 注
  headingLevel?: number;                    // h1-h6要素の場合は1-6
}
```

ルビは `@libraz/mejiro/browser` の `InlineAnnotation` 判別共用体のうち、`type: 'ruby'` バリアントとして表現されます。

```ts
interface InlineRubyAnnotation {
  type: 'ruby';
  startIndex: number;                  // 文字インデックス（バイトではない）
  endIndex: number;                    // 排他的
  rubyText: string;
  rubyType?: 'mono' | 'group' | 'jukugo';
  jukugoSplitPoints?: readonly number[];
}
```

原稿テキストから生成する場合は `parseManuscript(text, { dialect })` でルビ・傍点・縦中横などのインライン注釈をまとめて抽出します。各方言で認識される記法の一覧は本ページ後半の「[原稿記法（parseManuscript）の方言対応表](#原稿記法parsemanuscriptの方言対応表)」を参照してください。

## extractRubyContent()

XHTML 文字列から段落を抽出する低レベル関数です。`parseEpub()` の内部でも使われていますが、直接呼び出すこともできます。

```ts
import { extractRubyContent } from '@libraz/mejiro/epub';

const xhtml = `<html><body>
  <p><ruby>漢字<rt>かんじ</rt></ruby>を読む</p>
  <h2>第二章</h2>
  <p>本文です。</p>
</body></html>`;

const paragraphs = extractRubyContent(xhtml);
// paragraphs[0].text === '漢字を読む'
// paragraphs[0].inlineAnnotations === [
//   { type: 'ruby', startIndex: 0, endIndex: 2, rubyText: 'かんじ', rubyType: 'group' }
// ]
// paragraphs[1].text === '第二章'
// paragraphs[1].headingLevel === 2
// paragraphs[2].text === '本文です。'
```

### ブロックレベル要素

次の要素を段落の境界として扱います: `p`、`div`、`h1`、`h2`、`h3`、`h4`、`h5`、`h6`、`blockquote`、`li`、`dt`、`dd`、`section`、`article`、`main`、`td`、`th`、`pre`、`table`、`tr`、`figcaption`。

XHTML文書にブロックレベル要素が含まれない場合、body全体が単一の段落として扱われます。

要素の中にインライン内容と入れ子のブロック要素が混在する場合、各インラインランはそれぞれ独立した段落として原文の順序どおりに出力されます。その要素自体がブロック要素かどうかは問いません。たとえば `<div>A<p>B</p>C</div>` は `A`、`B`、`C` の3段落になり、`<body>A<p>B</p><span>C</span></body>` も同じ3段落になります。

### ルビの処理

- `<ruby>base<rt>reading</rt></ruby>` は、親文字が1文字の場合はモノ注釈、複数文字の場合はグループ注釈を生成します。
- `<rp>` 要素は完全に無視されます。
- `<rb>` 要素は親文字テキストとして扱われます。
- `<ruby>` の直下に `<rt>` がない場合は、`<rtc>` 内の読みが使われます。
- 単一の `<ruby>` 要素内に複数の親文字-rtペアがある場合、各ペアに対して個別の注釈が生成されるとともに、ルビグループ全体にわたる熟語レベルの注釈が追加されます。この注釈には、親文字テキスト内で改行可能な位置を示す `jukugoSplitPoints` が含まれます。
- `<ruby>` 内のその他のインライン要素は親文字テキストとして扱われます。
- `<ruby>` 内の末尾の親文字テキストに続く `<rt>` がない場合、ルビ注釈なしのプレーンテキストとして出力されます。

### 文字インデックス

`InlineRubyAnnotation` のインデックスは文字インデックスです（UTF-16コードユニットではなくUnicode文字を数えます）。サロゲートペアは1文字として数えられます。

## EPUBファイルの読み込み方法

### ファイル入力から

```ts
const input = document.createElement('input');
input.type = 'file';
input.accept = '.epub';
input.addEventListener('change', async () => {
  const file = input.files?.[0];
  if (!file) return;
  const buffer = await file.arrayBuffer();
  const epub = await parseEpub(buffer);
});
```

### ドラッグ&ドロップから

```ts
document.addEventListener('drop', async (e) => {
  e.preventDefault();
  const file = e.dataTransfer?.files[0];
  if (!file?.name.endsWith('.epub')) return;
  const buffer = await file.arrayBuffer();
  const epub = await parseEpub(buffer);
});
```

### fetchから

```ts
const response = await fetch('/books/example.epub');
const buffer = await response.arrayBuffer();
const epub = await parseEpub(buffer);
```

## EPUBとレイアウトの組み合わせ

EPUB の解析からレイアウト、表示用ページデータの生成までをつなげた例です。

<!-- doc-example: 06-epub-layout.ts#pipeline -->
```ts
import { paginate } from '@libraz/mejiro';
import { DEFAULT_HEADING_STYLES } from '@libraz/mejiro/book';
import { MejiroBrowser } from '@libraz/mejiro/browser';
import { parseEpub } from '@libraz/mejiro/epub';
import { buildParagraphMeasures, buildRenderPage, type RenderEntry } from '@libraz/mejiro/render';

const fontSize = 16;
const mejiro = new MejiroBrowser({
  fontFamily: '"Noto Serif JP"',
  fontSize: fontSize,
});

const epub = await parseEpub(buffer);
const chapter = epub.chapters[0];

// 見出しは buildParagraphMeasures() が計測するサイズ（レベルごとの
// DEFAULT_HEADING_STYLES の倍率を整数ピクセルに丸めたもの）で改行する
const headingSize = (level: number) =>
  Math.round(fontSize * (DEFAULT_HEADING_STYLES[level]?.scale ?? 1));

const result = await mejiro.layoutParagraphs({
  paragraphs: chapter.paragraphs.map((p) => ({
    text: p.text,
    inlineAnnotations: p.inlineAnnotations,
    fontSize: p.headingLevel ? headingSize(p.headingLevel) : undefined,
  })),
  lineWidth: mejiro.verticalLineWidth({ containerHeight: 600 }),
});

const entries: RenderEntry[] = chapter.paragraphs.map((p, i) => ({
  chars: result.paragraphs[i].chars,
  breakPoints: result.paragraphs[i].breakResult.breakPoints,
  inlineAnnotations: p.inlineAnnotations,
  headingLevel: p.headingLevel,
}));

const measures = buildParagraphMeasures(entries, { fontSize, lineSpacing: 1.8 });
const pages = paginate(400, measures);
const renderPage = buildRenderPage(pages[0], entries);
```

## 既存EPUBの編集

既存パッケージを変更して再エクスポートする場合は、`parseEditableEpub()` / `EditableEpub` を使います。

<!-- doc-example: 06-epub-editing.ts#update -->
```ts
import { parseEditableEpub } from '@libraz/mejiro/epub';

const editor = await parseEditableEpub(buffer);

// 既存のブロックは id で指定します。
const [, , block] = editor.epub.chapters[0].blocks;

editor.updateParagraph(0, block.id, {
  text: '差し替え後の本文',
  inlineAnnotations: [
    // 「本文」はインデックス 6 と 7。startIndex は含み、endIndex は含まない
    { type: 'ruby', startIndex: 6, endIndex: 8, rubyText: 'ほんぶん', rubyType: 'group' },
  ],
});

const nextBuffer = await editor.export({
  onProgress(stage, ratio) {
    console.log(stage, ratio);
  },
});
```

編集可能な章は本文を `chapter.blocks` に持ち、段落ブロックと画像ブロックが同じ階層に並びます。どの変更メソッドも、既存のブロックを `(chapterIndex, blockId)` で指定します。添字を使うのはブロックを置く位置だけです。存在しない章の添字やブロック id、種類の違うブロックの id を渡すと `RangeError` を投げ、例外を投げた編集は何も変更せず履歴にも残しません。

| やりたいこと | 呼び出し | 補足 |
|---|---|---|
| 段落を変更する | `editor.updateParagraph(chapterIndex, blockId, patch)` | `patch` は `ParagraphPatch`。`paragraphKind` がなければ種類はそのまま。種類を変えるときは、新しい種類に必要なフィールドを一緒に渡す（`'heading'` には `headingLevel`、`'sceneBreak'` はテキストなし）。新しい注釈なしでテキストを変えると、各注釈は同じ親文字を覆い続けるか、捨てられる |
| 段落を挿入する | `editor.insertParagraph(chapterIndex, index, paragraph)` | `index` は `chapter.blocks` 上の位置。末尾には `chapter.blocks.length`。`paragraph` は `NewParagraph` なので `{ text }` で本文の段落になる。生成した `id` を持つ保存済みのブロックを返す |
| 注釈を置き換える | `editor.setInlineAnnotations(chapterIndex, blockId, annotations)` | 現在のテキストの外に出る注釈は捨てる |
| ブロックを削除する | `editor.deleteBlock(chapterIndex, blockId)` | 段落でも画像でもよい。画像の資産を参照する最後のブロックを消すと資産も消える |
| 段落を分割する | `editor.splitParagraph(chapterIndex, blockId, charIndex)` | 元のブロックは id と分割前のテキストを保ち、後ろの新しいブロックを返す。小数の `charIndex` は切り捨て、範囲外は丸め、非有限は例外。分割位置をまたぐ注釈は捨てる |
| 2 つの段落を結合する | `editor.mergeParagraphs(chapterIndex, { leftId, rightId })` | `rightId` は `leftId` の直後でなければならない。結合後のブロックを返す |
| 画像を追加する | `editor.addImage(chapterIndex, { filename, data, alt?, caption?, placement?, afterBlockId? })` | 画像ブロックを返し、`block.assetKey` が新しい資産の名前。`data` の代わりに `url` を渡すと、バイト列の取得を書き出し時まで遅らせる（後述） |
| 画像の資産を削除する | `editor.removeImageAsset(assetKey)` | 資産と、それを表示するすべてのブロックを 1 つの履歴エントリとして削除する |
| 画像ブロックを変更する | `editor.updateImage(chapterIndex, blockId, patch)` / `editor.setImageCaption(chapterIndex, blockId, caption)` | `updateImage` では `undefined` を渡したフィールドを削除し、省略したフィールドは変えない。`setImageCaption(…, null)` でキャプションを消す |
| ブロックを移動する | `editor.moveBlock(chapterIndex, blockId, toIndex)` | `toIndex` は `blocks` 上の移動先（範囲内に丸める） |

#### ブロックをたどる

ブロックの id は編集をまたいで変わらないので、`chapter.blocks` をループしながら、たどったブロックを編集できます:

<!-- doc-example: 06-epub-editing.ts#walk-blocks -->
```ts
for (const block of editor.epub.chapters[0].blocks) {
  if (block.kind !== 'paragraph' || !block.text.includes(query)) continue;
  editor.updateParagraph(0, block.id, { text: block.text.replaceAll(query, replacement) });
}
```

#### Undo/redo・トランザクション・変更通知・進捗

`editor.transaction(fn)` は複数の編集を 1 つの履歴エントリにまとめ、`fn` 内で例外が出ると巻き戻します。`fn` は同期的に実行され、promise を返すコールバックは型で拒否されます。履歴は `editor.undo()` / `editor.redo()` / `editor.history` で扱います。`editor.subscribe(listener)` は変更のたび（各編集、完了したトランザクションごとに 1 回、各 undo と redo）に `listener` を呼び、リスナーを外す関数を返します。`useEditableEpub` はこれを使っているので、エディタを直接編集しても再描画されます。`editor.export({ onProgress, signal, assetResolver, watermark })` は `Uint8Array` で解決します。`onProgress(phase, ratio)` の `ratio` は各フェーズ（`'serialize'`、続いて `'zip'`）の中で 0 から 1 へ進みます。`signal` は書き出しを中断し、promise は `signal.reason` で reject します。`watermark` は、編集中の文書には触れずに、書き出す各章の先頭に段落を入れます。

未編集の章は元の XHTML をそのまま書き戻すため、stylesheet link、リスト、テーブルなどの元構造は保持されます。編集済みの章は `html` / `head` / `body` と stylesheet link、章全体を包むラッパー（本文を囲む `section` / `article` / `main` / `div` とその属性）、章タイトル要素（`id="chapter-title"`。`chapter.title` から書き直します）を保持し、その内側でブロックを再生成します。段落内の画像は独立した画像ブロックとして取り込まれ、段落はその前後で分割されます。元の XHTML にリスト・テーブル（`ul` / `ol` / `dl` / `table` / `thead` / `tbody`）、埋め込みコンテンツ（`svg` / `math` / `video` / `audio` / `iframe` / `object` / `embed` / `canvas`）、章タイトル以外の要素 `id`、非表示要素や描画されない要素（`script`、`style` など）内のテキスト、`src` がアーカイブ内のファイルに解決されない画像（`data:` URI を含む）、画像が複数ある、または画像とキャプション以外の内容を含む `figure`、段落以外を囲む `blockquote` がある章は、内容を黙って失わないよう export 時に `MejiroError` `epub-unsupported-content` で reject します。

#### URL ベースの画像登録（assetResolver）

`addImage()` には `{ filename, data }` の代わりに `{ filename, url }` を渡せます。バイト実体は `editor.export({ assetResolver })` の時点で初めて解決されるため、編集セッション中は外部ストレージの URL だけを保持できます。

```ts
editor.addImage(0, {
  filename: 'figure-01.png',
  url: 'https://cdn.example.com/works/1/figure-01.png',
  alt: '挿絵',
});

const bytes = await editor.export({
  assetResolver: async ({ href, url, signal }) => {
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`asset ${href} failed: ${res.status}`);
    return new Uint8Array(await res.arrayBuffer());
  },
});
```

`assetResolver` を省略すると、ランタイムの `fetch(url, { signal })` が使われ、失敗のステータスは `MejiroError` `asset-fetch-failed` で書き出しを reject させます。投稿サイト全体の流し込みパターンは [09-advanced.md §7.4](09-advanced.md#74-画像アセットの配信assetresolver) を参照してください。

## 原稿テキストからEPUBを生成

`EpubProject` は `ManuscriptChapter`（`{ id?, title, body }`）の章ドラフトから新しい EPUB 3 パッケージを生成します。原稿内のルビは `｜漢字《かんじ》` のような青空文庫風記法で書けます。

```ts
import { EpubProject } from '@libraz/mejiro/epub';

const project = new EpubProject({
  metadata: {
    title: '新しい作品',
    creators: [{ name: '作者名', role: 'aut' }],
    language: 'ja',
  },
  dialect: 'mejiro',
  chapters: [
    {
      title: '第一話',
      body: 'これは｜漢字《かんじ》のルビ例です。\n\n本文を続けます。',
    },
  ],
});

project.addChapter({ title: '第二話', body: '続きの本文です。' });
const epubBytes = await project.export(); // Uint8Array
```

プロジェクトの状態は外からは読み取り専用です。変更はメソッドで行います: `updateMetadata(patch)`、`setStylesheet(css)`、`addChapter` / `updateChapter` / `removeChapter` / `reorderChapters`、`addImage(chapterIndex, { filename, data, atParagraphIndex, alt? })`（保存先 `OPS/Images/<filename>` はクラスが決める）、`setCover({ data, mediaType, filename? })`、`addAsset`。`addChapter`・`addImage`・`setCover`・`addAsset` は保存したものを返します。章のないプロジェクトの `export()` は `MejiroError` `epub-invalid-package` で reject します。

## 原稿記法（parseManuscript）の方言対応表

`parseManuscript(text, options)` は原稿1段落分のテキストを受け取り、`text`（本文）と `inlineAnnotations`（インライン注釈の配列）に分解します。`options.dialect` で受け付ける記法のセットを切り替えます（デフォルトは `'mejiro'`）。

```ts
import { parseManuscript } from '@libraz/mejiro/epub';

parseManuscript('｜漢字《かんじ》を読む');                       // dialect 省略 = 'mejiro'
parseManuscript('｜漢字《かんじ》を読む', { dialect: 'narou' });
parseManuscript('｜漢字《かんじ》を読む', { dialect: 'kakuyomu' });
```

`EpubProject.fromManuscript()` および `<MejiroManuscriptEditor>` は内部で `parseManuscript()` を呼び出すため、これらに `dialect` を渡すと原稿全体の解釈を切り替えられます。`useManuscriptDraft()` は章テキストを保持するだけで、`useEpubProject()` は常に `mejiro` 方言で解釈します。

### 方言別の対応表

| 記法 | 入力例 | 出力される注釈 | `mejiro`（既定） | `narou` | `kakuyomu` |
|------|--------|---------------|:--:|:--:|:--:|
| パイプ式ルビ | `｜漢字《かんじ》` | `type: 'ruby'` | ✅ | ✅ | ✅ |
| 自動ルビ（漢字直後の《》） | `漢字《かんじ》` | `type: 'ruby'` | ✅ | ✅ | ✅ |
| 傍点（圏点） | `《《重要》》` | `type: 'emphasis'`（`style: 'sesame'`） | ✅ | — | — |
| 縦中横 | `〔20〕` | `type: 'tcy'` | ✅ | — | — |
| 脚注参照 | `[[#note-1]]` | `type: 'footnote-ref'` | ✅ | — | — |
| リンク | `[本書](https://example.com)` | `type: 'link'` | ✅ | — | — |
| 強調 | `**強い**` | `type: 'strong'` | ✅ | — | — |
| 弱強調 | `*斜体*` | `type: 'em'` | ✅ | — | — |

`narou` / `kakuyomu` は両方とも「青空文庫互換のルビのみ」を解釈する設定で、両者の挙動は現状同一です。投稿サイトからコピーされた原稿をそのまま EPUB 化したい場合や、`*` や `[]` を本文記号として残したい場合に選択してください。`narou` / `kakuyomu` で `**text**` や `〔20〕` を書いた場合、本文文字としてそのまま残ります（注釈は付きません）。

### 記法の挙動と制約

- **自動ルビ**: 親文字は `Script=Han`（漢字）または `々〆ヶ` の連続のみ対象です。ひらがな・カタカナ・記号には自動ルビが付きません。明示的にルビを付けたい場合は `｜...《...》`（パイプ式）を使ってください。
- **パイプ式ルビ**: 親文字に制約はありません。括弧の優先順位は「パイプ式 → 自動ルビ」の順なので、ひらがな等にルビを振りたい場合は `｜` を先頭に置きます。親文字が空の `｜《かな》` では、`｜` が取り除かれ、`《かな》` が注釈なしでそのまま表示されます。
- **改行**: 閉じ括弧は開き括弧と同じ行になければならないため、自動ルビ（`漢字《…》`）を含め、記法は改行をまたぎません。
- **傍点（圏点）**: `《《...》》` の対応する閉じ括弧が見つからない場合は本文としてそのまま残ります。出力は `style: 'sesame'`（ゴマ点）です。他のスタイル（黒丸 `dot` 等）を使う場合は直接 `InlineAnnotation` を構築してください。
- **縦中横**: 内容は半角英数字と `!`、`?` のみで構成され、括弧の中身が 5 文字以内（括弧を含めて 7 文字以内）であることが条件です。`〔12345〕` は注釈になりますが `〔123456〕` はなりません。日本語混在や長い文字列はそのまま本文に残ります。
- **脚注参照**: 出力本文には `*<id>`（例: `*note-1`）が挿入され、対応する `type: 'footnote-ref'` 注釈が付与されます。脚注本体（参照先）の管理はアプリ側で行ってください。
- **リンク**: `[label](href)` および `[label](href "title")` を受け付けます。`href` は空白を含まないトークン1つで、`title` 部分はダブルクォートで囲みます。リンクテキストが空の `[](url)` は本文としてそのまま残ります。
- **強調 / 弱強調**: `**` が `*` より優先されます。`***text***`（混在）は素直にはネストされない（外側の `**` で `strong` になり、内側に余分な `*` が残る）ため、複合表現は `InlineAnnotation` を直接構築してください。

### 受信した原稿からインライン注釈だけ取り出す

一部の注釈だけを残すには、`parseManuscript()` の結果を `type` で絞り込みます。

```ts
import { parseManuscript } from '@libraz/mejiro/epub';

const { text, inlineAnnotations } = parseManuscript(rawText, { dialect: 'narou' });
const rubyOnly = inlineAnnotations.filter((ann) => ann.type === 'ruby');
```

## 依存関係

`@libraz/mejiro/epub` は、ZIP 展開に [JSZip](https://stuk.github.io/jszip/) を使い、XML / XHTML 解析に `DOMParser` を使います。`DOMParser` はブラウザのほか、happy-dom や jsdom などの DOM 実装を入れたサーバーサイドランタイムでも使えます。

使うグローバルは `DOMParser` / `XMLSerializer` / `Node` の 3 つで、素の Node にはいずれもありません。登録されていない場合、`parseEpub()`・`parseEditableEpub()`・`extractRubyContent()` は素の `ReferenceError` ではなく、不足しているものを名指しした `MejiroError` `dom-unavailable` を投げます。登録方法は [応用 -- SSR でのファーストペイント](./09-advanced.md#722-ssr-でのファーストペイント) を参照してください。

---

## 関連ドキュメント

- [はじめに](./01-getting-started.md) -- インストールと基本的な使い方
- [コアコンセプト](./02-core-concepts.md) -- TypedArrayベースのAPI、コードポイント処理
- [行分割](./03-line-breaking.md) -- 禁則処理、ぶら下げ組み、ルビ前処理
