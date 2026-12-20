import React, { useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  Globe,
  Image as ImageIcon,
  Palette,
  Plus,
  Printer,
  RotateCcw,
  Save,
  ShieldCheck,
  Stamp,
  Store,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import type {
  Booking,
  CashBankAccount,
  DocumentFontFamily,
  DocumentHeaderLayout,
  DocumentPaperSize,
  DocumentPresetId,
  DocumentStyleTemplate,
  DocumentTemplateKind,
  GlobalDocumentTemplatesConfig,
  IntegrationSettings,
  MUAProfile,
  PaymentTransaction,
  ServiceCategoryItem,
  TenantDocumentTemplatesOverride,
  TenantSummary,
} from '../../types/mua';
import {
  DEFAULT_FINANCIAL_REPORT_TEMPLATE,
  DEFAULT_GLOBAL_DOCUMENT_TEMPLATES,
  DEFAULT_INVOICE_TEMPLATE,
  DOCUMENT_ACCENT_SWATCHES,
  DOCUMENT_FONT_OPTIONS,
  DOCUMENT_PAPER_OPTIONS,
  DOCUMENT_PRESET_LIST,
  getDocumentPaperMeta,
  resolveEffectiveDocumentTemplate,
  sanitizeDocumentStyleTemplate,
  sanitizeGlobalDocumentTemplatesConfig,
  sanitizeTenantDocumentTemplatesOverride,
  triggerIsolatedDocumentPrint,
} from '../../lib/documentTemplates';
import { uploadMediaAsset } from '../../lib/imageUpload';
import { buildAuthHeaders } from '../../lib/authSession';
import { store } from '../../lib/store';
import { DigitalSignaturePad as SignaturePad } from '../common/DigitalSignaturePad';
import {
  DocumentPrintPortal,
  FinancialReportPaper,
  InvoiceDocumentPaper,
} from '../common/PrintableDocumentTemplates';
import { useConfirm, useToast } from '../common/ConfirmDialog';

interface DocumentCustomizerPanelProps {
  authToken: string | null;
  isSuperAdmin: boolean;
  activeTenantId: string;
  tenantsList?: TenantSummary[];
  profile: MUAProfile;
  settings: IntegrationSettings;
  globalDocumentTemplates: GlobalDocumentTemplatesConfig;
  bookings?: Booking[];
  cashAccounts?: CashBankAccount[];
  paymentTransactions?: PaymentTransaction[];
  serviceCategories?: ServiceCategoryItem[];
  onSaveSettings: (nextSettings: IntegrationSettings) => void;
  onSaveProfile?: (nextProfile: MUAProfile) => void;
  defaultScope?: 'global' | 'tenant';
  lockTenantScope?: boolean;
}

const SAMPLE_BOOKING: Booking = {
  id: 'sample-inv-01',
  bookingCode: 'RES-2026-0088',
  clientCode: 'CL010012',
  soCode: 'SO0120260088',
  blCode: 'BL0120260088',
  inCode: 'IN0120260088',
  bookingCategory: 'both',
  clientName: 'Nadia Putri Maharani',
  partnerName: 'Rizky Pratama',
  parentsName: 'Bapak Hendra & Ibu Kartika',
  clientPhone: '6281234567890',
  clientEmail: 'nadia.rizky@example.com',
  serviceId: 'pkg-sample-1',
  serviceName: 'Royal Bridal Signature',
  decorEventType: 'Resepsi Pernikahan',
  decorWidthMeters: 8,
  decorColorTheme: 'Ivory Champagne & Sage',
  eventDate: new Date().toISOString().slice(0, 10),
  akadTime: '08:00',
  eventTime: '11:00',
  readyTime: '07:30',
  eventLocation: 'Grand Ballroom Hotel Harmoni, Jl. Merdeka No. 18',
  guestCount: 4,
  additionalMakeupCount: 2,
  subtotalPrice: 16500000,
  discount: 500000,
  totalPrice: 16000000,
  dpPaid: 5000000,
  paymentStatus: 'dp_paid',
  status: 'confirmed',
  createdAt: new Date().toISOString(),
  inCreatedAt: new Date().toISOString(),
  reminderStatus: {},
  cartItems: [
    {
      packageId: 'pkg-sample-1',
      name: 'Paket Royal Bridal Makeup & Attire',
      division: 'makeup',
      unitPrice: 7500000,
      quantity: 1,
      subtotal: 7500000,
    },
    {
      packageId: 'pkg-sample-2',
      name: 'Dekorasi Pelaminan 8 Meter Eksklusif',
      division: 'decor',
      unitPrice: 8000000,
      quantity: 1,
      subtotal: 8000000,
    },
  ],
};

const SAMPLE_TRANSACTIONS: PaymentTransaction[] = [
  {
    id: 'tx-sample-1',
    receiptCode: 'KW0120260041',
    date: new Date().toISOString().slice(0, 10),
    clientName: 'Nadia Putri Maharani',
    invoiceCode: 'IN0120260088',
    accountId: 'acc-1',
    accountName: 'Bank BCA Resmi',
    direction: 'in',
    category: 'dp',
    amount: 5000000,
    method: 'Transfer Bank',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'tx-sample-2',
    receiptCode: 'KW0120260042',
    date: new Date().toISOString().slice(0, 10),
    clientName: 'Alya Rahmawati',
    invoiceCode: 'IN0120260085',
    accountId: 'acc-1',
    accountName: 'Bank BCA Resmi',
    direction: 'in',
    category: 'pelunasan',
    amount: 6200000,
    method: 'Transfer Bank',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'tx-sample-3',
    receiptCode: 'BK0120260019',
    date: new Date().toISOString().slice(0, 10),
    accountId: 'acc-2',
    accountName: 'Kas Operasional',
    direction: 'out',
    category: 'operasional',
    amount: 1450000,
    method: 'Tunai',
    notes: 'Pengadaan bunga segar & perlengkapan rias',
    createdAt: new Date().toISOString(),
  },
];

export const DocumentCustomizerPanel: React.FC<DocumentCustomizerPanelProps> = ({
  authToken,
  isSuperAdmin,
  activeTenantId,
  tenantsList = [],
  profile,
  settings,
  globalDocumentTemplates,
  bookings = [],
  cashAccounts = [],
  paymentTransactions = [],
  serviceCategories,
  onSaveSettings,
  onSaveProfile,
  defaultScope,
  lockTenantScope = false,
}) => {
  const confirm = useConfirm();
  const toast = useToast();
  const initialScope: 'global' | 'tenant' = lockTenantScope
    ? 'tenant'
    : defaultScope || (isSuperAdmin ? 'global' : 'tenant');

  const [scope, setScope] = useState<'global' | 'tenant'>(initialScope);
  const [docKind, setDocKind] = useState<DocumentTemplateKind>('invoice');
  const [zoomPercent, setZoomPercent] = useState<number>(90);

  const [draftGlobal, setDraftGlobal] = useState<GlobalDocumentTemplatesConfig>(() =>
    sanitizeGlobalDocumentTemplatesConfig(globalDocumentTemplates)
  );
  const [draftOverride, setDraftOverride] = useState<TenantDocumentTemplatesOverride>(() =>
    sanitizeTenantDocumentTemplatesOverride(settings.documentTemplatesOverride)
  );
  const [draftTerms, setDraftTerms] = useState<string[]>(() =>
    Array.isArray(profile.termsAndConditions)
      ? profile.termsAndConditions.map((t) => String(t || ''))
      : []
  );

  const [isSaving, setIsSaving] = useState(false);
  const [uploadingField, setUploadingField] = useState<'logo' | 'stamp' | 'signature' | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const activeTenantMeta = useMemo(
    () => tenantsList.find((t) => t.id === activeTenantId),
    [tenantsList, activeTenantId]
  );

  // Synchronize draft when external global/tenant config loads initially
  React.useEffect(() => {
    setDraftGlobal(sanitizeGlobalDocumentTemplatesConfig(globalDocumentTemplates));
  }, [globalDocumentTemplates]);

  React.useEffect(() => {
    setDraftOverride(sanitizeTenantDocumentTemplatesOverride(settings.documentTemplatesOverride));
  }, [settings.documentTemplatesOverride]);

  React.useEffect(() => {
    setDraftTerms(
      Array.isArray(profile.termsAndConditions)
        ? profile.termsAndConditions.map((t) => String(t || ''))
        : []
    );
  }, [JSON.stringify(profile.termsAndConditions || [])]);

  const tenantCustomEnabled =
    docKind === 'invoice'
      ? Boolean(draftOverride.useCustomInvoice)
      : Boolean(draftOverride.useCustomFinancialReport);

  const activeTemplate: DocumentStyleTemplate = useMemo(() => {
    if (scope === 'global') {
      return draftGlobal[docKind];
    }
    return resolveEffectiveDocumentTemplate(docKind, draftGlobal, draftOverride).template;
  }, [scope, docKind, draftGlobal, draftOverride]);

  const updateCurrentTemplate = (patch: Partial<DocumentStyleTemplate>) => {
    setStatusBanner(null);
    if (scope === 'global') {
      setDraftGlobal((prev) => ({
        ...prev,
        [docKind]: sanitizeDocumentStyleTemplate(
          { ...prev[docKind], ...patch },
          docKind === 'invoice' ? DEFAULT_INVOICE_TEMPLATE : DEFAULT_FINANCIAL_REPORT_TEMPLATE
        ),
      }));
      return;
    }

    const base = draftGlobal[docKind];
    const existingPatch =
      docKind === 'invoice' ? draftOverride.invoice : draftOverride.financialReport;
    const nextMerged = sanitizeDocumentStyleTemplate(
      { ...base, ...(existingPatch || {}), ...patch },
      base
    );

    setDraftOverride((prev) => ({
      ...prev,
      ...(docKind === 'invoice'
        ? { useCustomInvoice: true, invoice: nextMerged }
        : { useCustomFinancialReport: true, financialReport: nextMerged }),
    }));
  };

  const handleApplyPreset = (presetId: DocumentPresetId) => {
    const found = DOCUMENT_PRESET_LIST.find((p) => p.id === presetId);
    if (!found) return;
    updateCurrentTemplate({
      preset: found.id,
      accentColor: found.defaults.accentColor || activeTemplate.accentColor,
      fontFamily: found.defaults.fontFamily || activeTemplate.fontFamily,
      headerLayout: found.defaults.headerLayout || activeTemplate.headerLayout,
    });
  };

  const handleToggleTenantOverride = (enabled: boolean) => {
    setStatusBanner(null);
    const base = draftGlobal[docKind];
    setDraftOverride((prev) => ({
      ...prev,
      ...(docKind === 'invoice'
        ? {
            useCustomInvoice: enabled,
            invoice: enabled ? prev.invoice || { ...base } : prev.invoice,
          }
        : {
            useCustomFinancialReport: enabled,
            financialReport: enabled ? prev.financialReport || { ...base } : prev.financialReport,
          }),
    }));
  };

  const handleResetToPresetOrGlobal = () => {
    setStatusBanner(null);
    if (scope === 'global') {
      const def =
        docKind === 'invoice' ? DEFAULT_INVOICE_TEMPLATE : DEFAULT_FINANCIAL_REPORT_TEMPLATE;
      setDraftGlobal((prev) => ({ ...prev, [docKind]: { ...def } }));
      return;
    }
    setDraftOverride((prev) => ({
      ...prev,
      ...(docKind === 'invoice'
        ? { useCustomInvoice: false, invoice: undefined }
        : { useCustomFinancialReport: false, financialReport: undefined }),
    }));
  };

  const handleUploadAsset = async (
    field: 'logo' | 'stamp' | 'signature',
    file: File | undefined
  ) => {
    if (!file) return;
    setUploadingField(field);
    setStatusBanner(null);
    try {
      const uploaded = await uploadMediaAsset(file, {
        folder: 'logos',
        maxWidth: 800,
        quality: 0.9,
        preserveTransparency: true,
        authToken,
      });
      if (field === 'logo') {
        updateCurrentTemplate({ customLogoUrl: uploaded.url, showLogo: true });
      } else if (field === 'stamp') {
        updateCurrentTemplate({ stampUrl: uploaded.url, showStamp: true });
      } else {
        updateCurrentTemplate({ signatureUrl: uploaded.url, showSignature: true });
      }
      setStatusBanner({
        type: 'success',
        text: 'Gambar berhasil diunggah dan diterapkan ke preview.',
      });
    } catch (err: unknown) {
      setStatusBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal mengunggah gambar. Pastikan layanan penyimpanan media aktif.',
      });
    } finally {
      setUploadingField(null);
    }
  };

  const handleSave = async () => {
    const ok = await confirm({
      title:
        scope === 'global'
          ? 'Simpan Default Dokumen Global?'
          : 'Simpan Pengaturan Tampilan Dokumen?',
      description:
        scope === 'global'
          ? 'Template standar global untuk seluruh tenant bisnis akan diperbarui.'
          : 'Pengaturan tampilan dokumen dan ketentuan layanan bisnis Anda akan disimpan.',
      variant: 'primary',
      confirmLabel: 'Ya, Simpan',
      cancelLabel: 'Tidak',
    });
    if (!ok) return;

    setIsSaving(true);
    setStatusBanner(null);
    try {
      if (scope === 'global') {
        if (!isSuperAdmin) {
          throw new Error('Hanya Super Admin yang dapat menyimpan Default Global Platform.');
        }
        const res = await fetch('/api/super-admin/document-templates', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
          body: JSON.stringify(draftGlobal),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(String(json?.error || 'Gagal menyimpan Default Global Platform.'));
        }
        const savedCfg = sanitizeGlobalDocumentTemplatesConfig(
          json?.documentTemplates || draftGlobal
        );
        store.setGlobalDocumentTemplates(savedCfg);
        setDraftGlobal(savedCfg);
        setStatusBanner({
          type: 'success',
          text: 'Default Global Platform berhasil disimpan untuk seluruh Tenant Bisnis.',
        });
        toast.success('Default Global Platform berhasil disimpan.');
      } else {
        const res = await fetch('/api/integrations/config', {
          method: 'PUT',
          credentials: 'same-origin',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
          body: JSON.stringify({ documentTemplatesOverride: draftOverride }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(String(json?.error || 'Gagal menyimpan tampilan khusus bisnis.'));
        }
        const savedOverride = sanitizeTenantDocumentTemplatesOverride(
          json?.config?.documentTemplatesOverride || draftOverride
        );
        onSaveSettings({
          ...settings,
          documentTemplatesOverride: savedOverride,
        });
        setDraftOverride(savedOverride);

        const cleanedDraftTerms = draftTerms.map((t) => t.trim()).filter(Boolean);
        const savedProfileTerms = Array.isArray(profile.termsAndConditions)
          ? profile.termsAndConditions.map((t) => String(t || '').trim()).filter(Boolean)
          : [];
        if (onSaveProfile && JSON.stringify(cleanedDraftTerms) !== JSON.stringify(savedProfileTerms)) {
          onSaveProfile({
            ...profile,
            termsAndConditions: cleanedDraftTerms,
          });
        }

        setStatusBanner({
          type: 'success',
          text: 'Pengaturan tampilan dokumen & ketentuan layanan berhasil disimpan.',
        });
        toast.success('Pengaturan dokumen & ketentuan layanan berhasil disimpan.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan pengaturan tampilan.';
      setStatusBanner({
        type: 'error',
        text: msg,
      });
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveTermsOnly = async () => {
    if (!onSaveProfile) return;
    const ok = await confirm({
      title: 'Simpan Ketentuan Layanan?',
      description: 'Perubahan daftar ketentuan layanan akan disimpan dan disinkronkan ke Invoice & Checkout.',
      variant: 'primary',
      confirmLabel: 'Ya, Simpan',
      cancelLabel: 'Tidak',
    });
    if (!ok) return;
    const cleaned = draftTerms.map((t) => t.trim()).filter(Boolean);
    onSaveProfile({
      ...profile,
      termsAndConditions: cleaned,
    });
    setDraftTerms(cleaned);
    setStatusBanner({
      type: 'success',
      text: 'Ketentuan Layanan berhasil disimpan dan disinkronkan ke Invoice & Checkout.',
    });
    toast.success('Ketentuan Layanan berhasil disimpan.');
  };

  const effectivePreviewProfile = useMemo<MUAProfile>(() => {
    if (scope !== 'tenant') return profile;
    return {
      ...profile,
      termsAndConditions: draftTerms.map((t) => t.trim()).filter(Boolean),
    };
  }, [profile, draftTerms, scope]);

  const previewBooking = bookings.find((b) => b.status !== 'cancelled') || SAMPLE_BOOKING;
  const previewTransactions =
    paymentTransactions.length > 0 ? paymentTransactions.slice(0, 12) : SAMPLE_TRANSACTIONS;
  const previewReportData = useMemo(() => {
    const periodCashIn = previewTransactions
      .filter((t) => t.direction === 'in')
      .reduce((sum, t) => sum + t.amount, 0);
    const periodCashOut = previewTransactions
      .filter((t) => t.direction === 'out')
      .reduce((sum, t) => sum + t.amount, 0);
    return {
      periodLabel: 'Bulan Berjalan',
      reportTitle: 'Laporan Arus Kas & Mutasi Pembayaran',
      periodCashIn,
      periodCashOut,
      periodNetCashflow: periodCashIn - periodCashOut,
      totalCashBankBalance: periodCashIn - periodCashOut,
      totalReceivables: 11000000,
      totalSalesNetto: 27200000,
      transactions: previewTransactions,
    };
  }, [previewTransactions]);

  const paperMeta = getDocumentPaperMeta(activeTemplate.paperSize);
  const isReadOnlyInherited = scope === 'tenant' && !tenantCustomEnabled;

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="bg-white rounded-xl border border-[#E6EBF1] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {/* Document Kind Switcher */}
          <div className="inline-flex rounded-lg border border-[#E6EBF1] bg-[#FAFAFA] p-1">
            <button
              type="button"
              onClick={() => {
                setDocKind('invoice');
                setStatusBanner(null);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 ${
                docKind === 'invoice'
                  ? 'bg-white text-[#0A2540] shadow-2xs border border-[#E6EBF1]'
                  : 'text-[#425466] hover:text-[#0A2540]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Invoice &amp; Faktur Penjualan</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDocKind('financialReport');
                setStatusBanner(null);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 ${
                docKind === 'financialReport'
                  ? 'bg-white text-[#0A2540] shadow-2xs border border-[#E6EBF1]'
                  : 'text-[#425466] hover:text-[#0A2540]'
              }`}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Laporan Keuangan &amp; Arus Kas</span>
            </button>
          </div>

          {/* Scope Switcher (Super Admin can toggle Global vs Tenant Active) */}
          {!lockTenantScope && isSuperAdmin && (
            <div className="inline-flex rounded-lg border border-[#E6EBF1] bg-[#FAFAFA] p-1">
              <button
                type="button"
                onClick={() => {
                  setScope('global');
                  setStatusBanner(null);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 ${
                  scope === 'global'
                    ? 'bg-[#635BFF] text-white shadow-2xs'
                    : 'text-[#425466] hover:text-[#0A2540]'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Default Global Platform</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setScope('tenant');
                  setStatusBanner(null);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 ${
                  scope === 'tenant'
                    ? 'bg-[#0A2540] text-white shadow-2xs'
                    : 'text-[#425466] hover:text-[#0A2540]'
                }`}
              >
                <Store className="w-3.5 h-3.5" />
                <span>
                  Kustomisasi Bisnis ({activeTenantMeta?.name || profile.atelierName || activeTenantId})
                </span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetToPresetOrGlobal}
            className="h-9 px-3 rounded-lg border border-[#E6EBF1] bg-white hover:bg-[#FAFAFA] text-[#425466] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{scope === 'global' ? 'Reset Bawaan' : 'Ikuti Default Global'}</span>
          </button>

          <button
            type="button"
            onClick={() => triggerIsolatedDocumentPrint(activeTemplate.paperSize)}
            className="h-9 px-3 rounded-lg border border-[#E6EBF1] bg-white hover:bg-[#FAFAFA] text-[#0A2540] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Uji Cetak</span>
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="h-9 px-4 rounded-lg bg-[#635BFF] hover:bg-[#5249F5] disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Save className="w-3.5 h-3.5" />
            <span>
              {isSaving
                ? 'Menyimpan...'
                : scope === 'global'
                ? 'Simpan Default Global'
                : 'Simpan Pengaturan Bisnis'}
            </span>
          </button>
        </div>
      </div>

      {statusBanner && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            statusBanner.type === 'success'
              ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#389E0D]'
              : 'bg-[#FFF1F0] border-[#FFA39E] text-[#CF1322]'
          }`}
        >
          <span>{statusBanner.text}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-current font-semibold hover:opacity-75"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Split Workspace: Controls Rail (Left) + Sticky Paper Canvas (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT RAIL: Controls */}
        <div className="xl:col-span-5 space-y-4">
          {scope === 'tenant' && (
            <div className="bg-white rounded-xl border border-[#E6EBF1] p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-[#0A2540]">
                  Tampilan Khusus Bisnis
                </p>
                <p className="text-[11px] text-[#425466] mt-0.5">
                  {tenantCustomEnabled
                    ? 'Bisnis ini menggunakan desain dokumen khusus sendiri.'
                    : 'Saat ini mengikuti tampilan default Platform.'}
                </p>
              </div>
              <label className="relative inline-flex items-center cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={tenantCustomEnabled}
                  onChange={(e) => handleToggleTenantOverride(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-10 h-5.5 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-4.5 peer-checked:bg-[#635BFF] after:content-[''] after:absolute after:top-0.5 after:left-0.5 after:bg-white after:rounded-full after:h-4.5 after:w-4.5 after:transition-all" />
              </label>
            </div>
          )}

          {/* 1. Preset, Warna & Kertas */}
          <div className="bg-white rounded-xl border border-[#E6EBF1] p-4 space-y-4">
            <div className="flex items-center gap-2 border-b border-[#F0F0F0] pb-2.5">
              <Palette className="w-4 h-4 text-[#635BFF]" />
              <h3 className="text-xs font-semibold text-[#0A2540] uppercase tracking-wider">
                Preset Desain, Warna &amp; Kertas Cetak
              </h3>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#425466] mb-2">
                Preset Tampilan
              </label>
              <div className="grid grid-cols-2 gap-2">
                {DOCUMENT_PRESET_LIST.map((preset) => {
                  const isActive = activeTemplate.preset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyPreset(preset.id)}
                      className={`p-2.5 rounded-lg border text-left transition-colors ${
                        isActive
                          ? 'border-[#635BFF] bg-[#635BFF]/5'
                          : 'border-[#E6EBF1] hover:border-slate-300 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-semibold text-[#0A2540]">
                          {preset.label}
                        </span>
                        {isActive && <Check className="w-3.5 h-3.5 text-[#635BFF]" />}
                      </div>
                      <p className="text-[10px] text-[#425466] mt-0.5 leading-snug">
                        {preset.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#425466] mb-2">
                Ukuran Kertas Cetak
              </label>
              <div className="grid grid-cols-3 gap-2">
                {DOCUMENT_PAPER_OPTIONS.map((paper) => {
                  const isActive = activeTemplate.paperSize === paper.id;
                  return (
                    <button
                      key={paper.id}
                      type="button"
                      onClick={() =>
                        updateCurrentTemplate({ paperSize: paper.id as DocumentPaperSize })
                      }
                      className={`py-2 px-2.5 rounded-lg border text-left transition-colors ${
                        isActive
                          ? 'border-[#635BFF] bg-[#635BFF]/5 text-[#0A2540]'
                          : 'border-[#E6EBF1] hover:border-slate-300 text-[#425466]'
                      }`}
                    >
                      <span className="block text-xs font-semibold">{paper.label}</span>
                      <span className="block text-[10px] text-[#8C8C8C] tabular-nums">
                        {paper.dimensions}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#425466] mb-1.5">
                  Warna Aksen Dokumen
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  {DOCUMENT_ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateCurrentTemplate({ accentColor: hex })}
                      className={`w-6 h-6 rounded-md border transition-transform ${
                        activeTemplate.accentColor.toUpperCase() === hex
                          ? 'ring-2 ring-offset-1 ring-[#635BFF] scale-105'
                          : 'border-black/10'
                      }`}
                      style={{ backgroundColor: hex }}
                      aria-label={`Pilih warna aksen ${hex}`}
                    />
                  ))}
                  <input
                    type="color"
                    value={activeTemplate.accentColor}
                    onChange={(e) => updateCurrentTemplate({ accentColor: e.target.value })}
                    className="w-7 h-6 p-0 border border-[#E6EBF1] rounded cursor-pointer bg-white"
                    aria-label="Pilih warna kustom"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-[#425466] mb-1.5 flex items-center gap-1">
                  <Type className="w-3.5 h-3.5" />
                  <span>Jenis Font Cetak</span>
                </label>
                <select
                  value={activeTemplate.fontFamily}
                  onChange={(e) =>
                    updateCurrentTemplate({ fontFamily: e.target.value as DocumentFontFamily })
                  }
                  className="w-full h-9 px-2.5 border border-[#E6EBF1] rounded-lg bg-white text-xs text-[#0A2540]"
                >
                  {DOCUMENT_FONT_OPTIONS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label} ({f.sample})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* 2. Tata Letak Header & Logo */}
          <div className="bg-white rounded-xl border border-[#E6EBF1] p-4 space-y-3.5">
            <div className="flex items-center gap-2 border-b border-[#F0F0F0] pb-2.5">
              <ImageIcon className="w-4 h-4 text-[#635BFF]" />
              <h3 className="text-xs font-semibold text-[#0A2540] uppercase tracking-wider">
                Tata Letak Header &amp; Logo Brand
              </h3>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-[#425466] mb-1.5">
                Posisi Kop Dokumen
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'split', label: 'Kiri–Kanan' },
                    { id: 'centered', label: 'Tengah' },
                    { id: 'minimal', label: 'Minimal' },
                  ] as Array<{ id: DocumentHeaderLayout; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => updateCurrentTemplate({ headerLayout: item.id })}
                    className={`py-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors ${
                      activeTemplate.headerLayout === item.id
                        ? 'border-[#635BFF] bg-[#635BFF]/5 text-[#0A2540]'
                        : 'border-[#E6EBF1] text-[#425466] hover:bg-[#FAFAFA]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-medium text-[#0A2540]">Tampilkan Logo Brand</span>
              <input
                type="checkbox"
                checked={activeTemplate.showLogo}
                onChange={(e) => updateCurrentTemplate({ showLogo: e.target.checked })}
                className="w-4 h-4 accent-[#635BFF]"
              />
            </div>

            {activeTemplate.showLogo && (
              <div className="space-y-2 p-2.5 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1]">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="px-3 py-1.5 bg-white border border-[#E6EBF1] hover:border-[#635BFF] rounded-lg text-[11px] font-medium text-[#0A2540] cursor-pointer inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingField === 'logo' ? 'Mengunggah...' : 'Upload Logo Khusus'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleUploadAsset('logo', e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {activeTemplate.customLogoUrl && (
                    <button
                      type="button"
                      onClick={() => updateCurrentTemplate({ customLogoUrl: '' })}
                      className="text-[11px] text-[#CF1322] hover:underline"
                    >
                      Pakai Logo Profil Bisnis
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2.5 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-[#425466] mb-1">
                  Subjudul Kop Dokumen
                </label>
                <input
                  type="text"
                  value={activeTemplate.headerSubtitle || ''}
                  onChange={(e) => updateCurrentTemplate({ headerSubtitle: e.target.value })}
                  placeholder="Contoh: Atelier Dekorasi & Tata Rias Pengantin"
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#0A2540]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#425466] mb-1">
                  Catatan Tambahan Kop (Opsional)
                </label>
                <input
                  type="text"
                  value={activeTemplate.headerNote || ''}
                  onChange={(e) => updateCurrentTemplate({ headerNote: e.target.value })}
                  placeholder="Contoh: NPWP / Nomor Izin Usaha / Tagline"
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#0A2540]"
                />
              </div>
            </div>
          </div>

          {/* 3. Stempel & Tanda Tangan Digital */}
          <div className="bg-white rounded-xl border border-[#E6EBF1] p-4 space-y-3.5">
            <div className="flex items-center gap-2 border-b border-[#F0F0F0] pb-2.5">
              <Stamp className="w-4 h-4 text-[#635BFF]" />
              <h3 className="text-xs font-semibold text-[#0A2540] uppercase tracking-wider">
                Stempel Resmi &amp; Tanda Tangan
              </h3>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#0A2540]">Tampilkan Stempel / Cap</span>
              <input
                type="checkbox"
                checked={activeTemplate.showStamp}
                onChange={(e) => updateCurrentTemplate({ showStamp: e.target.checked })}
                className="w-4 h-4 accent-[#635BFF]"
              />
            </div>

            {activeTemplate.showStamp && (
              <div className="space-y-2.5 p-3 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1]">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="px-3 py-1.5 bg-white border border-[#E6EBF1] hover:border-[#635BFF] rounded-lg text-[11px] font-medium text-[#0A2540] cursor-pointer inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingField === 'stamp' ? 'Mengunggah...' : 'Upload Stempel PNG'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        void handleUploadAsset('stamp', e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {activeTemplate.stampUrl && (
                    <button
                      type="button"
                      onClick={() => updateCurrentTemplate({ stampUrl: '' })}
                      className="text-[11px] text-[#CF1322] hover:underline"
                    >
                      Pakai Cap Vektor Bawaan
                    </button>
                  )}
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#425466] mb-1">
                    Teks Cap Bawaan (Jika tanpa gambar)
                  </label>
                  <input
                    type="text"
                    value={activeTemplate.stampLabel || ''}
                    onChange={(e) => updateCurrentTemplate({ stampLabel: e.target.value })}
                    placeholder="DOKUMEN RESMI"
                    className="w-full px-2.5 py-1.5 border border-[#E6EBF1] rounded-lg bg-white text-xs text-[#0A2540]"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-medium text-[#0A2540]">Tampilkan Tanda Tangan</span>
              <input
                type="checkbox"
                checked={activeTemplate.showSignature}
                onChange={(e) => updateCurrentTemplate({ showSignature: e.target.checked })}
                className="w-4 h-4 accent-[#635BFF]"
              />
            </div>

            {activeTemplate.showSignature && (
              <div className="space-y-3 p-3 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#425466] mb-1">
                      Nama Penandatangan
                    </label>
                    <input
                      type="text"
                      value={activeTemplate.signerName || ''}
                      onChange={(e) => updateCurrentTemplate({ signerName: e.target.value })}
                      placeholder={profile.artistName || 'Nama Penanggung Jawab'}
                      className="w-full px-2.5 py-1.5 border border-[#E6EBF1] rounded-lg bg-white text-[#0A2540]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#425466] mb-1">
                      Jabatan
                    </label>
                    <input
                      type="text"
                      value={activeTemplate.signerTitle || ''}
                      onChange={(e) => updateCurrentTemplate({ signerTitle: e.target.value })}
                      placeholder="Lead Makeup Artist"
                      className="w-full px-2.5 py-1.5 border border-[#E6EBF1] rounded-lg bg-white text-[#0A2540]"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-[#425466]">
                      Coret Tanda Tangan Digital / Upload
                    </span>
                    <label className="text-[11px] font-medium text-[#635BFF] hover:underline cursor-pointer">
                      Upload Gambar TTD
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          void handleUploadAsset('signature', e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </div>
                  <SignaturePad
                    value={activeTemplate.signatureUrl || ''}
                    onChange={(dataUrl) => updateCurrentTemplate({ signatureUrl: dataUrl })}
                    height={110}
                    signerHint="Tulis tanda tangan di sini untuk langsung tampil pada dokumen"
                  />
                </div>
              </div>
            )}
          </div>

          {/* 4. Elemen & Catatan Kaki */}
          <div className="bg-white rounded-xl border border-[#E6EBF1] p-4 space-y-3 text-xs">
            <div className="flex items-center gap-2 border-b border-[#F0F0F0] pb-2">
              <ShieldCheck className="w-4 h-4 text-[#635BFF]" />
              <h3 className="text-xs font-semibold text-[#0A2540] uppercase tracking-wider">
                Elemen &amp; Catatan Kaki
              </h3>
            </div>

            {docKind === 'invoice' && (
              <div className="space-y-2">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-[#0A2540]">Tampilkan Rekening Pembayaran &amp; QRIS</span>
                  <input
                    type="checkbox"
                    checked={activeTemplate.showBankDetails}
                    onChange={(e) =>
                      updateCurrentTemplate({ showBankDetails: e.target.checked })
                    }
                    className="w-4 h-4 accent-[#635BFF]"
                  />
                </label>
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-[#0A2540]">Tampilkan Ketentuan Layanan</span>
                  <input
                    type="checkbox"
                    checked={activeTemplate.showTerms}
                    onChange={(e) => updateCurrentTemplate({ showTerms: e.target.checked })}
                    className="w-4 h-4 accent-[#635BFF]"
                  />
                </label>

                {activeTemplate.showTerms && scope === 'tenant' && onSaveProfile && (
                  <div className="p-3 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-semibold text-[#0A2540] block">
                          Isi Poin Ketentuan Layanan
                        </span>
                        <span className="text-[10px] text-[#8C8C8C]">
                          Sinkron otomatis dengan Profil Bisnis &amp; Checkout.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDraftTerms((prev) => [...prev, ''])}
                        className="px-2 py-1 rounded bg-[#635BFF] hover:bg-[#5249F5] text-white text-[10px] font-medium inline-flex items-center gap-1 shrink-0"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Tambah</span>
                      </button>
                    </div>

                    {draftTerms.length === 0 ? (
                      <div className="p-2.5 rounded border border-dashed border-[#D9D9D9] bg-white text-[10.5px] text-[#595959] flex flex-wrap items-center justify-between gap-2">
                        <span>Kosong (memakai ketentuan default).</span>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftTerms([
                              `Booking tanggal dianggap sah setelah pembayaran Uang Muka (DP) minimal ${profile.dpPercentage || 30}% dan terkonfirmasi di sistem.`,
                              'Pelunasan wajib dilakukan selambat-lambatnya H-3 sebelum jadwal acara dimulai.',
                              'Reschedule diperkenankan maksimal 1x hingga H-14 sebelum acara sesuai ketersediaan jadwal.',
                            ])
                          }
                          className="text-[#635BFF] font-semibold hover:underline"
                        >
                          Muat Default
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {draftTerms.map((term, idx) => (
                          <div key={idx} className="flex items-start gap-1.5">
                            <span className="text-[11px] font-mono text-[#8C8C8C] pt-1.5 w-4 shrink-0 tabular-nums">
                              {idx + 1}.
                            </span>
                            <input
                              type="text"
                              value={term}
                              placeholder="Tulis poin ketentuan layanan..."
                              onChange={(e) => {
                                const val = e.target.value;
                                setDraftTerms((prev) => {
                                  const next = [...prev];
                                  next[idx] = val;
                                  return next;
                                });
                              }}
                              className="flex-1 px-2.5 py-1.5 text-[11px] bg-white border border-[#E6EBF1] rounded-md text-[#0A2540]"
                            />
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() =>
                                  setDraftTerms((prev) => {
                                    if (idx === 0) return prev;
                                    const next = [...prev];
                                    [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                                    return next;
                                  })
                                }
                                className="p-1 text-[#8C8C8C] hover:text-[#0A2540] disabled:opacity-30"
                                title="Naikkan"
                              >
                                <ChevronUp className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === draftTerms.length - 1}
                                onClick={() =>
                                  setDraftTerms((prev) => {
                                    if (idx >= prev.length - 1) return prev;
                                    const next = [...prev];
                                    [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                                    return next;
                                  })
                                }
                                className="p-1 text-[#8C8C8C] hover:text-[#0A2540] disabled:opacity-30"
                                title="Turunkan"
                              >
                                <ChevronDown className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDraftTerms((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="p-1 text-[#8C8C8C] hover:text-rose-600"
                                title="Hapus poin"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={handleSaveTermsOnly}
                        className="px-2.5 py-1 rounded bg-white border border-[#D9D9D9] hover:border-[#635BFF] hover:text-[#635BFF] text-[#425466] text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors"
                      >
                        <Save className="w-3 h-3" />
                        <span>Simpan Ketentuan Layanan</span>
                      </button>
                    </div>
                  </div>
                )}

                {activeTemplate.showTerms && scope === 'global' && (
                  <p className="text-[10.5px] text-[#8C8C8C] pl-1">
                    Isi teks Ketentuan Layanan mengikuti pengaturan profil masing-masing bisnis pada menu{' '}
                    <strong>Pengaturan Sistem &rarr; Profil &amp; Alamat</strong>.
                  </p>
                )}
              </div>
            )}

            <label className="flex items-center justify-between cursor-pointer">
              <span className="text-[#0A2540]">Tampilkan Catatan Item &amp; Rincian</span>
              <input
                type="checkbox"
                checked={activeTemplate.showLineItemNotes}
                onChange={(e) =>
                  updateCurrentTemplate({ showLineItemNotes: e.target.checked })
                }
                className="w-4 h-4 accent-[#635BFF]"
              />
            </label>

            <div>
              <label className="block text-[11px] font-semibold text-[#425466] mb-1">
                Catatan Kaki Dokumen
              </label>
              <textarea
                rows={2}
                value={activeTemplate.footerNote || ''}
                onChange={(e) => updateCurrentTemplate({ footerNote: e.target.value })}
                placeholder="Terima kasih telah mempercayakan hari bahagia Anda kepada kami."
                className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#0A2540]"
              />
            </div>
          </div>
        </div>

        {/* RIGHT CANVAS: Sticky Live Preview */}
        <div className="xl:col-span-7 xl:sticky xl:top-20 bg-[#F7F9FC] rounded-xl border border-[#E6EBF1] overflow-hidden">
          <div className="px-4 py-3 bg-white border-b border-[#E6EBF1] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-[#0A2540]">
              <span className="font-semibold">Live Preview Dokumen</span>
              <span className="text-[#8C8C8C]">·</span>
              <span className="font-mono text-[11px] text-[#425466] tabular-nums">
                {paperMeta.label} ({paperMeta.dimensions})
              </span>
              {isReadOnlyInherited && (
                <>
                  <span className="text-[#8C8C8C]">·</span>
                  <span className="text-[11px] text-[#635BFF] font-medium">
                    Mengikuti Default Global
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {[75, 90, 100].map((z) => (
                <button
                  key={z}
                  type="button"
                  onClick={() => setZoomPercent(z)}
                  className={`px-2 py-1 rounded text-[11px] font-mono tabular-nums transition-colors ${
                    zoomPercent === z
                      ? 'bg-[#0A2540] text-white'
                      : 'bg-[#F5F5F5] text-[#425466] hover:text-[#0A2540]'
                  }`}
                >
                  {z}%
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 sm:p-6 overflow-auto max-h-[78vh] flex justify-center">
            <div
              className="bg-white shadow-[0_8px_30px_rgba(15,23,42,0.08)] border border-[#E6EBF1] origin-top transition-all"
              style={{
                width: `${paperMeta.previewWidthPx}px`,
                maxWidth: '100%',
                transform: `scale(${zoomPercent / 100})`,
              }}
            >
              {docKind === 'invoice' ? (
                <InvoiceDocumentPaper
                  template={activeTemplate}
                  booking={previewBooking}
                  profile={effectivePreviewProfile}
                  cashAccounts={cashAccounts}
                  serviceCategories={serviceCategories}
                />
              ) : (
                <FinancialReportPaper
                  template={activeTemplate}
                  profile={effectivePreviewProfile}
                  report={previewReportData}
                />
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Isolated Print Host for "Uji Cetak" button */}
      <DocumentPrintPortal>
        {docKind === 'invoice' ? (
          <InvoiceDocumentPaper
            template={activeTemplate}
            booking={previewBooking}
            profile={effectivePreviewProfile}
            cashAccounts={cashAccounts}
            serviceCategories={serviceCategories}
          />
        ) : (
          <FinancialReportPaper
            template={activeTemplate}
            profile={effectivePreviewProfile}
            report={previewReportData}
          />
        )}
      </DocumentPrintPortal>
    </div>
  );
};
