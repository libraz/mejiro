// @vitest-environment happy-dom
/** @jsxImportSource react */

import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { jaMessages, MejiroI18nProvider } from '../src/i18n.js';
import { MejiroPageSlider, type MejiroPageSliderProps } from '../src/MejiroPageSlider.js';

function setup(props: Partial<MejiroPageSliderProps> = {}) {
  const onFractionCommit = vi.fn();
  const utils = render(
    <MejiroPageSlider fraction={0.25} onFractionCommit={onFractionCommit} {...props} />,
  );
  const input = utils.container.querySelector('input') as HTMLInputElement;
  return { ...utils, input, onFractionCommit };
}

describe('MejiroPageSlider (React)', () => {
  it('renders a 0..1000 range input', () => {
    const { input } = setup();
    expect([input.type, input.min, input.max]).toEqual(['range', '0', '1000']);
  });

  it('sets dir=rtl by default', () => {
    expect(setup().input.getAttribute('dir')).toBe('rtl');
  });

  it('sets dir=rtl for rtl', () => {
    expect(setup({ pageProgressionDirection: 'rtl' }).input.getAttribute('dir')).toBe('rtl');
  });

  it('omits dir for ltr', () => {
    expect(setup({ pageProgressionDirection: 'ltr' }).input.hasAttribute('dir')).toBe(false);
  });

  it('shows the fraction as the value', () => {
    expect(setup({ fraction: 0.25 }).input.value).toBe('250');
  });

  it('clamps a negative fraction to 0', () => {
    expect(setup({ fraction: -0.5 }).input.value).toBe('0');
  });

  it('clamps a fraction above 1 to 1000', () => {
    expect(setup({ fraction: 3 }).input.value).toBe('1000');
  });

  it('treats NaN as 0', () => {
    expect(setup({ fraction: Number.NaN }).input.value).toBe('0');
  });

  it('updates the shown value on input without committing', () => {
    const { input, onFractionCommit } = setup();
    fireEvent.input(input, { target: { value: '600' } });
    expect(input.value).toBe('600');
    expect(onFractionCommit).not.toHaveBeenCalled();
  });

  it('commits value / 1000 on change', () => {
    const { input, onFractionCommit } = setup();
    fireEvent.input(input, { target: { value: '600' } });
    fireEvent.change(input);
    expect(onFractionCommit).toHaveBeenCalledExactlyOnceWith(0.6);
  });

  it('shows the fraction prop again after commit', () => {
    const { input } = setup({ fraction: 0.25 });
    fireEvent.input(input, { target: { value: '600' } });
    fireEvent.change(input);
    expect(input.value).toBe('250');
  });

  it('disables the input', () => {
    expect(setup({ disabled: true }).input.disabled).toBe(true);
  });

  it('labels the input from the messages catalog', () => {
    expect(setup().input.getAttribute('aria-label')).toBe('Reading position');
  });

  it('uses the localized label inside a provider', () => {
    const { container } = render(
      <MejiroI18nProvider locale="ja">
        <MejiroPageSlider fraction={0} onFractionCommit={() => {}} />
      </MejiroI18nProvider>,
    );
    expect(container.querySelector('input')?.getAttribute('aria-label')).toBe(
      jaMessages.pageSlider,
    );
  });

  it('uses label as aria-valuetext', () => {
    expect(setup({ label: '25%' }).input.getAttribute('aria-valuetext')).toBe('25%');
  });

  it('renders label text beside the input', () => {
    const { container } = setup({ label: '25%' });
    expect(container.querySelector('.mejiro-reader-page-slider-label')?.textContent).toBe('25%');
  });

  it('omits the label element without label', () => {
    const { container } = setup();
    expect(container.querySelector('.mejiro-reader-page-slider-label')).toBeNull();
  });

  it('passes extra props and class to the root', () => {
    const { container } = setup({ className: 'extra', id: 'slider' });
    const root = container.firstElementChild as HTMLElement;
    expect([root.className, root.id]).toEqual(['mejiro-reader-page-slider extra', 'slider']);
  });
});
