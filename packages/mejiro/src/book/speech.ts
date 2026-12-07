import { normalizeAnnotatedText } from '../normalize.js';
import type { ChapterSource, InlineAnnotation } from '../types.js';
import type { InChapterAnchor } from './anchor.js';
import { toIndex } from './to-index.js';

/** Characters that end a sentence. */
const TERMINATORS = new Set(['。', '！', '？', '!', '?']);

/** Closing brackets that stay with the sentence they follow. */
const CLOSERS = new Set(['」', '』', '）', '〉', '》']);

const WHITESPACE = /^\s$/u;

/** One sentence of a chapter, ready to hand to a speech synthesizer. */
export interface SpeechSegment {
  /** Text to speak. With ruby readings enabled, ruby base text is replaced by its reading. */
  text: string;
  /** Position of the sentence's first character in the original text. */
  start: InChapterAnchor;
  /** Position just after the sentence's last character in the original text (exclusive). */
  end: InChapterAnchor;
}

/** Options of {@link buildSpeechSegments}. */
export interface SpeechSegmentOptions {
  /**
   * Position to start from; the sentence containing it is the first one returned.
   * Positions outside the chapter snap to the nearest valid position, and one
   * past the last paragraph yields no segments. A `NaN` part counts as 0.
   * @defaultValue the start of the chapter
   */
  from?: InChapterAnchor;
  /**
   * Speak ruby readings in place of their base text.
   * @defaultValue true
   */
  useRubyReading?: boolean;
}

/** A ruby annotation resolved to code point offsets. */
interface RubyRange {
  start: number;
  end: number;
  reading: string;
}

/** Valid, non-overlapping ruby annotations of a paragraph, in text order. */
function rubyRanges(annotations: readonly InlineAnnotation[], length: number): RubyRange[] {
  const ranges: RubyRange[] = [];
  const sorted = annotations
    .filter((a) => a.type === 'ruby')
    .sort((a, b) => a.startIndex - b.startIndex);
  let cursor = 0;
  for (const a of sorted) {
    if (a.startIndex < cursor || a.endIndex <= a.startIndex || a.endIndex > length) continue;
    ranges.push({ start: a.startIndex, end: a.endIndex, reading: a.rubyText });
    cursor = a.endIndex;
  }
  return ranges;
}

/** Splits one paragraph into `[start, end)` code point spans, one per sentence. */
function sentenceSpans(cps: readonly string[], interior: Uint8Array): [number, number][] {
  const spans: [number, number][] = [];
  let begin = 0;
  let i = 0;
  while (i < cps.length) {
    if (!TERMINATORS.has(cps[i]) || interior[i]) {
      i++;
      continue;
    }
    let j = i + 1;
    while (j < cps.length && !interior[j] && (TERMINATORS.has(cps[j]) || CLOSERS.has(cps[j]))) j++;
    spans.push([begin, j]);
    begin = j;
    i = j;
  }
  if (begin < cps.length) spans.push([begin, cps.length]);
  return spans;
}

/** Narrows `[start, end)` past leading and trailing whitespace. */
function trimSpan(cps: readonly string[], start: number, end: number): [number, number] {
  while (start < end && WHITESPACE.test(cps[start])) start++;
  while (end > start && WHITESPACE.test(cps[end - 1])) end--;
  return [start, end];
}

/** Text of `[start, end)` with each overlapping ruby base swapped for its reading when asked. */
function spokenText(
  cps: readonly string[],
  rubies: readonly RubyRange[],
  start: number,
  end: number,
  useRubyReading: boolean,
): string {
  let text = '';
  let at = start;
  for (const r of rubies) {
    if (r.end <= start || r.start >= end) continue;
    text += cps.slice(at, r.start).join('');
    text += useRubyReading ? r.reading : cps.slice(r.start, r.end).join('');
    at = r.end;
  }
  return text + cps.slice(at, end).join('');
}

/**
 * Splits a chapter into sentences for speech synthesis.
 *
 * A sentence ends after `。`, `！`, `？`, `!` or `?` (a run of them counts once), together
 * with any closing brackets `」』）〉》` that follow, and at the end of a paragraph.
 * Whitespace around a sentence is left out of its range, and a sentence made only of
 * whitespace is dropped. Positions are NFC code point offsets, the unit anchors use.
 *
 * @param chapter - The chapter to split.
 * @param options - Starting position and ruby handling.
 * @returns The sentences in reading order, or an empty array when there is nothing to speak.
 */
export function buildSpeechSegments(
  chapter: ChapterSource,
  options: SpeechSegmentOptions = {},
): SpeechSegment[] {
  const useRubyReading = options.useRubyReading ?? true;
  const from = options.from;
  const fromParagraphIndex = from ? toIndex(from.paragraphIndex) : 0;
  const fromParagraph = Math.max(0, fromParagraphIndex);
  const fromChar = from && fromParagraphIndex >= 0 ? Math.max(0, toIndex(from.charIndex)) : 0;
  const segments: SpeechSegment[] = [];

  for (let p = fromParagraph; p < chapter.paragraphs.length; p++) {
    const paragraph = chapter.paragraphs[p];
    const { text, inlineAnnotations } = normalizeAnnotatedText(
      paragraph.text,
      paragraph.inlineAnnotations ?? [],
    );
    const cps = [...text];
    const rubies = rubyRanges(inlineAnnotations, cps.length);
    const interior = new Uint8Array(cps.length + 1);
    for (const r of rubies) interior.fill(1, r.start + 1, r.end);

    for (const [spanStart, spanEnd] of sentenceSpans(cps, interior)) {
      const [start, end] = trimSpan(cps, spanStart, spanEnd);
      if (start === end) continue;
      if (p === fromParagraph && end <= fromChar) continue;

      segments.push({
        text: spokenText(cps, rubies, start, end, useRubyReading),
        start: { paragraphIndex: p, charIndex: start },
        end: { paragraphIndex: p, charIndex: end },
      });
    }
  }
  return segments;
}
