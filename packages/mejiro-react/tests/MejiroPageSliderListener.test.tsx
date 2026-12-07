// @vitest-environment happy-dom
/** @jsxImportSource react */

import { fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MejiroPageSlider } from '../src/MejiroPageSlider.js';

describe('MejiroPageSlider change listener', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('attaches the native change listener once across re-renders with a new callback', () => {
    const add = vi.spyOn(HTMLInputElement.prototype, 'addEventListener');
    const changeAttachments = () => add.mock.calls.filter(([type]) => type === 'change').length;
    const first = vi.fn();
    const latest = vi.fn();
    const { container, rerender } = render(
      <MejiroPageSlider fraction={0.25} onFractionCommit={(f) => first(f)} />,
    );
    rerender(<MejiroPageSlider fraction={0.25} onFractionCommit={(f) => first(f)} />);
    rerender(<MejiroPageSlider fraction={0.25} onFractionCommit={(f) => first(f)} />);
    rerender(<MejiroPageSlider fraction={0.25} onFractionCommit={(f) => latest(f)} />);
    expect(changeAttachments()).toBe(1);

    const input = container.querySelector('input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '500' } });
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledWith(0.5);
  });
});
