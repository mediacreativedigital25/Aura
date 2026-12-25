import React, { useState, useEffect, useMemo } from 'react';
import {
  Booking,
  CashBankAccount,
  MUAProfile,
  RecentOrderSummary,
  ServiceCategoryItem,
  ServicePackage,
} from '../types/mua';
import {
  formatRupiah,
  formatIndonesianDate,
  generateBookingConfirmationMessage,
  createDirectWhatsAppUrl,
} from '../lib/fonnte';
import { EXTRA_MAKEUP_FEE_PER_PERSON } from '../lib/bookingCategories';
import { getTenantTimezoneAbbr } from '../lib/timezone';
import { formatDistanceKm } from '../lib/wilayah';
import {
  MAX_IMAGE_UPLOAD_BYTES,
  detectImageMimeFromDataUrl,
  estimateDataUrlByteLength,
  readAndCompressImage,
} from '../lib/imageUpload';
import { sortByNewestCodeOrDate } from '../lib/documentCodes';
import { getSafeHref } from '../lib/safeUrl';
import {
  lookupPublicOrder,
  uploadPublicOrderReceipt,
  submitPublicOrderPaymentProof,
  PublicPaymentHistoryItem,
  store,
} from '../lib/store';
import {
  ArrowLeft,
  Search,
  CheckCircle2,
  Clock,
  Upload,
  FileText,
  Phone,
  Users,
  Copy,
  Check,
  AlertCircle,
  PackageSearch,
  Building2,
  Image as ImageIcon,
  Calendar,
  MapPin,
  Send,
  XCircle,
  Ban,
} from 'lucide-react';

interface OrderTrackingPageProps {
  profile: MUAProfile;
  packages?: ServicePackage[];
  cashAccounts?: CashBankAccount[];
  recentOrders?: RecentOrderSummary[];
  serviceCategories?: ServiceCategoryItem[];
  initialBooking?: Booking | null;
  initialOrderCode?: string;
  onNavigateHome: () => void;
  onOpenInvoiceModal: (booking: Booking) => void;
  onOrderUpdated?: (booking: Booking) => void;
}

type DetailTab = 'payment' | 'summary' | 'status';

