// @vitest-environment happy-dom
/** @jsxImportSource react */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { enMessages } from '../src/i18n.js';
import { MejiroNoteEditor, type MejiroNoteEditorProps } from '../src/MejiroNoteEditor.js';

function mount(props: Partial<MejiroNoteEditorProps> = {}) {
  const onNoteSave = vi.fn();
  const onCancel = vi.fn();
  const utils = render(
    <MejiroNoteEditor note="first" onNoteSave={onNoteSave} onCancel={onCancel} {...props} />,
  );
  const input = screen.getByRole('textbox', {
    name: enMessages.selectionNote,
  }) as HTMLTextAreaElement;
  return { ...utils, input, onNoteSave, onCancel };
}

afterEach(() => {
  cleanup();
});

const button = (name: string) => screen.queryByRole('button', { name });

describe('MejiroNoteEditor (React)', () => {
  it('shows the note in a labelled, focused textarea', () => {
    const { container, input } = mount();
    expect(input.tagName).toBe('TEXTAREA');
    expect(input.className).toBe('mejiro-note-editor-input');
    expect(input.value).toBe('first');
    expect(input.getAttribute('placeholder')).toBe(enMessages.noteEditorPlaceholder);
    expect(document.activeElement).toBe(input);
    const actions = container.querySelector('.mejiro-note-editor-actions');
    expect(actions?.contains(button(enMessages.noteEditorSave))).toBe(true);
  });

  it('saves the edited text', () => {
    const { input, onNoteSave, onCancel } = mount();
    fireEvent.change(input, { target: { value: 'edited' } });
    fireEvent.click(button(enMessages.noteEditorSave) as HTMLElement);
    expect(onNoteSave.mock.calls).toEqual([['edited']]);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('cancels from the button without saving', () => {
    const { input, onNoteSave, onCancel } = mount();
    fireEvent.change(input, { target: { value: 'edited' } });
    fireEvent.click(button(enMessages.noteEditorCancel) as HTMLElement);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onNoteSave).not.toHaveBeenCalled();
  });

  it('cancels on Escape, but not while composing', () => {
    const { input, onCancel } = mount();
    fireEvent.keyDown(input, { key: 'Escape', isComposing: true });
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Ctrl+Enter', { ctrlKey: true }],
    ['Meta+Enter', { metaKey: true }],
  ])('saves on %s', (_name, mods) => {
    const { input, onNoteSave } = mount();
    fireEvent.change(input, { target: { value: 'typed' } });
    fireEvent.keyDown(input, { key: 'Enter', ...mods });
    expect(onNoteSave.mock.calls).toEqual([['typed']]);
  });

  it.each([
    ['isComposing', { isComposing: true }],
    ['keyCode 229', { keyCode: 229 }],
  ])('does not save on Ctrl+Enter while composing (%s)', (_name, composing) => {
    const { input, onNoteSave } = mount();
    fireEvent.keyDown(input, { key: 'Enter', ctrlKey: true, ...composing });
    expect(onNoteSave).not.toHaveBeenCalled();
  });

  it('keeps a plain Enter as a line break', () => {
    const { input, onNoteSave } = mount();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onNoteSave).not.toHaveBeenCalled();
  });

  it('keeps the draft through a press outside', () => {
    const { input, onCancel, onNoteSave } = mount();
    fireEvent.change(input, { target: { value: 'unsaved' } });
    fireEvent.pointerDown(document.body);
    fireEvent.click(document.body);
    expect(onCancel).not.toHaveBeenCalled();
    expect(onNoteSave).not.toHaveBeenCalled();
    expect(input.value).toBe('unsaved');
  });

  it('keeps the draft when the note prop changes', () => {
    const { input, rerender } = mount();
    fireEvent.change(input, { target: { value: 'unsaved' } });
    rerender(<MejiroNoteEditor note="other" onNoteSave={() => {}} onCancel={() => {}} />);
    expect(input.value).toBe('unsaved');
  });

  it('offers removal only with onAnnotationRemove', () => {
    mount();
    expect(button(enMessages.annotationRemove)).toBeNull();
  });

  it('reports removal with the annotation id', () => {
    const onAnnotationRemove = vi.fn();
    mount({ annotationId: 'a1', onAnnotationRemove });
    fireEvent.click(button(enMessages.annotationRemove) as HTMLElement);
    expect(onAnnotationRemove.mock.calls).toEqual([['a1']]);
  });

  it('draws no delete button without an annotation id', () => {
    mount({ onAnnotationRemove: vi.fn() });
    expect(button(enMessages.annotationRemove)).toBeNull();
  });

  it('draws no delete button without a handler', () => {
    mount({ annotationId: 'a1' });
    expect(button(enMessages.annotationRemove)).toBeNull();
  });

  it('forwards the ref, attributes and class to the root', () => {
    const ref = createRef<HTMLDivElement>();
    const { container } = render(
      <MejiroNoteEditor
        ref={ref}
        note=""
        onNoteSave={() => {}}
        onCancel={() => {}}
        className="extra"
        data-testid="editor"
      />,
    );
    const root = container.firstElementChild as HTMLElement;
    expect(ref.current).toBe(root);
    expect(root.className).toBe('mejiro-note-editor extra');
    expect(root.getAttribute('data-testid')).toBe('editor');
  });
});
