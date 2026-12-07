/** @file Maps the theme, page padding and paper preferences onto the reader root's attributes and CSS variables. */
import type { MejiroReaderPreferences, PagePadding } from '@libraz/mejiro';
import type { MejiroTheme, MejiroThemeName } from './readerProps.js';

/** A preference color usable as a CSS value, or `undefined` for anything else. */
export function preferenceColor(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** The name of `theme`, which is either a name or a name with CSS overrides. */
export function themeNameOf(theme: MejiroTheme): MejiroThemeName {
  return typeof theme === 'string' ? theme : theme.name;
}

/** The CSS custom properties `theme` overrides, or `undefined` for a bare name. */
export function themeOverrideOf(theme: MejiroTheme): Record<string, string> | undefined {
  return typeof theme === 'string' ? undefined : theme.override;
}

/**
 * Inline style of the reader root: the theme's `override` under the page padding,
 * the surface aspect (given only in `fit="width"`) and the reader's paper and ink
 * colors; `undefined` when none applies.
 */
export function readerThemeStyle(
  override: Record<string, string> | undefined,
  geometry: Partial<PagePadding> | undefined,
  aspect: string | undefined,
  preferences: Pick<MejiroReaderPreferences, 'paperColor' | 'inkColor'>,
): Record<string, string> | undefined {
  // Keep the page's *visual* padding (CSS vars) in sync with the *layout*
  // padding (`pageGeometry.padding*`). Without this the text is laid out for
  // one inset but clipped at another, so a custom padding overflows the page.
  const padVars: Record<string, string> = {};
  if (geometry?.paddingX != null) padVars['--mejiro-page-pad-x'] = `${geometry.paddingX}px`;
  if (geometry?.paddingY != null) padVars['--mejiro-page-pad-y'] = `${geometry.paddingY}px`;
  if (geometry?.paddingBottom != null) {
    padVars['--mejiro-page-pad-bottom'] = `${geometry.paddingBottom}px`;
  }
  // In `fit="width"` the surface self-sizes from this aspect ratio.
  if (aspect !== undefined) padVars['--mejiro-surface-aspect'] = aspect;
  // The reader's paper and ink colors win over the theme override.
  const paperColor = preferenceColor(preferences.paperColor);
  const inkColor = preferenceColor(preferences.inkColor);
  if (paperColor) padVars['--mejiro-bg-paper'] = paperColor;
  if (inkColor) padVars['--mejiro-ink'] = inkColor;
  const hasPad = Object.keys(padVars).length > 0;
  if (!(override || hasPad)) return undefined;
  return { ...override, ...padVars };
}

/** Whether the reader's own paper or ink color replaces the theme's. */
export function hasCustomPaper(
  preferences: Pick<MejiroReaderPreferences, 'paperColor' | 'inkColor'>,
): boolean {
  return (
    preferenceColor(preferences.paperColor) !== undefined ||
    preferenceColor(preferences.inkColor) !== undefined
  );
}

/** The paper texture the preferences name, or `undefined` when none is set. */
export function paperTextureOf(
  preferences: Pick<MejiroReaderPreferences, 'paperTexture'>,
): string | undefined {
  const texture = preferences.paperTexture;
  return typeof texture === 'string' ? texture : undefined;
}
