import type { CSSProperties } from 'react';
import type {
  HomepageSectionKey,
  SectionBodySize,
  SectionFontFamily,
  SectionHeadingSize,
  SectionPaddingSize,
  SectionStyleConfig,
  SectionTextAlign,
} from '../types/mua';

export interface FontOption {
  value: SectionFontFamily;
  label: string;
  category: string;
  cssFamily?: string;
}

export const DEFAULT_HEADLINE_FONT = '"Cormorant Garamond", "Playfair Display", Georgia, serif';
export const DEFAULT_SUBTITLE_FONT = '"Inter", ui-sans-serif, system-ui, sans-serif';
export const DEFAULT_BUTTON_FONT = '"Inter", ui-sans-serif, system-ui, sans-serif';

export const HOMEPAGE_FONT_OPTIONS: FontOption[] = [
  { value: 'default', label: 'Bawaan Standar Section', category: 'Default' },
  {
    value: 'figtree',
    label: 'Figtree',
    category: 'Modern Geometric (Headline)',
    cssFamily: '"Figtree", "Helvetica Neue", Helvetica, Arial, sans-serif',
  },
  {
    value: 'helvetica',
    label: 'Helvetica',
    category: 'Neo-Grotesque (Sub Judul)',
    cssFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  },
  {
    value: 'lato',
    label: 'Lato',
    category: 'Sans-Serif (Headline)',
    cssFamily: 'Lato, sans-serif',
  },
  {
    value: 'worksans',
    label: 'Work Sans',
    category: 'Sans-Serif (Sub Judul)',
    cssFamily: '"Work Sans", sans-serif',
  },
  {
    value: 'inter',
    label: 'Inter',
    category: 'Sans-Serif (Tombol)',
    cssFamily: 'Inter, sans-serif',
  },
  {
    value: 'playfair',
    label: 'Playfair Display',
    category: 'Editorial Serif',
    cssFamily: '"Playfair Display", Georgia, serif',
  },
  {
    value: 'cormorant',
    label: 'Cormorant Garamond',
    category: 'Luxury Serif',
    cssFamily: '"Cormorant Garamond", Georgia, serif',
  },
  {
    value: 'lora',
    label: 'Lora',
    category: 'Classic Serif',
    cssFamily: '"Lora", Georgia, serif',
  },
  {
    value: 'serif',
    label: 'Georgia Serif',
    category: 'System Serif',
    cssFamily: 'ui-serif, Georgia, Cambria, "Times New Roman", serif',
  },
  {
    value: 'jakarta',
    label: 'Plus Jakarta Sans',
    category: 'Modern Sans',
    cssFamily: '"Plus Jakarta Sans", "Inter", system-ui, sans-serif',
  },
  {
    value: 'dmsans',
    label: 'DM Sans',
    category: 'Clean Sans',
    cssFamily: '"DM Sans", "Inter", system-ui, sans-serif',
  },
  {
    value: 'outfit',
    label: 'Outfit',
    category: 'Display Sans',
    cssFamily: '"Outfit", "Inter", system-ui, sans-serif',
  },
  {
    value: 'manrope',
    label: 'Manrope',
    category: 'Geometric Sans',
    cssFamily: '"Manrope", "Inter", system-ui, sans-serif',
  },
  {
    value: 'mono',
    label: 'JetBrains Mono',
    category: 'Monospace',
    cssFamily: '"JetBrains Mono", ui-monospace, monospace',
  },
];

export const HEADING_SIZE_OPTIONS: { value: SectionHeadingSize; label: string }[] = [
  { value: 'sm', label: 'Kecil' },
  { value: 'md', label: 'Normal' },
  { value: 'lg', label: 'Besar' },
  { value: 'xl', label: 'Ekstra' },
];

export const BODY_SIZE_OPTIONS: { value: SectionBodySize; label: string }[] = [
  { value: 'xs', label: 'Kecil' },
  { value: 'sm', label: 'Sedang' },
  { value: 'md', label: 'Normal' },
  { value: 'lg', label: 'Besar' },
];

export const BUTTON_SIZE_OPTIONS: { value: SectionBodySize; label: string }[] = [
  { value: 'xs', label: 'Ekstra Kecil' },
  { value: 'sm', label: 'Kecil' },
  { value: 'md', label: 'Normal' },
  { value: 'lg', label: 'Sedang' },
];

