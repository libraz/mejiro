import {
  type ComponentPropsWithoutRef,
  forwardRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useI18n } from './i18n.js';
import { joinClass } from './joinClass.js';

/** Props for {@link MejiroNoteEditor}; other `div` attributes go to the root element. */
export interface MejiroNoteEditorProps extends ComponentPropsWithoutRef<'div'> {
  /** Text the editor opens with. Read once; remount (e.g. with a `key`) to edit another note. */
  note: string;
  /** Called with the edited text on Save or Ctrl/Cmd+Enter. */
  onNoteSave: (note: string) => void;
  /** Called on Cancel or Escape; the edit is dropped. */
  onCancel: () => void;
  /** Id of the annotation whose note is edited; reported back by `onAnnotationRemove`. */
  annotationId?: string;
  /**
   * Called with `annotationId` when the delete button is pressed; the button is
   * drawn only when both are given. It is meant to delete the highlight the
   * note belongs to; to clear only the note, save an empty text.
   */
  onAnnotationRemove?: (id: string) => void;
}

/** True while an input method is composing, when keys belong to the composition. */
function composing(e: ReactKeyboardEvent): boolean {
  return e.nativeEvent.isComposing || e.keyCode === 229;
}

/**
 * Editor for the note attached to a highlight: a labelled textarea with save
 * and cancel. It closes only through its own controls, so a stray tap outside
 * never discards the draft.
 */
export const MejiroNoteEditor = forwardRef<HTMLDivElement, MejiroNoteEditorProps>(
  function MejiroNoteEditor(
    { note, onNoteSave, onCancel, annotationId, onAnnotationRemove, className, ...rest },
    ref,
  ): ReactNode {
    const messages = useI18n();
    const [draft, setDraft] = useState(note);
    const inputRef = useRef<HTMLTextAreaElement>(null);

    useEffect(() => {
      const input = inputRef.current;
      if (!input) return;
      input.focus({ preventScroll: true });
      input.setSelectionRange(input.value.length, input.value.length);
    }, []);

    function handleKeyDown(e: ReactKeyboardEvent<HTMLTextAreaElement>): void {
      if (composing(e)) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onCancel();
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        onNoteSave(draft);
      }
    }

    return (
      <div
        {...rest}
        ref={ref}
        role="dialog"
        aria-label={messages.selectionNote}
        className={joinClass('mejiro-note-editor', className)}
      >
        <textarea
          ref={inputRef}
          className="mejiro-note-editor-input"
          aria-label={messages.selectionNote}
          placeholder={messages.noteEditorPlaceholder}
          value={draft}
          onChange={(e) => setDraft(e.currentTarget.value)}
          onKeyDown={handleKeyDown}
        />
        <div className="mejiro-note-editor-actions">
          {annotationId !== undefined && onAnnotationRemove && (
            <button type="button" onClick={() => onAnnotationRemove(annotationId)}>
              {messages.annotationRemove}
            </button>
          )}
          <button type="button" onClick={onCancel}>
            {messages.noteEditorCancel}
          </button>
          <button type="button" onClick={() => onNoteSave(draft)}>
            {messages.noteEditorSave}
          </button>
        </div>
      </div>
    );
  },
);
