import {
  type ComponentPropsWithoutRef,
  type ForwardedRef,
  forwardRef,
  type ReactNode,
  type RefAttributes,
} from 'react';
import { useI18n } from './i18n.js';
import { joinClass } from './joinClass.js';
import type { VolumeInfo } from './useLibrary.js';

/**
 * Props for {@link MejiroShelf}; other `section` attributes go to the root
 * element, except `title`, which here is the heading text.
 */
export interface MejiroShelfProps<T = unknown> extends ComponentPropsWithoutRef<'section'> {
  /** Volumes to display. */
  volumes: readonly VolumeInfo<T>[];
  /** ID of the currently active volume (highlighted in the grid). */
  currentId?: string;
  /** Called with the volume the user picks. */
  onVolumeSelect?: (volume: VolumeInfo<T>) => void;
  /** Heading shown above the grid. Defaults to the active message catalog's `shelfTitle`. */
  title?: string;
}

/**
 * Visual bookshelf picker. Renders each volume as a card with cover, label,
 * and author. Pair with {@link useLibrary} to drive selection.
 */
export const MejiroShelf = forwardRef(function MejiroShelf<T = unknown>(
  { volumes, currentId, onVolumeSelect, title, className, ...rest }: MejiroShelfProps<T>,
  ref: ForwardedRef<HTMLElement>,
): ReactNode {
  const messages = useI18n();
  const resolvedTitle = title ?? messages.shelfTitle;
  return (
    <section
      aria-label={resolvedTitle}
      {...rest}
      ref={ref}
      className={joinClass('mejiro-shelf', className)}
    >
      <header className="mejiro-shelf-header">
        <span className="mejiro-shelf-title">{resolvedTitle}</span>
      </header>
      <ul className="mejiro-shelf-grid">
        {volumes.map((v) => (
          <li key={v.id} className="mejiro-shelf-item">
            <button
              type="button"
              className={`mejiro-shelf-card${v.id === currentId ? ' is-active' : ''}`}
              onClick={() => onVolumeSelect?.(v)}
            >
              {v.cover ? (
                <span
                  className="mejiro-shelf-cover"
                  style={{ backgroundImage: `url(${JSON.stringify(v.cover)})` }}
                  aria-hidden="true"
                />
              ) : (
                <span className="mejiro-shelf-cover mejiro-shelf-cover--blank" aria-hidden="true" />
              )}
              <span className="mejiro-shelf-meta">
                <span className="mejiro-shelf-label">{v.label}</span>
                {v.author && <span className="mejiro-shelf-author">{v.author}</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}) as <T = unknown>(props: MejiroShelfProps<T> & RefAttributes<HTMLElement>) => ReactNode;
