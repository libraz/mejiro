// @vitest-environment happy-dom
/** @jsxImportSource react */

import type { MejiroReaderPreferences } from '@libraz/mejiro';
import { MejiroBook } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enMessages } from '../src/i18n.js';
import { MejiroReader, type MejiroReaderHandle } from '../src/MejiroReader.js';
import { measurableReaderSurface } from './helpers/fixtures.js';

let restoreSurface: () => void = () => {};
beforeEach(() => {
  restoreSurface = measurableReaderSurface();
});
afterEach(() => {
  restoreSurface();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'visibilityState');
});

/** Three chapters; the first runs over several spreads, the other two fit on one. */
function book(): EpubBook {
  return {
    title: 'Aids Book',
    author: 'Author',
    chapters: [
      {
        title: 'Opening',
        paragraphs: Array.from({ length: 12 }, (_, i) => ({
          text: `${i === 0 ? '灯台' : ''}${`段落${i}。`.repeat(60)}`,
          inlineAnnotations: [],
        })),
      },
      { title: 'Middle', paragraphs: [{ text: '中の章に灯台がある。', inlineAnnotations: [] }] },
      {
        title: 'Closing',
        paragraphs: [{ text: '終わりの章。灯台を見た。', inlineAnnotations: [] }],
      },
    ],
  };
}

type Handle = { current: MejiroReaderHandle | null };

async function ready(container: HTMLElement): Promise<void> {
  await waitFor(() => expect(container.querySelector('.mejiro-reader-spread')).not.toBeNull());
}

function rootOf(container: HTMLElement): HTMLElement {
  return container.querySelector('.mejiro-reader') as HTMLElement;
}

function footer(container: HTMLElement): HTMLElement | null {
  return container.querySelector('footer.mejiro-reader-footer');
}

function aid(container: HTMLElement, kind: string): HTMLButtonElement | null {
  return container.querySelector<HTMLButtonElement>(
    `button.mejiro-reader-aid.mejiro-reader-${kind}`,
  );
}

async function chapterIs(ref: Handle, n: number): Promise<void> {
  await waitFor(() => expect(ref.current?.getSpreadPosition().chapterIndex).toBe(n));
}

async function spreadIs(ref: Handle, n: number): Promise<void> {
  await waitFor(() => expect(ref.current?.getSpreadPosition().spreadIndex).toBe(n));
}

/** Opens the last spread of the shown chapter. */
async function toLastSpread(ref: Handle): Promise<void> {
  const last = (ref.current?.getSpreadPosition().spreadCount ?? 1) - 1;
  act(() => ref.current?.goToSpread(last));
  await spreadIs(ref, last);
}

function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

// ── Speech fake ──

