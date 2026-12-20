import React, { useMemo, useState } from 'react';
import {
  AuthUser,
  Booking,
  CashBankAccount,
  CancellationRefundPolicy,
  ExpenseItem,
  PaymentTransaction,
} from '../../types/mua';
import { formatIndonesianDate, formatRupiah } from '../../lib/fonnte';
import {
  isTxVerified,
  requestBookingCancellation,
  reviewBookingCancellation,
} from '../../lib/store';
import { uploadMediaAsset } from '../../lib/imageUpload';
import { useConfirm, useToast } from '../common/ConfirmDialog';
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  CheckCircle2,
  Clock,
  ExternalLink,
  Receipt,
  ShieldCheck,
  Upload,
  X,
  XCircle,
} from 'lucide-react';

export function computeRefundPreview(
  totalPaid: number,
  policy: CancellationRefundPolicy,
  percentInput: number,
  customAmountInput: number
): { refundAmount: number; refundPercent: number; forfeitedAmount: number } {
  const safePaid = Math.max(0, Math.round(totalPaid || 0));
  if (safePaid <= 0 || policy === 'forfeit') {
    return { refundAmount: 0, refundPercent: 0, forfeitedAmount: safePaid };
  }
  if (policy === 'full') {
    return { refundAmount: safePaid, refundPercent: 100, forfeitedAmount: 0 };
  }
  if (policy === 'percent') {
    const clampedPct = Math.max(0, Math.min(100, Number.isFinite(percentInput) ? percentInput : 0));
    const refundAmount = Math.min(safePaid, Math.round((safePaid * clampedPct) / 100));
    return {
      refundAmount,
      refundPercent: clampedPct,
      forfeitedAmount: Math.max(0, safePaid - refundAmount),
    };
  }
  const refundAmount = Math.max(
    0,
    Math.min(safePaid, Math.round(Number.isFinite(customAmountInput) ? customAmountInput : 0))
  );
  const refundPercent = safePaid > 0 ? Math.round((refundAmount / safePaid) * 10000) / 100 : 0;
  return {
    refundAmount,
    refundPercent,
    forfeitedAmount: Math.max(0, safePaid - refundAmount),
  };
}

export function getRefundPolicyLabel(policy?: CancellationRefundPolicy, percent?: number): string {
  if (!policy || policy === 'forfeit') return 'Hangus (0%)';
  if (policy === 'full') return 'Refund Penuh (100%)';
  if (policy === 'percent') return `Refund ${percent ?? 0}%`;
  return `Refund Nominal Bebas (${percent ?? 0}%)`;
}

function getTodayDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

interface BookingCancelPageProps {
  booking: Booking;
  paymentTransactions: PaymentTransaction[];
  cashAccounts: CashBankAccount[];
  currentUser: AuthUser;
  authToken: string | null;
  onBack: () => void;
  onGoToApprovals: () => void;
  onDone: (updatedBooking: Booking, pendingApproval: boolean) => void;
}

