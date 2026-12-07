// @vitest-environment happy-dom

import { DEFAULT_HIGHLIGHT_COLORS, type MenuAnchorRect } from '@libraz/mejiro';
import { fireEvent, screen } from '@testing-library/vue';
import { mount as mountVue, type VueWrapper } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { enMessages } from '../src/i18n.js';
import { MejiroSelectionMenu } from '../src/MejiroSelectionMenu.js';

const ITEMS = [
  { id: 'highlight', label: 'Highlight' },
  { id: 'copy', label: 'Copy' },
  { id: 'dict', label: 'Dictionary' },
];
const ANCHOR: MenuAnchorRect = { left: 100, top: 200, width: 50, height: 30 };

// Laid-out sizes: the menu is 200x40 inside a 360x600 parent; the menu keeps an 8px gap.
const MENU_SIZE = { width: 200, height: 40 };
const PARENT_SIZE = { width: 360, height: 600 };
const GAP = 8;

function sizeOf(el: Element, axis: 'width' | 'height'): number {
  if (el.classList.contains('mejiro-selection-menu')) return MENU_SIZE[axis];
  if (el.classList.contains('host')) return PARENT_SIZE[axis];
  return 0;
}

/** The prototype on the element chain that defines a getter, so it can be spied on. */
function ownerOf(name: string): object {
  let proto: object | null = Object.getPrototypeOf(document.createElement('div'));
  while (proto && !Object.getOwnPropertyDescriptor(proto, name)) {
    proto = Object.getPrototypeOf(proto);
  }
  if (!proto) throw new Error(`no ${name} getter`);
  return proto;
}

const SIZE_GETTERS = [
  ['offsetWidth', 'width'],
  ['offsetHeight', 'height'],
  ['clientWidth', 'width'],
  ['clientHeight', 'height'],
] as const;

beforeEach(() => {
  for (const [name, axis] of SIZE_GETTERS) {
    vi.spyOn(ownerOf(name) as HTMLElement, name, 'get').mockImplementation(function (
      this: HTMLElement,
    ) {
      return sizeOf(this, axis);
    });
  }
});

// Mounted straight into the body: moving a node after mount, as the render helper does, drops focus.
const mounted: VueWrapper[] = [];

afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount();
  vi.restoreAllMocks();
});

function mount(props: Record<string, unknown> = {}) {
  const onItemSelect = vi.fn();
  const onColorSelect = vi.fn();
  const onDismiss = vi.fn();
  const Host = defineComponent({
    render: () =>
      h('div', { class: 'host' }, [
        h(MejiroSelectionMenu, {
          anchorRect: ANCHOR,
          items: ITEMS,
          onItemSelect,
          onColorSelect,
          onDismiss,
          ...props,
        }),
      ]),
  });
  const wrapper = mountVue(Host, { attachTo: document.body });
  mounted.push(wrapper);
  const menu = wrapper.element.querySelector('.mejiro-selection-menu') as HTMLElement;
  return { menu, unmount: () => wrapper.unmount(), onItemSelect, onColorSelect, onDismiss };
}