class FakeUtterance {
  text: string;
  lang = '';
  rate = 1;
  voice: unknown = null;
  onend: (() => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  constructor(text: string) {
    this.text = text;
  }
}

function installSpeech() {
  const spoken: FakeUtterance[] = [];
  const synth = {
    speak: vi.fn((u: FakeUtterance) => {
      spoken.push(u);
    }),
    cancel: vi.fn(),
    getVoices: () => [],
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  return {
    synth,
    spoken,
    texts: () => spoken.map((u) => u.text),
    /** Ends the utterance being spoken, as the engine does. */
    finish: () =>
      act(() => {
        spoken[spoken.length - 1]?.onend?.();
      }),
  };
}

function speechRects(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.mejiro-selection-rect')).filter(
    (el) => (el.getAttribute('style') ?? '').includes('var(--mejiro-speech-bg)'),
  );
}

function speechRectKey(container: HTMLElement): string {
  return speechRects(container)
    .map((el) => el.getAttribute('style'))
    .join('|');
}

describe('MejiroReader (React) — bottom bar', () => {
  it('draws no bar without any of its triggers', async () => {
    const { container } = render(<MejiroReader epub={book()} />);
    await ready(container);
    expect(footer(container)).toBeNull();
  });

  it('draws the bar for the page slider alone', async () => {
    const { container } = render(<MejiroReader epub={book()} features={{ pageSlider: true }} />);
    await ready(container);
    expect(footer(container)).not.toBeNull();
    expect(container.querySelector('.mejiro-reader-aid')).toBeNull();
  });

  it('draws the bar for a non-empty back stack alone', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(<MejiroReader ref={ref} epub={book()} title="T" />);
    await ready(container);
    fireEvent.change(
      container.querySelector('.mejiro-reader-chapter-nav select') as HTMLSelectElement,
      { target: { value: '2' } },
    );
    await chapterIs(ref, 2);
    expect(footer(container)?.querySelector('.mejiro-reader-back')).not.toBeNull();
    expect(container.querySelector('.mejiro-reader-aid')).toBeNull();
  });

  it('draws the bar with the stop button while auto turn is on', async () => {
    const { container } = render(
      <MejiroReader epub={book()} preferences={{ autoTurnSeconds: 5 }} />,
    );
    await ready(container);
    const stop = aid(container, 'autoturn-stop');
    expect(stop?.closest('footer.mejiro-reader-footer')).toBe(footer(container));
    expect(stop?.type).toBe('button');
    expect(stop?.textContent).toBe(enMessages.autoTurnStop);
  });

  it('draws no bar for an interval that keeps auto turn off', async () => {
    const { container } = render(
      <MejiroReader epub={book()} preferences={{ autoTurnSeconds: 2 }} />,
    );
    await ready(container);
    expect(footer(container)).toBeNull();
  });

  it('draws the bar with the read-aloud start button for features.readAloud alone', async () => {
    installSpeech();
    const { container } = render(<MejiroReader epub={book()} features={{ readAloud: true }} />);
    await ready(container);
    const start = aid(container, 'read-aloud-start');
    expect(start?.closest('footer.mejiro-reader-footer')).toBe(footer(container));
    expect(start?.textContent).toBe(enMessages.readAloudStart);
    expect(aid(container, 'read-aloud-pause')).toBeNull();
    expect(aid(container, 'read-aloud-stop')).toBeNull();
  });
});