export const BookingCancelPage: React.FC<BookingCancelPageProps> = ({
  booking,
  paymentTransactions,
  cashAccounts,
  currentUser,
  authToken,
  onBack,
  onGoToApprovals,
  onDone,
}) => {
  const confirm = useConfirm();
  const toast = useToast();
  const isOwnerOrSuperAdmin =
    currentUser.role === 'Owner' || currentUser.role === 'Super Admin';
  const hasPendingRequest = booking.cancellationRequest?.status === 'pending';

  const verifiedTxs = useMemo(
    () =>
      paymentTransactions.filter(
        (t) => t.bookingId === booking.id && t.direction === 'in' && isTxVerified(t)
      ),
    [paymentTransactions, booking.id]
  );
  const pendingTxs = useMemo(
    () =>
      paymentTransactions.filter(
        (t) =>
          t.bookingId === booking.id &&
          t.direction === 'in' &&
          t.verificationStatus === 'pending'
      ),
    [paymentTransactions, booking.id]
  );

  const totalPaid = Math.max(
    booking.dpPaid || 0,
    verifiedTxs.reduce((s, t) => s + t.amount, 0)
  );
  const activeAccounts = useMemo(
    () => cashAccounts.filter((a) => a.isActive),
    [cashAccounts]
  );

  const [policy, setPolicy] = useState<CancellationRefundPolicy>(
    totalPaid > 0 ? 'percent' : 'forfeit'
  );
  const [percentInput, setPercentInput] = useState<number>(50);
  const [customAmountInput, setCustomAmountInput] = useState<number>(
    Math.round(totalPaid * 0.5)
  );
  const [accountId, setAccountId] = useState<string>(
    activeAccounts[0]?.id || cashAccounts[0]?.id || ''
  );
  const [method, setMethod] = useState<'Transfer Bank' | 'Tunai' | 'QRIS'>('Transfer Bank');
  const [refundDate, setRefundDate] = useState<string>(getTodayDateString);
  const [reason, setReason] = useState<string>('');
  const [receiptUrl, setReceiptUrl] = useState<string>('');
  const [sendWhatsApp, setSendWhatsApp] = useState<boolean>(true);
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const preview = computeRefundPreview(totalPaid, policy, percentInput, customAmountInput);

  const handleUploadReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setIsUploading(true);
    try {
      const uploaded = await uploadMediaAsset(file, {
        folder: 'receipts',
        maxWidth: 1400,
        quality: 0.82,
        authToken,
      });
      setReceiptUrl(uploaded.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunggah bukti refund.');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!authToken) {
      setErrorMsg('Sesi login tidak ditemukan. Silakan masuk ulang.');
      return;
    }
    const cleanReason = reason.trim();
    if (!cleanReason) {
      setErrorMsg('Alasan pembatalan wajib diisi.');
      return;
    }
    if (preview.refundAmount > 0 && !accountId) {
      setErrorMsg('Pilih akun Kas / Bank untuk pengeluaran refund.');
      return;
    }

    const ok = await confirm({
      title: isOwnerOrSuperAdmin
        ? 'Batalkan Acara Ini?'
        : 'Ajukan Pembatalan ke Approval Owner?',
      description: isOwnerOrSuperAdmin
        ? `Booking ${booking.blCode || booking.soCode || booking.bookingCode} (${booking.clientName}) akan dibatalkan.${
            preview.refundAmount > 0
              ? ` Refund sebesar ${formatRupiah(preview.refundAmount)} akan dicatat sebagai kas keluar.`
              : totalPaid > 0
              ? ` Dana masuk ${formatRupiah(totalPaid)} dinyatakan hangus (tidak dikembalikan).`
              : ''
          }${pendingTxs.length > 0 ? ` ${pendingTxs.length} bukti transfer pending akan otomatis ditolak.` : ''}`
        : `Pengajuan pembatalan untuk ${booking.blCode || booking.soCode || booking.bookingCode} (${booking.clientName}) akan dikirim ke menu Approval Owner / Super Admin.`,
      variant: 'danger',
      confirmLabel: isOwnerOrSuperAdmin ? 'Ya, Batalkan' : 'Ya, Ajukan',
      cancelLabel: 'Tidak',
    });
    if (!ok) return;

    setIsSubmitting(true);
    try {
      const res = await requestBookingCancellation({
        authToken,
        bookingId: booking.id,
        reason: cleanReason,
        refundPolicy: totalPaid > 0 ? policy : 'forfeit',
        refundPercent: preview.refundPercent,
        refundAmount: preview.refundAmount,
        refundAccountId: preview.refundAmount > 0 ? accountId : undefined,
        refundMethod: preview.refundAmount > 0 ? method : undefined,
        refundDate: preview.refundAmount > 0 ? refundDate : undefined,
        refundReceiptUrl: preview.refundAmount > 0 ? receiptUrl || undefined : undefined,
        sendWhatsApp,
      });
      if (!res.ok || !res.booking) {
        const msg = res.error || 'Gagal memproses pembatalan acara.';
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      toast.success(
        res.mode === 'requested'
          ? 'Pengajuan pembatalan berhasil dikirim ke Approval Owner.'
          : 'Pembatalan acara berhasil diproses dan disimpan.'
      );
      onDone(res.booking, res.mode === 'requested');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E6EBF1] hover:border-[#1677FF] text-xs font-medium text-[#595959] hover:text-[#1677FF] transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Kembali ke Booking List</span>
        </button>

        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
            isOwnerOrSuperAdmin
              ? 'bg-[#FFF1F0] border-[#FFA39E] text-[#CF1322]'
              : 'bg-[#FFFBE6] border-[#FFE58F] text-[#AD6800]'
          }`}
        >
          {isOwnerOrSuperAdmin ? (
            <Ban className="w-3.5 h-3.5" />
          ) : (
            <Clock className="w-3.5 h-3.5" />
          )}
          <span>
            {isOwnerOrSuperAdmin
              ? 'Eksekusi Langsung (Owner / Super Admin)'
              : 'Perlu Approval Owner / Super Admin'}
          </span>
        </span>
      </div>

      {/* Header & SO -> BL -> IN Summary */}
      <div className="bg-white rounded-xl border border-[#E6EBF1] p-4 sm:p-5 space-y-4 shadow-[0_2px_8px_rgba(0,0,0,0.04)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[#F0F0F0] pb-3">
          <div>
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[#CF1322]">
              Pembatalan Acara &amp; Kebijakan Refund
            </p>
            <h2 className="text-base sm:text-lg font-bold text-[#262626] mt-0.5">
              {booking.clientName} · {booking.blCode || booking.soCode || booking.bookingCode}
            </h2>
          </div>
          <div className="text-[11px] text-[#8C8C8C] sm:text-right">
            <span className="block">Tanggal Acara</span>
            <strong className="text-[#262626]">{formatIndonesianDate(booking.eventDate)}</strong>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="p-3 rounded-lg bg-[#FAFAFA] border border-[#F0F0F0]">
            <span className="text-[10px] text-[#8C8C8C] block">Kode SO / BL / IN</span>
            <span className="font-mono font-semibold text-[#262626] block mt-0.5 truncate">
              {booking.soCode || '-'}
            </span>
            <span className="font-mono text-[10.5px] text-[#595959] block truncate">
              {booking.blCode || '-'} {booking.inCode ? `· ${booking.inCode}` : ''}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-[#FAFAFA] border border-[#F0F0F0]">
            <span className="text-[10px] text-[#8C8C8C] block">Total Tagihan</span>
            <strong className="text-[#262626] tabular-nums block mt-0.5">
              {formatRupiah(booking.totalPrice)}
            </strong>
          </div>
          <div className="p-3 rounded-lg bg-[#F6FFED] border border-[#B7EB8F]">
            <span className="text-[10px] text-[#389E0D] block">Sudah Masuk (Kas)</span>
            <strong className="text-[#237804] tabular-nums block mt-0.5">
              {formatRupiah(totalPaid)}
            </strong>
          </div>
          <div className="p-3 rounded-lg bg-[#FFFBE6] border border-[#FFE58F]">
            <span className="text-[10px] text-[#AD6800] block">Sisa Tagihan</span>
            <strong className="text-[#D48806] tabular-nums block mt-0.5">
              {formatRupiah(Math.max(0, booking.totalPrice - totalPaid))}
            </strong>
          </div>
        </div>

        {pendingTxs.length > 0 && (
          <div className="p-3 rounded-lg bg-[#FFFBE6] border border-[#FFE58F] text-[#AD6800] text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-[#D48806] shrink-0 mt-0.5" />
            <span>
              Terdapat <strong>{pendingTxs.length} bukti transfer pending</strong> (
              {formatRupiah(pendingTxs.reduce((s, t) => s + t.amount, 0))}). Saat pembatalan
              dieksekusi, bukti pending tersebut akan otomatis ditolak agar tidak masuk kas.
            </span>
          </div>
        )}

        {hasPendingRequest && (
          <div className="p-3.5 rounded-lg bg-[#FFF1F0] border border-[#FFA39E] text-[#A8071A] text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start gap-2">
              <Clock className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Pengajuan pembatalan sedang menunggu approval</p>
                <p className="text-[11px] mt-0.5">
                  Diajukan oleh <strong>{booking.cancellationRequest?.requestedBy}</strong> ·{' '}
                  {getRefundPolicyLabel(
                    booking.cancellationRequest?.refundPolicy,
                    booking.cancellationRequest?.refundPercent
                  )}{' '}
                  ({formatRupiah(booking.cancellationRequest?.refundAmount || 0)})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onGoToApprovals}
              className="px-3 py-1.5 rounded-lg bg-[#CF1322] hover:bg-[#A8071A] text-white font-semibold text-[11px] whitespace-nowrap self-start sm:self-auto"
            >
              Buka Menu Approval
            </button>
          </div>
        )}
      </div>

      {!hasPendingRequest && booking.status !== 'cancelled' && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-xl border border-[#E6EBF1] p-4 sm:p-5 space-y-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] text-xs"
        >
          {errorMsg && (
            <div className="p-3 rounded-lg bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] flex items-center gap-2">
              <XCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Refund Policy Selection */}
          <div className="space-y-3">
            <div>
              <h3 className="text-sm font-semibold text-[#262626]">
                1. Kebijakan Pengembalian Dana (Kas)
              </h3>
              <p className="text-[11px] text-[#8C8C8C] mt-0.5">
                {totalPaid > 0
                  ? `Tentukan perlakuan atas dana masuk sebesar ${formatRupiah(totalPaid)}.`
                  : 'Belum ada pembayaran masuk yang terverifikasi. Pesanan akan langsung dibatalkan tanpa transaksi refund.'}
              </p>
            </div>

            {totalPaid > 0 && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    {
                      id: 'forfeit' as CancellationRefundPolicy,
                      title: 'Hangus (0% Refund)',
                      desc: 'Dana tetap tercatat sebagai pendapatan kas bisnis.',
                    },
                    {
                      id: 'percent' as CancellationRefundPolicy,
                      title: 'Refund Persentase (%)',
                      desc: 'Kembalikan sebagian dana sesuai persen kesepakatan.',
                    },
                    {
                      id: 'custom' as CancellationRefundPolicy,
                      title: 'Refund Nominal Bebas (Rp)',
                      desc: 'Input nominal refund manual (maksimal dana masuk).',
                    },
                    {
                      id: 'full' as CancellationRefundPolicy,
                      title: 'Refund Penuh (100%)',
                      desc: `Kembalikan seluruh dana masuk (${formatRupiah(totalPaid)}).`,
                    },
                  ].map((opt) => (
                    <label
                      key={opt.id}
                      className={`p-3 rounded-xl border cursor-pointer transition-colors flex items-start gap-2.5 ${
                        policy === opt.id
                          ? 'bg-[#E6F4FF]/60 border-[#1677FF]'
                          : 'bg-[#FAFAFA] border-[#E6EBF1] hover:border-[#91CAFF]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="refundPolicy"
                        checked={policy === opt.id}
                        onChange={() => setPolicy(opt.id)}
                        className="mt-0.5 accent-[#1677FF]"
                      />
                      <div>
                        <span className="font-semibold text-[#262626] block">{opt.title}</span>
                        <span className="text-[11px] text-[#8C8C8C]">{opt.desc}</span>
                      </div>
                    </label>
                  ))}
                </div>

                {policy === 'percent' && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-[11px] font-medium text-[#595959]">Persentase:</span>
                    {[25, 50, 75].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setPercentInput(pct)}
                        className={`px-3 py-1 rounded-lg border text-xs font-semibold transition-colors ${
                          percentInput === pct
                            ? 'bg-[#1677FF] text-white border-[#1677FF]'
                            : 'bg-white text-[#595959] border-[#D9D9D9] hover:border-[#1677FF]'
                        }`}
                      >
                        {pct}%
                      </button>
                    ))}
                    <div className="inline-flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="1"
                        value={percentInput}
                        onChange={(e) =>
                          setPercentInput(
                            Math.max(0, Math.min(100, Number(e.target.value) || 0))
                          )
                        }
                        className="w-20 h-8 px-2.5 border border-[#D9D9D9] rounded-lg text-xs font-semibold tabular-nums"
                      />
                      <span className="text-[#595959] font-semibold">%</span>
                    </div>
                  </div>
                )}

                {policy === 'custom' && (
                  <div className="max-w-xs space-y-1">
                    <label className="text-[11px] font-medium text-[#595959] block">
                      Nominal Refund (maks. {formatRupiah(totalPaid)})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={totalPaid}
                      value={customAmountInput}
                      onChange={(e) =>
                        setCustomAmountInput(
                          Math.max(0, Math.min(totalPaid, Number(e.target.value) || 0))
                        )
                      }
                      className="w-full h-9 px-3 border border-[#D9D9D9] rounded-lg text-xs font-semibold tabular-nums"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
                  <div>
                    <span className="text-[10.5px] text-[#8C8C8C] block">
                      Uang Dikembalikan (Kas Keluar)
                    </span>
                    <strong className="text-base text-[#CF1322] tabular-nums">
                      {formatRupiah(preview.refundAmount)}
                    </strong>
                    <span className="text-[10.5px] text-[#8C8C8C] ml-1.5">
                      ({preview.refundPercent}%)
                    </span>
                  </div>
                  <div>
                    <span className="text-[10.5px] text-[#8C8C8C] block">
                      Ditahan Bisnis (Hangus)
                    </span>
                    <strong className="text-base text-[#389E0D] tabular-nums">
                      {formatRupiah(preview.forfeitedAmount)}
                    </strong>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Refund Cash/Bank Account Details */}
          {preview.refundAmount > 0 && (
            <div className="space-y-3 pt-3 border-t border-[#F0F0F0]">
              <h3 className="text-sm font-semibold text-[#262626]">
                2. Detail Rekening / Kas Keluar Refund
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#595959] mb-1">
                    Akun Kas / Bank Sumber *
                  </label>
                  <select
                    required
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full h-9 px-2.5 border border-[#D9D9D9] rounded-lg bg-white text-xs"
                  >
                    {activeAccounts.length === 0 && (
                      <option value="">Tidak ada akun aktif</option>
                    )}
                    {activeAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} {acc.accountNumber ? `(${acc.accountNumber})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#595959] mb-1">
                    Metode Refund
                  </label>
                  <select
                    value={method}
                    onChange={(e) =>
                      setMethod(e.target.value as 'Transfer Bank' | 'Tunai' | 'QRIS')
                    }
                    className="w-full h-9 px-2.5 border border-[#D9D9D9] rounded-lg bg-white text-xs"
                  >
                    <option value="Transfer Bank">Transfer Bank</option>
                    <option value="Tunai">Tunai</option>
                    <option value="QRIS">QRIS</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#595959] mb-1">
                    Tanggal Refund
                  </label>
                  <input
                    type="date"
                    value={refundDate}
                    onChange={(e) => setRefundDate(e.target.value)}
                    className="w-full h-9 px-2.5 border border-[#D9D9D9] rounded-lg bg-white text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold text-[#595959]">
                  Bukti Transfer Refund (Opsional)
                </label>
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="px-3 py-2 rounded-lg border border-[#D9D9D9] bg-[#FAFAFA] hover:bg-[#F0F0F0] text-[#595959] font-medium cursor-pointer inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {isUploading
                        ? 'Mengunggah...'
                        : receiptUrl
                        ? 'Ganti Bukti Refund'
                        : 'Upload Bukti Refund'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={isUploading}
                      onChange={handleUploadReceipt}
                      className="hidden"
                    />
                  </label>
                  {receiptUrl && (
                    <div className="flex items-center gap-2 p-1.5 rounded-lg border border-[#E6EBF1] bg-white">
                      <img
                        src={receiptUrl}
                        alt="Bukti Refund"
                        className="w-10 h-10 object-cover rounded"
                      />
                      <button
                        type="button"
                        onClick={() => setReceiptUrl('')}
                        className="p-1 text-[#CF1322] hover:bg-[#FFF1F0] rounded"
                        title="Hapus bukti"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Reason & WA Notification */}
          <div className="space-y-3 pt-3 border-t border-[#F0F0F0]">
            <div>
              <label className="block text-[11px] font-semibold text-[#595959] mb-1">
                Alasan Pembatalan *
              </label>
              <textarea
                required
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Contoh: Client membatalkan acara karena perubahan jadwal keluarga."
                className="w-full px-3 py-2 border border-[#D9D9D9] rounded-lg bg-white text-[#262626] focus:outline-none focus:border-[#1677FF]"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#595959] cursor-pointer">
              <input
                type="checkbox"
                checked={sendWhatsApp}
                onChange={(e) => setSendWhatsApp(e.target.checked)}
                className="accent-[#1677FF]"
              />
              <span>
                Kirim notifikasi WhatsApp otomatis ke Client
                {isOwnerOrSuperAdmin ? ' (saat pembatalan selesai)' : ' (setelah di-approve Owner)'}
              </span>
            </label>
          </div>

          <div className="pt-3 border-t border-[#F0F0F0] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
            <button
              type="button"
              onClick={onBack}
              className="px-4 py-2 rounded-lg border border-[#D9D9D9] bg-white text-[#595959] hover:border-[#1677FF] hover:text-[#1677FF] font-medium"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isUploading}
              className={`px-5 py-2.5 rounded-lg text-white font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-colors ${
                isOwnerOrSuperAdmin
                  ? 'bg-[#CF1322] hover:bg-[#A8071A]'
                  : 'bg-[#D48806] hover:bg-[#AD6800]'
              }`}
            >
              {isOwnerOrSuperAdmin ? (
                <Ban className="w-4 h-4" />
              ) : (
                <Clock className="w-4 h-4" />
              )}
              <span>
                {isSubmitting
                  ? 'Memproses...'
                  : isOwnerOrSuperAdmin
                  ? 'Batalkan Acara & Proses Refund'
                  : 'Ajukan ke Approval Owner'}
              </span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
};

interface ApprovalsPanelProps {
  bookings: Booking[];
  paymentTransactions: PaymentTransaction[];
  cashAccounts: CashBankAccount[];
  expenses: ExpenseItem[];
  currentUser: AuthUser;
  authToken: string | null;
  onBookingUpdated: (updated: Booking) => void;
  onNavigateExpenses: () => void;
  onViewReceipt?: (url: string) => void;
}

export const ApprovalsPanel: React.FC<ApprovalsPanelProps> = ({
  bookings,
  paymentTransactions,
  cashAccounts,
  expenses,
  currentUser,
  authToken,
  onBookingUpdated,
  onNavigateExpenses,
  onViewReceipt,
}) => {
  const confirm = useConfirm();
  const toast = useToast();
  const isOwnerOrSuperAdmin =
    currentUser.role === 'Owner' || currentUser.role === 'Super Admin';
  const activeAccounts = useMemo(
    () => cashAccounts.filter((a) => a.isActive),
    [cashAccounts]
  );

  const pendingCancels = useMemo(
    () =>
      bookings
        .filter((b) => b.cancellationRequest?.status === 'pending' && b.status !== 'cancelled')
        .sort((a, b) =>
          (b.cancellationRequest?.requestedAt || '').localeCompare(
            a.cancellationRequest?.requestedAt || ''
          )
        ),
    [bookings]
  );

  const historyCancels = useMemo(
    () =>
      bookings
        .filter(
          (b) =>
            b.status === 'cancelled' ||
            b.cancellationRequest?.status === 'approved' ||
            b.cancellationRequest?.status === 'rejected'
        )
        .sort((a, b) =>
          (
            b.cancelledAt ||
            b.cancellationRequest?.reviewedAt ||
            b.createdAt ||
            ''
          ).localeCompare(
            a.cancelledAt || a.cancellationRequest?.reviewedAt || a.createdAt || ''
          )
        ),
    [bookings]
  );

  const pendingExpensesCount = useMemo(
    () => expenses.filter((ex) => ex.status === 'pending').length,
    [expenses]
  );

  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [overridePolicy, setOverridePolicy] = useState<CancellationRefundPolicy>('forfeit');
  const [overridePercent, setOverridePercent] = useState<number>(0);
  const [overrideCustomAmount, setOverrideCustomAmount] = useState<number>(0);
  const [overrideAccountId, setOverrideAccountId] = useState<string>('');
  const [overrideMethod, setOverrideMethod] = useState<'Transfer Bank' | 'Tunai' | 'QRIS'>(
    'Transfer Bank'
  );
  const [overrideDate, setOverrideDate] = useState<string>(getTodayDateString);
  const [overrideReceiptUrl, setOverrideReceiptUrl] = useState<string>('');
  const [overrideSendWa, setOverrideSendWa] = useState<boolean>(true);
  const [rejectReason, setRejectReason] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isUploading, setIsUploading] = useState<boolean>(false);

  const openReviewer = (b: Booking) => {
    const req = b.cancellationRequest;
    setErrorMsg('');
    setRejectReason('');
    setReviewingId(b.id);
    setOverridePolicy(req?.refundPolicy || 'forfeit');
    setOverridePercent(req?.refundPercent ?? 0);
    setOverrideCustomAmount(req?.refundAmount ?? 0);
    setOverrideAccountId(req?.refundAccountId || activeAccounts[0]?.id || cashAccounts[0]?.id || '');
    setOverrideMethod(req?.refundMethod || 'Transfer Bank');
    setOverrideDate(req?.refundDate || getTodayDateString());
    setOverrideReceiptUrl(req?.refundReceiptUrl || '');
    setOverrideSendWa(req?.sendWhatsApp !== false);
  };

  const handleUploadOverrideReceipt = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    setIsUploading(true);
    try {
      const uploaded = await uploadMediaAsset(file, {
        folder: 'receipts',
        maxWidth: 1400,
        quality: 0.82,
        authToken,
      });
      setOverrideReceiptUrl(uploaded.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengunggah bukti refund.');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleApprove = async (b: Booking, totalPaid: number) => {
    if (!authToken) return;
    const isCustomOpen = reviewingId === b.id;
    const req = b.cancellationRequest;
    const effPolicy = isCustomOpen ? overridePolicy : req?.refundPolicy || 'forfeit';
    const effPercent = isCustomOpen ? overridePercent : req?.refundPercent || 0;
    const effCustom = isCustomOpen ? overrideCustomAmount : req?.refundAmount || 0;
    const preview = computeRefundPreview(totalPaid, effPolicy, effPercent, effCustom);
    const effAccountId = isCustomOpen
      ? overrideAccountId
      : req?.refundAccountId || activeAccounts[0]?.id || '';
    const effMethod = isCustomOpen ? overrideMethod : req?.refundMethod || 'Transfer Bank';
    const effDate = isCustomOpen ? overrideDate : req?.refundDate || getTodayDateString();
    const effReceipt = isCustomOpen ? overrideReceiptUrl : req?.refundReceiptUrl || '';
    const effWa = isCustomOpen ? overrideSendWa : req?.sendWhatsApp !== false;

    if (preview.refundAmount > 0 && !effAccountId) {
      setErrorMsg('Pilih akun Kas / Bank sumber untuk pengeluaran refund.');
      return;
    }

    const ok = await confirm({
      title: 'Setujui Pembatalan Acara?',
      description: `Booking ${b.blCode || b.soCode || b.bookingCode} (${b.clientName}) akan dibatalkan.${
        preview.refundAmount > 0
          ? ` Refund ${formatRupiah(preview.refundAmount)} otomatis dicatat keluar kas.`
          : ' Dana masuk dinyatakan hangus.'
      }`,
      variant: 'danger',
      confirmLabel: 'Ya, Setujui',
      cancelLabel: 'Tidak',
    });
    if (!ok) return;

    setBusyId(b.id);
    setErrorMsg('');
    try {
      const res = await reviewBookingCancellation({
        authToken,
        bookingId: b.id,
        action: 'approve',
        refundPolicy: totalPaid > 0 ? effPolicy : 'forfeit',
        refundPercent: preview.refundPercent,
        refundAmount: preview.refundAmount,
        refundAccountId: preview.refundAmount > 0 ? effAccountId : undefined,
        refundMethod: preview.refundAmount > 0 ? effMethod : undefined,
        refundDate: preview.refundAmount > 0 ? effDate : undefined,
        refundReceiptUrl: preview.refundAmount > 0 ? effReceipt || undefined : undefined,
        sendWhatsApp: effWa,
      });
      if (!res.ok || !res.booking) {
        const msg = res.error || 'Gagal menyetujui pembatalan.';
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      onBookingUpdated(res.booking);
      setReviewingId(null);
      const okMsg = `Pembatalan ${b.blCode || b.bookingCode} telah disetujui dan diproses.`;
      setNotice(okMsg);
      toast.success(okMsg);
      setTimeout(() => setNotice(''), 6000);
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (b: Booking) => {
    if (!authToken) return;
    const reason = rejectReason.trim() || 'Pengajuan pembatalan belum disetujui.';
    const ok = await confirm({
      title: 'Tolak Pengajuan Pembatalan?',
      description: `Pengajuan batal untuk ${b.blCode || b.bookingCode} (${b.clientName}) akan ditolak dan jadwal acara tetap aktif.`,
      variant: 'primary',
      confirmLabel: 'Ya, Tolak',
      cancelLabel: 'Tidak',
    });
    if (!ok) return;

    setBusyId(b.id);
    setErrorMsg('');
    try {
      const res = await reviewBookingCancellation({
        authToken,
        bookingId: b.id,
        action: 'reject',
        reviewNotes: reason,
      });
      if (!res.ok || !res.booking) {
        const msg = res.error || 'Gagal menolak pengajuan pembatalan.';
        setErrorMsg(msg);
        toast.error(msg);
        return;
      }
      onBookingUpdated(res.booking);
      setReviewingId(null);
      setRejectReason('');
      const rejMsg = `Pengajuan pembatalan ${b.blCode || b.bookingCode} ditolak. Acara tetap aktif.`;
      setNotice(rejMsg);
      toast.info(rejMsg);
      setTimeout(() => setNotice(''), 6000);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white rounded-xl border border-[#E6EBF1] p-4 shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-[#262626]">
              Menu Approval Pembatalan &amp; Refund
            </h2>
            <p className="text-[11px] text-[#8C8C8C] mt-0.5">
              {isOwnerOrSuperAdmin
                ? 'Tinjau dan setujui pengajuan pembatalan acara dari Admin sebelum mengubah status & kas.'
                : 'Pantau status pengajuan pembatalan yang Anda kirim ke Owner / Super Admin.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="px-2.5 py-1 rounded-lg bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] text-[11px] font-semibold tabular-nums">
            {pendingCancels.length} Menunggu Approval
          </span>
        </div>
      </div>

      {pendingExpensesCount > 0 && (
        <div className="p-3.5 rounded-xl bg-[#FFFBE6] border border-[#FFE58F] text-[#AD6800] text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-[#D48806] shrink-0" />
            <span>
              Terdapat <strong>{pendingExpensesCount} klaim pengeluaran</strong> menunggu
              persetujuan di menu Pengeluaran.
            </span>
          </div>
          <button
            type="button"
            onClick={onNavigateExpenses}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#FFE58F] hover:bg-[#FFF1B8] text-[#AD6800] font-semibold text-[11px] self-start sm:self-auto"
          >
            <span>Buka Pengeluaran</span>
            <ExternalLink className="w-3 h-3" />
          </button>
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-xl bg-[#F6FFED] border border-[#B7EB8F] text-[#389E0D] text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div className="p-3 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] text-xs flex items-center gap-2">
          <XCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Pending Requests */}
      <div className="space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#595959]">
          Pengajuan Menunggu Persetujuan ({pendingCancels.length})
        </h3>

        {pendingCancels.length === 0 ? (
          <div className="bg-white rounded-xl border border-[#E6EBF1] p-8 text-center text-xs text-[#8C8C8C] space-y-2">
            <CheckCircle2 className="w-8 h-8 text-[#52C41A] mx-auto" />
            <p className="font-medium text-[#262626]">Tidak ada pengajuan pembatalan tertunda</p>
            <p>Semua pengajuan pembatalan acara sudah selesai ditinjau.</p>
          </div>
        ) : (
          pendingCancels.map((b) => {
            const req = b.cancellationRequest!;
            const verifiedPaid = Math.max(
              b.dpPaid || 0,
              paymentTransactions
                .filter((t) => t.bookingId === b.id && t.direction === 'in' && isTxVerified(t))
                .reduce((s, t) => s + t.amount, 0)
            );
            const isOpen = reviewingId === b.id;
            const livePreview = computeRefundPreview(
              verifiedPaid,
              isOpen ? overridePolicy : req.refundPolicy,
              isOpen ? overridePercent : req.refundPercent || 0,
              isOpen ? overrideCustomAmount : req.refundAmount || 0
            );
            const isBusy = busyId === b.id;

            return (
              <div
                key={b.id}
                className="bg-white rounded-xl border border-[#FFA39E] shadow-[0_2px_8px_rgba(0,0,0,0.04)] overflow-hidden text-xs"
              >
                <div className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-bold text-[#262626]">
                          {b.blCode || b.soCode || b.bookingCode}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-[#FFFBE6] border border-[#FFE58F] text-[#AD6800] text-[10px] font-semibold">
                          Menunggu Approval
                        </span>
                      </div>
                      <h4 className="text-sm font-semibold text-[#262626] mt-1">
                        {b.clientName}
                      </h4>
                      <p className="text-[11px] text-[#8C8C8C] mt-0.5">
                        Diajukan oleh <strong className="text-[#595959]">{req.requestedBy}</strong> ·{' '}
                        {new Date(req.requestedAt).toLocaleString('id-ID')}
                      </p>
                    </div>

                    <div className="sm:text-right text-[11px] shrink-0">
                      <span className="text-[#8C8C8C] block">Dana Masuk (Kas)</span>
                      <strong className="text-sm text-[#389E0D] tabular-nums">
                        {formatRupiah(verifiedPaid)}
                      </strong>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 rounded-lg bg-[#FAFAFA] border border-[#F0F0F0]">
                    <div>
                      <span className="text-[10px] text-[#8C8C8C] block">Kebijakan Diusulkan</span>
                      <strong className="text-[#262626]">
                        {getRefundPolicyLabel(req.refundPolicy, req.refundPercent)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#8C8C8C] block">Nominal Refund</span>
                      <strong className="text-[#CF1322] tabular-nums">
                        {formatRupiah(req.refundAmount)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#8C8C8C] block">Akun Kas / Bank</span>
                      <span className="text-[#262626] font-medium">
                        {req.refundAmount > 0 ? req.refundAccountName || '-' : 'Tidak ada refund'}
                      </span>
                    </div>
                  </div>

                  <div className="text-[11.5px] text-[#595959] bg-[#FFF1F0]/50 border border-[#FFCCC7] rounded-lg p-3">
                    <span className="font-semibold text-[#A8071A] block mb-0.5">
                      Alasan Pembatalan:
                    </span>
                    <p>{req.reason}</p>
                    {req.refundReceiptUrl && onViewReceipt && (
                      <button
                        type="button"
                        onClick={() => onViewReceipt(req.refundReceiptUrl!)}
                        className="mt-2 text-[#1677FF] font-semibold hover:underline inline-flex items-center gap-1"
                      >
                        <span>Lihat Lampiran Bukti Refund</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {/* Owner / Super Admin Override Form */}
                  {isOwnerOrSuperAdmin && isOpen && (
                    <div className="p-3.5 rounded-xl border border-[#D6E4FF] bg-[#F0F7FF] space-y-3">
                      <p className="text-[11px] font-semibold text-[#0958D9]">
                        Sesuaikan Nominal / Kebijakan Refund Sebelum Approve (Opsional)
                      </p>
                      {verifiedPaid > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="text-[10.5px] font-medium text-[#595959] block mb-1">
                              Kebijakan
                            </label>
                            <select
                              value={overridePolicy}
                              onChange={(e) =>
                                setOverridePolicy(e.target.value as CancellationRefundPolicy)
                              }
                              className="w-full h-8 px-2 rounded-lg border border-[#D9D9D9] bg-white text-xs"
                            >
                              <option value="forfeit">Hangus (0%)</option>
                              <option value="percent">Persentase (%)</option>
                              <option value="custom">Nominal Bebas</option>
                              <option value="full">Full Refund (100%)</option>
                            </select>
                          </div>
                          {overridePolicy === 'percent' && (
                            <div>
                              <label className="text-[10.5px] font-medium text-[#595959] block mb-1">
                                Persentase (%)
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={overridePercent}
                                onChange={(e) =>
                                  setOverridePercent(
                                    Math.max(0, Math.min(100, Number(e.target.value) || 0))
                                  )
                                }
                                className="w-full h-8 px-2.5 rounded-lg border border-[#D9D9D9] bg-white text-xs tabular-nums"
                              />
                            </div>
                          )}
                          {overridePolicy === 'custom' && (
                            <div>
                              <label className="text-[10.5px] font-medium text-[#595959] block mb-1">
                                Nominal Refund (Rp)
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={verifiedPaid}
                                value={overrideCustomAmount}
                                onChange={(e) =>
                                  setOverrideCustomAmount(
                                    Math.max(
                                      0,
                                      Math.min(verifiedPaid, Number(e.target.value) || 0)
                                    )
                                  )
                                }
                                className="w-full h-8 px-2.5 rounded-lg border border-[#D9D9D9] bg-white text-xs tabular-nums"
                              />
                            </div>
                          )}
                          <div>
                            <span className="text-[10.5px] text-[#595959] block mb-1">
                              Hasil Refund
                            </span>
                            <strong className="text-sm text-[#CF1322] tabular-nums leading-8">
                              {formatRupiah(livePreview.refundAmount)} ({livePreview.refundPercent}%)
                            </strong>
                          </div>
                        </div>
                      )}

                      {livePreview.refundAmount > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div>
                            <label className="text-[10.5px] font-medium text-[#595959] block mb-1">
                              Akun Kas / Bank
                            </label>
                            <select
                              value={overrideAccountId}
                              onChange={(e) => setOverrideAccountId(e.target.value)}
                              className="w-full h-8 px-2 rounded-lg border border-[#D9D9D9] bg-white text-xs"
                            >
                              {activeAccounts.map((acc) => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-[10.5px] font-medium text-[#595959] block mb-1">
                              Metode
                            </label>
                            <select
                              value={overrideMethod}
                              onChange={(e) =>
                                setOverrideMethod(
                                  e.target.value as 'Transfer Bank' | 'Tunai' | 'QRIS'
                                )
                              }
                              className="w-full h-8 px-2 rounded-lg border border-[#D9D9D9] bg-white text-xs"
                            >
                              <option value="Transfer Bank">Transfer Bank</option>
                              <option value="Tunai">Tunai</option>
                              <option value="QRIS">QRIS</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-[10.5px] font-medium text-[#595959] block mb-1">
                              Tanggal Refund
                            </label>
                            <input
                              type="date"
                              value={overrideDate}
                              onChange={(e) => setOverrideDate(e.target.value)}
                              className="w-full h-8 px-2 rounded-lg border border-[#D9D9D9] bg-white text-xs"
                            />
                          </div>
                        </div>
                      )}

                      {livePreview.refundAmount > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="px-2.5 py-1.5 rounded-lg bg-white border border-[#D9D9D9] text-[#595959] font-medium cursor-pointer inline-flex items-center gap-1.5">
                            <Upload className="w-3.5 h-3.5" />
                            <span>
                              {isUploading
                                ? 'Mengunggah...'
                                : overrideReceiptUrl
                                ? 'Ganti Bukti Refund'
                                : 'Upload Bukti Refund'}
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              disabled={isUploading}
                              onChange={handleUploadOverrideReceipt}
                              className="hidden"
                            />
                          </label>
                          {overrideReceiptUrl && onViewReceipt && (
                            <button
                              type="button"
                              onClick={() => onViewReceipt(overrideReceiptUrl)}
                              className="text-[11px] font-semibold text-[#1677FF] hover:underline"
                            >
                              Lihat Bukti
                            </button>
                          )}
                        </div>
                      )}

                      <label className="inline-flex items-center gap-2 text-[11px] text-[#595959] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={overrideSendWa}
                          onChange={(e) => setOverrideSendWa(e.target.checked)}
                          className="accent-[#1677FF]"
                        />
                        <span>Kirim notifikasi WhatsApp otomatis ke Client</span>
                      </label>

                      <div className="pt-2 border-t border-[#D6E4FF]">
                        <label className="text-[10.5px] font-medium text-[#A8071A] block mb-1">
                          Alasan Penolakan (isi jika ingin menolak pengajuan)
                        </label>
                        <input
                          type="text"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Contoh: Jadwal masih bisa di-reschedule, hubungi client dulu."
                          className="w-full h-8 px-2.5 rounded-lg border border-[#FFA39E] bg-white text-xs"
                        />
                      </div>
                    </div>
                  )}

                  {isOwnerOrSuperAdmin ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F0F0F0]">
                      <button
                        type="button"
                        onClick={() => (isOpen ? setReviewingId(null) : openReviewer(b))}
                        className="px-3 py-1.5 rounded-lg border border-[#D9D9D9] bg-white hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] font-medium"
                      >
                        {isOpen ? 'Tutup Penyesuaian' : 'Sesuaikan / Alasan Tolak'}
                      </button>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReject(b)}
                          className="px-3.5 py-1.5 rounded-lg bg-white hover:bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Tolak Pengajuan</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy || isUploading}
                          onClick={() => handleApprove(b, verifiedPaid)}
                          className="px-3.5 py-1.5 rounded-lg bg-[#CF1322] hover:bg-[#A8071A] text-white font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{isBusy ? 'Memproses...' : 'Setujui Pembatalan'}</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-[11px] text-[#AD6800] font-medium pt-1">
                      Menunggu persetujuan Owner / Super Admin.
                    </p>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* History */}
      {historyCancels.length > 0 && (
        <div className="space-y-2.5 pt-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#595959]">
            Riwayat Keputusan Pembatalan ({historyCancels.length})
          </h3>
          <div className="bg-white rounded-xl border border-[#E6EBF1] overflow-hidden shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-[#262626]">
                <thead className="bg-[#FAFAFA] border-b border-[#F0F0F0] text-[#8C8C8C] font-semibold uppercase tracking-wider text-[10.5px]">
                  <tr>
                    <th className="p-3">Dokumen</th>
                    <th className="p-3">Tanggal</th>
                    <th className="p-3">Nama Client</th>
                    <th className="p-3">Kebijakan / Refund</th>
                    <th className="p-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {historyCancels.map((b) => {
                    const isCancelled = b.status === 'cancelled';
                    return (
                      <tr key={b.id} className="hover:bg-[#FAFAFA]">
                        <td className="p-3 font-mono font-semibold whitespace-nowrap">
                          {b.blCode || b.soCode || b.bookingCode}
                        </td>
                        <td className="p-3 tabular-nums whitespace-nowrap">
                          {formatIndonesianDate(
                            b.cancelledAt || b.cancellationRequest?.reviewedAt || b.createdAt
                          )}
                        </td>
                        <td className="p-3 font-medium">{b.clientName}</td>
                        <td className="p-3 whitespace-nowrap">
                          {isCancelled
                            ? `${getRefundPolicyLabel(b.refundPolicy, b.refundPercent)} · ${formatRupiah(
                                b.refundAmount || 0
                              )}`
                            : b.cancellationRequest?.reviewNotes || 'Ditolak'}
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[10.5px] font-semibold border ${
                              isCancelled
                                ? 'bg-[#FFF1F0] text-[#CF1322] border-[#FFA39E]'
                                : 'bg-[#F6FFED] text-[#389E0D] border-[#B7EB8F]'
                            }`}
                          >
                            {isCancelled ? 'Dibatalkan' : 'Pengajuan Ditolak'}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
