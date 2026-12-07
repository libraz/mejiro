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
import {
  type ComponentPropsWithoutRef,
  forwardRef,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { formatMessage, useI18n } from './i18n.js';

export type { EditableSettings, FontChoice };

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

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const PADDING_MAX = 200;
const AUTO_TURN_CHOICES = [5, 10, 15, 20, 30, 45, 60] as const;
export const PADDING_KEYS = [
  ['paddingX', 'settingsMarginX'],
  ['paddingY', 'settingsMarginY'],
  ['paddingBottom', 'settingsMarginBottom'],
] as const;

/** The settings the panel edits, read from the options the book runs with. */
export function editableSettingsOf(options: BookOptions): EditableSettings {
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

/** The margins the panel shows: those given, else as the layout drew them, else the defaults. */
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

/** The margins of `next` that differ from `current`. */
export function paddingPatch(next: PagePadding, current: PagePadding): Partial<PagePadding> {
  const patch: Partial<PagePadding> = {};
  for (const [key] of PADDING_KEYS) {
    if (next[key] !== current[key]) patch[key] = next[key];
  }
  return patch;
}

function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

function parseClampedInput(value: string, min: number, max: number, fallback: number): number {
  if (value.trim() === '') return fallback;
  return clampNumber(Number(value), min, max, fallback);
}

interface CommittedNumberInputProps {
  id: string;
  className?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Commit nothing for an empty or non-finite entry, restoring the shown value. */
  skipInvalid?: boolean;
  onCommit: (value: number) => void;
}

/**
 * Number field that edits a local draft and clamps / commits it on the native
 * `change` event (blur, Enter, spinner) — the same moment the Vue panel
 * commits — so a multi-digit value is never clamped mid-entry.
 */
function CommittedNumberInput({
  id,
  className,
  value,
  min,
  max,
  step,
  skipInvalid,
  onCommit,
}: CommittedNumberInputProps): ReactNode {
  const [draft, setDraft] = useState(String(value));
  const [input, setInput] = useState<HTMLInputElement | null>(null);
  const latest = useRef({ value, min, max, skipInvalid, onCommit });
  latest.current = { value, min, max, skipInvalid, onCommit };

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  useEffect(() => {
    if (!input) return;
    const commit = (): void => {
      const {
        value: current,
        min: lo,
        max: hi,
        skipInvalid: skip,
        onCommit: emit,
      } = latest.current;
      if (skip && (input.value.trim() === '' || !Number.isFinite(Number(input.value)))) {
        setDraft(String(current));
        return;
      }
      const next = parseClampedInput(input.value, lo, hi, current);
      setDraft(String(next));
      emit(next);
    };
    input.addEventListener('change', commit);
    return () => input.removeEventListener('change', commit);
  }, [input]);

  return (
    <input
      ref={setInput}
      id={id}
      className={className}
      type="number"
      value={draft}
      min={min}
      max={max}
      step={step}
      onChange={(e) => setDraft(e.target.value)}
    />
  );
}

/** Props for {@link MejiroSettingsPanel}; other `div` attributes go to the root element. */
export interface MejiroSettingsPanelProps extends ComponentPropsWithoutRef<'div'> {
  /** Whether the panel is expanded. */
  open: boolean;
  /**
   * Current type settings: font, size, line spacing, letter spacing, ruby,
   * kinsoku and hanging punctuation.
   */
  settings: EditableSettings;
  /**
   * Called when the user changes a setting, with the whole settings value:
   * {@link MejiroSettingsPanelProps.settings} with that one field replaced.
   */
  onSettingsChange: (next: EditableSettings) => void;
  /** Font choices. */
  fonts?: readonly FontChoice[];
  /** Min font size. @defaultValue 10 */
  minFontSize?: number;
  /** Max font size. @defaultValue 48 */
  maxFontSize?: number;
  /** Appearance preferences shown by the page-turn, auto page turn and paper controls. */
  preferences?: MejiroReaderPreferences;
  /**
   * Called when a page-turn or paper control changes, with the whole next
   * preferences value. The page-turn (with auto page turn) and paper groups render only
   * when this is set. Choosing "off" for auto page turn sets `autoTurnSeconds` to `null`.
   */
  onPreferencesChange?: (next: MejiroReaderPreferences) => void;
  /** Page margins shown by the margin inputs; a missing value shows as 0. */
  pagePadding?: PagePadding;
  /**
   * Called when a margin input commits, with the whole next padding clamped to
   * 0–200. The margins group renders only when this is set.
   */
  onPagePaddingChange?: (next: PagePadding) => void;
}

/**
 * Reader settings panel: font, size, line spacing, letter spacing, ruby,
 * kinsoku mode and hanging punctuation; with their change handlers, also page
 * turn and auto turn, paper, and margins.
 */
export const MejiroSettingsPanel = forwardRef<HTMLDivElement, MejiroSettingsPanelProps>(
  function MejiroSettingsPanel(
    {
      open,
      settings,
      onSettingsChange,
      fonts = DEFAULT_FONTS,
      minFontSize = 10,
      maxFontSize = 48,
      preferences,
      onPreferencesChange,
      pagePadding,
      onPagePaddingChange,
      className,
      ...rest
    },
    ref,
  ): ReactNode {
    const messages = useI18n();
    // Per-instance ids keep label associations valid when two panels share a page.
    const uid = useId();
    const patch = (next: Partial<EditableSettings>) => onSettingsChange({ ...settings, ...next });
    const stepFontSize = (delta: number) =>
      patch({
        fontSize: clampNumber(settings.fontSize + delta, minFontSize, maxFontSize, minFontSize),
      });

    const prefs = preferences ?? {};
    const patchPrefs = (next: MejiroReaderPreferences) =>
      onPreferencesChange?.({ ...prefs, ...next });
    const resetPref = (key: 'paperColor' | 'inkColor') => {
      const next = { ...prefs };
      delete next[key];
      onPreferencesChange?.(next);
    };
    const colorControl = (
      key: 'paperColor' | 'inkColor',
      label: string,
      neutral: string,
    ): ReactNode => {
      const current = prefs[key];
      return (
        <div className="mejiro-reader-control">
          <label className="mejiro-reader-control-label" htmlFor={`${uid}-${key}`}>
            {label}
          </label>
          <input
            id={`${uid}-${key}`}
            type="color"
            value={current && HEX_COLOR.test(current) ? current : neutral}
            onChange={(e) => patchPrefs({ [key]: e.target.value })}
          />
          <button type="button" className="mejiro-reader-btn" onClick={() => resetPref(key)}>
            {messages.settingsColorReset}
          </button>
        </div>
      );
    };

    // Show the active font even when the host's `fonts` list doesn't include it,
    // so the selector never renders blank (e.g. an embed that sets a custom
    // family but passes no matching choice).
    const currentFont = normalizeFontFamily(settings.fontFamily);
    const fontOptions = fonts.some((f) => f.value === currentFont)
      ? fonts
      : [{ value: currentFont, label: fontLabelFromCss(currentFont) }, ...fonts];

    // A stored interval outside the preset list stays selectable so the select never mismatches.
    const autoTurn = prefs.autoTurnSeconds ?? null;
    const autoTurnChoices: readonly number[] =
      autoTurn === null || AUTO_TURN_CHOICES.some((n) => n === autoTurn)
        ? AUTO_TURN_CHOICES
        : [...AUTO_TURN_CHOICES, autoTurn].sort((a, b) => a - b);

    return (
      <div
        {...rest}
        ref={ref}
        className={`mejiro-reader-settings-panel${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
      >
        <div className="mejiro-reader-settings-inner">
          <div className="mejiro-reader-settings-content">
            <div className="mejiro-reader-settings-group">
              <span className="mejiro-reader-settings-group-title">{messages.settingsFont}</span>
              <div className="mejiro-reader-control">
                <select
                  aria-label={messages.settingsFont}
                  value={currentFont}
                  onChange={(e) => patch({ fontFamily: e.target.value })}
                >
                  {fontOptions.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mejiro-reader-control">
                <label className="mejiro-reader-control-label" htmlFor={`${uid}-font-size`}>
                  {messages.settingsSize}
                </label>
                <button
                  type="button"
                  className="mejiro-reader-btn mejiro-reader-btn--icon"
                  aria-label={messages.settingsSizeDown}
                  onClick={() => stepFontSize(-1)}
                >
                  A−
                </button>
                <CommittedNumberInput
                  id={`${uid}-font-size`}
                  value={settings.fontSize}
                  min={minFontSize}
                  max={maxFontSize}
                  onCommit={(fontSize) => patch({ fontSize })}
                />
                <button
                  type="button"
                  className="mejiro-reader-btn mejiro-reader-btn--icon"
                  aria-label={messages.settingsSizeUp}
                  onClick={() => stepFontSize(1)}
                >
                  A+
                </button>
              </div>
            </div>
            <div className="mejiro-reader-settings-group">
              <span className="mejiro-reader-settings-group-title">{messages.settingsLayout}</span>
              <div className="mejiro-reader-control">
                <label className="mejiro-reader-control-label" htmlFor={`${uid}-kinsoku`}>
                  {messages.settingsKinsoku}
                </label>
                <select
                  id={`${uid}-kinsoku`}
                  value={settings.kinsoku ?? 'strict'}
                  onChange={(e) => patch({ kinsoku: e.target.value as KinsokuMode })}
                >
                  <option value="strict">{messages.settingsStrict}</option>
                  <option value="loose">{messages.settingsLoose}</option>
                </select>
              </div>
              <div className="mejiro-reader-control">
                <label className="mejiro-reader-control-label" htmlFor={`${uid}-hanging`}>
                  {messages.settingsHanging}
                </label>
                <select
                  id={`${uid}-hanging`}
                  value={String(settings.enableHanging ?? true)}
                  onChange={(e) => patch({ enableHanging: e.target.value === 'true' })}
                >
                  <option value="true">{messages.toggleOn}</option>
                  <option value="false">{messages.toggleOff}</option>
                </select>
              </div>
              <div className="mejiro-reader-control">
                <label className="mejiro-reader-control-label" htmlFor={`${uid}-line-spacing`}>
                  {messages.settingsLineSpacing}
                </label>
                <CommittedNumberInput
                  id={`${uid}-line-spacing`}
                  className="mejiro-reader-control--wide"
                  value={settings.lineSpacing ?? DEFAULT_LINE_SPACING}
                  min={1.0}
                  max={3.0}
                  step={0.1}
                  onCommit={(lineSpacing) => patch({ lineSpacing })}
                />
              </div>
              <div className="mejiro-reader-control">
                <label className="mejiro-reader-control-label" htmlFor={`${uid}-letter-spacing`}>
                  {messages.settingsLetterSpacing}
                </label>
                <CommittedNumberInput
                  id={`${uid}-letter-spacing`}
                  className="mejiro-reader-control--wide"
                  value={settings.letterSpacing ?? 0}
                  min={0}
                  max={LETTER_SPACING_MAX_EM}
                  step={0.02}
                  onCommit={(letterSpacing) => patch({ letterSpacing })}
                />
              </div>
              <div className="mejiro-reader-control">
                <label className="mejiro-reader-control-label" htmlFor={`${uid}-ruby`}>
                  {messages.settingsRuby}
                </label>
                <select
                  id={`${uid}-ruby`}
                  value={String(settings.showRuby ?? true)}
                  onChange={(e) => patch({ showRuby: e.target.value === 'true' })}
                >
                  <option value="true">{messages.toggleOn}</option>
                  <option value="false">{messages.toggleOff}</option>
                </select>
              </div>
            </div>
            {onPreferencesChange && (
              <>
                <div className="mejiro-reader-settings-group">
                  <span className="mejiro-reader-settings-group-title">
                    {messages.settingsTurnEffect}
                  </span>
                  <div className="mejiro-reader-control">
                    <select
                      aria-label={messages.settingsTurnEffect}
                      value={prefs.turnEffect ?? 'fade'}
                      onChange={(e) => patchPrefs({ turnEffect: e.target.value as PageTurnEffect })}
                    >
                      <option value="curl">{messages.turnEffectCurl}</option>
                      <option value="slide">{messages.turnEffectSlide}</option>
                      <option value="fade">{messages.turnEffectFade}</option>
                      <option value="none">{messages.turnEffectNone}</option>
                    </select>
                  </div>
                  <div className="mejiro-reader-control">
                    <label className="mejiro-reader-control-label" htmlFor={`${uid}-auto-turn`}>
                      {messages.settingsAutoTurn}
                    </label>
                    <select
                      id={`${uid}-auto-turn`}
                      value={autoTurn === null ? '' : String(autoTurn)}
                      onChange={(e) =>
                        patchPrefs({
                          autoTurnSeconds: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                    >
                      <option value="">{messages.autoTurnOff}</option>
                      {autoTurnChoices.map((seconds) => (
                        <option key={seconds} value={String(seconds)}>
                          {formatMessage(messages.autoTurnInterval, { seconds })}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="mejiro-reader-settings-group">
                  <span className="mejiro-reader-settings-group-title">
                    {messages.settingsPaper}
                  </span>
                  {colorControl('paperColor', messages.settingsPaperColor, '#ffffff')}
                  {colorControl('inkColor', messages.settingsInkColor, '#000000')}
                  <div className="mejiro-reader-control">
                    <label className="mejiro-reader-control-label" htmlFor={`${uid}-texture`}>
                      {messages.settingsPaperTexture}
                    </label>
                    <select
                      id={`${uid}-texture`}
                      value={prefs.paperTexture ?? 'grain'}
                      onChange={(e) => patchPrefs({ paperTexture: e.target.value as PaperTexture })}
                    >
                      <option value="grain">{messages.paperTextureGrain}</option>
                      <option value="laid">{messages.paperTextureLaid}</option>
                      <option value="none">{messages.paperTextureNone}</option>
                    </select>
                  </div>
                </div>
              </>
            )}
            {onPagePaddingChange && (
              <div className="mejiro-reader-settings-group">
                <span className="mejiro-reader-settings-group-title">
                  {messages.settingsMargins}
                </span>
                {PADDING_KEYS.map(([key, labelKey]) => {
                  const padding = {
                    paddingX: pagePadding?.paddingX ?? 0,
                    paddingY: pagePadding?.paddingY ?? 0,
                    paddingBottom: pagePadding?.paddingBottom ?? 0,
                  };
                  return (
                    <div className="mejiro-reader-control" key={key}>
                      <label className="mejiro-reader-control-label" htmlFor={`${uid}-${key}`}>
                        {messages[labelKey]}
                      </label>
                      <CommittedNumberInput
                        id={`${uid}-${key}`}
                        value={padding[key]}
                        min={0}
                        max={PADDING_MAX}
                        step={2}
                        skipInvalid
                        onCommit={(v) => onPagePaddingChange({ ...padding, [key]: v })}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  },
);
