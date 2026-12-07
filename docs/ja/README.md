# mejiro ドキュメント

mejiro は、Web で日本語の縦書きを扱うための組版エンジンです。改行、禁則処理、ぶら下げ、ルビ、縦中横、ページ分割、EPUB の読み書き、静的レンダリング、React / Vue 向けのリーダー・エディタコンポーネントをまとめて扱えます。

## ドキュメント

| # | タイトル | 説明 |
|---|---|---|
| 01 | [はじめに](01-getting-started.md) | インストールと最初のレイアウト |
| 02 | [コアコンセプト](02-core-concepts.md) | アーキテクチャ、データフロー、TypedArray |
| 03 | [改行処理](03-line-breaking.md) | computeBreaks、禁則処理、ぶら下げ組み |
| 04 | [ルビ](04-ruby.md) | ルビ（振り仮名）注釈 |
| 05 | [ブラウザ統合](05-browser-integration.md) | MejiroBrowser とフォント計測 |
| 06 | [EPUB](06-epub.md) | EPUB の解析、編集、ルビ抽出 |
| 07 | [ページ分割とレンダリング](07-pagination-and-rendering.md) | paginate、buildRenderPage、CSS |
| 08 | [React と Vue](08-react-and-vue.md) | React / Vue コンポーネント |
| 09 | [応用](09-advanced.md) | カスタム禁則、トークン境界、パフォーマンス、サーバーサイド利用、カスタムレンダリング、画像回り込み、小説投稿サイトへの統合 |
| 10 | [API リファレンス](10-api-reference.md) | 公開 API 一覧 |
| 11 | [0.11 への移行](11-migrating-to-0.11.md) | 互換性のない変更、挙動の変更、保存形式の変更の一覧（変更前 → 変更後） |
| 12 | [0.13 への移行](12-migrating-to-0.13.md) | 0.12 からの互換性のない変更と挙動の変更の一覧（変更前 → 変更後） |

## 何を読むべきか

**まず EPUB を縦書きで表示したい**
→ [はじめに](01-getting-started.md) → [API リファレンス](10-api-reference.md) の `MejiroBook`

**React や Vue でリーダーを組み込みたい**
→ [はじめに](01-getting-started.md) → [React と Vue](08-react-and-vue.md)

**改行アルゴリズムを理解したい**
→ [コアコンセプト](02-core-concepts.md) → [改行処理](03-line-breaking.md)

**EPUB の中身や変換の流れを知りたい**
→ [EPUB](06-epub.md) → [ページ分割とレンダリング](07-pagination-and-rendering.md)

**ブラウザなしでコアエンジンを使いたい**
→ [コアコンセプト](02-core-concepts.md) → [応用](09-advanced.md)

**画像の周りにテキストを回り込ませたい**
→ [API リファレンス](10-api-reference.md) の `MejiroBook` + `layout.setImages()`、または低レベル制御は [応用](09-advanced.md)

**リーダー / エディタ UI を確認したい**
→ [React と Vue](08-react-and-vue.md) → [API リファレンス](10-api-reference.md)

**0.10 から更新したい**
→ [0.11 への移行](11-migrating-to-0.11.md)

**0.12 から更新したい**
→ [0.13 への移行](12-migrating-to-0.13.md)

---

[← README に戻る](../../README_ja.md)