describe('MejiroReader (React) — auto turn', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  });

  function tick(seconds = 5): void {
    act(() => {
      vi.advanceTimersByTime(seconds * 1000);
    });
  }

  it('turns a page every interval without remembering the turns', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(
      <MejiroReader ref={ref} epub={book()} preferences={{ autoTurnSeconds: 5 }} />,
    );
    await ready(container);

    tick(4);
    expect(ref.current?.getSpreadPosition().spreadIndex).toBe(0);
    tick(1);
    await spreadIs(ref, 1);
    tick();
    await spreadIs(ref, 2);
    expect(ref.current?.canGoBack()).toBe(false);
  });

  it('crosses a chapter end without features.chapterAdvance', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(
      <MejiroReader ref={ref} epub={book()} preferences={{ autoTurnSeconds: 5 }} />,
    );
    await ready(container);
    await toLastSpread(ref);

    tick();
    await chapterIs(ref, 1);
    expect(ref.current?.getAnchor()).toEqual({ chapterIndex: 1, paragraphIndex: 0, charIndex: 0 });
    expect(ref.current?.canGoBack()).toBe(false);
  });

  it('stops at the last page of the book through onPreferencesChange', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const preferences: MejiroReaderPreferences = { turnEffect: 'fade', autoTurnSeconds: 5 };
    const onPreferencesChange = vi.fn();
    const { container } = render(
      <MejiroReader
        ref={ref}
        epub={book()}
        preferences={preferences}
        onPreferencesChange={onPreferencesChange}
      />,
    );
    await ready(container);
    act(() => ref.current?.goToChapter(1));
    await chapterIs(ref, 1);
    expect(onPreferencesChange).not.toHaveBeenCalled();

    tick();
    await chapterIs(ref, 2);
    await waitFor(() =>
      expect(onPreferencesChange).toHaveBeenCalledWith({ ...preferences, autoTurnSeconds: null }),
    );
  });

  it('stops at the last page of the book in its own state without onPreferencesChange', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(
      <MejiroReader ref={ref} epub={book()} preferences={{ autoTurnSeconds: 5 }} />,
    );
    await ready(container);
    act(() => ref.current?.goToChapter(2));
    await chapterIs(ref, 2);

    await waitFor(() => expect(aid(container, 'autoturn-stop')).toBeNull());
    expect(footer(container)).toBeNull();
  });

  it('stops when a controlled chapter does not follow the advance', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const onChapterIndexChange = vi.fn();
    const onPreferencesChange = vi.fn();
    const { container } = render(
      <MejiroReader
        ref={ref}
        epub={book()}
        chapterIndex={0}
        onChapterIndexChange={onChapterIndexChange}
        preferences={{ autoTurnSeconds: 5 }}
        onPreferencesChange={onPreferencesChange}
      />,
    );
    await ready(container);
    await toLastSpread(ref);

    tick();
    expect(onChapterIndexChange).toHaveBeenCalledTimes(1);
    expect(onChapterIndexChange).toHaveBeenCalledWith(1);
    expect(onPreferencesChange).not.toHaveBeenCalled();

    tick();
    expect(onChapterIndexChange).toHaveBeenCalledTimes(1);
    expect(onPreferencesChange).toHaveBeenCalledWith({ autoTurnSeconds: null });
  });

  it('stops from the stop button', async () => {
    const onPreferencesChange = vi.fn();
    const { container } = render(
      <MejiroReader
        epub={book()}
        preferences={{ autoTurnSeconds: 5 }}
        onPreferencesChange={onPreferencesChange}
      />,
    );
    await ready(container);
    fireEvent.click(aid(container, 'autoturn-stop') as HTMLButtonElement);
    expect(onPreferencesChange).toHaveBeenCalledWith({ autoTurnSeconds: null });
  });

  it('stops from the stop button in its own state without onPreferencesChange', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(
      <MejiroReader ref={ref} epub={book()} preferences={{ autoTurnSeconds: 5 }} />,
    );
    await ready(container);
    fireEvent.click(aid(container, 'autoturn-stop') as HTMLButtonElement);
    expect(aid(container, 'autoturn-stop')).toBeNull();
    tick(10);
    expect(ref.current?.getSpreadPosition().spreadIndex).toBe(0);
  });

  it('pauses while a pointer is pressed and counts the interval again after release', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(
      <MejiroReader ref={ref} epub={book()} preferences={{ autoTurnSeconds: 5 }} />,
    );
    await ready(container);

    tick(3);
    fireEvent.pointerDown(container.querySelector('.mejiro-reader-surface') as HTMLElement);
    tick(10);
    expect(ref.current?.getSpreadPosition().spreadIndex).toBe(0);
    fireEvent.pointerUp(window);
    tick(3);
    expect(ref.current?.getSpreadPosition().spreadIndex).toBe(0);
    tick(2);
    await spreadIs(ref, 1);
  });

  it('pauses while the settings panel is open', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(
      <MejiroReader ref={ref} epub={book()} title="T" preferences={{ autoTurnSeconds: 5 }} />,
    );
    await ready(container);
    const settings = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.startsWith(enMessages.settingsButton),
    ) as HTMLButtonElement;

    fireEvent.click(settings);
    tick(10);
    expect(ref.current?.getSpreadPosition().spreadIndex).toBe(0);
    fireEvent.click(settings);
    tick();
    await spreadIs(ref, 1);
  });

  it('pauses while a sheet is open', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(
      <MejiroReader
        ref={ref}
        epub={book()}
        preferences={{ autoTurnSeconds: 5 }}
        features={{ search: true }}
      />,
    );
    await ready(container);
    const search = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === enMessages.searchButton,
    ) as HTMLButtonElement;

    fireEvent.click(search);
    tick(10);
    expect(ref.current?.getSpreadPosition().spreadIndex).toBe(0);
    fireEvent.click(search);
    tick();
    await spreadIs(ref, 1);
  });

  it('pauses while the document is hidden', async () => {
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(
      <MejiroReader ref={ref} epub={book()} preferences={{ autoTurnSeconds: 5 }} />,
    );
    await ready(container);

    setVisibility('hidden');
    tick(10);
    expect(ref.current?.getSpreadPosition().spreadIndex).toBe(0);
    setVisibility('visible');
    tick();
    await spreadIs(ref, 1);
  });

  it('pauses while reading aloud', async () => {
    installSpeech();
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(
      <MejiroReader
        ref={ref}
        epub={book()}
        preferences={{ autoTurnSeconds: 5 }}
        features={{ readAloud: true }}
      />,
    );
    await ready(container);

    fireEvent.click(aid(container, 'read-aloud-start') as HTMLButtonElement);
    tick(10);
    expect(ref.current?.getSpreadPosition().spreadIndex).toBe(0);
    fireEvent.click(aid(container, 'read-aloud-stop') as HTMLButtonElement);
    tick();
    await spreadIs(ref, 1);
  });
});

