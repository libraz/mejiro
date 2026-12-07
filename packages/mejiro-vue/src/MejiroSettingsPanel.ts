import type {
  EditableSettings,
  FontChoice,
  KinsokuMode,
  MejiroReaderPreferences,
  PagePadding,
  PageTurnEffect,
  PaperTexture,
} from '@libraz/mejiro';
import { DEFAULT_LINE_SPACING, LETTER_SPACING_MAX_EM } from '@libraz/mejiro';
import type { BookOptions, ChapterLayout, FitPageSizeOptions } from '@libraz/mejiro/book';
import { DEFAULT_BOOK_OPTIONS, DEFAULT_PAGE_PADDING } from '@libraz/mejiro/book';
import { normalizeFontFamily } from '@libraz/mejiro/browser';
import * as Vue from 'vue';
import { defineComponent, getCurrentInstance, h, type PropType, type VNode } from 'vue';
import { formatMessage, type MejiroMessages, useI18n } from './i18n.js';

export type { EditableSettings, FontChoice };

/** The settings the panel edits, read from the book's options with defaults filled in. */
export function editableSettingsOf(options: Readonly<BookOptions>): EditableSettings {
  return {
    fontFamily: options.fontFamily,
    fontSize: options.fontSize,
    lineSpacing: options.lineSpacing ?? DEFAULT_BOOK_OPTIONS.lineSpacing,
    kinsoku: options.kinsoku ?? DEFAULT_BOOK_OPTIONS.kinsoku,
    enableHanging: options.enableHanging ?? DEFAULT_BOOK_OPTIONS.enableHanging,
    letterSpacing: options.letterSpacing ?? DEFAULT_BOOK_OPTIONS.letterSpacing,
    showRuby: options.showRuby ?? DEFAULT_BOOK_OPTIONS.showRuby,
  };
}

/**
 * Margins in effect: the geometry's own values, else those the layout was
 * fitted with (the stylesheet's, read when the page was sized).
 */
export function pagePaddingOf(
  input: FitPageSizeOptions | undefined,
  drawn: ChapterLayout['geometry'] | undefined,
): PagePadding {
  return {
    paddingX: input?.paddingX ?? drawn?.paddingX ?? DEFAULT_PAGE_PADDING.paddingX,
    paddingY: input?.paddingY ?? drawn?.paddingY ?? DEFAULT_PAGE_PADDING.paddingY,
    paddingBottom:
      input?.paddingBottom ??
      (drawn
        ? drawn.pageHeight - drawn.paddingY - drawn.contentHeight
        : DEFAULT_PAGE_PADDING.paddingBottom),
  };
}

const DEFAULT_FONTS: readonly FontChoice[] = [
  { value: 'serif', label: 'System Serif' },
  { value: 'sans-serif', label: 'System Sans' },
];

/**
 * Derives a human-readable label from a CSS `font-family` value — its first
 * family with surrounding quotes stripped (e.g. `'"Noto Serif JP", serif'` →
 * `Noto Serif JP`). Used to label an active font that isn't in the host's
 * `fonts` list.
 */
