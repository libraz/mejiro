import { MejiroError, READ_ALOUD_RATE_MAX, READ_ALOUD_RATE_MIN } from '@libraz/mejiro';
import type { SpeechSegment } from '@libraz/mejiro/book';
import {
  getCurrentInstance,
  getCurrentScope,
  type MaybeRefOrGetter,
  onMounted,
  onScopeDispose,
  type Ref,
  shallowReadonly,
  shallowRef,
  toValue,
} from 'vue';
import { nonFatalReporter } from './errors.js';

/** Options for {@link useReadAloud}. */
export interface UseReadAloudOptions {
  /** BCP 47 language of the voice; a voice whose language starts with it is preferred. @defaultValue 'ja-JP' */
  lang?: MaybeRefOrGetter<string | undefined>;
  /** Speech rate, clamped to [{@link READ_ALOUD_RATE_MIN} (0.5), {@link READ_ALOUD_RATE_MAX} (2)]; a non-finite value counts as 1. @defaultValue 1 */
  rate?: MaybeRefOrGetter<number | undefined>;
  /** Called when a segment starts being spoken, with its index in the list given to `speak`. */
  onSegmentStart?: (segment: SpeechSegment, index: number) => void;
  /**
   * Called after the last segment has been spoken, and at once when `speak` gets an empty list. Not called by
   * `stop` or on error.
   */
  onEnd?: () => void;
  /**
   * Receives a failure, and speaking stops: `environment-unsupported` when `speak` runs without speech
   * synthesis, `speech-failed` when an utterance fails, with the event's `error` code as `cause`. Without it the
   * error goes to `console.warn`.
   */
  onError?: (error: MejiroError) => void;
}

/** Return value of {@link useReadAloud}. */
export interface UseReadAloudReturn {
  /** Whether the environment can speak. False until the component has mounted. */
  supported: Readonly<Ref<boolean>>;
  /** True while a segment is being spoken; false when idle or paused. */
  speaking: Readonly<Ref<boolean>>;
  /** True between `pause` and `resume` (or `stop`). */
  paused: Readonly<Ref<boolean>>;
  /** Speaks `segments` in order from the first, replacing any speech in progress. */
  speak: (segments: readonly SpeechSegment[]) => void;
  /** Stops speaking but keeps the current segment, so `resume` starts it over. Also runs when the document becomes hidden. */
  pause: () => void;
  /** Speaks again from the start of the segment `pause` stopped in. */
  resume: () => void;
  /** Stops speaking and forgets the position. */
  stop: () => void;
}

const DEFAULT_LANG = 'ja-JP';
/** Longest wait for an utterance's end event before moving on. */
const UTTERANCE_TIMEOUT_MS = 30_000;

/** The options one utterance is built from. */
interface ReadAloudSettings {
  lang: string;
  rate: number;
  onSegmentStart?: (segment: SpeechSegment, index: number) => void;
  onEnd?: () => void;
  onError?: (error: MejiroError) => void;
}

/** Observable state of the controller. */
interface ReadAloudState {
  speaking: boolean;
  paused: boolean;
}

/** What the controller reads from and reports to its host. */
interface ReadAloudHost {
  settings(): ReadAloudSettings;
  publish(state: ReadAloudState): void;
}

/** Speech engine and state, bound to the environment while the host is mounted. */
interface ReadAloudController {
  /** Binds to the environment and returns whether it can speak. */
  attach(): boolean;
  /** Releases the environment, cancelling speech in progress. */
  detach(): void;
  speak(segments: readonly SpeechSegment[]): void;
  pause(): void;
  resume(): void;
  stop(): void;
}

function clampRate(rate: number | undefined): number {
  if (rate === undefined || !Number.isFinite(rate)) return 1;
  return Math.min(READ_ALOUD_RATE_MAX, Math.max(READ_ALOUD_RATE_MIN, rate));
}

function normalizeLang(lang: string): string {
  return lang.replace(/_/gu, '-').toLowerCase();
}

