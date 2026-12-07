<script setup lang="ts">
import {
  formatDialogueLineBreaks,
  type ManuscriptChapter,
  type MejiroReaderPreferences,
  normalizeText,
  type PageTurnEffect,
} from '@libraz/mejiro';
import { DEFAULT_HEADING_STYLES } from '@libraz/mejiro/book';
import type { InlineAnnotation } from '@libraz/mejiro/browser';
import type { EditableEpubChapter, EditableParagraphBlock } from '@libraz/mejiro/epub';
import type { MejiroPageFurniture } from '@libraz/mejiro/render';
import type { MejiroChapterNavMode, MejiroSpreadMode, PageNumberDisplay } from '@libraz/mejiro-vue';
import {
  MejiroNotationHighlighter,
  MejiroReader,
  useAnnotations,
  useBookmarks,
  useEditableEpub,
  useEpub,
  useEpubProject,
  useManuscriptDraft,
} from '@libraz/mejiro-vue';
import { computed, onMounted, ref, watch } from 'vue';

const FONTS = [
  { value: "'Shippori Mincho', serif", label: 'Shippori Mincho' },
  { value: "'Noto Serif JP', serif", label: 'Noto Serif JP' },
  { value: "'Zen Kaku Gothic New', sans-serif", label: 'Zen Kaku Gothic New' },
  { value: 'serif', label: 'System Serif' },
];

const options = {
  fontFamily: FONTS[0].value,
  fontSize: 16,
  lineSpacing: 1.9,
  headingStyles: DEFAULT_HEADING_STYLES,
};

type DemoMode = 'viewer' | 'create' | 'edit' | 'custom';
const demoModes: DemoMode[] = ['viewer', 'create', 'edit', 'custom'];
const mode = ref<DemoMode>('viewer');

const customDraft = useManuscriptDraft({
  initialChapters: [
    {
      id: 'custom-1',
      title: '第一話',
      body:
        '｜縦書き《たてがき》は、漢字とかな、そして《《圏点》》までを一行に同居させたい体裁です。\n\n' +
        '〔20〕世紀の小説投稿サイトでは、原稿はテキストで貼り、組版は読み手側に委ねるのが普通でした。\n\n' +
        'いまや *em* も **strong** も [リンク](https://example.com) も、原稿の段階で見えるべきです。',
    },
    { id: 'custom-2', title: '第二話', body: '次の章の本文をここに書きます。' },
  ],
});
const customChapters = customDraft.chapters;
const customSelected = customDraft.selectedChapterIndex;
const customManuscript = computed(() =>
  customChapters.value.map((chapter) => ({
    id: chapter.id,
    title: chapter.title,
    body: chapter.body,
  })),
);
const customCurrentBody = computed(() => customChapters.value[customSelected.value]?.body ?? '');
const customCurrentTitle = computed(() => customChapters.value[customSelected.value]?.title ?? '');

/** A phone-sized viewport at load starts the viewer as a single-page, immersive pocket reader. */
const COMPACT_AT_LOAD = window.matchMedia('(max-width: 599px)').matches;

// The header is drawn only when the reader gets a `title`; `title` here toggles passing one.
const READER_TITLE = 'mejiro';
const showTitle = ref(true);
const showSettings = ref(true);
const showImageOverlayButton = ref(true);
const showStats = ref(true);
const enableKeyboard = ref(true);
const showPageIndicator = ref(true);
const immersive = ref(COMPACT_AT_LOAD);
const showPageSlider = ref(COMPACT_AT_LOAD);
const showPageFurniture = ref(COMPACT_AT_LOAD);
const enableChapterAdvance = ref(true);
const showBookmarks = ref(true);
const showSearch = ref(true);
const showAnnotationList = ref(true);
const enableSelection = ref(true);
const showReadAloud = ref(true);
const spreadMode = ref<MejiroSpreadMode>(COMPACT_AT_LOAD ? 'single' : 'double');
const spreadModes: MejiroSpreadMode[] = ['double', 'single', 'auto'];
const preferences = ref<MejiroReaderPreferences>({
  turnEffect: COMPACT_AT_LOAD ? 'curl' : 'fade',
});
const turnEffects: PageTurnEffect[] = ['curl', 'slide', 'fade', 'none'];