export const PADDING_Y_OPTIONS: { value: SectionPaddingSize; label: string }[] = [
  { value: 'compact', label: 'Rapat' },
  { value: 'normal', label: 'Normal' },
  { value: 'spacious', label: 'Lega' },
];

export const TEXT_ALIGN_OPTIONS: { value: SectionTextAlign; label: string }[] = [
  { value: 'left', label: 'Kiri' },
  { value: 'center', label: 'Tengah' },
  { value: 'right', label: 'Kanan' },
];

export interface SectionDefaultPalette {
  backgroundColor: string;
  headingColor: string;
  textColor: string;
  accentColor: string;
  buttonBgColor: string;
  buttonTextColor: string;
  defaultAlign: SectionTextAlign;
}

export const SECTION_DEFAULT_PALETTES: Record<HomepageSectionKey, SectionDefaultPalette> = {
  hero: {
    backgroundColor: '#FAF8F5',
    headingColor: '#1C1917',
    textColor: '#57534E',
    accentColor: '#78716C',
    buttonBgColor: '#1C1917',
    buttonTextColor: '#FFFFFF',
    defaultAlign: 'left',
  },
  portfolio: {
    backgroundColor: '#FAF8F5',
    headingColor: '#1C1917',
    textColor: '#57534E',
    accentColor: '#78716C',
    buttonBgColor: '#1C1917',
    buttonTextColor: '#FFFFFF',
    defaultAlign: 'center',
  },
  whyChooseUs: {
    backgroundColor: '#F5F5F4',
    headingColor: '#1C1917',
    textColor: '#57534E',
    accentColor: '#78716C',
    buttonBgColor: '#1C1917',
    buttonTextColor: '#FFFFFF',
    defaultAlign: 'center',
  },
  services: {
    backgroundColor: '#FAF8F5',
    headingColor: '#1C1917',
    textColor: '#57534E',
    accentColor: '#78716C',
    buttonBgColor: '#1C1917',
    buttonTextColor: '#FFFFFF',
    defaultAlign: 'center',
  },
  reviews: {
    backgroundColor: '#F5F5F4',
    headingColor: '#1C1917',
    textColor: '#57534E',
    accentColor: '#78716C',
    buttonBgColor: '#1C1917',
    buttonTextColor: '#FFFFFF',
    defaultAlign: 'left',
  },
  pricing: {
    backgroundColor: '#F5F5F4',
    headingColor: '#1C1917',
    textColor: '#57534E',
    accentColor: '#78716C',
    buttonBgColor: '#1C1917',
    buttonTextColor: '#FFFFFF',
    defaultAlign: 'center',
  },
  blog: {
    backgroundColor: '#F5F5F4',
    headingColor: '#1C1917',
    textColor: '#57534E',
    accentColor: '#78716C',
    buttonBgColor: '#1C1917',
    buttonTextColor: '#FFFFFF',
    defaultAlign: 'center',
  },
  faq: {
    backgroundColor: '#FAF8F5',
    headingColor: '#1C1917',
    textColor: '#57534E',
    accentColor: '#78716C',
    buttonBgColor: '#1C1917',
    buttonTextColor: '#FFFFFF',
    defaultAlign: 'center',
  },
  footer: {
    backgroundColor: '#1C1917',
    headingColor: '#FFFFFF',
    textColor: '#A8A29E',
    accentColor: '#FDE68A',
    buttonBgColor: '#FDE68A',
    buttonTextColor: '#1C1917',
    defaultAlign: 'left',
  },
};

export interface ColorPreset {
  id: string;
  label: string;
  backgroundColor: string;
  headingColor: string;
  textColor: string;
  accentColor: string;
  buttonBgColor: string;
  buttonTextColor: string;
}