export const OrderTrackingPage: React.FC<OrderTrackingPageProps> = ({
  profile,
  packages = [],
  cashAccounts = [],
  recentOrders = [],
  serviceCategories = [],
  initialBooking = null,
  initialOrderCode = '',
  onNavigateHome,
  onOpenInvoiceModal,
  onOrderUpdated,
}) => {
  const [activeBooking, setActiveBooking] = useState<Booking | null>(initialBooking);
  const [activeTab, setActiveTab] = useState<DetailTab>(() => {
    if (
      initialBooking &&
      (initialBooking.paymentReceiptUrl ||
        initialBooking.paymentStatus === 'paid_in_full' ||
        initialBooking.status === 'confirmed')
    ) {
      return 'summary';
    }
    return 'payment';
  });

  const [lookupBankAccounts, setLookupBankAccounts] = useState<CashBankAccount[]>(() => {
    const src = cashAccounts.length > 0 ? cashAccounts : store.getCashAccounts();
    return src.filter(
      (a) =>
        (a.type === 'bank' || a.type === 'qris') &&
        a.isActive &&
        a.showInCheckout !== false
    );
  });

  // Search form state
  const [orderCodeInput, setOrderCodeInput] = useState<string>(
    initialOrderCode || initialBooking?.soCode || initialBooking?.bookingCode || ''
  );
  const [phoneInput, setPhoneInput] = useState<string>(initialBooking?.clientPhone || '');
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string>('');

  // Upload & Submit payment proof state
  const [senderName, setSenderName] = useState<string>(initialBooking?.paymentSenderName || '');
  const [selectedBankId, setSelectedBankId] = useState<string>(
    initialBooking?.selectedBankAccountId || ''
  );
  const [selectedBankLabel, setSelectedBankLabel] = useState<string>(
    initialBooking?.selectedBankName || ''
  );
  const [payAmountInput, setPayAmountInput] = useState<string>('');
  const [payMethodInput, setPayMethodInput] = useState<'Transfer Bank' | 'QRIS' | 'Tunai'>(
    'Transfer Bank'
  );
  const [payCategoryInput, setPayCategoryInput] = useState<'dp' | 'pelunasan'>('dp');
  const [payNotesInput, setPayNotesInput] = useState<string>('');
  const [stagedReceiptUrl, setStagedReceiptUrl] = useState<string>('');
  const [paymentHistory, setPaymentHistory] = useState<PublicPaymentHistoryItem[]>([]);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [isSubmittingProof, setIsSubmittingProof] = useState<boolean>(false);
  const [uploadStatus, setUploadStatus] = useState<{
    type: 'success' | 'error' | null;
    message: string;
  }>({ type: null, message: '' });
  const [copiedBankId, setCopiedBankId] = useState<string | null>(null);

  const resolveBookingDpPolicy = (b: Booking) => {
    const total = b.totalPrice || 0;
    const defaultDpPct = profile.dpPercentage || 30;
    const catalog = packages.length > 0 ? packages : store.getPackages();
    const pkgIdCandidates = [
      b.cartItems?.[0]?.packageId,
      b.decorPackageId,
      b.serviceId,
    ].filter((v): v is string => Boolean(v));
    const matchedPkg =
      catalog.find((p) => pkgIdCandidates.includes(p.id)) ||
      catalog.find((p) => p.name && b.serviceName?.toLowerCase().includes(p.name.toLowerCase()));
    const specificMinDp = matchedPkg && matchedPkg.downPaymentMin > 0 ? matchedPkg.downPaymentMin : 0;
    const dpTarget =
      specificMinDp > 0
        ? Math.min(total, specificMinDp)
        : Math.round((total * defaultDpPct) / 100);
    const dpLabel =
      specificMinDp > 0 ? `Min. ${formatRupiah(dpTarget)}` : `${defaultDpPct}%`;
    return { dpTarget, dpLabel, isSpecificPackageDp: specificMinDp > 0, defaultDpPct };
  };

  const initDefaultPayInputs = (b: Booking) => {
    const total = b.totalPrice || 0;
    const paid = b.dpPaid || 0;
    const remaining = Math.max(0, total - paid);
    const { dpTarget } = resolveBookingDpPolicy(b);
    const suggested = b.paymentPlan === 'full' ? remaining : paid > 0 ? remaining : Math.min(remaining, dpTarget);
    setPayAmountInput(String(Math.max(0, suggested)));
    setPayCategoryInput(b.paymentPlan === 'full' || (paid > 0 && suggested >= remaining) ? 'pelunasan' : 'dp');
    setPayMethodInput(b.paymentMethod === 'qris' ? 'QRIS' : 'Transfer Bank');
  };

  useEffect(() => {
    if (initialBooking) {
      setActiveBooking(initialBooking);
      setOrderCodeInput(initialBooking.soCode || initialBooking.bookingCode);
      setPhoneInput(initialBooking.clientPhone);
      setSenderName(initialBooking.paymentSenderName || '');
      setSelectedBankId(initialBooking.selectedBankAccountId || '');
      setSelectedBankLabel(initialBooking.selectedBankName || '');
      setStagedReceiptUrl('');
      initDefaultPayInputs(initialBooking);
      setActiveTab(
        initialBooking.paymentStatus === 'paid_in_full' ? 'summary' : 'payment'
      );
      // Fetch latest paymentHistory from server for this booking
      const code = initialBooking.soCode || initialBooking.bookingCode;
      if (code && initialBooking.clientPhone) {
        lookupPublicOrder(code, initialBooking.clientPhone).then((res) => {
          if (res.ok && res.paymentHistory) {
            setPaymentHistory(res.paymentHistory);
          }
          if (res.ok && Array.isArray(res.bankAccounts)) {
            setLookupBankAccounts(res.bankAccounts);
          }
        });
      }
    }
  }, [initialBooking]);

  useEffect(() => {
    const src = cashAccounts.length > 0 ? cashAccounts : store.getCashAccounts();
    const activeAccounts = src.filter(
      (a) =>
        (a.type === 'bank' || a.type === 'qris') &&
        a.isActive &&
        a.showInCheckout !== false
    );
    setLookupBankAccounts(activeAccounts);
  }, [cashAccounts]);

  useEffect(() => {
    if (!initialOrderCode || activeBooking) return;
    const matchRecent = recentOrders.find(
      (r) => r.bookingCode.toUpperCase() === initialOrderCode.toUpperCase()
    );
    if (matchRecent) {
      setOrderCodeInput(matchRecent.bookingCode);
      setPhoneInput(matchRecent.clientPhone);
      handlePerformLookup(matchRecent.bookingCode, matchRecent.clientPhone);
    }
  }, [initialOrderCode]);

  const handlePerformLookup = async (code: string, phone: string) => {
    setIsSearching(true);
    setSearchError('');
    setUploadStatus({ type: null, message: '' });
    try {
      const res = await lookupPublicOrder(code, phone);
      if (res.ok && res.booking) {
        setActiveBooking(res.booking);
        store.rememberRecentOrder(res.booking);
        setSenderName(res.booking.paymentSenderName || '');
        setSelectedBankId(res.booking.selectedBankAccountId || '');
        setSelectedBankLabel(res.booking.selectedBankName || '');
        setStagedReceiptUrl('');
        setPaymentHistory(res.paymentHistory || []);
        initDefaultPayInputs(res.booking);
        setActiveTab(res.booking.paymentStatus === 'paid_in_full' ? 'status' : 'payment');
        if (res.bankAccounts && res.bankAccounts.length > 0) {
          setLookupBankAccounts(res.bankAccounts);
        }
      } else {
        setSearchError(res.error || 'Pesanan tidak ditemukan.');
      }
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    handlePerformLookup(orderCodeInput, phoneInput);
  };

  const handleReceiptFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeBooking) return;

    setIsUploading(true);
    setUploadStatus({ type: null, message: '' });

    try {
      const imageDataUrl = await readAndCompressImage(file, 1400, 0.85, true);
      const detectedMime = detectImageMimeFromDataUrl(imageDataUrl);
      if (!detectedMime) {
        throw new Error('Format gambar bukti transfer tidak valid atau gagal diproses.');
      }
      if (estimateDataUrlByteLength(imageDataUrl) > MAX_IMAGE_UPLOAD_BYTES) {
        throw new Error(
          'Ukuran file bukti transfer melebihi batas maksimum 2 MB. Silakan gunakan gambar yang lebih kecil.'
        );
      }

      const targetCode = activeBooking.soCode || activeBooking.bookingCode;
      const targetPhone = phoneInput.trim() || activeBooking.clientPhone;

      const res = await uploadPublicOrderReceipt({
        orderCode: targetCode,
        phone: targetPhone,
        contentType: detectedMime,
        base64Data: imageDataUrl,
        paymentSenderName: senderName.trim() || undefined,
        selectedBankName: selectedBankLabel || activeBooking.selectedBankName || undefined,
      });

      if (res.ok && (res.url || res.booking?.paymentReceiptUrl)) {
        const uploadedUrl = res.url || res.booking?.paymentReceiptUrl || '';
        setStagedReceiptUrl(uploadedUrl);
        if (res.booking) {
          setActiveBooking(res.booking);
        }
        setUploadStatus({
          type: 'success',
          message:
            'Foto bukti transfer berhasil diunggah. Pastikan nominal & data sesuai lalu tekan tombol "Kirim Bukti Pembayaran".',
        });
      } else {
        setUploadStatus({
          type: 'error',
          message: res.error || 'Gagal mengunggah bukti transfer.',
        });
      }
    } catch (err: unknown) {
      setUploadStatus({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'File gambar tidak valid atau gagal diproses.',
      });
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmitPaymentProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBooking) return;
    if (!stagedReceiptUrl) {
      setUploadStatus({
        type: 'error',
        message: 'Silakan pilih dan unggah foto bukti transfer terlebih dahulu.',
      });
      return;
    }
    const numericAmount = Math.max(0, parseInt(payAmountInput.replace(/[^\d]/g, ''), 10) || 0);
    if (numericAmount <= 0) {
      setUploadStatus({
        type: 'error',
        message: 'Mohon masukkan nominal transfer yang valid.',
      });
      return;
    }

    const totalBill = activeBooking.totalPrice || 0;
    const paidSoFar = activeBooking.dpPaid || 0;
    const remainingBill = Math.max(0, totalBill - paidSoFar);
    const { dpTarget, dpLabel } = resolveBookingDpPolicy(activeBooking);
    const minDpRequired = Math.min(remainingBill, dpTarget);

    if (paidSoFar === 0 && remainingBill > 0 && numericAmount < minDpRequired) {
      setUploadStatus({
        type: 'error',
        message: `Pembayaran pertama minimal DP (${dpLabel}: ${formatRupiah(minDpRequired)}). Setelah DP terverifikasi, sisa tagihan dapat dicicil bebas.`,
      });
      return;
    }
    if (remainingBill > 0 && numericAmount > remainingBill) {
      setUploadStatus({
        type: 'error',
        message: `Nominal melebihi sisa tagihan saat ini (${formatRupiah(remainingBill)}).`,
      });
      return;
    }

    setIsSubmittingProof(true);
    setUploadStatus({ type: null, message: '' });

    try {
      const targetCode = activeBooking.soCode || activeBooking.bookingCode;
      const targetPhone = phoneInput.trim() || activeBooking.clientPhone;
      const res = await submitPublicOrderPaymentProof({
        orderCode: targetCode,
        phone: targetPhone,
        receiptUrl: stagedReceiptUrl,
        amount: numericAmount,
        method: payMethodInput,
        category: payCategoryInput,
        accountId: selectedBankId || lookupBankAccounts[0]?.id,
        selectedBankName: selectedBankLabel || lookupBankAccounts[0]?.name || undefined,
        senderName: senderName.trim() || undefined,
        notes: payNotesInput.trim() || undefined,
      });

      if (res.ok && res.transaction) {
        if (res.booking) {
          setActiveBooking(res.booking);
          onOrderUpdated?.(res.booking);
        }
        setPaymentHistory((prev) => [res.transaction!, ...prev]);
        setStagedReceiptUrl('');
        setPayNotesInput('');
        setUploadStatus({
          type: 'success',
          message: res.ownerNotified
            ? 'Bukti pembayaran berhasil dikirim dengan status Pending Verifikasi. Notifikasi WhatsApp telah dikirim ke Owner.'
            : 'Bukti pembayaran berhasil dikirim dan masuk ke Penerimaan Pembayaran admin dengan status Pending Verifikasi.',
        });
      } else {
        setUploadStatus({
          type: 'error',
          message: res.error || 'Gagal mengirim bukti pembayaran.',
        });
      }
    } finally {
      setIsSubmittingProof(false);
    }
  };

  const handleCopyAccount = (id: string, num?: string) => {
    if (!num) return;
    navigator.clipboard.writeText(num);
    setCopiedBankId(id);
    setTimeout(() => setCopiedBankId(null), 2500);
  };

  const dpPercentage = profile.dpPercentage || 30;
  const activeDpPolicy = useMemo(
    () => (activeBooking ? resolveBookingDpPolicy(activeBooking) : { dpTarget: 0, dpLabel: `${dpPercentage}%`, isSpecificPackageDp: false, defaultDpPct: dpPercentage }),
    [activeBooking, packages, dpPercentage]
  );

  const sortedPaymentHistory = useMemo(
    () => sortByNewestCodeOrDate(paymentHistory, (item) => item.receiptCode),
    [paymentHistory]
  );

  const paymentSummary = useMemo(() => {
    if (!activeBooking) return null;
    const total = activeBooking.totalPrice || 0;
    const paid = activeBooking.dpPaid || 0;
    const dpTarget = activeDpPolicy.dpTarget;
    const isFullPlan = activeBooking.paymentPlan === 'full';
    const initialTransferTarget = isFullPlan ? total : dpTarget;
    const remaining = Math.max(0, total - paid);
    const percentPaid = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0;

    const verifiedItems = sortedPaymentHistory.filter(
      (item) => item.verificationStatus === 'verified'
    );
    const pendingItems = sortedPaymentHistory.filter(
      (item) => item.verificationStatus === 'pending'
    );
    const pendingTotal = pendingItems.reduce((sum, item) => sum + (item.amount || 0), 0);

    return {
      total,
      paid,
      dpTarget,
      dpLabel: activeDpPolicy.dpLabel,
      isFullPlan,
      initialTransferTarget,
      remaining,
      percentPaid,
      verifiedCount: verifiedItems.length,
      pendingCount: pendingItems.length,
      pendingTotal,
      lastVerifiedPayment: verifiedItems[0] || null,
      lastPendingPayment: pendingItems[0] || null,
    };
  }, [activeBooking, activeDpPolicy, sortedPaymentHistory]);

  const timelineSteps = useMemo(() => {
    if (!activeBooking || !paymentSummary) return [];
    const hasReceipt =
      Boolean(activeBooking.paymentReceiptUrl) ||
      activeBooking.dpPaid > 0 ||
      paymentSummary.pendingCount > 0;
    const isConfirmed =
      activeBooking.status === 'confirmed' ||
      activeBooking.status === 'reminder_sent' ||
      activeBooking.status === 'completed' ||
      Boolean(activeBooking.blCode);
    const isCompleted = activeBooking.status === 'completed';

    let paymentDetail = 'Silakan unggah bukti di tab Bayar';
    if (paymentSummary.remaining === 0 && paymentSummary.total > 0) {
      paymentDetail = paymentSummary.lastVerifiedPayment
        ? `Lunas 100% · Terakhir ${formatIndonesianDate(paymentSummary.lastVerifiedPayment.date)}`
        : 'Pembayaran lunas terverifikasi';
    } else if (paymentSummary.paid > 0 && paymentSummary.pendingCount > 0) {
      paymentDetail = `Terbayar ${formatRupiah(paymentSummary.paid)} · ${paymentSummary.pendingCount} bukti pending`;
    } else if (paymentSummary.paid > 0) {
      paymentDetail = `Terbayar ${formatRupiah(paymentSummary.paid)} · Sisa ${formatRupiah(paymentSummary.remaining)}`;
    } else if (paymentSummary.pendingCount > 0 || activeBooking.paymentReceiptUrl) {
      paymentDetail = 'Bukti terkirim · Menunggu verifikasi';
    }

    return [
      {
        label: 'Pesanan Dibuat',
        detail: `Kode ${activeBooking.soCode || activeBooking.bookingCode}`,
        done: true,
      },
      {
        label: paymentSummary.remaining === 0 && paymentSummary.total > 0 ? 'Pembayaran Lunas' : 'Pembayaran / DP',
        detail: paymentDetail,
        done: hasReceipt,
      },
      {
        label: 'Jadwal Terkonfirmasi',
        detail: isConfirmed
          ? `Booking ${activeBooking.blCode || 'Terkonfirmasi'}`
          : 'Menunggu verifikasi tim administrasi',
        done: isConfirmed,
      },
      {
        label: 'Pelaksanaan Acara',
        detail: isCompleted
          ? 'Selesai dilaksanakan'
          : `${formatIndonesianDate(activeBooking.eventDate)} · ${activeBooking.eventTime} ${getTenantTimezoneAbbr(profile)}`,
        done: isCompleted,
      },
    ];
  }, [activeBooking, paymentSummary, profile]);

  return (
    <div className="min-h-screen bg-[#FAF8F5] pb-20 text-stone-900">
      {/* Top Bar */}
      <div className="bg-white border-b border-stone-200/80 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-stone-500 min-w-0">
            <button
              type="button"
              onClick={onNavigateHome}
              className="hover:text-stone-950 font-medium inline-flex items-center gap-1.5 transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>Beranda</span>
            </button>
            <span aria-hidden="true" className="shrink-0">/</span>
            <span className="font-semibold text-stone-900 truncate">
              {activeBooking ? (
                <>
                  <span className="hidden sm:inline">Pesanan </span>
                  <span className="font-mono">{activeBooking.soCode || activeBooking.bookingCode}</span>
                </>
              ) : (
                'Cek Pesanan'
              )}
            </span>
          </div>

          {activeBooking && (
            <button
              type="button"
              onClick={() => {
                setActiveBooking(null);
                setSearchError('');
                setUploadStatus({ type: null, message: '' });
              }}
              className="text-xs font-medium text-stone-600 hover:text-stone-950 inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Cari Lain</span>
              <span className="hidden sm:inline">Cari Pesanan Lain</span>
            </button>
          )}
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-3.5 sm:px-6 lg:px-8 pt-5 sm:pt-8">
        {/* VIEW A: LOOKUP FORM */}
        {!activeBooking ? (
          <div className="max-w-xl mx-auto space-y-6">
            <div className="text-center space-y-2">
              <p className="text-xs uppercase tracking-widest text-stone-500">
                Pelacakan Mandiri · Pembayaran DP
              </p>
              <h1 className="font-serif text-2xl sm:text-4xl font-normal text-stone-900 [text-wrap:balance]">
                Cek Status &amp; Detail Pesanan
              </h1>
              <p className="text-xs sm:text-sm text-stone-500 leading-relaxed">
                Masukkan kode pesanan dan nomor WhatsApp pemesan untuk melihat ringkasan, status konfirmasi, atau unggah bukti transfer.
              </p>
            </div>

            <form
              onSubmit={handleSearchSubmit}
              className="bg-white rounded-2xl border border-stone-200/90 p-5 sm:p-6 space-y-3.5"
            >
              <div>
                <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                  Kode Pesanan / Invoice *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: SO2026120001"
                  value={orderCodeInput}
                  onChange={(e) => setOrderCodeInput(e.target.value.toUpperCase())}
                  className="w-full h-9 px-3 text-xs font-mono uppercase border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                  Nomor WhatsApp Saat Checkout *
                </label>
                <input
                  type="tel"
                  required
                  placeholder="Contoh: 081234567890"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  className="w-full h-9 px-3 text-xs font-sans tabular-nums border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                />
              </div>

              {searchError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{searchError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSearching}
                className="w-full h-9 px-4 bg-stone-900 hover:bg-stone-800 disabled:bg-stone-400 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5"
              >
                <PackageSearch className="w-3.5 h-3.5" />
                <span>{isSearching ? 'Mencari Pesanan...' : 'Cek Pesanan Sekarang'}</span>
              </button>
            </form>

            {recentOrders.length > 0 && (
              <div className="bg-white rounded-2xl border border-stone-200/90 p-5 space-y-3">
                <h2 className="font-serif text-base font-semibold text-stone-900">
                  Pesanan Terakhir di Perangkat Ini
                </h2>
                <div className="divide-y divide-stone-100">
                  {recentOrders.map((item) => (
                    <button
                      key={item.bookingCode}
                      type="button"
                      onClick={() => {
                        setOrderCodeInput(item.bookingCode);
                        setPhoneInput(item.clientPhone);
                        handlePerformLookup(item.bookingCode, item.clientPhone);
                      }}
                      className="w-full py-3 first:pt-1 last:pb-1 text-left flex items-center justify-between gap-3 hover:bg-stone-50/80 rounded-lg px-2 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs text-stone-500">
                          <span className="font-mono font-semibold text-stone-900">
                            {item.bookingCode}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{item.clientName}</span>
                        </div>
                        <p className="text-xs text-stone-600 truncate mt-0.5">
                          {item.serviceName}
                        </p>
                      </div>
                      <span className="financial-amount text-xs font-semibold text-stone-900 shrink-0">
                        {formatRupiah(item.totalPrice)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* VIEW B: COMPACT TABBED ORDER DETAIL */
          <div className="space-y-4 sm:space-y-5">
            {/* Compact Confirmation / Invoice Header Card */}
            <div className="bg-white rounded-2xl border border-stone-200/90 p-4 sm:p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5 sm:gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] sm:text-xs text-stone-500">
                    <span className="font-mono font-semibold text-stone-900">
                      {activeBooking.soCode || activeBooking.bookingCode}
                    </span>
                    {activeBooking.inCode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{activeBooking.inCode}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-semibold ${
                        activeBooking.status === 'cancelled'
                          ? 'text-rose-700'
                          : 'text-amber-800'
                      }`}
                    >
                      {activeBooking.status === 'cancelled'
                        ? 'Acara Dibatalkan'
                        : activeBooking.paymentStatus === 'paid_in_full'
                        ? 'Lunas Terverifikasi'
                        : activeBooking.paymentStatus === 'dp_paid'
                        ? 'DP Terverifikasi'
                        : activeBooking.paymentPlan === 'full'
                        ? 'Menunggu Verifikasi Pelunasan'
                        : 'Menunggu Verifikasi DP'}
                    </span>
                  </div>
                  <h1 className="font-serif text-lg sm:text-3xl font-normal text-stone-900 leading-snug break-words">
                    Booking Confirmation · {activeBooking.clientName}
                  </h1>
                </div>

                <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full md:w-auto">
                  <button
                    type="button"
                    onClick={() => onOpenInvoiceModal(activeBooking)}
                    className="h-9 px-3 sm:px-3.5 bg-stone-100 hover:bg-stone-200 text-stone-900 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>Invoice PDF</span>
                  </button>

                  <a
                    href={createDirectWhatsAppUrl(
                      profile.whatsappNumber,
                      generateBookingConfirmationMessage(activeBooking, profile)
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="h-9 px-3 sm:px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Phone className="w-3.5 h-3.5 shrink-0" />
                    <span className="sm:hidden">WhatsApp</span>
                    <span className="hidden sm:inline">Konfirmasi via WhatsApp</span>
                  </a>
                </div>
              </div>

              {/* Cancelled Booking Notice Banner */}
              {activeBooking.status === 'cancelled' && (
                <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 space-y-2 text-xs">
                  <div className="flex items-start gap-2.5">
                    <Ban className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <div className="space-y-1 min-w-0 flex-1">
                      <p className="font-semibold text-rose-900">
                        Pesanan / Acara Ini Telah Dibatalkan
                        {activeBooking.cancelledAt
                          ? ` (${formatIndonesianDate(activeBooking.cancelledAt)})`
                          : ''}
                      </p>
                      {activeBooking.cancellationReason && (
                        <p className="text-rose-800 leading-relaxed">
                          Alasan: {activeBooking.cancellationReason}
                        </p>
                      )}
                      <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                        <span>
                          Status Dana:{' '}
                          <strong>
                            {(activeBooking.refundAmount || 0) > 0
                              ? `Refund ${formatRupiah(activeBooking.refundAmount || 0)}${
                                  activeBooking.refundPercent
                                    ? ` (${activeBooking.refundPercent}%)`
                                    : ''
                                }`
                              : (activeBooking.dpPaid || 0) > 0
                              ? 'Dana Hangus (Tidak ada refund)'
                              : 'Belum ada pembayaran masuk'}
                          </strong>
                        </span>
                        {activeBooking.refundReceiptCode && (
                          <span className="font-mono">
                            Ref: {activeBooking.refundReceiptCode}
                          </span>
                        )}
                        {getSafeHref(activeBooking.refundReceiptUrl) && (
                          <a
                            href={getSafeHref(activeBooking.refundReceiptUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold underline text-rose-900 hover:text-rose-950"
                          >
                            Lihat Bukti Refund
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Persistent Payment Summary Strip (visible across all tabs) */}
              {paymentSummary && (
                <div className="pt-3 border-t border-stone-100 space-y-2.5">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3">
                    <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/70 min-w-0">
                      <span className="text-[10px] sm:text-[11px] font-medium text-stone-500 block">
                        Total Tagihan
                      </span>
                      <p className="financial-amount text-sm sm:text-base font-semibold text-stone-900 mt-0.5 tabular-nums truncate">
                        {formatRupiah(paymentSummary.total)}
                      </p>
                    </div>

                    <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/70 min-w-0">
                      <span className="text-[10px] sm:text-[11px] font-medium text-emerald-800/80 block">
                        Sudah Dibayar
                      </span>
                      <p className="financial-amount text-sm sm:text-base font-semibold text-emerald-700 mt-0.5 tabular-nums truncate">
                        {formatRupiah(paymentSummary.paid)}
                      </p>
                    </div>

                    <div
                      className={`p-3 rounded-xl border min-w-0 ${
                        paymentSummary.remaining === 0
                          ? 'bg-emerald-50/70 border-emerald-200/70'
                          : 'bg-amber-50/70 border-amber-200/80'
                      }`}
                    >
                      <span
                        className={`text-[10px] sm:text-[11px] font-medium block ${
                          paymentSummary.remaining === 0 ? 'text-emerald-800/80' : 'text-amber-800/90'
                        }`}
                      >
                        Sisa Tagihan
                      </span>
                      <p
                        className={`financial-amount text-sm sm:text-base font-semibold mt-0.5 tabular-nums truncate ${
                          paymentSummary.remaining === 0 ? 'text-emerald-700' : 'text-amber-800'
                        }`}
                      >
                        {paymentSummary.remaining === 0
                          ? 'Lunas'
                          : formatRupiah(paymentSummary.remaining)}
                      </p>
                    </div>

                    <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/70 min-w-0">
                      <span className="text-[10px] sm:text-[11px] font-medium text-stone-500 block">
                        Terakhir Bayar
                      </span>
                      {paymentSummary.lastVerifiedPayment ? (
                        <>
                          <p className="text-xs sm:text-sm font-semibold text-stone-900 mt-0.5 truncate">
                            {formatIndonesianDate(paymentSummary.lastVerifiedPayment.date)}
                          </p>
                          <p className="text-[10px] text-stone-500 tabular-nums truncate">
                            {formatRupiah(paymentSummary.lastVerifiedPayment.amount)}
                          </p>
                        </>
                      ) : paymentSummary.lastPendingPayment ? (
                        <>
                          <p className="text-xs font-semibold text-amber-800 mt-0.5 truncate">
                            Menunggu verifikasi
                          </p>
                          <p className="text-[10px] text-amber-700/90 tabular-nums truncate">
                            {formatIndonesianDate(paymentSummary.lastPendingPayment.date)}
                          </p>
                        </>
                      ) : (
                        <p className="text-xs sm:text-sm font-medium text-stone-500 mt-0.5 truncate">
                          Belum ada
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Progress bar + quick action */}
                  <div className="space-y-1.5">
                    <div className="w-full h-1.5 rounded-full bg-stone-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          paymentSummary.percentPaid >= 100 ? 'bg-emerald-600' : 'bg-amber-500'
                        }`}
                        style={{ width: `${paymentSummary.percentPaid}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-stone-600">
                        <span className="font-semibold tabular-nums text-stone-800">
                          {paymentSummary.percentPaid >= 100
                            ? 'Lunas 100%'
                            : `${paymentSummary.percentPaid}% terbayar`}
                        </span>
                        {paymentSummary.pendingCount > 0 && (
                          <span className="text-amber-800 font-medium inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>
                              {paymentSummary.pendingCount} bukti ({formatRupiah(paymentSummary.pendingTotal)}) pending verifikasi
                            </span>
                          </span>
                        )}
                      </div>
                      {activeBooking.status !== 'cancelled' &&
                        paymentSummary.remaining > 0 &&
                        activeTab !== 'payment' && (
                          <button
                            type="button"
                            onClick={() => setActiveTab('payment')}
                            className="text-[11px] font-semibold text-amber-800 hover:text-amber-950 underline underline-offset-2 whitespace-nowrap"
                          >
                            {paymentSummary.paid > 0 ? 'Bayar Sisa / Cicil →' : 'Upload Bukti Bayar →'}
                          </button>
                        )}
                    </div>
                  </div>
                </div>
              )}

              {/* 3-Tab Segmented Switcher — short labels on mobile to prevent overlap */}
              <div
                role="tablist"
                aria-label="Detail pesanan"
                className="grid grid-cols-3 gap-1 p-1 bg-stone-100 rounded-xl"
              >
                {[
                  { id: 'summary' as DetailTab, mobileLabel: 'Ringkasan', desktopLabel: 'Ringkasan Invoice' },
                  { id: 'payment' as DetailTab, mobileLabel: 'Bayar', desktopLabel: 'Pembayaran' },
                  { id: 'status' as DetailTab, mobileLabel: 'Progres', desktopLabel: 'Status Progres' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={`min-w-0 min-h-[38px] sm:min-h-[34px] px-1.5 sm:px-3 rounded-lg text-[11px] sm:text-xs font-medium transition-all flex items-center justify-center text-center leading-tight ${
                      activeTab === tab.id
                        ? 'bg-white text-stone-900 shadow-xs font-semibold'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    <span className="sm:hidden truncate">{tab.mobileLabel}</span>
                    <span className="hidden sm:inline truncate">{tab.desktopLabel}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* TAB 1: UPLOAD BUKTI TRANSFER & REKENING */}
            {activeTab === 'payment' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
                <div className="lg:col-span-6 bg-white rounded-2xl border border-stone-200/90 p-4 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2 pb-2 border-b border-stone-100">
                    <Building2 className="w-4 h-4 text-amber-800 shrink-0" />
                    <h2 className="font-serif text-base font-semibold text-stone-900">
                      Informasi Transfer Pembayaran
                    </h2>
                  </div>

                  {paymentSummary && paymentSummary.remaining > 0 ? (
                    <div className="p-4 bg-stone-50 border border-stone-200/80 rounded-xl space-y-1">
                      <span className="text-xs font-medium text-stone-600 block">
                        {paymentSummary.isFullPlan
                          ? 'Target Pembayaran Lunas (100%)'
                          : `Nominal Uang Muka / DP (${paymentSummary.dpLabel})`}
                      </span>
                      <p className="financial-amount text-2xl font-semibold text-stone-900">
                        {formatRupiah(
                          activeBooking.dpPaid > 0
                            ? paymentSummary.remaining
                            : paymentSummary.initialTransferTarget
                        )}
                      </p>
                      <span className="text-[11px] text-stone-500 block">
                        Total Tagihan: {formatRupiah(paymentSummary.total)} · Sisa belum lunas:{' '}
                        {formatRupiah(paymentSummary.remaining)}
                      </span>
                    </div>
                  ) : (
                    <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 font-medium">
                      Pembayaran untuk pesanan ini sudah lunas. Terima kasih!
                    </div>
                  )}

                  {(() => {
                    const bankOnly = lookupBankAccounts.filter((a) => a.type === 'bank');
                    const qrisOnly = lookupBankAccounts.filter(
                      (a) => a.type === 'qris' && a.qrisImageUrl
                    );
                    if (bankOnly.length === 0 && qrisOnly.length === 0) {
                      return (
                        <div className="p-3 bg-stone-50 rounded-xl border border-stone-200/70 text-[11px] text-stone-600">
                          Hubungi admin untuk informasi rekening transfer.
                        </div>
                      );
                    }
                    return (
                      <div className="space-y-3">
                        {bankOnly.length > 0 && (
                          <div className="space-y-2">
                            <span className="text-[11px] font-semibold text-stone-600 block">
                              Rekening Bank Resmi:
                            </span>
                            {bankOnly.map((b) => (
                              <div
                                key={b.id}
                                className="p-3 bg-stone-50 rounded-xl border border-stone-200/70 flex items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <span className="font-semibold text-stone-900 block break-words">{b.name}</span>
                                  <span className="font-mono text-[11px] text-stone-700 tabular-nums block break-all">
                                    {b.accountNumber}
                                  </span>
                                  {b.accountHolder && (
                                    <span className="text-[11px] text-stone-500 block break-words">
                                      a/n {b.accountHolder}
                                    </span>
                                  )}
                                </div>
                                {b.accountNumber && (
                                  <button
                                    type="button"
                                    onClick={() => handleCopyAccount(b.id, b.accountNumber)}
                                    className="w-8 h-8 flex items-center justify-center text-stone-500 hover:text-stone-900 hover:bg-stone-200/70 rounded-lg transition-colors shrink-0"
                                    title="Salin Nomor Rekening"
                                  >
                                    {copiedBankId === b.id ? (
                                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                  </button>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                        {qrisOnly.length > 0 && (
                          <div className="space-y-2">
                            <span className="text-[11px] font-semibold text-stone-600 block">
                              QRIS Resmi:
                            </span>
                            {qrisOnly.map((q) => (
                              <div
                                key={q.id}
                                className="p-3 bg-stone-50 rounded-xl border border-stone-200/70 flex items-start gap-3 text-xs"
                              >
                                <img
                                  src={q.qrisImageUrl}
                                  alt={`QRIS ${q.name}`}
                                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg border border-stone-200 bg-white object-contain shrink-0"
                                />
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <span className="font-semibold text-stone-900 block break-words">{q.name}</span>
                                  {q.accountHolder && (
                                    <span className="text-[11px] text-stone-600 block break-words">
                                      {q.accountHolder}
                                    </span>
                                  )}
                                  {q.accountNumber && (
                                    <span className="font-mono text-[10px] text-stone-500 block break-all">
                                      NMID: {q.accountNumber}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {activeBooking.status === 'cancelled' ? (
                  <div className="lg:col-span-6 bg-white rounded-2xl border border-stone-200/90 p-4 sm:p-6 space-y-4">
                    <div className="flex items-center gap-2 pb-2 border-b border-stone-100">
                      <Ban className="w-4 h-4 text-rose-600 shrink-0" />
                      <h2 className="font-serif text-base font-semibold text-stone-900">
                        Upload Pembayaran Ditutup
                      </h2>
                    </div>
                    <p className="text-xs text-stone-600 leading-relaxed">
                      Pesanan ini telah dibatalkan sehingga upload bukti transfer baru sudah
                      dinonaktifkan. Jika Anda memiliki pertanyaan terkait refund, silakan
                      hubungi admin melalui WhatsApp.
                    </p>
                    {sortedPaymentHistory.length > 0 && (
                      <div className="pt-3 border-t border-stone-100 space-y-2">
                        <h3 className="text-xs font-semibold text-stone-800">
                          Riwayat Bukti Pembayaran ({sortedPaymentHistory.length})
                        </h3>
                        {sortedPaymentHistory.map((item) => (
                          <div
                            key={item.id}
                            className="p-3 rounded-xl border border-stone-200/80 bg-stone-50/70 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <div>
                              <span className="font-mono font-semibold text-stone-900">
                                {item.receiptCode}
                              </span>
                              <p className="text-stone-500">
                                {formatIndonesianDate(item.date)} · {item.method}
                              </p>
                            </div>
                            <span className="font-bold text-stone-900 tabular-nums">
                              {formatRupiah(item.amount)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                <form
                  onSubmit={handleSubmitPaymentProof}
                  className="lg:col-span-6 bg-white rounded-2xl border border-stone-200/90 p-4 sm:p-6 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 pb-2 border-b border-stone-100">
                    <div className="flex items-center gap-2">
                      <ImageIcon className="w-4 h-4 text-stone-700 shrink-0" />
                      <h2 className="font-serif text-base font-semibold text-stone-900">
                        Upload Bukti Bayar
                      </h2>
                    </div>
                    <span className="text-[10px] font-medium text-stone-500">
                      Otomatis masuk Pending verifikasi
                    </span>
                  </div>

                  {/* Staged Preview before Submit */}
                  {stagedReceiptUrl && (
                    <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl space-y-2">
                      <div className="flex items-center justify-between text-xs text-amber-900">
                        <span className="font-semibold">Foto Bukti Siap Dikirim</span>
                        <button
                          type="button"
                          onClick={() => setStagedReceiptUrl('')}
                          className="text-[11px] font-medium text-rose-700 hover:underline"
                        >
                          Hapus
                        </button>
                      </div>
                      <img
                        src={stagedReceiptUrl}
                        alt="Preview Bukti Pembayaran"
                        referrerPolicy="no-referrer"
                        className="w-full max-h-48 object-contain rounded-lg bg-white border border-amber-200/70"
                      />
                    </div>
                  )}

                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                          Jenis Pembayaran
                        </label>
                        <select
                          value={payCategoryInput}
                          onChange={(e) => setPayCategoryInput(e.target.value as 'dp' | 'pelunasan')}
                          className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                        >
                          <option value="dp">Uang Muka / DP</option>
                          <option value="pelunasan">Pelunasan</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                          Metode Pembayaran
                        </label>
                        <select
                          value={payMethodInput}
                          onChange={(e) =>
                            setPayMethodInput(e.target.value as 'Transfer Bank' | 'QRIS' | 'Tunai')
                          }
                          className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                        >
                          <option value="Transfer Bank">Transfer Bank</option>
                          <option value="QRIS">QRIS</option>
                          <option value="Tunai">Tunai</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                        Nominal Transfer (Rp) *
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        placeholder="Contoh: 1500000"
                        value={payAmountInput}
                        onChange={(e) => setPayAmountInput(e.target.value)}
                        className="w-full h-9 px-3 text-xs font-semibold tabular-nums border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                          Nama Pengirim (Opsional)
                        </label>
                        <input
                          type="text"
                          placeholder="Contoh: a/n Nadia Salsabila"
                          value={senderName}
                          onChange={(e) => setSenderName(e.target.value)}
                          className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                        />
                      </div>

                      {lookupBankAccounts.length > 0 && (
                        <div>
                          <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                            Rekening Tujuan
                          </label>
                          <select
                            value={selectedBankId || lookupBankAccounts[0]?.id || ''}
                            onChange={(e) => {
                              const found = lookupBankAccounts.find((b) => b.id === e.target.value);
                              setSelectedBankId(e.target.value);
                              setSelectedBankLabel(
                                found
                                  ? `${found.name}${found.accountNumber ? ` (${found.accountNumber})` : ''}`
                                  : ''
                              );
                            }}
                            className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                          >
                            {lookupBankAccounts.map((b) => {
                              const label = `${b.name}${b.accountNumber ? ` (${b.accountNumber})` : ''}`;
                              return (
                                <option key={b.id} value={b.id}>
                                  {label}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                        Catatan (Opsional)
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: Transfer dari BCA m-banking"
                        value={payNotesInput}
                        onChange={(e) => setPayNotesInput(e.target.value)}
                        className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                      />
                    </div>

                    {/* Step 1: Upload Bukti Bayar Button */}
                    <label className="w-full h-9 px-4 bg-stone-100 hover:bg-stone-200 text-stone-900 border border-stone-200 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isUploading
                          ? 'Mengunggah bukti bayar...'
                          : stagedReceiptUrl
                          ? 'Ganti Foto Bukti Bayar'
                          : 'Upload Bukti Bayar'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={isUploading || isSubmittingProof}
                        onChange={handleReceiptFileChange}
                        className="hidden"
                      />
                    </label>

                    {/* Step 2: Kirim Bukti Pembayaran Button */}
                    <button
                      type="submit"
                      disabled={isSubmittingProof || isUploading || !stagedReceiptUrl}
                      className="w-full h-10 px-4 bg-stone-900 hover:bg-stone-800 disabled:bg-stone-300 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Send className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isSubmittingProof
                          ? 'Mengirim Bukti Pembayaran...'
                          : 'Kirim Bukti Pembayaran'}
                      </span>
                    </button>

                    {uploadStatus.message && (
                      <div
                        className={`p-3 rounded-xl border text-[11px] leading-relaxed ${
                          uploadStatus.type === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : 'bg-rose-50 border-rose-200 text-rose-700'
                        }`}
                      >
                        {uploadStatus.message}
                      </div>
                    )}
                  </div>

                  {/* Submitted Payment Proof History */}
                  {sortedPaymentHistory.length > 0 && (
                    <div className="pt-4 border-t border-stone-100 space-y-2.5">
                      <h3 className="text-xs font-semibold text-stone-800">
                        Riwayat Bukti Pembayaran ({sortedPaymentHistory.length})
                      </h3>
                      <div className="space-y-2">
                        {sortedPaymentHistory.map((item) => {
                          const isPending = item.verificationStatus === 'pending';
                          const isRejected = item.verificationStatus === 'rejected';
                          return (
                            <div
                              key={item.id}
                              className="p-3 rounded-xl border border-stone-200/80 bg-stone-50/70 space-y-1.5 text-[11px]"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="font-mono font-semibold text-stone-900 break-all">
                                    {item.receiptCode}
                                  </span>{' '}
                                  <span className="text-stone-500">
                                    · {item.category === 'pelunasan' ? 'Pelunasan' : 'DP'}
                                  </span>
                                  <p className="font-bold text-stone-900 tabular-nums text-xs mt-0.5">
                                    {formatRupiah(item.amount)}
                                  </p>
                                </div>
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold text-[10px] shrink-0 border ${
                                    isPending
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : isRejected
                                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  }`}
                                >
                                  {isPending ? (
                                    <Clock className="w-3 h-3" />
                                  ) : isRejected ? (
                                    <XCircle className="w-3 h-3" />
                                  ) : (
                                    <CheckCircle2 className="w-3 h-3" />
                                  )}
                                  {isPending
                                    ? 'Pending Verifikasi'
                                    : isRejected
                                    ? 'Ditolak'
                                    : 'Terverifikasi'}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-stone-500">
                                <span>
                                  {formatIndonesianDate(item.date)} · {item.method}
                                </span>
                                {getSafeHref(item.receiptUrl) && (
                                  <a
                                    href={getSafeHref(item.receiptUrl)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-semibold text-stone-800 underline hover:text-stone-950"
                                  >
                                    Lihat Bukti
                                  </a>
                                )}
                              </div>
                              {isRejected && item.rejectionReason && (
                                <p className="text-rose-700 font-medium pt-0.5">
                                  Alasan: {item.rejectionReason}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </form>
                )}
              </div>
            )}

            {/* TAB 2: RINGKASAN PESANAN */}
            {activeTab === 'summary' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">
                <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200/90 p-4 sm:p-6 space-y-4">
                  <h2 className="font-serif text-base font-semibold text-stone-900 pb-2 border-b border-stone-100">
                    Rincian Layanan &amp; Biaya
                  </h2>

                  <div className="divide-y divide-stone-100 text-xs">
                    {activeBooking.cartItems && activeBooking.cartItems.length > 0 ? (
                      activeBooking.cartItems.map((item, idx) => {
                        const catName =
                          serviceCategories.find((c) => c.id === item.division)?.name ||
                          (item.division === 'decor'
                            ? 'Dekorasi'
                            : item.division === 'makeup'
                            ? 'Tata Rias'
                            : item.division);
                        return (
                          <div
                            key={`${item.packageId}-${idx}`}
                            className="py-3 first:pt-0 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div>
                                <p className="text-sm font-semibold text-stone-900">{item.name}</p>
                                <p className="text-stone-500 mt-0.5 tabular-nums">
                                  {catName} · {item.quantity} x {formatRupiah(item.unitPrice)}
                                </p>
                              </div>
                              <span className="financial-amount text-sm font-semibold text-stone-900 shrink-0">
                                {formatRupiah(item.subtotal)}
                              </span>
                            </div>
                            {item.addons && item.addons.length > 0 && (
                              <ul className="pl-3 border-l-2 border-stone-200 space-y-0.5 text-[11px] text-stone-600">
                                {item.addons.map((addon) => (
                                  <li key={addon.id} className="flex justify-between gap-2">
                                    <span>+ {addon.name}</span>
                                    <span className="financial-amount">
                                    +{formatRupiah(addon.price)}
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        );
                      })
                    ) : (
                      <div className="py-2 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-stone-900">
                            {activeBooking.serviceName}
                          </p>
                          <p className="text-stone-500 mt-0.5">Paket Layanan</p>
                        </div>
                        <span className="financial-amount text-sm font-semibold text-stone-900">
                          {formatRupiah(
                            activeBooking.subtotalPrice || activeBooking.totalPrice
                          )}
                        </span>
                      </div>
                    )}

                    {(activeBooking.additionalMakeupCount || 0) > 0 && (
                      <div className="py-3 flex items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-stone-800">
                            Tambahan Rias Keluarga / Bridesmaid
                          </p>
                          <p className="text-stone-500 tabular-nums">
                            {activeBooking.additionalMakeupCount} orang x{' '}
                            {formatRupiah(EXTRA_MAKEUP_FEE_PER_PERSON)}
                          </p>
                        </div>
                        <span className="financial-amount font-semibold text-stone-900">
                          {formatRupiah(
                            (activeBooking.additionalMakeupCount || 0) *
                              EXTRA_MAKEUP_FEE_PER_PERSON
                          )}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-stone-100 space-y-2 text-xs">
                    {activeBooking.discount && activeBooking.discount > 0 ? (
                      <div className="flex items-start justify-between gap-3 text-emerald-700 font-medium">
                        <span className="min-w-0">
                          Potongan Kupon {activeBooking.promoCode ? `(${activeBooking.promoCode})` : ''}
                        </span>
                        <span className="financial-amount text-right shrink-0 whitespace-nowrap">
                          - {formatRupiah(activeBooking.discount)}
                        </span>
                      </div>
                    ) : null}

                    <div className="flex justify-between items-center gap-3 pt-1 text-sm font-semibold text-stone-900">
                      <span>Total Tagihan</span>
                      <span className="financial-amount text-base sm:text-lg font-semibold shrink-0 whitespace-nowrap">
                        {formatRupiah(activeBooking.totalPrice)}
                      </span>
                    </div>

                    <div className="flex items-start justify-between gap-3 text-stone-600">
                      <span className="shrink-0">Skema &amp; Metode</span>
                      <span className="font-medium text-stone-900 text-right break-words">
                        {activeBooking.paymentPlan === 'full'
                          ? 'Lunas 100%'
                          : `DP (${activeDpPolicy.dpLabel})`}
                        {activeBooking.paymentMethod
                          ? ` · ${
                              activeBooking.paymentMethod === 'virtual_account'
                                ? 'Virtual Account'
                                : activeBooking.paymentMethod === 'qris'
                                ? 'QRIS'
                                : 'Transfer Bank'
                            }`
                          : ''}
                      </span>
                    </div>

                    <div className="flex items-start justify-between gap-3 text-stone-600">
                      <span>Sudah Diverifikasi Admin</span>
                      <span className="financial-amount font-semibold text-emerald-700 text-right shrink-0 whitespace-nowrap">
                        {formatRupiah(activeBooking.dpPaid || 0)}
                      </span>
                    </div>

                    {paymentSummary && (
                      <>
                        <div className="flex items-start justify-between gap-3 pt-1 border-t border-dashed border-stone-200 text-stone-800 font-semibold">
                          <span>Sisa Tagihan</span>
                          <span
                            className={`financial-amount text-right shrink-0 whitespace-nowrap ${
                              paymentSummary.remaining === 0 ? 'text-emerald-700' : 'text-amber-800'
                            }`}
                          >
                            {paymentSummary.remaining === 0
                              ? 'Lunas'
                              : formatRupiah(paymentSummary.remaining)}
                          </span>
                        </div>
                        <div className="flex items-start justify-between gap-3 text-stone-600">
                          <span className="shrink-0">Terakhir Bayar</span>
                          <span className="text-right font-medium text-stone-900 break-words">
                            {paymentSummary.lastVerifiedPayment
                              ? `${formatIndonesianDate(paymentSummary.lastVerifiedPayment.date)} (${formatRupiah(paymentSummary.lastVerifiedPayment.amount)})`
                              : paymentSummary.lastPendingPayment
                              ? `Menunggu verifikasi (${formatIndonesianDate(paymentSummary.lastPendingPayment.date)})`
                              : 'Belum ada pembayaran'}
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div className="lg:col-span-5 bg-white rounded-2xl border border-stone-200/90 p-4 sm:p-6 space-y-3 text-xs">
                  <h2 className="font-serif text-base font-semibold text-stone-900 pb-2 border-b border-stone-100">
                    Jadwal, Lokasi &amp; Detail Teknis
                  </h2>

                  <div className="flex items-start gap-2.5 pt-1">
                    <Calendar className="w-4 h-4 text-stone-500 mt-0.5 shrink-0" />
                    <div>
                      <span className="text-stone-500 block">Tanggal &amp; Waktu</span>
                      <span className="font-semibold text-stone-900 block">
                        {formatIndonesianDate(activeBooking.eventDate)} · Mulai{' '}
                        {activeBooking.eventTime} {getTenantTimezoneAbbr(profile)}
                      </span>
                      {activeBooking.readyTime && (
                        <span className="text-stone-600 block">
                          Target Ready MUA: {activeBooking.readyTime}{' '}
                          {getTenantTimezoneAbbr(profile)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <Phone className="w-4 h-4 text-stone-500 mt-0.5 shrink-0" />
                    <div>
                      <span className="text-stone-500 block">Kontak Pemesan</span>
                      <span className="font-semibold text-stone-900 font-sans tabular-nums">
                        +{activeBooking.clientPhone}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-stone-500 mt-0.5 shrink-0" />
                    <div>
                      <span className="text-stone-500 block">Alamat Venue</span>
                      <span className="text-stone-900 leading-relaxed block">
                        {activeBooking.eventLocation}
                      </span>
                      {getSafeHref(activeBooking.eventLocationMapsUrl) && (
                        <a
                          href={getSafeHref(activeBooking.eventLocationMapsUrl)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-amber-800 hover:underline font-medium inline-block mt-0.5"
                        >
                          Buka Link Google Maps
                        </a>
                      )}
                      {activeBooking.estimatedDistanceKm !== undefined && (
                        <span className="block text-[11px] font-medium text-amber-800 mt-1 tabular-nums">
                          Estimasi Jarak: ± {formatDistanceKm(activeBooking.estimatedDistanceKm)}
                          {profile.city ? ` dari ${profile.city}` : ''}
                        </span>
                      )}
                    </div>
                  </div>

                  {(activeBooking.estimatedGuests || 0) > 0 && (
                    <div className="flex items-start gap-2.5">
                      <Users className="w-4 h-4 text-stone-500 mt-0.5 shrink-0" />
                      <div>
                        <span className="text-stone-500 block">Estimasi Tamu</span>
                        <span className="font-semibold text-stone-900 font-sans tabular-nums">
                          {(activeBooking.estimatedGuests || 0).toLocaleString('id-ID')} orang
                        </span>
                      </div>
                    </div>
                  )}

                  {(activeBooking.hairOrHijabStyle || activeBooking.skinNotes || activeBooking.lookReferenceUrl) && (
                    <div className="pt-2 border-t border-stone-100 text-stone-600 space-y-1">
                      <span className="font-semibold text-stone-800 block">
                        Detail Teknis MUA:
                      </span>
                      {activeBooking.hairOrHijabStyle && (
                        <p>Gaya Hijab / Hairdo: {activeBooking.hairOrHijabStyle}</p>
                      )}
                      {activeBooking.skinNotes && (
                        <p>Kondisi Kulit: {activeBooking.skinNotes}</p>
                      )}
                      {activeBooking.lookReferenceUrl && (
                        <img
                          src={activeBooking.lookReferenceUrl}
                          alt="Referensi Look Makeup"
                          className="w-24 h-24 rounded-lg object-cover border border-stone-200 mt-1"
                        />
                      )}
                    </div>
                  )}

                  {(activeBooking.decorEventType ||
                    activeBooking.decorWidthMeters ||
                    activeBooking.decorColorTheme ||
                    activeBooking.decorLoadingTime ||
                    activeBooking.decorMoodboardUrl) && (
                    <div className="pt-2 border-t border-stone-100 text-stone-600 space-y-1">
                      <span className="font-semibold text-stone-800 block">
                        Detail Teknis Dekorasi / Acara:
                      </span>
                      <p>
                        {activeBooking.decorEventType || 'Acara / Layanan'}
                        {activeBooking.decorWidthMeters
                          ? ` · Lebar Area ${activeBooking.decorWidthMeters} m`
                          : ''}
                      </p>
                      {activeBooking.decorColorTheme && (
                        <p>Tema Warna: {activeBooking.decorColorTheme}</p>
                      )}
                      {activeBooking.decorLoadingTime && (
                        <p>Jadwal Loading: {activeBooking.decorLoadingTime}</p>
                      )}
                      {activeBooking.decorMoodboardUrl && (
                        <img
                          src={activeBooking.decorMoodboardUrl}
                          alt="Moodboard Dekorasi"
                          className="w-24 h-24 rounded-lg object-cover border border-stone-200 mt-1"
                        />
                      )}
                    </div>
                  )}

                  {activeBooking.notes && (
                    <div className="pt-2 border-t border-stone-100 text-stone-600">
                      <span className="font-semibold text-stone-800 block mb-0.5">Catatan:</span>
                      <p>{activeBooking.notes}</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: TIMELINE STATUS PROGRES */}
            {activeTab === 'status' && (
              <div className="space-y-4 sm:space-y-5">
                <div className="bg-white rounded-2xl border border-stone-200/90 p-4 sm:p-6 space-y-4">
                  <div className="pb-2 border-b border-stone-100">
                    <h2 className="font-serif text-base font-semibold text-stone-900">
                      Progres Verifikasi &amp; Pelaksanaan
                    </h2>
                    <p className="text-xs text-stone-500 mt-0.5">
                      Pantau tahapan konfirmasi pesanan Anda secara real-time.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
                    {timelineSteps.map((st, idx) => (
                      <div
                        key={st.label}
                        className={`p-4 rounded-xl border transition-colors ${
                          st.done
                            ? 'bg-emerald-50/70 border-emerald-200/90 text-emerald-950'
                            : 'bg-stone-50 border-stone-200/80 text-stone-500'
                        }`}
                      >
                        <div className="flex items-center gap-2 mb-1.5">
                          {st.done ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                          ) : (
                            <Clock className="w-4 h-4 text-stone-400 shrink-0" />
                          )}
                          <span className="text-xs font-semibold">
                            0{idx + 1}. {st.label}
                          </span>
                        </div>
                        <p className="text-[11px] pl-6 leading-relaxed">{st.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Compact Payment History Card on Status Tab */}
                <div className="bg-white rounded-2xl border border-stone-200/90 p-4 sm:p-6 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-stone-100">
                    <div>
                      <h3 className="font-serif text-base font-semibold text-stone-900">
                        Riwayat Pembayaran ({sortedPaymentHistory.length})
                      </h3>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        Diurutkan dari transaksi terbaru di paling atas.
                      </p>
                    </div>
                    {activeBooking.status !== 'cancelled' &&
                      paymentSummary &&
                      paymentSummary.remaining > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveTab('payment')}
                          className="h-8 px-3 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap self-start sm:self-auto"
                        >
                          <Upload className="w-3.5 h-3.5 shrink-0" />
                          <span>{paymentSummary.paid > 0 ? 'Bayar Sisa' : 'Upload Bukti'}</span>
                        </button>
                      )}
                  </div>

                  {sortedPaymentHistory.length === 0 ? (
                    <p className="text-xs text-stone-500 py-4 text-center">
                      Belum ada riwayat pembayaran yang tercatat untuk pesanan ini.
                    </p>
                  ) : (
                    <div className="divide-y divide-stone-100">
                      {sortedPaymentHistory.map((item) => {
                        const isPending = item.verificationStatus === 'pending';
                        const isRejected = item.verificationStatus === 'rejected';
                        return (
                          <div
                            key={item.id}
                            className="py-3 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span className="font-mono font-semibold text-stone-900 break-all">
                                  {item.receiptCode}
                                </span>
                                <span className="text-[11px] text-stone-500">
                                  {item.category === 'pelunasan' ? 'Pelunasan' : 'DP / Cicilan'} · {item.method}
                                </span>
                              </div>
                              <p className="text-[11px] text-stone-500">
                                {formatIndonesianDate(item.date)}
                                {item.senderName ? ` · a/n ${item.senderName}` : ''}
                              </p>
                              {isRejected && item.rejectionReason && (
                                <p className="text-[11px] text-rose-700 font-medium">
                                  Alasan ditolak: {item.rejectionReason}
                                </p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-2 sm:justify-end shrink-0">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-semibold text-[10px] border ${
                                  isPending
                                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                                    : isRejected
                                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}
                              >
                                {isPending ? (
                                  <Clock className="w-3 h-3" />
                                ) : isRejected ? (
                                  <XCircle className="w-3 h-3" />
                                ) : (
                                  <CheckCircle2 className="w-3 h-3" />
                                )}
                                {isPending
                                  ? 'Pending Verifikasi'
                                  : isRejected
                                  ? 'Ditolak'
                                  : 'Terverifikasi'}
                              </span>
                              <span
                                className={`financial-amount font-semibold tabular-nums ${
                                  isRejected ? 'text-stone-400 line-through' : 'text-stone-900'
                                }`}
                              >
                                {formatRupiah(item.amount)}
                              </span>
                              {getSafeHref(item.receiptUrl) && (
                                <a
                                  href={getSafeHref(item.receiptUrl)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[11px] font-semibold text-stone-700 underline hover:text-stone-950"
                                >
                                  Bukti
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
