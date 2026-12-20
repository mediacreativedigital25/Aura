import type {
  DocumentFontFamily,
  DocumentHeaderLayout,
  DocumentPaperSize,
  DocumentPresetId,
  DocumentStyleTemplate,
  DocumentTemplateKind,
  GlobalDocumentTemplatesConfig,
  TenantDocumentTemplatesOverride,
} from '../types/mua';

export interface DocumentPresetMeta {
  id: DocumentPresetId;
  label: string;
  description: string;
  defaults: Partial<DocumentStyleTemplate>;
}

export const DOCUMENT_PRESET_LIST: DocumentPresetMeta[] = [
  {
    id: 'classic',
    label: 'Klasik Resmi',
    description: 'Kop elegan dengan garis pemisah tegas dan tipografi berwibawa.',
    defaults: {
      preset: 'classic',
      accentColor: '#1C1917',
      fontFamily: 'serif',
      headerLayout: 'split',
    },
  },
  {
    id: 'modern',
    label: 'Modern Korporat',
    description: 'Blok aksen bersih, angka tabular presisi, dan struktur grid tajam.',
    defaults: {
      preset: 'modern',
      accentColor: '#635BFF',
      fontFamily: 'sans',
      headerLayout: 'split',
    },
  },
  {
    id: 'editorial',
    label: 'Editorial Minimalis',
    description: 'Kop simetris terpusat dengan ruang napas luas dan nuansa butik.',
    defaults: {
      preset: 'editorial',
      accentColor: '#8B5E3C',
      fontFamily: 'dm',
      headerLayout: 'centered',
    },
  },
  {
    id: 'compact',
    label: 'Ringkas / Struk',
    description: 'Tata letak padat hemat kertas, optimal untuk A5 dan Thermal 80mm.',
    defaults: {
      preset: 'compact',
      accentColor: '#0F172A',
      fontFamily: 'mono',
      headerLayout: 'minimal',
    },
  },
];

export const DOCUMENT_FONT_OPTIONS: Array<{
  id: DocumentFontFamily;
  label: string;
  cssFamily: string;
  sample: string;
}> = [
  {
    id: 'sans',
    label: 'Plus Jakarta Sans',
    cssFamily: '"Plus Jakarta Sans", "Inter", ui-sans-serif, system-ui, sans-serif',
    sample: 'Bersih & Modern',
  },
  {
    id: 'serif',
    label: 'Cormorant Garamond',
    cssFamily: '"Cormorant Garamond", "Playfair Display", Georgia, serif',
    sample: 'Elegan & Klasik',
  },
  {
    id: 'dm',
    label: 'DM Sans',
    cssFamily: '"DM Sans", "Inter", ui-sans-serif, system-ui, sans-serif',
    sample: 'Geometris & Rapi',
  },
  {
    id: 'mono',
    label: 'JetBrains Mono',
    cssFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    sample: 'Struk & Presisi',
  },
];

export const DOCUMENT_PAPER_OPTIONS: Array<{
  id: DocumentPaperSize;
  label: string;
  dimensions: string;
  widthMm: number;
  previewWidthPx: number;
  pageCssSize: string;
  pageCssMargin: string;
}> = [
  {
    id: 'a4',
    label: 'A4',
    dimensions: '210 × 297 mm',
    widthMm: 210,
    previewWidthPx: 680,
    pageCssSize: 'A4 portrait',
    pageCssMargin: '12mm',
  },
  {
    id: 'a5',
    label: 'A5',
    dimensions: '148 × 210 mm',
    widthMm: 148,
    previewWidthPx: 500,
    pageCssSize: 'A5 portrait',
    pageCssMargin: '9mm',
  },
  {
    id: 'thermal80',
    label: 'Thermal 80mm',
    dimensions: '80 mm roll',
    widthMm: 80,
    previewWidthPx: 320,
    pageCssSize: '80mm auto',
    pageCssMargin: '3mm 3mm 6mm 3mm',
  },
];

export const DOCUMENT_ACCENT_SWATCHES = [
  '#1C1917',
  '#635BFF',
  '#1677FF',
  '#0F766E',
  '#8B5E3C',
  '#9D174D',
  '#1E293B',
];

export const DEFAULT_INVOICE_TEMPLATE: DocumentStyleTemplate = {
  preset: 'classic',
  paperSize: 'a4',
  accentColor: '#1C1917',
  fontFamily: 'sans',
  headerLayout: 'split',
  showLogo: true,
  customLogoUrl: '',
  headerSubtitle: 'Atelier Dekorasi & Tata Rias Pengantin',
  headerNote: '',
  showStamp: false,
  stampUrl: '',
  stampLabel: 'DOKUMEN RESMI',
  showSignature: true,
  signatureUrl: '',
  signerName: '',
  signerTitle: 'Penanggung Jawab / Pimpinan',
  footerNote: 'Terima kasih telah mempercayakan momen berharga Anda bersama kami.',
  showBankDetails: true,
  showTerms: true,
  showLineItemNotes: true,
};