export const SECTION_COLOR_PRESETS: ColorPreset[] = [
  {
    id: 'atelier-cream',
    label: 'Krem Atelier',
    backgroundColor: '#FAF8F5',
    headingColor: '#1C1917',
    textColor: '#57534E',
    accentColor: '#78716C',
    buttonBgColor: '#1C1917',
    buttonTextColor: '#FFFFFF',
  },
  {
    id: 'warm-stone',
    label: 'Batu Hangat',
    backgroundColor: '#F5F5F4',
    headingColor: '#1C1917',
    textColor: '#57534E',
    accentColor: '#92400E',
    buttonBgColor: '#1C1917',
    buttonTextColor: '#FFFFFF',
  },
  {
    id: 'pure-ivory',
    label: 'Putih Bersih',
    backgroundColor: '#FFFFFF',
    headingColor: '#18181B',
    textColor: '#52525B',
    accentColor: '#A16207',
    buttonBgColor: '#18181B',
    buttonTextColor: '#FFFFFF',
  },
  {
    id: 'rose-blush',
    label: 'Mawar Lembut',
    backgroundColor: '#FDF6F6',
    headingColor: '#3F1D28',
    textColor: '#6D4C57',
    accentColor: '#9D174D',
    buttonBgColor: '#881337',
    buttonTextColor: '#FFFFFF',
  },
  {
    id: 'sage-botanic',
    label: 'Sage Alami',
    backgroundColor: '#F3F6F3',
    headingColor: '#1C2E24',
    textColor: '#485E52',
    accentColor: '#2F6F4E',
    buttonBgColor: '#1C2E24',
    buttonTextColor: '#FFFFFF',
  },
  {
    id: 'midnight-obsidian',
    label: 'Gelap Elegan',
    backgroundColor: '#1C1917',
    headingColor: '#FAF8F5',
    textColor: '#D6D3D1',
    accentColor: '#FDE68A',
    buttonBgColor: '#FDE68A',
    buttonTextColor: '#1C1917',
  },
];

export function getFontCssFamily(font?: SectionFontFamily): string | undefined {
  if (!font || font === 'default') return undefined;
  return HOMEPAGE_FONT_OPTIONS.find((f) => f.value === font)?.cssFamily;
}

export function isSectionStyleCustomized(style?: SectionStyleConfig): boolean {
  if (!style) return false;
  return Boolean(
    (style.headingFont && style.headingFont !== 'default') ||
      (style.bodyFont && style.bodyFont !== 'default') ||
      (style.buttonFont && style.buttonFont !== 'default') ||
      (style.headingSize && style.headingSize !== 'md') ||
      (style.bodySize && style.bodySize !== 'md') ||
      (style.buttonSize && style.buttonSize !== 'md') ||
      style.backgroundColor ||
      style.headingColor ||
      style.textColor ||
      style.accentColor ||
      style.buttonBgColor ||
      style.buttonTextColor ||
      (style.paddingY && style.paddingY !== 'normal') ||
      style.textAlign
  );
}

const HEADING_SIZE_CLASS_MAP: Record<'hero' | 'standard' | 'footer', Record<SectionHeadingSize, string>> = {
  hero: {
    sm: 'text-2xl sm:text-3xl lg:text-4xl font-normal',
    md: 'text-3xl sm:text-4xl lg:text-5xl font-normal',
    lg: 'text-4xl sm:text-5xl lg:text-6xl font-normal',
    xl: 'text-4xl sm:text-6xl lg:text-7xl font-normal',
  },
  standard: {
    sm: 'text-2xl sm:text-3xl font-normal',
    md: 'text-2xl sm:text-4xl font-normal',
    lg: 'text-3xl sm:text-5xl font-normal',
    xl: 'text-4xl sm:text-5xl lg:text-6xl font-normal',
  },
  footer: {
    sm: 'text-xl font-normal',
    md: 'text-2xl font-normal',
    lg: 'text-3xl font-normal',
    xl: 'text-4xl font-normal',
  },
};

const BODY_SIZE_CLASS_MAP: Record<'hero' | 'standard' | 'footer', Record<SectionBodySize, string>> = {
  hero: {
    xs: 'text-xs sm:text-sm leading-relaxed font-normal',
    sm: 'text-sm leading-relaxed font-normal',
    md: 'text-sm sm:text-base leading-relaxed font-normal',
    lg: 'text-base sm:text-lg leading-relaxed font-normal',
  },
  standard: {
    xs: 'text-xs sm:text-sm leading-relaxed font-normal',
    sm: 'text-sm leading-relaxed font-normal',
    md: 'text-sm sm:text-base leading-relaxed font-normal',
    lg: 'text-base sm:text-lg leading-relaxed font-normal',
  },
  footer: {
    xs: 'text-xs leading-relaxed font-normal',
    sm: 'text-xs sm:text-sm leading-relaxed font-normal',
    md: 'text-sm leading-relaxed font-normal',
    lg: 'text-base leading-relaxed font-normal',
  },
};

const BUTTON_SIZE_CLASS_MAP: Record<SectionBodySize, string> = {
  xs: 'text-[11px] font-medium',
  sm: 'text-xs font-medium',
  md: 'text-xs font-medium',
  lg: 'text-sm font-medium',
};

