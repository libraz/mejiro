import type { PageProgressionDirection } from '@libraz/mejiro';
import { defineComponent, h, type PropType, ref } from 'vue';
import { useI18n } from './i18n.js';

const SLIDER_STEPS = 1000;

/**
 * Reading-position slider. While the handle moves only the displayed value
 * changes; the position is reported once, through `fraction-commit`, when the
 * user commits it.
 */
export const MejiroPageSlider = defineComponent({
  name: 'MejiroPageSlider',
  props: {
    /** Current position, 0..1. Out-of-range values are clamped; non-finite values count as 0. */
    fraction: { type: Number, required: true },
    /** Reading direction; `'rtl'` puts the start at the right edge. @defaultValue 'rtl' */
    pageProgressionDirection: {
      type: String as PropType<PageProgressionDirection>,
      default: 'rtl',
    },
    /**
     * Text shown beside the handle; also the slider's value text. A function receives the fraction under the
     * handle, during a drag too. Without it nothing is shown and the value text is the percentage, e.g. `'42%'`.
     */
    label: {
      type: [String, Function] as PropType<string | ((fraction: number) => string)>,
      default: undefined,
    },
    /** Disables the slider. @defaultValue false */
    disabled: { type: Boolean, default: false },
  },
  emits: {
    /** The user released the handle; carries the chosen position (0..1). */
    'fraction-commit': (_fraction: number) => true,
  },
  setup(props, { emit }) {
    const messages = useI18n();
    const dragValue = ref<number | null>(null);
    return () => {
      const safe = Number.isFinite(props.fraction) ? Math.min(1, Math.max(0, props.fraction)) : 0;
      const shown = dragValue.value ?? Math.round(safe * SLIDER_STEPS);
      const shownFraction = dragValue.value === null ? safe : dragValue.value / SLIDER_STEPS;
      const label = props.label;
      const text = typeof label === 'function' ? label(shownFraction) : label;
      return h('div', { class: 'mejiro-reader-page-slider' }, [
        h('input', {
          type: 'range',
          class: 'mejiro-reader-page-slider-input',
          min: 0,
          max: SLIDER_STEPS,
          step: 1,
          dir: props.pageProgressionDirection === 'rtl' ? 'rtl' : undefined,
          value: shown,
          disabled: props.disabled,
          'aria-label': messages.value.pageSlider,
          'aria-valuetext': text ?? `${Math.round(shownFraction * 100)}%`,
          onInput: (e: Event) => {
            dragValue.value = Number((e.target as HTMLInputElement).value);
          },
          onChange: (e: Event) => {
            dragValue.value = null;
            emit('fraction-commit', Number((e.target as HTMLInputElement).value) / SLIDER_STEPS);
          },
        }),
        text ? h('span', { class: 'mejiro-reader-page-slider-label' }, text) : null,
      ]);
    };
  },
});

/** Props accepted by {@link MejiroPageSlider}. */
export type MejiroPageSliderProps = InstanceType<typeof MejiroPageSlider>['$props'];
