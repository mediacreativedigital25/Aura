import React, { useState, useEffect, useCallback } from 'react';
import {
  PlatformBillingConfig,
  SubscriptionOrderStatus,
  TenantRecord,
  TenantSubscriptionOrder,
} from '../../types/mua';
import { buildAuthHeaders } from '../../lib/authSession';
import { readAndCompressImage, uploadMediaAsset } from '../../lib/imageUpload';
import {
  CheckCircle2,
  XCircle,
  Clock,
  Receipt,
  RefreshCw,
  ShieldAlert,
  Search,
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
  confirmed: {
    label: 'Aktif & Terkonfirmasi',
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

export const SubscriptionOrdersPanel: React.FC<SubscriptionOrdersPanelProps> = ({
  authToken,
  onActivated,
}) => {
  const [orders, setOrders] = useState<TenantSubscriptionOrder[]>([]);
  const [billingConfig, setBillingConfig] = useState<PlatformBillingConfig>({
    bankName: 'Bank BCA',
    accountNumber: '8800123456',
    accountHolder: 'PT Aura Atelier Platform',
    qrisImageUrl: '',
    qrisNote: '',
    whatsappContact: '',
  });
  const [statusFilter, setStatusFilter] = useState<'all' | SubscriptionOrderStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [showBillingForm, setShowBillingForm] = useState(false);
  const [isSavingBilling, setIsSavingBilling] = useState(false);
  const [isUploadingQris, setIsUploadingQris] = useState(false);

  const [previewReceiptOrder, setPreviewReceiptOrder] =
    useState<TenantSubscriptionOrder | null>(null);
  const [rejectModalOrder, setRejectModalOrder] =
    useState<TenantSubscriptionOrder | null>(null);
  const [rejectReason, setRejectReason] = useState('');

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
      setOrders(Array.isArray(data?.orders) ? (data.orders as TenantSubscriptionOrder[]) : []);
      if (data?.platformBilling && typeof data.platformBilling === 'object') {
        const b = data.platformBilling as PlatformBillingConfig;
        setBillingConfig({
          bankName: b.bankName || 'Bank BCA',
          accountNumber: b.accountNumber || '',
          accountHolder: b.accountHolder || '',
          qrisImageUrl: b.qrisImageUrl || '',
          qrisNote: b.qrisNote || '',
          whatsappContact: b.whatsappContact || '',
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
        setBanner({
          type: 'err',
          text: String(data?.error || 'Gagal mengonfirmasi pembayaran dan mengaktifkan layanan.'),
        });
        return;
      }
      if (data?.order) {
        setOrders((prev) =>
          prev.map((o) => (o.id === order.id ? (data.order as TenantSubscriptionOrder) : o))
        );
      }
      onActivated?.(data?.tenant as TenantRecord | undefined);
      setBanner({
        type: 'ok',
        text: `Pembayaran ${order.invoiceCode} terkonfirmasi. Layanan "${order.serviceName}" otomatis aktif untuk studio "${order.tenantName}".`,
      });
    } catch {
      setBanner({
        type: 'err',
        text: 'Terjadi kesalahan jaringan saat mengonfirmasi pembayaran.',
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectModalOrder) return;
    setProcessingId(rejectModalOrder.id);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/super-admin/subscription-orders/${encodeURIComponent(rejectModalOrder.id)}/reject`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
          body: JSON.stringify({ reason: rejectReason.trim() }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({
          type: 'err',
          text: String(data?.error || 'Gagal menolak konfirmasi pembayaran.'),
        });
        return;
      }
      if (data?.order) {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === rejectModalOrder.id ? (data.order as TenantSubscriptionOrder) : o
          )
        );
      }
      setBanner({
        type: 'ok',
        text: `Tagihan ${rejectModalOrder.invoiceCode} ditandai ditolak agar tenant dapat mengirim ulang bukti pembayaran.`,
      });
      setRejectModalOrder(null);
      setRejectReason('');
    } catch {
      setBanner({
        type: 'err',
        text: 'Terjadi kesalahan jaringan saat memproses penolakan.',
      });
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
        text: 'Gambar QRIS berhasil diunggah. Klik "Simpan Rekening" untuk menerbitkan ke halaman checkout tenant.',
      });
    } catch {
      try {
        const compressed = await readAndCompressImage(file, 900, 0.88, true);
        setBillingConfig((prev) => ({ ...prev, qrisImageUrl: compressed }));
        setBanner({
          type: 'ok',
          text: 'Gambar QRIS siap digunakan. Klik "Simpan Rekening" untuk menyimpan perubahan.',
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
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({
          type: 'err',
          text: String(data?.error || 'Gagal menyimpan rekening pembayaran platform.'),
        });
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
        });
      }
      setBanner({
        type: 'ok',
        text: 'Pengaturan rekening tujuan & gambar QRIS pembayaran SaaS berhasil disimpan.',
      });
      setShowBillingForm(false);
    } catch {
      setBanner({
        type: 'err',
        text: 'Terjadi kesalahan jaringan saat menyimpan rekening platform.',
      });
    } finally {
      setIsSavingBilling(false);
    }
  };

  const waitingCount = orders.filter((o) => o.status === 'waiting_confirmation').length;
  const pendingCount = orders.filter((o) => o.status === 'pending_payment').length;
  const confirmedCount = orders.filter((o) => o.status === 'confirmed').length;

  const filteredOrders = orders.filter((o) => {
    if (statusFilter !== 'all' && o.status !== statusFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      o.invoiceCode.toLowerCase().includes(q) ||
      o.tenantName.toLowerCase().includes(q) ||
      o.serviceName.toLowerCase().includes(q) ||
      (o.paymentSenderName || '').toLowerCase().includes(q)
    );
  });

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
              Verifikasi bukti transfer atau checkout layanan dari tenant. Saat Anda klik{' '}
              <strong>Konfirmasi &amp; Aktifkan Layanan</strong>, paket tenant langsung aktif otomatis sesuai durasi (Bulanan/Tahunan).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowBillingForm((prev) => !prev)}
              className="h-9 px-3.5 text-xs font-medium text-[#1677FF] bg-[#E6F4FF] border border-[#91CAFF] hover:bg-[#BAE0FF] rounded-lg inline-flex items-center gap-1.5 transition-colors"
            >
              <Landmark className="w-3.5 h-3.5" />
              <span>Rekening Pembayaran SaaS</span>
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
          <div className="p-3 rounded-lg bg-[#FFFBE6] border border-[#FFE58F]">
            <div className="text-[11px] font-medium text-[#AD6800]">Belum Upload Bukti</div>
            <div className="text-lg font-bold text-slate-900 font-mono mt-0.5">{pendingCount}</div>
          </div>
          <div className="p-3 rounded-lg bg-[#F6FFED] border border-[#B7EB8F]">
            <div className="text-[11px] font-medium text-[#389E0D]">Terkonfirmasi Aktif</div>
            <div className="text-lg font-bold text-slate-900 font-mono mt-0.5">{confirmedCount}</div>
          </div>
          <div className="p-3 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1]">
            <div className="text-[11px] font-medium text-slate-500">Total Tagihan</div>
            <div className="text-lg font-bold text-slate-900 font-mono mt-0.5">{orders.length}</div>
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
              <span>Pengaturan Rekening Tujuan Pembayaran Langganan Tenant</span>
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                WhatsApp Konfirmasi Admin Platform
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
                Instruksi Tambahan / Catatan QRIS
              </label>
              <input
                type="text"
                value={billingConfig.qrisNote || ''}
                onChange={(e) =>
                  setBillingConfig((prev) => ({ ...prev, qrisNote: e.target.value }))
                }
                placeholder="Cantumkan nomor invoice pada berita transfer..."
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
                  Unggah gambar kode QRIS resmi platform agar tenant dapat langsung memindai QRIS saat melakukan checkout paket langganan.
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
              <span>{isSavingBilling ? 'Menyimpan...' : 'Simpan Rekening'}</span>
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

      {/* Filter & Search Toolbar */}
      <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              { id: 'all', label: `Semua (${orders.length})` },
              { id: 'waiting_confirmation', label: `Menunggu Konfirmasi (${waitingCount})` },
              { id: 'pending_payment', label: `Belum Bayar (${pendingCount})` },
              { id: 'confirmed', label: `Aktif (${confirmedCount})` },
              {
                id: 'rejected',
                label: `Ditolak (${orders.filter((o) => o.status === 'rejected').length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                statusFilter === tab.id
                  ? 'bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]'
                  : 'bg-[#FAFAFA] text-slate-600 border border-transparent hover:bg-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari Invoice, Studio, Pengirim..."
            className="w-full h-9 pl-8 pr-3 text-xs border border-[#E6EBF1] rounded-lg focus:outline-none focus:border-[#1677FF]"
          />
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-800">
            <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-slate-500 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3.5">Invoice &amp; Tanggal</th>
                <th className="p-3.5">Studio Tenant</th>
                <th className="p-3.5">Layanan Dipilih</th>
                <th className="p-3.5">Total &amp; Metode Bayar</th>
                <th className="p-3.5">Bukti &amp; Status</th>
                <th className="p-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {filteredOrders.map((order) => {
                const badge = STATUS_BADGES[order.status];
                const isBusy = processingId === order.id;

                return (
                  <tr key={order.id} className="hover:bg-[#FAFAFA] transition-colors align-top">
                    <td className="p-3.5 whitespace-nowrap">
                      <div className="font-mono font-bold text-[#1677FF] text-xs">
                        {order.invoiceCode}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {order.createdAt.split('T')[0]}
                      </div>
                      {order.paidSubmittedAt && (
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          Bayar: {order.paidSubmittedAt.split('T')[0]}
                        </div>
                      )}
                    </td>

                    <td className="p-3.5">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>{order.tenantName}</span>
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                        slug: {order.tenantSlug}
                      </div>
                      {order.submittedByName && (
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Oleh: {order.submittedByName}
                        </div>
                      )}
                    </td>

                    <td className="p-3.5">
                      <div className="font-semibold text-slate-900">{order.serviceName}</div>
                      <span
                        className={`mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                          order.billingCycle === 'yearly'
                            ? 'bg-[#F6FFED] text-[#389E0D] border border-[#B7EB8F]'
                            : 'bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]'
                        }`}
                      >
                        <Calendar className="w-2.5 h-2.5" />
                        <span>
                          {order.billingCycle === 'yearly' ? 'Paket Tahunan' : 'Paket Bulanan'}
                        </span>
                      </span>
                    </td>

                    <td className="p-3.5">
                      <div className="font-mono font-bold text-slate-900 whitespace-nowrap">
                        Rp {order.amount.toLocaleString('id-ID')}
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5 inline-flex items-center gap-1">
                        <CreditCard className="w-3 h-3 text-slate-400" />
                        <span>{METHOD_LABELS[order.paymentMethod]}</span>
                      </div>
                      {order.paymentSenderName && (
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Pengirim: <strong className="text-slate-700">{order.paymentSenderName}</strong>
                          {order.paymentBankName ? ` (${order.paymentBankName})` : ''}
                        </div>
                      )}
                      {order.paymentNotes && (
                        <div className="text-[11px] text-slate-500 mt-0.5 max-w-xs line-clamp-2">
                          Catatan: {order.paymentNotes}
                        </div>
                      )}
                    </td>

                    <td className="p-3.5 space-y-1.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border ${badge.className}`}
                      >
                        {order.status === 'confirmed' ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : order.status === 'rejected' ? (
                          <XCircle className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        <span>{badge.label}</span>
                      </span>

                      {order.paymentReceiptUrl && (
                        <div>
                          <button
                            type="button"
                            onClick={() => setPreviewReceiptOrder(order)}
                            className="text-[11px] font-medium text-[#1677FF] hover:underline inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Lihat Bukti Transfer</span>
                          </button>
                        </div>
                      )}

                      {order.status === 'confirmed' && order.activatedExpiresAt && (
                        <div className="text-[10px] font-mono text-[#389E0D]">
                          Aktif s/d {order.activatedExpiresAt.split('T')[0]}
                        </div>
                      )}

                      {order.status === 'rejected' && order.rejectionReason && (
                        <div className="text-[11px] text-[#CF1322] max-w-xs">
                          Alasan: {order.rejectionReason}
                        </div>
                      )}
                    </td>

                    <td className="p-3.5 text-right whitespace-nowrap">
                      {order.status !== 'confirmed' ? (
                        <div className="inline-flex flex-col sm:flex-row items-end sm:items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleApproveOrder(order)}
                            className="h-8 px-3 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-60 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'Mengaktifkan...' : 'Konfirmasi & Aktifkan'}</span>
                          </button>

                          {order.status !== 'rejected' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setRejectModalOrder(order);
                                setRejectReason('');
                              }}
                              className="h-8 px-2.5 bg-white border border-[#FFA39E] text-[#CF1322] hover:bg-[#FFF1F0] disabled:opacity-60 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Tolak</span>
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400 font-medium">
                          Sudah Diaktifkan
                          {order.confirmedBy ? ` oleh ${order.confirmedBy}` : ''}
                        </span>
                      )}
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
      </div>

      {/* Receipt Preview Modal */}
      {previewReceiptOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs">
            <div className="px-5 py-3.5 border-b border-[#F0F0F0] flex items-center justify-between">
              <div className="font-semibold text-slate-900 text-sm">
                Bukti Pembayaran — {previewReceiptOrder.invoiceCode}
              </div>
              <button
                type="button"
                onClick={() => setPreviewReceiptOrder(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-900 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              {previewReceiptOrder.paymentReceiptUrl && (
                <div className="rounded-lg border border-[#E6EBF1] bg-[#FAFAFA] p-2 flex items-center justify-center max-h-[60vh] overflow-auto">
                  <img
                    src={previewReceiptOrder.paymentReceiptUrl}
                    alt={`Bukti Transfer ${previewReceiptOrder.invoiceCode}`}
                    className="max-h-[55vh] w-auto object-contain rounded"
                  />
                </div>
              )}
              <div className="grid grid-cols-2 gap-2 text-[11px] bg-[#FAFAFA] p-3 rounded-lg border border-[#E6EBF1]">
                <div>
                  <span className="text-slate-500">Studio:</span>{' '}
                  <strong className="text-slate-800">{previewReceiptOrder.tenantName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Nominal:</span>{' '}
                  <strong className="text-slate-800 font-mono">
                    Rp {previewReceiptOrder.amount.toLocaleString('id-ID')}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Pengirim:</span>{' '}
                  <strong className="text-slate-800">
                    {previewReceiptOrder.paymentSenderName || '-'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Bank / Metode:</span>{' '}
                  <strong className="text-slate-800">
                    {previewReceiptOrder.paymentBankName ||
                      METHOD_LABELS[previewReceiptOrder.paymentMethod]}
                  </strong>
                </div>
              </div>
              {previewReceiptOrder.status !== 'confirmed' && (
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setPreviewReceiptOrder(null)}
                    className="px-3.5 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
                  >
                    Tutup
                  </button>
                  <button
                    type="button"
                    disabled={processingId === previewReceiptOrder.id}
                    onClick={async () => {
                      const target = previewReceiptOrder;
                      setPreviewReceiptOrder(null);
                      await handleApproveOrder(target);
                    }}
                    className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-semibold inline-flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Konfirmasi &amp; Aktifkan Layanan</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectModalOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs">
            <div className="px-5 py-3.5 border-b border-[#F0F0F0] flex items-center justify-between">
              <div className="font-semibold text-slate-900 text-sm">
                Tolak Konfirmasi — {rejectModalOrder.invoiceCode}
              </div>
              <button
                type="button"
                onClick={() => setRejectModalOrder(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-900 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleRejectSubmit} className="p-5 space-y-4">
              <p className="text-slate-600">
                Masukkan alasan penolakan agar Owner studio{' '}
                <strong>{rejectModalOrder.tenantName}</strong> dapat mengunggah ulang bukti transfer yang valid.
              </p>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Alasan Penolakan</label>
                <textarea
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Contoh: Nominal transfer belum sesuai atau bukti transfer terpotong."
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectModalOrder(null)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={processingId === rejectModalOrder.id}
                  className="px-4 py-2 bg-[#CF1322] hover:bg-[#A8071A] text-white rounded-lg font-semibold"
                >
                  {processingId === rejectModalOrder.id ? 'Menyimpan...' : 'Tolak Pembayaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