describe('MejiroReader (React) — read aloud', () => {
  it('offers only a disabled start button where speech is unsupported', async () => {
    vi.stubGlobal('speechSynthesis', undefined);
    const { container } = render(<MejiroReader epub={book()} features={{ readAloud: true }} />);
    await ready(container);
    const start = aid(container, 'read-aloud-start');

    expect(start?.disabled).toBe(true);
    expect(start?.title).toBe(enMessages.readAloudUnsupported);
    expect(container.querySelectorAll('.mejiro-reader-aid')).toHaveLength(1);
  });

  it('starts from the visible position, pauses, resumes the sentence and stops', async () => {
    const speech = installSpeech();
    const { container } = render(<MejiroReader epub={book()} features={{ readAloud: true }} />);
    await ready(container);

    fireEvent.click(aid(container, 'read-aloud-start') as HTMLButtonElement);
    expect(speech.texts()).toEqual(['灯台段落0。']);
    expect(aid(container, 'read-aloud-start')).toBeNull();
    expect(aid(container, 'read-aloud-pause')?.textContent).toBe(enMessages.readAloudPause);
    expect(aid(container, 'read-aloud-stop')?.textContent).toBe(enMessages.readAloudStop);

    fireEvent.click(aid(container, 'read-aloud-pause') as HTMLButtonElement);
    expect(speech.synth.cancel).toHaveBeenCalled();
    expect(aid(container, 'read-aloud-pause')).toBeNull();
    expect(aid(container, 'read-aloud-start')).not.toBeNull();
    expect(aid(container, 'read-aloud-stop')).not.toBeNull();

    fireEvent.click(aid(container, 'read-aloud-start') as HTMLButtonElement);
    expect(speech.texts()).toEqual(['灯台段落0。', '灯台段落0。']);
    expect(aid(container, 'read-aloud-pause')).not.toBeNull();

    fireEvent.click(aid(container, 'read-aloud-stop') as HTMLButtonElement);
    expect(aid(container, 'read-aloud-start')).not.toBeNull();
    expect(aid(container, 'read-aloud-pause')).toBeNull();
    expect(aid(container, 'read-aloud-stop')).toBeNull();
    expect(speechRects(container)).toHaveLength(0);
  });

  it('highlights the sentence being spoken and moves the highlight with each segment', async () => {
    const speech = installSpeech();
    const { container } = render(<MejiroReader epub={book()} features={{ readAloud: true }} />);
    await ready(container);

    fireEvent.click(aid(container, 'read-aloud-start') as HTMLButtonElement);
    await waitFor(() => expect(speechRects(container).length).toBeGreaterThan(0));
    const first = speechRectKey(container);

    speech.finish();
    expect(speech.texts()).toEqual(['灯台段落0。', '段落0。']);
    await waitFor(() => expect(speechRectKey(container)).not.toBe(first));
    expect(speechRects(container).length).toBeGreaterThan(0);
  });

  it('keeps speaking across a manual turn and returns to the sentence when the next one starts', async () => {
    const speech = installSpeech();
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(
      <MejiroReader ref={ref} epub={book()} features={{ readAloud: true }} />,
    );
    await ready(container);

    fireEvent.click(aid(container, 'read-aloud-start') as HTMLButtonElement);
    fireEvent.keyDown(rootOf(container), { key: 'ArrowLeft' });
    await spreadIs(ref, 1);
    expect(aid(container, 'read-aloud-pause')).not.toBeNull();

    speech.finish();
    await spreadIs(ref, 0);
    expect(ref.current?.canGoBack()).toBe(false);
  });

  it('continues into the next chapter and stops after the last one', async () => {
    const speech = installSpeech();
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(
      <MejiroReader ref={ref} epub={book()} features={{ readAloud: true }} />,
    );
    await ready(container);
    act(() => ref.current?.goToChapter(1));
    await chapterIs(ref, 1);
    await ready(container);

    fireEvent.click(aid(container, 'read-aloud-start') as HTMLButtonElement);
    expect(speech.texts()).toEqual(['中の章に灯台がある。']);

    speech.finish();
    await chapterIs(ref, 2);
    await waitFor(() => expect(speech.texts()).toEqual(['中の章に灯台がある。', '終わりの章。']));
    expect(ref.current?.canGoBack()).toBe(false);

    speech.finish();
    expect(speech.texts()).toHaveLength(3);
    speech.finish();
    await waitFor(() => expect(aid(container, 'read-aloud-start')).not.toBeNull());
    expect(aid(container, 'read-aloud-stop')).toBeNull();
    expect(speech.texts()).toHaveLength(3);
    expect(ref.current?.getSpreadPosition().chapterIndex).toBe(2);
    await waitFor(() => expect(speechRects(container)).toHaveLength(0));
  });

  it('stops when a controlled chapter does not follow the advance', async () => {
    const speech = installSpeech();
    const onChapterIndexChange = vi.fn();
    const { container } = render(
      <MejiroReader
        epub={book()}
        chapterIndex={1}
        onChapterIndexChange={onChapterIndexChange}
        features={{ readAloud: true }}
      />,
    );
    await ready(container);

    fireEvent.click(aid(container, 'read-aloud-start') as HTMLButtonElement);
    speech.finish();
    expect(onChapterIndexChange).toHaveBeenCalledWith(2);
    await waitFor(() => expect(speechRects(container)).toHaveLength(0));
    expect(speech.texts()).toHaveLength(1);
    expect(aid(container, 'read-aloud-start')).not.toBeNull();
    expect(aid(container, 'read-aloud-stop')).toBeNull();
  });

  it('stops when the user changes the chapter', async () => {
    const speech = installSpeech();
    const ref = createRef<MejiroReaderHandle>();
    const { container } = render(
      <MejiroReader ref={ref} epub={book()} title="T" features={{ readAloud: true }} />,
    );
    await ready(container);

    fireEvent.click(aid(container, 'read-aloud-start') as HTMLButtonElement);
    fireEvent.change(
      container.querySelector('.mejiro-reader-chapter-nav select') as HTMLSelectElement,
      { target: { value: '2' } },
    );
    await chapterIs(ref, 2);
    await waitFor(() => expect(aid(container, 'read-aloud-pause')).toBeNull());
    expect(speech.synth.cancel).toHaveBeenCalled();
    expect(aid(container, 'read-aloud-stop')).toBeNull();
    expect(speechRects(container)).toHaveLength(0);
  });

  it('reports a speech error through onError and stops', async () => {
    const speech = installSpeech();
    const onError = vi.fn();
    const { container } = render(
      <MejiroReader epub={book()} onError={onError} features={{ readAloud: true }} />,
    );
    await ready(container);
    fireEvent.click(aid(container, 'read-aloud-start') as HTMLButtonElement);
    await waitFor(() => expect(speechRects(container).length).toBeGreaterThan(0));

    act(() => {
      speech.spoken[speech.spoken.length - 1]?.onerror?.({ error: 'synthesis-failed' });
    });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError.mock.calls[0][0]).toBeInstanceOf(Error);
    await waitFor(() => expect(speechRects(container)).toHaveLength(0));
    expect(aid(container, 'read-aloud-start')).not.toBeNull();
    expect(aid(container, 'read-aloud-pause')).toBeNull();
    expect(aid(container, 'read-aloud-stop')).toBeNull();
  });

  it('cancels speech when the reader unmounts', async () => {
    const speech = installSpeech();
    const { container, unmount } = render(
      <MejiroReader epub={book()} features={{ readAloud: true }} />,
    );
    await ready(container);
    fireEvent.click(aid(container, 'read-aloud-start') as HTMLButtonElement);
    speech.synth.cancel.mockClear();

    unmount();
    expect(speech.synth.cancel).toHaveBeenCalled();
  });
});

