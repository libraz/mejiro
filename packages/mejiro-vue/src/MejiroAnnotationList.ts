import { type Annotation, DEFAULT_HIGHLIGHT_COLORS, toSortedAnnotations } from '@libraz/mejiro';
import { textOfRange } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { computed, defineComponent, getCurrentInstance, h, type PropType } from 'vue';
import { formatMessage, useI18n } from './i18n.js';

/** Length of the highlighted-text excerpt, in code points. */
const EXCERPT_LENGTH = 40;

/**
 * List of highlights and notes: colour, chapter, highlighted text and note per
 * row, with a jump button and an optional remove button. Text is rendered as
 * plain text; clipping long text is left to CSS.
 */
export const MejiroAnnotationList = defineComponent({
  name: 'MejiroAnnotationList',
  props: {
    /** Highlights and notes to list; shown in reading order. */
    annotations: { type: Array as PropType<readonly Annotation[]>, required: true },
    /** EPUB the annotations belong to; supplies chapter titles and the highlighted text. */
    epub: { type: Object as PropType<EpubBook>, required: true },
  },
  emits: {
    /** The user picked a row; carries the annotation, to jump to it. */
    'annotation-select': (_annotation: Annotation) => true,
    /** The user asked to delete an annotation; carries its id. Without a listener rows have no remove button. */
    'annotation-remove': (_id: string) => true,
  },
  setup(props, { emit }) {
    const messages = useI18n();
    // A declared emit never reaches `attrs`, so a listener is read off the current vnode.
    const instance = getCurrentInstance();
    const rows = computed(() =>
      toSortedAnnotations(props.annotations).map((annotation) => {
        const chapter = props.epub.chapters[annotation.chapterIndex];
        const excerpt = chapter
          ? [...textOfRange(chapter, { start: annotation.start, end: annotation.end })]
              .slice(0, EXCERPT_LENGTH)
              .join('')
          : '';
        const title =
          chapter?.title ??
          formatMessage(messages.value.chapterN, { n: annotation.chapterIndex + 1 });
        return { annotation, title, excerpt };
      }),
    );

    return () => {
      const m = messages.value;
      const vnodeProps = instance?.vnode.props as Record<string, unknown> | null | undefined;
      const removable =
        vnodeProps?.onAnnotationRemove != null || vnodeProps?.onAnnotationRemoveOnce != null;
      return h(
        'div',
        { class: 'mejiro-reader-list' },
        rows.value.length === 0
          ? [
              h(
                'div',
                { key: 'empty', class: 'mejiro-reader-list-empty', role: 'status' },
                m.annotationsEmpty,
              ),
            ]
          : [
              h(
                'ul',
                { key: 'list', 'aria-label': m.annotationsTitle },
                rows.value.map(({ annotation, title, excerpt }) =>
                  h('li', { key: annotation.id, class: 'mejiro-reader-list-item' }, [
                    h(
                      'button',
                      {
                        key: 'select',
                        type: 'button',
                        class: 'mejiro-reader-list-main',
                        onClick: () => emit('annotation-select', annotation),
                      },
                      [
                        h('span', {
                          class: 'mejiro-reader-list-swatch',
                          'aria-hidden': 'true',
                          style: {
                            backgroundColor: annotation.color ?? DEFAULT_HIGHLIGHT_COLORS[0],
                          },
                        }),
                        h('span', { class: 'mejiro-reader-list-chapter' }, title),
                        h('span', { class: 'mejiro-reader-list-excerpt' }, excerpt),
                        annotation.note
                          ? h('span', { class: 'mejiro-reader-list-note' }, annotation.note)
                          : null,
                      ],
                    ),
                    removable
                      ? h(
                          'button',
                          {
                            key: 'remove',
                            type: 'button',
                            class: 'mejiro-reader-list-remove',
                            'aria-label': m.annotationRemove,
                            onClick: () => emit('annotation-remove', annotation.id),
                          },
                          [h('span', { 'aria-hidden': 'true' }, '×')],
                        )
                      : null,
                  ]),
                ),
              ),
            ],
      );
    };
  },
});

/** Props accepted by {@link MejiroAnnotationList}. */
export type MejiroAnnotationListProps = InstanceType<typeof MejiroAnnotationList>['$props'];
