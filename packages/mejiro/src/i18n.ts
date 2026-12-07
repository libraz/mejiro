import { mergeDefined } from './merge.js';

/**
 * All UI strings rendered by the bundled framework components.
 *
 * Every key is required, so a host supplying a whole catalog cannot silently
 * leave part of the UI untranslated; supply a partial catalog through the
 * `overrides` argument of {@link resolveMessages} instead.
 *
 * Keys whose doc comment names `{placeholder}` tokens are templates expanded by
 * {@link formatMessage} at render time. A translation must keep every token
 * spelled exactly as documented — an unknown or misspelled token is left in the
 * output verbatim (braces included) rather than throwing, so a typo surfaces as
 * literal `{n}` text in the UI.
 */
export interface MejiroMessages {
  /** Subtitle shown next to the reader wordmark, unless the host passes its own `subtitle`. */
  readonly logoSubtitle: string;
  /** Label of the reader toolbar button that opens the EPUB file picker. */
  readonly openButton: string;
  /** Label of the reader toolbar button that toggles the settings panel. */
  readonly settingsButton: string;
  /** Label of the reader toolbar button that inserts an image, and the default caption inside the image overlay. */
  readonly imageButton: string;
  /** Accessible name and tooltip of the image overlay's remove control. */
  readonly imageRemoveButton: string;
  /** Placeholder shown while an EPUB is being parsed and laid out. */
  readonly loading: string;
  /** Accessible name of the control that turns back one spread. */
  readonly prevSpread: string;
  /** Accessible name of the control that turns forward one spread. */
  readonly nextSpread: string;
  /** Heading of the font group in the settings panel. */
  readonly settingsFont: string;
  /** Label of the font-size control in the settings panel. */
  readonly settingsSize: string;
  /** Accessible name of the button that decreases the font size. */
  readonly settingsSizeDown: string;
  /** Accessible name of the button that increases the font size. */
  readonly settingsSizeUp: string;
  /** Heading of the layout group in the settings panel. */
  readonly settingsLayout: string;
  /** Label of the kinsoku-mode selector. Its options are {@link settingsStrict} and {@link settingsLoose}. */
  readonly settingsKinsoku: string;
  /** Label of the hanging-punctuation selector. Its options are {@link toggleOn} and {@link toggleOff}. */
  readonly settingsHanging: string;
  /** Label of the line-spacing control in the settings panel. */
  readonly settingsLineSpacing: string;
  /** Option label for strict kinsoku mode. */
  readonly settingsStrict: string;
  /** Option label for loose kinsoku mode. */
  readonly settingsLoose: string;
  /** Option label for an enabled boolean setting. */
  readonly toggleOn: string;
  /** Option label for a disabled boolean setting. */
  readonly toggleOff: string;
  /** Primary prompt of the EPUB drop zone. */
  readonly dropZoneTitle: string;
  /** Secondary line of the drop zone stating which files are accepted. */
  readonly dropZoneHint: string;
  /** Heading of the table of contents, and the accessible name of the chapter navigation region. */
  readonly tocTitle: string;
  /** Placeholder of the chapter search field in the table of contents. */
  readonly tocSearchPlaceholder: string;
  /** Empty-state text when a chapter search matches nothing. Template: `{query}` — the current search text. */
  readonly tocEmpty: string;
  /** Accessible name of the bookshelf region. */
  readonly shelfTitle: string;
  /** Fallback chapter title when the EPUB gives none. Template: `{n}` — the 1-based chapter number. */
  readonly chapterN: string;
  /**
   * Live-region text announcing the current position to screen readers.
   * Template: `{spread}` — the 1-based spread number, `{total}` — the spread count.
   */
  readonly spreadAnnouncement: string;
  /** Subtitle of the preview pane inside the EPUB editor. */
  readonly editorPreviewSubtitle: string;
  /** Heading of the EPUB editor. */
  readonly editorTitle: string;
  /** Text shown in place of the book title before an EPUB has been loaded. */
  readonly editorNoBookLoaded: string;
  /** Heading of the editor's paragraph list. */
  readonly editorParagraphs: string;
  /** Heading of the editor's proofreading section. */
  readonly editorProofread: string;
  /** Label of the button that commits edited paragraph text to the book. */
  readonly editorApplyText: string;
  /** Heading of the editor's ruby section. */
  readonly editorRuby: string;
  /** Instructions explaining how to select base text before entering a reading. */
  readonly editorRubyHint: string;
  /**
   * Readout of the current ruby base selection.
   * Template: `{start}` / `{end}` — the selection bounds, `{count}` — the number of selected characters.
   */
  readonly editorRubyRange: string;
  /** Placeholder of the input that receives the ruby reading. */
  readonly editorRubyPlaceholder: string;
  /** Label of the button that applies the entered ruby to the selected base text. */
  readonly editorApplyRuby: string;
  /** Heading of the editor's image section. */
  readonly editorImages: string;
  /** Label of the control that inserts an image after the selected paragraph. */
  readonly editorInsertImageAfterParagraph: string;
  /** Label of the button that exports the edited book, shared by the EPUB and manuscript editors. */
  readonly editorExportEpub: string;
  /** Subtitle of the preview pane inside the manuscript editor. */
  readonly manuscriptPreviewSubtitle: string;
  /** Heading of the manuscript editor. */
  readonly manuscriptTitle: string;
  /** Instructions describing the manuscript ruby notation. Translations should keep the notation samples verbatim. */
  readonly manuscriptRubyHint: string;
  /** Heading of the manuscript metadata section. */
  readonly manuscriptMetadata: string;
  /** Heading of the manuscript chapter list. */
  readonly manuscriptChapters: string;
  /** Label of the manuscript body textarea. */
  readonly manuscriptDraft: string;
  /** Label of the cover picker, shown until a cover file has been chosen. */
  readonly manuscriptChooseCoverImage: string;
  /** Initial book title of a manuscript the host did not pre-populate. */
  readonly manuscriptDefaultTitle: string;
  /**
   * Title given to a newly added manuscript chapter.
   * Template: `{n}` — the 1-based position of the chapter.
   */
  readonly manuscriptDefaultChapterTitle: string;
  /** Body text of the starter chapter. Doubles as notation documentation, so translations should keep a ruby sample. */
  readonly manuscriptDefaultBody: string;
  /** Stand-in for a chapter whose title the author left blank. */
  readonly untitled: string;
  /** Label of the button that appends a manuscript chapter. */
  readonly manuscriptAddChapter: string;
  /** Label of the button that deletes the selected manuscript chapter. */
  readonly manuscriptRemove: string;
  /** Label of the control that wraps the selection in emphasis dots. */
  readonly manuscriptEmphasisDots: string;
  /** Label of the control that wraps the selection in tate-chu-yoko. */
  readonly manuscriptTcy: string;
  /** Label of the control that wraps the selection in emphasis (`em`). */
  readonly manuscriptEm: string;
  /** Label of the control that wraps the selection in strong emphasis (`strong`). */
  readonly manuscriptStrong: string;
  /**
   * Accessible name of a chapter's drag handle in the reorder list.
   * Template: `{title}` — the chapter title, or {@link untitled} when blank.
   */
  readonly manuscriptReorderHandle: string;
  /** Reading time of an hour or more. Template: `{hours}` — whole hours, `{minutes}` — remaining whole minutes. */
  readonly readingTimeHoursMinutes: string;
  /** Reading time of a minute or more, under an hour. Template: `{minutes}` — whole minutes, `{seconds}` — remaining seconds. */
  readonly readingTimeMinutesSeconds: string;
  /** Reading time of whole minutes with no remaining seconds, under an hour. Template: `{minutes}` — whole minutes. */
  readonly readingTimeMinutes: string;
  /** Reading time under a minute. Template: `{seconds}` — whole seconds. */
  readonly readingTimeSeconds: string;
  /** Accessible name of the page-surface control that shows or hides the reader chrome. */
  readonly toggleChrome: string;
  /** Label of the page-turn effect selector in the settings panel. Its options are {@link turnEffectCurl}, {@link turnEffectSlide}, {@link turnEffectFade} and {@link turnEffectNone}. */
  readonly settingsTurnEffect: string;
  /** Option label for the curling page-turn effect. */
  readonly turnEffectCurl: string;
  /** Option label for the sliding page-turn effect. */
  readonly turnEffectSlide: string;
  /** Option label for the cross-fade page-turn effect. */
  readonly turnEffectFade: string;
  /** Option label for turning pages with no animation. */
  readonly turnEffectNone: string;
  /** Heading of the page-margin group in the settings panel. */
  readonly settingsMargins: string;
  /** Label of the left and right margin input. */
  readonly settingsMarginX: string;
  /** Label of the top margin input. */
  readonly settingsMarginY: string;
  /** Label of the bottom margin input. */
  readonly settingsMarginBottom: string;
  /** Heading of the paper group in the settings panel. */
  readonly settingsPaper: string;
  /** Label of the paper color input. */
  readonly settingsPaperColor: string;
  /** Label of the text color input. */
  readonly settingsInkColor: string;
  /** Label of the button that restores a color to the theme default. */
  readonly settingsColorReset: string;
  /** Label of the paper texture selector. Its options are {@link paperTextureGrain}, {@link paperTextureLaid} and {@link paperTextureNone}. */
  readonly settingsPaperTexture: string;
  /** Option label for the fine-grain paper texture. */
  readonly paperTextureGrain: string;
  /** Option label for the laid-paper texture. */
  readonly paperTextureLaid: string;
  /** Option label for a plain paper surface. */
  readonly paperTextureNone: string;
  /** Accessible name of the reading-position slider. */
  readonly pageSlider: string;
  /** Reading progress through the whole book. Template: `{percent}` — whole percent, 0 to 100. */
  readonly progressPercent: string;
  /** Pages remaining in the current chapter. Template: `{count}` — the number of pages left. */
  readonly remainingPages: string;
  /** Label of the control that opens the bookmark list. */
  readonly bookmarksButton: string;
  /** Heading of the bookmark list. */
  readonly bookmarksTitle: string;
  /** Label of the control that places a bookmark at the current position. */
  readonly bookmarkAdd: string;
  /** Accessible name of the control that removes a bookmark. */
  readonly bookmarkRemove: string;
  /** Shown in the bookmark list when there are none. */
  readonly bookmarksEmpty: string;
  /** Label of the control that opens the in-book search panel. */
  readonly searchButton: string;
  /** Heading of the in-book search panel. */
  readonly searchTitle: string;
  /**
   * Placeholder of the whole-book search panel's input; the table-of-contents filter uses
   * `tocSearchPlaceholder`.
   */
  readonly searchPlaceholder: string;
  /** Shown when a search finds nothing. Template: `{query}` — the text searched for. */
  readonly searchEmpty: string;
  /** Number of search results. Template: `{count}` — the number of matches. */
  readonly searchResultCount: string;
  /** Label of the control that opens the list of highlights and notes. */
  readonly annotationsButton: string;
  /** Heading of the list of highlights and notes. */
  readonly annotationsTitle: string;
  /** Shown in the list of highlights and notes when there are none. */
  readonly annotationsEmpty: string;
  /** Accessible name of the control that deletes a highlight or note. */
  readonly annotationRemove: string;
  /** Selection menu item that highlights the selected text. */
  readonly selectionHighlight: string;
  /** Selection menu item that attaches a note to the selected text. */
  readonly selectionNote: string;
  /** Selection menu item that copies the selected text. */
  readonly selectionCopy: string;
  /** Selection menu item that searches the book for the selected text. */
  readonly selectionSearch: string;
  /** Accessible name of the handle that moves the start of the selection. */
  readonly selectionHandleStart: string;
  /** Accessible name of the handle that moves the end of the selection. */
  readonly selectionHandleEnd: string;
  /** Placeholder of the note editor input. */
  readonly noteEditorPlaceholder: string;
  /** Label of the note editor button that saves the note. */
  readonly noteEditorSave: string;
  /** Label of the note editor button that discards the edit. */
  readonly noteEditorCancel: string;
  /** Label of the control that returns to the position before the last jump. */
  readonly goBack: string;
  /** Accessible name of the control that closes a side panel. */
  readonly closePanel: string;
  /** Label of the letter-spacing input in the settings panel. */
  readonly settingsLetterSpacing: string;
  /** Label of the switch that shows or hides ruby in the settings panel. */
  readonly settingsRuby: string;
  /** Label of the automatic page-turn interval selector in the settings panel. */
  readonly settingsAutoTurn: string;
  /** Option label for turning automatic page turning off. */
  readonly autoTurnOff: string;
  /** Option label for an automatic page-turn interval. Template: `{seconds}` — the interval in seconds. */
  readonly autoTurnInterval: string;
  /** Accessible name of the control that stops automatic page turning. */
  readonly autoTurnStop: string;
  /** Label of the control that starts reading the book aloud. */
  readonly readAloudStart: string;
  /** Label of the control that pauses reading aloud. */
  readonly readAloudPause: string;
  /** Label of the control that stops reading aloud. */
  readonly readAloudStop: string;
  /** Tooltip of the read-aloud controls when the environment has no speech synthesis. */
  readonly readAloudUnsupported: string;
}

