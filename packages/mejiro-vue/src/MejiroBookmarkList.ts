import { type Bookmark, toSortedBookmarks } from '@libraz/mejiro';
import { excerptAt } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { computed, defineComponent, getCurrentInstance, h, type PropType } from 'vue';
import { formatMessage, useI18n } from './i18n.js';

/**
 * List of bookmarks in reading order. Each row is a button showing the chapter
 * title and an excerpt (the stored one, else the text at the position); an
 * optional second button removes the bookmark.
 */
export const MejiroBookmarkList = defineComponent({
  name: 'MejiroBookmarkList',
  props: {
    /** Bookmarks to list. Shown in reading order whatever the input order. */
    bookmarks: { type: Array as PropType<readonly Bookmark[]>, required: true },
    /** Book the bookmarks belong to; supplies chapter titles and fallback excerpts. */
    epub: { type: Object as PropType<EpubBook>, required: true },
  },
  emits: {
    /** The user activated a bookmark row; carries the bookmark. */
    'bookmark-select': (_bookmark: Bookmark) => true,
    /**
     * The user removed a bookmark; carries its id. The remove control renders
     * only with a listener attached; bind it to `remove` from `useBookmarks`.
     */
    'bookmark-remove': (_id: string) => true,
  },
  setup(props, { emit }) {
    const messages = useI18n();
    const sorted = computed(() => toSortedBookmarks(props.bookmarks));

    // A declared emit never reaches `attrs`, so a listener is read off the current vnode.
    const instance = getCurrentInstance();
    function hasRemoveListener(): boolean {
      const vnodeProps = instance?.vnode.props as Record<string, unknown> | null | undefined;
      return vnodeProps?.onBookmarkRemove != null || vnodeProps?.onBookmarkRemoveOnce != null;
    }

    return () => {
      const catalog = messages.value;
      const removable = hasRemoveListener();
      const rows = sorted.value.map((bookmark) => {
        const chapter = props.epub.chapters[bookmark.chapterIndex];
        const title =
          chapter?.title ?? formatMessage(catalog.chapterN, { n: bookmark.chapterIndex + 1 });
        const excerpt =
          bookmark.excerpt ??
          (chapter
            ? excerptAt(chapter, {
                paragraphIndex: bookmark.paragraphIndex,
                charIndex: bookmark.charIndex,
              })
            : '');
        return h('li', { key: bookmark.id, class: 'mejiro-reader-list-item' }, [
          h(
            'button',
            {
              key: 'main',
              type: 'button',
              class: 'mejiro-reader-list-main',
              onClick: () => emit('bookmark-select', bookmark),
            },
            [
              h('span', { class: 'mejiro-reader-list-chapter' }, title),
              h('span', { class: 'mejiro-reader-list-excerpt' }, excerpt),
            ],
          ),
          removable
            ? h(
                'button',
                {
                  key: 'remove',
                  type: 'button',
                  class: 'mejiro-reader-list-remove',
                  'aria-label': catalog.bookmarkRemove,
                  onClick: () => emit('bookmark-remove', bookmark.id),
                },
                [h('span', { 'aria-hidden': 'true' }, '×')],
              )
            : null,
        ]);
      });
      return h(
        'div',
        { class: 'mejiro-reader-list' },
        rows.length > 0
          ? [h('ul', { 'aria-label': catalog.bookmarksTitle }, rows)]
          : [
              h(
                'div',
                { key: 'empty', class: 'mejiro-reader-list-empty', role: 'status' },
                catalog.bookmarksEmpty,
              ),
            ],
      );
    };
  },
});

/** Props accepted by {@link MejiroBookmarkList}. */
export type MejiroBookmarkListProps = InstanceType<typeof MejiroBookmarkList>['$props'];