export const DEFAULT_FINANCIAL_REPORT_TEMPLATE: DocumentStyleTemplate = {
  preset: 'modern',
  paperSize: 'a4',
  accentColor: '#1677FF',
  fontFamily: 'sans',
  headerLayout: 'split',
  showLogo: true,
  customLogoUrl: '',
  headerSubtitle: 'Laporan Keuangan & Arus Kas',
  headerNote: 'Dokumen ringkasan arus kas, piutang, dan performa layanan.',
  showStamp: false,
  stampUrl: '',
  stampLabel: 'VERIFIKASI KEUANGAN',
  showSignature: true,
  signatureUrl: '',
  signerName: '',
  signerTitle: 'Penanggung Jawab Keuangan',
  footerNote: 'Dicetak otomatis dari sistem administrasi bisnis.',
  showBankDetails: false,
  showTerms: false,
  showLineItemNotes: true,
};

export const DEFAULT_GLOBAL_DOCUMENT_TEMPLATES: GlobalDocumentTemplatesConfig = {
  invoice: DEFAULT_INVOICE_TEMPLATE,
  financialReport: DEFAULT_FINANCIAL_REPORT_TEMPLATE,
};

const VALID_PRESETS = new Set<DocumentPresetId>(['classic', 'modern', 'editorial', 'compact']);
const VALID_PAPERS = new Set<DocumentPaperSize>(['a4', 'a5', 'thermal80']);
const VALID_FONTS = new Set<DocumentFontFamily>(['sans', 'serif', 'dm', 'mono']);
const VALID_HEADERS = new Set<DocumentHeaderLayout>(['split', 'centered', 'minimal']);

export function sanitizeHexColor(raw: unknown, fallback: string): string {
  const str = typeof raw === 'string' ? raw.trim() : '';
  if (/^#[0-9a-fA-F]{6}$/.test(str)) return str.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(str)) return str.toUpperCase();
  return fallback;
}

export function sanitizeTemplateMediaUrl(raw: unknown): string {
  const str = typeof raw === 'string' ? raw.trim() : '';
  if (!str) return '';
  if (str.startsWith('/api/media/')) return str.slice(0, 500);
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(str)) {
    return str.slice(0, 350000);
  }
  try {
    const parsed = new URL(str);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 800);
    }
  } catch {
    // ignore invalid URL
  }
  return '';
}

export function sanitizeDocumentStyleTemplate(
  raw: unknown,
  fallback: DocumentStyleTemplate
): DocumentStyleTemplate {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const preset = VALID_PRESETS.has(obj.preset as DocumentPresetId)
    ? (obj.preset as DocumentPresetId)
    : fallback.preset;
  const paperSize = VALID_PAPERS.has(obj.paperSize as DocumentPaperSize)
    ? (obj.paperSize as DocumentPaperSize)
    : fallback.paperSize;
  const fontFamily = VALID_FONTS.has(obj.fontFamily as DocumentFontFamily)
    ? (obj.fontFamily as DocumentFontFamily)
    : fallback.fontFamily;
  const headerLayout = VALID_HEADERS.has(obj.headerLayout as DocumentHeaderLayout)
    ? (obj.headerLayout as DocumentHeaderLayout)
    : fallback.headerLayout;

  return {
    preset,
    paperSize,
    accentColor: sanitizeHexColor(obj.accentColor, fallback.accentColor),
    fontFamily,
    headerLayout,
    showLogo: obj.showLogo !== undefined ? Boolean(obj.showLogo) : fallback.showLogo,
    customLogoUrl:
      obj.customLogoUrl !== undefined
        ? sanitizeTemplateMediaUrl(obj.customLogoUrl)
        : fallback.customLogoUrl || '',
    headerSubtitle:
      obj.headerSubtitle !== undefined
        ? String(obj.headerSubtitle || '').trim().slice(0, 140)
        : fallback.headerSubtitle || '',
    headerNote:
      obj.headerNote !== undefined
        ? String(obj.headerNote || '').trim().slice(0, 240)
        : fallback.headerNote || '',
    showStamp: obj.showStamp !== undefined ? Boolean(obj.showStamp) : fallback.showStamp,
    stampUrl:
      obj.stampUrl !== undefined
        ? sanitizeTemplateMediaUrl(obj.stampUrl)
        : fallback.stampUrl || '',
    stampLabel:
      obj.stampLabel !== undefined
        ? String(obj.stampLabel || '').trim().slice(0, 48)
        : fallback.stampLabel || '',
    showSignature:
      obj.showSignature !== undefined ? Boolean(obj.showSignature) : fallback.showSignature,
    signatureUrl:
      obj.signatureUrl !== undefined
        ? sanitizeTemplateMediaUrl(obj.signatureUrl)
        : fallback.signatureUrl || '',
    signerName:
      obj.signerName !== undefined
        ? String(obj.signerName || '').trim().slice(0, 100)
        : fallback.signerName || '',
    signerTitle:
      obj.signerTitle !== undefined
        ? String(obj.signerTitle || '').trim().slice(0, 100)
        : fallback.signerTitle || '',
    footerNote:
      obj.footerNote !== undefined
        ? String(obj.footerNote || '').trim().slice(0, 280)
        : fallback.footerNote || '',
    showBankDetails:
      obj.showBankDetails !== undefined ? Boolean(obj.showBankDetails) : fallback.showBankDetails,
    showTerms: obj.showTerms !== undefined ? Boolean(obj.showTerms) : fallback.showTerms,
    showLineItemNotes:
      obj.showLineItemNotes !== undefined
        ? Boolean(obj.showLineItemNotes)
        : fallback.showLineItemNotes,
  };
}

