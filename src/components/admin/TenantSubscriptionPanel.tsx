import React, { useState, useEffect, useCallback } from 'react';
import {
  AuthUser,
  BillingCycle,
  GlobalServiceItem,
  PlatformBillingConfig,
  SubscriptionOrderStatus,
  TenantRecord,
  TenantSubscriptionOrder,
} from '../../types/mua';
import { buildAuthHeaders } from '../../lib/authSession';
import { uploadMediaAsset } from '../../lib/imageUpload';
import {
  CreditCard,
  CheckCircle2,
  ShieldAlert,
  RefreshCw,
  Calendar,
  Building2,
  Star,
  Sparkles,
  Check,
  X,
  Upload,
  Copy,
  Clock,
  XCircle,
  Landmark,
  Receipt,
  Eye,
  QrCode,
} from 'lucide-react';

interface TenantSubscriptionMetaInfo {
  serviceId?: string;
  serviceName?: string;
  plan?: string;
  billingCycle?: BillingCycle;
  price?: number;
  subscribedAt?: string;
  expiresAt?: string;
}

interface TenantSubscriptionPanelProps {
  authToken: string;
  currentUser: AuthUser;
  activeTenantId?: string;
  onSubscribed?: (updatedTenant: TenantRecord) => void;
}

const ORDER_STATUS_BADGES: Record<
  SubscriptionOrderStatus,
  { label: string; className: string }
> = {
  pending_payment: {
    label: 'Menunggu Pembayaran',
    className: 'bg-[#FFFBE6] text-[#AD6800] border-[#FFE58F]',
  },
  waiting_confirmation: {
    label: 'Menunggu Konfirmasi Admin',
    className: 'bg-[#E6F4FF] text-[#1677FF] border-[#91CAFF]',
  },
  confirmed: {
    label: 'Aktif & Terkonfirmasi',
    className: 'bg-[#F6FFED] text-[#389E0D] border-[#B7EB8F]',
  },
  rejected: {
    label: 'Ditolak (Kirim Ulang)',
    className: 'bg-[#FFF1F0] text-[#CF1322] border-[#FFA39E]',
  },
};

const METHOD_LABELS: Record<TenantSubscriptionOrder['paymentMethod'], string> = {
  transfer_bank: 'Transfer Bank',
  qris: 'QRIS',
  virtual_account: 'Virtual Account',
};

