import type { PageProgressionDirection, PageTurnEffect } from '@libraz/mejiro';
import { defineComponent, h, type PropType, type SlotsType, type VNode } from 'vue';
import type { PageTurnState } from './usePageTurn.js';

/**
 * Turn layer that stacks the destination page, the live current spread, the
 * curl flap and its shadow. The root is always rendered, so the live spread is
 * never remounted when the effect changes or a turn starts; the other layers
 * exist only while a turn is in flight. Pair it with `usePageTurn`, which moves
 * the layers frame by frame: `<MejiroPageTurn v-bind="pageTurn.layerProps.value">`.
 * The turn handlers in those props fall through to the root.
 *
 * Slots: `default` is the live current spread, `destination` the page the turn
 * lands on, and `flap` the face of the turning sheet for `curl` (a plain paper
 * face when absent).
 */
export const MejiroPageTurn = defineComponent({
  name: 'MejiroPageTurn',
  props: {
    /**
     * Turn effect, used as given: pass it through `resolveTurnEffect` from `@libraz/mejiro/render` to honour
     * reduced motion, e.g. `resolveTurnEffect(effect, { reducedMotion })`.
     */
    effect: { type: String as PropType<PageTurnEffect>, required: true },
    /** Turn in flight, as `usePageTurn` reports it; `null` or absent while idle. @defaultValue null */
    turn: { type: Object as PropType<PageTurnState | null>, default: null },
    /** Direction in which pages advance; decides the flap's edge. @defaultValue 'rtl' */
    pageProgressionDirection: {
      type: String as PropType<PageProgressionDirection>,
      default: 'rtl',
    },
    /** Width of one page in pixels; the width of the flap's window. */
    pageWidth: { type: Number, required: true },
    /** Receives the root element; `usePageTurn().layerProps` supplies it. */
    layerRef: {
      type: Function as PropType<(element: HTMLElement | null) => void>,
      default: undefined,
    },
  },
  slots: Object as SlotsType<{
    /** The live current spread. */
    default?: () => VNode[];
    /** The page the turn lands on. */
    destination?: () => VNode[];
    /** The face of the turning sheet for `curl`. */
    flap?: () => VNode[];
  }>,
  setup(props, { slots }) {
    function setLayer(el: unknown): void {
      props.layerRef?.((el as HTMLElement | null) ?? null);
    }

    return () => {
      const turn = props.turn;
      const turning = turn !== null;
      const flapStyle =
        props.pageProgressionDirection === 'ltr'
          ? { width: `${props.pageWidth}px`, left: 'auto', right: '0px' }
          : { width: `${props.pageWidth}px`, left: '0px', right: 'auto' };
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