/** Header and footer items drawn on each page while the `pageFurniture` toggle is on. */
const PAGE_FURNITURE: MejiroPageFurniture = {
  header: { left: ['chapterTitle'], right: ['bookTitle'] },
  footer: { left: ['remainingPageCount'], right: ['pageNumber', 'percent'] },
};
const pageNumbers = ref<PageNumberDisplay>('both');
const pageNumberModes: PageNumberDisplay[] = ['both', 'right', 'left', 'none'];
const chapterNavMode = ref<MejiroChapterNavMode>('panel');
const chapterNavModes: MejiroChapterNavMode[] = ['select', 'panel', 'both', 'none'];

const chromeOptions = [
  { key: 'title', model: showTitle },
  { key: 'showSettings', model: showSettings },
  { key: 'showImageOverlayButton', model: showImageOverlayButton },
  { key: 'showStats', model: showStats },
  { key: 'enableKeyboard', model: enableKeyboard },
  { key: 'showPageIndicator', model: showPageIndicator },
  { key: 'immersive', model: immersive },
  { key: 'showPageSlider', model: showPageSlider },
  { key: 'pageFurniture', model: showPageFurniture },
  { key: 'enableChapterAdvance', model: enableChapterAdvance },
  { key: 'showBookmarks', model: showBookmarks },
  { key: 'showSearch', model: showSearch },
  { key: 'showAnnotationList', model: showAnnotationList },
  { key: 'enableSelection', model: enableSelection },
  { key: 'showReadAloud', model: showReadAloud },
];

const headerDependentOptions = ['showSettings', 'showImageOverlayButton', 'showStats'];
const effectiveChapterNavMode = computed<MejiroChapterNavMode>(() => {
  if (!showTitle.value && chapterNavMode.value === 'select') return 'none';
  if (!showTitle.value && chapterNavMode.value === 'both') return 'panel';
  return chapterNavMode.value;
});
const modeDisabled = (nextMode: MejiroChapterNavMode) =>
  !showTitle.value && (nextMode === 'select' || nextMode === 'both');

const defaultBody = `これは｜漢字《かんじ》のルビ例です。

小説投稿サイトから貼り付けた原稿を章に分け、EPUBとして整理します。`;

function defaultChapter(index = 0): ManuscriptChapter {
  return {
    id: `chapter-${Date.now()}-${index}`,
    title: index === 0 ? '第一話' : `第${index + 1}話`,
    body: index === 0 ? defaultBody : '',
  };
}

const project = useEpubProject({
  initialMetadata: { title: '新しい作品', creators: [{ name: '作者名' }] },
  initialChapters: [defaultChapter()],
});
const projectMetadata = project.metadata;
const projectChapters = project.chapters;
const projectSelectedChapter = project.selectedChapterIndex;
const projectCurrentChapter = project.currentChapter;
const projectPreviewError = project.previewError;
const projectPreviewing = project.previewing;

