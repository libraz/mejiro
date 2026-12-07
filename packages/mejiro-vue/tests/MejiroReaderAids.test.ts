// @vitest-environment happy-dom

import type { MejiroReaderPreferences } from '@libraz/mejiro';
import { buildSpeechSegments, MejiroBook } from '@libraz/mejiro/book';
import type { EpubBook } from '@libraz/mejiro/epub';
import { render } from '@testing-library/vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref, shallowRef } from 'vue';
import { enMessages } from '../src/i18n.js';
import { MejiroReader, type MejiroReaderHandle } from '../src/MejiroReader.js';
import { giveElementsAClientBox } from './helpers/fixtures.js';

giveElementsAClientBox();

/** Pages per chapter; each paragraph fills one page in the test DOM. */
const PAGES = 7;
/** Spreads per chapter: seven pages, two to a spread. */
const LAST_SPREAD = 3;
/** Auto turn interval used throughout, in seconds. */
const INTERVAL = 5;

/** One sentence per paragraph, so each paragraph is one speech segment. */
function pagedChapter(title: string): EpubBook['chapters'][number] {
  return {
    title,
    paragraphs: Array.from({ length: PAGES }, (_, i) => ({
      text: `段落${i}、`.repeat(40),
      inlineAnnotations: [],
    })),
  };
}

function book(): EpubBook {
  return {
    title: 'Aids Book',
    author: 'Author',
    chapters: [pagedChapter('First'), pagedChapter('Second')],
  };
}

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
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', FakeUtterance);
  return { synth, spoken, last: () => spoken[spoken.length - 1] };
}

function setVisibility(state: 'visible' | 'hidden'): void {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

/** Drains the short timers of a render (debounces, the fade turn) without reaching an auto turn. */
async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await vi.advanceTimersByTimeAsync(200);
    await nextTick();
  }
}

/** Runs the clock through one auto turn interval. */
async function interval(): Promise<void> {
  await vi.advanceTimersByTimeAsync(INTERVAL * 1000);
  await nextTick();
}

/** Moves the fake clock on a millisecond, so Vue never drops an event as older than its listener. */
function tick(): void {
  vi.advanceTimersByTime(1);
}

const unmounts: Array<() => void> = [];

beforeEach(() => {
  // The default fake clock also drives `Date.now`.
  vi.useFakeTimers();
  setVisibility('visible');
});

