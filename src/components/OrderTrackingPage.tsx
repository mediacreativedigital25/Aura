import React, { useState, useEffect, useMemo } from 'react';
import {
  Booking,
  CashBankAccount,
  MUAProfile,
  RecentOrderSummary,
  ServiceCategoryItem,
} from '../types/mua';
import {
  formatRupiah,
  formatIndonesianDate,
  generateBookingConfirmationMessage,
  createDirectWhatsAppUrl,
} from '../lib/fonnte';
import { EXTRA_MAKEUP_FEE_PER_PERSON } from '../lib/bookingCategories';
import { readAndCompressImage } from '../lib/imageUpload';
import { lookupPublicOrder, uploadPublicOrderReceipt, store } from '../lib/store';
import {
  ArrowLeft,
  Search,
  CheckCircle2,
  Clock,
  Upload,
  FileText,
  Phone,
  Copy,
  Check,
  AlertCircle,
  PackageSearch,
  Building2,
  Image as ImageIcon,
  Calendar,
  MapPin,
} from 'lucide-react';

interface OrderTrackingPageProps {
  profile: MUAProfile;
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
    return src.filter((a) => a.type === 'bank' && a.isActive);
  });

  // Search form state
  const [orderCodeInput, setOrderCodeInput] = useState<string>(
    initialOrderCode || initialBooking?.soCode || initialBooking?.bookingCode || ''
  );
  const [phoneInput, setPhoneInput] = useState<string>(initialBooking?.clientPhone || '');
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [searchError, setSearchError] = useState<string>('');

  // Upload receipt state
  const [senderName, setSenderName] = useState<string>(initialBooking?.paymentSenderName || '');
  const [selectedBankLabel, setSelectedBankLabel] = useState<string>(
    initialBooking?.selectedBankName || ''
  );
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadStatus, setUploadStatus] = useState<{
    type: 'success' | 'error' | null;
    message: string;
  }>({ type: null, message: '' });
  const [copiedBankId, setCopiedBankId] = useState<string | null>(null);

  useEffect(() => {
    if (initialBooking) {
      setActiveBooking(initialBooking);
      setOrderCodeInput(initialBooking.soCode || initialBooking.bookingCode);
      setPhoneInput(initialBooking.clientPhone);
      setSenderName(initialBooking.paymentSenderName || '');
      setSelectedBankLabel(initialBooking.selectedBankName || '');
      setActiveTab(
        initialBooking.paymentReceiptUrl ||
          initialBooking.paymentStatus === 'paid_in_full' ||
          initialBooking.status === 'confirmed'
          ? 'summary'
          : 'payment'
      );
    }
  }, [initialBooking]);

  useEffect(() => {
    const src = cashAccounts.length > 0 ? cashAccounts : store.getCashAccounts();
    const activeBanks = src.filter((a) => a.type === 'bank' && a.isActive);
    if (activeBanks.length > 0) {
      setLookupBankAccounts(activeBanks);
    }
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
        setSelectedBankLabel(res.booking.selectedBankName || '');
        setActiveTab(res.booking.paymentReceiptUrl ? 'status' : 'payment');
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
      const compressedDataUrl = await readAndCompressImage(file, 1400, 0.85, false);
      const mimeMatch = compressedDataUrl.match(/^data:([^;]+);base64,/i);
      const contentType = mimeMatch ? mimeMatch[1] : 'image/jpeg';

      const targetCode = activeBooking.soCode || activeBooking.bookingCode;
      const targetPhone = phoneInput.trim() || activeBooking.clientPhone;

      const res = await uploadPublicOrderReceipt({
        orderCode: targetCode,
        phone: targetPhone,
        contentType,
        base64Data: compressedDataUrl,
        paymentSenderName: senderName.trim() || undefined,
        selectedBankName: selectedBankLabel || activeBooking.selectedBankName || undefined,
      });

      if (res.ok && res.booking) {
        setActiveBooking(res.booking);
        onOrderUpdated?.(res.booking);
        setUploadStatus({
          type: 'success',
          message:
            'Bukti transfer berhasil diunggah dan tercatat di sistem studio. Tim kami akan segera memverifikasinya.',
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

  const handleCopyAccount = (id: string, num?: string) => {
    if (!num) return;
    navigator.clipboard.writeText(num);
    setCopiedBankId(id);
    setTimeout(() => setCopiedBankId(null), 2500);
  };

  const dpPercentage = profile.dpPercentage || 30;

  const paymentSummary = useMemo(() => {
    if (!activeBooking) return null;
    const total = activeBooking.totalPrice || 0;
    const paid = activeBooking.dpPaid || 0;
    const dpTarget = Math.round((total * dpPercentage) / 100);
    const isFullPlan = activeBooking.paymentPlan === 'full';
    const initialTransferTarget = isFullPlan ? total : dpTarget;
    const remaining = Math.max(0, total - paid);
    return { total, paid, dpTarget, isFullPlan, initialTransferTarget, remaining };
  }, [activeBooking, dpPercentage]);

  const timelineSteps = useMemo(() => {
    if (!activeBooking) return [];
    const hasReceipt = Boolean(activeBooking.paymentReceiptUrl) || activeBooking.dpPaid > 0;
    const isConfirmed =
      activeBooking.status === 'confirmed' ||
      activeBooking.status === 'reminder_sent' ||
      activeBooking.status === 'completed' ||
      Boolean(activeBooking.blCode);
    const isCompleted = activeBooking.status === 'completed';

    return [
      {
        label: 'Pesanan Dibuat',
        detail: `Kode ${activeBooking.soCode || activeBooking.bookingCode}`,
        done: true,
      },
      {
        label: 'Bukti Transfer',
        detail: activeBooking.paymentReceiptUrl
          ? 'Bukti terkirim · Menunggu verifikasi'
          : activeBooking.dpPaid > 0
          ? 'Pembayaran tercatat'
          : 'Silakan unggah bukti di tab Upload Bukti',
        done: hasReceipt,
      },
      {
        label: 'Jadwal Terkonfirmasi',
        detail: isConfirmed
          ? `Booking ${activeBooking.blCode || 'Terkonfirmasi'}`
          : 'Menunggu verifikasi tim studio',
        done: isConfirmed,
      },
      {
        label: 'Pelaksanaan Acara',
        detail: isCompleted
          ? 'Selesai dilaksanakan'
          : `${formatIndonesianDate(activeBooking.eventDate)} · ${activeBooking.eventTime} WIB`,
        done: isCompleted,
      },
    ];
  }, [activeBooking]);

  return (
    <div className="min-h-screen bg-[#FAF8F5] pb-20 text-stone-900">
      {/* Top Bar */}
      <div className="bg-white border-b border-stone-200/80 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-xs text-stone-500">
            <button
              type="button"
              onClick={onNavigateHome}
              className="hover:text-stone-950 font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Beranda</span>
            </button>
            <span aria-hidden="true">/</span>
            <span className="font-semibold text-stone-900">
              {activeBooking ? `Pesanan ${activeBooking.soCode || activeBooking.bookingCode}` : 'Cek Pesanan'}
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
              className="text-xs font-medium text-stone-600 hover:text-stone-950 inline-flex items-center gap-1.5"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Cari Pesanan Lain</span>
            </button>
          )}
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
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
                  className="w-full h-9 px-3 text-xs font-mono border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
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
                      <span className="font-mono text-xs font-semibold text-stone-900 tabular-nums shrink-0">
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
          <div className="space-y-5">
            {/* Compact Confirmation / Invoice Header Card */}
            <div className="bg-white rounded-2xl border border-stone-200/90 p-5 sm:p-6 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500">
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
                    <span className="font-semibold text-amber-800">
                      {activeBooking.paymentStatus === 'paid_in_full'
                        ? 'Lunas Terverifikasi'
                        : activeBooking.paymentStatus === 'dp_paid'
                        ? 'DP Terverifikasi'
                        : activeBooking.paymentPlan === 'full'
                        ? 'Menunggu Verifikasi Pelunasan'
                        : 'Menunggu Verifikasi DP'}
                    </span>
                  </div>
                  <h1 className="font-serif text-xl sm:text-3xl font-normal text-stone-900">
                    Booking Confirmation · {activeBooking.clientName}
                  </h1>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenInvoiceModal(activeBooking)}
                    className="h-9 px-3.5 bg-stone-100 hover:bg-stone-200 text-stone-900 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Invoice PDF</span>
                  </button>

                  <a
                    href={createDirectWhatsAppUrl(
                      profile.whatsappNumber,
                      generateBookingConfirmationMessage(activeBooking, profile)
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="h-9 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>Konfirmasi via WhatsApp</span>
                  </a>
                </div>
              </div>

              {/* 3-Tab Segmented Switcher */}
              <div className="grid grid-cols-3 gap-1 p-1 bg-stone-100 rounded-lg">
                {[
                  { id: 'summary' as DetailTab, label: 'Ringkasan Invoice' },
                  { id: 'payment' as DetailTab, label: 'Bukti Transfer' },
                  { id: 'status' as DetailTab, label: 'Status Progres' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`h-8 px-2.5 sm:px-3 rounded-md text-xs font-medium transition-all whitespace-nowrap ${
                      activeTab === tab.id
                        ? 'bg-white text-stone-900 shadow-xs font-semibold'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {/* TAB 1: UPLOAD BUKTI TRANSFER & REKENING */}
            {activeTab === 'payment' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-6 bg-white rounded-2xl border border-stone-200/90 p-5 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2 pb-2 border-b border-stone-100">
                    <Building2 className="w-4 h-4 text-amber-800" />
                    <h2 className="font-serif text-base font-semibold text-stone-900">
                      Informasi Transfer Pembayaran
                    </h2>
                  </div>

                  {paymentSummary && paymentSummary.remaining > 0 ? (
                    <div className="p-4 bg-stone-50 border border-stone-200/80 rounded-xl space-y-1">
                      <span className="text-xs font-medium text-stone-600 block">
                        {paymentSummary.isFullPlan
                          ? 'Target Pembayaran Lunas (100%)'
                          : `Nominal Uang Muka / DP (${dpPercentage}%)`}
                      </span>
                      <p className="font-serif text-2xl font-bold text-stone-900 tabular-nums">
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

                  {lookupBankAccounts.length > 0 && (
                    <div className="space-y-2">
                      <span className="text-[11px] font-semibold text-stone-600 block">
                        Rekening Bank Resmi Studio:
                      </span>
                      {lookupBankAccounts.map((b) => (
                        <div
                          key={b.id}
                          className="p-3 bg-stone-50 rounded-xl border border-stone-200/70 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-stone-900 block">{b.name}</span>
                            <span className="font-mono text-[11px] text-stone-600 tabular-nums">
                              {b.accountNumber} · a/n {b.accountHolder}
                            </span>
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
                </div>

                <div className="lg:col-span-6 bg-white rounded-2xl border border-stone-200/90 p-5 sm:p-6 space-y-4">
                  <div className="flex items-center gap-2 pb-2 border-b border-stone-100">
                    <ImageIcon className="w-4 h-4 text-stone-700" />
                    <h2 className="font-serif text-base font-semibold text-stone-900">
                      Unggah Bukti Transfer
                    </h2>
                  </div>

                  {activeBooking.paymentReceiptUrl && (
                    <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl space-y-2">
                      <div className="flex items-center justify-between text-xs text-emerald-900">
                        <span className="font-semibold">Bukti Transfer Terunggah</span>
                        {activeBooking.paymentReceiptDate && (
                          <span className="text-[11px] text-emerald-700">
                            {new Date(activeBooking.paymentReceiptDate).toLocaleDateString('id-ID')}
                          </span>
                        )}
                      </div>
                      <img
                        src={activeBooking.paymentReceiptUrl}
                        alt="Bukti Transfer Klien"
                        referrerPolicy="no-referrer"
                        className="w-full max-h-56 object-contain rounded-lg bg-white border border-emerald-200/70"
                      />
                    </div>
                  )}

                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                        Nama Pemilik Rekening Pengirim (Opsional)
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
                          Transfer ke Rekening
                        </label>
                        <select
                          value={selectedBankLabel}
                          onChange={(e) => setSelectedBankLabel(e.target.value)}
                          className="w-full h-9 px-3 text-xs border border-stone-200 rounded-lg bg-white text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                        >
                          <option value="">Pilih bank tujuan...</option>
                          {lookupBankAccounts.map((b) => {
                            const label = `${b.name}${b.accountNumber ? ` (${b.accountNumber})` : ''}`;
                            return (
                              <option key={b.id} value={label}>
                                {label}
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    )}

                    <label className="w-full h-9 px-4 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors">
                      <Upload className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {isUploading
                          ? 'Mengunggah Bukti...'
                          : activeBooking.paymentReceiptUrl
                          ? 'Unggah Ulang Foto Bukti Transfer'
                          : 'Pilih & Unggah Foto Bukti Transfer'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={isUploading}
                        onChange={handleReceiptFileChange}
                        className="hidden"
                      />
                    </label>

                    {uploadStatus.message && (
                      <p
                        className={`text-[11px] leading-relaxed ${
                          uploadStatus.type === 'success' ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {uploadStatus.message}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: RINGKASAN PESANAN */}
            {activeTab === 'summary' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-7 bg-white rounded-2xl border border-stone-200/90 p-5 sm:p-6 space-y-4">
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
                              <span className="font-mono text-sm font-semibold text-stone-900 tabular-nums shrink-0">
                                {formatRupiah(item.subtotal)}
                              </span>
                            </div>
                            {item.addons && item.addons.length > 0 && (
                              <ul className="pl-3 border-l-2 border-stone-200 space-y-0.5 text-[11px] text-stone-600">
                                {item.addons.map((addon) => (
                                  <li key={addon.id} className="flex justify-between gap-2">
                                    <span>+ {addon.name}</span>
                                    <span className="font-mono tabular-nums">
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
                          <p className="text-stone-500 mt-0.5">Paket Layanan Studio</p>
                        </div>
                        <span className="font-mono text-sm font-semibold text-stone-900 tabular-nums">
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
                        <span className="font-mono font-semibold text-stone-900 tabular-nums">
                          {formatRupiah(
                            (activeBooking.additionalMakeupCount || 0) *
                              EXTRA_MAKEUP_FEE_PER_PERSON
                          )}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-stone-100 space-y-1.5 text-xs">
                    {activeBooking.discount && activeBooking.discount > 0 ? (
                      <div className="flex justify-between text-emerald-700 font-medium">
                        <span>
                          Potongan Kupon {activeBooking.promoCode ? `(${activeBooking.promoCode})` : ''}
                        </span>
                        <span className="font-mono tabular-nums">
                          - {formatRupiah(activeBooking.discount)}
                        </span>
                      </div>
                    ) : null}

                    <div className="flex justify-between items-center pt-1 text-sm font-semibold text-stone-900">
                      <span>Total Tagihan</span>
                      <span className="font-serif text-lg font-bold tabular-nums">
                        {formatRupiah(activeBooking.totalPrice)}
                      </span>
                    </div>

                    <div className="flex justify-between text-stone-600">
                      <span>Skema &amp; Metode</span>
                      <span className="font-medium text-stone-900">
                        {activeBooking.paymentPlan === 'full'
                          ? 'Lunas 100%'
                          : `DP ${dpPercentage}%`}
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

                    <div className="flex justify-between text-stone-600">
                      <span>Sudah Diverifikasi Admin</span>
                      <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                        {formatRupiah(activeBooking.dpPaid || 0)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5 bg-white rounded-2xl border border-stone-200/90 p-5 sm:p-6 space-y-3 text-xs">
                  <h2 className="font-serif text-base font-semibold text-stone-900 pb-2 border-b border-stone-100">
                    Jadwal, Lokasi &amp; Detail Teknis
                  </h2>

                  <div className="flex items-start gap-2.5 pt-1">
                    <Calendar className="w-4 h-4 text-stone-500 mt-0.5 shrink-0" />
                    <div>
                      <span className="text-stone-500 block">Tanggal &amp; Waktu</span>
                      <span className="font-semibold text-stone-900 block">
                        {formatIndonesianDate(activeBooking.eventDate)} · Mulai {activeBooking.eventTime} WIB
                      </span>
                      {activeBooking.readyTime && (
                        <span className="text-stone-600 block">
                          Target Ready MUA: {activeBooking.readyTime} WIB
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <Phone className="w-4 h-4 text-stone-500 mt-0.5 shrink-0" />
                    <div>
                      <span className="text-stone-500 block">Kontak Pemesan</span>
                      <span className="font-semibold text-stone-900 font-mono">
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
                      {activeBooking.eventLocationMapsUrl && (
                        <a
                          href={activeBooking.eventLocationMapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-amber-800 hover:underline font-medium inline-block mt-0.5"
                        >
                          Buka Link Google Maps
                        </a>
                      )}
                    </div>
                  </div>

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
                        {activeBooking.decorEventType || 'Acara Studio'}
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
              <div className="bg-white rounded-2xl border border-stone-200/90 p-5 sm:p-6 space-y-4">
                <div className="pb-2 border-b border-stone-100">
                  <h2 className="font-serif text-base font-semibold text-stone-900">
                    Progres Verifikasi &amp; Pelaksanaan
                  </h2>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Pantau tahapan konfirmasi pesanan Anda secara real-time.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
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
            )}
          </div>
        )}
      </div>
    </div>
  );
};