/** Built-in locale identifiers. */
export type MejiroLocale = 'en' | 'ja';

/** Built-in English catalog (the default). */
export const enMessages: MejiroMessages = Object.freeze({
  logoSubtitle: 'Vertical Reader',
  openButton: 'Open',
  settingsButton: 'Settings',
  imageButton: 'Image',
  imageRemoveButton: 'Remove image',
  loading: 'Loading...',
  prevSpread: 'Previous spread',
  nextSpread: 'Next spread',
  settingsFont: 'Font',
  settingsSize: 'Size',
  settingsSizeDown: 'Decrease font size',
  settingsSizeUp: 'Increase font size',
  settingsLayout: 'Layout',
  settingsKinsoku: 'Kinsoku',
  settingsHanging: 'Hanging',
  settingsLineSpacing: 'Line spacing',
  settingsStrict: 'Strict',
  settingsLoose: 'Loose',
  toggleOn: 'On',
  toggleOff: 'Off',
  dropZoneTitle: 'Drop an EPUB here or click to open',
  dropZoneHint: '.epub files only',
  tocTitle: 'Contents',
  tocSearchPlaceholder: 'Search chapters…',
  tocEmpty: 'No chapters match "{query}".',
  shelfTitle: 'Library',
  chapterN: 'Chapter {n}',
  spreadAnnouncement: 'Spread {spread} of {total}',
  editorPreviewSubtitle: 'Editor Preview',
  editorTitle: 'EPUB Editor',
  editorNoBookLoaded: 'No book loaded',
  editorParagraphs: 'Paragraphs',
  editorProofread: 'Proofread',
  editorApplyText: 'Apply text',
  editorRuby: 'Ruby',
  editorRubyHint: 'Select base text in the textarea, then type the ruby reading below.',
  editorRubyRange: 'Base: {start}-{end} (chars: {count})',
  editorRubyPlaceholder: 'furigana',
  editorApplyRuby: 'Apply ruby',
  editorImages: 'Images',
  editorInsertImageAfterParagraph: 'Insert image after paragraph',
  editorExportEpub: 'Export EPUB',
  manuscriptPreviewSubtitle: 'Manuscript Preview',
  manuscriptTitle: 'Manuscript EPUB',
  manuscriptRubyHint: 'Use ｜漢字《かんじ》 or 漢字《かんじ》 for ruby.',
  manuscriptMetadata: 'Metadata',
  manuscriptChapters: 'Chapters',
  manuscriptDraft: 'Draft',
  manuscriptChooseCoverImage: 'Choose cover image',
  manuscriptDefaultTitle: 'New work',
  manuscriptDefaultChapterTitle: 'Chapter {n}',
  manuscriptDefaultBody: 'This is a ruby example: ｜kanji《reading》.\n\nPaste your draft here.',
  untitled: 'Untitled',
  manuscriptAddChapter: 'Add chapter',
  manuscriptRemove: 'Remove',
  manuscriptEmphasisDots: 'Emphasis dots',
  manuscriptTcy: 'Tate-chu-yoko',
  manuscriptEm: 'Em',
  manuscriptStrong: 'Strong',
  manuscriptReorderHandle: 'Reorder {title}',
  readingTimeHoursMinutes: '{hours}h {minutes}m',
  readingTimeMinutesSeconds: '{minutes}m {seconds}s',
  readingTimeMinutes: '{minutes}m 0s',
  readingTimeSeconds: '{seconds}s',
  toggleChrome: 'Show or hide the toolbar',
  settingsTurnEffect: 'Page turn',
  turnEffectCurl: 'Curl',
  turnEffectSlide: 'Slide',
  turnEffectFade: 'Fade',
  turnEffectNone: 'None',
  settingsMargins: 'Margins',
  settingsMarginX: 'Left and right',
  settingsMarginY: 'Top',
  settingsMarginBottom: 'Bottom',
  settingsPaper: 'Paper',
  settingsPaperColor: 'Paper color',
  settingsInkColor: 'Text color',
  settingsColorReset: 'Reset',
  settingsPaperTexture: 'Paper texture',
  paperTextureGrain: 'Grain',
  paperTextureLaid: 'Laid',
  paperTextureNone: 'None',
  pageSlider: 'Reading position',
  progressPercent: '{percent}%',
  remainingPages: 'Pages left: {count}',
  bookmarksButton: 'Bookmarks',
  bookmarksTitle: 'Bookmarks',
  bookmarkAdd: 'Bookmark this page',
  bookmarkRemove: 'Remove bookmark',
  bookmarksEmpty: 'No bookmarks yet',
  searchButton: 'Search',
  searchTitle: 'Search in book',
  searchPlaceholder: 'Enter a word to find',
  searchEmpty: 'No results for "{query}"',
  searchResultCount: 'Results: {count}',
  annotationsButton: 'Notes',
  annotationsTitle: 'Highlights and notes',
  annotationsEmpty: 'No highlights or notes yet',
  annotationRemove: 'Delete',
  selectionHighlight: 'Highlight',
  selectionNote: 'Note',
  selectionCopy: 'Copy',
  selectionSearch: 'Search text',
  selectionHandleStart: 'Selection start',
  selectionHandleEnd: 'Selection end',
  noteEditorPlaceholder: 'Write a note',
  noteEditorSave: 'Save',
  noteEditorCancel: 'Cancel',
  goBack: 'Go back',
  closePanel: 'Close',
  settingsLetterSpacing: 'Letter spacing',
  settingsRuby: 'Show ruby',
  settingsAutoTurn: 'Auto page turn',
  autoTurnOff: 'Off',
  autoTurnInterval: '{seconds} sec',
  autoTurnStop: 'Stop auto page turn',
  readAloudStart: 'Read aloud',
  readAloudPause: 'Pause reading',
  readAloudStop: 'Stop reading',
  readAloudUnsupported: 'Read aloud is not available in this browser',
});

