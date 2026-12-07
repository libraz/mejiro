# React example — `@libraz/mejiro-react`

A minimal Vite + React 19 setup that reproduces the demo look with
**two imports and one component**.

```tsx
import '@libraz/mejiro/render/mejiro-fonts.css';  // optional webfonts
import { MejiroReader } from '@libraz/mejiro-react';

export default function App() {
  return <MejiroReader epubUrl="/book.epub" />;
}
```

CSS is auto-loaded by the package — no extra `mejiro.css` import.

## Run it

```bash
yarn install
yarn workspace @mejiro/example-react dev
# or from this folder:
yarn dev
```

The example loads `/neko.epub` on mount. ArrowLeft / ArrowRight to navigate,
and click **Settings** for font / size / kinsoku. Set `features.dropZone` or
`features.imageOverlayButton` when you want users to drop their own EPUB or place
draggable image placeholders.

## Sample EPUB

The example loads `/neko.epub`, which is generated rather than checked in. In the monorepo, run `yarn fetch-demo-epub` once from the repo root (it downloads the text from Aozora Bunko). A degit copy has no such file: put your own EPUB at `public/neko.epub`, or point the example at another URL.

## Use this as a starter

```bash
npx degit libraz/mejiro/examples/react my-reader
cd my-reader
node -e "const fs = require('node:fs'); const p = 'package.json'; fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replaceAll('\"workspace:*\"', '\"^0.12.0\"'));"
npm install
npm run dev
```

## What each file does

| File | Why it matters |
|------|----------------|
| `index.html` | `html, body, #root { height: 100% }` reset only. No CSS or font links. |
| `src/main.tsx` | Mounts the React app. |
| `src/App.tsx` | One `<MejiroReader epubUrl>` and an optional `mejiro-fonts.css` import. |

## Common patterns

```tsx
{/* Open a URL on mount (no title: no header, just the spread) */}
<MejiroReader epubUrl="/book.epub" />

{/* Pre-parsed EpubBook */}
<MejiroReader epub={myParsedBook} />

{/* Header with a title (drawn only with a `title` or a `logo`) */}
<MejiroReader epubUrl="/book.epub" title="My Library" />

{/* Custom logo */}
<MejiroReader logo={<img src="/logo.svg" alt="My Library" height={24} />} />
```

## Theme

Override CSS variables on `.mejiro-reader`:

```css
.mejiro-reader {
  --mejiro-bg-deep: #0c0c0c;
  --mejiro-bg-paper: #fafafa;
  --mejiro-accent: #2266aa;
  --mejiro-font-body: 'Noto Serif JP', serif;
}
```

## Self-host webfonts instead of Google Fonts

Drop the `mejiro-fonts.css` import and override the font variables to point
at your own `@font-face` rules.

## Reading further

- [`@libraz/mejiro-react` API reference](https://github.com/libraz/mejiro/tree/main/docs/en/10-api-reference.md#librazmejiro-react--react-component) — full prop / hook reference.
- [Headless hooks](https://github.com/libraz/mejiro/tree/main/docs/en/10-api-reference.md#hooks) — bypass `MejiroReader` and consume the hooks directly; [the React / Vue guide](https://github.com/libraz/mejiro/tree/main/docs/en/08-react-and-vue.md) shows them assembled.
