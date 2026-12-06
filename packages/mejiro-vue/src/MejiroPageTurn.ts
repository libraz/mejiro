import type { PageProgressionDirection, PageTurnEffect } from '@libraz/mejiro';
import { defineComponent, h, type PropType, type Ref } from 'vue';
import type { PageTurnState } from './usePageTurn.js';

/**
 * Turn layer that stacks the destination page, the live current spread, the
 * curl flap and its shadow. The root is always rendered, so the live spread is
 * never remounted when the effect changes or a turn starts; the other layers
 * exist only while a turn is in flight. Pair it with `usePageTurn`, which moves
 * the layers frame by frame; bind its `handlers` on this component, and they
 * fall through to the root.
 *
 * Slots: `default` is the live current spread, `destination` the page the turn
 * lands on, and `flap` the face of the turning sheet for `curl` (a plain paper
 * face when absent).
 */
export const MejiroPageTurn = defineComponent({
  name: 'MejiroPageTurn',
  props: {
    /** Turn effect, already resolved for reduced motion. */
    effect: { type: String as PropType<PageTurnEffect>, required: true },
    /** Turn in flight, as `usePageTurn` reports it; `null` while idle. */
    turn: { type: Object as PropType<PageTurnState | null>, default: null },
    /** Direction in which pages advance; decides the flap's edge. @defaultValue 'rtl' */
    pageProgressionDirection: {
      type: String as PropType<PageProgressionDirection>,
      default: 'rtl',
    },
    /** Width of one page in pixels; the width of the flap's window. */
    span: { type: Number, required: true },
    /** Receives the root element; pass `usePageTurn().layerRef`. */
    layerRef: { type: Object as PropType<Ref<HTMLElement | null>>, default: undefined },
  },
  setup(props, { slots }) {
    function setLayer(el: unknown): void {
      if (props.layerRef) props.layerRef.value = (el as HTMLElement | null) ?? null;
    }

    return () => {
      const turn = props.turn;
      const turning = turn !== null;
      const flapStyle =
        props.pageProgressionDirection === 'ltr'
          ? { width: `${props.span}px`, left: 'auto', right: '0px' }
          : { width: `${props.span}px`, left: '0px', right: 'auto' };
      return h(
        'div',
        {
          ref: setLayer,
          class: 'mejiro-turn',
          'data-mejiro-turn-effect': props.effect,
          'data-mejiro-turn-phase': turn?.phase ?? 'idle',
          'data-mejiro-turn-direction': turn?.direction,
          'data-mejiro-turn-progression': props.pageProgressionDirection,
        },
        [
          turning
            ? h(
                'div',
                {
                  key: 'destination',
                  class: 'mejiro-turn-destination',
                  'aria-hidden': 'true',
                  inert: true,
                },
                [h('div', { class: 'mejiro-turn-destination-inner' }, slots.destination?.())],
              )
            : null,
          h('div', { key: 'current', class: 'mejiro-turn-current' }, [
            h('div', { class: 'mejiro-turn-current-inner' }, slots.default?.()),
          ]),
          turning && props.effect === 'curl'
            ? h(
                'div',
                {
                  key: 'flap',
                  class: 'mejiro-turn-flap',
                  'aria-hidden': 'true',
                  inert: true,
                  style: flapStyle,
                },
                [h('div', { class: 'mejiro-turn-flap-inner' }, slots.flap?.())],
              )
            : null,
          turning
            ? h('div', { key: 'shadow', class: 'mejiro-turn-shadow', 'aria-hidden': 'true' })
            : null,
        ],
      );
    };
  },
});

/** Props accepted by {@link MejiroPageTurn}. */
export type MejiroPageTurnProps = InstanceType<typeof MejiroPageTurn>['$props'];
