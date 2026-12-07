// @vitest-environment happy-dom

import type { SpeechSegment } from '@libraz/mejiro/book';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type App, createApp, defineComponent, ref } from 'vue';
import {
  type UseReadAloudOptions,
  type UseReadAloudReturn,
  useReadAloud,
} from '../src/useReadAloud.js';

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
  for (const app of apps.splice(0)) app.unmount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'visibilityState');
});

const apps: App[] = [];

function setup(options: UseReadAloudOptions = {}) {
  let api!: UseReadAloudReturn;
  const app = createApp(
    defineComponent({
      setup() {
        api = useReadAloud(options);
        return () => null;
      },
    }),
  );
  app.mount(document.createElement('div'));
  apps.push(app);
  return { api, unmount: () => app.unmount() };
}

describe('useReadAloud (Vue)', () => {
  it('reports supported after mount when the speech API exists', () => {
    const { api } = setup();
    expect(api.supported.value).toBe(true);
    expect(api.speaking.value).toBe(false);
    expect(api.paused.value).toBe(false);
  });

  it('is unsupported without speechSynthesis and reports speak() through onError', () => {
    vi.unstubAllGlobals();
    vi.stubGlobal('speechSynthesis', undefined);
    const onError = vi.fn();
    const { api } = setup({ onError });
    expect(api.supported.value).toBe(false);
    api.speak(THREE);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.lastCall?.[0]).toBeInstanceOf(Error);
    expect(api.speaking.value).toBe(false);
  });

  it('speaks the first segment with lang and rate and reports its start', () => {
    const onSegmentStart = vi.fn();
    const { api } = setup({ onSegmentStart });
    api.speak(THREE);
    expect(speech.spoken).toHaveLength(1);
    expect(speech.last().text).toBe('one');
    expect(speech.last().lang).toBe('ja-JP');
    expect(speech.last().rate).toBe(1);
    expect(onSegmentStart).toHaveBeenCalledWith(THREE[0], 0);
    expect(api.speaking.value).toBe(true);
  });

  it('advances on end and calls onEnd after the last segment', () => {
    const onSegmentStart = vi.fn();
    const onEnd = vi.fn();
    const { api } = setup({ onSegmentStart, onEnd });
    api.speak(THREE);
    speech.last().onend?.();
    expect(speech.last().text).toBe('two');
    expect(onSegmentStart).toHaveBeenLastCalledWith(THREE[1], 1);
    speech.last().onend?.();
    expect(speech.last().text).toBe('three');
    expect(onEnd).not.toHaveBeenCalled();
    speech.last().onend?.();
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(api.speaking.value).toBe(false);
    expect(speech.spoken).toHaveLength(3);
  });

  it('calls onEnd at once for an empty list', () => {
    const onEnd = vi.fn();
    const { api } = setup({ onEnd });
    api.speak([]);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(speech.spoken).toHaveLength(0);
    expect(api.speaking.value).toBe(false);
  });

  it('ignores boundary events', () => {
    const onSegmentStart = vi.fn();
    const { api } = setup({ onSegmentStart });
    api.speak(THREE);
    speech.last().onboundary?.({ charIndex: 2 });
    expect(speech.spoken).toHaveLength(1);
    expect(onSegmentStart).toHaveBeenCalledTimes(1);
  });

  it('pauses by cancelling and resumes from the start of the same segment', () => {
    const onSegmentStart = vi.fn();
    const { api } = setup({ onSegmentStart });
    api.speak(THREE);
    speech.last().onend?.();
    const stale = speech.last();
    api.pause();
    expect(speech.synth.cancel).toHaveBeenCalledTimes(1);
    expect(api.paused.value).toBe(true);
    expect(api.speaking.value).toBe(false);

    stale.onend?.();
    expect(speech.spoken).toHaveLength(2);

    api.resume();
    expect(speech.spoken).toHaveLength(3);
    expect(speech.last().text).toBe('two');
    expect(onSegmentStart).toHaveBeenLastCalledWith(THREE[1], 1);
    expect(api.paused.value).toBe(false);
    expect(api.speaking.value).toBe(true);
  });

  it('ignores the stale error that cancel delivers', () => {
    const onError = vi.fn();
    const { api } = setup({ onError });
    api.speak(THREE);
    const stale = speech.last();
    api.pause();
    stale.onerror?.({ error: 'interrupted' });
    expect(onError).not.toHaveBeenCalled();
    expect(api.paused.value).toBe(true);
  });

  it('reports a current error and stops', () => {
    const onError = vi.fn();
    const { api } = setup({ onError });
    api.speak(THREE);
    speech.last().onerror?.({ error: 'synthesis-failed' });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(String(onError.mock.lastCall?.[0])).toContain('synthesis-failed');
    expect(api.speaking.value).toBe(false);
    expect(speech.spoken).toHaveLength(1);
  });

  it('stops by cancelling, discarding the position and ignoring late events', () => {
    const onEnd = vi.fn();
    const { api } = setup({ onEnd });
    api.speak(THREE);
    const stale = speech.last();
    api.stop();
    expect(speech.synth.cancel).toHaveBeenCalled();
    expect(api.speaking.value).toBe(false);
    stale.onend?.();
    expect(speech.spoken).toHaveLength(1);
    expect(onEnd).not.toHaveBeenCalled();
    api.resume();
    expect(speech.spoken).toHaveLength(1);
  });

  it('stops from the paused state', () => {
    const { api } = setup();
    api.speak(THREE);
    api.pause();
    api.stop();
    expect(api.paused.value).toBe(false);
    api.resume();
    expect(speech.spoken).toHaveLength(1);
  });

  it('ignores pause and resume while idle', () => {
    const { api } = setup();
    api.pause();
    api.resume();
    expect(api.paused.value).toBe(false);
    expect(speech.synth.cancel).not.toHaveBeenCalled();
  });

  it('restarts when speak is called while speaking, ignoring the old utterance', () => {
    const onEnd = vi.fn();
    const { api } = setup({ onEnd });
    api.speak(THREE);
    const stale = speech.last();
    api.speak(segs('fresh'));
    expect(speech.last().text).toBe('fresh');
    stale.onend?.();
    expect(speech.spoken).toHaveLength(2);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('moves on after 30 seconds without an end event', () => {
    const onEnd = vi.fn();
    const { api } = setup({ onEnd });
    api.speak(segs('a', 'b'));
    const stale = speech.last();
    vi.advanceTimersByTime(29_999);
    expect(speech.spoken).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(speech.last().text).toBe('b');
    stale.onend?.();
    expect(speech.spoken).toHaveLength(2);
    vi.advanceTimersByTime(30_000);
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(api.speaking.value).toBe(false);
  });

  it('restarts the 30 second budget for each segment', () => {
    const { api } = setup();
    api.speak(THREE);
    vi.advanceTimersByTime(20_000);
    speech.last().onend?.();
    vi.advanceTimersByTime(20_000);
    expect(speech.spoken).toHaveLength(2);
  });

  it('pauses when the document becomes hidden', () => {
    const { api } = setup();
    api.speak(THREE);
    setVisibility('hidden');
    expect(api.paused.value).toBe(true);
    expect(speech.synth.cancel).toHaveBeenCalled();
  });

  it('does not pause on hidden while idle', () => {
    const { api } = setup();
    setVisibility('hidden');
    expect(api.paused.value).toBe(false);
  });

  it('cancels on unmount while speaking and ignores later events', () => {
    const onEnd = vi.fn();
    const { api, unmount } = setup({ onEnd });
    api.speak(segs('a'));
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
      const { api } = setup({ lang: 'JA' });
      api.speak(THREE);
      expect(speech.last().voice).toBe(ja);
    });

    it('matches underscore-separated voice languages', () => {
      const underscore: FakeVoice = { lang: 'ja_JP', name: 'ja2' };
      speech.synth.voices = [en, underscore];
      const { api } = setup();
      api.speak(THREE);
      expect(speech.last().voice).toBe(underscore);
    });

    it('leaves the default voice when none matches', () => {
      speech.synth.voices = [en];
      const { api } = setup();
      api.speak(THREE);
      expect(speech.last().voice).toBeNull();
      expect(speech.last().lang).toBe('ja-JP');
    });

    it('picks up voices that arrive after mount', () => {
      const { api } = setup();
      speech.synth.voices = [ja];
      speech.fire('voiceschanged');
      api.speak(THREE);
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
      const { api } = setup({ rate });
      api.speak(THREE);
      expect(speech.last().rate).toBe(expected);
    });
  });

  it('applies rate and lang changes to the next utterance', () => {
    const rate = ref(1);
    const lang = ref('ja-JP');
    const onSegmentStart = vi.fn();
    const { api } = setup({ rate, lang: () => lang.value, onSegmentStart });
    api.speak(THREE);
    rate.value = 1.5;
    lang.value = 'en-US';
    expect(speech.spoken).toHaveLength(1);
    speech.last().onend?.();
    expect(speech.last().rate).toBe(1.5);
    expect(speech.last().lang).toBe('en-US');
    expect(onSegmentStart).toHaveBeenLastCalledWith(THREE[1], 1);
  });
});
