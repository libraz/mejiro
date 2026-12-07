import type { MenuAnchorRect, SelectionMenuItem } from '@libraz/mejiro';
import { type BoxSize, placeMenu } from '@libraz/mejiro/render';
import {
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  type PropType,
  ref,
  type VNode,
  watch,
} from 'vue';
import { useI18n } from './i18n.js';
import { isImeKey } from './imeKey.js';

const ITEM_SELECTOR = '[role="menuitem"]';

const UNBOUNDED: BoxSize = {
  width: Number.POSITIVE_INFINITY,
  height: Number.POSITIVE_INFINITY,
};

/**
 * Floating menu for a text selection: optional highlight swatches above a row
 * of action buttons. It takes focus on mount, moves it with the arrow keys,
 * and emits `dismiss` on Escape or a press outside.
 */
export const MejiroSelectionMenu = defineComponent({
  name: 'MejiroSelectionMenu',
  props: {
    /** Rectangle the menu points at, in the local coordinates of the menu's parent element. */
    anchorRect: { type: Object as PropType<MenuAnchorRect>, required: true },
    /** Menu items in display order; only the first of items sharing an id is drawn. */
    items: { type: Array as PropType<readonly SelectionMenuItem[]>, required: true },
    /** Highlight colors offered as swatches; none are drawn when absent or empty. */
    colors: { type: Array as PropType<readonly string[]>, default: undefined },
  },
  emits: {
    /** An item was chosen; carries its id. */
    'item-select': (_id: string) => true,
    /** A swatch was chosen; carries its color. */
    'color-select': (_color: string) => true,
    /** Escape was pressed or a press landed outside the menu. */
    dismiss: () => true,
  },
  setup(props, { emit }) {
    const messages = useI18n();
    const root = ref<HTMLElement | null>(null);
    const position = ref(
      placeMenu({ anchor: props.anchorRect, menu: { width: 0, height: 0 }, parent: UNBOUNDED }),
    );

    function measure(): void {
      const el = root.value;
      if (!el) return;
      const parent = el.parentElement;
      position.value = placeMenu({
        anchor: props.anchorRect,
        menu: { width: el.offsetWidth, height: el.offsetHeight },
        parent: parent ? { width: parent.clientWidth, height: parent.clientHeight } : UNBOUNDED,
      });
    }

    watch(
      () => {
        const { left, top, width, height } = props.anchorRect;
        const seen = new Set<string>();
        const content = props.items
          .filter((item) => !seen.has(item.id) && seen.add(item.id))
          .map((item) => `${item.id}\u0000${item.label}`)
          .concat(props.colors ?? [])
          .join('\u0000');
        return [left, top, width, height, content].join('\u0000');
      },
      measure,
      { flush: 'post' },
    );

    function onKey(e: KeyboardEvent): void {
      if (e.key === 'Escape' && !isImeKey(e)) emit('dismiss');
    }
    function onPress(e: PointerEvent): void {
      if (!root.value?.contains(e.target as Node | null)) emit('dismiss');
    }

    onMounted(() => {
      measure();
      root.value?.querySelector<HTMLElement>(ITEM_SELECTOR)?.focus({ preventScroll: true });
      document.addEventListener('keydown', onKey);
      document.addEventListener('pointerdown', onPress, true);
    });
    onBeforeUnmount(() => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPress, true);
    });

    function moveFocus(e: KeyboardEvent): void {
      const menuEl = e.currentTarget as HTMLElement;
      const all = [...menuEl.querySelectorAll<HTMLElement>(ITEM_SELECTOR)];
      const at = all.indexOf(document.activeElement as HTMLElement);
      let next: number;
      switch (e.key) {
        case 'ArrowDown':
        case 'ArrowRight':
          next = at + 1;
          break;
        case 'ArrowUp':
        case 'ArrowLeft':
          next = at - 1;
          break;
        case 'Home':
          next = 0;
          break;
        case 'End':
          next = all.length - 1;
          break;
        default:
          return;
      }
      e.preventDefault();
      all[(next + all.length) % all.length]?.focus();
    }

    return (): VNode => {
      const swatches = props.colors ?? [];
      const seen = new Set<string>();
      const unique = props.items.filter((item) => !seen.has(item.id) && seen.add(item.id));
      return h(
        'div',
        {
          ref: root,
          role: 'menu',
          class: 'mejiro-selection-menu',
          style: {
            position: 'absolute',
            left: `${position.value.left}px`,
            top: `${position.value.top}px`,
          },
          onKeydown: moveFocus,
        },
        [
          swatches.length > 0
            ? h(
                'div',
                {
                  key: 'colors',
                  class: 'mejiro-selection-menu-colors',
                  role: 'group',
                  'aria-label': messages.value.selectionHighlight,
                },
                swatches.map((color, i) =>
                  h('button', {
                    key: i,
                    type: 'button',
                    role: 'menuitem',
                    class: 'mejiro-selection-menu-color',
                    'aria-label': `${messages.value.selectionHighlight} ${i + 1}`,
                    style: { backgroundColor: color },
                    onClick: () => emit('color-select', color),
                  }),
                ),
              )
            : null,
          ...unique.map((item) =>
            h(
              'button',
              {
                key: item.id,
                type: 'button',
                role: 'menuitem',
                class: 'mejiro-selection-menu-item',
                onClick: () => emit('item-select', item.id),
              },
              item.label,
            ),
          ),
        ],
      );
    };
  },
});

/** Props accepted by {@link MejiroSelectionMenu}. */
export type MejiroSelectionMenuProps = InstanceType<typeof MejiroSelectionMenu>['$props'];
