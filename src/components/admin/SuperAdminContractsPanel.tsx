import React, { useState, useEffect, useCallback } from 'react';
import {
  ContractVerificationStatus,
  PlatformBillingConfig,
  SuperAdminContractListItem,
} from '../../types/mua';
import { buildAuthHeaders } from '../../lib/authSession';
import { useConfirm, useToast } from '../common/ConfirmDialog';
import { DigitalSignaturePad } from '../common/DigitalSignaturePad';
import {
  AdminFilterToolbar,
  ADMIN_SELECT_CLS,
  AdminPaginationFooter,
  PageSizeOption,
  paginateList,
} from './AdminFilterToolbar';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  FileText,
  Link2,
  Lock,
  PenTool,
  Printer,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';

interface SuperAdminContractsPanelProps {
  authToken: string;
}

type ContractFilter = 'all' | 'unsigned' | ContractVerificationStatus;

const VERIFICATION_BADGES: Record<
  'unsigned' | ContractVerificationStatus,
  { label: string; className: string }
> = {
  pending_verification: {
    label: 'Menunggu Verifikasi',
    className: 'bg-[#E6F4FF] text-[#1677FF] border-[#91CAFF]',
  },
  verified: {
    label: 'Sah & Terverifikasi',
    className: 'bg-[#F6FFED] text-[#389E0D] border-[#B7EB8F]',
  },
  rejected: {
    label: 'Ditolak (TTD Ulang)',
    className: 'bg-[#FFF1F0] text-[#CF1322] border-[#FFA39E]',
  },
  unsigned: {
    label: 'Belum Ditandatangani',
    className: 'bg-[#FFFBE6] text-[#AD6800] border-[#FFE58F]',
  },
};