export const TenantSubscriptionPanel: React.FC<TenantSubscriptionPanelProps> = ({
  authToken,
  currentUser,
  activeTenantId,
  onSubscribed,
}) => {
  const [services, setServices] = useState<GlobalServiceItem[]>([]);
  const [currentTenant, setCurrentTenant] = useState<TenantRecord | null>(null);
  const [subMeta, setSubMeta] = useState<TenantSubscriptionMetaInfo | null>(null);
  const [tenantOrders, setTenantOrders] = useState<TenantSubscriptionOrder[]>([]);
  const [platformBilling, setPlatformBilling] = useState<PlatformBillingConfig>({
    bankName: 'Bank BCA',
    accountNumber: '8800123456',
    accountHolder: 'PT Aura Atelier Platform',
    qrisNote: '',
    whatsappContact: '',
  });
  const [cycleFilter, setCycleFilter] = useState<'all' | BillingCycle>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedAccount, setCopiedAccount] = useState(false);

  // Checkout Modal State (creating new checkout order)
  const [checkoutPlan, setCheckoutPlan] = useState<GlobalServiceItem | null>(null);
  // Confirm Payment Modal State (updating existing pending/rejected order)
  const [confirmingOrder, setConfirmingOrder] = useState<TenantSubscriptionOrder | null>(null);

  const [paymentMethod, setPaymentMethod] =
    useState<TenantSubscriptionOrder['paymentMethod']>('transfer_bank');
  const [paymentBankName, setPaymentBankName] = useState('');
  const [paymentSenderName, setPaymentSenderName] = useState('');
  const [paymentReceiptUrl, setPaymentReceiptUrl] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [isSubmittingCheckout, setIsSubmittingCheckout] = useState(false);

  const [previewOrder, setPreviewOrder] = useState<TenantSubscriptionOrder | null>(null);
  const [previewQrisOpen, setPreviewQrisOpen] = useState(false);

  const loadSubscriptionData = useCallback(async () => {
    if (!authToken) return;
    setIsLoading(true);
    try {
      const res = await fetch('/api/platform/services', {
        credentials: 'same-origin',
        headers: buildAuthHeaders({}, authToken),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({
          type: 'err',
          text: String(data?.error || 'Gagal memuat layanan langganan dari server.'),
        });
        return;
      }
      const list = Array.isArray(data?.services) ? (data.services as GlobalServiceItem[]) : [];
      setServices(list.filter((s) => s.isActive));
      if (data?.currentTenant) {
        setCurrentTenant(data.currentTenant as TenantRecord);
      }
      setSubMeta(
        data?.subscriptionMeta && typeof data.subscriptionMeta === 'object'
          ? (data.subscriptionMeta as TenantSubscriptionMetaInfo)
          : null
      );
      setTenantOrders(
        Array.isArray(data?.tenantOrders) ? (data.tenantOrders as TenantSubscriptionOrder[]) : []
      );
      if (data?.platformBilling && typeof data.platformBilling === 'object') {
        setPlatformBilling(data.platformBilling as PlatformBillingConfig);
      }
    } catch {
      setBanner({
        type: 'err',
        text: 'Gagal menghubungi server untuk memuat katalog layanan langganan.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [authToken, activeTenantId]);

  useEffect(() => {
    loadSubscriptionData();
  }, [loadSubscriptionData]);

  const resetModalFields = (existingOrder?: TenantSubscriptionOrder) => {
    setPaymentMethod(existingOrder?.paymentMethod || 'transfer_bank');
    setPaymentBankName(existingOrder?.paymentBankName || '');
    setPaymentSenderName(existingOrder?.paymentSenderName || currentUser.name || '');
    setPaymentReceiptUrl(existingOrder?.paymentReceiptUrl || '');
    setPaymentNotes(existingOrder?.paymentNotes || '');
    setUploadNotice(null);
  };

  const openCheckoutModal = (plan: GlobalServiceItem) => {
    setConfirmingOrder(null);
    setCheckoutPlan(plan);
    resetModalFields();
  };

  const openConfirmPaymentModal = (order: TenantSubscriptionOrder) => {
    setCheckoutPlan(null);
    setConfirmingOrder(order);
    resetModalFields(order);
  };

  const handleCopyAccount = async () => {
    if (!platformBilling.accountNumber) return;
    try {
      await navigator.clipboard.writeText(platformBilling.accountNumber);
      setCopiedAccount(true);
      setTimeout(() => setCopiedAccount(false), 2000);
    } catch {
      // ignore clipboard errors in restricted iframes
    }
  };

  const handleReceiptFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingReceipt(true);
    setUploadNotice(null);
    try {
      const uploaded = await uploadMediaAsset(file, {
        folder: 'receipts',
        maxWidth: 1200,
        quality: 0.84,
        authToken,
      });
      setPaymentReceiptUrl(uploaded.url);
    } catch (err: unknown) {
      setUploadNotice(
        err instanceof Error
          ? `${err.message} Anda tetap dapat melanjutkan checkout dengan mengisi Nama Pengirim.`
          : 'Upload gambar ke R2 belum tersedia. Anda tetap dapat mengisi Nama Pengirim untuk konfirmasi.'
      );
    } finally {
      setIsUploadingReceipt(false);
      e.target.value = '';
    }
  };

  const handleSubmitCheckout = async (payNow: boolean) => {
    if (!checkoutPlan) return;
    if (payNow && !paymentSenderName.trim() && !paymentReceiptUrl.trim()) {
      setUploadNotice(
        'Isi Nama Pengirim Rekening atau unggah Bukti Transfer agar pembayaran dapat diverifikasi Super Admin.'
      );
      return;
    }

    setIsSubmittingCheckout(true);
    setBanner(null);
    try {
      const res = await fetch('/api/tenant/subscription-checkout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
        body: JSON.stringify({
          serviceId: checkoutPlan.id,
          tenantId: currentTenant?.id || activeTenantId || 'default',
          paymentMethod,
          paymentBankName: payNow ? paymentBankName.trim() : undefined,
          paymentSenderName: payNow ? paymentSenderName.trim() : undefined,
          paymentReceiptUrl: payNow ? paymentReceiptUrl.trim() : undefined,
          paymentNotes: paymentNotes.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setUploadNotice(String(data?.error || 'Gagal memproses checkout langganan.'));
        return;
      }

      const createdOrder = data?.order as TenantSubscriptionOrder | undefined;
      if (createdOrder) {
        setTenantOrders((prev) => [createdOrder, ...prev]);
      }
      setCheckoutPlan(null);
      setBanner({
        type: 'ok',
        text: payNow
          ? `Checkout ${createdOrder?.invoiceCode || ''} berhasil dikirim! Pembayaran menunggu konfirmasi Super Admin dan layanan akan aktif otomatis setelah disetujui.`
          : `Invoice ${createdOrder?.invoiceCode || ''} berhasil dibuat. Silakan lakukan pembayaran dan unggah bukti transfer pada riwayat tagihan di bawah.`,
      });
    } catch {
      setUploadNotice('Terjadi kesalahan jaringan saat memproses checkout.');
    } finally {
      setIsSubmittingCheckout(false);
    }
  };

  const handleSubmitExistingPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmingOrder) return;
    if (!paymentSenderName.trim() && !paymentReceiptUrl.trim()) {
      setUploadNotice(
        'Isi Nama Pengirim Rekening atau unggah Bukti Transfer terlebih dahulu.'
      );
      return;
    }
    setIsSubmittingCheckout(true);
    setBanner(null);
    try {
      const res = await fetch(
        `/api/tenant/subscription-orders/${encodeURIComponent(confirmingOrder.id)}/confirm-payment`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
          body: JSON.stringify({
            paymentMethod,
            paymentBankName: paymentBankName.trim(),
            paymentSenderName: paymentSenderName.trim(),
            paymentReceiptUrl: paymentReceiptUrl.trim(),
            paymentNotes: paymentNotes.trim(),
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setUploadNotice(String(data?.error || 'Gagal mengirim konfirmasi pembayaran.'));
        return;
      }
      const updated = data?.order as TenantSubscriptionOrder | undefined;
      if (updated) {
        setTenantOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
      }
      setConfirmingOrder(null);
      setBanner({
        type: 'ok',
        text: `Konfirmasi pembayaran untuk ${confirmingOrder.invoiceCode} berhasil dikirim! Layanan otomatis aktif setelah Super Admin mengonfirmasi.`,
      });
    } catch {
      setUploadNotice('Terjadi kesalahan jaringan saat mengirim bukti pembayaran.');
    } finally {
      setIsSubmittingCheckout(false);
    }
  };

  // Sync parent state if latest load shows newly confirmed tenant
  useEffect(() => {
    if (currentTenant && onSubscribed) {
      // Keep parent synced silently only when confirmed order exists and parent needs updates on explicit reload
    }
  }, [currentTenant, onSubscribed]);

  const filteredServices = services.filter((item) => {
    if (cycleFilter === 'all') return true;
    return item.billingCycle === cycleFilter;
  });

  const activePlanCode = (subMeta?.plan || currentTenant?.plan || 'pro').toLowerCase();
  const activeServiceId = subMeta?.serviceId || '';
  const expiresLabel =
    subMeta?.expiresAt || currentTenant?.subscriptionExpiresAt
      ? String(subMeta?.expiresAt || currentTenant?.subscriptionExpiresAt).split('T')[0]
      : '2027-12-31';

  const waitingOrdersCount = tenantOrders.filter(
    (o) => o.status === 'waiting_confirmation'
  ).length;
  const canCheckout = currentUser.role === 'Super Admin' || currentUser.role === 'Owner';

  return (
    <div className="max-w-6xl space-y-5">
      {/* Current Tenant Subscription Summary */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Building2 className="w-4 h-4 text-[#1677FF]" />
            <span className="font-semibold text-base text-slate-900">
              Langganan Studio: {currentTenant?.name || 'Studio Aktif'}
            </span>
            <span className="px-2 py-0.5 rounded text-[11px] font-semibold uppercase bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]">
              {subMeta?.serviceName || `Paket ${activePlanCode}`}
            </span>
            {currentTenant?.status === 'suspended' ? (
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#FFF1F0] text-[#CF1322] border border-[#FFA39E]">
                Suspended
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#F6FFED] text-[#389E0D] border border-[#B7EB8F]">
                Aktif
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600">
            Pilih paket layanan (Bulanan atau Tahunan), selesaikan checkout pembayaran, dan layanan akan langsung aktif otomatis setelah dikonfirmasi Super Admin.
          </p>
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-slate-500 pt-0.5">
            <span className="inline-flex items-center gap-1 font-mono">
              <Calendar className="w-3.5 h-3.5 text-[#1677FF]" />
              Berlaku s/d: <strong className="text-slate-800">{expiresLabel}</strong>
            </span>
            {currentTenant?.primaryDomain && (
              <span className="font-mono">
                Domain: <strong className="text-slate-700">{currentTenant.primaryDomain}</strong>
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={loadSubscriptionData}
          disabled={isLoading}
          className="h-9 px-3.5 text-xs text-slate-700 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg inline-flex items-center gap-1.5 transition-colors self-start md:self-center shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Muat Ulang</span>
        </button>
      </div>

      {waitingOrdersCount > 0 && (
        <div className="p-3.5 rounded-xl border bg-[#E6F4FF] border-[#91CAFF] text-[#0958D9] text-xs flex items-center gap-2.5">
          <Clock className="w-4 h-4 shrink-0" />
          <span>
            Anda memiliki <strong>{waitingOrdersCount}</strong> pembayaran langganan yang sedang menunggu verifikasi Super Admin. Paket yang dipilih akan langsung aktif otomatis setelah pembayaran dikonfirmasi.
          </span>
        </div>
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

      {/* Cycle Filter */}
      <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
          <Sparkles className="w-4 h-4 text-[#1677FF]" />
          <span>Pilih Paket Layanan Langganan</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {(
            [
              { id: 'all', label: `Semua Layanan (${services.length})` },
              {
                id: 'monthly',
                label: `Paket Bulanan (${services.filter((s) => s.billingCycle === 'monthly').length})`,
              },
              {
                id: 'yearly',
                label: `Paket Tahunan (${services.filter((s) => s.billingCycle === 'yearly').length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCycleFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                cycleFilter === tab.id
                  ? 'bg-[#1677FF] text-white shadow-xs'
                  : 'bg-[#FAFAFA] text-slate-600 border border-[#E6EBF1] hover:border-[#91CAFF] hover:text-[#1677FF]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Subscription Services Grid */}
      {filteredServices.length === 0 && !isLoading ? (
        <div className="bg-white p-8 rounded-xl border border-[#E6EBF1] text-center text-xs text-slate-500">
          Belum ada layanan langganan aktif yang tersedia dari Super Admin untuk filter ini.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredServices.map((plan) => {
            const isCurrent =
              activeServiceId === plan.id ||
              (!activeServiceId &&
                (plan.code || '').toLowerCase() === activePlanCode);

            return (
              <div
                key={plan.id}
                className={`bg-white rounded-xl border p-5 flex flex-col justify-between transition-all shadow-xs ${
                  isCurrent
                    ? 'border-[#1677FF] ring-2 ring-[#1677FF]/15'
                    : plan.isPopular
                    ? 'border-[#91CAFF]'
                    : 'border-[#E6EBF1]'
                }`}
              >
                <div className="space-y-4">
                  {/* Top Badges */}
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-semibold ${
                        plan.billingCycle === 'yearly'
                          ? 'bg-[#F6FFED] text-[#389E0D] border border-[#B7EB8F]'
                          : 'bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]'
                      }`}
                    >
                      <Calendar className="w-3 h-3" />
                      <span>{plan.billingCycle === 'yearly' ? 'Paket Tahunan' : 'Paket Bulanan'}</span>
                    </span>

                    <div className="flex items-center gap-1.5">
                      {plan.isPopular && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-2 py-0.5 rounded bg-[#FFFBE6] text-[#AD6800] border border-[#FFE58F]">
                          <Star className="w-2.5 h-2.5 fill-current" />
                          Rekomendasi
                        </span>
                      )}
                      {isCurrent && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-[#1677FF] text-white">
                          <Check className="w-2.5 h-2.5" />
                          Aktif
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Plan Title & Price */}
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{plan.name}</h3>
                    <div className="mt-2 flex items-baseline gap-1">
                      <span className="text-2xl font-bold text-[#1677FF] font-mono tabular-nums">
                        Rp {plan.defaultPrice.toLocaleString('id-ID')}
                      </span>
                      <span className="text-xs text-slate-500">
                        {plan.billingCycle === 'yearly' ? '/ tahun' : '/ bulan'}
                      </span>
                    </div>
                    {plan.description && (
                      <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                        {plan.description}
                      </p>
                    )}
                  </div>

                  {/* Included Features */}
                  <div className="border-t border-[#F0F0F0] pt-3.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                      Fasilitas Layanan
                    </div>
                    <ul className="space-y-2 text-xs text-slate-700">
                      {(plan.features || []).map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#389E0D] shrink-0 mt-0.5" />
                          <span className="leading-snug">{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Action Button */}
                <div className="pt-5 mt-5 border-t border-[#F0F0F0]">
                  {canCheckout && (
                    <button
                      type="button"
                      onClick={() => openCheckoutModal(plan)}
                      className={`w-full h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                        isCurrent
                          ? 'bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF] hover:bg-[#BAE0FF]'
                          : 'bg-[#1677FF] text-white hover:bg-[#0958D9] shadow-xs'
                      }`}
                    >
                      <CreditCard className="w-3.5 h-3.5" />
                      <span>{isCurrent ? 'Checkout Perpanjangan' : 'Checkout & Berlangganan'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Checkout History & Invoices Table */}
      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[#F0F0F0] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <Receipt className="w-4 h-4 text-[#1677FF]" />
            <span>Riwayat Checkout &amp; Tagihan Langganan Studio</span>
          </div>
          <span className="text-[11px] text-slate-400 font-mono">
            {tenantOrders.length} transaksi
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-800">
            <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-slate-500 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3.5">Kode Invoice</th>
                <th className="p-3.5">Paket Layanan</th>
                <th className="p-3.5">Nominal &amp; Metode</th>
                <th className="p-3.5">Status Konfirmasi</th>
                <th className="p-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {tenantOrders.map((order) => {
                const badge = ORDER_STATUS_BADGES[order.status];
                const canConfirmPay =
                  canCheckout &&
                  (order.status === 'pending_payment' || order.status === 'rejected');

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
                      <div className="font-semibold text-slate-900">{order.serviceName}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {order.billingCycle === 'yearly' ? 'Paket Tahunan (12 Bulan)' : 'Paket Bulanan (1 Bulan)'}
                      </div>
                    </td>

                    <td className="p-3.5">
                      <div className="font-mono font-bold text-slate-900 whitespace-nowrap">
                        Rp {order.amount.toLocaleString('id-ID')}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {METHOD_LABELS[order.paymentMethod]}
                        {order.paymentSenderName ? ` — a/n ${order.paymentSenderName}` : ''}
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
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        <span>{badge.label}</span>
                      </span>

                      {order.status === 'confirmed' && order.activatedExpiresAt && (
                        <div className="text-[11px] font-mono text-[#389E0D]">
                          Aktif s/d {order.activatedExpiresAt.split('T')[0]}
                        </div>
                      )}
                      {order.status === 'rejected' && order.rejectionReason && (
                        <div className="text-[11px] text-[#CF1322] max-w-xs">
                          Catatan Admin: {order.rejectionReason}
                        </div>
                      )}
                    </td>

                    <td className="p-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {order.paymentReceiptUrl && (
                          <button
                            type="button"
                            onClick={() => setPreviewOrder(order)}
                            className="h-8 px-2.5 text-xs text-slate-700 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3 text-slate-500" />
                            <span>Bukti</span>
                          </button>
                        )}
                        {canConfirmPay && (
                          <button
                            type="button"
                            onClick={() => openConfirmPaymentModal(order)}
                            className="h-8 px-3 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs"
                          >
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {order.status === 'rejected' ? 'Kirim Ulang Bukti' : 'Konfirmasi Bayar'}
                            </span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {tenantOrders.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-xs text-slate-400">
                    Belum ada riwayat checkout tagihan langganan. Pilih salah satu paket di atas untuk memulai checkout.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* CHECKOUT MODAL (New Order) */}
      {checkoutPlan && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-xl w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs my-auto">
            <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-[#1677FF]" />
                <h4 className="font-sans text-base font-semibold text-slate-900">
                  Checkout Layanan Langganan Tenant
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutPlan(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-900 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Order Summary Card */}
              <div className="p-4 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-400">
                    Layanan Dipilih ({checkoutPlan.billingCycle === 'yearly' ? 'Tahunan' : 'Bulanan'})
                  </div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5">{checkoutPlan.name}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    Studio: <strong>{currentTenant?.name || 'Studio Aktif'}</strong> &bull; Aktivasi otomatis setelah konfirmasi admin
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-[11px] text-slate-500">Total Tagihan</div>
                  <div className="text-lg font-bold font-mono text-[#1677FF]">
                    Rp {checkoutPlan.defaultPrice.toLocaleString('id-ID')}
                  </div>
                </div>
              </div>

              {/* Destination Platform Billing Info */}
              <div className="p-3.5 rounded-xl bg-[#E6F4FF]/70 border border-[#91CAFF] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-semibold text-[#0958D9]">
                    <Landmark className="w-3.5 h-3.5" />
                    <span>Rekening Tujuan Pembayaran Resmi Platform</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyAccount}
                    className="px-2 py-0.5 rounded bg-white border border-[#91CAFF] text-[#1677FF] text-[11px] font-medium inline-flex items-center gap-1 hover:bg-[#BAE0FF]/40"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedAccount ? 'Tersalin' : 'Salin No. Rek'}</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-slate-700">
                  <div>
                    Bank: <strong>{platformBilling.bankName}</strong>
                  </div>
                  <div>
                    No. Rek: <strong className="font-mono">{platformBilling.accountNumber}</strong>
                  </div>
                  <div>
                    A/N: <strong>{platformBilling.accountHolder}</strong>
                  </div>
                </div>
                {platformBilling.qrisNote && (
                  <p className="text-[11px] text-slate-600">{platformBilling.qrisNote}</p>
                )}
                {platformBilling.qrisImageUrl && (
                  <div className="mt-2 pt-2 border-t border-[#91CAFF]/50 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setPreviewQrisOpen(true)}
                      className="w-20 h-20 rounded-lg border border-[#91CAFF] bg-white p-1 flex items-center justify-center shrink-0 hover:ring-2 hover:ring-[#1677FF]/30 transition-all"
                      title="Klik untuk memperbesar QRIS"
                    >
                      <img
                        src={platformBilling.qrisImageUrl}
                        alt="QRIS Pembayaran Platform"
                        className="max-w-full max-h-full object-contain rounded"
                      />
                    </button>
                    <div className="space-y-1 text-[11px] text-slate-700">
                      <div className="font-semibold text-[#0958D9] inline-flex items-center gap-1">
                        <QrCode className="w-3.5 h-3.5" />
                        <span>QRIS Pembayaran Resmi Tersedia</span>
                      </div>
                      <p className="text-slate-600">
                        Scan kode QRIS di samping menggunakan aplikasi e-wallet atau m-banking Anda.
                      </p>
                      <button
                        type="button"
                        onClick={() => setPreviewQrisOpen(true)}
                        className="text-[#1677FF] font-semibold hover:underline inline-flex items-center gap-1"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Perbesar QRIS</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Payment Method & Confirmation Form */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Metode Pembayaran
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(
                        e.target.value as TenantSubscriptionOrder['paymentMethod']
                      )
                    }
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 bg-white focus:outline-none focus:border-[#1677FF]"
                  >
                    <option value="transfer_bank">Transfer Bank</option>
                    <option value="qris">QRIS</option>
                    <option value="virtual_account">Virtual Account</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nama Pengirim / Pemilik Rekening
                  </label>
                  <input
                    type="text"
                    value={paymentSenderName}
                    onChange={(e) => setPaymentSenderName(e.target.value)}
                    placeholder="Contoh: PT Studio Cantik / Budi"
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Bank Pengirim (Opsional)
                  </label>
                  <input
                    type="text"
                    value={paymentBankName}
                    onChange={(e) => setPaymentBankName(e.target.value)}
                    placeholder="BCA / Mandiri / BRI / Gopay"
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Upload Bukti Transfer (Opsional)
                  </label>
                  <label className="h-[34px] px-3 border border-dashed border-[#91CAFF] bg-[#FAFAFA] hover:bg-[#E6F4FF]/40 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer text-[#1677FF] font-medium">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {isUploadingReceipt
                        ? 'Mengunggah...'
                        : paymentReceiptUrl
                        ? 'Bukti Terunggah (Ganti)'
                        : 'Pilih Gambar Bukti'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isUploadingReceipt}
                      onChange={handleReceiptFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {paymentReceiptUrl && (
                <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-[#F6FFED] border border-[#B7EB8F] text-[#237804]">
                  <span className="truncate text-[11px]">
                    Bukti transfer siap dilampirkan.
                  </span>
                  <button
                    type="button"
                    onClick={() => setPaymentReceiptUrl('')}
                    className="text-[#CF1322] font-semibold hover:underline shrink-0"
                  >
                    Hapus
                  </button>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Catatan Pembayaran (Opsional)
                </label>
                <input
                  type="text"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  placeholder="Contoh: Transfer jam 14:20 untuk perpanjangan tahunan"
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                />
              </div>

              {uploadNotice && (
                <div className="p-2.5 rounded-lg bg-[#FFFBE6] border border-[#FFE58F] text-[#AD6800] text-[11px]">
                  {uploadNotice}
                </div>
              )}

              <div className="pt-3 border-t border-[#F0F0F0] flex flex-col sm:flex-row justify-end gap-2">
                <button
                  type="button"
                  disabled={isSubmittingCheckout}
                  onClick={() => setCheckoutPlan(null)}
                  className="px-3.5 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-medium"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isSubmittingCheckout || isUploadingReceipt}
                  onClick={() => handleSubmitCheckout(false)}
                  className="px-3.5 py-2 bg-[#FAFAFA] hover:bg-slate-100 border border-[#E6EBF1] text-slate-700 rounded-lg font-medium"
                >
                  Buat Invoice (Bayar Nanti)
                </button>
                <button
                  type="button"
                  disabled={isSubmittingCheckout || isUploadingReceipt}
                  onClick={() => handleSubmitCheckout(true)}
                  className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-60 text-white rounded-lg font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {isSubmittingCheckout ? 'Memproses...' : 'Checkout & Kirim Konfirmasi Bayar'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM / UPLOAD PAYMENT MODAL (Existing Pending/Rejected Order) */}
      {confirmingOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-lg w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs my-auto">
            <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Upload className="w-4 h-4 text-[#1677FF]" />
                <h4 className="font-sans text-base font-semibold text-slate-900">
                  Konfirmasi Pembayaran — {confirmingOrder.invoiceCode}
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setConfirmingOrder(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-900 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitExistingPayment} className="p-6 space-y-4">
              <div className="p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-bold text-slate-900">{confirmingOrder.serviceName}</div>
                    <div className="text-[11px] text-slate-500">
                      Transfer ke {platformBilling.bankName} {platformBilling.accountNumber} a/n {platformBilling.accountHolder}
                    </div>
                  </div>
                  <div className="font-mono font-bold text-[#1677FF] text-sm shrink-0">
                    Rp {confirmingOrder.amount.toLocaleString('id-ID')}
                  </div>
                </div>
                {platformBilling.qrisImageUrl && (
                  <div className="pt-2 border-t border-[#E6EBF1] flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setPreviewQrisOpen(true)}
                      className="w-16 h-16 rounded-lg border border-[#E6EBF1] bg-white p-1 flex items-center justify-center shrink-0 hover:border-[#1677FF]"
                    >
                      <img
                        src={platformBilling.qrisImageUrl}
                        alt="QRIS Pembayaran Platform"
                        className="max-w-full max-h-full object-contain rounded"
                      />
                    </button>
                    <div className="text-[11px] text-slate-600">
                      <div className="font-semibold text-slate-800 inline-flex items-center gap-1">
                        <QrCode className="w-3.5 h-3.5 text-[#1677FF]" />
                        <span>Atau scan QRIS resmi platform</span>
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={() => setPreviewQrisOpen(true)}
                          className="text-[#1677FF] font-semibold hover:underline"
                        >
                          Perbesar Gambar QRIS
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Metode Bayar</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(
                        e.target.value as TenantSubscriptionOrder['paymentMethod']
                      )
                    }
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 bg-white focus:outline-none focus:border-[#1677FF]"
                  >
                    <option value="transfer_bank">Transfer Bank</option>
                    <option value="qris">QRIS</option>
                    <option value="virtual_account">Virtual Account</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nama Pengirim *
                  </label>
                  <input
                    type="text"
                    required
                    value={paymentSenderName}
                    onChange={(e) => setPaymentSenderName(e.target.value)}
                    placeholder="Nama pemilik rekening pengirim"
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Bank Pengirim (Opsional)
                  </label>
                  <input
                    type="text"
                    value={paymentBankName}
                    onChange={(e) => setPaymentBankName(e.target.value)}
                    placeholder="BCA / Mandiri / BRI"
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Upload Bukti Transfer (Opsional)
                  </label>
                  <label className="h-[34px] px-3 border border-dashed border-[#91CAFF] bg-[#FAFAFA] hover:bg-[#E6F4FF]/40 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer text-[#1677FF] font-medium">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {isUploadingReceipt
                        ? 'Mengunggah...'
                        : paymentReceiptUrl
                        ? 'Bukti Terunggah (Ganti)'
                        : 'Pilih Gambar Bukti'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isUploadingReceipt}
                      onChange={handleReceiptFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Catatan</label>
                <input
                  type="text"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  placeholder="Catatan tambahan..."
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                />
              </div>

              {uploadNotice && (
                <div className="p-2.5 rounded-lg bg-[#FFFBE6] border border-[#FFE58F] text-[#AD6800] text-[11px]">
                  {uploadNotice}
                </div>
              )}

              <div className="pt-3 border-t border-[#F0F0F0] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmingOrder(null)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingCheckout || isUploadingReceipt}
                  className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-60 text-white rounded-lg font-semibold"
                >
                  {isSubmittingCheckout ? 'Mengirim...' : 'Kirim Konfirmasi Pembayaran'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RECEIPT PREVIEW MODAL */}
      {previewOrder && previewOrder.paymentReceiptUrl && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs">
            <div className="px-5 py-3.5 border-b border-[#F0F0F0] flex items-center justify-between">
              <div className="font-semibold text-slate-900 text-sm">
                Bukti Pembayaran — {previewOrder.invoiceCode}
              </div>
              <button
                type="button"
                onClick={() => setPreviewOrder(null)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-900 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 flex justify-center bg-[#FAFAFA]">
              <img
                src={previewOrder.paymentReceiptUrl}
                alt={`Bukti ${previewOrder.invoiceCode}`}
                className="max-h-[60vh] w-auto object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
      {/* QRIS ZOOM PREVIEW MODAL */}
      {previewQrisOpen && platformBilling.qrisImageUrl && (
        <div className="fixed inset-0 z-[60] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-sm w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs">
            <div className="px-5 py-3.5 border-b border-[#F0F0F0] flex items-center justify-between">
              <div className="font-semibold text-slate-900 text-sm inline-flex items-center gap-1.5">
                <QrCode className="w-4 h-4 text-[#1677FF]" />
                <span>QRIS Pembayaran Platform</span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewQrisOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-900 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 flex flex-col items-center gap-3 bg-[#FAFAFA]">
              <div className="bg-white p-3 rounded-xl border border-[#E6EBF1] shadow-xs">
                <img
                  src={platformBilling.qrisImageUrl}
                  alt="QRIS Pembayaran Platform"
                  className="max-h-[55vh] w-auto object-contain rounded"
                />
              </div>
              <div className="text-center text-[11px] text-slate-600">
                <strong>{platformBilling.accountHolder}</strong> &bull; {platformBilling.bankName}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
