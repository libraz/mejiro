import {
  type Annotation,
  type AnnotationInput,
  type AnnotationPatch,
  createAnnotationId,
  type MejiroError,
  type MejiroStorage,
  parseAnnotations,
  serializeAnnotations,
  toSortedAnnotations,
} from '@libraz/mejiro';
import { orderAnchorRange } from '@libraz/mejiro/book';
import { useCallback, useMemo } from 'react';
import { mergeDefined, snapAnnotation, withoutBadCreatedAt } from './persistence.js';
import { usePersistedList } from './usePersistedList.js';

/**
 * A user-authored annotation on a book — a half-open range of in-chapter
 * anchors plus optional metadata (color, note). Pair with the `annotations`
 * prop on {@link MejiroReader} to render highlights, or with `goToAnchor` to
 * implement bookmarks.
 */
export type { Annotation };

/** Options for {@link useAnnotations}. */
export interface UseAnnotationsOptions {
  /** Storage key — usually scoped per-book (e.g. `mejiro:annotations:${bookId}`). */
  key: string;
  /**
   * Storage backend. Defaults to `window.localStorage` when available.
   * SSR consumers can omit this and the hook will fall back to in-memory.
   * The latest reference is always used, so an object literal recreated on
   * every render is safe — only `key` triggers a re-hydration.
   */
  storage?: MejiroStorage;
  /**
   * Debounce delay (ms): the latest value is written this long after the last
   * change. A pending write is flushed on page hide, key change and unmount.
   * Negative and non-finite values fall back to the default.
   * @defaultValue 250
   */
  debounceMs?: number;
  /**
   * Called immediately after each mutation (`add` / `remove` / `update` /
   * `clear`) with the new annotation list. Use to mirror state to a server
   * — `storage` only covers the local persistence side. Not invoked on
   * initial hydration or when the `key` changes.
   */
  onAnnotationsChange?: (next: readonly Annotation[]) => void;
  /**
   * Receives a storage failure: `storage-read-failed` or `storage-corrupt` when
   * hydrating (the list starts empty, and the stored value is left alone until
   * the next mutation), `storage-write-failed` when a write or removal throws
   * (the in-memory list is kept). Without it the error goes to `console.warn`.
   */
  onError?: (error: MejiroError) => void;
}

/** Props {@link useAnnotations} hands to `MejiroReader`. */
export interface AnnotationsReaderProps {
  /** The saved annotations. */
  annotations: readonly Annotation[];
  /** Adds the annotation the reader's selection menu creates. */
  onAnnotationAdd: (input: AnnotationInput) => void;
  /** Patches the annotation the reader's highlight list edits. */
  onAnnotationUpdate: (id: string, patch: AnnotationPatch) => void;
  /** Removes the annotation the reader's highlight list deletes. */
  onAnnotationRemove: (id: string) => void;
}

/** Return value of {@link useAnnotations}. */
export interface UseAnnotationsReturn {
  /** Currently saved annotations, sorted by chapter / paragraph / charIndex. */
  annotations: readonly Annotation[];
  /**
   * Add an annotation. `start` and `end` may come in either order; they are
   * stored in reading order. `id` and `createdAt` are auto-filled when omitted
   * (an empty `id` or a non-finite `createdAt` counts as omitted); an existing
   * annotation with the same `id` is replaced. Positions are floored and
   * clamped to 0..`Number.MAX_SAFE_INTEGER` (`NaN` counts as 0), so a stored
   * entry always parses back.
   */
  add(input: AnnotationInput): Annotation;
  /** Remove an annotation by id. */
  remove(id: string): void;
  /**
   * Patch an annotation by id. Pass `undefined` on a field to leave it untouched.
   * `start` and `end` may come in either order; they are stored in reading order.
   * Positions are floored and clamped to 0..`Number.MAX_SAFE_INTEGER` (`NaN`
   * counts as 0) and a non-finite `createdAt` is ignored, so a stored entry
   * always parses back.
   */
  update(id: string, patch: AnnotationPatch): void;
  /** Remove all annotations. */
  clear(): void;
  /** Props to spread on `MejiroReader`: `<MejiroReader {...annotations.readerProps} />`. */
  readerProps: AnnotationsReaderProps;
}

/** Parses and sorts a stored annotation list; `null` when it cannot be read. */
function parseSorted(raw: string | null): readonly Annotation[] | null {
  const parsed = parseAnnotations(raw);
  return parsed && toSortedAnnotations(parsed);
}

/**
 * Persistence helper for reader annotations. Returns the saved annotation list
 * plus add / update / remove helpers. Pair with the `annotations` prop on
 * {@link MejiroReader} to render the corresponding highlight rectangles.
 *
 * ```tsx
 * const { annotations, add } = useAnnotations({ key: `mejiro:ann:${bookId}` });
 * const handle = useRef<MejiroReaderHandle>(null);
 *
 * // Save a highlight at the current visible range:
 * const range = handle.current?.getVisibleRange();
 * if (range) add({ ...range, color: 'yellow' });
 *
 * <MejiroReader epub={book} annotations={annotations} ref={handle} />
 * ```
 */
export function useAnnotations(options: UseAnnotationsOptions): UseAnnotationsReturn {
  const {
    items: annotations,
    getItems,
    applyNext,
    commit,
    remove,
    clear,
  } = usePersistedList<Annotation>({
    key: options.key,
    storage: options.storage,
    debounceMs: options.debounceMs,
    parse: parseSorted,
    serialize: serializeAnnotations,
    onChange: options.onAnnotationsChange,
    onError: options.onError,
  });

  const add = useCallback<UseAnnotationsReturn['add']>(
    (input) => {
      const snapped = snapAnnotation({
        ...input,
        id: input.id || createAnnotationId(),
        createdAt: Number.isFinite(input.createdAt) ? input.createdAt : Date.now(),
      } as Annotation);
      const annotation: Annotation = { ...snapped, ...orderAnchorRange(snapped) };
      const others = getItems().filter((existing) => existing.id !== annotation.id);
      const next = toSortedAnnotations([...others, annotation]);
      applyNext(next);
      commit(next);
      return annotation;
    },
    [commit, applyNext, getItems],
  );

  const update = useCallback(
    (id: string, patch: AnnotationPatch) => {
      let changed = false;
      const next = getItems().map((annotation) => {
        if (annotation.id !== id) return annotation;
        changed = true;
        const snapped = snapAnnotation(
          mergeDefined<Annotation>(annotation, withoutBadCreatedAt(patch)),
        );
        return { ...snapped, ...orderAnchorRange(snapped), id };
      });
      if (!changed) return;
      const sorted = toSortedAnnotations(next);
      applyNext(sorted);
      commit(sorted);
    },
    [commit, applyNext, getItems],
  );

  const readerProps = useMemo<AnnotationsReaderProps>(
    () => ({
      annotations,
      onAnnotationAdd: add,
      onAnnotationUpdate: update,
      onAnnotationRemove: remove,
    }),
    [annotations, add, update, remove],
  );

  return { annotations, add, remove, update, clear, readerProps };
}
