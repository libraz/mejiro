import type { ChapterLayout, PageResult } from '@libraz/mejiro/book';
import { type FontFamily, normalizeFontFamily } from '@libraz/mejiro/browser';
import { paragraphClassName } from '@libraz/mejiro/render';
import {
  type ComponentPropsWithoutRef,
  type CSSProperties,
  forwardRef,
  type ReactNode,
} from 'react';
import { joinClass } from './joinClass.js';
import { MejiroPage } from './MejiroPage.js';
import { renderSegment } from './renderInlineNode.js';

/** Props for the MejiroPageView component; other `div` attributes go to the root element. */
export interface MejiroPageViewProps extends ComponentPropsWithoutRef<'div'> {
  /** Page result from {@link ChapterLayout.getSpread} or {@link ChapterLayout.getPage}. */
  result: PageResult;
  /**
   * Layout the page comes from. When given, its `typography` supplies
   * `fontFamily` and `lineSpacing` when they are left unset.
   */
  layout?: ChapterLayout;
  /**
   * CSS font family for slot-based rendering (used when images are present).
   * Defaults to `layout.typography.fontFamily`.
   */
  fontFamily?: FontFamily;
  /**
   * Line spacing multiplier for slot-based rendering (used when images are
   * present). Defaults to `layout.typography.lineSpacing`.
   */
  lineSpacing?: number;
  /**
   * Letter spacing in em, drawn as the `--mejiro-letter-spacing` custom property
   * on the root element (omitted when 0). Defaults to `layout.typography.letterSpacing`.
   */
  letterSpacing?: number;
  /**
   * Force slot-based rendering even when `result.hasImages` is false.
   * Set to `true` when the layout has images on any spread, so that
   * all pages use consistent slot-based rendering.
   */
  slotMode?: boolean;
  /** Additional CSS class name for the root element. */
  className?: string;
  /** Additional inline styles for the root element. */
  style?: CSSProperties;
}

/**
 * Renders a page from a {@link PageResult}.
 *
 * Automatically selects the rendering strategy:
 * - **Normal mode** (no images): Uses CSS `writing-mode: vertical-rl` via `<MejiroPage>`.
 * - **Slot mode** (images present): Uses absolute-positioned columns with per-line sizing.
 *
 * @example
 * ```tsx
 * const spread = layout.getSpread(0);
 * <MejiroPageView result={spread.right} fontFamily="serif" lineSpacing={1.8} />
 * ```
 */
export const MejiroPageView = forwardRef<HTMLDivElement, MejiroPageViewProps>(
  function MejiroPageView(
    {
      result,
      layout,
      fontFamily: fontFamilyProp,
      lineSpacing: lineSpacingProp,
      letterSpacing: letterSpacingProp,
      slotMode,
      className,
      style,
      ...rest
    },
    ref,
  ): ReactNode {
    const fontFamily = fontFamilyProp ?? layout?.typography.fontFamily;
    const lineSpacing = lineSpacingProp ?? layout?.typography.lineSpacing;
    const letterSpacing = letterSpacingProp ?? layout?.typography.letterSpacing;
    const rootStyle: CSSProperties | undefined = letterSpacing
      ? ({ '--mejiro-letter-spacing': `${letterSpacing}em`, ...style } as CSSProperties)
      : style;
    if (result.hasImages || slotMode) {
      const rootClass = joinClass('mejiro-page-slots', className);
      const fontFamilyCss = fontFamily != null ? normalizeFontFamily(fontFamily) : undefined;
      return (
        <div
          {...rest}
          ref={ref}
          className={rootClass}
          style={{ position: 'relative', fontFamily: fontFamilyCss, ...rootStyle }}
        >
          {result.lines.map((line, i) => {
            const slot = result.slots[i];
            if (!slot || slot.height <= 0) return null;
            // Geometry is the layout's; weight, style and white-space come from
            // the paragraph class, as in flow mode.
            const colStyle: CSSProperties = {
              position: 'absolute',
              writingMode: 'vertical-rl',
              overflow: 'hidden',
              margin: 0,
              right: slot.xPos,
              top: slot.yStart,
              height: slot.height,
              fontSize: line.fontSize,
              lineHeight: lineSpacing,
            };
            return (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: lines have no stable ID
                key={i}
                className={paragraphClassName(line.kind, line.headingLevel)}
                style={colStyle}
              >
                {line.segments.map((seg, si) => renderSegment(seg, `${i}-${si}`))}
              </div>
            );
          })}
        </div>
      );
    }

    return (
      <MejiroPage {...rest} ref={ref} page={result.page} className={className} style={rootStyle} />
    );
  },
);
