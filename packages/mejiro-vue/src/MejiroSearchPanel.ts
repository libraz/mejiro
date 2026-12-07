import type { BookSearchMatch } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { defineComponent, h, type PropType, ref, watch } from 'vue';
import { formatMessage, useI18n } from './i18n.js';

/**
 * In-book search panel: a search field, the result count and one button per
 * hit showing its chapter and an excerpt with the match wrapped in `<mark>`.
 * It runs no search itself; the host feeds `matches` from the reported query.
 */
export const MejiroSearchPanel = defineComponent({
  name: 'MejiroSearchPanel',
  props: {
    /** Current search text. The panel shows it and reports edits; it runs no search itself. */
    query: { type: String, required: true },
    /** Hits to list, in the order given (typically from `searchBook`). */
    matches: { type: Array as PropType<readonly BookSearchMatch[]>, required: true },
    /** EPUB the matches belong to; supplies the chapter titles. */
    epub: { type: Object as PropType<EpubBook>, required: true },
  },
  emits: {
    /** The search text changed; not emitted while an IME composition is in progress. */
    'update:query': (_query: string) => true,
    /** The user picked a hit; carries the match. */
    'match-select': (_match: BookSearchMatch) => true,
  },
  setup(props, { emit }) {
    const messages = useI18n();
    const draft = ref(props.query);
    let composing = false;
    let reported = props.query;

    watch(
      () => props.query,
      (value) => {
        draft.value = value;
        reported = value;
      },
    );

    const report = (value: string) => {
      if (value === reported) return;
      reported = value;
      emit('update:query', value);
    };

    return () => {
      const count = props.matches.length;
      return h('div', { class: 'mejiro-reader-search' }, [
        h('input', {
          key: 'input',
          type: 'search',
          class: 'mejiro-reader-search-input',
          value: draft.value,
          placeholder: messages.value.searchPlaceholder,
          'aria-label': messages.value.searchTitle,
          autocomplete: 'off',
          enterkeyhint: 'search',
          onInput: (e: Event) => {
            const value = (e.target as HTMLInputElement).value;
            draft.value = value;
            if (!(composing || (e as InputEvent).isComposing)) report(value);
          },
          onCompositionstart: () => {
            composing = true;
          },
          onCompositionend: (e: Event) => {
            composing = false;
            report((e.target as HTMLInputElement).value);
          },
        }),
        props.query && count > 0
          ? h(
              'div',
              { key: 'count', class: 'mejiro-reader-search-count', role: 'status' },
              formatMessage(messages.value.searchResultCount, { count }),
            )
          : null,
        props.query && count === 0
          ? h(
              'div',
              { key: 'empty', class: 'mejiro-reader-list-empty', role: 'status' },
              formatMessage(messages.value.searchEmpty, { query: props.query }),
            )
          : null,
        count > 0
          ? h(
              'ul',
              {
                key: 'list',
                class: 'mejiro-reader-list',
                'aria-label': messages.value.searchTitle,
              },
              props.matches.map((m, i) =>
                h('li', { key: i, class: 'mejiro-reader-list-item' }, [
                  h(
                    'button',
                    {
                      type: 'button',
                      class: 'mejiro-reader-list-main',
                      onClick: () => emit('match-select', m),
                    },
                    [
                      h(
                        'span',
                        { class: 'mejiro-reader-list-chapter' },
                        props.epub.chapters[m.chapterIndex]?.title ??
                          formatMessage(messages.value.chapterN, { n: m.chapterIndex + 1 }),
                      ),
                      h('span', { class: 'mejiro-reader-list-excerpt' }, [
                        m.before,
                        h('mark', { class: 'mejiro-reader-search-hit' }, m.match),
                        m.after,
                      ]),
                    ],
                  ),
                ]),
              ),
            )
          : null,
      ]);
    };
  },
});

/** Props accepted by {@link MejiroSearchPanel}. */
export type MejiroSearchPanelProps = InstanceType<typeof MejiroSearchPanel>['$props'];