const PADDING_CLASS_MAP: Record<'hero' | 'standard' | 'footer', Record<SectionPaddingSize, string>> = {
  hero: {
    compact: 'pt-3 pb-8 sm:pt-6 sm:pb-12 md:pt-8 md:pb-14',
    normal: 'pt-4 pb-12 sm:pt-8 sm:pb-16 md:pt-14 md:pb-24',
    spacious: 'pt-8 pb-16 sm:pt-14 sm:pb-24 md:pt-20 md:pb-32',
  },
  standard: {
    compact: 'py-8 sm:py-12',
    normal: 'py-12 sm:py-20',
    spacious: 'py-16 sm:py-28',
  },
  footer: {
    compact: 'pt-10 pb-20 md:pt-10 md:pb-8',
    normal: 'pt-14 pb-24 md:pt-16 md:pb-12',
    spacious: 'pt-20 pb-28 md:pt-24 md:pb-16',
  },
};

export interface ResolvedSectionStyles {
  sectionStyle: CSSProperties;
  headingStyle: CSSProperties;
  bodyStyle: CSSProperties;
  kickerStyle: CSSProperties;
  buttonStyle: CSSProperties;
  paddingClass: string;
  headingSizeClass: string;
  bodySizeClass: string;
  buttonTextClass: string;
  textAlignClass: string;
  flexJustifyClass: string;
  blockAlignClass: string;
}

export function resolveSectionStyles(
  sectionKey: HomepageSectionKey,
  style?: SectionStyleConfig
): ResolvedSectionStyles {
  const variant = sectionKey === 'hero' ? 'hero' : sectionKey === 'footer' ? 'footer' : 'standard';
  const defaultAlign = SECTION_DEFAULT_PALETTES[sectionKey].defaultAlign;
  const align: SectionTextAlign = style?.textAlign || defaultAlign;

  const headingFontCss = getFontCssFamily(style?.headingFont) || DEFAULT_HEADLINE_FONT;
  const bodyFontCss = getFontCssFamily(style?.bodyFont) || DEFAULT_SUBTITLE_FONT;
  const buttonFontCss = getFontCssFamily(style?.buttonFont) || DEFAULT_BUTTON_FONT;

  const sectionStyle: CSSProperties = {
    fontFamily: bodyFontCss,
  };
  if (style?.backgroundColor) sectionStyle.backgroundColor = style.backgroundColor;
  if (style?.textColor) sectionStyle.color = style.textColor;

  const headingStyle: CSSProperties = {
    fontFamily: headingFontCss,
  };
  if (style?.headingColor) headingStyle.color = style.headingColor;

  const bodyStyle: CSSProperties = {
    fontFamily: bodyFontCss,
  };
  if (style?.textColor) bodyStyle.color = style.textColor;

  const kickerStyle: CSSProperties = {
    fontFamily: bodyFontCss,
  };
  if (style?.accentColor) kickerStyle.color = style.accentColor;

  const buttonStyle: CSSProperties = {
    fontFamily: buttonFontCss,
  };
  if (style?.buttonBgColor) buttonStyle.backgroundColor = style.buttonBgColor;
  if (style?.buttonTextColor) buttonStyle.color = style.buttonTextColor;

  const headingSize: SectionHeadingSize = style?.headingSize || 'md';
  const bodySize: SectionBodySize = style?.bodySize || 'md';
  const buttonSize: SectionBodySize = style?.buttonSize || 'md';
  const paddingY: SectionPaddingSize = style?.paddingY || 'normal';

  const textAlignClass =
    align === 'left' ? 'text-left' : align === 'right' ? 'text-right' : 'text-center';
  const flexJustifyClass =
    align === 'left' ? 'justify-start' : align === 'right' ? 'justify-end' : 'justify-center';
  const blockAlignClass =
    align === 'left' ? 'mr-auto' : align === 'right' ? 'ml-auto' : 'mx-auto';

  return {
    sectionStyle,
    headingStyle,
    bodyStyle,
    kickerStyle,
    buttonStyle,
    paddingClass: PADDING_CLASS_MAP[variant][paddingY],
    headingSizeClass: HEADING_SIZE_CLASS_MAP[variant][headingSize],
    bodySizeClass: BODY_SIZE_CLASS_MAP[variant][bodySize],
    buttonTextClass: BUTTON_SIZE_CLASS_MAP[buttonSize],
    textAlignClass,
    flexJustifyClass,
    blockAlignClass,
  };
}