function fontLabelFromCss(css: string): string {
  const first = css.split(',')[0]?.trim() ?? css;
  return first.replace(/^["']|["']$/g, '') || css;
}

let panelSeq = 0;

/** A per-instance id prefix: Vue's own `useId` where it exists (3.5+), else a counter. */
function usePanelId(): string {
  return typeof Vue.useId === 'function' ? Vue.useId() : `mejiro-settings-${++panelSeq}`;
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const PADDING_MAX = 200;
const AUTO_TURN_CHOICES = [5, 10, 15, 20, 30, 45, 60] as const;
const PADDING_KEYS = [
  ['paddingX', 'settingsMarginX'],
  ['paddingY', 'settingsMarginY'],
  ['paddingBottom', 'settingsMarginBottom'],
] as const;

function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function parseClampedInput(value: string, min: number, max: number, fallback: number): number {
  if (value.trim() === '') return fallback;
  return clampNumber(Number(value), min, max, fallback);
}

/**
 * Reader settings panel: font, size, line spacing, letter spacing, ruby,
 * kinsoku mode and hanging punctuation; with their change listeners, also page
 * turn and auto turn, paper, and margins. Pass `open` to control visibility
 * and use `v-model:settings` to bind the editable options.
 */
export const MejiroSettingsPanel = defineComponent({
  name: 'MejiroSettingsPanel',
  props: {
    /** Whether the panel is currently expanded. */
    open: {
      type: Boolean,
      default: false,
    },
    /**
     * Current type settings: font, size, line spacing, letter spacing, ruby,
     * kinsoku and hanging punctuation.
     */
    settings: {
      type: Object as PropType<EditableSettings>,
      required: true,
    },
    /** Font choices for the family selector. */
    fonts: {
      type: Array as PropType<readonly FontChoice[]>,
      default: () => DEFAULT_FONTS,
    },
    /** Minimum font size. @defaultValue 10 */
    minFontSize: {
      type: Number,
      default: 10,
    },
    /** Maximum font size. @defaultValue 48 */
    maxFontSize: {
      type: Number,
      default: 48,
    },
    /** Appearance preferences shown by the page-turn, auto page turn and paper controls. */
    preferences: {
      type: Object as PropType<MejiroReaderPreferences>,
      default: undefined,
    },
    /** Page margins shown by the margin inputs; a missing value shows as 0. */
    pagePadding: {
      type: Object as PropType<PagePadding>,
      default: undefined,
    },
  },
  emits: {
    /** A control changed; carries the whole next settings value. */
    'update:settings': (_settings: EditableSettings) => true,
    /**
     * A page-turn, auto page turn or paper control changed; carries the whole next
     * preferences. The page-turn (with auto page turn) and paper groups render only
     * with a listener attached. Choosing "off" for auto page turn sets
     * `autoTurnSeconds` to `null`.
     */
    'update:preferences': (_preferences: MejiroReaderPreferences) => true,
    /**
     * A margin input committed; carries the whole next padding clamped to 0–200.
     * The margins group renders only with a listener attached.
     */
    'update:pagePadding': (_padding: PagePadding) => true,
  },
  setup(props, { emit }) {
    const messages = useI18n();
    // Per-instance ids keep label associations valid when two panels share a page.
    const uid = usePanelId();
    function patch(next: Partial<EditableSettings>): void {
      emit('update:settings', { ...props.settings, ...next });
    }

    // A declared emit never reaches `attrs`, so a listener is read off the current vnode.
    const instance = getCurrentInstance();
    function hasListener(key: string): boolean {
      const vnodeProps = instance?.vnode.props as Record<string, unknown> | null | undefined;
      return vnodeProps?.[key] != null;
    }

    function patchPrefs(next: MejiroReaderPreferences): void {
      emit('update:preferences', { ...props.preferences, ...next });
    }
    function resetPref(key: 'paperColor' | 'inkColor'): void {
      const next = { ...props.preferences };
      delete next[key];
      emit('update:preferences', next);
    }

    function renderTurnGroup(m: MejiroMessages, prefs: MejiroReaderPreferences): VNode {
      // A stored interval outside the preset list stays selectable so the select never mismatches.
      const autoTurn = prefs.autoTurnSeconds ?? null;
      const autoTurnChoices: readonly number[] =
        autoTurn === null || AUTO_TURN_CHOICES.some((n) => n === autoTurn)
          ? AUTO_TURN_CHOICES
          : [...AUTO_TURN_CHOICES, autoTurn].sort((a, b) => a - b);
      return h('div', { class: 'mejiro-reader-settings-group' }, [
        h('span', { class: 'mejiro-reader-settings-group-title' }, m.settingsTurnEffect),
        h('div', { class: 'mejiro-reader-control' }, [
          h(
            'select',
            {
              'aria-label': m.settingsTurnEffect,
              value: prefs.turnEffect ?? 'fade',
              onChange: (e: Event) =>
                patchPrefs({
                  turnEffect: (e.target as HTMLSelectElement).value as PageTurnEffect,
                }),
            },
            [
              h('option', { value: 'curl' }, m.turnEffectCurl),
              h('option', { value: 'slide' }, m.turnEffectSlide),
              h('option', { value: 'fade' }, m.turnEffectFade),
              h('option', { value: 'none' }, m.turnEffectNone),
            ],
          ),
        ]),
        h('div', { class: 'mejiro-reader-control' }, [
          h(
            'label',
            { class: 'mejiro-reader-control-label', for: `${uid}-auto-turn` },
            m.settingsAutoTurn,
          ),
          h(
            'select',
            {
              id: `${uid}-auto-turn`,
              value: autoTurn === null ? '' : String(autoTurn),
              onChange: (e: Event) => {
                const value = (e.target as HTMLSelectElement).value;
                patchPrefs({ autoTurnSeconds: value === '' ? null : Number(value) });
              },
            },
            [
              h('option', { value: '' }, m.autoTurnOff),
              ...autoTurnChoices.map((seconds) =>
                h(
                  'option',
                  { key: seconds, value: String(seconds) },
                  formatMessage(m.autoTurnInterval, { seconds }),
                ),
              ),
            ],
          ),
        ]),
      ]);
    }

    function renderPaperGroup(m: MejiroMessages, prefs: MejiroReaderPreferences): VNode {
      const colorControl = (
        key: 'paperColor' | 'inkColor',
        label: string,
        neutral: string,
      ): VNode => {
        const current = prefs[key];
        return h('div', { class: 'mejiro-reader-control' }, [
          h('label', { class: 'mejiro-reader-control-label', for: `${uid}-${key}` }, label),
          h('input', {
            id: `${uid}-${key}`,
            type: 'color',
            value: current && HEX_COLOR.test(current) ? current : neutral,
            onChange: (e: Event) => patchPrefs({ [key]: (e.target as HTMLInputElement).value }),
          }),
          h(
            'button',
            { type: 'button', class: 'mejiro-reader-btn', onClick: () => resetPref(key) },
            m.settingsColorReset,
          ),
        ]);
      };
      return h('div', { class: 'mejiro-reader-settings-group' }, [
        h('span', { class: 'mejiro-reader-settings-group-title' }, m.settingsPaper),
        colorControl('paperColor', m.settingsPaperColor, '#ffffff'),
        colorControl('inkColor', m.settingsInkColor, '#000000'),
        h('div', { class: 'mejiro-reader-control' }, [
          h(
            'label',
            { class: 'mejiro-reader-control-label', for: `${uid}-texture` },
            m.settingsPaperTexture,
          ),
          h(
            'select',
            {
              id: `${uid}-texture`,
              value: prefs.paperTexture ?? 'grain',
              onChange: (e: Event) =>
                patchPrefs({
                  paperTexture: (e.target as HTMLSelectElement).value as PaperTexture,
                }),
            },
            [
              h('option', { value: 'grain' }, m.paperTextureGrain),
              h('option', { value: 'laid' }, m.paperTextureLaid),
              h('option', { value: 'none' }, m.paperTextureNone),
            ],
          ),
        ]),
      ]);
    }

    function renderMarginsGroup(m: MejiroMessages): VNode {
      const padding: PagePadding = {
        paddingX: props.pagePadding?.paddingX ?? 0,
        paddingY: props.pagePadding?.paddingY ?? 0,
        paddingBottom: props.pagePadding?.paddingBottom ?? 0,
      };
      return h('div', { class: 'mejiro-reader-settings-group' }, [
        h('span', { class: 'mejiro-reader-settings-group-title' }, m.settingsMargins),
        ...PADDING_KEYS.map(([key, labelKey]) =>
          h('div', { class: 'mejiro-reader-control', key }, [
            h('label', { class: 'mejiro-reader-control-label', for: `${uid}-${key}` }, m[labelKey]),
            h('input', {
              id: `${uid}-${key}`,
              type: 'number',
              value: padding[key],
              min: 0,
              max: PADDING_MAX,
              step: 2,
              onChange: (e: Event) => {
                const input = e.target as HTMLInputElement;
                if (input.value.trim() === '' || !Number.isFinite(Number(input.value))) {
                  input.value = String(padding[key]);
                  return;
                }
                const value = clampNumber(Number(input.value), 0, PADDING_MAX, padding[key]);
                input.value = String(value);
                emit('update:pagePadding', { ...padding, [key]: value });
              },
            }),
          ]),
        ),
      ]);
    }

    return () => {
      const s = props.settings;
      const m = messages.value;
      // Show the active font even when the host's `fonts` list doesn't include
      // it, so the selector never renders blank (e.g. an embed that sets a
      // custom family but passes no matching choice).
      const current = normalizeFontFamily(s.fontFamily);
      const fontOptions = props.fonts.some((f) => f.value === current)
        ? props.fonts
        : [{ value: current, label: fontLabelFromCss(current) }, ...props.fonts];
      const prefs = props.preferences ?? {};
      const groups: VNode[] = [];
      if (hasListener('onUpdate:preferences')) {
        groups.push(renderTurnGroup(m, prefs), renderPaperGroup(m, prefs));
      }
      if (hasListener('onUpdate:pagePadding')) groups.push(renderMarginsGroup(m));
      return h(
        'div',
        { class: ['mejiro-reader-settings-panel', { 'is-open': props.open }] },
        h(
          'div',
          { class: 'mejiro-reader-settings-inner' },
          h('div', { class: 'mejiro-reader-settings-content' }, [
            h('div', { class: 'mejiro-reader-settings-group' }, [
              h('span', { class: 'mejiro-reader-settings-group-title' }, m.settingsFont),
              h('div', { class: 'mejiro-reader-control' }, [
                h(
                  'select',
                  {
                    'aria-label': m.settingsFont,
                    value: normalizeFontFamily(s.fontFamily),
                    onChange: (e: Event) =>
                      patch({ fontFamily: (e.target as HTMLSelectElement).value }),
                  },
                  fontOptions.map((f) => h('option', { key: f.value, value: f.value }, f.label)),
                ),
              ]),
              h('div', { class: 'mejiro-reader-control' }, [
                h(
                  'label',
                  { class: 'mejiro-reader-control-label', for: `${uid}-font-size` },
                  m.settingsSize,
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'mejiro-reader-btn mejiro-reader-btn--icon',
                    'aria-label': m.settingsSizeDown,
                    onClick: () =>
                      patch({
                        fontSize: clampNumber(
                          s.fontSize - 1,
                          props.minFontSize,
                          props.maxFontSize,
                          props.minFontSize,
                        ),
                      }),
                  },
                  'A−',
                ),
                h('input', {
                  id: `${uid}-font-size`,
                  type: 'number',
                  value: s.fontSize,
                  min: props.minFontSize,
                  max: props.maxFontSize,
                  onChange: (e: Event) => {
                    const input = e.target as HTMLInputElement;
                    const fontSize = parseClampedInput(
                      input.value,
                      props.minFontSize,
                      props.maxFontSize,
                      s.fontSize,
                    );
                    // Show the committed value even when clamping leaves the setting unchanged.
                    input.value = String(fontSize);
                    patch({ fontSize });
                  },
                }),
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'mejiro-reader-btn mejiro-reader-btn--icon',
                    'aria-label': m.settingsSizeUp,
                    onClick: () =>
                      patch({
                        fontSize: clampNumber(
                          s.fontSize + 1,
                          props.minFontSize,
                          props.maxFontSize,
                          props.minFontSize,
                        ),
                      }),
                  },
                  'A+',
                ),
              ]),
            ]),
            h('div', { class: 'mejiro-reader-settings-group' }, [
              h('span', { class: 'mejiro-reader-settings-group-title' }, m.settingsLayout),
              h('div', { class: 'mejiro-reader-control' }, [
                h(
                  'label',
                  { class: 'mejiro-reader-control-label', for: `${uid}-kinsoku` },
                  m.settingsKinsoku,
                ),
                h(
                  'select',
                  {
                    id: `${uid}-kinsoku`,
                    value: s.kinsoku ?? 'strict',
                    onChange: (e: Event) =>
                      patch({
                        kinsoku: (e.target as HTMLSelectElement).value as KinsokuMode,
                      }),
                  },
                  [
                    h('option', { value: 'strict' }, m.settingsStrict),
                    h('option', { value: 'loose' }, m.settingsLoose),
                  ],
                ),
              ]),
              h('div', { class: 'mejiro-reader-control' }, [
                h(
                  'label',
                  { class: 'mejiro-reader-control-label', for: `${uid}-hanging` },
                  m.settingsHanging,
                ),
                h(
                  'select',
                  {
                    id: `${uid}-hanging`,
                    value: String(s.enableHanging ?? true),
                    onChange: (e: Event) =>
                      patch({
                        enableHanging: (e.target as HTMLSelectElement).value === 'true',
                      }),
                  },
                  [
                    h('option', { value: 'true' }, m.toggleOn),
                    h('option', { value: 'false' }, m.toggleOff),
                  ],
                ),
              ]),
              h('div', { class: 'mejiro-reader-control' }, [
                h(
                  'label',
                  { class: 'mejiro-reader-control-label', for: `${uid}-line-spacing` },
                  m.settingsLineSpacing,
                ),
                h('input', {
                  id: `${uid}-line-spacing`,
                  class: 'mejiro-reader-control--wide',
                  type: 'number',
                  value: s.lineSpacing ?? DEFAULT_LINE_SPACING,
                  min: 1.0,
                  max: 3.0,
                  step: 0.1,
                  onChange: (e: Event) => {
                    const input = e.target as HTMLInputElement;
                    const lineSpacing = parseClampedInput(
                      input.value,
                      1,
                      3,
                      s.lineSpacing ?? DEFAULT_LINE_SPACING,
                    );
                    input.value = String(lineSpacing);
                    patch({ lineSpacing });
                  },
                }),
              ]),
              h('div', { class: 'mejiro-reader-control' }, [
                h(
                  'label',
                  { class: 'mejiro-reader-control-label', for: `${uid}-letter-spacing` },
                  m.settingsLetterSpacing,
                ),
                h('input', {
                  id: `${uid}-letter-spacing`,
                  class: 'mejiro-reader-control--wide',
                  type: 'number',
                  value: s.letterSpacing ?? 0,
                  min: 0,
                  max: LETTER_SPACING_MAX_EM,
                  step: 0.02,
                  onChange: (e: Event) => {
                    const input = e.target as HTMLInputElement;
                    const letterSpacing = parseClampedInput(
                      input.value,
                      0,
                      LETTER_SPACING_MAX_EM,
                      s.letterSpacing ?? 0,
                    );
                    input.value = String(letterSpacing);
                    patch({ letterSpacing });
                  },
                }),
              ]),
              h('div', { class: 'mejiro-reader-control' }, [
                h(
                  'label',
                  { class: 'mejiro-reader-control-label', for: `${uid}-ruby` },
                  m.settingsRuby,
                ),
                h(
                  'select',
                  {
                    id: `${uid}-ruby`,
                    value: String(s.showRuby ?? true),
                    onChange: (e: Event) =>
                      patch({ showRuby: (e.target as HTMLSelectElement).value === 'true' }),
                  },
                  [
                    h('option', { value: 'true' }, m.toggleOn),
                    h('option', { value: 'false' }, m.toggleOff),
                  ],
                ),
              ]),
            ]),
            ...groups,
          ]),
        ),
      );
    };
  },
});

/** Props accepted by {@link MejiroSettingsPanel}. */
export type MejiroSettingsPanelProps = InstanceType<typeof MejiroSettingsPanel>['$props'];
