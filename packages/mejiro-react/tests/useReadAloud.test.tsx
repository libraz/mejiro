// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { SpeechSegment } from '@libraz/mejiro/book';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type UseReadAloudOptions, useReadAloud } from '../src/useReadAloud.js';

class FakeUtterance {
  text: string;
  lang = '';
  rate = 1;
  voice: FakeVoice | null = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onboundary: ((event: { charIndex: number }) => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

interface FakeVoice {
  lang: string;
  name: string;
}

function installSpeech(voices: FakeVoice[] = []) {
  const spoken: FakeUtterance[] = [];
  const listeners = new Map<string, Set<() => void>>();
  const synth = {
    voices,
    speak: vi.fn((u: FakeUtterance) => {
      spoken.push(u);
    }),
    cancel: vi.fn(),
    getVoices: () => synth.voices,
    addEventListener: (type: string, fn: () => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)?.add(fn);
    },
    removeEventListener: (type: string, fn: () => void) => {
      listeners.get(type)?.delete(fn);
    },
  };
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  return {
    synth,
    spoken,
    last: () => spoken[spoken.length - 1] as FakeUtterance,
    fire: (type: string) => {
      for (const fn of listeners.get(type) ?? []) fn();
    },
    listenerCount: (type: string) => listeners.get(type)?.size ?? 0,
  };
}

function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

function segs(...texts: string[]): SpeechSegment[] {
  return texts.map((text, i) => ({
    text,
    start: { paragraphIndex: i, charIndex: 0 },
    end: { paragraphIndex: i, charIndex: text.length },
  }));
}

const THREE = segs('one', 'two', 'three');

let speech: ReturnType<typeof installSpeech>;

beforeEach(() => {
  vi.useFakeTimers();
  speech = installSpeech();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'visibilityState');
});

function setup(options: UseReadAloudOptions = {}) {
  return renderHook((props: UseReadAloudOptions) => useReadAloud(props), {
    initialProps: options,
  });
}

