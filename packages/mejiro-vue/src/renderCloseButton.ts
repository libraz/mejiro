import { h, type VNode } from 'vue';

/** A text-less "x" button; `key` is set only when given. */
export function renderCloseButton(
  className: string,
  label: string,
  onClick: () => void,
  key?: string,
): VNode {
  return h(
    'button',
    {
      ...(key === undefined ? {} : { key }),
      type: 'button',
      class: className,
      'aria-label': label,
      onClick,
    },
    [h('span', { 'aria-hidden': 'true' }, '×')],
  );
}