/** Built-in Japanese catalog. */
export const jaMessages: MejiroMessages = Object.freeze({
  logoSubtitle: '縦書きリーダー',
  openButton: '開く',
  settingsButton: '設定',
  imageButton: '画像',
  imageRemoveButton: '画像を削除',
  loading: '読み込み中…',
  prevSpread: '前の見開き',
  nextSpread: '次の見開き',
  settingsFont: 'フォント',
  settingsSize: 'サイズ',
  settingsSizeDown: 'フォントサイズを下げる',
  settingsSizeUp: 'フォントサイズを上げる',
  settingsLayout: 'レイアウト',
  settingsKinsoku: '禁則',
  settingsHanging: 'ぶら下げ',
  settingsLineSpacing: '行間',
  settingsStrict: '厳格',
  settingsLoose: '緩和',
  toggleOn: 'オン',
  toggleOff: 'オフ',
  dropZoneTitle: 'EPUB をドロップまたはクリックで開く',
  dropZoneHint: '.epub ファイルのみ',
  tocTitle: '目次',
  tocSearchPlaceholder: '章を検索…',
  tocEmpty: '「{query}」に一致する章はありません。',
  shelfTitle: '本棚',
  chapterN: '第{n}章',
  spreadAnnouncement: '{total}見開き中{spread}見開き目',
  editorPreviewSubtitle: '編集プレビュー',
  editorTitle: 'EPUB エディター',
  editorNoBookLoaded: '本が読み込まれていません',
  editorParagraphs: '段落',
  editorProofread: '校正',
  editorApplyText: '本文を適用',
  editorRuby: 'ルビ',
  editorRubyHint: 'テキストエリアで親文字を選択してから、下にルビを入力します。',
  editorRubyRange: '親文字: {start}-{end}（{count}文字）',
  editorRubyPlaceholder: 'ふりがな',
  editorApplyRuby: 'ルビを適用',
  editorImages: '画像',
  editorInsertImageAfterParagraph: '段落の後に画像を挿入',
  editorExportEpub: 'EPUB を書き出す',
  manuscriptPreviewSubtitle: '原稿プレビュー',
  manuscriptTitle: '原稿 EPUB',
  manuscriptRubyHint: 'ルビには ｜漢字《かんじ》 または 漢字《かんじ》 を使います。',
  manuscriptMetadata: 'メタデータ',
  manuscriptChapters: '章',
  manuscriptDraft: '原稿',
  manuscriptChooseCoverImage: '表紙画像を選択',
  manuscriptDefaultTitle: '新しい作品',
  manuscriptDefaultChapterTitle: '第{n}話',
  manuscriptDefaultBody: 'これは｜漢字《かんじ》のルビ例です。\n\n本文をここに貼り付けます。',
  untitled: '無題',
  manuscriptAddChapter: '章を追加',
  manuscriptRemove: '削除',
  manuscriptEmphasisDots: '傍点',
  manuscriptTcy: '縦中横',
  manuscriptEm: '強調',
  manuscriptStrong: '太字',
  manuscriptReorderHandle: '{title} の順番を変更',
  readingTimeHoursMinutes: '{hours}時間{minutes}分',
  readingTimeMinutesSeconds: '{minutes}分{seconds}秒',
  readingTimeMinutes: '{minutes}分',
  readingTimeSeconds: '{seconds}秒',
  toggleChrome: '操作バーの表示を切り替え',
  settingsTurnEffect: 'ページのめくり方',
  turnEffectCurl: 'めくり',
  turnEffectSlide: 'スライド',
  turnEffectFade: 'フェード',
  turnEffectNone: 'なし',
  settingsMargins: '余白',
  settingsMarginX: '左右',
  settingsMarginY: '上',
  settingsMarginBottom: '下',
  settingsPaper: '紙',
  settingsPaperColor: '紙の色',
  settingsInkColor: '文字の色',
  settingsColorReset: 'もとに戻す',
  settingsPaperTexture: '紙の質感',
  paperTextureGrain: '紙目',
  paperTextureLaid: '漉き目',
  paperTextureNone: 'なし',
  pageSlider: '読書位置',
  progressPercent: '{percent}%',
  remainingPages: '残り{count}ページ',
  bookmarksButton: 'しおり',
  bookmarksTitle: 'しおり一覧',
  bookmarkAdd: 'このページにしおりをはさむ',
  bookmarkRemove: 'しおりをはずす',
  bookmarksEmpty: 'しおりはまだありません',
  searchButton: '検索',
  searchTitle: '本文を検索',
  searchPlaceholder: '検索する語を入力',
  searchEmpty: '「{query}」は見つかりませんでした',
  searchResultCount: '{count}件見つかりました',
  annotationsButton: 'メモ',
  annotationsTitle: 'マーカーとメモ',
  annotationsEmpty: 'マーカーやメモはまだありません',
  annotationRemove: '削除',
  selectionHighlight: 'マーカー',
  selectionNote: 'メモ',
  selectionCopy: 'コピー',
  selectionSearch: '本文検索',
  selectionHandleStart: '選択の開始位置',
  selectionHandleEnd: '選択の終了位置',
  noteEditorPlaceholder: 'メモを入力',
  noteEditorSave: '保存',
  noteEditorCancel: 'キャンセル',
  goBack: '元の位置に戻る',
  closePanel: '閉じる',
  settingsLetterSpacing: '字間',
  settingsRuby: 'ルビを表示',
  settingsAutoTurn: '自動ページめくり',
  autoTurnOff: 'なし',
  autoTurnInterval: '{seconds}秒',
  autoTurnStop: '自動ページめくりを止める',
  readAloudStart: '読み上げ',
  readAloudPause: '読み上げを一時停止',
  readAloudStop: '読み上げを停止',
  readAloudUnsupported: 'このブラウザでは読み上げを利用できません',
});