// Parse the sample EPUB once so switching back to the viewer tab does not
// re-trigger fetch+parse — passing `:epub="..."` skips the work that
// `epub-url` would re-run on every remount.
const sample = useEpub({ url: '/neko.epub' });
const sampleEpub = sample.epub;
// Storage-backed bookmarks and highlights of the sample book.
const bookmarks = useBookmarks({ key: 'mejiro-vue-demo:neko:bookmarks' });
const savedBookmarks = bookmarks.bookmarks;
const highlights = useAnnotations({ key: 'mejiro-vue-demo:neko:annotations' });
const savedHighlights = highlights.annotations;
const editable = useEditableEpub();
const editableEditor = editable.editor;
const editableLoading = editable.loading;
const editableError = editable.error;
const editableSelection = editable.selection;
const editText = ref('');
const rubyStart = ref(0);
const rubyEnd = ref(0);
const rubyText = ref('');
const imageInput = ref<HTMLInputElement | null>(null);
const editTextarea = ref<HTMLTextAreaElement | null>(null);
const paragraphFilter = ref('');
const editBook = editable.epub;
const editChapter = computed(
  () => editBook.value?.chapters[editableSelection.value.chapterIndex] ?? null,
);
const editParagraph = editable.selectedParagraph;
const selectedEditChapter = computed(() => editableSelection.value.chapterIndex);
const editParagraphs = computed(() => paragraphBlocks(editChapter.value));
const filteredParagraphs = computed(() => {
  const query = normalizeText(paragraphFilter.value.trim()).toLowerCase();
  return editParagraphs.value
    .map((paragraph, paragraphIndex) => ({ paragraph, paragraphIndex }))
    .filter(
      ({ paragraph }) => !query || normalizeText(paragraph.text).toLowerCase().includes(query),
    );
});
const previewBook = computed(() =>
  mode.value === 'create'
    ? project.previewEpub.value
    : mode.value === 'edit'
      ? editable.previewEpub.value
      : null,
);
const previewChapter = computed(() =>
  mode.value === 'create'
    ? Math.min(
        projectSelectedChapter.value,
        Math.max(0, (previewBook.value?.chapters.length ?? 1) - 1),
      )
    : mode.value === 'edit'
      ? selectedEditChapter.value
      : undefined,
);

watch(editParagraph, (paragraph) => {
  editText.value = paragraph?.text ?? '';
  rubyStart.value = 0;
  rubyEnd.value = 0;
  rubyText.value = '';
});

onMounted(() => {
  void editable.loadUrl('/neko.epub');
});

const exportError = ref<string | null>(null);

function exportAndDownload(
  run: () => Promise<Uint8Array<ArrayBuffer> | null>,
  title: string,
): void {
  exportError.value = null;
  run()
    .then((buffer) => buffer && downloadEpub(buffer, title))
    .catch((err: unknown) => {
      exportError.value = err instanceof Error ? err.message : String(err);
    });
}