afterEach(() => {
  for (const unmount of unmounts.splice(0)) unmount();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

interface MountOptions {
  /** Preferences owned by the test host, which accepts every update. */
  controlledPreferences?: MejiroReaderPreferences;
}

async function mountReader(props: Record<string, unknown>, opts: MountOptions = {}) {
  const reader = ref<MejiroReaderHandle | null>(null);
  const epub = book();
  const prefs = shallowRef<MejiroReaderPreferences | undefined>(opts.controlledPreferences);
  const emittedPrefs: MejiroReaderPreferences[] = [];
  const controlled = opts.controlledPreferences
    ? {
        'onUpdate:preferences': (next: MejiroReaderPreferences) => {
          emittedPrefs.push(next);
          prefs.value = next;
        },
      }
    : {};
  const Wrapped = defineComponent({
    setup: () => () =>
      h(MejiroReader, {
        ref: reader,
        epub,
        ...props,
        ...(prefs.value ? { preferences: prefs.value } : {}),
        ...controlled,
      }),
  });
  const { container, unmount } = render(Wrapped);
  unmounts.push(unmount);
  await settle();
  const handle = () => reader.value as MejiroReaderHandle;
  const footer = () => container.querySelector('.mejiro-reader-footer');
  return {
    container,
    handle,
    emittedPrefs,
    unmount,
    footer,
    position: () => {
      const { chapterIndex, spreadIndex } = handle().getSpreadPosition();
      return [chapterIndex, spreadIndex];
    },
    aid: (name: string) =>
      footer()?.querySelector<HTMLButtonElement>(
        `button.mejiro-reader-aid.mejiro-reader-${name}`,
      ) ?? null,
    speechRects: () =>
      [...container.querySelectorAll('.mejiro-selection-rect')].filter((el) =>
        (el.getAttribute('style') ?? '').includes('--mejiro-speech-bg'),
      ),
  };
}

type Mounted = Awaited<ReturnType<typeof mountReader>>;

async function press(el: Element | null): Promise<void> {
  expect(el).not.toBeNull();
  tick();
  (el as HTMLElement).click();
  await settle();
}

/** The read-aloud buttons shown, by name. */
function readAloudButtons(m: Mounted): string[] {
  return ['read-aloud-start', 'read-aloud-pause', 'read-aloud-stop'].filter(
    (name) => m.aid(name) !== null,
  );
}

describe('MejiroReader (Vue) — bottom bar', () => {
  it('is not drawn with no slider, no back stack, no auto turn and no read aloud', async () => {
    const m = await mountReader({ preferences: { autoTurnSeconds: null } });
    expect(m.footer()).toBeNull();
  });

  it('is not drawn for an auto turn interval too short to run', async () => {
    const m = await mountReader({ preferences: { autoTurnSeconds: 2 } });
    expect(m.footer()).toBeNull();
    expect(m.container.querySelector('.mejiro-reader-autoturn-stop')).toBeNull();
  });

  it('is drawn for the page slider alone', async () => {
    const m = await mountReader({ features: { pageSlider: true } });
    expect(m.footer()).not.toBeNull();
    expect(m.footer()?.querySelector('.mejiro-reader-aid')).toBeNull();
  });

  it('is drawn for a non-empty back stack alone', async () => {
    const m = await mountReader({ title: 'T' });
    expect(m.footer()).toBeNull();
    const select = m.container.querySelector<HTMLSelectElement>('.mejiro-reader-header select');
    tick();
    (select as HTMLSelectElement).value = '1';
    select?.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(m.footer()?.querySelector('.mejiro-reader-back')).not.toBeNull();
    expect(m.footer()?.querySelector('.mejiro-reader-aid')).toBeNull();
  });

  it('is drawn for auto turn alone, with a stop button', async () => {
    const m = await mountReader({ preferences: { autoTurnSeconds: INTERVAL } });
    const stop = m.aid('autoturn-stop');
    expect(stop?.type).toBe('button');
    expect(stop?.textContent).toBe(enMessages.autoTurnStop);
    expect(readAloudButtons(m)).toEqual([]);
  });

  it('is drawn for read aloud alone, with the start button', async () => {
    installSpeech();
    const m = await mountReader({ features: { readAloud: true } });
    expect(m.footer()).not.toBeNull();
    expect(readAloudButtons(m)).toEqual(['read-aloud-start']);
    expect(m.aid('read-aloud-start')?.textContent).toBe(enMessages.readAloudStart);
    expect(m.aid('autoturn-stop')).toBeNull();
  });
});

describe('MejiroReader (Vue) — auto turn', () => {
  it('turns one position per interval without stacking the turns', async () => {
    const m = await mountReader({ preferences: { autoTurnSeconds: INTERVAL } });
    expect(m.position()).toEqual([0, 0]);
    await vi.advanceTimersByTimeAsync(INTERVAL * 1000 - 1000);
    expect(m.position()).toEqual([0, 0]);
    await vi.advanceTimersByTimeAsync(1000);
    await settle();
    expect(m.position()).toEqual([0, 1]);
    await interval();
    expect(m.position()).toEqual([0, 2]);
    expect(m.handle().canGoBack()).toBe(false);
  });

  it('crosses the chapter end even without chapter advance', async () => {
    const m = await mountReader({
      preferences: { autoTurnSeconds: INTERVAL },
      spreadIndex: LAST_SPREAD,
      features: { chapterAdvance: false },
    });
    await interval();
    await settle();
    expect(m.position()).toEqual([1, 0]);
    expect(m.handle().canGoBack()).toBe(false);
    await interval();
    expect(m.position()).toEqual([1, 1]);
  });

  it('stops at the last page of the book and clears the interval', async () => {
    const m = await mountReader(
      { chapterIndex: 1, spreadIndex: LAST_SPREAD - 1 },
      { controlledPreferences: { autoTurnSeconds: INTERVAL, paperColor: '#fffff0' } },
    );
    await interval();
    await settle();
    expect(m.position()).toEqual([1, LAST_SPREAD]);
    expect(m.emittedPrefs).toEqual([{ autoTurnSeconds: null, paperColor: '#fffff0' }]);
    expect(m.aid('autoturn-stop')).toBeNull();
    await interval();
    expect(m.position()).toEqual([1, LAST_SPREAD]);
  });

  it('stops when the host keeps the chapter it was asked to leave', async () => {
    const onChapter = vi.fn();
    const m = await mountReader(
      { chapterIndex: 0, 'onUpdate:chapterIndex': onChapter, spreadIndex: LAST_SPREAD },
      { controlledPreferences: { autoTurnSeconds: INTERVAL } },
    );
    await interval();
    expect(onChapter.mock.calls).toEqual([[1]]);
    expect(m.emittedPrefs).toEqual([]);
    await interval();
    expect(m.position()).toEqual([0, LAST_SPREAD]);
    expect(m.emittedPrefs).toEqual([{ autoTurnSeconds: null }]);
    await interval();
    expect(onChapter).toHaveBeenCalledTimes(1);
  });

  it('stops from the stop button, through the reader state when uncontrolled', async () => {
    const m = await mountReader({ preferences: { autoTurnSeconds: INTERVAL } });
    await press(m.aid('autoturn-stop'));
    expect(m.aid('autoturn-stop')).toBeNull();
    expect(m.footer()).toBeNull();
    await interval();
    await interval();
    expect(m.position()).toEqual([0, 0]);
  });

  it('stops from the stop button by updating controlled preferences', async () => {
    const m = await mountReader({}, { controlledPreferences: { autoTurnSeconds: INTERVAL } });
    await press(m.aid('autoturn-stop'));
    expect(m.emittedPrefs).toEqual([{ autoTurnSeconds: null }]);
    await interval();
    expect(m.position()).toEqual([0, 0]);
  });

  it('pauses while the settings panel is open', async () => {
    const m = await mountReader({ title: 'T', preferences: { autoTurnSeconds: INTERVAL } });
    const settings = [
      ...m.container.querySelectorAll<HTMLButtonElement>('.mejiro-reader-header button'),
    ].find((b) => b.textContent?.startsWith(enMessages.settingsButton));
    await press(settings ?? null);
    await interval();
    await interval();
    expect(m.position()).toEqual([0, 0]);
    await press(settings ?? null);
    await interval();
    await settle();
    expect(m.position()).toEqual([0, 1]);
  });

  it('pauses while a sheet is open', async () => {
    const m = await mountReader({
      features: { bookmarks: true },
      preferences: { autoTurnSeconds: INTERVAL },
    });
    const button = [
      ...m.container.querySelectorAll<HTMLButtonElement>('.mejiro-reader-header button'),
    ].find((b) => b.textContent === enMessages.bookmarksButton);
    await press(button ?? null);
    await interval();
    await interval();
    expect(m.position()).toEqual([0, 0]);
    await press(button ?? null);
    await interval();
    await settle();
    expect(m.position()).toEqual([0, 1]);
  });

  it('pauses while a pointer is down', async () => {
    const m = await mountReader({ preferences: { autoTurnSeconds: INTERVAL } });
    const surface = m.container.querySelector('.mejiro-reader-surface') as HTMLElement;
    surface.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await interval();
    await interval();
    expect(m.position()).toEqual([0, 0]);
    window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    await interval();
    await settle();
    expect(m.position()).toEqual([0, 1]);
  });

  it('does not pause for a press outside the page surface', async () => {
    const m = await mountReader({ preferences: { autoTurnSeconds: INTERVAL } });
    const root = m.container.querySelector('.mejiro-reader') as HTMLElement;
    root.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    await interval();
    await settle();
    expect(m.position()).toEqual([0, 1]);
  });

  it('listens for pointer release only while auto turn is on', async () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const types = (spy: typeof add) => spy.mock.calls.map(([type]) => type);
    const m = await mountReader({});
    expect(types(add)).not.toContain('pointerup');

    const select = m.container.querySelector<HTMLSelectElement>('select[id$="-auto-turn"]');
    expect(select).not.toBeNull();
    tick();
    (select as HTMLSelectElement).value = String(INTERVAL);
    select?.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(types(add)).toEqual(expect.arrayContaining(['pointerup', 'pointercancel']));
    expect(types(remove)).not.toContain('pointerup');

    await press(m.aid('autoturn-stop'));
    expect(types(remove)).toEqual(expect.arrayContaining(['pointerup', 'pointercancel']));
  });

  it('pauses while the document is hidden', async () => {
    const m = await mountReader({ preferences: { autoTurnSeconds: INTERVAL } });
    setVisibility('hidden');
    await interval();
    await interval();
    expect(m.position()).toEqual([0, 0]);
    setVisibility('visible');
    await interval();
    await settle();
    expect(m.position()).toEqual([0, 1]);
  });

  it('pauses while reading aloud, also while the reading is paused', async () => {
    installSpeech();
    const m = await mountReader({
      features: { readAloud: true },
      preferences: { autoTurnSeconds: INTERVAL },
    });
    await press(m.aid('read-aloud-start'));
    await interval();
    expect(m.position()).toEqual([0, 0]);
    await press(m.aid('read-aloud-pause'));
    await interval();
    expect(m.position()).toEqual([0, 0]);
    await press(m.aid('read-aloud-stop'));
    await interval();
    await settle();
    expect(m.position()).toEqual([0, 1]);
  });
});

describe('MejiroReader (Vue) — read aloud', () => {
  it('starts from the position on screen and offers pause, resume and stop', async () => {
    const speech = installSpeech();
    const m = await mountReader({ features: { readAloud: true }, spreadIndex: 1 });
    const from = m.handle().getAnchor();
    expect(from).not.toBeNull();
    const { paragraphIndex, charIndex } = from as NonNullable<typeof from>;
    const expected = buildSpeechSegments(book().chapters[0], {
      from: { paragraphIndex, charIndex },
    });

    await press(m.aid('read-aloud-start'));
    expect(speech.spoken.map((u) => u.text)).toEqual([expected[0].text]);
    expect(readAloudButtons(m)).toEqual(['read-aloud-pause', 'read-aloud-stop']);
    expect(m.aid('read-aloud-pause')?.textContent).toBe(enMessages.readAloudPause);
    expect(m.aid('read-aloud-stop')?.textContent).toBe(enMessages.readAloudStop);

    await press(m.aid('read-aloud-pause'));
    expect(speech.synth.cancel).toHaveBeenCalled();
    expect(readAloudButtons(m)).toEqual(['read-aloud-start', 'read-aloud-stop']);

    await press(m.aid('read-aloud-start'));
    expect(speech.spoken.map((u) => u.text)).toEqual([expected[0].text, expected[0].text]);
    expect(readAloudButtons(m)).toEqual(['read-aloud-pause', 'read-aloud-stop']);

    await press(m.aid('read-aloud-stop'));
    expect(readAloudButtons(m)).toEqual(['read-aloud-start']);
    expect(m.speechRects()).toHaveLength(0);
  });

  it('draws only a disabled start button with a reason when speech is unsupported', async () => {
    vi.stubGlobal('speechSynthesis', undefined);
    const m = await mountReader({ features: { readAloud: true } });
    expect(readAloudButtons(m)).toEqual(['read-aloud-start']);
    const start = m.aid('read-aloud-start');
    expect(start?.disabled).toBe(true);
    expect(start?.title).toBe(enMessages.readAloudUnsupported);
  });

  it('marks the sentence spoken, replacing the mark on each segment', async () => {
    const speech = installSpeech();
    const m = await mountReader({ features: { readAloud: true } });
    expect(m.speechRects()).toHaveLength(0);
    await press(m.aid('read-aloud-start'));
    const first = m.speechRects().map((el) => el.getAttribute('style'));
    expect(first.length).toBeGreaterThan(0);

    speech.last().onend?.();
    await settle();
    const second = m.speechRects().map((el) => el.getAttribute('style'));
    expect(second.length).toBeGreaterThan(0);
    expect(second.filter((style) => first.includes(style))).toEqual([]);
  });

  it('turns to a sentence that starts off screen, without stacking the jump', async () => {
    const speech = installSpeech();
    const m = await mountReader({ features: { readAloud: true } });
    await press(m.aid('read-aloud-start'));
    speech.last().onend?.();
    await settle();
    expect(m.position()).toEqual([0, 0]);
    speech.last().onend?.();
    await settle();
    expect(m.position()).toEqual([0, 1]);
    expect(m.speechRects().length).toBeGreaterThan(0);
    expect(m.handle().canGoBack()).toBe(false);
  });

  it('keeps speaking when the reader turns the page by hand', async () => {
    const speech = installSpeech();
    const m = await mountReader({ features: { readAloud: true } });
    await press(m.aid('read-aloud-start'));
    m.handle().next();
    await settle();
    expect(m.position()).toEqual([0, 1]);
    expect(speech.synth.cancel).not.toHaveBeenCalled();
    expect(readAloudButtons(m)).toEqual(['read-aloud-pause', 'read-aloud-stop']);
  });

  it('goes on into the next chapter from its start when a chapter ends', async () => {
    const speech = installSpeech();
    const m = await mountReader({
      features: { readAloud: true, chapterAdvance: false },
      spreadIndex: LAST_SPREAD,
    });
    await press(m.aid('read-aloud-start'));
    expect(speech.spoken).toHaveLength(1);
    // The chapter shown, with its layout, at the moment each utterance starts.
    const shownAtSpeak: (number | null)[] = [];
    speech.synth.speak.mockImplementation((u: FakeUtterance) => {
      shownAtSpeak.push(m.handle().getAnchor()?.chapterIndex ?? null);
      speech.spoken.push(u);
    });
    speech.last().onend?.();
    await settle();
    expect(shownAtSpeak).toEqual([1]);
    expect(m.position()).toEqual([1, 0]);
    expect(speech.spoken.map((u) => u.text)).toEqual([
      buildSpeechSegments(book().chapters[0], {
        from: { paragraphIndex: PAGES - 1, charIndex: 0 },
      })[0].text,
      buildSpeechSegments(book().chapters[1])[0].text,
    ]);
    expect(readAloudButtons(m)).toEqual(['read-aloud-pause', 'read-aloud-stop']);
    expect(m.handle().canGoBack()).toBe(false);
  });

  it('stops after the last chapter of the book', async () => {
    const speech = installSpeech();
    const m = await mountReader({
      features: { readAloud: true },
      chapterIndex: 1,
      spreadIndex: LAST_SPREAD,
    });
    await press(m.aid('read-aloud-start'));
    speech.last().onend?.();
    await settle();
    expect(speech.spoken).toHaveLength(1);
    expect(readAloudButtons(m)).toEqual(['read-aloud-start']);
    expect(m.speechRects()).toHaveLength(0);
    expect(m.position()).toEqual([1, LAST_SPREAD]);
  });

  it('stops when the host keeps the chapter it was asked to leave', async () => {
    const speech = installSpeech();
    const onChapter = vi.fn();
    const m = await mountReader({
      features: { readAloud: true },
      chapterIndex: 0,
      'onUpdate:chapterIndex': onChapter,
      spreadIndex: LAST_SPREAD,
    });
    await press(m.aid('read-aloud-start'));
    speech.last().onend?.();
    await settle();
    expect(onChapter.mock.calls).toEqual([[1]]);
    expect(speech.spoken).toHaveLength(1);
    expect(readAloudButtons(m)).toEqual(['read-aloud-start']);
  });

  it('stops when the reader changes the chapter', async () => {
    const speech = installSpeech();
    const m = await mountReader({ features: { readAloud: true } });
    await press(m.aid('read-aloud-start'));
    m.handle().goToChapter(1);
    await settle();
    expect(speech.synth.cancel).toHaveBeenCalled();
    expect(readAloudButtons(m)).toEqual(['read-aloud-start']);
    expect(speech.spoken).toHaveLength(1);
  });

  it('stops speaking when the reader unmounts', async () => {
    const speech = installSpeech();
    const m = await mountReader({ features: { readAloud: true } });
    await press(m.aid('read-aloud-start'));
    m.unmount();
    expect(speech.synth.cancel).toHaveBeenCalled();
  });
});

describe('MejiroReader (Vue) — letter spacing and ruby settings', () => {
  it('sends a letter spacing edit to the book and re-flows', async () => {
    const update = vi.spyOn(MejiroBook.prototype, 'updateOptions');
    const layout = vi.spyOn(MejiroBook.prototype, 'layoutChapter');
    const m = await mountReader({});
    const input = m.container.querySelector<HTMLInputElement>('input[id$="-letter-spacing"]');
    expect(input).not.toBeNull();
    const layoutsBefore = layout.mock.calls.length;
    tick();
    (input as HTMLInputElement).value = '0.2';
    input?.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ letterSpacing: 0.2 }));
    expect(layout.mock.calls.length).toBeGreaterThan(layoutsBefore);
    expect(m.container.querySelector<HTMLInputElement>('input[id$="-letter-spacing"]')?.value).toBe(
      '0.2',
    );
  });

  it('sends a ruby display edit to the book and re-flows', async () => {
    const update = vi.spyOn(MejiroBook.prototype, 'updateOptions');
    const layout = vi.spyOn(MejiroBook.prototype, 'layoutChapter');
    const m = await mountReader({});
    const select = m.container.querySelector<HTMLSelectElement>('select[id$="-ruby"]');
    expect(select).not.toBeNull();
    const layoutsBefore = layout.mock.calls.length;
    tick();
    (select as HTMLSelectElement).value = 'false';
    select?.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ showRuby: false }));
    expect(layout.mock.calls.length).toBeGreaterThan(layoutsBefore);
    expect(m.container.querySelector<HTMLSelectElement>('select[id$="-ruby"]')?.value).toBe(
      'false',
    );
  });

  it('draws the letter spacing on the pages when selection is off', async () => {
    const m = await mountReader({ options: { letterSpacing: 0.2 } });
    const drawn = Array.from(
      m.container.querySelectorAll<HTMLElement>('.mejiro-reader-page-content'),
    ).map((el) => el.style.getPropertyValue('--mejiro-letter-spacing'));
    expect(drawn.length).toBeGreaterThan(0);
    expect(new Set(drawn)).toEqual(new Set(['0.2em']));
  });
});
