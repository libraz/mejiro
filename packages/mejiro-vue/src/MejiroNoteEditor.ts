import { defineComponent, getCurrentInstance, h, onMounted, ref, type VNode } from 'vue';
import { useI18n } from './i18n.js';
import { hasVnodeListener } from './vnodeListener.js';

/** True while an input method is composing, when keys belong to the composition. */
function composing(e: KeyboardEvent): boolean {
  return e.isComposing || e.keyCode === 229;
}

/**
 * Editor for the note attached to a highlight: a labelled textarea with save
 * and cancel. It closes only through its own controls, so a stray tap outside
 * never discards the draft.
 */
export const MejiroNoteEditor = defineComponent({
  name: 'MejiroNoteEditor',
  props: {
    /** Text the editor opens with. Read once; remount (e.g. with a `key`) to edit another note. */
    note: { type: String, required: true },
    /** Id of the annotation whose note is edited; reported back by `annotation-remove`. */
    annotationId: { type: String, required: false },
  },
  emits: {
    /** Save or Ctrl/Cmd+Enter; carries the edited text. */
    'note-save': (_note: string) => true,
    /** Cancel or Escape; the edit is dropped. */
    cancel: () => true,
    /**
     * Called with `annotationId` when the delete button is pressed; the button is
     * drawn only when both `annotationId` and a listener are given. It is meant
     * to delete the highlight the note belongs to; to clear only the note, save
     * an empty text.
     */
    'annotation-remove': (_id: string) => true,
  },
  setup(props, { emit }) {
    const messages = useI18n();
    const instance = getCurrentInstance();
    const draft = ref(props.note);
    const input = ref<HTMLTextAreaElement | null>(null);

    // A declared emit never reaches `attrs`, so the listener is read off the current vnode.
    function removableId(): string | null {
      return props.annotationId !== undefined && hasVnodeListener(instance, 'annotation-remove')
        ? props.annotationId
        : null;
    }

    onMounted(() => {
      const el = input.value;
      if (!el) return;
      el.focus({ preventScroll: true });
      el.setSelectionRange(el.value.length, el.value.length);
    });

    function handleKeyDown(e: KeyboardEvent): void {
      if (composing(e)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        emit('cancel');
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        emit('note-save', draft.value);
      }
    }

    return (): VNode => {
      const removeId = removableId();
      return h(
        'div',
        {
          role: 'dialog',
          'aria-label': messages.value.selectionNote,
          class: 'mejiro-note-editor',
        },
        [
          h('textarea', {
            ref: input,
            class: 'mejiro-note-editor-input',
            'aria-label': messages.value.selectionNote,
            placeholder: messages.value.noteEditorPlaceholder,
            value: draft.value,
            onInput: (e: Event) => {
              draft.value = (e.target as HTMLTextAreaElement).value;
            },
            onKeydown: handleKeyDown,
          }),
          h('div', { class: 'mejiro-note-editor-actions' }, [
            removeId !== null
              ? h(
                  'button',
                  {
                    key: 'remove',
                    type: 'button',
                    onClick: () => emit('annotation-remove', removeId),
                  },
                  messages.value.annotationRemove,
                )
              : null,
            h(
              'button',
              { key: 'cancel', type: 'button', onClick: () => emit('cancel') },
              messages.value.noteEditorCancel,
            ),
            h(
              'button',
              { key: 'save', type: 'button', onClick: () => emit('note-save', draft.value) },
              messages.value.noteEditorSave,
            ),
          ]),
        ],
      );
    };
  },
});

/** Props accepted by {@link MejiroNoteEditor}. */
export type MejiroNoteEditorProps = InstanceType<typeof MejiroNoteEditor>['$props'];
