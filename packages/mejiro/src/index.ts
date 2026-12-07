export { isClusterBreakAllowed, resolveClusterNoBreakFlags } from './cluster.js';
export type { MejiroErrorCode, MejiroWarning, MejiroWarningCode } from './errors.js';
export { MejiroError } from './errors.js';
export type {
  ColumnSlot,
  ComputeExclusionSlotsInput,
  ComputeLineWidthsInput,
  ExclusionPageGeometry,
  ExclusionResult,
  ExclusionZone,
  ImageRect,
  SpreadExclusionResult,
  SpreadGeometry,
  SpreadImageRect,
} from './exclusion.js';
export {
  computeExclusionSlots,
  computeLineWidths,
  ExclusionEngine,
  SpreadExclusionEngine,
} from './exclusion.js';
export type { HangingAdjustmentInput } from './hanging.js';
export { computeHangingAdjustment, isHangingTarget } from './hanging.js';
export type { MejiroLocale, MejiroMessages } from './i18n.js';
export {
  enMessages,
  formatMessage,
  jaMessages,
  messageCatalogs,
  resolveMessages,
} from './i18n.js';
export type { CodepointPair, KinsokuCheckOptions, KinsokuRuleSource } from './kinsoku.js';
export {
  buildKinsokuRules,
  extendKinsokuRules,
  getDefaultKinsokuRules,
  isLineEndProhibited,
  isLineStartProhibited,
  isUnbreakablePair,
} from './kinsoku.js';
export type { CanBreakAtOptions } from './layout.js';
export { canBreakAt, computeBreaks } from './layout.js';
export { LETTER_SPACING_MAX_EM } from './letter-spacing.js';
export type {
  ManuscriptDialect,
  ParsedManuscript,
  ParseManuscriptOptions,
} from './manuscript.js';
export { parseManuscript } from './manuscript.js';
export type { ManuscriptToken, ManuscriptTokenKind } from './manuscript-tokens.js';
export { tokenizeManuscriptSource } from './manuscript-tokens.js';
export type { ImageOverlayRect, ResizeImageOverlayOptions } from './overlay.js';
export { moveImageOverlayRect, resizeImageOverlayRect } from './overlay.js';
export type { PageSlice, ParagraphMeasure } from './paginate.js';
export { getLineRanges, paginate } from './paginate.js';
export type {
  Annotation,
  AnnotationInput,
  AnnotationPatch,
  Bookmark,
  BookmarkInput,
  BookmarkPatch,
  MejiroStorage,
  ReaderSettings,
} from './persistence.js';
export {
  createAnnotationId,
  createBookmarkId,
  parseAnnotations,
  parseBookmarks,
  parseReaderSettings,
  parseReadingPosition,
  serializeAnnotations,
  serializeBookmarks,
  serializeReaderSettings,
  serializeReadingPosition,
  toSortedAnnotations,
  toSortedBookmarks,
} from './persistence.js';
export type { RubyAnnotation, RubyPreprocessResult, RubyType } from './ruby.js';
export { isKana, preprocessRuby } from './ruby.js';
export type { TcyAnnotation, TcyPreprocessResult } from './tcy.js';
export { buildTcyAnnotations, preprocessTcy } from './tcy.js';
export { formatDialogueLineBreaks, normalizeText, toCodepoints } from './text.js';
export { tokenLengthsToBoundaries } from './tokenize.js';
export type {
  AnalyzerIdentity,
  BinaryInput,
  BookParagraph,
  BreakCostOptions,
  BreakResult,
  ChapterSource,
  HeadingLevel,
  InChapterAnchor,
  InlineAnnotation,
  InlineEmAnnotation,
  InlineEmphasisAnnotation,
  InlineFootnoteAnnotation,
  InlineLinkAnnotation,
  InlineRubyAnnotation,
  InlineStrongAnnotation,
  InlineTcyAnnotation,
  KinsokuMode,
  KinsokuRules,
  LayoutInput,
  ManuscriptChapter,
  MorphemeLike,
  ParagraphKind,
  ReadingAnchor,
  TcyCandidate,
  TextAnalysis,
  TextAnalyzer,
  TypographyHintOptions,
  TypographyHints,
} from './types.js';
export { DEFAULT_LINE_SPACING } from './types.js';
export {
  DEFAULT_KEEP_WHOLE_POS,
  deriveTypographyHints,
  mergeClusterIds,
} from './typography-hints.js';
export type {
  EditableSettings,
  FontChoice,
  MejiroReaderFeatures,
  MejiroReaderPreferences,
  MenuAnchorRect,
  PageHeaderData,
  PagePadding,
  PageProgressionDirection,
  PageTurnEffect,
  PaperTexture,
  ReaderSelection,
  ReadingAnchorRange,
  SelectionMenuItem,
  SelectionTrigger,
  TurnDirection,
} from './ui-types.js';
export {
  AUTO_TURN_MAX_SECONDS,
  AUTO_TURN_MIN_SECONDS,
  DEFAULT_HIGHLIGHT_COLORS,
  READ_ALOUD_RATE_MAX,
  READ_ALOUD_RATE_MIN,
  resolvePageProgressionDirection,
  SELECTION_ACTION_IDS,
  TAP_ZONE_SIDE_RATIO_MAX,
} from './ui-types.js';
export { sanitizeUrl } from './url.js';
