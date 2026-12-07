import type { MenuAnchorRect, SelectionMenuItem } from '@libraz/mejiro';
import { type BoxSize, placeMenu } from '@libraz/mejiro/render';
import {
  type ComponentPropsWithoutRef,
  forwardRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useI18n } from './i18n.js';
import { isImeKey } from './imeKey.js';
import { joinClass } from './joinClass.js';

const ITEM_SELECTOR = '[role="menuitem"]';

/** Props for {@link MejiroSelectionMenu}; other `div` attributes go to the root element. */
export interface MejiroSelectionMenuProps extends ComponentPropsWithoutRef<'div'> {
  /** Rectangle the menu points at, in the local coordinates of the menu's parent element. */
  anchorRect: MenuAnchorRect;
  /** Menu items in display order; only the first of items sharing an id is drawn. */
  items: readonly SelectionMenuItem[];
  /** Highlight colors offered as swatches; none are drawn when absent or empty. */
  colors?: readonly string[];
  /** Called with the id of the chosen item. */
  onItemSelect: (id: string) => void;
  /** Called with the chosen swatch color. */
  onColorSelect?: (color: string) => void;
  /** Called on Escape and on a press outside the menu. */
  onDismiss: () => void;
}

const UNBOUNDED: BoxSize = {
  width: Number.POSITIVE_INFINITY,
  height: Number.POSITIVE_INFINITY,
};

/**
 * Floating menu for a text selection: optional highlight swatches above a row
 * of action buttons. It takes focus on mount, moves it with the arrow keys,
 * and asks to be dismissed on Escape or a press outside.
 */
export const MejiroSelectionMenu = forwardRef<HTMLDivElement, MejiroSelectionMenuProps>(
  function MejiroSelectionMenu(
    {
      anchorRect,
      items,
      colors,
      onItemSelect,
      onColorSelect,
      onDismiss,
      className,
      style,
      onKeyDown,
      ...rest
    },
    ref,
  ): ReactNode {
    const messages = useI18n();
    const rootRef = useRef<HTMLDivElement>(null);
    useImperativeHandle(ref, () => rootRef.current as HTMLDivElement, []);
    const [position, setPosition] = useState(() =>
      placeMenu({ anchor: anchorRect, menu: { width: 0, height: 0 }, parent: UNBOUNDED }),
    );
    const swatches = colors ?? [];

    const { left, top, width, height } = anchorRect;
    const seen = new Set<string>();
    const unique = items.filter((item) => !seen.has(item.id) && seen.add(item.id));
    const contentKey = [...unique.flatMap((item) => [item.id, item.label]), ...swatches].join(
      '\u0000',
    );
    // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when the content or anchor changes
    useLayoutEffect(() => {
      const el = rootRef.current;
      if (!el) return;
      const parent = el.parentElement;
      setPosition(
        placeMenu({
          anchor: { left, top, width, height },
          menu: { width: el.offsetWidth, height: el.offsetHeight },
          parent: parent ? { width: parent.clientWidth, height: parent.clientHeight } : UNBOUNDED,
        }),
      );
    }, [left, top, width, height, contentKey]);

    useEffect(() => {
      rootRef.current?.querySelector<HTMLElement>(ITEM_SELECTOR)?.focus({ preventScroll: true });
    }, []);

    useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !isImeKey(e)) onDismiss();
      };
      const onPress = (e: PointerEvent) => {
        if (!rootRef.current?.contains(e.target as Node | null)) onDismiss();
      };
      document.addEventListener('keydown', onKey);
      document.addEventListener('pointerdown', onPress, true);
      return () => {
        document.removeEventListener('keydown', onKey);
        document.removeEventListener('pointerdown', onPress, true);
      };
    }, [onDismiss]);

    function moveFocus(e: ReactKeyboardEvent<HTMLDivElement>): void {
      onKeyDown?.(e);
      const all = [...e.currentTarget.querySelectorAll<HTMLElement>(ITEM_SELECTOR)];
      const at = all.indexOf(document.activeElement as HTMLElement);
      const targets = new Map([
        ['ArrowDown', at + 1],
        ['ArrowRight', at + 1],
        ['ArrowUp', at - 1],
        ['ArrowLeft', at - 1],
        ['Home', 0],
        ['End', all.length - 1],
      ]);
      const next = targets.get(e.key);
      if (next === undefined) return;
      e.preventDefault();
      all[(next + all.length) % all.length]?.focus();
    }

    return (
      <div
        {...rest}
        ref={rootRef}
        role="menu"
        className={joinClass('mejiro-selection-menu', className)}
        style={{ ...style, position: 'absolute', left: position.left, top: position.top }}
        onKeyDown={moveFocus}
      >
        {swatches.length > 0 && (
          // biome-ignore lint/a11y/useSemanticElements: a group of menu items, not a set of form controls
          <div
            className="mejiro-selection-menu-colors"
            role="group"
            aria-label={messages.selectionHighlight}
          >
            {swatches.map((color, i) => (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: a color may repeat; the position is its identity
                key={i}
                type="button"
                role="menuitem"
                className="mejiro-selection-menu-color"
                aria-label={`${messages.selectionHighlight} ${i + 1}`}
                style={{ backgroundColor: color }}
                onClick={() => onColorSelect?.(color)}
              />
            ))}
          </div>
        )}
        {unique.map((item) => (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            className="mejiro-selection-menu-item"
            onClick={() => onItemSelect(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>
    );
  },
);
