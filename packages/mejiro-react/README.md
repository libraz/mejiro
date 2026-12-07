# @libraz/mejiro-react

[![CI](https://img.shields.io/github/actions/workflow/status/libraz/mejiro/ci.yml?branch=main&label=CI)](https://github.com/libraz/mejiro/actions)
[![npm](https://img.shields.io/npm/v/@libraz/mejiro-react)](https://www.npmjs.com/package/@libraz/mejiro-react)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](https://github.com/libraz/mejiro/blob/main/LICENSE)
[![core](https://img.shields.io/npm/v/@libraz/mejiro?label=%40libraz%2Fmejiro)](https://www.npmjs.com/package/@libraz/mejiro)

**React components and hooks for [mejiro](https://www.npmjs.com/package/@libraz/mejiro).** Render vertical text yourself with the hooks, or drop in the `MejiroReader` / `MejiroEditor` / `MejiroManuscriptEditor` components, with `MejiroShelf` and `MejiroToc` for library and table-of-contents screens.

## Install

```bash
npm install @libraz/mejiro @libraz/mejiro-react react
npm install -D @types/react
```

Peer dependency: `react >= 18`.

## Quick start

```tsx
import '@libraz/mejiro/render/mejiro-fonts.css';  // optional webfonts
import { MejiroReader } from '@libraz/mejiro-react';

export default function App() {
  return <MejiroReader epubUrl="/book.epub" />;
}
```

`MejiroReader` fills its container, so the root chain needs an explicit height:

```css
html, body, #root { height: 100%; margin: 0; }
```

To embed in normal page flow instead (a blog post, a docs page) with no height
math, use `fit="width"` — the reader self-sizes its height from its width:

```tsx
<MejiroReader epubUrl="/book.epub" fit="width" />
```

> Embedding inside a framework with an unlayered global CSS reset (Next.js,
> Tailwind preflight, normalize.css)? See the [cascade-layers note](https://github.com/libraz/mejiro/tree/main/docs/en/08-react-and-vue.md#css-cascade-layers-host-resets-can-clobber-the-reader-chrome)
> so host resets don't clobber the reader chrome.

## Templates

Copy-paste-ready starters live under [`examples/`](https://github.com/libraz/mejiro/tree/main/examples):

```bash
npx degit libraz/mejiro/examples/react my-reader
npx degit libraz/mejiro/examples/react-shelf my-library
npx degit libraz/mejiro/examples/react-editor my-editor
npx degit libraz/mejiro/examples/react-manuscript my-author
npx degit libraz/mejiro/examples/react-embed my-embed
npx degit libraz/mejiro/examples/react-headless my-headless
```

Templates are workspace members, so the copied `package.json` still carries
`workspace:*` versions. Each starter's own `README.md` carries the exact
one-liner that rewrites them to the matching published release — run it before
`npm install`.

## Documentation

- [React / Vue guide](https://github.com/libraz/mejiro/tree/main/docs/en/08-react-and-vue.md) — components, hooks, props, theming
- [API reference](https://github.com/libraz/mejiro/tree/main/docs/en/10-api-reference.md#librazmejiro-react--react-component) — every component prop and hook
- [SSR first paint](https://github.com/libraz/mejiro/tree/main/docs/en/09-advanced.md#722-first-paint-under-ssr) — a `renderEpubStatic` fallback until the reader hydrates
- [Migrating to 0.13](https://github.com/libraz/mejiro/tree/main/docs/en/12-migrating-to-0.13.md) — every breaking change from 0.12, before → after
- [Migrating to 0.11](https://github.com/libraz/mejiro/tree/main/docs/en/11-migrating-to-0.11.md) — every breaking change from 0.10, before → after
- [Project README](https://github.com/libraz/mejiro)
- 日本語ドキュメント: [docs/ja/08-react-and-vue.md](https://github.com/libraz/mejiro/tree/main/docs/ja/08-react-and-vue.md)

## License

[Apache License 2.0](https://github.com/libraz/mejiro/blob/main/LICENSE)