function downloadEpub(buffer: Uint8Array<ArrayBuffer>, title: string): void {
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/epub+zip' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${title || 'book'}.epub`;
  a.hidden = true;
  document.body.append(a);
  try {
    a.click();
  } finally {
    a.remove();
    // Revoked on the next task, once the browser has started consuming the URL.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function updateEditText(nextText: string): void {
  editText.value = nextText;
  editable.updateParagraph({ text: nextText });
}

function codePointIndexAtOffset(text: string, offset: number): number {
  return [...text.slice(0, offset)].length;
}

function syncRubySelection(el: HTMLTextAreaElement): void {
  const start = codePointIndexAtOffset(el.value, el.selectionStart);
  const end = codePointIndexAtOffset(el.value, el.selectionEnd);
  rubyStart.value = Math.min(start, end);
  rubyEnd.value = Math.max(start, end);
}

function applyRuby(): void {
  if (!(editParagraph.value && rubyText.value.trim())) return;
  const len = [...editText.value].length;
  const start = Math.max(0, Math.min(rubyStart.value, len));
  const end = Math.max(start, Math.min(rubyEnd.value, len));
  if (end <= start) return;
  const nextInline: InlineAnnotation[] = [
    ...editParagraph.value.inlineAnnotations.filter(
      (ann) => ann.type !== 'ruby' || ann.endIndex <= start || ann.startIndex >= end,
    ),
    {
      type: 'ruby' as const,
      startIndex: start,
      endIndex: end,
      rubyText: rubyText.value.trim(),
      rubyType: end - start === 1 ? ('mono' as const) : ('group' as const),
    },
  ].sort((a, b) => a.startIndex - b.startIndex);
  editable.updateParagraph({ text: editText.value, inlineAnnotations: nextInline });
  rubyText.value = '';
}

function adjustDialogueLineBreaks(): void {
  updateEditText(formatDialogueLineBreaks(editText.value));
}

function setEditSelection(chapterIndex: number, blockId: string | null): void {
  editable.setSelection({ chapterIndex, blockId });
}

function selectEditChapter(chapterIndex: number): void {
  const firstParagraph = paragraphBlocks(editBook.value?.chapters[chapterIndex] ?? null)[0];
  setEditSelection(chapterIndex, firstParagraph?.id ?? null);
}

function onImagePick(event: Event): void {
  const target = event.target as HTMLInputElement;
  const file = target.files?.[0];
  // Cleared so picking the same file again still fires `change`.
  target.value = '';
  if (file) void addImage(file);
}

async function addImage(file: File): Promise<void> {
  if (!editChapter.value) return;
  editable.addImage({
    filename: file.name,
    mediaType: file.type || 'application/octet-stream',
    data: new Uint8Array(await file.arrayBuffer()),
    alt: file.name,
    afterBlockId: editableSelection.value.blockId ?? undefined,
  });
}

function paragraphBlocks(chapter: EditableEpubChapter | null): EditableParagraphBlock[] {
  if (!chapter) return [];
  return chapter.blocks.filter(
    (block): block is EditableParagraphBlock => block.kind === 'paragraph',
  );
}

function setPreviewChapter(nextChapter: number): void {
  if (mode.value === 'create') {
    project.setSelectedChapterIndex(nextChapter);
    return;
  }
  if (mode.value === 'edit') {
    selectEditChapter(nextChapter);
  }
}
</script>

<template>
  <div class="demo-shell">
    <main class="demo-preview">
      <MejiroReader
        v-if="mode === 'viewer'"
        key="viewer"
        :options="options"
        :fonts="FONTS"
        :epub="sampleEpub"
        :title="showTitle ? READER_TITLE : undefined"
        subtitle="Vue Viewer"
        :chapter-nav-mode="effectiveChapterNavMode"
        :show-settings="showTitle && showSettings"
        :show-image-overlay-button="showTitle && showImageOverlayButton"
        :show-stats="showTitle && showStats"
        :enable-keyboard="enableKeyboard"
        :show-page-indicator="showPageIndicator"
        :page-numbers="pageNumbers"
        :spread-mode="spreadMode"
        :immersive="immersive"
        v-model:preferences="preferences"
        :page-furniture="showPageFurniture ? PAGE_FURNITURE : undefined"
        :show-page-slider="showPageSlider"
        :enable-chapter-advance="enableChapterAdvance"
        :show-bookmarks="showBookmarks"
        :bookmarks="savedBookmarks"
        :show-search="showSearch"
        :show-annotation-list="showAnnotationList"
        :enable-selection="enableSelection"
        :show-read-aloud="showReadAloud"
        :annotations="savedHighlights"
        @bookmark-add="bookmarks.add"
        @bookmark-remove="bookmarks.remove"
        @annotation-add="highlights.add"
        @annotation-update="highlights.update"
        @annotation-remove="highlights.remove"
      />
      <MejiroReader
        v-else-if="mode === 'custom'"
        key="custom"
        :options="options"
        :fonts="FONTS"
        :title="READER_TITLE"
        subtitle="Custom Editor Preview"
        chapter-nav-mode="panel"
        :manuscript="customManuscript"
        :chapter-index="customSelected"
        :enable-surface-tap="false"
        @update:chapter-index="customDraft.setSelectedChapterIndex"
      />
      <MejiroReader
        v-else-if="previewBook"
        :key="mode"
        :options="options"
        :fonts="FONTS"
        :epub="previewBook"
        :chapter-index="previewChapter"
        :title="READER_TITLE"
        :subtitle="mode === 'create' ? 'Create Preview' : 'Edit Preview'"
        chapter-nav-mode="panel"
        :enable-surface-tap="false"
        @update:chapter-index="setPreviewChapter"
      />
      <div v-else class="demo-empty">Loading preview...</div>
    </main>

    <aside class="demo-options" aria-label="Demo options">
      <div class="demo-tabs" role="tablist" aria-label="Demo modes">
        <button
          v-for="tab in demoModes"
          :key="tab"
          type="button"
          :class="{ 'is-active': mode === tab }"
          @click="mode = tab"
        >
          {{ tab }}
        </button>
      </div>

      <div v-if="mode === 'viewer' && sample.error.value" class="demo-error">
        {{ sample.error.value.message }}
      </div>
      <div v-if="(mode === 'create' || mode === 'edit') && exportError" class="demo-error">
        {{ exportError }}
      </div>

      <template v-if="mode === 'viewer'">
        <div class="demo-options-head">
          <span>Reader props</span>
          <strong>Built-in chrome</strong>
        </div>
        <div class="demo-toggle-grid">
          <label
            v-for="option in chromeOptions"
            :key="option.key"
            class="demo-toggle"
            :class="{ 'is-disabled': headerDependentOptions.includes(option.key) && !showTitle }"
          >
            <input
              v-model="option.model.value"
              type="checkbox"
              :disabled="headerDependentOptions.includes(option.key) && !showTitle"
            />
            <span>{{ option.key }}</span>
          </label>
        </div>
        <div class="demo-option-group">
          <span class="demo-option-label">spreadMode</span>
          <div class="demo-segments">
            <button
              v-for="value in spreadModes"
              :key="value"
              type="button"
              :class="{ 'is-active': spreadMode === value }"
              @click="spreadMode = value"
            >
              {{ value }}
            </button>
          </div>
        </div>
        <div class="demo-option-group">
          <span class="demo-option-label">turnEffect</span>
          <div class="demo-segments">
            <button
              v-for="effect in turnEffects"
              :key="effect"
              type="button"
              :class="{ 'is-active': (preferences.turnEffect ?? 'fade') === effect }"
              @click="preferences = { ...preferences, turnEffect: effect }"
            >
              {{ effect }}
            </button>
          </div>
        </div>
        <div class="demo-option-group">
          <span class="demo-option-label">pageNumbers</span>
          <div class="demo-segments">
            <button
              v-for="value in pageNumberModes"
              :key="value"
              type="button"
              :class="{ 'is-active': pageNumbers === value }"
              @click="pageNumbers = value"
            >
              {{ value }}
            </button>
          </div>
        </div>
        <div class="demo-option-group">
          <span class="demo-option-label">chapterNavMode</span>
          <div class="demo-segments">
            <button
              v-for="navMode in chapterNavModes"
              :key="navMode"
              type="button"
              :class="{ 'is-active': chapterNavMode === navMode }"
              :disabled="modeDisabled(navMode)"
              @click="chapterNavMode = navMode"
            >
              {{ navMode }}
            </button>
          </div>
        </div>
        <pre>&lt;!-- preferences: {{ JSON.stringify(preferences) }} --&gt;
&lt;MejiroReader
  :title="{{ showTitle ? `'${READER_TITLE}'` : 'undefined' }}"
  chapter-nav-mode="{{ effectiveChapterNavMode }}"
  :show-settings="{{ showTitle && showSettings }}"
  :show-image-overlay-button="{{ showTitle && showImageOverlayButton }}"
  :show-stats="{{ showTitle && showStats }}"
  :enable-keyboard="{{ enableKeyboard }}"
  :show-page-indicator="{{ showPageIndicator }}"
  page-numbers="{{ pageNumbers }}"
  spread-mode="{{ spreadMode }}"
  :immersive="{{ immersive }}"
  v-model:preferences="preferences"
  :page-furniture='{{ showPageFurniture ? JSON.stringify(PAGE_FURNITURE) : 'undefined' }}'
  :show-page-slider="{{ showPageSlider }}"
  :enable-chapter-advance="{{ enableChapterAdvance }}"
  :show-bookmarks="{{ showBookmarks }}"
  :bookmarks="bookmarks.bookmarks"
  :show-search="{{ showSearch }}"
  :show-annotation-list="{{ showAnnotationList }}"
  :enable-selection="{{ enableSelection }}"
  :show-read-aloud="{{ showReadAloud }}"
  :annotations="highlights.annotations"
  @bookmark-add="bookmarks.add"
  @bookmark-remove="bookmarks.remove"
  @annotation-add="highlights.add"
  @annotation-update="highlights.update"
  @annotation-remove="highlights.remove"
/&gt;</pre>
      </template>

      <template v-if="mode === 'create'">
        <div class="demo-options-head">
          <span>New EPUB</span>
          <strong>Manuscript workspace</strong>
        </div>
        <div class="demo-form">
          <label>
            <span>Title</span>
            <input
              :value="projectMetadata.title"
              @input="project.updateMetadata({ title: ($event.target as HTMLInputElement).value })"
            />
          </label>
          <label>
            <span>Author</span>
            <input
              :value="projectMetadata.creators?.[0]?.name ?? ''"
              @input="project.updateMetadata({ creators: [{ name: ($event.target as HTMLInputElement).value }] })"
            />
          </label>
        </div>
        <div class="mejiro-editor-section">
          <div class="demo-section-title">
            <span class="demo-option-label">Chapters</span>
            <small>{{ projectChapters.length }} items</small>
          </div>
          <div class="mejiro-editor-paragraphs demo-list">
            <button
              v-for="(chapter, index) in projectChapters"
              :key="chapter.id ?? index"
              type="button"
              :class="{ 'is-active': projectSelectedChapter === index }"
              @click="project.setSelectedChapterIndex(index)"
            >
              <span>Chapter {{ index + 1 }}</span>
              <strong>{{ chapter.title || 'Untitled' }}</strong>
            </button>
          </div>
          <div class="demo-action-row">
            <button type="button" @click="project.addChapter()">Add chapter</button>
            <button type="button" @click="project.removeChapter(projectSelectedChapter)">Remove</button>
          </div>
        </div>
        <div v-if="projectCurrentChapter" class="demo-form">
          <label>
            <span>Chapter title</span>
            <input
              :value="projectCurrentChapter.title"
              @input="
                project.updateChapter(projectSelectedChapter, {
                  title: ($event.target as HTMLInputElement).value,
                })
              "
            />
          </label>
          <label>
            <span>Draft</span>
            <textarea
              class="demo-manuscript"
              :value="projectCurrentChapter.body"
              @input="
                project.updateChapter(projectSelectedChapter, {
                  body: ($event.target as HTMLTextAreaElement).value,
                })
              "
            />
          </label>
        </div>
        <div v-if="projectPreviewError" class="demo-error">
          {{ projectPreviewError.message }}
        </div>
        <button
          type="button"
          class="mejiro-editor-export"
          @click="exportAndDownload(() => project.exportEpub(), projectMetadata.title)"
        >
          Export EPUB{{ projectPreviewing ? ' (previewing)' : '' }}
        </button>
      </template>

      <template v-if="mode === 'edit'">
        <div class="demo-options-head">
          <span>Existing EPUB</span>
          <strong>{{ editableEditor?.title ?? 'Loading sample' }}</strong>
          <small v-if="editableEditor?.author">{{ editableEditor.author }}</small>
        </div>
        <template v-if="editBook">
          <div class="mejiro-editor-section">
            <div class="demo-section-title">
              <span class="demo-option-label">Chapter</span>
              <small>{{ editParagraphs.length }} paragraphs</small>
            </div>
            <select
              class="demo-select"
              :value="selectedEditChapter"
              @change="selectEditChapter(Number(($event.target as HTMLSelectElement).value))"
            >
              <option
                v-for="(chapter, chapterIndex) in editBook.chapters"
                :key="chapter.href"
                :value="chapterIndex"
              >
                {{ chapter.title ?? `Chapter ${chapterIndex + 1}` }}
              </option>
            </select>
            <input v-model="paragraphFilter" class="demo-search" placeholder="Filter paragraphs" />
            <div class="mejiro-editor-paragraphs demo-list demo-list-compact">
              <button
                v-for="{ paragraph, paragraphIndex } in filteredParagraphs"
                :key="paragraph.id"
                type="button"
                :class="{ 'is-active': editableSelection.blockId === paragraph.id }"
                @click="setEditSelection(selectedEditChapter, paragraph.id)"
              >
                <span>Paragraph {{ paragraphIndex + 1 }}</span>
                <strong>{{ paragraph.text.slice(0, 56) }}</strong>
              </button>
            </div>
          </div>
          <div class="demo-form">
            <label>
              <span>Proofread</span>
              <textarea
                ref="editTextarea"
                :value="editText"
                @input="updateEditText(($event.target as HTMLTextAreaElement).value)"
                @select="syncRubySelection($event.target as HTMLTextAreaElement)"
              />
            </label>
            <div class="demo-sync-note">Preview updates automatically.</div>
            <button type="button" class="mejiro-editor-primary" @click="adjustDialogueLineBreaks">
              Adjust dialogue line breaks
            </button>
          </div>
          <div class="mejiro-editor-section">
            <span class="demo-option-label">Furigana</span>
            <div class="demo-ruby-target">
              {{
                rubyEnd > rubyStart
                  ? [...editText].slice(rubyStart, rubyEnd).join('')
                  : 'Select text in the proofread field'
              }}
            </div>
            <input v-model="rubyText" placeholder="よみがな" />
            <button type="button" class="mejiro-editor-primary" @click="applyRuby">
              Add furigana to selection
            </button>
          </div>
          <div class="mejiro-editor-section">
            <span class="demo-option-label">Images</span>
            <button type="button" @click="imageInput?.click()">Insert image after paragraph</button>
            <input
              ref="imageInput"
              type="file"
              accept="image/*"
              hidden
              @change="onImagePick"
            />
          </div>
          <button
            type="button"
            class="mejiro-editor-export"
            @click="
              exportAndDownload(() => editable.exportEpub(), editableEditor?.title || 'edited')
            "
          >
            Export EPUB
          </button>
        </template>
        <div v-if="editableLoading" class="demo-empty">Loading editor...</div>
        <div v-if="editableError" class="demo-error">{{ editableError.message }}</div>
      </template>

      <template v-if="mode === 'custom'">
        <div class="demo-options-head">
          <span>Fully custom editor</span>
          <strong>
            useManuscriptDraft + MejiroReader (manuscript source) + MejiroNotationHighlighter
          </strong>
          <small>
            Skips the EPUB round-trip entirely — the Reader on the left is driven straight from
            the chapter array on the right.
          </small>
        </div>
        <div class="mejiro-editor-section">
          <span class="demo-option-label">Chapters</span>
          <div class="mejiro-editor-paragraphs demo-list demo-list-compact">
            <button
              v-for="(chapter, index) in customChapters"
              :key="chapter.id ?? index"
              type="button"
              :class="{ 'is-active': customSelected === index }"
              @click="customDraft.setSelectedChapterIndex(index)"
            >
              <span>{{ `#${index + 1}` }}</span>
              <strong>{{ chapter.title || 'Untitled' }}</strong>
            </button>
          </div>
          <div class="demo-button-row">
            <button
              type="button"
              @click="customDraft.addChapter({ title: `第${customChapters.length + 1}話` })"
            >
              Add chapter
            </button>
            <button type="button" @click="customDraft.removeChapter(customSelected)">
              Remove
            </button>
          </div>
        </div>
        <div class="mejiro-editor-section">
          <span class="demo-option-label">Chapter title</span>
          <input
            class="demo-search"
            :value="customCurrentTitle"
            @input="
              customDraft.updateChapter(customSelected, {
                title: ($event.target as HTMLInputElement).value,
              })
            "
          />
          <span class="demo-option-label">Body (with notation highlight)</span>
          <MejiroNotationHighlighter
            :value="customCurrentBody"
            dialect="mejiro"
            @update:value="(next: string) => customDraft.updateChapter(customSelected, { body: next })"
          />
        </div>
      </template>
    </aside>
  </div>
</template>