function createReadAloudController(host: ReadAloudHost): ReadAloudController {
  let synth: SpeechSynthesis | null = null;
  let voices: readonly SpeechSynthesisVoice[] = [];
  let segments: readonly SpeechSegment[] = [];
  let index = 0;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let state: ReadAloudState = { speaking: false, paused: false };

  function publish(next: ReadAloudState): void {
    if (next.speaking === state.speaking && next.paused === state.paused) return;
    state = next;
    host.publish(next);
  }

  function clearTimer(): void {
    clearTimeout(timer);
    timer = undefined;
  }

  function loadVoices(): void {
    voices = synth?.getVoices() ?? [];
  }

  function pickVoice(lang: string): SpeechSynthesisVoice | null {
    const wanted = normalizeLang(lang);
    return voices.find((voice) => normalizeLang(voice.lang).startsWith(wanted)) ?? null;
  }

  function finish(): void {
    clearTimer();
    segments = [];
    publish({ speaking: false, paused: false });
  }

  function fail(error: MejiroError): void {
    const onError = host.settings().onError;
    generation++;
    synth?.cancel();
    finish();
    nonFatalReporter(onError)(error);
  }

  function speakAt(position: number): void {
    const target = synth;
    const segment = segments[position];
    if (!(target && segment)) return;
    const settings = host.settings();
    const id = ++generation;
    index = position;
    const utterance = new SpeechSynthesisUtterance(segment.text);
    utterance.lang = settings.lang;
    utterance.rate = settings.rate;
    const voice = pickVoice(settings.lang);
    if (voice) utterance.voice = voice;
    utterance.onend = () => {
      if (id === generation) advance();
    };
    utterance.onerror = (event) => {
      if (id !== generation) return;
      fail(
        new MejiroError('speech-failed', `Speech synthesis failed: ${event.error}`, {
          cause: event.error,
        }),
      );
    };
    clearTimer();
    timer = setTimeout(() => {
      if (id !== generation) return;
      generation++;
      target.cancel();
      advance();
    }, UTTERANCE_TIMEOUT_MS);
    publish({ speaking: true, paused: false });
    target.speak(utterance);
    settings.onSegmentStart?.(segment, position);
  }

  /** Finishes the run, then reports the end to the host. */
  function complete(): void {
    const onEnd = host.settings().onEnd;
    finish();
    onEnd?.();
  }

  function advance(): void {
    if (index + 1 < segments.length) {
      speakAt(index + 1);
      return;
    }
    complete();
  }

  function onVisibilityChange(): void {
    if (document.visibilityState === 'hidden') controller.pause();
  }

  const controller: ReadAloudController = {
    attach() {
      const candidate = (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
      if (!candidate || typeof SpeechSynthesisUtterance === 'undefined') return false;
      synth = candidate;
      loadVoices();
      synth.addEventListener('voiceschanged', loadVoices);
      document.addEventListener('visibilitychange', onVisibilityChange);
      return true;
    },
    detach() {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      synth?.removeEventListener('voiceschanged', loadVoices);
      generation++;
      clearTimer();
      if (state.speaking) synth?.cancel();
      synth = null;
      segments = [];
      publish({ speaking: false, paused: false });
    },
    speak(next) {
      if (!synth) {
        nonFatalReporter(host.settings().onError)(
          new MejiroError('environment-unsupported', 'Speech synthesis is not available'),
        );
        return;
      }
      if (state.speaking) synth.cancel();
      generation++;
      segments = next;
      if (next.length === 0) {
        complete();
        return;
      }
      speakAt(0);
    },
    pause() {
      if (!(synth && state.speaking)) return;
      generation++;
      clearTimer();
      synth.cancel();
      publish({ speaking: false, paused: true });
    },
    resume() {
      if (!state.paused) return;
      speakAt(index);
    },
    stop() {
      if (!(state.speaking || state.paused)) return;
      generation++;
      if (state.speaking) synth?.cancel();
      finish();
    },
  };
  return controller;
}

/**
 * Speaks a list of segments one sentence at a time with the browser's speech
 * synthesis, reporting each segment as it starts so the reader can follow along.
 *
 * ```ts
 * const { speak, pause, resume, stop, supported } = useReadAloud({
 *   onSegmentStart: (segment) => highlight(segment.start, segment.end),
 *   onEnd: goToNextChapter,
 * });
 * speak(buildSpeechSegments(chapter, { from: visibleStart }));
 * ```
 */
export function useReadAloud(options: UseReadAloudOptions = {}): UseReadAloudReturn {
  const supported = shallowRef(false);
  const speaking = shallowRef(false);
  const paused = shallowRef(false);
  const controller = createReadAloudController({
    settings: () => ({
      lang: toValue(options.lang) ?? DEFAULT_LANG,
      rate: clampRate(toValue(options.rate)),
      onSegmentStart: options.onSegmentStart,
      onEnd: options.onEnd,
      onError: options.onError,
    }),
    publish: (state) => {
      speaking.value = state.speaking;
      paused.value = state.paused;
    },
  });

  // Bound at mount, so server-side setup never touches the speech API.
  if (getCurrentInstance()) {
    onMounted(() => {
      supported.value = controller.attach();
    });
  } else {
    supported.value = controller.attach();
  }
  if (getCurrentScope()) {
    onScopeDispose(() => {
      controller.detach();
      supported.value = false;
    });
  }

  return {
    supported: shallowReadonly(supported),
    speaking: shallowReadonly(speaking),
    paused: shallowReadonly(paused),
    speak: controller.speak,
    pause: controller.pause,
    resume: controller.resume,
    stop: controller.stop,
  };
}
