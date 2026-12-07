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
import { type InChapterAnchor, orderAnchorRange } from '@libraz/mejiro/book';
import type { MaybeRefOrGetter, Ref } from 'vue';
import { toIndex } from './persistence.js';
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
  /**
   * Storage key — usually scoped per-book. A ref or getter re-hydrates the list
   * when the key changes; a plain string is read once.
   */
  key: MaybeRefOrGetter<string>;
  /**
   * Storage backend. Defaults to `window.localStorage` when available.
   * SSR consumers can omit this and the composable will fall back to in-memory.
   * It is read once at setup; only `key` triggers a re-hydration.
   */
  storage?: MejiroStorage;
  /**
   * Debounce delay (ms): the latest value is written this long after the last
   * change. A pending write is flushed on page hide, key change and scope
   * dispose. Negative and non-finite values fall back to the default.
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

/** Return value of {@link useAnnotations}. */
export interface UseAnnotationsReturn {
  /** Currently saved annotations, sorted by chapter / paragraph / charIndex. */
  annotations: Readonly<Ref<readonly Annotation[]>>;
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
}

/** Parses and sorts a stored annotation list; `null` when it is unreadable. */
function parseSorted(raw: string | null): readonly Annotation[] | null {
  const parsed = parseAnnotations(raw);
  return parsed ? toSortedAnnotations(parsed) : null;
}

function withIndexes(anchor: InChapterAnchor): InChapterAnchor {
  return { paragraphIndex: toIndex(anchor.paragraphIndex), charIndex: toIndex(anchor.charIndex) };
}

/** Floors and clamps the position fields present on `value` to what the stored-list parser accepts; drops a non-finite `createdAt`. */
function withIndexesIn<T extends AnnotationPatch>(value: T): T {
  const next = { ...value };
  if (next.chapterIndex !== undefined) next.chapterIndex = toIndex(next.chapterIndex);
  if (next.start) next.start = withIndexes(next.start);
  if (next.end) next.end = withIndexes(next.end);
  if (next.createdAt !== undefined && !Number.isFinite(next.createdAt)) delete next.createdAt;
  return next;
}

/**
 * Persistence helper for reader annotations. Returns the saved annotation list
 * plus add / update / remove helpers. Pair with the `annotations` prop on
 * {@link MejiroReader} to render the corresponding highlight rectangles.
 *
 * ```ts
 * const { annotations, add } = useAnnotations({ key: () => `mejiro:ann:${bookId.value}` });
 * const reader = ref<MejiroReaderHandle | null>(null);
 *
 * // Save a highlight at the current visible range:
 * const range = reader.value?.getVisibleRange();
 * if (range) add({ chapterIndex: range.start.chapterIndex, start: range.start, end: range.end, color: 'yellow' });
 *
 * // <MejiroReader :epub="book" :annotations="annotations" ref="reader" />
 * ```
 */
export function useAnnotations(options: UseAnnotationsOptions): UseAnnotationsReturn {
  const list = usePersistedList<Annotation>({
    key: options.key,
    storage: options.storage,
    debounceMs: options.debounceMs,
    onError: options.onError,
    onChange: (next) => options.onAnnotationsChange?.(next),
    parse: parseSorted,
    serialize: serializeAnnotations,
    sort: toSortedAnnotations,
  });

  function add(input: AnnotationInput): Annotation {
    const clean = withIndexesIn(input);
    const { start, end } = orderAnchorRange(clean);
    const annotation: Annotation = {
      ...clean,
      start,
      end,
      id: input.id ? input.id : createAnnotationId(),
      createdAt:
        input.createdAt !== undefined && Number.isFinite(input.createdAt)
          ? input.createdAt
          : Date.now(),
    };
    list.put(annotation);
    return annotation;
  }

  function update(id: string, rawPatch: AnnotationPatch): void {
    const patch = withIndexesIn(rawPatch);
    const current = list.items.value.find((annotation) => annotation.id === id);
    if (current && (patch.start || patch.end)) {
      const { start, end } = orderAnchorRange({
        start: patch.start ?? current.start,
        end: patch.end ?? current.end,
      });
      list.update(id, { ...patch, start, end });
      return;
    }
    list.update(id, patch);
  }

  return {
    annotations: list.items,
    add,
    remove: list.remove,
    update,
    clear: list.clear,
  };
}
