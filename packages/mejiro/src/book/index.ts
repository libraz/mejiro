export type { WidthCacheStats } from '../browser/width-cache.js';
export type { MejiroErrorCode, MejiroWarning, MejiroWarningCode } from '../errors.js';
export { MejiroError } from '../errors.js';
export type { InlineAnnotation, ManuscriptChapter } from '../types.js';
export type { PagePadding } from '../ui-types.js';
export type {
  AnchorLocation,
  AnchorRange,
  AnchorRect,
  InChapterAnchor,
  ReadingAnchor,
} from './anchor.js';
export { orderAnchorRange } from './anchor.js';
export type { ChapterLayout } from './chapter-layout.js';
export {
  DEFAULT_BOOK_OPTIONS,
  DEFAULT_HEADING_STYLES,
  DEFAULT_LINE_SPACING,
  DEFAULT_PAGE_GEOMETRY,
  DEFAULT_PAGE_PADDING,
} from './constants.js';
export type { LayoutManuscriptOptions } from './mejiro-book.js';
export { MejiroBook } from './mejiro-book.js';
export type { ReadingProgress } from './progress.js';
export { createReadingProgress } from './progress.js';
export type { FormatReadingTimeOptions, ReadingTimeOptions } from './reading-time.js';
export { estimateReadingTime, formatReadingTime } from './reading-time.js';
export type {
  BookSearchMatch,
  FindTextOptions,
  SearchBookOptions,
  SearchMatch,
} from './search.js';
export { searchBook } from './search.js';
export type {
  ChapterLayoutSnapshot,
  ChapterLayoutSnapshotConfig,
  LayoutRubySnapshot,
  ParagraphSnapshot,
  SpreadImagesSnapshot,
} from './snapshot.js';
export type { SpeechSegment, SpeechSegmentOptions } from './speech.js';
export { buildSpeechSegments } from './speech.js';
export type { ExcerptOptions } from './text-range.js';
export { excerptAt, textOfRange } from './text-range.js';
export type {
  AnchorAtOptions,
  BookImage,
  BookOptions,
  BookOptionsPatch,
  BookParagraph,
  ChapterSource,
  ChapterTypography,
  FitPageSizeOptions,
  HeadingLevel,
  HeadingStyle,
  PageGeometry,
  PageLine,
  PageResult,
  PageSize,
  ParagraphKind,
  ResolvedBookOptions,
  SpreadPoint,
  SpreadResult,
} from './types.js';