describe('MejiroReader (React) — letter spacing and ruby', () => {
  it('passes letter spacing and ruby from the settings panel to the book and reflows', async () => {
    const updateOptions = vi.spyOn(MejiroBook.prototype, 'updateOptions');
    const layoutChapter = vi.spyOn(MejiroBook.prototype, 'layoutChapter');
    const { container } = render(<MejiroReader epub={book()} title="T" />);
    await ready(container);
    const settings = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.startsWith(enMessages.settingsButton),
    ) as HTMLButtonElement;
    fireEvent.click(settings);
    const layoutsBefore = layoutChapter.mock.calls.length;

    fireEvent.change(container.querySelector('input[id$="-letter-spacing"]') as HTMLElement, {
      target: { value: '0.2' },
    });
    await waitFor(() => {
      const bookNow = updateOptions.mock.contexts.at(-1) as MejiroBook | undefined;
      expect(bookNow?.getOptions().letterSpacing).toBe(0.2);
    });
    await waitFor(() => expect(layoutChapter.mock.calls.length).toBeGreaterThan(layoutsBefore));
    expect(
      (container.querySelector('input[id$="-letter-spacing"]') as HTMLInputElement).value,
    ).toBe('0.2');

    const layoutsAfterSpacing = layoutChapter.mock.calls.length;
    fireEvent.change(container.querySelector('select[id$="-ruby"]') as HTMLElement, {
      target: { value: 'false' },
    });
    await waitFor(() => {
      const bookNow = updateOptions.mock.contexts.at(-1) as MejiroBook | undefined;
      expect(bookNow?.getOptions().showRuby).toBe(false);
    });
    await waitFor(() =>
      expect(layoutChapter.mock.calls.length).toBeGreaterThan(layoutsAfterSpacing),
    );
    expect((container.querySelector('select[id$="-ruby"]') as HTMLSelectElement).value).toBe(
      'false',
    );
  });

  it('draws the letter spacing on the pages when selection is off', async () => {
    const { container } = render(<MejiroReader epub={book()} options={{ letterSpacing: 0.2 }} />);
    await ready(container);
    const drawn = Array.from(
      container.querySelectorAll<HTMLElement>('.mejiro-reader-page-content'),
    ).map((el) => el.style.getPropertyValue('--mejiro-letter-spacing'));
    expect(drawn.length).toBeGreaterThan(0);
    expect(new Set(drawn)).toEqual(new Set(['0.2em']));
  });
});
