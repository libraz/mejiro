function loadMejiroStyles(): void {
  if (typeof document === 'undefined') return;
  void import('@libraz/mejiro/render/mejiro.css');
  void import('@libraz/mejiro/render/mejiro-reader.css');
  void import('@libraz/mejiro/render/mejiro-editor.css');
}

loadMejiroStyles();

export type {
  AnnotationInput,
  AnnotationPatch,
  BinaryInput,
  BookmarkInput,
  BookmarkPatch,
  InlineAnnotation,
  ManuscriptChapter,
  MejiroErrorCode,
  MejiroReaderFeatures,
  MejiroReaderPreferences,
  MejiroStorage,
  MejiroWarning,
  MejiroWarningCode,
  MenuAnchorRect,
  PagePadding,
  PageProgressionDirection,
  PageTurnEffect,
  PaperTexture,
  ReaderSelection,
  ReaderSettings,
  ReadingAnchor,
  SelectionMenuItem,
  SelectionTrigger,
  TurnDirection,
} from '@libraz/mejiro';
export { MejiroError } from '@libraz/mejiro';
export type {
  AnchorRange,
  AnchorRect,
  BookOptions,
  BookOptionsPatch,
  BookSearchMatch,
  ChapterLayout,
  FitPageSizeOptions,
  InChapterAnchor,
  MejiroBook,
  PageResult,
  SpeechSegment,
  SpreadPoint,
  SpreadResult,
} from '@libraz/mejiro/book';
export type { FontFamily } from '@libraz/mejiro/browser';
export type {
  AddImageInput,
  AssetResolver,
  CoverInput,
  EditableEpub,
  EditableEpubBook,
  EditableEpubExportOptions,
  EditableImageBlock,
  EditableParagraphBlock,
  EditHistoryState,
  EpubBook,
  EpubChapter,
  EpubParseLimits,
  EpubProject,
  EpubProjectAsset,
  EpubProjectMetadata,
  ManuscriptDialect,
  ParagraphPatch,
} from '@libraz/mejiro/epub';
export type {
  MejiroPageFurniture,
  MejiroTapZones,
  PageFurnitureItem,
  PageFurnitureLine,
  RenderPage,
  ResolvedPageFurniture,
  TapZoneAction,
} from '@libraz/mejiro/render';
export type {
  MejiroI18nProviderProps,
  MejiroLocale,
  MejiroMessages,
  UseI18nOptions,
} from './i18n.js';
export {
  enMessages,
  formatMessage,
  jaMessages,
  MejiroI18nProvider,
  resolveMessages,
  useI18n,
} from './i18n.js';

