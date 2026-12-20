import React, { useState, useEffect, useCallback } from 'react';
import {
  PlatformBillingConfig,
  SubscriptionOrderStatus,
  TenantRecord,
  TenantSubscriptionOrder,
} from '../../types/mua';
import { buildAuthHeaders } from '../../lib/authSession';
import { readAndCompressImage, uploadMediaAsset } from '../../lib/imageUpload';
import { useConfirm, useToast } from '../common/ConfirmDialog';
import { DigitalSignaturePad } from '../common/DigitalSignaturePad';
import { sortByNewestCodeOrDate } from '../../lib/documentCodes';
import { getSafeHref } from '../../lib/safeUrl';
import {
  AdminFilterToolbar,
  ADMIN_SELECT_CLS,
  AdminPaginationFooter,
  PageSizeOption,
  paginateList,
} from './AdminFilterToolbar';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Clock,
  Receipt,
  RefreshCw,
  ShieldAlert,
  Building2,
  Calendar,
  Landmark,
  Eye,
  X,
  CreditCard,
  Save,
  ChevronDown,
  ChevronUp,
  Upload,
  QrCode,
  Sparkles,
  FileText,
  PenTool,
} from 'lucide-react';

interface SubscriptionOrdersPanelProps {
  authToken: string;
  onActivated?: (updatedTenant?: TenantRecord) => void;
}

const STATUS_BADGES: Record<
  SubscriptionOrderStatus,
  { label: string; className: string }