describe('useReadAloud (React)', () => {
  it('reports supported after mount when the speech API exists', () => {
    const { result } = setup();
    expect(result.current.supported).toBe(true);
    expect(result.current.speaking).toBe(false);
    expect(result.current.paused).toBe(false);
  });

  it('is unsupported without speechSynthesis and reports speak() through onError', () => {
    vi.unstubAllGlobals();
    vi.stubGlobal('speechSynthesis', undefined);
    const onError = vi.fn();
    const { result } = setup({ onError });
    expect(result.current.supported).toBe(false);
    act(() => result.current.speak(THREE));
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.lastCall?.[0]).toBeInstanceOf(Error);
    expect(result.current.speaking).toBe(false);
  });

  it('speaks the first segment with lang and rate and reports its start', () => {
    const onSegmentStart = vi.fn();
    const { result } = setup({ onSegmentStart });
    act(() => result.current.speak(THREE));
    expect(speech.spoken).toHaveLength(1);
    expect(speech.last().text).toBe('one');
    expect(speech.last().lang).toBe('ja-JP');
    expect(speech.last().rate).toBe(1);
    expect(onSegmentStart).toHaveBeenCalledWith(THREE[0], 0);
    expect(result.current.speaking).toBe(true);
  });

  it('advances on end and calls onEnd after the last segment', () => {
    const onSegmentStart = vi.fn();
    const onEnd = vi.fn();
    const { result } = setup({ onSegmentStart, onEnd });
    act(() => result.current.speak(THREE));
    act(() => speech.last().onend?.());
    expect(speech.last().text).toBe('two');
    expect(onSegmentStart).toHaveBeenLastCalledWith(THREE[1], 1);
    act(() => speech.last().onend?.());
    expect(speech.last().text).toBe('three');
    expect(onEnd).not.toHaveBeenCalled();
    act(() => speech.last().onend?.());
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(result.current.speaking).toBe(false);
    expect(speech.spoken).toHaveLength(3);
  });

  it('calls onEnd at once for an empty list', () => {
    const onEnd = vi.fn();
    const { result } = setup({ onEnd });
    act(() => result.current.speak([]));
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(speech.spoken).toHaveLength(0);
    expect(result.current.speaking).toBe(false);
  });

  it('ignores boundary events', () => {
    const onSegmentStart = vi.fn();
    const { result } = setup({ onSegmentStart });
    act(() => result.current.speak(THREE));
    act(() => speech.last().onboundary?.({ charIndex: 2 }));
    expect(speech.spoken).toHaveLength(1);
    expect(onSegmentStart).toHaveBeenCalledTimes(1);
  });

  it('pauses by cancelling and resumes from the start of the same segment', () => {
    const onSegmentStart = vi.fn();
    const { result } = setup({ onSegmentStart });
    act(() => result.current.speak(THREE));
    act(() => speech.last().onend?.());
    const stale = speech.last();
    act(() => result.current.pause());
    expect(speech.synth.cancel).toHaveBeenCalledTimes(1);
    expect(result.current.paused).toBe(true);
    expect(result.current.speaking).toBe(false);

    act(() => stale.onend?.());
    expect(speech.spoken).toHaveLength(2);

    act(() => result.current.resume());
    expect(speech.spoken).toHaveLength(3);
    expect(speech.last().text).toBe('two');
    expect(onSegmentStart).toHaveBeenLastCalledWith(THREE[1], 1);
    expect(result.current.paused).toBe(false);
    expect(result.current.speaking).toBe(true);
  });

  it('ignores the stale error that cancel delivers', () => {
    const onError = vi.fn();
    const { result } = setup({ onError });
    act(() => result.current.speak(THREE));
    const stale = speech.last();
    act(() => result.current.pause());
    act(() => stale.onerror?.({ error: 'interrupted' }));
    expect(onError).not.toHaveBeenCalled();
    expect(result.current.paused).toBe(true);
  });

  it('reports a current error and stops', () => {
    const onError = vi.fn();
    const { result } = setup({ onError });
    act(() => result.current.speak(THREE));
    act(() => speech.last().onerror?.({ error: 'synthesis-failed' }));
    expect(onError).toHaveBeenCalledTimes(1);
    expect(String(onError.mock.lastCall?.[0])).toContain('synthesis-failed');
    expect(result.current.speaking).toBe(false);
    expect(speech.spoken).toHaveLength(1);
  });

  it('stops by cancelling, discarding the position and ignoring late events', () => {
    const onEnd = vi.fn();
    const { result } = setup({ onEnd });
    act(() => result.current.speak(THREE));
    const stale = speech.last();
    act(() => result.current.stop());
    expect(speech.synth.cancel).toHaveBeenCalled();
    expect(result.current.speaking).toBe(false);
    act(() => stale.onend?.());
    expect(speech.spoken).toHaveLength(1);
    expect(onEnd).not.toHaveBeenCalled();
    act(() => result.current.resume());
    expect(speech.spoken).toHaveLength(1);
  });

  it('stops from the paused state', () => {
    const { result } = setup();
    act(() => result.current.speak(THREE));
    act(() => result.current.pause());
    act(() => result.current.stop());
    expect(result.current.paused).toBe(false);
    act(() => result.current.resume());
    expect(speech.spoken).toHaveLength(1);
  });

  it('ignores pause and resume while idle', () => {
    const { result } = setup();
    act(() => result.current.pause());
    act(() => result.current.resume());
    expect(result.current.paused).toBe(false);
    expect(speech.synth.cancel).not.toHaveBeenCalled();
  });

  it('restarts when speak is called while speaking, ignoring the old utterance', () => {
    const onEnd = vi.fn();
    const { result } = setup({ onEnd });
    act(() => result.current.speak(THREE));
    const stale = speech.last();
    act(() => result.current.speak(segs('fresh')));
    expect(speech.last().text).toBe('fresh');
    act(() => stale.onend?.());
    expect(speech.spoken).toHaveLength(2);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('moves on after 30 seconds without an end event', () => {
    const onEnd = vi.fn();
    const { result } = setup({ onEnd });
    act(() => result.current.speak(segs('a', 'b')));
    const stale = speech.last();
    act(() => {
      vi.advanceTimersByTime(29_999);
    });
    expect(speech.spoken).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(speech.last().text).toBe('b');
    act(() => stale.onend?.());
    expect(speech.spoken).toHaveLength(2);
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(result.current.speaking).toBe(false);
  });

  it('restarts the 30 second budget for each segment', () => {
    const { result } = setup();
    act(() => result.current.speak(THREE));
    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    act(() => speech.last().onend?.());
    act(() => {
      vi.advanceTimersByTime(20_000);
    });
    expect(speech.spoken).toHaveLength(2);
  });

  it('pauses when the document becomes hidden', () => {
    const { result } = setup();
    act(() => result.current.speak(THREE));
    act(() => setVisibility('hidden'));
    expect(result.current.paused).toBe(true);
    expect(speech.synth.cancel).toHaveBeenCalled();
  });

  it('does not pause on hidden while idle', () => {
    const { result } = setup();
    act(() => setVisibility('hidden'));
    expect(result.current.paused).toBe(false);
  });

  it('cancels on unmount while speaking and ignores later events', () => {
    const onEnd = vi.fn();
    const { result, unmount } = setup({ onEnd });
    act(() => result.current.speak(segs('a')));
    const stale = speech.last();
    unmount();
    expect(speech.synth.cancel).toHaveBeenCalled();
    stale.onend?.();
    expect(onEnd).not.toHaveBeenCalled();
    expect(speech.listenerCount('voiceschanged')).toBe(0);
  });

  it('does not cancel on unmount when nothing is speaking', () => {
    const { unmount } = setup();
    unmount();
    expect(speech.synth.cancel).not.toHaveBeenCalled();
  });

  describe('voice', () => {
    const ja: FakeVoice = { lang: 'ja-JP', name: 'ja' };
    const en: FakeVoice = { lang: 'en-US', name: 'en' };

    it('picks a voice by case-insensitive prefix of lang', () => {
      speech.synth.voices = [en, ja];
      const { result } = setup({ lang: 'JA' });
      act(() => result.current.speak(THREE));
      expect(speech.last().voice).toBe(ja);
    });

    it('matches underscore-separated voice languages', () => {
      const underscore: FakeVoice = { lang: 'ja_JP', name: 'ja2' };
      speech.synth.voices = [en, underscore];
      const { result } = setup();
      act(() => result.current.speak(THREE));
      expect(speech.last().voice).toBe(underscore);
    });

    it('leaves the default voice when none matches', () => {
      speech.synth.voices = [en];
      const { result } = setup();
      act(() => result.current.speak(THREE));
      expect(speech.last().voice).toBeNull();
      expect(speech.last().lang).toBe('ja-JP');
    });

    it('picks up voices that arrive after mount', () => {
      const { result } = setup();
      speech.synth.voices = [ja];
      act(() => speech.fire('voiceschanged'));
      act(() => result.current.speak(THREE));
      expect(speech.last().voice).toBe(ja);
    });
  });

  describe('rate', () => {
    it.each([
      [undefined, 1],
      [Number.NaN, 1],
      [Number.POSITIVE_INFINITY, 1],
      [0, 0.5],
      [0.5, 0.5],
      [1.25, 1.25],
      [2, 2],
      [9, 2],
    ])('rate %s speaks at %s', (rate, expected) => {
      const { result } = setup({ rate });
      act(() => result.current.speak(THREE));
      expect(speech.last().rate).toBe(expected);
    });
  });

  it('applies option changes to the next utterance and calls the latest callbacks', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { result, rerender } = setup({ rate: 1, lang: 'ja-JP', onSegmentStart: first });
    act(() => result.current.speak(THREE));
    rerender({ rate: 1.5, lang: 'en-US', onSegmentStart: second });
    expect(speech.spoken).toHaveLength(1);
    act(() => speech.last().onend?.());
    expect(speech.last().rate).toBe(1.5);
    expect(speech.last().lang).toBe('en-US');
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledWith(THREE[1], 1);
  });
});
