// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { PageTurnEffect } from '@libraz/mejiro';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { createRef, useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MejiroPageTurn } from '../src/MejiroPageTurn.js';
import type { PageTurnState } from '../src/usePageTurn.js';

afterEach(() => {
  cleanup();
});

function renderTurn(
  effect: PageTurnEffect,
  turn: PageTurnState | null,
  extra: { flap?: boolean; pageProgressionDirection?: 'rtl' | 'ltr' } = {},
) {
  const view = render(
    <MejiroPageTurn
      effect={effect}
      turn={turn}
      pageWidth={300}
      pageProgressionDirection={extra.pageProgressionDirection}
      destination={<p className="destination-page" />}
      flap={extra.flap ? <p className="flap-copy" /> : undefined}
    >
      <p className="live-page" />
    </MejiroPageTurn>,
  );
  const root = view.container.querySelector('.mejiro-turn') as HTMLElement;
  return { ...view, root };
}

describe('MejiroPageTurn (React)', () => {
  it.each(['curl', 'slide', 'fade', 'none'] as const)(
    'renders only the live spread while idle, for %s',
    (effect) => {
      const { root } = renderTurn(effect, null, { flap: true });

      expect(root.getAttribute('data-mejiro-turn-effect')).toBe(effect);
      expect(root.getAttribute('data-mejiro-turn-phase')).toBe('idle');
      expect(root.hasAttribute('data-mejiro-turn-direction')).toBe(false);
      expect(
        root.querySelector('.mejiro-turn-current > .mejiro-turn-current-inner > .live-page'),
      ).not.toBeNull();
      expect(root.querySelector('.mejiro-turn-destination')).toBeNull();
      expect(root.querySelector('.mejiro-turn-flap')).toBeNull();
      expect(root.querySelector('.mejiro-turn-shadow')).toBeNull();
    },
  );

  it('draws the destination, flap and shadow during a curl turn', () => {
    const { root } = renderTurn('curl', { direction: 'next', phase: 'dragging' }, { flap: true });

    expect(root.getAttribute('data-mejiro-turn-phase')).toBe('dragging');
    expect(root.getAttribute('data-mejiro-turn-direction')).toBe('next');
    expect(root.getAttribute('data-mejiro-turn-progression')).toBe('rtl');
    const destination = root.querySelector('.mejiro-turn-destination') as HTMLElement;
    expect(destination.getAttribute('aria-hidden')).toBe('true');
    expect(destination.hasAttribute('inert')).toBe(true);
    expect(
      destination.querySelector('.mejiro-turn-destination-inner > .destination-page'),
    ).not.toBeNull();
    const flap = root.querySelector('.mejiro-turn-flap') as HTMLElement;
    expect(flap.getAttribute('aria-hidden')).toBe('true');
    expect(flap.hasAttribute('inert')).toBe(true);
    expect(flap.style.width).toBe('300px');
    expect(flap.style.left).toBe('0px');
    expect(flap.querySelector('.mejiro-turn-flap-inner > .flap-copy')).not.toBeNull();
    const shadow = root.querySelector('.mejiro-turn-shadow') as HTMLElement;
    expect(shadow.getAttribute('aria-hidden')).toBe('true');
  });

  it('leaves the flap face empty when no flap content is given', () => {
    const { root } = renderTurn('curl', { direction: 'prev', phase: 'settling' });
    expect(root.querySelector('.mejiro-turn-flap-inner')?.childElementCount).toBe(0);
  });

  it('draws no flap for a slide turn', () => {
    const { root } = renderTurn('slide', { direction: 'next', phase: 'settling' }, { flap: true });
    expect(root.querySelector('.mejiro-turn-destination')).not.toBeNull();
    expect(root.querySelector('.mejiro-turn-shadow')).not.toBeNull();
    expect(root.querySelector('.mejiro-turn-flap')).toBeNull();
  });

  it('puts the flap on the right edge when pages advance left to right', () => {
    const { root } = renderTurn(
      'curl',
      { direction: 'next', phase: 'dragging' },
      { pageProgressionDirection: 'ltr' },
    );
    const flap = root.querySelector('.mejiro-turn-flap') as HTMLElement;
    expect(flap.style.right).toBe('0px');
    expect(flap.style.left).toBe('auto');
    expect(root.getAttribute('data-mejiro-turn-progression')).toBe('ltr');
  });

  it('passes className, style, attributes, handlers, ref and layerRef to the root', () => {
    const ref = createRef<HTMLDivElement>();
    const layerRef = vi.fn();
    const onPointerDown = vi.fn();
    const { container } = render(
      <MejiroPageTurn
        ref={ref}
        effect="curl"
        turn={null}
        pageWidth={300}
        layerRef={layerRef}
        className="host"
        style={{ color: 'red' }}
        data-testid="turn"
        onPointerDown={onPointerDown}
      >
        <p />
      </MejiroPageTurn>,
    );
    const root = container.querySelector('.mejiro-turn') as HTMLElement;

    expect(root.className).toBe('mejiro-turn host');
    expect(root.style.color).toBe('red');
    expect(root.getAttribute('data-testid')).toBe('turn');
    expect(ref.current).toBe(root);
    expect(layerRef).toHaveBeenLastCalledWith(root);
    fireEvent.pointerDown(root);
    expect(onPointerDown).toHaveBeenCalledTimes(1);
  });

  it('keeps the live spread mounted across effect changes and turns', () => {
    let mounts = 0;
    function Live() {
      useEffect(() => {
        mounts++;
      }, []);
      return <p className="live-page" />;
    }
    const { container, rerender } = render(
      <MejiroPageTurn effect="fade" turn={null} pageWidth={300}>
        <Live />
      </MejiroPageTurn>,
    );
    const live = container.querySelector('.live-page');

    rerender(
      <MejiroPageTurn effect="curl" turn={null} pageWidth={300}>
        <Live />
      </MejiroPageTurn>,
    );
    rerender(
      <MejiroPageTurn effect="curl" turn={{ direction: 'prev', phase: 'dragging' }} pageWidth={300}>
        <Live />
      </MejiroPageTurn>,
    );
    rerender(
      <MejiroPageTurn effect="none" turn={null} pageWidth={300}>
        <Live />
      </MejiroPageTurn>,
    );

    expect(container.querySelector('.live-page')).toBe(live);
    expect(mounts).toBe(1);
  });
});