export {
  MejiroAnnotationList,
  type MejiroAnnotationListProps,
} from './MejiroAnnotationList.js';
export { MejiroBookmarkList, type MejiroBookmarkListProps } from './MejiroBookmarkList.js';
export {
  MejiroChapterNav,
  type MejiroChapterNavProps,
  type MejiroChapterNavVariant,
} from './MejiroChapterNav.js';
export { MejiroDropZone, type MejiroDropZoneProps } from './MejiroDropZone.js';
export { type ExportPolicy, MejiroEditor, type MejiroEditorProps } from './MejiroEditor.js';
export {
  MejiroImagePlaceholder,
  type MejiroImagePlaceholderProps,
} from './MejiroImagePlaceholder.js';
export {
  type ManuscriptAutosaveDraft,
  type ManuscriptPreviewProps,
  MejiroManuscriptEditor,
  type MejiroManuscriptEditorProps,
} from './MejiroManuscriptEditor.js';
export {
  MejiroNotationHighlighter,
  type MejiroNotationHighlighterProps,
} from './MejiroNotationHighlighter.js';
export { MejiroNoteEditor, type MejiroNoteEditorProps } from './MejiroNoteEditor.js';
export { MejiroPage, type MejiroPageProps } from './MejiroPage.js';
export { MejiroPageIndicator, type MejiroPageIndicatorProps } from './MejiroPageIndicator.js';
export { MejiroPageSlider, type MejiroPageSliderProps } from './MejiroPageSlider.js';
export { MejiroPageTurn, type MejiroPageTurnProps } from './MejiroPageTurn.js';
export { MejiroPageView, type MejiroPageViewProps } from './MejiroPageView.js';
export {
  type MejiroChapterNavMode,
  MejiroReader,
  type MejiroReaderChapterFinishedEvent,
  type MejiroReaderCommonProps,
  type MejiroReaderDropZoneSlot,
  type MejiroReaderEventMap,
  type MejiroReaderFit,
  type MejiroReaderHandle,
  type MejiroReaderManuscriptProps,
  type MejiroReaderMode,
  type MejiroReaderParsedProps,
  type MejiroReaderPickerProps,
  type MejiroReaderProps,
  type MejiroReaderSettingsSlot,
  type MejiroReaderSpreadIndexChangeEvent,
  type MejiroReaderTurnEndEvent,
  type MejiroReaderTurnStartEvent,
  type MejiroReaderUrlProps,
  type MejiroSpreadMode,
  type MejiroTheme,
  type MejiroThemeName,
  type PageNumberDisplay,
  type ReadingAnchorRange,
  type SpreadPosition,
} from './MejiroReader.js';
export { MejiroScrollView, type MejiroScrollViewProps } from './MejiroScrollView.js';
export { MejiroSearchPanel, type MejiroSearchPanelProps } from './MejiroSearchPanel.js';
export {
  MejiroSelectionLayer,
  type MejiroSelectionLayerProps,
} from './MejiroSelectionLayer.js';
export {
  MejiroSelectionMenu,
  type MejiroSelectionMenuProps,
} from './MejiroSelectionMenu.js';
export type {
  EditableSettings,
  FontChoice,
  MejiroSettingsPanelProps,
} from './MejiroSettingsPanel.js';
export { MejiroSettingsPanel } from './MejiroSettingsPanel.js';
export { MejiroShelf, type MejiroShelfProps } from './MejiroShelf.js';
export {
  MejiroSpread,
  type MejiroSpreadPageHeaderSlot,
  type MejiroSpreadProps,
  type PageHeaderData,
  type ReaderAnnotation,
  type SelectionRect,
} from './MejiroSpread.js';
export { MejiroStats, type MejiroStatsProps } from './MejiroStats.js';
export { MejiroToc, type MejiroTocProps } from './MejiroToc.js';
export type {
  Annotation,
  AnnotationsReaderProps,
  UseAnnotationsOptions,
  UseAnnotationsReturn,
} from './useAnnotations.js';
export { useAnnotations } from './useAnnotations.js';
export type { UseAutoTurnOptions, UseAutoTurnReturn } from './useAutoTurn.js';
export { useAutoTurn } from './useAutoTurn.js';
export type {
  Bookmark,
  BookmarksReaderProps,
  UseBookmarksOptions,
  UseBookmarksReturn,
} from './useBookmarks.js';
export { useBookmarks } from './useBookmarks.js';
export type {
  ChapterLayoutRecomputeOptions,
  UseChapterLayoutOptions,
  UseChapterLayoutReturn,
} from './useChapterLayout.js';
export { useChapterLayout } from './useChapterLayout.js';
export { useCompactViewport } from './useCompactViewport.js';
export type {
  EditableEpubSelection,
  UseEditableEpubOptions,
  UseEditableEpubReturn,
} from './useEditableEpub.js';
export { useEditableEpub } from './useEditableEpub.js';
export type { FetchEpubOptions, UseEpubOptions, UseEpubReturn } from './useEpub.js';
export { useEpub } from './useEpub.js';
export type { UseEpubProjectOptions, UseEpubProjectReturn } from './useEpubProject.js';
export { useEpubProject } from './useEpubProject.js';
export type {
  ImageOverlayRect,
  MultiImageItem,
  UseImageOverlayOptions,
  UseImageOverlayReturn,
} from './useImageOverlay.js';
export { useImageOverlay } from './useImageOverlay.js';
export type {
  UseLibraryOptions,
  UseLibraryReturn,
  VolumeInfo,
} from './useLibrary.js';
export { useLibrary } from './useLibrary.js';
export type {
  UseManuscriptDraftOptions,
  UseManuscriptDraftReturn,
} from './useManuscriptDraft.js';
export { useManuscriptDraft } from './useManuscriptDraft.js';
export type {
  UseManuscriptLayoutOptions,
  UseManuscriptLayoutReturn,
} from './useManuscriptLayout.js';
export { useManuscriptLayout } from './useManuscriptLayout.js';
export type { UseMejiroBookOptions, UseMejiroBookReturn } from './useMejiroBook.js';
export { useMejiroBook } from './useMejiroBook.js';
export type {
  PageTurnHandlers,
  PageTurnLayerProps,
  PageTurnState,
  UsePageTurnOptions,
  UsePageTurnReturn,
} from './usePageTurn.js';
export { usePageTurn } from './usePageTurn.js';
export type { UseReadAloudOptions, UseReadAloudReturn } from './useReadAloud.js';
export { useReadAloud } from './useReadAloud.js';
export type {
  ReaderSettingsReaderProps,
  UseReaderSettingsOptions,
  UseReaderSettingsReturn,
} from './useReaderSettings.js';
export { useReaderSettings } from './useReaderSettings.js';
export type {
  ReadingPositionReaderProps,
  UseReadingPositionOptions,
  UseReadingPositionReturn,
} from './useReadingPosition.js';
export { useReadingPosition } from './useReadingPosition.js';
export type {
  GoToOptions,
  ResolvedSpreadMode,
  SpreadView,
  UseSpreadOptions,
  UseSpreadReturn,
} from './useSpread.js';
export { useSpread } from './useSpread.js';
