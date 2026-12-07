// @vitest-environment happy-dom

import { fireEvent, screen } from '@testing-library/vue';
import { mount as mountVue, type VueWrapper } from '@vue/test-utils';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { enMessages } from '../src/i18n.js';
import { MejiroNoteEditor } from '../src/MejiroNoteEditor.js';

// Mounted straight into the body: moving a node after mount, as the render helper does, drops focus.
const mounted: VueWrapper[] = [];

function mount(props: Record<string, unknown> = {}) {
  const onNoteSave = vi.fn();
  const onCancel = vi.fn();
  const wrapper = mountVue(MejiroNoteEditor, {
    props: { note: 'first', onNoteSave, onCancel, ...props },
    attachTo: document.body,
  });
  mounted.push(wrapper);
  const utils = { container: wrapper.element as HTMLElement, wrapper };
  const input = screen.getByRole('textbox', {
    name: enMessages.selectionNote,
  }) as HTMLTextAreaElement;
  return { ...utils, input, onNoteSave, onCancel };
}

afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount();
});

const button = (name: string) => screen.queryByRole('button', { name });

describe('MejiroNoteEditor (Vue)', () => {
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

  it('saves the edited text', async () => {
    const { input, onNoteSave, onCancel } = mount();
    await fireEvent.update(input, 'edited');
    fireEvent.click(button(enMessages.noteEditorSave) as HTMLElement);
    expect(onNoteSave.mock.calls).toEqual([['edited']]);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('cancels from the button without saving', async () => {
    const { input, onNoteSave, onCancel } = mount();
    await fireEvent.update(input, 'edited');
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
  ])('saves on %s', async (_name, mods) => {
    const { input, onNoteSave } = mount();
    await fireEvent.update(input, 'typed');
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

  it('keeps the draft through a press outside', async () => {
    const { input, onCancel, onNoteSave } = mount();
    await fireEvent.update(input, 'unsaved');
    fireEvent.pointerDown(document.body);
    fireEvent.click(document.body);
    expect(onCancel).not.toHaveBeenCalled();
    expect(onNoteSave).not.toHaveBeenCalled();
    expect(input.value).toBe('unsaved');
  });

  it('keeps the draft when the note prop changes', async () => {
    const { input, wrapper } = mount();
    await fireEvent.update(input, 'unsaved');
    await wrapper.setProps({ note: 'other' });
    expect(input.value).toBe('unsaved');
  });

  it.each([
    ['neither', {}],
    ['only a listener', { onAnnotationRemove: vi.fn() }],
    ['only an annotation id', { annotationId: 'a1' }],
  ])('offers no removal with %s', (_name, props) => {
    mount(props);
    expect(button(enMessages.annotationRemove)).toBeNull();
  });

  it('reports removal with the annotation id', () => {
    const onAnnotationRemove = vi.fn();
    mount({ annotationId: 'a1', onAnnotationRemove });
    fireEvent.click(button(enMessages.annotationRemove) as HTMLElement);
    expect(onAnnotationRemove.mock.calls).toEqual([['a1']]);
  });

  it('passes attributes and class through to the root', () => {
    const wrapper = mountVue(MejiroNoteEditor, {
      props: { note: '' },
      attrs: { class: 'extra', 'data-testid': 'editor' },
      attachTo: document.body,
    });
    mounted.push(wrapper);
    const root = wrapper.element as HTMLElement;
    expect(root.className).toBe('mejiro-note-editor extra');
    expect(root.getAttribute('data-testid')).toBe('editor');
  });
});
