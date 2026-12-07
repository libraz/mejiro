/** @file Turns a theme override and the reader preferences into the reader's CSS variables and paper attributes. */
import type { MejiroReaderPreferences, PagePadding } from '@libraz/mejiro';

/** Inputs of {@link readerThemeStyle}. */
export interface ReaderThemeInput {
  /** CSS custom properties of the theme; the reader's own variables win over them. */
  override: Record<string, string> | undefined;
  /** Margins the layout is built with; each one given is mirrored as a CSS variable. */
  padding: Partial<PagePadding> | undefined;
  /** Aspect ratio the surface self-sizes from, or `undefined` when it does not. */
  surfaceAspect: string | undefined;
  preferences: Pick<MejiroReaderPreferences, 'paperColor' | 'inkColor' | 'paperTexture'>;
}

/** Result of {@link readerThemeStyle}. */
export interface ReaderThemeStyle {
  /** Inline style of the reader root, or `undefined` when there is nothing to set. */
  style: Record<string, string> | undefined;
  /** Whether the reader sets its own paper or ink color. */
  customPaper: boolean;
  paperTexture: string | undefined;
}

/** A preference color usable as a CSS value, or `undefined` for anything else. */
export function preferenceColor(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** CSS variables and paper attributes for a theme override and the reader preferences. */
export function readerThemeStyle(input: ReaderThemeInput): ReaderThemeStyle {
  const { override, padding, surfaceAspect, preferences } = input;
  const paperColor = preferenceColor(preferences.paperColor);
  const inkColor = preferenceColor(preferences.inkColor);
  // Keep the page's *visual* padding (CSS vars) in sync with the *layout*
  // padding (`pageGeometry.padding*`). Without this the text is laid out for
  // one inset but clipped at another, so a custom padding overflows the page.
  const styleVars: Record<string, string> = {};
  if (padding?.paddingX != null) styleVars['--mejiro-page-pad-x'] = `${padding.paddingX}px`;
  if (padding?.paddingY != null) styleVars['--mejiro-page-pad-y'] = `${padding.paddingY}px`;
  if (padding?.paddingBottom != null) {
    styleVars['--mejiro-page-pad-bottom'] = `${padding.paddingBottom}px`;
  }
  // In `fit="width"` the surface self-sizes from this aspect ratio.
  if (surfaceAspect !== undefined) styleVars['--mejiro-surface-aspect'] = surfaceAspect;
  // Reader colors go after the theme override, so they win over it.
  if (paperColor) styleVars['--mejiro-bg-paper'] = paperColor;
  if (inkColor) styleVars['--mejiro-ink'] = inkColor;
  const hasVars = Object.keys(styleVars).length > 0;
  return {
    style: override || hasVars ? { ...override, ...styleVars } : undefined,
    customPaper: paperColor !== undefined || inkColor !== undefined,
    paperTexture:
      typeof preferences.paperTexture === 'string' ? preferences.paperTexture : undefined,
  };
}