function formatDateId(iso?: string): string {
  if (!iso) return '-';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.split('T')[0] || iso;
  return date.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export const SuperAdminContractsPanel: React.FC<SuperAdminContractsPanelProps> = ({
  authToken,
}) => {
  const confirm = useConfirm();
  const toast = useToast();
  const [contracts, setContracts] = useState<SuperAdminContractListItem[]>([]);
  const [billingConfig, setBillingConfig] = useState<PlatformBillingConfig>({
    bankName: 'Bank BCA',
    accountNumber: '8800123456',
    accountHolder: 'PT Aura Atelier Platform',
    providerName: 'MEDIA CREATIVE DIGITAL',
    providerTagline: 'DIGITAL SOLUTION & WEBSITE DEVELOPMENT',
    providerSignatureDataUrl: '',
  });
  const [filter, setFilter] = useState<ContractFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [processingKey, setProcessingKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Full-page detail view (Zero Popups)
  const [detailItem, setDetailItem] = useState<SuperAdminContractListItem | null>(null);
  const [verificationNotes, setVerificationNotes] = useState('');
  const [providerSigDraft, setProviderSigDraft] = useState('');
  const [showProviderSignPad, setShowProviderSignPad] = useState(false);
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  const loadContracts = useCallback(async () => {
    if (!authToken) return;
    setIsLoading(true);
    try {
      const res = await fetch('/api/super-admin/contracts', {
        credentials: 'same-origin',
        headers: buildAuthHeaders({}, authToken),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({
          type: 'err',
          text: String(data?.error || 'Gagal memuat daftar kontrak tenant.'),
        });
        return;
      }
      const list = Array.isArray(data?.contracts)
        ? (data.contracts as SuperAdminContractListItem[])
        : [];
      setContracts(list);
      setDetailItem((prev) => (prev ? list.find((c) => c.key === prev.key) || prev : null));
      if (data?.platformBilling && typeof data.platformBilling === 'object') {
        setBillingConfig(data.platformBilling as PlatformBillingConfig);
      }
    } catch {
      setBanner({
        type: 'err',
        text: 'Terjadi kesalahan jaringan saat memuat List Kontrak.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    loadContracts();
  }, [loadContracts]);

  const buildOwnerSignLink = (item: SuperAdminContractListItem): string => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams();
    params.set('tenant', item.tenantSlug || item.tenantId);
    if (item.orderId) params.set('orderId', item.orderId);
    params.set('mode', 'sign');
    return `${window.location.origin}/dashboard/tanda-tangan-owner?${params.toString()}`;
  };

  const handleCopyOwnerLink = async (item: SuperAdminContractListItem) => {
    const link = buildOwnerSignLink(item);
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedKey(item.key);
      setTimeout(() => setCopiedKey((prev) => (prev === item.key ? null : prev)), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleVerifyContract = async (item: SuperAdminContractListItem) => {
    const ok = await confirm({
      title: 'Verifikasi & Sahkan Kontrak Kerja Sama?',
      description: `Sahkan kontrak ${item.contractNumber} atas nama ${
        item.contractData.ownerName || item.tenantName
      } (${item.tenantName})? Status kontrak akan berubah menjadi Terverifikasi & Sah di arsip tenant.`,
      variant: 'primary',
      confirmLabel: 'Ya, Verifikasi & Sahkan',
      cancelLabel: 'Batal',
    });
    if (!ok) return;

    setProcessingKey(item.key);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/super-admin/contracts/${encodeURIComponent(item.key)}/verify`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
          body: JSON.stringify({
            verificationNotes: verificationNotes.trim() || undefined,
            providerSignatureDataUrl:
              providerSigDraft.trim() ||
              item.contractData.providerSignatureDataUrl ||
              billingConfig.providerSignatureDataUrl ||
              undefined,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = String(data?.error || 'Gagal memverifikasi kontrak.');
        setBanner({
          type: 'err',
          text: msg,
        });
        toast.error(msg);
        return;
      }
      if (data?.contract) {
        const updated = data.contract as SuperAdminContractListItem;
        setContracts((prev) => prev.map((c) => (c.key === item.key ? updated : c)));
        setDetailItem((prev) => (prev?.key === item.key ? updated : prev));
      }
      setShowProviderSignPad(false);
      setProviderSigDraft('');
      setVerificationNotes('');
      const okMsg = `Kontrak ${item.contractNumber} berhasil diverifikasi dan disahkan.`;
      setBanner({
        type: 'ok',
        text: okMsg,
      });
      toast.success(okMsg);
    } catch {
      const msg = 'Terjadi kesalahan jaringan saat memverifikasi kontrak.';
      setBanner({
        type: 'err',
        text: msg,
      });
      toast.error(msg);
    } finally {
      setProcessingKey(null);
    }
  };

  const handleRejectSubmit = async (
    e: React.FormEvent,
    item: SuperAdminContractListItem
  ) => {
    e.preventDefault();
    setProcessingKey(item.key);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/super-admin/contracts/${encodeURIComponent(item.key)}/reject`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
          body: JSON.stringify({ reason: rejectReason.trim() }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = String(data?.error || 'Gagal menolak kontrak.');
        setBanner({
          type: 'err',
          text: msg,
        });
        toast.error(msg);
        return;
      }
      if (data?.contract) {
        const updated = data.contract as SuperAdminContractListItem;
        setContracts((prev) => prev.map((c) => (c.key === item.key ? updated : c)));
        setDetailItem((prev) => (prev?.key === item.key ? updated : prev));
      }
      setShowRejectBox(false);
      setRejectReason('');
      const rejMsg = `Kontrak ${item.contractNumber} dikembalikan agar Owner dapat melakukan tanda tangan ulang.`;
      setBanner({
        type: 'ok',
        text: rejMsg,
      });
      toast.info(rejMsg);
    } catch {
      const msg = 'Terjadi kesalahan jaringan saat memproses penolakan kontrak.';
      setBanner({
        type: 'err',
        text: msg,
      });
      toast.error(msg);
    } finally {
      setProcessingKey(null);
    }
  };

  const pendingVerifyCount = contracts.filter(
    (c) => c.verificationStatus === 'pending_verification'
  ).length;
  const verifiedCount = contracts.filter((c) => c.verificationStatus === 'verified').length;
  const needsOwnerActionCount = contracts.filter(
    (c) => c.verificationStatus === 'unsigned' || c.verificationStatus === 'rejected'
  ).length;

  const filteredContracts = contracts.filter((c) => {
    if (filter !== 'all' && c.verificationStatus !== filter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      c.contractNumber.toLowerCase().includes(q) ||
      c.tenantName.toLowerCase().includes(q) ||
      c.tenantSlug.toLowerCase().includes(q) ||
      (c.contractData.ownerName || '').toLowerCase().includes(q) ||
      (c.invoiceCode || '').toLowerCase().includes(q) ||
      (c.serviceName || '').toLowerCase().includes(q)
    );
  });

  const {
    pagedItems: pagedContracts,
    totalPages,
    currentPage,
    startIdx,
    endIdx,
  } = paginateList(filteredContracts, pageSize, page);

  // --- FULL-PAGE CONTRACT DETAIL & VERIFICATION VIEW ---
  if (detailItem) {
    const vBadge = VERIFICATION_BADGES[detailItem.verificationStatus];
    const isBusy = processingKey === detailItem.key;
    const ownerLink = buildOwnerSignLink(detailItem);
    const hasOwnerSignature = Boolean(detailItem.contractData.clientSignatureDataUrl);
    const effectiveProviderSig =
      providerSigDraft ||
      detailItem.contractData.providerSignatureDataUrl ||
      billingConfig.providerSignatureDataUrl ||
      '';
    const providerName = billingConfig.providerName || 'MEDIA CREATIVE DIGITAL';

    return (
      <div className="max-w-6xl space-y-5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <button
            type="button"
            onClick={() => {
              setDetailItem(null);
              setShowRejectBox(false);
              setShowProviderSignPad(false);
              setRejectReason('');
              setVerificationNotes('');
              setProviderSigDraft('');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E6EBF1] hover:border-[#1677FF] text-xs font-medium text-slate-700 hover:text-[#1677FF] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke List Kontrak</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${vBadge.className}`}
            >
              {detailItem.verificationStatus === 'verified' ? (
                <ShieldCheck className="w-3.5 h-3.5" />
              ) : detailItem.verificationStatus === 'rejected' ? (
                <XCircle className="w-3.5 h-3.5" />
              ) : (
                <Clock className="w-3.5 h-3.5" />
              )}
              <span>{vBadge.label}</span>
            </span>

            <button
              type="button"
              onClick={() => window.print()}
              className="h-8 px-3 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak / PDF</span>
            </button>
          </div>
        </div>

        {banner && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 print:hidden ${
              banner.type === 'ok'
                ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#237804]'
                : 'bg-[#FFF1F0] border-[#FFA39E] text-[#A8071A]'
            }`}
          >
            <div className="flex items-center gap-2">
              {banner.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 text-[#389E0D] shrink-0" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-[#CF1322] shrink-0" />
              )}
              <span>{banner.text}</span>
            </div>
            <button type="button" onClick={() => setBanner(null)}>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Owner-Only Direct Signature Link Card */}
        <div className="bg-[#E6F4FF]/70 border border-[#91CAFF] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
          <div className="space-y-0.5 min-w-0">
            <div className="font-bold text-[#0958D9] flex items-center gap-1.5">
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span>Link Tanda Tangan Khusus Owner</span>
            </div>
            <div className="font-mono text-[11px] text-slate-700 truncate">{ownerLink}</div>
          </div>
          <button
            type="button"
            onClick={() => handleCopyOwnerLink(detailItem)}
            className="h-8 px-3 rounded-lg bg-white border border-[#91CAFF] hover:bg-[#BAE0FF]/40 text-[#1677FF] font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            {copiedKey === detailItem.key ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#389E0D]" />
                <span className="text-[#389E0D]">Link Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Salin Link Owner</span>
              </>
            )}
          </button>
        </div>

        {/* Main Detail Card */}
        <div className="bg-white rounded-2xl border border-[#E6EBF1] shadow-xs p-6 space-y-6 print:border-0 print:shadow-none print:p-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F0F0F0] pb-4">
            <div>
              <div className="font-mono font-bold text-lg text-[#0F2942]">
                {detailItem.contractNumber}
              </div>
              <div className="text-slate-600 mt-0.5">
                Tenant / Bisnis: <strong className="text-slate-900">{detailItem.tenantName}</strong> (
                {detailItem.tenantSlug})
                {detailItem.primaryDomain ? ` • ${detailItem.primaryDomain}` : ''}
              </div>
            </div>
            {detailItem.contractData.signatureHash && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1] font-mono text-[11px] font-semibold text-slate-700">
                <Lock className="w-3.5 h-3.5 text-[#1677FF]" />
                <span>{detailItem.contractData.signatureHash}</span>
              </span>
            )}
          </div>

          {/* Client & Package Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
              <div className="text-[11px] text-slate-500">Identitas Pemilik</div>
              <div className="font-bold text-slate-900 mt-0.5">
                {detailItem.contractData.ownerName || '-'}
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                WA: <span className="font-mono">{detailItem.contractData.whatsappNumber || '-'}</span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
              <div className="text-[11px] text-slate-500">Website / Bidang Usaha</div>
              <div className="font-bold text-slate-900 mt-0.5">
                {detailItem.contractData.businessName || detailItem.tenantName}
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                {detailItem.contractData.businessField || 'Wedding Decoration & Make Up Artist'}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
              <div className="text-[11px] text-slate-500">Paket &amp; Invoice Terkait</div>
              <div className="font-bold text-slate-900 mt-0.5">
                {detailItem.serviceName || 'Kontrak Kerja Sama Platform'}
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5 font-mono">
                {detailItem.invoiceCode
                  ? `${detailItem.invoiceCode} • Rp ${(detailItem.amount || 0).toLocaleString('id-ID')}`
                  : 'Tanpa Invoice Order'}
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
              <div className="text-[11px] text-slate-500">Waktu Tanda Tangan Owner</div>
              <div className="font-bold text-slate-900 mt-0.5">
                {formatDateId(detailItem.contractData.clientSignedAt)}
              </div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                {detailItem.contractData.verifiedAt
                  ? `Disahkan: ${formatDateId(detailItem.contractData.verifiedAt)}`
                  : 'Belum diverifikasi'}
              </div>
            </div>
          </div>

          {/* Digital Signatures Comparison */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="p-4 rounded-xl border border-[#E6EBF1] bg-[#FAFAFA] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-slate-700 uppercase text-[11px]">
                  Pihak Klien (Owner / Pemilik Bisnis)
                </div>
                {hasOwnerSignature && (
                  <span className="px-2 py-0.5 rounded bg-[#F6FFED] text-[#389E0D] border border-[#B7EB8F] text-[10.5px] font-semibold">
                    TTD Tercatat
                  </span>
                )}
              </div>

              {detailItem.contractData.clientSignatureDataUrl ? (
                <div className="bg-white border border-[#E6EBF1] rounded-lg p-3 flex flex-col items-center justify-center min-h-[120px]">
                  <img
                    src={detailItem.contractData.clientSignatureDataUrl}
                    alt={`TTD ${detailItem.contractData.ownerName}`}
                    className="max-h-24 w-auto object-contain"
                  />
                </div>
              ) : (
                <div className="bg-white/70 border border-dashed border-slate-300 rounded-lg p-6 text-center text-slate-400 italic">
                  Owner belum menandatangani kontrak secara digital. Kirimkan Link Tanda Tangan Khusus Owner di atas.
                </div>
              )}

              <div className="text-[11px] text-slate-600 text-center">
                {detailItem.contractData.ownerName || detailItem.tenantName}
                {detailItem.contractData.clientSignedAt
                  ? ` • Ditandatangani ${formatDateId(detailItem.contractData.clientSignedAt)}`
                  : ''}
              </div>
            </div>

            <div className="p-4 rounded-xl border border-[#E6EBF1] bg-[#FAFAFA] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold text-slate-700 uppercase text-[11px]">
                  Penyedia Layanan ({providerName})
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setProviderSigDraft(effectiveProviderSig);
                    setShowProviderSignPad((prev) => !prev);
                  }}
                  className="text-[11px] font-semibold text-[#1677FF] hover:underline inline-flex items-center gap-1 print:hidden"
                >
                  <PenTool className="w-3 h-3" />
                  <span>{effectiveProviderSig ? 'Ubah TTD Pengesahan' : 'Gambar TTD Penyedia'}</span>
                </button>
              </div>

              {showProviderSignPad ? (
                <div className="space-y-2 print:hidden">
                  <DigitalSignaturePad
                    value={providerSigDraft}
                    onChange={setProviderSigDraft}
                    height={120}
                    signerHint="Gambar tanda tangan resmi Penyedia Layanan"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowProviderSignPad(false)}
                      className="px-3 py-1 rounded border border-slate-300 bg-white text-slate-600"
                    >
                      Tutup Kanvas
                    </button>
                  </div>
                </div>
              ) : effectiveProviderSig ? (
                <div className="bg-white border border-[#E6EBF1] rounded-lg p-3 flex flex-col items-center justify-center min-h-[120px]">
                  <img
                    src={effectiveProviderSig}
                    alt={`TTD ${providerName}`}
                    className="max-h-24 w-auto object-contain"
                  />
                </div>
              ) : (
                <div className="bg-white/70 border border-dashed border-slate-300 rounded-lg p-6 text-center text-slate-400 italic">
                  Belum ada gambar tanda tangan penyedia layanan. Klik &ldquo;Gambar TTD Penyedia&rdquo; atau klik Verifikasi untuk mengesahkan.
                </div>
              )}

              <div className="text-[11px] text-slate-600 text-center">
                {detailItem.contractData.verifiedBy ||
                  detailItem.contractData.providerSignedByName ||
                  providerName}
                {detailItem.contractData.verifiedAt
                  ? ` • Sah ${formatDateId(detailItem.contractData.verifiedAt)}`
                  : ''}
              </div>
            </div>
          </div>

          {/* Super Admin Verification Status Details */}
          {detailItem.verificationStatus === 'verified' && (
            <div className="p-4 rounded-xl bg-[#F6FFED] border border-[#B7EB8F] text-[#237804] space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#389E0D]" />
                <span>Kontrak Telah Diverifikasi &amp; Sah</span>
              </div>
              <div>
                Diverifikasi oleh <strong>{detailItem.contractData.verifiedBy || 'Super Admin'}</strong> pada{' '}
                {formatDateId(detailItem.contractData.verifiedAt)}.
                {detailItem.contractData.verificationNotes
                  ? ` Catatan: ${detailItem.contractData.verificationNotes}`
                  : ''}
              </div>
            </div>
          )}

          {detailItem.verificationStatus === 'rejected' && detailItem.contractData.rejectionReason && (
            <div className="p-4 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] text-[#A8071A] space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <XCircle className="w-4 h-4 text-[#CF1322]" />
                <span>Kontrak Ditolak (Menunggu TTD Ulang Owner)</span>
              </div>
              <div>Alasan: {detailItem.contractData.rejectionReason}</div>
            </div>
          )}

          {/* Super Admin Verification Action Bar */}
          {hasOwnerSignature && (
            <div className="pt-4 border-t border-[#F0F0F0] space-y-4 print:hidden">
              {detailItem.verificationStatus !== 'verified' && (
                <div className="space-y-1.5">
                  <label className="block font-semibold text-slate-700">
                    Catatan Verifikasi (Opsional)
                  </label>
                  <input
                    type="text"
                    value={verificationNotes}
                    onChange={(e) => setVerificationNotes(e.target.value)}
                    placeholder="Contoh: Identitas & tanda tangan Owner sudah sesuai."
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setShowRejectBox((prev) => !prev)}
                  className="h-9 px-3.5 bg-white border border-[#FFA39E] text-[#CF1322] hover:bg-[#FFF1F0] rounded-lg font-medium inline-flex items-center gap-1.5"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>
                    {detailItem.verificationStatus === 'verified'
                      ? 'Batalkan Pengesahan / Minta TTD Ulang'
                      : 'Tolak / Minta TTD Ulang'}
                  </span>
                </button>

                {detailItem.verificationStatus !== 'verified' && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleVerifyContract(detailItem)}
                    className="h-9 px-4 bg-[#0F766E] hover:bg-[#0D5F59] disabled:opacity-60 text-white rounded-lg font-semibold inline-flex items-center gap-1.5 shadow-xs"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{isBusy ? 'Memproses...' : 'Verifikasi & Sahkan Kontrak'}</span>
                  </button>
                )}
              </div>

              {showRejectBox && (
                <form
                  onSubmit={(e) => handleRejectSubmit(e, detailItem)}
                  className="p-4 rounded-xl bg-[#FFF1F0]/60 border border-[#FFA39E] space-y-3"
                >
                  <label className="block font-semibold text-[#A8071A]">
                    Alasan Penolakan / Permintaan Tanda Tangan Ulang
                  </label>
                  <textarea
                    rows={2}
                    required
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Contoh: Nama pemilik belum lengkap atau tanda tangan kurang jelas."
                    className="w-full px-3 py-2 border border-[#FFA39E] rounded-lg bg-white text-slate-800 focus:outline-none focus:border-[#CF1322]"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowRejectBox(false)}
                      className="px-3.5 py-1.5 border border-slate-300 bg-white rounded-lg text-slate-700"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={isBusy}
                      className="px-4 py-1.5 bg-[#CF1322] hover:bg-[#A8071A] text-white rounded-lg font-semibold"
                    >
                      {isBusy ? 'Menyimpan...' : 'Kirim Penolakan'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // --- LIST KONTRAK TABLE VIEW ---
  return (
    <div className="max-w-6xl space-y-5">
      {/* Header & KPI Strip */}
      <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#E6EBF1] shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-base">
              <FileText className="w-4 h-4 text-[#1677FF]" />
              <span>List Kontrak Kerja Sama Tenant</span>
            </div>
            <p className="text-xs text-slate-600">
              Kelola seluruh arsip kontrak tenant, salin link tanda tangan khusus Owner, serta lakukan verifikasi dan pengesahan kontrak yang sudah ditandatangani.
            </p>
          </div>

          <button
            type="button"
            onClick={loadContracts}
            disabled={isLoading}
            className="h-9 px-3.5 text-xs text-slate-700 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg inline-flex items-center gap-1.5 self-start sm:self-center"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
            <div className="text-[11px] font-medium text-slate-500">Total Kontrak</div>
            <div className="text-lg font-bold text-slate-900 font-mono mt-0.5">
              {contracts.length}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#E6F4FF]/70 border border-[#91CAFF]/70">
            <div className="text-[11px] font-medium text-[#0958D9]">Menunggu Verifikasi</div>
            <div className="text-lg font-bold text-slate-900 font-mono mt-0.5">
              {pendingVerifyCount}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#F6FFED] border border-[#B7EB8F]">
            <div className="text-[11px] font-medium text-[#389E0D]">Sah &amp; Terverifikasi</div>
            <div className="text-lg font-bold text-slate-900 font-mono mt-0.5">
              {verifiedCount}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[#FFFBE6] border border-[#FFE58F]">
            <div className="text-[11px] font-medium text-[#AD6800]">Belum TTD / Ditolak</div>
            <div className="text-lg font-bold text-slate-900 font-mono mt-0.5">
              {needsOwnerActionCount}
            </div>
          </div>
        </div>
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            banner.type === 'ok'
              ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#237804]'
              : 'bg-[#FFF1F0] border-[#FFA39E] text-[#A8071A]'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-[#389E0D] shrink-0" />
            ) : (
              <ShieldAlert className="w-4 h-4 text-[#CF1322] shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <AdminFilterToolbar
        searchValue={searchQuery}
        onSearchChange={(val) => {
          setSearchQuery(val);
          setPage(1);
        }}
        searchPlaceholder="Cari no. kontrak, bisnis/tenant, pemilik, atau invoice..."
        filters={
          <select
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value as ContractFilter);
              setPage(1);
            }}
            className={ADMIN_SELECT_CLS}
            aria-label="Filter Status Kontrak"
          >
            <option value="all">Semua ({contracts.length})</option>
            <option value="pending_verification">
              Menunggu Verifikasi ({pendingVerifyCount})
            </option>
            <option value="verified">Terverifikasi ({verifiedCount})</option>
            <option value="unsigned">
              Belum TTD ({contracts.filter((c) => c.verificationStatus === 'unsigned').length})
            </option>
            <option value="rejected">
              Ditolak ({contracts.filter((c) => c.verificationStatus === 'rejected').length})
            </option>
          </select>
        }
        pageSize={pageSize}
        onPageSizeChange={(sz) => {
          setPageSize(sz);
          setPage(1);
        }}
        hasActiveFilters={Boolean(searchQuery.trim() || filter !== 'all')}
        onReset={() => {
          setSearchQuery('');
          setFilter('all');
          setPage(1);
        }}
        actionsRight={<span>{filteredContracts.length} kontrak</span>}
      />

      {/* Table */}
      <div className="bg-white rounded-2xl border border-[#E6EBF1] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-800">
            <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-slate-500 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3.5 w-10">No</th>
                <th className="p-3.5">Nomor Kontrak</th>
                <th className="p-3.5">Tenant &amp; Pemilik</th>
                <th className="p-3.5">Paket &amp; Invoice</th>
                <th className="p-3.5">Tgl TTD Owner</th>
                <th className="p-3.5">Status Verifikasi</th>
                <th className="p-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {pagedContracts.map((item, idx) => {
                const vBadge = VERIFICATION_BADGES[item.verificationStatus];
                return (
                  <tr key={item.key} className="hover:bg-[#FAFAFA] align-top">
                    <td className="p-3.5 text-xs font-mono text-slate-400">{startIdx + idx}</td>
                    <td className="p-3.5 whitespace-nowrap">
                      <div className="font-mono font-bold text-[#0F2942] text-xs">
                        {item.contractNumber}
                      </div>
                      {item.contractData.signatureHash && (
                        <div className="font-mono text-[10.5px] text-slate-500 mt-0.5">
                          {item.contractData.signatureHash}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5">
                      <div className="font-semibold text-slate-900">{item.tenantName}</div>
                      <div className="text-[11px] text-slate-600 mt-0.5">
                        Owner: <strong>{item.contractData.ownerName || '-'}</strong>
                        {item.contractData.whatsappNumber
                          ? ` • ${item.contractData.whatsappNumber}`
                          : ''}
                      </div>
                    </td>
                    <td className="p-3.5 text-xs">
                      <div className="font-medium text-slate-900">
                        {item.serviceName || 'Kontrak Kerja Sama'}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                        {item.invoiceCode
                          ? `${item.invoiceCode} • Rp ${(item.amount || 0).toLocaleString('id-ID')}`
                          : `Tenant: ${item.tenantSlug}`}
                      </div>
                    </td>
                    <td className="p-3.5 text-xs whitespace-nowrap text-slate-600">
                      {item.contractData.clientSignedAt
                        ? formatDateId(item.contractData.clientSignedAt)
                        : '-'}
                    </td>
                    <td className="p-3.5 space-y-1">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${vBadge.className}`}
                      >
                        {item.verificationStatus === 'verified' ? (
                          <ShieldCheck className="w-3 h-3" />
                        ) : item.verificationStatus === 'rejected' ? (
                          <XCircle className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        <span>{vBadge.label}</span>
                      </span>
                      {item.verificationStatus === 'rejected' &&
                        item.contractData.rejectionReason && (
                          <div className="text-[11px] text-[#CF1322] max-w-xs">
                            {item.contractData.rejectionReason}
                          </div>
                        )}
                    </td>
                    <td className="p-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopyOwnerLink(item)}
                          title="Salin link tanda tangan khusus Owner"
                          className="h-8 px-2.5 rounded-lg border border-[#E6EBF1] bg-white hover:border-[#91CAFF] text-slate-600 hover:text-[#1677FF] text-xs inline-flex items-center gap-1"
                        >
                          {copiedKey === item.key ? (
                            <Check className="w-3.5 h-3.5 text-[#389E0D]" />
                          ) : (
                            <Link2 className="w-3.5 h-3.5" />
                          )}
                          <span className="hidden sm:inline">
                            {copiedKey === item.key ? 'Tersalin' : 'Link Owner'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setDetailItem(item);
                            setVerificationNotes('');
                            setProviderSigDraft('');
                            setShowProviderSignPad(false);
                            setShowRejectBox(false);
                            setRejectReason('');
                          }}
                          className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 ${
                            item.verificationStatus === 'pending_verification'
                              ? 'bg-[#1677FF] hover:bg-[#0958D9] text-white shadow-xs'
                              : 'bg-white border border-[#E6EBF1] hover:border-[#1677FF] text-slate-700 hover:text-[#1677FF]'
                          }`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>
                            {item.verificationStatus === 'pending_verification'
                              ? 'Verifikasi'
                              : 'Detail'}
                          </span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredContracts.length === 0 && (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-xs text-slate-500">
                    {isLoading
                      ? 'Memuat daftar kontrak...'
                      : 'Belum ada kontrak yang sesuai dengan filter saat ini.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <AdminPaginationFooter
          totalItems={filteredContracts.length}
          startIdx={startIdx}
          endIdx={endIdx}
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
};