export function sanitizeGlobalDocumentTemplatesConfig(
  raw: unknown
): GlobalDocumentTemplatesConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    invoice: sanitizeDocumentStyleTemplate(obj.invoice, DEFAULT_INVOICE_TEMPLATE),
    financialReport: sanitizeDocumentStyleTemplate(
      obj.financialReport,
      DEFAULT_FINANCIAL_REPORT_TEMPLATE
    ),
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
    updatedBy: typeof obj.updatedBy === 'string' ? obj.updatedBy.slice(0, 100) : undefined,
  };
}

export function sanitizeTenantDocumentTemplatesOverride(
  raw: unknown
): TenantDocumentTemplatesOverride {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    useCustomInvoice: Boolean(obj.useCustomInvoice),
    invoice:
      obj.invoice && typeof obj.invoice === 'object'
        ? sanitizeDocumentStyleTemplate(obj.invoice, DEFAULT_INVOICE_TEMPLATE)
        : undefined,
    useCustomFinancialReport: Boolean(obj.useCustomFinancialReport),
    financialReport:
      obj.financialReport && typeof obj.financialReport === 'object'
        ? sanitizeDocumentStyleTemplate(obj.financialReport, DEFAULT_FINANCIAL_REPORT_TEMPLATE)
        : undefined,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : undefined,
  };
}

export function resolveEffectiveDocumentTemplate(
  kind: DocumentTemplateKind,
  globalConfig?: GlobalDocumentTemplatesConfig | null,
  tenantOverride?: TenantDocumentTemplatesOverride | null
): {
  template: DocumentStyleTemplate;
  source: 'global' | 'tenant';
} {
  const baseGlobal =
    kind === 'invoice'
      ? globalConfig?.invoice || DEFAULT_INVOICE_TEMPLATE
      : globalConfig?.financialReport || DEFAULT_FINANCIAL_REPORT_TEMPLATE;

  const isCustomEnabled =
    kind === 'invoice'
      ? Boolean(tenantOverride?.useCustomInvoice && tenantOverride?.invoice)
      : Boolean(tenantOverride?.useCustomFinancialReport && tenantOverride?.financialReport);

  if (isCustomEnabled) {
    const overridePatch =
      kind === 'invoice' ? tenantOverride?.invoice : tenantOverride?.financialReport;
    return {
      template: sanitizeDocumentStyleTemplate(
        {
          ...baseGlobal,
          ...(overridePatch || {}),
        },
        baseGlobal
      ),
      source: 'tenant',
    };
  }

  return {
    template: sanitizeDocumentStyleTemplate(baseGlobal, baseGlobal),
    source: 'global',
  };
}

export function getDocumentFontCss(fontFamily: DocumentFontFamily): string {
  return (
    DOCUMENT_FONT_OPTIONS.find((f) => f.id === fontFamily)?.cssFamily ||
    DOCUMENT_FONT_OPTIONS[0].cssFamily
  );
}

export function getDocumentPaperMeta(paperSize: DocumentPaperSize) {
  return (
    DOCUMENT_PAPER_OPTIONS.find((p) => p.id === paperSize) || DOCUMENT_PAPER_OPTIONS[0]
  );
}

const PRINT_PAGE_STYLE_ID = 'aura-doc-print-page-style';

/**
 * Triggers isolated document printing via #doc-print-host with dynamic @page CSS
 * matching A4, A5, or Thermal 80mm.
 */
export function triggerIsolatedDocumentPrint(paperSize: DocumentPaperSize): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const paper = getDocumentPaperMeta(paperSize);

  let styleEl = document.getElementById(PRINT_PAGE_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = PRINT_PAGE_STYLE_ID;
    document.head.appendChild(styleEl);
  }

  styleEl.textContent = `
    @page {
      size: ${paper.pageCssSize};
      margin: ${paper.pageCssMargin};
    }
    @media print {
      html, body {
        background: #ffffff !important;
        margin: 0 !important;
        padding: 0 !important;
        width: ${paperSize === 'thermal80' ? '80mm' : 'auto'} !important;
      }
      body.has-doc-print-host > *:not(#doc-print-host) {
        display: none !important;
      }
      #doc-print-host {
        display: block !important;
        width: ${paperSize === 'thermal80' ? '74mm' : '100%'} !important;
        max-width: none !important;
        margin: 0 auto !important;
        padding: 0 !important;
        background: #ffffff !important;
      }
    }
  `;

  document.body.classList.add('has-doc-print-host');

  const cleanup = () => {
    document.body.classList.remove('has-doc-print-host');
    window.removeEventListener('afterprint', cleanup);
  };

  window.addEventListener('afterprint', cleanup);
  setTimeout(cleanup, 60000);
  window.print();
}
