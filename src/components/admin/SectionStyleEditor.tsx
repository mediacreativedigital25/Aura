import React from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Palette,
  RotateCcw,
  Type,
  Maximize2,
  X,
} from 'lucide-react';
import type {
  HomepageSectionKey,
  SectionBodySize,
  SectionFontFamily,
  SectionHeadingSize,
  SectionPaddingSize,
  SectionStyleConfig,
  SectionTextAlign,
} from '../../types/mua';
import {
  BODY_SIZE_OPTIONS,
  BUTTON_SIZE_OPTIONS,
  HEADING_SIZE_OPTIONS,
  HOMEPAGE_FONT_OPTIONS,
  PADDING_Y_OPTIONS,
  SECTION_COLOR_PRESETS,
  SECTION_DEFAULT_PALETTES,
  TEXT_ALIGN_OPTIONS,
  isSectionStyleCustomized,
  resolveSectionStyles,
} from '../../lib/homepageStyles';
import { useConfirm } from '../common/ConfirmDialog';

interface SectionStyleEditorProps {
  sectionKey: HomepageSectionKey;
  sectionLabel: string;
  style?: SectionStyleConfig;
  previewSample: {
    kicker?: string;
    heading: string;
    body: string;
    buttonText?: string;
  };
  onChange: (nextStyle: SectionStyleConfig | undefined) => void;
}

type ColorFieldKey =
  | 'backgroundColor'
  | 'headingColor'
  | 'textColor'
  | 'accentColor'
  | 'buttonBgColor'
  | 'buttonTextColor';

const COLOR_FIELDS: { key: ColorFieldKey; label: string }[] = [
  { key: 'backgroundColor', label: 'Warna Latar Section' },
  { key: 'headingColor', label: 'Warna Judul' },
  { key: 'textColor', label: 'Warna Teks / Subjudul' },
  { key: 'accentColor', label: 'Warna Kicker / Aksen' },
  { key: 'buttonBgColor', label: 'Warna Latar Tombol' },
  { key: 'buttonTextColor', label: 'Warna Teks Tombol' },
];