> = {
  pending_payment: {
    label: 'Menunggu Pembayaran',
    className: 'bg-[#FFFBE6] text-[#AD6800] border-[#FFE58F]',
  },
  waiting_confirmation: {
    label: 'Menunggu Konfirmasi',
    className: 'bg-[#E6F4FF] text-[#1677FF] border-[#91CAFF]',
  },
  trial_active: {
    label: 'Trial DP (Menunggu Lunas)',
    className: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  confirmed: {
    label: 'Aktif Penuh & Lunas',
    className: 'bg-[#F6FFED] text-[#389E0D] border-[#B7EB8F]',
  },
  rejected: {
    label: 'Ditolak',
    className: 'bg-[#FFF1F0] text-[#CF1322] border-[#FFA39E]',
  },
};

const METHOD_LABELS: Record<TenantSubscriptionOrder['paymentMethod'], string> = {
  transfer_bank: 'Transfer Bank',
  qris: 'QRIS',
  virtual_account: 'Virtual Account',
};

const STAGE_LABELS: Record<'dp' | 'pelunasan' | 'full', string> = {
  dp: 'Pembayaran DP',
  pelunasan: 'Pelunasan Sisa',
  full: 'Bayar Penuh (100%)',
};

export const SubscriptionOrdersPanel: React.FC<SubscriptionOrdersPanelProps> = ({
  authToken,
  onActivated,
}) => {
  const confirm = useConfirm();
  const toast = useToast();
  const [orders, setOrders] = useState<TenantSubscriptionOrder[]>([]);
  const [billingConfig, setBillingConfig] = useState<PlatformBillingConfig>({
    bankName: 'Bank BCA',
    accountNumber: '8800123456',
    accountHolder: 'PT Aura Atelier Platform',
    qrisImageUrl: '',
    qrisNote: '',
    whatsappContact: '',
    dpPercentage: 30,
    trialDays: 3,
    providerName: 'MEDIA CREATIVE DIGITAL',
    providerTagline: 'DIGITAL SOLUTION & WEBSITE DEVELOPMENT',
    providerSignatureDataUrl: '',
  });
  const [statusFilter, setStatusFilter] = useState<'all' | SubscriptionOrderStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [showBillingForm, setShowBillingForm] = useState(false);
  const [isSavingBilling, setIsSavingBilling] = useState(false);
  const [isUploadingQris, setIsUploadingQris] = useState(false);

  // Full-page detail view (no modal popups)
  const [detailOrder, setDetailOrder] = useState<TenantSubscriptionOrder | null>(null);
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [orderProviderSigDraft, setOrderProviderSigDraft] = useState('');
  const [showProviderSignPad, setShowProviderSignPad] = useState(false);

  const loadOrders = useCallback(async () => {
    if (!authToken) return;
    setIsLoading(true);
    try {
      const res = await fetch('/api/super-admin/subscription-orders', {
        credentials: 'same-origin',
        headers: buildAuthHeaders({}, authToken),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({
          type: 'err',
          text: String(data?.error || 'Gagal memuat daftar tagihan checkout tenant.'),
        });
        return;
      }
      const fetchedOrders = Array.isArray(data?.orders)
        ? (data.orders as TenantSubscriptionOrder[])
        : [];
      setOrders(fetchedOrders);
      setDetailOrder((prev) =>
        prev ? fetchedOrders.find((o) => o.id === prev.id) || prev : null
      );
      if (data?.platformBilling && typeof data.platformBilling === 'object') {
        const b = data.platformBilling as PlatformBillingConfig;
        setBillingConfig({
          bankName: b.bankName || 'Bank BCA',
          accountNumber: b.accountNumber || '',
          accountHolder: b.accountHolder || '',
          qrisImageUrl: b.qrisImageUrl || '',
          qrisNote: b.qrisNote || '',
          whatsappContact: b.whatsappContact || '',
          dpPercentage: b.dpPercentage ?? 30,
          trialDays: b.trialDays ?? 3,
          providerName: b.providerName || 'MEDIA CREATIVE DIGITAL',
          providerTagline: b.providerTagline || 'DIGITAL SOLUTION & WEBSITE DEVELOPMENT',
          providerSignatureDataUrl: b.providerSignatureDataUrl || '',
        });
      }
    } catch {
      setBanner({
        type: 'err',
        text: 'Gagal menghubungi server untuk memuat data tagihan langganan tenant.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleApproveOrder = async (order: TenantSubscriptionOrder) => {
    const hasPending = (order.paymentHistory || []).some(
      (p) => p.status === 'waiting_confirmation'
    );
    const waitingPay = (order.paymentHistory || []).find(
      (p) => p.status === 'waiting_confirmation'
    );
    const isDpApproval =
      waitingPay?.stage === 'dp' ||
      (!waitingPay &&
        order.paymentPlan === 'dp' &&
        (order.paidAmount || 0) <= 0);
    const trialDays = order.trialDays || billingConfig.trialDays || 3;

    const ok = await confirm({
      title: isDpApproval
        ? `Konfirmasi DP & Aktifkan Trial ${trialDays} Hari?`
        : 'Konfirmasi Pelunasan & Aktifkan Layanan Penuh?',
      description: isDpApproval
        ? `Setujui pembayaran DP untuk ${order.invoiceCode} (${order.tenantName})? Tenant akan masuk sesi Trial ${trialDays} Hari sampai pelunasan sisa tagihan.`
        : `Setujui pembayaran ${order.invoiceCode} (${order.tenantName}) dan aktifkan paket "${order.serviceName}" selama ${order.durationCount || 1} ${order.billingCycle === 'yearly' ? 'tahun' : 'bulan'} penuh sejak hari ini?`,
      variant: 'primary',
      confirmLabel: 'Ya, Konfirmasi',
      cancelLabel: 'Tidak',
    });
    if (!ok) return;

    if (!hasPending && order.status === 'pending_payment') {
      // Allow admin manual approval of pending_payment as well
    }

    setProcessingId(order.id);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/super-admin/subscription-orders/${encodeURIComponent(order.id)}/approve`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
          body: JSON.stringify({}),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = String(data?.error || 'Gagal mengonfirmasi pembayaran dan mengaktifkan layanan.');
        setBanner({
          type: 'err',
          text: msg,
        });
        toast.error(msg);
        return;
      }
      if (data?.order) {
        const updatedOrder = data.order as TenantSubscriptionOrder;
        setOrders((prev) => prev.map((o) => (o.id === order.id ? updatedOrder : o)));
        setDetailOrder((prev) => (prev?.id === order.id ? updatedOrder : prev));
      }
      onActivated?.(data?.tenant as TenantRecord | undefined);
      const okMsg = isDpApproval
        ? `Pembayaran DP ${order.invoiceCode} terkonfirmasi. Tenant "${order.tenantName}" memasuki sesi Trial ${trialDays} Hari hingga pelunasan.`
        : `Pembayaran lunas ${order.invoiceCode} terkonfirmasi. Layanan "${order.serviceName}" aktif penuh untuk "${order.tenantName}".`;
      setBanner({
        type: 'ok',
        text: okMsg,
      });
      toast.success(okMsg);
    } catch {
      const msg = 'Terjadi kesalahan jaringan saat mengonfirmasi pembayaran.';
      setBanner({
        type: 'err',
        text: msg,
      });
      toast.error(msg);
    } finally {
      setProcessingId(null);
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent, targetOrder: TenantSubscriptionOrder) => {
    e.preventDefault();
    setProcessingId(targetOrder.id);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/super-admin/subscription-orders/${encodeURIComponent(targetOrder.id)}/reject`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
          body: JSON.stringify({ reason: rejectReason.trim() }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = String(data?.error || 'Gagal menolak konfirmasi pembayaran.');
        setBanner({
          type: 'err',
          text: msg,
        });
        toast.error(msg);
        return;
      }
      if (data?.order) {
        const updatedOrder = data.order as TenantSubscriptionOrder;
        setOrders((prev) => prev.map((o) => (o.id === targetOrder.id ? updatedOrder : o)));
        setDetailOrder((prev) => (prev?.id === targetOrder.id ? updatedOrder : prev));
      }
      const rejectMsg = `Pembayaran ${targetOrder.invoiceCode} ditolak agar tenant dapat mengirim ulang bukti pembayaran yang valid.`;
      setBanner({
        type: 'ok',
        text: rejectMsg,
      });
      toast.info(`Pembayaran ${targetOrder.invoiceCode} ditolak.`);
      setShowRejectBox(false);
      setRejectReason('');
    } catch {
      const msg = 'Terjadi kesalahan jaringan saat memproses penolakan.';
      setBanner({
        type: 'err',
        text: msg,
      });
      toast.error(msg);
    } finally {
      setProcessingId(null);
    }
  };

  const handleQrisFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingQris(true);
    setBanner(null);
    try {
      const uploaded = await uploadMediaAsset(file, {
        folder: 'misc',
        maxWidth: 900,
        quality: 0.9,
        authToken,
      });
      setBillingConfig((prev) => ({ ...prev, qrisImageUrl: uploaded.url }));
      setBanner({
        type: 'ok',
        text: 'Gambar QRIS berhasil diunggah. Klik "Simpan Pengaturan" untuk menerbitkan ke halaman checkout tenant.',
      });
    } catch {
      try {
        const compressed = await readAndCompressImage(file, 900, 0.88, true);
        setBillingConfig((prev) => ({ ...prev, qrisImageUrl: compressed }));
        setBanner({
          type: 'ok',
          text: 'Gambar QRIS siap digunakan. Klik "Simpan Pengaturan" untuk menyimpan perubahan.',
        });
      } catch (err: unknown) {
        setBanner({
          type: 'err',
          text: err instanceof Error ? err.message : 'Gagal memproses gambar QRIS.',
        });
      }
    } finally {
      setIsUploadingQris(false);
      e.target.value = '';
    }
  };

  const handleSaveBillingConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await confirm({
      title: 'Simpan Pengaturan Billing Platform?',
      description: 'Pengaturan rekening, minimal DP, masa Trial, dan tanda tangan penyedia akan diperbarui.',
      confirmLabel: 'Ya, Simpan',
      cancelLabel: 'Tidak',
      variant: 'primary',
    });
    if (!ok) return;
    setIsSavingBilling(true);
    setBanner(null);
    try {
      const res = await fetch('/api/super-admin/platform-billing', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
        body: JSON.stringify({
          ...billingConfig,
          qrisImageUrl: billingConfig.qrisImageUrl || '',
          providerSignatureDataUrl: billingConfig.providerSignatureDataUrl || '',
          dpPercentage: Math.max(1, Math.min(100, Math.round(Number(billingConfig.dpPercentage) || 30))),
          trialDays: Math.max(1, Math.min(30, Math.round(Number(billingConfig.trialDays) || 3))),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = String(data?.error || 'Gagal menyimpan pengaturan platform.');
        setBanner({
          type: 'err',
          text: msg,
        });
        toast.error(msg);
        return;
      }
      if (data?.platformBilling) {
        const saved = data.platformBilling as PlatformBillingConfig;
        setBillingConfig({
          bankName: saved.bankName || 'Bank BCA',
          accountNumber: saved.accountNumber || '',
          accountHolder: saved.accountHolder || '',
          qrisImageUrl: saved.qrisImageUrl || '',
          qrisNote: saved.qrisNote || '',
          whatsappContact: saved.whatsappContact || '',
          dpPercentage: saved.dpPercentage ?? 30,
          trialDays: saved.trialDays ?? 3,
          providerName: saved.providerName || 'MEDIA CREATIVE DIGITAL',
          providerTagline: saved.providerTagline || 'DIGITAL SOLUTION & WEBSITE DEVELOPMENT',
          providerSignatureDataUrl: saved.providerSignatureDataUrl || '',
        });
      }
      const successMsg =
        'Pengaturan rekening, minimal DP, Trial, & tanda tangan digital penyedia berhasil disimpan.';
      setBanner({
        type: 'ok',
        text: successMsg,
      });
      toast.success('Pengaturan billing platform berhasil disimpan.');
      setShowBillingForm(false);
    } catch {
      const msg = 'Terjadi kesalahan jaringan saat menyimpan pengaturan platform.';
      setBanner({
        type: 'err',
        text: msg,
      });
      toast.error(msg);
    } finally {
      setIsSavingBilling(false);
    }
  };

  const handleSignOrderContractAsProvider = async (
    targetOrder: TenantSubscriptionOrder,
    sigUrl: string
  ) => {
    if (!sigUrl.trim()) {
      setBanner({
        type: 'err',
        text: 'Gambar tanda tangan penyedia layanan wajib diisi terlebih dahulu.',
      });
      return;
    }
    const ok = await confirm({
      title: 'Simpan Tanda Tangan Penyedia Layanan?',
      description: `Tanda tangan digital akan dibubuhkan pada kontrak ${targetOrder.invoiceCode}.`,
      confirmLabel: 'Ya, Simpan',
      cancelLabel: 'Tidak',
      variant: 'primary',
    });
    if (!ok) return;
    setProcessingId(targetOrder.id);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/super-admin/subscription-orders/${encodeURIComponent(
          targetOrder.id
        )}/sign-contract`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
          body: JSON.stringify({ providerSignatureDataUrl: sigUrl }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = String(data?.error || 'Gagal menyimpan pengesahan kontrak penyedia layanan.');
        setBanner({
          type: 'err',
          text: msg,
        });
        toast.error(msg);
        return;
      }
      if (data?.order) {
        const updatedOrder = data.order as TenantSubscriptionOrder;
        setOrders((prev) => prev.map((o) => (o.id === targetOrder.id ? updatedOrder : o)));
        setDetailOrder((prev) => (prev?.id === targetOrder.id ? updatedOrder : prev));
      }
      setShowProviderSignPad(false);
      setOrderProviderSigDraft('');
      const successMsg = `Tanda tangan digital Penyedia Layanan berhasil dibubuhkan pada kontrak ${targetOrder.invoiceCode}.`;
      setBanner({
        type: 'ok',
        text: successMsg,
      });
      toast.success(successMsg);
    } catch {
      const msg = 'Terjadi kesalahan jaringan saat menyimpan tanda tangan penyedia layanan.';
      setBanner({
        type: 'err',
        text: msg,
      });
      toast.error(msg);
    } finally {
      setProcessingId(null);
    }
  };

  const waitingCount = orders.filter((o) => o.status === 'waiting_confirmation').length;
  const trialCount = orders.filter((o) => o.status === 'trial_active').length;
  const confirmedCount = orders.filter((o) => o.status === 'confirmed').length;

  const filteredOrders = sortByNewestCodeOrDate(
    orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        o.invoiceCode.toLowerCase().includes(q) ||
        o.tenantName.toLowerCase().includes(q) ||
        o.serviceName.toLowerCase().includes(q) ||
        (o.paymentSenderName || '').toLowerCase().includes(q)
      );
    }),
    (o) => o.invoiceCode
  );

  const {
    pagedItems: pagedOrders,
    totalPages,
    currentPage,
    startIdx,
    endIdx,
  } = paginateList(filteredOrders, pageSize, page);

  // --- FULL-PAGE DETAIL & VERIFICATION VIEW (NO POPUP) ---
  if (detailOrder) {
    const badge = STATUS_BADGES[detailOrder.status];
    const isBusy = processingId === detailOrder.id;
    const paidAmount = detailOrder.paidAmount ?? (detailOrder.status === 'confirmed' ? detailOrder.amount : 0);
    const remainingAmount =
      detailOrder.remainingAmount ?? Math.max(0, detailOrder.amount - paidAmount);
    const history = detailOrder.paymentHistory || [];
    const canApproveOrReject =
      detailOrder.status !== 'confirmed' || remainingAmount > 0;

    return (
      <div className="max-w-5xl space-y-5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setDetailOrder(null);
              setShowRejectBox(false);
              setRejectReason('');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E6EBF1] hover:border-[#1677FF] text-xs font-medium text-slate-700 hover:text-[#1677FF] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Kembali ke Daftar Tagihan Tenant</span>
          </button>

          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border ${badge.className}`}
          >
            {detailOrder.status === 'confirmed' ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : detailOrder.status === 'rejected' ? (
              <XCircle className="w-3.5 h-3.5" />
            ) : detailOrder.status === 'trial_active' ? (
              <Sparkles className="w-3.5 h-3.5" />
            ) : (
              <Clock className="w-3.5 h-3.5" />
            )}
            <span>{badge.label}</span>
          </span>
        </div>

        {banner && (
          <div
            className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
              banner.type === 'ok'
                ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#237804]'
                : 'bg-[#FFF1F0] border-[#FFA39E] text-[#A8071A]'
            }`}
          >
            <span>{banner.text}</span>
            <button type="button" onClick={() => setBanner(null)}>
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs p-5 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F0F0F0] pb-4">
            <div>
              <div className="font-mono font-bold text-lg text-[#1677FF]">
                {detailOrder.invoiceCode}
              </div>
              <div className="text-slate-500 mt-0.5">
                Tenant / Bisnis: <strong className="text-slate-900">{detailOrder.tenantName}</strong> ({detailOrder.tenantSlug})
              </div>
            </div>
            <div className="text-left sm:text-right">
              <div className="text-[11px] text-slate-500">Total Kontrak Langganan</div>
              <div className="text-xl font-bold font-mono text-slate-900">
                Rp {detailOrder.amount.toLocaleString('id-ID')}
              </div>
            </div>
          </div>

          {/* Summary Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1]">
              <div className="text-[11px] text-slate-500">Layanan &amp; Durasi</div>
              <div className="font-semibold text-slate-900 mt-0.5">{detailOrder.serviceName}</div>
              <div className="text-[11px] text-slate-600 mt-0.5">
                {detailOrder.durationCount || 1}{' '}
                {detailOrder.billingCycle === 'yearly' ? 'Tahun' : 'Bulan'} &bull; Skema{' '}
                <strong>{detailOrder.paymentPlan === 'dp' ? `DP ${detailOrder.dpPercentage || 30}%` : 'Lunas 100%'}</strong>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#F6FFED] border border-[#B7EB8F]">
              <div className="text-[11px] text-[#389E0D]">Total Terkonfirmasi Masuk</div>
              <div className="font-mono font-bold text-base text-[#237804] mt-0.5">
                Rp {paidAmount.toLocaleString('id-ID')}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#FFFBE6] border border-[#FFE58F]">
              <div className="text-[11px] text-[#AD6800]">Sisa Tagihan Pelunasan</div>
              <div className="font-mono font-bold text-base text-[#AD6800] mt-0.5">
                Rp {remainingAmount.toLocaleString('id-ID')}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#E6F4FF] border border-[#91CAFF]">
              <div className="text-[11px] text-[#0958D9]">Masa Berlaku / Trial</div>
              <div className="font-mono font-semibold text-[#0958D9] mt-0.5">
                {detailOrder.status === 'trial_active' && detailOrder.trialEndsAt
                  ? `Trial s/d ${detailOrder.trialEndsAt.split('T')[0]}`
                  : detailOrder.activatedExpiresAt
                  ? `Aktif s/d ${detailOrder.activatedExpiresAt.split('T')[0]}`
                  : 'Menunggu Konfirmasi'}
              </div>
            </div>
          </div>

          {/* Payment Proof Image */}
          {detailOrder.paymentReceiptUrl && (
            <div className="space-y-2">
              <div className="font-semibold text-slate-800">Bukti Transfer Terakhir</div>
              <div className="rounded-xl border border-[#E6EBF1] bg-[#FAFAFA] p-4 flex justify-center">
                <img
                  src={detailOrder.paymentReceiptUrl}
                  alt={`Bukti ${detailOrder.invoiceCode}`}
                  className="max-h-[420px] w-auto object-contain rounded-lg"
                />
              </div>
            </div>
          )}

          {/* Termin Payment History */}
          <div className="space-y-2.5">
            <div className="font-semibold text-slate-800">
              Riwayat Pembayaran Termin Tenant ({history.length})
            </div>
            <div className="border border-[#E6EBF1] rounded-xl overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-slate-500 uppercase text-[10.5px]">
                  <tr>
                    <th className="p-3">Tanggal</th>
                    <th className="p-3">Tahap</th>
                    <th className="p-3">Nominal</th>
                    <th className="p-3">Metode &amp; Pengirim</th>
                    <th className="p-3">Bukti</th>
                    <th className="p-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {history.map((pay) => (
                    <tr key={pay.id}>
                      <td className="p-3 font-mono whitespace-nowrap">
                        {pay.submittedAt.split('T')[0]}
                      </td>
                      <td className="p-3 font-semibold text-slate-800">
                        {STAGE_LABELS[pay.stage]}
                      </td>
                      <td className="p-3 font-mono font-bold text-slate-900 whitespace-nowrap">
                        Rp {pay.amount.toLocaleString('id-ID')}
                      </td>
                      <td className="p-3 text-slate-600">
                        {METHOD_LABELS[pay.paymentMethod]}
                        {pay.paymentSenderName ? ` · ${pay.paymentSenderName}` : ''}
                        {pay.paymentBankName ? ` (${pay.paymentBankName})` : ''}
                      </td>
                      <td className="p-3">
                        {getSafeHref(pay.paymentReceiptUrl) ? (
                          <a
                            href={getSafeHref(pay.paymentReceiptUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#1677FF] font-semibold hover:underline inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Buka Bukti</span>
                          </a>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="p-3">
                        {pay.status === 'confirmed' ? (
                          <span className="px-2 py-0.5 rounded bg-[#F6FFED] text-[#389E0D] border border-[#B7EB8F] text-[10.5px] font-semibold">
                            Terkonfirmasi
                          </span>
                        ) : pay.status === 'rejected' ? (
                          <span className="px-2 py-0.5 rounded bg-[#FFF1F0] text-[#CF1322] border border-[#FFA39E] text-[10.5px] font-semibold">
                            Ditolak
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF] text-[10.5px] font-semibold">
                            Menunggu Verifikasi
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {history.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-4 text-center text-slate-400">
                        Tenant belum mengirimkan bukti pembayaran.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Contract & Digital Signatures Summary */}
          <div className="p-4 rounded-xl border border-[#E6EBF1] bg-[#FAFAFA] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-slate-800">
                <FileText className="w-4 h-4 text-[#1677FF]" />
                <span>Lembar Persetujuan &amp; Tanda Tangan Digital Kontrak</span>
              </div>
              {detailOrder.contractData?.signatureHash && (
                <span className="font-mono text-[10.5px] px-2 py-0.5 rounded bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]">
                  {detailOrder.contractData.signatureHash}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3 rounded-lg bg-white border border-[#E6EBF1] space-y-2">
                <div className="text-[11px] font-semibold text-slate-500">
                  Pihak Klien ({detailOrder.contractData?.ownerName || detailOrder.tenantName})
                </div>
                {detailOrder.contractData?.clientSignatureDataUrl ? (
                  <>
                    <img
                      src={detailOrder.contractData.clientSignatureDataUrl}
                      alt="Tanda Tangan Digital Klien"
                      className="h-20 w-auto object-contain bg-white border border-slate-100 rounded p-1"
                    />
                    <div className="text-[10.5px] text-[#389E0D] font-medium">
                      Ditandatangani{' '}
                      {detailOrder.contractData.clientSignedAt?.split('T')[0] || '-'} &bull;{' '}
                      {detailOrder.contractData.whatsappNumber || '-'}
                    </div>
                  </>
                ) : (
                  <div className="text-[11px] text-slate-400 italic py-4">
                    Klien belum menandatangani kontrak secara digital.
                  </div>
                )}
              </div>

              <div className="p-3 rounded-lg bg-white border border-[#E6EBF1] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-semibold text-slate-500">
                    Penyedia Layanan ({billingConfig.providerName || 'Media Creative Digital'})
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOrderProviderSigDraft(
                        detailOrder.contractData?.providerSignatureDataUrl ||
                          billingConfig.providerSignatureDataUrl ||
                          ''
                      );
                      setShowProviderSignPad((prev) => !prev);
                    }}
                    className="text-[11px] font-semibold text-[#1677FF] hover:underline inline-flex items-center gap-1"
                  >
                    <PenTool className="w-3 h-3" />
                    <span>
                      {detailOrder.contractData?.providerSignatureDataUrl
                        ? 'Perbarui TTD'
                        : 'Bubuhkan TTD Penyedia'}
                    </span>
                  </button>
                </div>

                {detailOrder.contractData?.providerSignatureDataUrl ? (
                  <>
                    <img
                      src={detailOrder.contractData.providerSignatureDataUrl}
                      alt="Tanda Tangan Penyedia Layanan"
                      className="h-20 w-auto object-contain bg-white border border-slate-100 rounded p-1"
                    />
                    <div className="text-[10.5px] text-[#389E0D] font-medium">
                      Disahkan {detailOrder.contractData.providerSignedAt?.split('T')[0] || '-'} oleh{' '}
                      {detailOrder.contractData.providerSignedByName || 'Media Creative Digital'}
                    </div>
                  </>
                ) : (
                  <div className="text-[11px] text-slate-400 italic py-4">
                    Belum ada tanda tangan penyedia pada kontrak ini.
                  </div>
                )}
              </div>
            </div>

            {showProviderSignPad && (
              <div className="p-3.5 rounded-xl bg-white border border-[#91CAFF] space-y-3">
                <div className="font-semibold text-slate-800">
                  Bubuhkan Tanda Tangan Digital Penyedia Layanan
                </div>
                <DigitalSignaturePad
                  value={orderProviderSigDraft}
                  onChange={setOrderProviderSigDraft}
                  height={130}
                  signerHint="Gambar tanda tangan resmi Penyedia Layanan di sini"
                />
                <div className="flex flex-wrap justify-end gap-2">
                  {billingConfig.providerSignatureDataUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        handleSignOrderContractAsProvider(
                          detailOrder,
                          billingConfig.providerSignatureDataUrl || ''
                        )
                      }
                      disabled={isBusy}
                      className="px-3 py-1.5 rounded-lg border border-[#91CAFF] bg-[#E6F4FF] text-[#1677FF] font-semibold"
                    >
                      Gunakan TTD Default Platform
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowProviderSignPad(false)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-600"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={isBusy || !orderProviderSigDraft}
                    onClick={() =>
                      handleSignOrderContractAsProvider(detailOrder, orderProviderSigDraft)
                    }
                    className="px-3.5 py-1.5 rounded-lg bg-[#1677FF] text-white font-semibold disabled:opacity-50"
                  >
                    Simpan TTD Penyedia
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Action Bar & Inline Reject Box */}
          {canApproveOrReject && (
            <div className="pt-3 border-t border-[#F0F0F0] space-y-4">
              <div className="flex flex-wrap items-center justify-end gap-2">
                {detailOrder.status === 'waiting_confirmation' && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setShowRejectBox((prev) => !prev)}
                    className="h-9 px-3.5 bg-white border border-[#FFA39E] text-[#CF1322] hover:bg-[#FFF1F0] rounded-lg font-medium inline-flex items-center gap-1.5"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Tolak Pembayaran</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleApproveOrder(detailOrder)}
                  className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-60 text-white rounded-lg font-semibold inline-flex items-center gap-1.5 shadow-xs"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {isBusy
                      ? 'Memproses...'
                      : detailOrder.paymentPlan === 'dp' && paidAmount <= 0
                      ? `Konfirmasi DP & Aktifkan Trial ${detailOrder.trialDays || 3} Hari`
                      : 'Konfirmasi & Aktifkan Paket Penuh'}
                  </span>
                </button>
              </div>

              {showRejectBox && (
                <form
                  onSubmit={(e) => handleRejectSubmit(e, detailOrder)}
                  className="p-4 rounded-xl bg-[#FFF1F0]/60 border border-[#FFA39E] space-y-3"
                >
                  <label className="block font-semibold text-[#A8071A]">
                    Alasan Penolakan Pembayaran
                  </label>
                  <textarea
                    rows={2}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Contoh: Nominal transfer belum sesuai atau bukti transfer terpotong."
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

  return (
    <div className="max-w-6xl space-y-5">
      {/* Header & Metrics */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-slate-900 font-semibold text-base">
              <Receipt className="w-4 h-4 text-[#1677FF]" />
              <span>Checkout &amp; Konfirmasi Pembayaran Tenant</span>
            </div>
            <p className="text-xs text-slate-600">
              Verifikasi pembayaran DP maupun Pelunasan dari tenant. Saat DP dikonfirmasi, tenant otomatis masuk masa Trial {billingConfig.trialDays || 3} Hari sampai pelunasan lunas aktif penuh.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowBillingForm((prev) => !prev)}
              className="h-9 px-3.5 text-xs font-medium text-[#1677FF] bg-[#E6F4FF] border border-[#91CAFF] hover:bg-[#BAE0FF] rounded-lg inline-flex items-center gap-1.5 transition-colors"
            >
              <Landmark className="w-3.5 h-3.5" />
              <span>Rekening &amp; Aturan DP/Trial</span>
              {showBillingForm ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={loadOrders}
              disabled={isLoading}
              className="h-9 px-3 text-xs text-slate-700 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Muat Ulang</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          <div className="p-3 rounded-lg bg-[#E6F4FF]/70 border border-[#91CAFF]/70">
            <div className="text-[11px] font-medium text-[#0958D9]">Menunggu Konfirmasi</div>
            <div className="text-lg font-bold text-slate-900 font-mono mt-0.5">{waitingCount}</div>
          </div>
          <div className="p-3 rounded-lg bg-purple-50 border border-purple-200">
            <div className="text-[11px] font-medium text-purple-700">Trial DP ({billingConfig.trialDays || 3} Hari)</div>
            <div className="text-lg font-bold text-slate-900 font-mono mt-0.5">{trialCount}</div>
          </div>
          <div className="p-3 rounded-lg bg-[#F6FFED] border border-[#B7EB8F]">
            <div className="text-[11px] font-medium text-[#389E0D]">Aktif Penuh (Lunas)</div>
            <div className="text-lg font-bold text-slate-900 font-mono mt-0.5">{confirmedCount}</div>
          </div>
          <div className="p-3 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1]">
            <div className="text-[11px] font-medium text-slate-500">Min. DP Platform</div>
            <div className="text-lg font-bold text-slate-900 font-mono mt-0.5">
              {billingConfig.dpPercentage ?? 30}%
            </div>
          </div>
        </div>
      </div>

      {/* Collapsible Platform Billing Settings */}
      {showBillingForm && (
        <form
          onSubmit={handleSaveBillingConfig}
          className="bg-white p-5 rounded-xl border border-[#91CAFF] shadow-xs space-y-4 text-xs"
        >
          <div className="flex items-center justify-between gap-2 border-b border-[#F0F0F0] pb-3">
            <div className="flex items-center gap-2 font-semibold text-slate-900 text-sm">
              <Landmark className="w-4 h-4 text-[#1677FF]" />
              <span>Pengaturan Rekening, DP &amp; Sesi Trial Platform</span>
            </div>
            <button
              type="button"
              onClick={() => setShowBillingForm(false)}
              className="text-slate-400 hover:text-slate-700"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nama Bank / Channel *</label>
              <input
                type="text"
                required
                value={billingConfig.bankName}
                onChange={(e) =>
                  setBillingConfig((prev) => ({ ...prev, bankName: e.target.value }))
                }
                placeholder="Bank BCA"
                className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nomor Rekening / VA *</label>
              <input
                type="text"
                required
                value={billingConfig.accountNumber}
                onChange={(e) =>
                  setBillingConfig((prev) => ({ ...prev, accountNumber: e.target.value }))
                }
                placeholder="8800123456"
                className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 font-mono focus:outline-none focus:border-[#1677FF]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Atas Nama *</label>
              <input
                type="text"
                required
                value={billingConfig.accountHolder}
                onChange={(e) =>
                  setBillingConfig((prev) => ({ ...prev, accountHolder: e.target.value }))
                }
                placeholder="PT Aura Atelier Platform"
                className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Persentase DP (%) *
              </label>
              <input
                type="number"
                required
                min={1}
                max={100}
                value={billingConfig.dpPercentage ?? 30}
                onChange={(e) =>
                  setBillingConfig((prev) => ({
                    ...prev,
                    dpPercentage: Math.max(1, Math.min(100, Number(e.target.value) || 30)),
                  }))
                }
                className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 font-mono focus:outline-none focus:border-[#1677FF]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Durasi Trial Setelah DP (Hari) *
              </label>
              <input
                type="number"
                required
                min={1}
                max={30}
                value={billingConfig.trialDays ?? 3}
                onChange={(e) =>
                  setBillingConfig((prev) => ({
                    ...prev,
                    trialDays: Math.max(1, Math.min(30, Number(e.target.value) || 3)),
                  }))
                }
                className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 font-mono focus:outline-none focus:border-[#1677FF]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                WhatsApp Admin Platform
              </label>
              <input
                type="text"
                value={billingConfig.whatsappContact || ''}
                onChange={(e) =>
                  setBillingConfig((prev) => ({ ...prev, whatsappContact: e.target.value }))
                }
                placeholder="6281234567890"
                className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 font-mono focus:outline-none focus:border-[#1677FF]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Catatan QRIS / Transfer
              </label>
              <input
                type="text"
                value={billingConfig.qrisNote || ''}
                onChange={(e) =>
                  setBillingConfig((prev) => ({ ...prev, qrisNote: e.target.value }))
                }
                placeholder="Cantumkan kode invoice..."
                className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
              />
            </div>
          </div>

          {/* QRIS Image Upload Section */}
          <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                <QrCode className="w-4 h-4 text-[#1677FF]" />
                <span>Gambar QRIS Pembayaran SaaS (Opsional)</span>
              </div>
              {billingConfig.qrisImageUrl && (
                <button
                  type="button"
                  onClick={() => setBillingConfig((prev) => ({ ...prev, qrisImageUrl: '' }))}
                  className="text-[11px] font-medium text-[#CF1322] hover:underline"
                >
                  Hapus Gambar QRIS
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              {billingConfig.qrisImageUrl ? (
                <div className="w-28 h-28 rounded-lg border border-[#E6EBF1] bg-white p-1.5 flex items-center justify-center shrink-0">
                  <img
                    src={billingConfig.qrisImageUrl}
                    alt="QRIS Pembayaran SaaS"
                    className="max-w-full max-h-full object-contain rounded"
                  />
                </div>
              ) : (
                <div className="w-28 h-28 rounded-lg border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center text-slate-400 shrink-0">
                  <QrCode className="w-7 h-7 mb-1 opacity-60" />
                  <span className="text-[10px]">Belum ada QRIS</span>
                </div>
              )}

              <div className="space-y-2 flex-1">
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Unggah gambar kode QRIS resmi platform agar tenant dapat langsung memindai QRIS saat langkah pembayaran langganan.
                </p>
                <label className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-lg bg-white border border-[#91CAFF] text-[#1677FF] hover:bg-[#E6F4FF] font-semibold cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {isUploadingQris
                      ? 'Mengunggah QRIS...'
                      : billingConfig.qrisImageUrl
                      ? 'Ganti Gambar QRIS'
                      : 'Upload Gambar QRIS'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={isUploadingQris}
                    onChange={handleQrisFileChange}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Provider Identity & Digital Signature for Contracts */}
          <div className="p-4 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] space-y-3">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <PenTool className="w-4 h-4 text-[#1677FF]" />
              <span>Identitas &amp; Tanda Tangan Digital Penyedia Layanan (Kontrak Tenant)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Penyedia Layanan
                </label>
                <input
                  type="text"
                  value={billingConfig.providerName || ''}
                  onChange={(e) =>
                    setBillingConfig((prev) => ({ ...prev, providerName: e.target.value }))
                  }
                  placeholder="MEDIA CREATIVE DIGITAL"
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg bg-white text-slate-800 focus:outline-none focus:border-[#1677FF]"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Sub-judul / Tagline Penyedia
                </label>
                <input
                  type="text"
                  value={billingConfig.providerTagline || ''}
                  onChange={(e) =>
                    setBillingConfig((prev) => ({ ...prev, providerTagline: e.target.value }))
                  }
                  placeholder="DIGITAL SOLUTION & WEBSITE DEVELOPMENT"
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg bg-white text-slate-800 focus:outline-none focus:border-[#1677FF]"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1.5">
                Tanda Tangan Digital Resmi Penyedia Layanan (Otomatis Tampil di Kontrak Tenant)
              </label>
              <DigitalSignaturePad
                value={billingConfig.providerSignatureDataUrl || ''}
                onChange={(sig) =>
                  setBillingConfig((prev) => ({ ...prev, providerSignatureDataUrl: sig }))
                }
                height={130}
                signerHint="Gambar tanda tangan digital resmi Media Creative Digital"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowBillingForm(false)}
              className="px-3.5 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-medium"
            >
              Tutup
            </button>
            <button
              type="submit"
              disabled={isSavingBilling}
              className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-60 text-white rounded-lg font-medium inline-flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSavingBilling ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
            </button>
          </div>
        </form>
      )}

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
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="opacity-70 hover:opacity-100"
          >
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
        searchPlaceholder="Cari Invoice, Tenant/Bisnis, Layanan, atau Pengirim..."
        filters={
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | SubscriptionOrderStatus);
              setPage(1);
            }}
            className={ADMIN_SELECT_CLS}
            aria-label="Filter Status Tagihan Tenant"
          >
            <option value="all">Semua Status ({orders.length})</option>
            <option value="waiting_confirmation">Menunggu Konfirmasi ({waitingCount})</option>
            <option value="trial_active">Trial DP ({trialCount})</option>
            <option value="pending_payment">
              Belum Bayar ({orders.filter((o) => o.status === 'pending_payment').length})
            </option>
            <option value="confirmed">Aktif Lunas ({confirmedCount})</option>
            <option value="rejected">
              Ditolak ({orders.filter((o) => o.status === 'rejected').length})
            </option>
          </select>
        }
        pageSize={pageSize}
        onPageSizeChange={(sz) => {
          setPageSize(sz);
          setPage(1);
        }}
        hasActiveFilters={Boolean(searchQuery.trim() || statusFilter !== 'all')}
        onReset={() => {
          setSearchQuery('');
          setStatusFilter('all');
          setPage(1);
        }}
        actionsRight={<span>{filteredOrders.length} transaksi</span>}
      />

      {/* Orders Table */}
      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-800">
            <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-slate-500 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3.5">Invoice &amp; Tanggal</th>
                <th className="p-3.5">Tenant / Bisnis</th>
                <th className="p-3.5">Paket &amp; Durasi</th>
                <th className="p-3.5">Tagihan &amp; Terbayar</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {pagedOrders.map((order) => {
                const badge = STATUS_BADGES[order.status];
                const paidAmount = order.paidAmount ?? (order.status === 'confirmed' ? order.amount : 0);
                const remainingAmount = order.remainingAmount ?? Math.max(0, order.amount - paidAmount);

                return (
                  <tr key={order.id} className="hover:bg-[#FAFAFA] transition-colors align-top">
                    <td className="p-3.5 whitespace-nowrap">
                      <div className="font-mono font-bold text-[#1677FF] text-xs">
                        {order.invoiceCode}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {order.createdAt.split('T')[0]}
                      </div>
                    </td>

                    <td className="p-3.5">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{order.tenantName}</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        slug: {order.tenantSlug}
                      </div>
                    </td>

                    <td className="p-3.5">
                      <div className="font-semibold text-slate-900">{order.serviceName}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5">
                        <Calendar className="w-3 h-3 text-slate-400" />
                        <span>
                          {order.durationCount || 1}{' '}
                          {order.billingCycle === 'yearly' ? 'tahun' : 'bulan'} &bull;{' '}
                          {order.paymentPlan === 'dp'
                            ? `Skema DP ${order.dpPercentage || 30}%`
                            : 'Bayar Lunas'}
                        </span>
                      </div>
                    </td>

                    <td className="p-3.5 whitespace-nowrap">
                      <div className="font-mono font-bold text-slate-900">
                        Rp {order.amount.toLocaleString('id-ID')}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Masuk: <strong className="text-[#389E0D]">Rp {paidAmount.toLocaleString('id-ID')}</strong>
                        {remainingAmount > 0 && (
                          <span> · Sisa: <strong className="text-[#AD6800]">Rp {remainingAmount.toLocaleString('id-ID')}</strong></span>
                        )}
                      </div>
                      <div className="text-[10.5px] text-slate-400 mt-0.5 inline-flex items-center gap-1">
                        <CreditCard className="w-3 h-3" />
                        <span>{METHOD_LABELS[order.paymentMethod]}</span>
                      </div>
                    </td>

                    <td className="p-3.5 space-y-1">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border ${badge.className}`}
                      >
                        {order.status === 'confirmed' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : order.status === 'rejected' ? (
                          <XCircle className="w-3 h-3" />
                        ) : order.status === 'trial_active' ? (
                          <Sparkles className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        <span>{badge.label}</span>
                      </span>

                      {order.status === 'trial_active' && order.trialEndsAt && (
                        <div className="text-[10.5px] font-mono text-purple-700">
                          Trial s/d {order.trialEndsAt.split('T')[0]}
                        </div>
                      )}
                      {order.status === 'confirmed' && order.activatedExpiresAt && (
                        <div className="text-[10.5px] font-mono text-[#389E0D]">
                          Aktif s/d {order.activatedExpiresAt.split('T')[0]}
                        </div>
                      )}
                    </td>

                    <td className="p-3.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setDetailOrder(order);
                          setShowRejectBox(false);
                          setRejectReason('');
                        }}
                        className="h-8 px-3 bg-white border border-[#E6EBF1] hover:border-[#1677FF] text-slate-700 hover:text-[#1677FF] rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Detail</span>
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredOrders.length === 0 && !isLoading && (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-xs text-slate-400">
                    Belum ada transaksi checkout langganan tenant untuk filter ini.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <AdminPaginationFooter
          totalItems={filteredOrders.length}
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
