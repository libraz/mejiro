import type { PageProgressionDirection } from '@libraz/mejiro';
import {
  type ComponentPropsWithoutRef,
  forwardRef,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useI18n } from './i18n.js';
import { joinClass } from './joinClass.js';

const SLIDER_STEPS = 1000;

/** Props for {@link MejiroPageSlider}; other `div` attributes go to the root element. */
export interface MejiroPageSliderProps extends ComponentPropsWithoutRef<'div'> {
  /** Current position, 0..1. Out-of-range values are clamped; non-finite values count as 0. */
  fraction: number;
  /** Called with the chosen position (0..1) when the user releases the handle. */
  onFractionCommit: (fraction: number) => void;
  /** Reading direction; `'rtl'` puts the start at the right edge. @defaultValue 'rtl' */
  pageProgressionDirection?: PageProgressionDirection;
  /**
   * Text shown beside the handle; also the slider's value text. A function receives the fraction under the
   * handle, during a drag too. Without it nothing is shown and the value text is the percentage, e.g. `'42%'`.
   */
  label?: string | ((fraction: number) => string);
  /** Disables the slider. @defaultValue false */
  disabled?: boolean;
}

/**
 * Reading-position slider. While the handle moves only the displayed value
 * changes; the position is reported once, when the user commits it.
 */
export const MejiroPageSlider = forwardRef<HTMLDivElement, MejiroPageSliderProps>(
  function MejiroPageSlider(
    {
      fraction,
      onFractionCommit,
      pageProgressionDirection = 'rtl',
      label,
      disabled,
      className,
      ...rest
    },
    ref,
  ): ReactNode {
    const messages = useI18n();
    const [dragValue, setDragValue] = useState<number | null>(null);
    const inputRef = useRef<HTMLInputElement>(null);
    const safe = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
    const shown = dragValue ?? Math.round(safe * SLIDER_STEPS);
    const shownFraction = dragValue === null ? safe : dragValue / SLIDER_STEPS;
    const text = typeof label === 'function' ? label(shownFraction) : label;

    const commitRef = useRef(onFractionCommit);
    commitRef.current = onFractionCommit;

    // React maps onChange to the input event; the commit needs the native change event.
    useEffect(() => {
      const input = inputRef.current;
      if (!input) return;
      const commit = () => {
        setDragValue(null);
        commitRef.current(Number(input.value) / SLIDER_STEPS);
      };
      input.addEventListener('change', commit);
      return () => input.removeEventListener('change', commit);
    }, []);

    return (
      <div {...rest} ref={ref} className={joinClass('mejiro-reader-page-slider', className)}>
        <input
          ref={inputRef}
          type="range"
          className="mejiro-reader-page-slider-input"
          min={0}
          max={SLIDER_STEPS}
          step={1}
          dir={pageProgressionDirection === 'rtl' ? 'rtl' : undefined}
          value={shown}
          disabled={disabled}
          aria-label={messages.pageSlider}
          aria-valuetext={text ?? `${Math.round(shownFraction * 100)}%`}
          onInput={(e) => setDragValue(Number(e.currentTarget.value))}
        />
        {text ? <span className="mejiro-reader-page-slider-label">{text}</span> : null}
      </div>
    );
  },
);