/**
 * The built-in catalogs keyed by {@link MejiroLocale}.
 *
 * Exhaustive over `MejiroLocale`, so indexing it with any valid locale always
 * yields a catalog — {@link resolveMessages} relies on that to skip a fallback
 * check. The catalogs are shared and frozen, so a write fails instead of
 * changing what every reader on the page renders.
 */
export const messageCatalogs: Readonly<Record<MejiroLocale, MejiroMessages>> = Object.freeze({
  en: enMessages,
  ja: jaMessages,
});

/**
 * Builds a catalog without invoking a framework runtime.
 *
 * @param locale - Built-in locale to start from. When omitted, `fallback` is
 *   used instead, which is how a host keeps a previously resolved catalog while
 *   still applying overrides.
 * @param overrides - Partial catalog merged over the base. Absent keys keep the
 *   base string, so a host only needs to list what it wants to change.
 * @param fallback - Base used when `locale` is omitted. @defaultValue {@link enMessages}
 * @returns The merged catalog, frozen. When `overrides` is absent the base
 *   object is returned as-is rather than copied.
 */
export function resolveMessages(
  locale: MejiroLocale | undefined,
  overrides: Partial<MejiroMessages> | undefined,
  fallback: MejiroMessages = enMessages,
): MejiroMessages {
  const base = locale != null ? messageCatalogs[locale] : fallback;
  return overrides ? Object.freeze(mergeDefined(base, overrides)) : base;
}

/**
 * Replaces `{name}` placeholders in a template.
 *
 * Placeholder names match `\w+`. A placeholder with no matching entry in `vars`
 * is left in the output verbatim, braces included, rather than becoming an empty
 * string or throwing — a mistranslated token stays visible instead of silently
 * dropping information. Numbers are stringified with the default locale-less
 * conversion, so a caller wanting grouped digits must pass a formatted string.
 * Substitution is single-pass: braces introduced by a substituted value are not
 * expanded again.
 *
 * @param template - Message string, typically a {@link MejiroMessages} entry.
 * @param vars - Values keyed by placeholder name.
 * @returns The expanded string.
 */
export function formatMessage(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key) =>
    Object.hasOwn(vars, key) ? String(vars[key as keyof typeof vars]) : `{${key}}`,
  );
}
