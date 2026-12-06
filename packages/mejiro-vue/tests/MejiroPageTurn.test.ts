// @vitest-environment happy-dom

import type { PageTurnEffect } from '@libraz/mejiro';
import { cleanup, fireEvent, render } from '@testing-library/vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, onMounted, ref, shallowRef } from 'vue';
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
  const view = render(MejiroPageTurn, {
    props: {
      effect,
      turn,
      span: 300,
      ...(extra.pageProgressionDirection
        ? { pageProgressionDirection: extra.pageProgressionDirection }
        : {}),
    },
    slots: {
      default: () => h('p', { class: 'live-page' }),
      destination: () => h('p', { class: 'destination-page' }),
      ...(extra.flap ? { flap: () => h('p', { class: 'flap-copy' }) } : {}),
    },
  });
  const root = view.container.querySelector('.mejiro-turn') as HTMLElement;
  return { ...view, root };
}

describe('MejiroPageTurn (Vue)', () => {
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

  it('passes class, style, attributes, handlers and layerRef to the root', async () => {
    const layerRef = shallowRef<HTMLElement | null>(null);
    const onPointerdown = vi.fn();
    const { container } = render(MejiroPageTurn, {
      props: { effect: 'curl', turn: null, span: 300, layerRef },
      attrs: { class: 'host', style: 'color: red', 'data-testid': 'turn', onPointerdown },
      slots: { default: () => h('p') },
    });
    await nextTick();
    const root = container.querySelector('.mejiro-turn') as HTMLElement;

    expect(root.classList.contains('host')).toBe(true);
    expect(root.style.color).toBe('red');
    expect(root.getAttribute('data-testid')).toBe('turn');
    expect(layerRef.value).toBe(root);
    await fireEvent.pointerDown(root);
    expect(onPointerdown).toHaveBeenCalledTimes(1);
  });

  it('keeps the live spread mounted across effect changes and turns', async () => {
    let mounts = 0;
    const Live = defineComponent({
      setup() {
        onMounted(() => {
          mounts++;
        });
        return () => h('p', { class: 'live-page' });
      },
    });
    const effect = ref<PageTurnEffect>('fade');
    const turn = ref<PageTurnState | null>(null);
    const Host = defineComponent({
      setup() {
        return () =>
          h(
            MejiroPageTurn,
            { effect: effect.value, turn: turn.value, span: 300 },
            { default: () => h(Live) },
          );
      },
    });
    const { container } = render(Host);
    const live = container.querySelector('.live-page');

    effect.value = 'curl';
    await nextTick();
    turn.value = { direction: 'prev', phase: 'dragging' };
    await nextTick();
    effect.value = 'none';
    turn.value = null;
    await nextTick();

    expect(container.querySelector('.live-page')).toBe(live);
    expect(mounts).toBe(1);
  });
});