describe('MejiroSelectionMenu (Vue)', () => {
  it('renders a menu of buttons named by their labels', () => {
    const { menu } = mount();
    expect(menu.getAttribute('role')).toBe('menu');
    const items = [...menu.querySelectorAll('.mejiro-selection-menu-item')];
    expect(items.map((i) => [i.tagName, i.getAttribute('role'), i.textContent])).toEqual([
      ['BUTTON', 'menuitem', 'Highlight'],
      ['BUTTON', 'menuitem', 'Copy'],
      ['BUTTON', 'menuitem', 'Dictionary'],
    ]);
    expect(screen.getByRole('menuitem', { name: 'Dictionary' })).toBeTruthy();
  });

  it('reports the id of the chosen item', () => {
    const { onItemSelect } = mount();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Copy' }));
    expect(onItemSelect.mock.calls).toEqual([['copy']]);
  });

  it('draws only the first of items sharing an id', () => {
    const { menu } = mount({
      items: [...ITEMS, { id: 'copy', label: 'Copy again' }],
    });
    const labels = [...menu.querySelectorAll('.mejiro-selection-menu-item')].map(
      (i) => i.textContent,
    );
    expect(labels).toEqual(['Highlight', 'Copy', 'Dictionary']);
  });

  it.each([
    ['not given', undefined],
    ['empty', []],
  ])('draws no swatches when colors are %s', (_name, colors) => {
    const { menu } = mount({ colors });
    expect(menu.querySelector('.mejiro-selection-menu-colors')).toBeNull();
    expect(menu.querySelector('.mejiro-selection-menu-color')).toBeNull();
  });

  it('draws a named swatch per color and reports the chosen one', () => {
    const { menu, onColorSelect } = mount({ colors: DEFAULT_HIGHLIGHT_COLORS });
    const swatches = [...menu.querySelectorAll<HTMLButtonElement>('.mejiro-selection-menu-color')];
    expect(swatches).toHaveLength(DEFAULT_HIGHLIGHT_COLORS.length);
    expect(swatches.every((s) => s.tagName === 'BUTTON')).toBe(true);
    expect(swatches.map((s) => s.getAttribute('aria-label'))).toEqual(
      DEFAULT_HIGHLIGHT_COLORS.map((_c, i) => `${enMessages.selectionHighlight} ${i + 1}`),
    );
    expect(swatches[1]?.style.backgroundColor).toBe(DEFAULT_HIGHLIGHT_COLORS[1]);
    fireEvent.click(swatches[1] as HTMLButtonElement);
    expect(onColorSelect.mock.calls).toEqual([[DEFAULT_HIGHLIGHT_COLORS[1]]]);
  });

  it('dismisses on Escape', () => {
    const { onDismiss } = mount();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('ignores an Escape that ends an input-method composition', () => {
    const { onDismiss } = mount();
    fireEvent.keyDown(document, { key: 'Escape', keyCode: 229, isComposing: false });
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('dismisses on a press outside but not inside', () => {
    const { menu, onDismiss } = mount();
    fireEvent.pointerDown(menu.querySelector('.mejiro-selection-menu-item') as HTMLElement);
    expect(onDismiss).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('stops listening once unmounted', () => {
    const { unmount, onDismiss } = mount();
    unmount();
    mounted.pop();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.pointerDown(document.body);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it('focuses the first item and moves focus with the arrow keys', () => {
    const { menu } = mount();
    const items = [...menu.querySelectorAll<HTMLElement>('[role="menuitem"]')];
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0] as HTMLElement, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(items[1] as HTMLElement, { key: 'End' });
    expect(document.activeElement).toBe(items[2]);
    fireEvent.keyDown(items[2] as HTMLElement, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(items[0] as HTMLElement, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(items[2]);
  });

  describe('placement', () => {
    // The measured position lands on Vue's next flush, before the browser paints.
    const at = async (anchorRect: MenuAnchorRect) => {
      const { menu } = mount({ anchorRect });
      await nextTick();
      return [menu.style.left, menu.style.top];
    };

    it('sits above the anchor, centred on it', async () => {
      expect(await at(ANCHOR)).toEqual([`${125 - 100}px`, `${200 - 40 - GAP}px`]);
    });

    it('goes below the anchor when there is no room above', async () => {
      expect(await at({ left: 100, top: 20, width: 50, height: 30 })).toEqual([
        '25px',
        `${50 + GAP}px`,
      ]);
    });

    it('stays inside the right edge of the parent', async () => {
      expect((await at({ left: 330, top: 200, width: 20, height: 30 }))[0]).toBe(`${360 - 200}px`);
    });

    it('stays inside the left edge of the parent', async () => {
      expect((await at({ left: 0, top: 200, width: 10, height: 30 }))[0]).toBe('0px');
    });

    it('re-measures when an item label changes and the item count does not', async () => {
      let width = 100;
      vi.spyOn(ownerOf('offsetWidth') as HTMLElement, 'offsetWidth', 'get').mockImplementation(
        function (this: HTMLElement) {
          return this.classList.contains('mejiro-selection-menu') ? width : sizeOf(this, 'width');
        },
      );
      const anchorRect = { left: 300, top: 200, width: 20, height: 30 };
      const items = ref([{ id: 'a', label: 'Hi' }]);
      const Host = defineComponent({
        render: () =>
          h('div', { class: 'host' }, [h(MejiroSelectionMenu, { anchorRect, items: items.value })]),
      });
      const wrapper = mountVue(Host, { attachTo: document.body });
      mounted.push(wrapper);
      const menu = wrapper.element.querySelector('.mejiro-selection-menu') as HTMLElement;
      await nextTick();
      expect(menu.style.left).toBe(`${360 - 100}px`);

      width = 250;
      items.value[0].label = 'A much longer label';
      await nextTick();
      await nextTick();

      expect(menu.style.left).toBe(`${360 - 250}px`);
    });

    it('stays inside the bottom edge when neither side has room', async () => {
      expect((await at({ left: 100, top: 30, width: 50, height: 560 }))[1]).toBe(`${600 - 40}px`);
    });
  });

  it('passes attributes and class through to the root', () => {
    const wrapper = mountVue(MejiroSelectionMenu, {
      props: { anchorRect: ANCHOR, items: ITEMS },
      attrs: { class: 'extra', 'data-testid': 'menu' },
      attachTo: document.body,
    });
    mounted.push(wrapper);
    const root = wrapper.element as HTMLElement;
    expect(root.className).toBe('mejiro-selection-menu extra');
    expect(root.getAttribute('data-testid')).toBe('menu');
  });
});