export const SectionStyleEditor: React.FC<SectionStyleEditorProps> = ({
  sectionKey,
  sectionLabel,
  style,
  previewSample,
  onChange,
}) => {
  const confirm = useConfirm();
  const currentStyle: SectionStyleConfig = style || {};
  const palette = SECTION_DEFAULT_PALETTES[sectionKey];
  const resolved = resolveSectionStyles(sectionKey, currentStyle);
  const customized = isSectionStyleCustomized(currentStyle);

  const updateField = <K extends keyof SectionStyleConfig>(
    field: K,
    value: SectionStyleConfig[K]
  ) => {
    const next: SectionStyleConfig = {
      ...currentStyle,
      [field]: value,
    };
    onChange(next);
  };

  const applyPreset = (presetId: string) => {
    const preset = SECTION_COLOR_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onChange({
      ...currentStyle,
      backgroundColor: preset.backgroundColor,
      headingColor: preset.headingColor,
      textColor: preset.textColor,
      accentColor: preset.accentColor,
      buttonBgColor: preset.buttonBgColor,
      buttonTextColor: preset.buttonTextColor,
    });
  };

  const handleResetSectionStyle = async () => {
    const ok = await confirm({
      title: `Reset Gaya "${sectionLabel}"?`,
      description: `Warna, tipografi, dan tata letak khusus pada bagian "${sectionLabel}" akan dikembalikan ke standar bawaan.`,
      variant: 'warning',
      confirmLabel: 'Ya, Reset',
      cancelLabel: 'Tidak',
    });
    if (!ok) return;
    onChange(undefined);
  };

  const activeAlign: SectionTextAlign = currentStyle.textAlign || palette.defaultAlign;
  const activeHeadingSize: SectionHeadingSize = currentStyle.headingSize || 'md';
  const activeBodySize: SectionBodySize = currentStyle.bodySize || 'md';
  const activeButtonSize: SectionBodySize = currentStyle.buttonSize || 'md';
  const activePadding: SectionPaddingSize = currentStyle.paddingY || 'normal';

  return (
    <div className="space-y-5">
      {/* Header & Reset */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#F0F0F0]">
        <div>
          <h5 className="text-sm font-semibold text-[#262626]">
            Gaya Visual: {sectionLabel}
          </h5>
          <p className="text-[11px] text-[#8C8C8C] mt-0.5">
            Standar bawaan: Headline Cormorant Garamond (Serif) · Sub Judul &amp; Tombol Inter (Sans-Serif).
          </p>
        </div>

        <button
          type="button"
          onClick={handleResetSectionStyle}
          disabled={!customized}
          className="px-3 py-1.5 text-xs font-medium text-[#595959] bg-[#F5F5F5] hover:bg-[#E6EBF1] disabled:opacity-40 disabled:pointer-events-none rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Gaya Bagian Ini</span>
        </button>
      </div>

      {/* Live Preview Box */}
      <div className="rounded-xl border border-[#E6EBF1] overflow-hidden">
        <div className="px-3.5 py-2 bg-[#FAFAFA] border-b border-[#E6EBF1] flex items-center justify-between text-[11px] text-[#8C8C8C]">
          <span className="font-semibold uppercase tracking-wider text-slate-600">
            Pratinjau Tampilan Langsung
          </span>
          <span className="tabular-nums">
            {customized ? 'Gaya Kustom Aktif' : 'Menggunakan Standar Bawaan'}
          </span>
        </div>

        <div
          style={{
            backgroundColor: currentStyle.backgroundColor || palette.backgroundColor,
            ...resolved.bodyStyle,
          }}
          className={`p-5 sm:p-6 transition-all ${resolved.textAlignClass}`}
        >
          {previewSample.kicker && (
            <p
              style={{
                color: currentStyle.accentColor || palette.accentColor,
                fontFamily: resolved.kickerStyle.fontFamily,
              }}
              className="text-[11px] uppercase tracking-widest font-medium mb-1.5"
            >
              {previewSample.kicker}
            </p>
          )}

          <h4
            style={{
              ...resolved.headingStyle,
              color: currentStyle.headingColor || palette.headingColor,
            }}
            className={`tracking-tight ${resolved.headingSizeClass}`}
          >
            {previewSample.heading}
          </h4>

          <p
            style={{
              ...resolved.bodyStyle,
              color: currentStyle.textColor || palette.textColor,
            }}
            className={`mt-2 line-clamp-2 ${resolved.bodySizeClass}`}
          >
            {previewSample.body}
          </p>

          {previewSample.buttonText && (
            <div className={`mt-3.5 flex ${resolved.flexJustifyClass}`}>
              <span
                style={{
                  ...resolved.buttonStyle,
                  backgroundColor: currentStyle.buttonBgColor || palette.buttonBgColor,
                  color: currentStyle.buttonTextColor || palette.buttonTextColor,
                }}
                className={`inline-flex items-center h-9 px-3.5 rounded-lg shadow-xs ${resolved.buttonTextClass}`}
              >
                {previewSample.buttonText}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 1. Tipografi: Font Family & Ukuran */}
      <div className="p-4 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] space-y-4">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
          <Type className="w-3.5 h-3.5 text-slate-600" />
          <span>Tipografi Headline, Sub Judul &amp; Tombol</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-[#595959] mb-1">
              Font Headline (Bawaan: Serif)
            </label>
            <select
              value={currentStyle.headingFont || 'default'}
              onChange={(e) =>
                updateField('headingFont', e.target.value as SectionFontFamily)
              }
              className="w-full h-9 px-3 text-xs border border-[#E6EBF1] rounded-lg bg-white text-[#262626] focus:outline-none focus:ring-1 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
            >
              {HOMEPAGE_FONT_OPTIONS.map((font) => (
                <option key={font.value} value={font.value}>
                  {font.label} ({font.category})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#595959] mb-1">
              Font Sub Judul (Bawaan: Inter)
            </label>
            <select
              value={currentStyle.bodyFont || 'default'}
              onChange={(e) =>
                updateField('bodyFont', e.target.value as SectionFontFamily)
              }
              className="w-full h-9 px-3 text-xs border border-[#E6EBF1] rounded-lg bg-white text-[#262626] focus:outline-none focus:ring-1 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
            >
              {HOMEPAGE_FONT_OPTIONS.map((font) => (
                <option key={font.value} value={font.value}>
                  {font.label} ({font.category})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#595959] mb-1">
              Font Tombol (Bawaan: Inter)
            </label>
            <select
              value={currentStyle.buttonFont || 'default'}
              onChange={(e) =>
                updateField('buttonFont', e.target.value as SectionFontFamily)
              }
              className="w-full h-9 px-3 text-xs border border-[#E6EBF1] rounded-lg bg-white text-[#262626] focus:outline-none focus:ring-1 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
            >
              {HOMEPAGE_FONT_OPTIONS.map((font) => (
                <option key={font.value} value={font.value}>
                  {font.label} ({font.category})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-[#595959] mb-1.5">
              Ukuran Headline
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#F0F0F0] rounded-lg">
              {HEADING_SIZE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateField('headingSize', opt.value)}
                  className={`h-7 px-2 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    activeHeadingSize === opt.value
                      ? 'bg-[#1677FF] text-white shadow-xs'
                      : 'text-[#595959] hover:text-[#1677FF]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#595959] mb-1.5">
              Ukuran Sub Judul
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#F0F0F0] rounded-lg">
              {BODY_SIZE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateField('bodySize', opt.value)}
                  className={`h-7 px-2 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    activeBodySize === opt.value
                      ? 'bg-[#1677FF] text-white shadow-xs'
                      : 'text-[#595959] hover:text-[#1677FF]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#595959] mb-1.5">
              Ukuran Teks Tombol
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[#F0F0F0] rounded-lg">
              {BUTTON_SIZE_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateField('buttonSize', opt.value)}
                  className={`h-7 px-2 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    activeButtonSize === opt.value
                      ? 'bg-[#1677FF] text-white shadow-xs'
                      : 'text-[#595959] hover:text-[#1677FF]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* 2. Palet Warna Section */}
      <div className="p-4 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
            <Palette className="w-3.5 h-3.5 text-slate-600" />
            <span>Palet Warna Section</span>
          </div>
          <span className="text-[11px] text-[#8C8C8C]">
            Pilih tema instan atau ubah masing-masing warna di bawah
          </span>
        </div>

        {/* Quick Color Presets */}
        <div className="flex flex-wrap gap-1.5">
          {SECTION_COLOR_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.id)}
              className="h-8 px-2.5 bg-white hover:bg-[#F5F5F5] border border-[#E6EBF1] rounded-lg text-[11px] font-medium text-[#595959] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <span
                className="w-3.5 h-3.5 rounded border border-[#D9D9D9] shrink-0"
                style={{ backgroundColor: preset.backgroundColor }}
              />
              <span>{preset.label}</span>
            </button>
          ))}
        </div>

        {/* Individual Color Pickers */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {COLOR_FIELDS.map(({ key, label }) => {
            const customVal = currentStyle[key] || '';
            const effectiveColor = customVal || palette[key];
            return (
              <div
                key={key}
                className="p-2.5 bg-white rounded-lg border border-[#E6EBF1] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <label className="text-[11px] font-medium text-[#595959] truncate">
                    {label}
                  </label>
                  {customVal && (
                    <button
                      type="button"
                      onClick={() => updateField(key, '')}
                      title="Kembalikan warna bawaan"
                      className="p-0.5 text-[#8C8C8C] hover:text-[#262626] rounded"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={/^#[0-9A-Fa-f]{6}$/.test(effectiveColor) ? effectiveColor : '#1C1917'}
                    onChange={(e) => updateField(key, e.target.value.toUpperCase())}
                    aria-label={label}
                    className="w-8 h-8 rounded border border-[#E6EBF1] cursor-pointer bg-transparent p-0.5 shrink-0"
                  />
                  <input
                    type="text"
                    value={customVal}
                    placeholder={palette[key]}
                    onChange={(e) => updateField(key, e.target.value)}
                    className="flex-1 min-w-0 h-8 px-2 text-xs font-mono tabular-nums border border-[#E6EBF1] rounded bg-[#FAFAFA] text-[#262626] focus:outline-none focus:ring-1 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Tata Letak & Ruang */}
      <div className="p-4 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] space-y-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
          <Maximize2 className="w-3.5 h-3.5 text-slate-600" />
          <span>Perataan &amp; Jarak Ruang</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-medium text-[#595959] mb-1.5">
              Perataan Teks Header
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#F0F0F0] rounded-lg">
              {TEXT_ALIGN_OPTIONS.map((opt) => {
                const Icon =
                  opt.value === 'left'
                    ? AlignLeft
                    : opt.value === 'right'
                    ? AlignRight
                    : AlignCenter;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => updateField('textAlign', opt.value)}
                    className={`h-7 px-2 text-[11px] font-medium rounded-md transition-colors inline-flex items-center justify-center gap-1 whitespace-nowrap ${
                      activeAlign === opt.value
                        ? 'bg-[#1677FF] text-white shadow-xs'
                        : 'text-[#595959] hover:text-[#1677FF]'
                    }`}
                  >
                    <Icon className="w-3 h-3 shrink-0" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#595959] mb-1.5">
              Jarak Vertikal Section
            </label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#F0F0F0] rounded-lg">
              {PADDING_Y_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => updateField('paddingY', opt.value)}
                  className={`h-7 px-2 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    activePadding === opt.value
                      ? 'bg-[#1677FF] text-white shadow-xs'
                      : 'text-[#595959] hover:text-[#1677FF]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
