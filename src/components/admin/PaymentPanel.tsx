import React, { useEffect, useState } from 'react';
import {
  Booking,
  CashBankAccount,
  MUAProfile,
  PaymentTransaction,
  ServiceCategoryItem,
} from '../../types/mua';
import { formatIndonesianDate, formatRupiah } from '../../lib/fonnte';
import {
  getBookingCategoryBreakdown,
  resolveBookingCategory,
  resolveDynamicBookingCategoryLabel,
} from '../../lib/bookingCategories';
import { computeBookingOverdueDays } from '../../lib/messageTemplates';
import {
  AdminFilterToolbar,
  AdminPaginationFooter,
  ADMIN_SELECT_CLS,
  matchesDateRange,
  paginateList,
  PageSizeOption,
} from './AdminFilterToolbar';
import { isTxVerified, store, verifyPaymentTransaction } from '../../lib/store';
import {
  generateNextDocumentCode,
  getActiveDocumentTenantCode,
  normalizeTenantCode,
  sortBookingsNewestFirst,
  sortByNewestCodeOrDate,
  sortByNewestDateThenCode,
} from '../../lib/documentCodes';
import { getDocumentPaperMeta, triggerIsolatedDocumentPrint } from '../../lib/documentTemplates';
import { DocumentPrintPortal, FinancialReportPaper } from '../common/PrintableDocumentTemplates';
import { readAndCompressImage, uploadMediaAsset } from '../../lib/imageUpload';
import { useConfirm } from '../common/ConfirmDialog';
import {
  Wallet,
  Landmark,
  QrCode,
  Upload,
  Plus,
  Printer,
  Download,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Trash2,
  X,
  Receipt,
  ArrowRight,
  Clock,
  XCircle,
  Eye,
  AlertTriangle,
  Pencil,
  ArrowLeft,
  RotateCcw,
} from 'lucide-react';
import { SuperAdminResetModal } from './SuperAdminResetModal';
import { formatDateTimeInTz, getTodayDateStringInTz } from '../../lib/timezone';

interface PaymentPanelProps {
  mode: 'bills' | 'receive' | 'cashbank' | 'reports';
  bookings: Booking[];
  cashAccounts: CashBankAccount[];
  paymentTransactions: PaymentTransaction[];
  profile: MUAProfile;
  serviceCategories?: ServiceCategoryItem[];
  authToken?: string;
  isSuperAdmin?: boolean;
  tenantId?: string;
  tenantName?: string;
  onAfterReset?: () => void | Promise<void>;
  onUpdateBooking: (booking: Booking) => void;
  onAddCashAccount: (account: CashBankAccount) => void;
  onUpdateCashAccount?: (account: CashBankAccount) => void;
  onDeleteCashAccount: (id: string) => void;
  onAddPaymentTransaction: (tx: PaymentTransaction) => void;
  onDeletePaymentTransaction: (id: string) => void;
  onOpenInvoice: (booking: Booking) => void;
  onViewReceipt?: (url: string) => void;
  onSwitchToBills?: () => void;
  onSwitchToReceive?: () => void;
}

function getTodayDateString(profile?: MUAProfile | null): string {
  return getTodayDateStringInTz(profile || store.getProfile());
}

function getMonthStartDateString(profile?: MUAProfile | null): string {
  const today = getTodayDateString(profile);
  return `${today.slice(0, 7)}-01`;
}

function generateNextReceiptCode(
  prefix: 'BY' | 'KB',
  transactions: PaymentTransaction[],
  dateStr: string,
  tenantCode?: string
): string {
  const tCode = normalizeTenantCode(tenantCode || getActiveDocumentTenantCode());
  const parts = dateStr.split('-');
  const ym = parts.length >= 2 ? `${parts[0]}${parts[1]}` : '202612';
  const regex =
    tCode === '01'
      ? new RegExp(`^${prefix}(?:${tCode})?${ym}(\\d{4,})$`)
      : new RegExp(`^${prefix}${tCode}${ym}(\\d{4,})$`);
  let maxSeq = 0;
  for (const tx of transactions) {
    const match = tx.receiptCode.trim().match(regex);
    if (match) {
      const seq = parseInt(match[1], 10);
      if (!Number.isNaN(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }
  return `${prefix}${tCode}${ym}${String(maxSeq + 1).padStart(4, '0')}`;
}

export const PaymentPanel: React.FC<PaymentPanelProps> = ({
  mode,
  bookings,
  cashAccounts,
  paymentTransactions,
  profile,
  serviceCategories,
  authToken,
  isSuperAdmin = false,
  tenantId = '',
  tenantName = '',
  onAfterReset,
  onUpdateBooking,
  onAddCashAccount,
  onUpdateCashAccount,
  onDeleteCashAccount,
  onAddPaymentTransaction,
  onDeletePaymentTransaction,
  onOpenInvoice,
  onViewReceipt,
  onSwitchToBills,
  onSwitchToReceive,
}) => {
  const confirm = useConfirm();
  const [selectedTxIds, setSelectedTxIds] = useState<string[]>([]);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const canSuperAdminReset = Boolean(isSuperAdmin && authToken && tenantId);
  const [reportTemplate, setReportTemplate] = useState(
    () => store.getEffectiveDocumentTemplate('financialReport').template
  );

  useEffect(() => {
    const syncTpl = () => {
      setReportTemplate(store.getEffectiveDocumentTemplate('financialReport').template);
    };
    window.addEventListener('aura_storage_updated', syncTpl);
    return () => window.removeEventListener('aura_storage_updated', syncTpl);
  }, []);

  useEffect(() => {
    setSelectedTxIds([]);
    setResetModalOpen(false);
  }, [mode]);

  // List Tagihan (Unpaid Bills) State
  const [billsSearch, setBillsSearch] = useState('');
  const [billsFilter, setBillsFilter] = useState<'all' | 'unpaid' | 'dp' | 'overdue'>('all');
  const [billsDateFrom, setBillsDateFrom] = useState('');
  const [billsDateTo, setBillsDateTo] = useState('');
  const [billsPageSize, setBillsPageSize] = useState<PageSizeOption>(10);
  const [billsPage, setBillsPage] = useState(1);

  // Terima Pembayaran (History & Actions) State
  const [historySearch, setHistorySearch] = useState('');
  const [historyCategoryFilter, setHistoryCategoryFilter] = useState<'all' | 'dp' | 'pelunasan'>('all');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'all' | 'pending' | 'verified' | 'rejected'>('all');
  const [historyAccountFilter, setHistoryAccountFilter] = useState<string>('all');
  const [historyDateFrom, setHistoryDateFrom] = useState('');
  const [historyDateTo, setHistoryDateTo] = useState('');
  const [historyPageSize, setHistoryPageSize] = useState<PageSizeOption>(10);
  const [historyPage, setHistoryPage] = useState(1);

  // Verification Actions State
  const [verifyingTxId, setVerifyingTxId] = useState<string | null>(null);
  const [rejectTargetTx, setRejectTargetTx] = useState<PaymentTransaction | null>(null);
  const [rejectionReasonInput, setRejectionReasonInput] = useState('');
  const [verifyError, setVerifyError] = useState('');

  // Full-Page Detail / Edit & Verifikasi Pembayaran State
  const [reviewTargetTx, setReviewTargetTx] = useState<PaymentTransaction | null>(null);
  const [reviewAmount, setReviewAmount] = useState('');
  const [reviewAccountId, setReviewAccountId] = useState('');
  const [reviewMethod, setReviewMethod] = useState<'Transfer Bank' | 'QRIS' | 'Tunai'>('Transfer Bank');
  const [reviewCategory, setReviewCategory] = useState<'dp' | 'pelunasan'>('dp');
  const [reviewDate, setReviewDate] = useState(() => getTodayDateString(profile));
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewRejectMode, setReviewRejectMode] = useState(false);
  const [reviewRejectReason, setReviewRejectReason] = useState('');

  const openReviewModal = (tx: PaymentTransaction) => {
    setVerifyError('');
    setReviewTargetTx(tx);
    setReviewAmount(String(tx.amount || 0));
    setReviewAccountId(tx.accountId || cashAccounts[0]?.id || '');
    setReviewMethod(tx.method || 'Transfer Bank');
    setReviewCategory(tx.category === 'pelunasan' ? 'pelunasan' : 'dp');
    setReviewDate(tx.date || getTodayDateString(profile));
    setReviewNotes(tx.notes || '');
    setReviewRejectMode(false);
    setReviewRejectReason('');
  };

  // Modal Terima Pembayaran State (shared across List Tagihan & Terima Pembayaran)
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState('');
  const [payDate, setPayDate] = useState(() => getTodayDateString(profile));
  const [payCategory, setPayCategory] = useState<'dp' | 'pelunasan'>('dp');
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payAccountId, setPayAccountId] = useState<string>(cashAccounts[1]?.id || cashAccounts[0]?.id || '');
  const [payMethod, setPayMethod] = useState<'Transfer Bank' | 'Tunai' | 'QRIS'>('Transfer Bank');
  const [payNotes, setPayNotes] = useState('');
  const [receiveNotice, setReceiveNotice] = useState('');

  // Kas / Bank State
  const [cashSearch, setCashSearch] = useState('');
  const [cashAccountFilter, setCashAccountFilter] = useState<string>('all');
  const [cashDirectionFilter, setCashDirectionFilter] = useState<'all' | 'in' | 'out'>('all');
  const [cashDateFrom, setCashDateFrom] = useState('');
  const [cashDateTo, setCashDateTo] = useState('');
  const [cashPageSize, setCashPageSize] = useState<PageSizeOption>(10);
  const [cashPage, setCashPage] = useState(1);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [newAccName, setNewAccName] = useState('');
  const [newAccType, setNewAccType] = useState<'cash' | 'bank' | 'qris'>('bank');
  const [newAccNumber, setNewAccNumber] = useState('');
  const [newAccHolder, setNewAccHolder] = useState('');
  const [newAccOpening, setNewAccOpening] = useState<number>(0);
  const [newAccShowInCheckout, setNewAccShowInCheckout] = useState<boolean>(true);
  const [newAccQrisImageUrl, setNewAccQrisImageUrl] = useState<string>('');
  const [isUploadingNewQris, setIsUploadingNewQris] = useState<boolean>(false);
  const [uploadingQrisAccountId, setUploadingQrisAccountId] = useState<string | null>(null);
  const [qrisUploadError, setQrisUploadError] = useState<string>('');

  const [mutationModalOpen, setMutationModalOpen] = useState(false);
  const [mutDirection, setMutDirection] = useState<'in' | 'out'>('out');
  const [mutAccountId, setMutAccountId] = useState<string>(cashAccounts[0]?.id || '');
  const [mutDate, setMutDate] = useState(() => getTodayDateString(profile));
  const [mutCategory, setMutCategory] = useState<'operasional' | 'lainnya' | 'transfer'>('operasional');
  const [mutMethod, setMutMethod] = useState<'Transfer Bank' | 'Tunai' | 'QRIS'>('Tunai');
  const [mutAmount, setMutAmount] = useState<number>(0);
  const [mutNotes, setMutNotes] = useState('');

  // Laporan State
  const [reportDateFrom, setReportDateFrom] = useState(() => getMonthStartDateString(profile));
  const [reportDateTo, setReportDateTo] = useState(() => getTodayDateString(profile));
  const [reportView, setReportView] = useState<'cashflow' | 'receivables' | 'accounts' | 'services'>('cashflow');

  const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
  const allUnpaidActiveBookings = sortBookingsNewestFirst(
    activeBookings.filter((b) => Math.max(0, b.totalPrice - b.dpPaid) > 0),
    'bill'
  );
  // Option 1: List Tagihan & Piutang only include fixed bookings (BL / IN / verified DP > 0)
  const outstandingBookings = allUnpaidActiveBookings.filter((b) =>
    Boolean(b.blCode || b.inCode || b.dpPaid > 0)
  );

  // Account Balances Calculation (only verified transactions affect balance)
  const accountStats = cashAccounts.map((acc) => {
    const txs = paymentTransactions.filter((t) => t.accountId === acc.id && isTxVerified(t));
    const totalIn = txs.filter((t) => t.direction === 'in').reduce((s, t) => s + t.amount, 0);
    const totalOut = txs.filter((t) => t.direction === 'out').reduce((s, t) => s + t.amount, 0);
    const currentBalance = acc.openingBalance + totalIn - totalOut;
    return {
      ...acc,
      totalIn,
      totalOut,
      currentBalance,
      txCount: txs.length,
    };
  });

  const totalCashBankBalance = accountStats.reduce((s, a) => s + a.currentBalance, 0);

  const openReceiveModalForBooking = (booking?: Booking) => {
    const target = booking || outstandingBookings[0] || allUnpaidActiveBookings[0];
    if (target) {
      const remaining = Math.max(0, target.totalPrice - target.dpPaid);
      const minDp = Math.round(target.totalPrice * (profile.dpPercentage / 100));
      const suggested =
        target.dpPaid === 0 ? Math.min(remaining, minDp) : remaining;
      setSelectedBookingId(target.id);
      setPayCategory(target.dpPaid === 0 && suggested < remaining ? 'dp' : 'pelunasan');
      setPayAmount(suggested);
      setPayNotes(
        target.dpPaid === 0
          ? `Pembayaran DP ${target.serviceName} (${target.inCode || target.blCode || target.soCode || target.bookingCode})`
          : `Pelunasan ${target.serviceName} (${target.inCode || target.blCode || target.soCode || target.bookingCode})`
      );
    } else {
      setSelectedBookingId('');
      setPayAmount(0);
      setPayNotes('');
    }
    setPayDate(getTodayDateString(profile));
    if (!payAccountId && cashAccounts[0]) {
      setPayAccountId(cashAccounts[0].id);
    }
    setReceiveModalOpen(true);
  };

  const handleSelectBookingInModal = (bookingId: string) => {
    setSelectedBookingId(bookingId);
    const target = activeBookings.find((b) => b.id === bookingId);
    if (!target) return;
    const remaining = Math.max(0, target.totalPrice - target.dpPaid);
    const minDp = Math.round(target.totalPrice * (profile.dpPercentage / 100));
    const suggested = target.dpPaid === 0 ? Math.min(remaining, minDp) : remaining;
    setPayCategory(target.dpPaid === 0 && suggested < remaining ? 'dp' : 'pelunasan');
    setPayAmount(suggested);
    setPayNotes(
      target.dpPaid === 0
        ? `Pembayaran DP ${target.serviceName}`
        : `Pelunasan ${target.serviceName}`
    );
  };

  const handleSubmitReceivePayment = (e: React.FormEvent) => {
    e.preventDefault();
    const booking = activeBookings.find((b) => b.id === selectedBookingId);
    const account = cashAccounts.find((a) => a.id === payAccountId) || cashAccounts[0];
    if (!booking || !account || payAmount <= 0) return;

    const remaining = Math.max(0, booking.totalPrice - booking.dpPaid);
    const appliedAmount = Math.min(payAmount, remaining > 0 ? remaining : payAmount);
    const nextDpPaid = booking.dpPaid + appliedAmount;
    const isPaidInFull = nextDpPaid >= booking.totalPrice;

    const nowIso = new Date().toISOString();
    const tenantCode = store.getTenant()?.tenantCode;
    const nextInCode =
      booking.inCode || generateNextDocumentCode('IN', bookings, payDate || nowIso, undefined, tenantCode);
    const nextBlCode =
      booking.blCode || generateNextDocumentCode('BL', bookings, payDate || nowIso, undefined, tenantCode);

    const receiptCode = generateNextReceiptCode('BY', paymentTransactions, payDate);
    const tx: PaymentTransaction = {
      id: `pay-${Date.now()}`,
      receiptCode,
      date: payDate,
      bookingId: booking.id,
      clientCode: booking.clientCode,
      clientName: booking.clientName,
      invoiceCode: nextInCode || nextBlCode || booking.soCode || booking.bookingCode,
      accountId: account.id,
      accountName: account.name,
      direction: 'in',
      category: isPaidInFull ? 'pelunasan' : 'dp',
      amount: appliedAmount,
      method: payMethod,
      notes: payNotes || `Pembayaran ${booking.clientName}`,
      createdAt: nowIso,
    };

    onAddPaymentTransaction(tx);
    onUpdateBooking({
      ...booking,
      inCode: nextInCode,
      inCreatedAt: booking.inCreatedAt || nowIso,
      blCode: nextBlCode,
      soConfirmedAt: booking.soConfirmedAt || nowIso,
      blConfirmedAt: booking.blConfirmedAt || nowIso,
      dpPaid: nextDpPaid,
      paymentStatus: isPaidInFull ? 'paid_in_full' : 'dp_paid',
      status: booking.status === 'pending' ? 'confirmed' : booking.status,
    });

    const issuedDocs: string[] = [];
    if (!booking.inCode && nextInCode) issuedDocs.push(`IN ${nextInCode}`);
    if (!booking.blCode && nextBlCode) issuedDocs.push(`BL ${nextBlCode}`);

    setReceiveModalOpen(false);
    setReceiveNotice(
      `Pembayaran ${receiptCode} sebesar ${formatRupiah(appliedAmount)} masuk ke ${account.name} berhasil dicatat.${
        issuedDocs.length > 0 ? ` Dokumen otomatis terbit: ${issuedDocs.join(' · ')}.` : ''
      }`
    );
    setTimeout(() => setReceiveNotice(''), 5500);
  };

  const uploadQrisImageFile = async (file: File): Promise<string> => {
    try {
      const uploaded = await uploadMediaAsset(file, {
        folder: 'misc',
        maxWidth: 900,
        quality: 0.9,
        authToken,
      });
      return uploaded.url;
    } catch {
      return await readAndCompressImage(file, 900, 0.88, true);
    }
  };

  const handleNewQrisFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQrisUploadError('');
    setIsUploadingNewQris(true);
    try {
      const url = await uploadQrisImageFile(file);
      setNewAccQrisImageUrl(url);
    } catch (err: unknown) {
      setQrisUploadError(
        err instanceof Error ? err.message : 'Gagal memproses gambar QRIS.'
      );
    } finally {
      setIsUploadingNewQris(false);
      e.target.value = '';
    }
  };

  const handleCardQrisFileChange = async (
    acc: CashBankAccount,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !onUpdateCashAccount) return;
    setQrisUploadError('');
    setUploadingQrisAccountId(acc.id);
    try {
      const url = await uploadQrisImageFile(file);
      onUpdateCashAccount({
        id: acc.id,
        name: acc.name,
        type: acc.type,
        accountNumber: acc.accountNumber,
        accountHolder: acc.accountHolder,
        openingBalance: acc.openingBalance,
        isActive: acc.isActive,
        showInCheckout: acc.showInCheckout,
        qrisImageUrl: url,
      });
      setReceiveNotice(`Gambar QRIS untuk ${acc.name} berhasil diperbarui.`);
      setTimeout(() => setReceiveNotice(''), 4000);
    } catch (err: unknown) {
      setQrisUploadError(
        err instanceof Error ? err.message : 'Gagal memproses gambar QRIS.'
      );
    } finally {
      setUploadingQrisAccountId(null);
      e.target.value = '';
    }
  };

  const handleCreateAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAccName.trim()) return;
    const isCheckoutType = newAccType === 'bank' || newAccType === 'qris';
    onAddCashAccount({
      id: `acc-${Date.now()}`,
      name: newAccName.trim(),
      type: newAccType,
      accountNumber: newAccNumber.trim() || undefined,
      accountHolder: newAccHolder.trim() || undefined,
      openingBalance: Math.max(0, newAccOpening),
      isActive: true,
      showInCheckout: isCheckoutType ? newAccShowInCheckout : false,
      qrisImageUrl: newAccType === 'qris' && newAccQrisImageUrl ? newAccQrisImageUrl : undefined,
    });
    setAccountModalOpen(false);
    setNewAccName('');
    setNewAccNumber('');
    setNewAccHolder('');
    setNewAccOpening(0);
    setNewAccShowInCheckout(true);
    setNewAccQrisImageUrl('');
    setQrisUploadError('');
  };

  const handleSubmitMutation = (e: React.FormEvent) => {
    e.preventDefault();
    const account = cashAccounts.find((a) => a.id === mutAccountId) || cashAccounts[0];
    if (!account || mutAmount <= 0) return;
    const receiptCode = generateNextReceiptCode('KB', paymentTransactions, mutDate);
    onAddPaymentTransaction({
      id: `pay-${Date.now()}`,
      receiptCode,
      date: mutDate,
      accountId: account.id,
      accountName: account.name,
      direction: mutDirection,
      category: mutCategory,
      amount: mutAmount,
      method: mutMethod,
      notes: mutNotes.trim() || (mutDirection === 'in' ? 'Pemasukan kas/bank' : 'Pengeluaran operasional'),
      createdAt: new Date().toISOString(),
    });
    setMutationModalOpen(false);
    setMutAmount(0);
    setMutNotes('');
  };

  const selectedModalBooking = activeBookings.find((b) => b.id === selectedBookingId);
  const modalRemaining = selectedModalBooking
    ? Math.max(0, selectedModalBooking.totalPrice - selectedModalBooking.dpPaid)
    : 0;

  const renderReceivePaymentModal = () => {
    if (!receiveModalOpen) return null;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto">
        <div className="bg-white rounded-xl max-w-lg w-full border border-[#E6EBF1] shadow-2xl overflow-hidden text-xs my-auto max-h-[90vh] flex flex-col">
          <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3 shrink-0">
            <div>
              <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">Catat Terima Pembayaran</h4>
              <p className="text-[11px] text-[#8C8C8C] mt-0.5">
                Pembayaran otomatis memperbarui status faktur dan saldo akun Kas / Bank.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReceiveModalOpen(false)}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
              aria-label="Tutup modal terima pembayaran"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmitReceivePayment} className="p-6 overflow-y-auto flex-1 space-y-3.5">
            <div>
              <label className="block font-semibold text-[#595959] mb-1">
                Pilih Pesanan / Tagihan Belum Lunas *
              </label>
              <select
                required
                value={selectedBookingId}
                onChange={(e) => handleSelectBookingInModal(e.target.value)}
                className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg bg-[#FAFAFA] text-[#262626] focus:outline-none"
              >
                <option value="">-- Pilih Tagihan Klien --</option>
                {allUnpaidActiveBookings.map((b) => {
                  const stageTag = b.blCode ? 'BL' : b.inCode ? 'IN' : 'SO';
                  const docCode = b.blCode || b.inCode || b.soCode || b.bookingCode;
                  return (
                    <option key={b.id} value={b.id}>
                      [{stageTag}] {b.clientCode || '-'} · {docCode} · {b.clientName} (Sisa:{' '}
                      {formatRupiah(Math.max(0, b.totalPrice - b.dpPaid))})
                    </option>
                  );
                })}
              </select>
              {selectedModalBooking && !selectedModalBooking.inCode && !selectedModalBooking.blCode && (
                <p className="text-[11px] text-[#0958D9] mt-1">
                  Pesanan ini masih tahap <strong>SO</strong>. Saat pembayaran disimpan, kode <strong>IN</strong> dan <strong>BL</strong> akan diterbitkan otomatis (SO → IN → BL).
                </p>
              )}
              {selectedModalBooking && selectedModalBooking.inCode && !selectedModalBooking.blCode && (
                <p className="text-[11px] text-[#0958D9] mt-1">
                  Invoice <strong>{selectedModalBooking.inCode}</strong> sudah terbit. Saat pembayaran disimpan, kode <strong>BL</strong> akan diterbitkan otomatis.
                </p>
              )}
            </div>

            {selectedModalBooking && (
              <div className="p-3 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1] grid grid-cols-3 gap-2 text-[11px]">
                <div>
                  <span className="text-[#8C8C8C] block">Netto</span>
                  <span className="font-semibold text-[#262626] tabular-nums">
                    {formatRupiah(selectedModalBooking.totalPrice)}
                  </span>
                </div>
                <div>
                  <span className="text-[#8C8C8C] block">Terbayar</span>
                  <span className="font-semibold text-[#389E0D] tabular-nums">
                    {formatRupiah(selectedModalBooking.dpPaid)}
                  </span>
                </div>
                <div>
                  <span className="text-[#8C8C8C] block">Sisa Tagihan</span>
                  <span className="font-bold text-[#D48806] tabular-nums">
                    {formatRupiah(modalRemaining)}
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Tanggal Bayar *
                </label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Jenis Pembayaran *
                </label>
                <select
                  value={payCategory}
                  onChange={(e) => {
                    const nextCat = e.target.value as 'dp' | 'pelunasan';
                    setPayCategory(nextCat);
                    if (nextCat === 'pelunasan' && modalRemaining > 0) {
                      setPayAmount(modalRemaining);
                    }
                  }}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none"
                >
                  <option value="dp">Uang Muka (DP) / Cicilan</option>
                  <option value="pelunasan">Pelunasan Penuh</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Nominal Diterima (Rp) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={modalRemaining > 0 ? modalRemaining : undefined}
                  value={payAmount || ''}
                  onChange={(e) => setPayAmount(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans tabular-nums focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Masuk ke Kas / Bank *
                </label>
                <select
                  required
                  value={payAccountId}
                  onChange={(e) => setPayAccountId(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none"
                >
                  {cashAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name} {acc.accountNumber ? `(${acc.accountNumber})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#595959] mb-1">Metode</label>
                <select
                  value={payMethod}
                  onChange={(e) =>
                    setPayMethod(e.target.value as 'Transfer Bank' | 'Tunai' | 'QRIS')
                  }
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none"
                >
                  <option value="Transfer Bank">Transfer Bank</option>
                  <option value="Tunai">Tunai</option>
                  <option value="QRIS">QRIS</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#595959] mb-1">Catatan</label>
                <input
                  type="text"
                  placeholder="Referensi transfer / berita"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-[#F0F0F0] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReceiveModalOpen(false)}
                className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg font-medium transition-colors"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={!selectedBookingId || payAmount <= 0}
                className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] disabled:bg-[#D9D9D9] text-white rounded-lg font-medium transition-colors"
              >
                Simpan Pembayaran
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  };

  const superAdminResetModalNode = canSuperAdminReset ? (
    <SuperAdminResetModal
      isOpen={resetModalOpen}
      onClose={() => setResetModalOpen(false)}
      authToken={authToken || ''}
      tenantId={tenantId}
      tenantName={tenantName || tenantId}
      tenantTimezone={profile}
      mode="selected"
      selection={{
        paymentTransactionIds: selectedTxIds,
        contextLabel:
          mode === 'receive'
            ? 'Riwayat Pembayaran (BY)'
            : 'Mutasi Kas & Bank (KB)',
        previewCodes: paymentTransactions
          .filter((tx) => selectedTxIds.includes(tx.id))
          .map((tx) => tx.receiptCode),
      }}
      onSuccess={async () => {
        setSelectedTxIds([]);
        await onAfterReset?.();
      }}
    />
  ) : null;

  // =========================================================================
  // MODE 0: LIST TAGIHAN (KHUSUS TAGIHAN BELUM LUNAS)
  // =========================================================================
  if (mode === 'bills') {
    const unpaidZeroCount = outstandingBookings.filter((b) => b.dpPaid <= 0).length;
    const dpOnlyCount = outstandingBookings.filter((b) => b.dpPaid > 0).length;
    const overdueCount = outstandingBookings.filter(
      (b) => computeBookingOverdueDays(b) > 0
    ).length;

    // Map pending incoming proofs per bookingId so List Tagihan shows real-time verification state
    const pendingByBookingMap = new Map<string, { count: number; total: number }>();
    for (const tx of paymentTransactions) {
      if (tx.direction !== 'in' || tx.verificationStatus !== 'pending' || !tx.bookingId) continue;
      const cur = pendingByBookingMap.get(tx.bookingId) || { count: 0, total: 0 };
      pendingByBookingMap.set(tx.bookingId, {
        count: cur.count + 1,
        total: cur.total + tx.amount,
      });
    }

    const filteredBills = outstandingBookings.filter((b) => {
      const overdueDays = computeBookingOverdueDays(b);
      if (billsFilter === 'unpaid' && b.dpPaid > 0) return false;
      if (billsFilter === 'dp' && b.dpPaid <= 0) return false;
      if (billsFilter === 'overdue' && overdueDays <= 0) return false;
      if (!matchesDateRange(b.inCreatedAt || b.createdAt, billsDateFrom, billsDateTo)) return false;

      const q = billsSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        b.clientName.toLowerCase().includes(q) ||
        (b.clientCode || '').toLowerCase().includes(q) ||
        (b.inCode || '').toLowerCase().includes(q) ||
        (b.blCode || '').toLowerCase().includes(q) ||
        (b.soCode || '').toLowerCase().includes(q) ||
        b.bookingCode.toLowerCase().includes(q) ||
        b.serviceName.toLowerCase().includes(q)
      );
    });

    const pagedBills = paginateList(filteredBills, billsPageSize, billsPage);
    const hasBillsFilters = Boolean(
      billsDateFrom || billsDateTo || billsSearch.trim() || billsFilter !== 'all'
    );

    return (
      <div className="space-y-4">
        <AdminFilterToolbar
          showDateRange
          dateLabel="Rentang Tgl Transaksi"
          dateFrom={billsDateFrom}
          dateTo={billsDateTo}
          onDateFromChange={(v) => {
            setBillsDateFrom(v);
            setBillsPage(1);
          }}
          onDateToChange={(v) => {
            setBillsDateTo(v);
            setBillsPage(1);
          }}
          searchValue={billsSearch}
          onSearchChange={(v) => {
            setBillsSearch(v);
            setBillsPage(1);
          }}
          searchPlaceholder="Cari Kode Client, Kode IN/BL/SO, Nama Client, atau Layanan..."
          filters={
            <select
              value={billsFilter}
              onChange={(e) => {
                setBillsFilter(e.target.value as 'all' | 'unpaid' | 'dp' | 'overdue');
                setBillsPage(1);
              }}
              className={ADMIN_SELECT_CLS}
              aria-label="Filter Status Tagihan"
            >
              <option value="all">Semua Status ({outstandingBookings.length})</option>
              <option value="unpaid">Belum Bayar ({unpaidZeroCount})</option>
              <option value="dp">DP Terbayar ({dpOnlyCount})</option>
              <option value="overdue">Terlambat ({overdueCount})</option>
            </select>
          }
          pageSize={billsPageSize}
          onPageSizeChange={(size) => {
            setBillsPageSize(size);
            setBillsPage(1);
          }}
          hasActiveFilters={hasBillsFilters}
          onReset={() => {
            setBillsDateFrom('');
            setBillsDateTo('');
            setBillsSearch('');
            setBillsFilter('all');
            setBillsPage(1);
          }}
          actionsRight={
            <span className="tabular-nums">
              <strong className="text-[#262626]">{filteredBills.length}</strong> tagihan belum lunas
            </span>
          }
        />

          {/* Unpaid Bills Table - Read-Only (No Actions) */}
          <div className="bg-white rounded-xl border border-[#E6EBF1] overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.04)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] text-[#262626]">
                <thead className="bg-[#FAFAFA] border-b border-[#F0F0F0] text-[#8C8C8C] font-semibold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="p-3.5 w-10">No</th>
                    <th className="p-3.5">Kode Client</th>
                    <th className="p-3.5">Dokumen</th>
                    <th className="p-3.5">Tanggal</th>
                    <th className="p-3.5">Nama Client</th>
                    <th className="p-3.5 text-right">Tagihan</th>
                    <th className="p-3.5 text-right">Sisa Tagihan</th>
                    <th className="p-3.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {pagedBills.pagedItems.map((b, idx) => {
                    const rowNo = (pagedBills.startIdx || 1) + idx;
                    const remaining = Math.max(0, b.totalPrice - b.dpPaid);
                    const overdueDays = computeBookingOverdueDays(b);
                    const pendingInfo = pendingByBookingMap.get(b.id);
                    const primaryDoc = b.inCode || b.blCode || b.soCode || b.bookingCode;
                    const docStageLabel = b.blCode ? 'BL' : b.inCode ? 'IN' : 'DP';
                    return (
                      <tr key={b.id} className="hover:bg-[#FAFAFA] transition-colors">
                        <td className="p-3.5 tabular-nums text-[#8C8C8C]">{rowNo}</td>
                        <td className="p-3.5 font-mono font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                          {b.clientCode || '-'}
                        </td>
                        <td className="p-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold font-mono border ${
                                b.blCode
                                  ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#389E0D]'
                                  : b.inCode
                                  ? 'bg-[#E6F4FF] border-[#91CAFF] text-[#0958D9]'
                                  : 'bg-[#FFFBE6] border-[#FFE58F] text-[#AD6800]'
                              }`}
                            >
                              {docStageLabel}
                            </span>
                            <span className="font-mono font-semibold text-[#262626] tabular-nums">
                              {primaryDoc}
                            </span>
                          </div>
                          {b.blCode && b.inCode && b.blCode !== primaryDoc && (
                            <div className="text-[10.5px] font-mono text-[#8C8C8C] mt-0.5">
                              {b.blCode}
                            </div>
                          )}
                        </td>
                        <td className="p-3.5 tabular-nums whitespace-nowrap">
                          {formatIndonesianDate(b.inCreatedAt || b.createdAt)}
                        </td>
                        <td className="p-3.5 font-semibold text-[#262626]">
                          {b.clientName}
                        </td>
                        <td className="p-3.5 text-right font-medium tabular-nums whitespace-nowrap">
                          {formatRupiah(b.totalPrice)}
                        </td>
                        <td className="p-3.5 text-right font-bold text-[#D48806] tabular-nums whitespace-nowrap">
                          {formatRupiah(remaining)}
                        </td>
                        <td className="p-3.5 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium block ${
                              b.dpPaid > 0 ? 'text-[#D48806]' : 'text-[#CF1322]'
                            }`}
                          >
                            {b.dpPaid > 0 ? 'DP / Cicilan' : 'Belum Bayar'}
                          </span>
                          {pendingInfo && (
                            <span className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-[#FFFBE6] border border-[#FFE58F] text-[10px] font-semibold text-[#AD6800] tabular-nums">
                              <Clock className="w-2.5 h-2.5" />
                              Pending {formatRupiah(pendingInfo.total)}
                            </span>
                          )}
                          {overdueDays > 0 && (
                            <span className="text-[11px] text-[#CF1322] tabular-nums block mt-0.5">
                              Terlambat {overdueDays} hari
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredBills.length === 0 && (
                    <tr>
                      <td colSpan={8} className="p-10 text-center text-[#8C8C8C]">
                        {outstandingBookings.length === 0
                          ? 'Belum ada tagihan (BL / IN / DP terverifikasi) yang belum lunas.'
                          : 'Tidak ada tagihan belum lunas yang sesuai dengan pencarian atau filter.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <AdminPaginationFooter
              totalItems={filteredBills.length}
              startIdx={pagedBills.startIdx}
              endIdx={pagedBills.endIdx}
              currentPage={pagedBills.currentPage}
              totalPages={pagedBills.totalPages}
              onPageChange={setBillsPage}
            />
          </div>
      </div>
    );
  }

  // =========================================================================
  // MODE 1: TERIMA PEMBAYARAN (AKSI PEMBAYARAN & RIWAYAT PEMBAYARAN MASUK)
  // =========================================================================
  if (mode === 'receive') {
    const incomingPayments = paymentTransactions.filter((t) => t.direction === 'in');
    const verifiedIncoming = incomingPayments.filter((t) => isTxVerified(t));
    const pendingIncoming = incomingPayments.filter((t) => t.verificationStatus === 'pending');
    const rejectedIncoming = incomingPayments.filter((t) => t.verificationStatus === 'rejected');

    const dpPaymentsCount = incomingPayments.filter((t) => t.category === 'dp').length;
    const settlementPaymentsCount = incomingPayments.filter((t) => t.category === 'pelunasan').length;

    const handleVerifyAction = async (
      tx: PaymentTransaction,
      action: 'verify' | 'reject',
      reason?: string,
      edits?: {
        amount?: number;
        accountId?: string;
        method?: 'Transfer Bank' | 'QRIS' | 'Tunai';
        category?: 'dp' | 'pelunasan';
        date?: string;
        notes?: string;
      }
    ) => {
      if (!authToken) {
        setVerifyError('Sesi login tidak ditemukan. Silakan masuk ulang.');
        return;
      }
      setVerifyError('');
      setVerifyingTxId(tx.id);
      try {
        const res = await verifyPaymentTransaction({
          authToken,
          txId: tx.id,
          action,
          rejectionReason: reason,
          ...(edits || {}),
        });
        if (res.ok) {
          if (res.booking) {
            onUpdateBooking(res.booking);
          }
          const finalAmount = edits?.amount ?? tx.amount;
          if (action === 'verify') {
            const blNote =
              res.blNewlyIssued && res.booking?.blCode
                ? ` Kode BL ${res.booking.blCode} otomatis terbit & status naik ke Confirmed.`
                : '';
            const waNotes: string[] = [];
            if (res.clientNotified) waNotes.push('Client');
            if (res.ownerNotified) waNotes.push('Owner');
            const waSuffix =
              waNotes.length > 0 ? ` Notifikasi WA terkirim ke ${waNotes.join(' & ')}.` : '';
            setReceiveNotice(
              `Pembayaran ${tx.receiptCode} (${formatRupiah(finalAmount)}) berhasil di-approve dan masuk ke kas.${blNote}${waSuffix}`
            );
          } else {
            const waSuffix = res.clientNotified
              ? ' Info penolakan telah dikirim ke WhatsApp client.'
              : '';
            setReceiveNotice(`Bukti pembayaran ${tx.receiptCode} ditolak.${waSuffix}`);
          }
          setReviewTargetTx(null);
          setReviewRejectMode(false);
          setReviewRejectReason('');
          setRejectTargetTx(null);
          setRejectionReasonInput('');
          setTimeout(() => setReceiveNotice(''), 7000);
        } else {
          setVerifyError(res.error || 'Gagal memproses verifikasi pembayaran.');
        }
      } finally {
        setVerifyingTxId(null);
      }
    };

    const filteredHistory = sortByNewestCodeOrDate(
      incomingPayments.filter((tx) => {
        const txStatus = tx.verificationStatus || 'verified';
        if (historyStatusFilter !== 'all' && txStatus !== historyStatusFilter) return false;
        if (historyCategoryFilter !== 'all' && tx.category !== historyCategoryFilter) return false;
        if (historyAccountFilter !== 'all' && tx.accountId !== historyAccountFilter) return false;
        if (!matchesDateRange(tx.date, historyDateFrom, historyDateTo)) return false;
        const q = historySearch.trim().toLowerCase();
        if (!q) return true;
        return (
          tx.receiptCode.toLowerCase().includes(q) ||
          (tx.clientName || '').toLowerCase().includes(q) ||
          (tx.clientCode || '').toLowerCase().includes(q) ||
          (tx.invoiceCode || '').toLowerCase().includes(q) ||
          (tx.senderName || '').toLowerCase().includes(q) ||
          (tx.notes || '').toLowerCase().includes(q) ||
          tx.accountName.toLowerCase().includes(q)
        );
      }),
      (tx) => tx.receiptCode
    );

    const pagedHistory = paginateList(filteredHistory, historyPageSize, historyPage);
    const hasHistoryFilters = Boolean(
      historyDateFrom ||
        historyDateTo ||
        historySearch.trim() ||
        historyAccountFilter !== 'all' ||
        historyCategoryFilter !== 'all' ||
        historyStatusFilter !== 'all'
    );

    if (reviewTargetTx) {
      const linked = bookings.find((b) => b.id === reviewTargetTx.bookingId);
      const totalBill = linked?.totalPrice || 0;
      const paidSoFar = linked?.dpPaid || 0;
      const remainingBill = Math.max(0, totalBill - paidSoFar);
      const txStatus = reviewTargetTx.verificationStatus || 'verified';
      const isPending = txStatus === 'pending';
      const isRejected = txStatus === 'rejected';
      const isBusy = verifyingTxId === reviewTargetTx.id;
      const parsedAmount = Math.max(0, parseInt(reviewAmount.replace(/[^\d]/g, ''), 10) || 0);

      return (
        <>
          <div className="space-y-4 max-w-5xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  setReviewTargetTx(null);
                  setReviewRejectMode(false);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#E6EBF1] hover:border-[#1677FF] text-xs font-medium text-[#595959] hover:text-[#1677FF] transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali ke Daftar Pembayaran</span>
              </button>

              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                  isPending
                    ? 'bg-[#FFFBE6] text-[#AD6800] border-[#FFE58F]'
                    : isRejected
                    ? 'bg-[#FFF1F0] text-[#CF1322] border-[#FFA39E]'
                    : 'bg-[#F6FFED] text-[#389E0D] border-[#B7EB8F]'
                }`}
              >
                {isPending ? (
                  <Clock className="w-3.5 h-3.5" />
                ) : isRejected ? (
                  <XCircle className="w-3.5 h-3.5" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                )}
                <span>
                  {isPending
                    ? 'Pending Verifikasi'
                    : isRejected
                    ? 'Ditolak'
                    : 'Terverifikasi'}
                </span>
              </span>
            </div>

            <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-[0_2px_8px_rgba(0,0,0,0.04)] overflow-hidden text-xs">
              <div className="px-5 py-4 border-b border-[#F0F0F0] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#1677FF] block">
                    {isPending ? 'Detail & Verifikasi Pembayaran' : 'Detail Bukti Pembayaran'}
                  </span>
                  <h3 className="text-base sm:text-lg font-bold text-[#262626] font-mono mt-0.5">
                    {reviewTargetTx.receiptCode}
                  </h3>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {linked && (
                    <button
                      type="button"
                      onClick={() => onOpenInvoice(linked)}
                      className="px-3 py-1.5 rounded-lg bg-[#FAFAFA] hover:bg-[#F0F0F0] border border-[#E6EBF1] text-[#595959] font-medium inline-flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print Faktur</span>
                    </button>
                  )}
                  {!isPending && linked && remainingBill > 0 && linked.status !== 'cancelled' && (
                    <button
                      type="button"
                      onClick={() => openReceiveModalForBooking(linked)}
                      className="px-3 py-1.5 rounded-lg bg-[#1677FF] hover:bg-[#0958D9] text-white font-medium inline-flex items-center gap-1.5"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>Catat Bayar Sisa</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="p-4 sm:p-5 space-y-4">
                {verifyError && (
                  <div className="p-3 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] text-[#A8071A] text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{verifyError}</span>
                  </div>
                )}

                {isRejected && reviewTargetTx.rejectionReason && (
                  <div className="p-3 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] text-[#A8071A] text-xs">
                    <strong>Alasan Ditolak:</strong> {reviewTargetTx.rejectionReason}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  {/* Left: Proof preview */}
                  <div className="md:col-span-5 space-y-3">
                    <div className="rounded-xl border border-[#E6EBF1] bg-[#FAFAFA] overflow-hidden">
                      <div className="px-3 py-2 border-b border-[#F0F0F0] flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#595959]">Foto Bukti Transfer</span>
                        {reviewTargetTx.receiptUrl && onViewReceipt && (
                          <button
                            type="button"
                            onClick={() => onViewReceipt(reviewTargetTx.receiptUrl!)}
                            className="text-[#1677FF] hover:underline font-medium inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Perbesar</span>
                          </button>
                        )}
                      </div>
                      {reviewTargetTx.receiptUrl ? (
                        <button
                          type="button"
                          onClick={() => onViewReceipt?.(reviewTargetTx.receiptUrl!)}
                          className="w-full block bg-white p-2"
                          title="Klik untuk memperbesar bukti transfer"
                        >
                          <img
                            src={reviewTargetTx.receiptUrl}
                            alt={`Bukti ${reviewTargetTx.receiptCode}`}
                            className="w-full max-h-72 object-contain rounded-lg mx-auto"
                          />
                        </button>
                      ) : (
                        <div className="p-8 text-center text-[#8C8C8C] text-[11px]">
                          Tidak ada lampiran gambar bukti transfer.
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border border-[#E6EBF1] bg-[#FAFAFA] p-3 space-y-1.5 text-[11px]">
                      <div className="flex justify-between gap-2">
                        <span className="text-[#8C8C8C]">Nama Pengirim</span>
                        <span className="font-semibold text-[#262626] text-right">
                          {reviewTargetTx.senderName || '-'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[#8C8C8C]">Tanggal Transaksi</span>
                        <span className="text-[#595959] tabular-nums text-right">
                          {formatIndonesianDate(reviewTargetTx.date)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[#8C8C8C]">Dikirim Pada</span>
                        <span className="text-[#595959] tabular-nums text-right">
                          {reviewTargetTx.createdAt
                            ? formatDateTimeInTz(reviewTargetTx.createdAt, profile)
                            : formatIndonesianDate(reviewTargetTx.date)}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-[#8C8C8C]">Sumber Input</span>
                        <span className="text-[#595959] text-right">
                          {reviewTargetTx.submittedBy === 'client' ? 'Client (Cek Pesanan)' : 'Admin Bisnis'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Right: SO -> IN -> BL info + editable/read-only fields */}
                  <div className="md:col-span-7 space-y-3.5">
                    {linked && (
                      <div className="rounded-xl border border-[#D6E4FF] bg-[#F0F7FF] p-3.5 space-y-2 text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#1677FF] uppercase tracking-wider text-[10px]">
                            Ringkasan Pesanan (SO → Invoice → BL)
                          </span>
                          <span className="px-2 py-0.5 rounded bg-white border border-[#91CAFF] text-[#0958D9] font-semibold capitalize">
                            {linked.status}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <div className="bg-white rounded-lg p-2 border border-[#E6F4FF]">
                            <span className="block text-[10px] text-[#8C8C8C]">Sales Order</span>
                            <span className="font-mono font-semibold text-[#262626] truncate block">
                              {linked.soCode || linked.bookingCode}
                            </span>
                          </div>
                          <div className="bg-white rounded-lg p-2 border border-[#E6F4FF]">
                            <span className="block text-[10px] text-[#8C8C8C]">Invoice</span>
                            <span className="font-mono font-semibold text-[#262626] truncate block">
                              {linked.inCode || reviewTargetTx.invoiceCode || '-'}
                            </span>
                          </div>
                          <div className="bg-white rounded-lg p-2 border border-[#E6F4FF]">
                            <span className="block text-[10px] text-[#8C8C8C]">Booking List</span>
                            <span className="font-mono font-semibold text-[#1677FF] truncate block">
                              {linked.blCode || 'Terbit saat Approve'}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-wrap justify-between gap-1 pt-1 border-t border-[#D6E4FF]">
                          <span className="text-[#595959]">
                            Client: <strong className="text-[#262626]">{linked.clientName}</strong>
                          </span>
                          <span className="text-[#595959] truncate max-w-[240px]">
                            {linked.serviceName}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] tabular-nums">
                          <div>
                            <span className="text-[#8C8C8C] block text-[10px]">Total Tagihan</span>
                            <strong className="text-[#262626]">{formatRupiah(totalBill)}</strong>
                          </div>
                          <div>
                            <span className="text-[#8C8C8C] block text-[10px]">Sudah Masuk</span>
                            <strong className="text-[#389E0D]">{formatRupiah(paidSoFar)}</strong>
                          </div>
                          <div>
                            <span className="text-[#8C8C8C] block text-[10px]">Sisa Tagihan</span>
                            <strong className="text-[#D48806]">{formatRupiah(remainingBill)}</strong>
                          </div>
                        </div>
                      </div>
                    )}

                    {isPending ? (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-semibold text-[#595959] mb-1">
                              Nominal Masuk (Rp) *
                            </label>
                            <input
                              type="number"
                              min={1}
                              value={reviewAmount}
                              onChange={(e) => setReviewAmount(e.target.value)}
                              className="w-full h-9 px-3 border border-[#E6EBF1] rounded-lg bg-[#FAFAFA] text-[#262626] font-semibold tabular-nums focus:outline-none focus:border-[#1677FF] focus:bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-[#595959] mb-1">
                              Tanggal Bayar
                            </label>
                            <input
                              type="date"
                              value={reviewDate}
                              onChange={(e) => setReviewDate(e.target.value)}
                              className="w-full h-9 px-3 border border-[#E6EBF1] rounded-lg bg-[#FAFAFA] text-[#262626] focus:outline-none focus:border-[#1677FF] focus:bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-[#595959] mb-1">
                              Akun Kas / Bank Tujuan
                            </label>
                            <select
                              value={reviewAccountId}
                              onChange={(e) => setReviewAccountId(e.target.value)}
                              className="w-full h-9 px-2.5 border border-[#E6EBF1] rounded-lg bg-[#FAFAFA] text-[#262626] focus:outline-none focus:border-[#1677FF] focus:bg-white"
                            >
                              {cashAccounts.map((acc) => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.name} {acc.accountNumber ? `(${acc.accountNumber})` : ''}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-[#595959] mb-1">
                              Metode Pembayaran
                            </label>
                            <select
                              value={reviewMethod}
                              onChange={(e) => setReviewMethod(e.target.value as 'Transfer Bank' | 'QRIS' | 'Tunai')}
                              className="w-full h-9 px-2.5 border border-[#E6EBF1] rounded-lg bg-[#FAFAFA] text-[#262626] focus:outline-none focus:border-[#1677FF] focus:bg-white"
                            >
                              <option value="Transfer Bank">Transfer Bank</option>
                              <option value="QRIS">QRIS</option>
                              <option value="Tunai">Tunai</option>
                            </select>
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-semibold text-[#595959] mb-1">
                              Kategori Pembayaran
                            </label>
                            <select
                              value={reviewCategory}
                              onChange={(e) => setReviewCategory(e.target.value as 'dp' | 'pelunasan')}
                              className="w-full h-9 px-2.5 border border-[#E6EBF1] rounded-lg bg-[#FAFAFA] text-[#262626] focus:outline-none focus:border-[#1677FF] focus:bg-white"
                            >
                              <option value="dp">DP / Cicilan Pembayaran</option>
                              <option value="pelunasan">Pelunasan</option>
                            </select>
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[11px] font-semibold text-[#595959] mb-1">
                              Catatan Transaksi
                            </label>
                            <textarea
                              rows={2}
                              value={reviewNotes}
                              onChange={(e) => setReviewNotes(e.target.value)}
                              placeholder="Catatan verifikasi atau referensi mutasi..."
                              className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg bg-[#FAFAFA] text-[#262626] focus:outline-none focus:border-[#1677FF] focus:bg-white"
                            />
                          </div>
                        </div>

                        {reviewRejectMode && (
                          <div className="p-3 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] space-y-2">
                            <label className="block text-[11px] font-semibold text-[#CF1322]">
                              Alasan Penolakan Bukti Transfer *
                            </label>
                            <textarea
                              rows={2}
                              autoFocus
                              value={reviewRejectReason}
                              onChange={(e) => setReviewRejectReason(e.target.value)}
                              placeholder="Contoh: Foto buram / nominal transfer tidak sesuai / dana belum masuk mutasi rekening."
                              className="w-full px-3 py-2 border border-[#FFA39E] rounded-lg bg-white text-[#262626] focus:outline-none focus:border-[#CF1322]"
                            />
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="grid grid-cols-2 gap-3 p-3.5 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
                        <div>
                          <span className="text-[10px] text-[#8C8C8C] block">Nominal</span>
                          <strong className="text-base text-[#262626] tabular-nums">
                            {formatRupiah(reviewTargetTx.amount)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-[#8C8C8C] block">Kategori</span>
                          <strong className="text-[#262626]">
                            {reviewTargetTx.category === 'pelunasan' ? 'Pelunasan' : 'DP / Cicilan'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-[#8C8C8C] block">Akun Kas / Bank</span>
                          <span className="font-medium text-[#262626]">
                            {reviewTargetTx.accountName}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-[#8C8C8C] block">Metode</span>
                          <span className="font-medium text-[#262626]">
                            {reviewTargetTx.method}
                          </span>
                        </div>
                        {reviewTargetTx.notes && (
                          <div className="col-span-2 pt-2 border-t border-[#F0F0F0]">
                            <span className="text-[10px] text-[#8C8C8C] block">Catatan</span>
                            <p className="text-[#262626]">{reviewTargetTx.notes}</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {isPending && (
                <div className="px-5 py-3.5 bg-[#FAFAFA] border-t border-[#F0F0F0] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setReviewTargetTx(null);
                      setReviewRejectMode(false);
                    }}
                    className="w-full sm:w-auto px-4 py-2 rounded-xl border border-[#D9D9D9] bg-white text-[#595959] hover:border-[#1677FF] hover:text-[#1677FF] font-semibold"
                  >
                    Batal
                  </button>
                  <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={async () => {
                        if (!reviewRejectMode) {
                          setReviewRejectMode(true);
                          return;
                        }
                        const reason =
                          reviewRejectReason.trim() ||
                          'Bukti transfer tidak sesuai atau belum terbaca.';
                        const ok = await confirm({
                          title: 'Tolak Bukti Pembayaran?',
                          description: `Bukti ${reviewTargetTx.receiptCode} akan ditolak dengan alasan "${reason}". Info penolakan dikirim ke WhatsApp client.`,
                          variant: 'danger',
                          confirmLabel: 'Ya, Tolak',
                          cancelLabel: 'Tidak',
                        });
                        if (!ok) return;
                        await handleVerifyAction(reviewTargetTx, 'reject', reason);
                      }}
                      className="w-full sm:w-auto px-4 py-2 rounded-xl bg-white hover:bg-[#FFF1F0] text-[#CF1322] border border-[#FFA39E] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>{reviewRejectMode ? 'Konfirmasi Tolak' : 'Tolak Bukti'}</span>
                    </button>
                    {!reviewRejectMode && (
                      <button
                        type="button"
                        disabled={isBusy || parsedAmount <= 0}
                        onClick={async () => {
                          const targetAccName =
                            cashAccounts.find((a) => a.id === reviewAccountId)?.name ||
                            reviewTargetTx.accountName;
                          const ok = await confirm({
                            title: 'Approve & Masukkan Kas?',
                            description: `Setujui ${reviewTargetTx.receiptCode} sebesar ${formatRupiah(parsedAmount)} ke "${targetAccName}"?${linked && !linked.blCode ? ' Kode Booking List (BL) otomatis terbit.' : ''} Konfirmasi dikirim ke Client & Owner.`,
                            variant: 'primary',
                            confirmLabel: 'Ya, Approve',
                            cancelLabel: 'Tidak',
                          });
                          if (!ok) return;
                          await handleVerifyAction(reviewTargetTx, 'verify', undefined, {
                            amount: parsedAmount,
                            accountId: reviewAccountId,
                            method: reviewMethod,
                            category: reviewCategory,
                            date: reviewDate,
                            notes: reviewNotes,
                          });
                        }}
                        className="w-full sm:w-auto px-4 py-2 rounded-xl bg-[#52C41A] hover:bg-[#389E0D] text-white font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{isBusy ? 'Memproses...' : 'Approve & Masukkan Kas'}</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
          {renderReceivePaymentModal()}
        </>
      );
    }

    return (
      <>
        <div className="space-y-4">
          <AdminFilterToolbar
            showDateRange
            dateLabel="Rentang Tgl Bayar"
            dateFrom={historyDateFrom}
            dateTo={historyDateTo}
            onDateFromChange={(v) => {
              setHistoryDateFrom(v);
              setHistoryPage(1);
            }}
            onDateToChange={(v) => {
              setHistoryDateTo(v);
              setHistoryPage(1);
            }}
            searchValue={historySearch}
            onSearchChange={(v) => {
              setHistorySearch(v);
              setHistoryPage(1);
            }}
            searchPlaceholder="Cari Kode Bukti (BY...), Nama Klien, Dokumen, atau Catatan..."
            filters={
              <>
                <select
                  value={historyAccountFilter}
                  onChange={(e) => {
                    setHistoryAccountFilter(e.target.value);
                    setHistoryPage(1);
                  }}
                  className={ADMIN_SELECT_CLS}
                  aria-label="Filter Akun Kas & Bank"
                >
                  <option value="all">Semua Akun Kas &amp; Bank</option>
                  {cashAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
                <select
                  value={historyStatusFilter}
                  onChange={(e) => {
                    setHistoryStatusFilter(e.target.value as 'all' | 'pending' | 'verified' | 'rejected');
                    setHistoryPage(1);
                  }}
                  className={ADMIN_SELECT_CLS}
                  aria-label="Filter Status Verifikasi"
                >
                  <option value="all">Semua Status ({incomingPayments.length})</option>
                  <option value="pending">Pending Verifikasi ({pendingIncoming.length})</option>
                  <option value="verified">Terverifikasi ({verifiedIncoming.length})</option>
                  <option value="rejected">Ditolak ({rejectedIncoming.length})</option>
                </select>
                <select
                  value={historyCategoryFilter}
                  onChange={(e) => {
                    setHistoryCategoryFilter(e.target.value as 'all' | 'dp' | 'pelunasan');
                    setHistoryPage(1);
                  }}
                  className={ADMIN_SELECT_CLS}
                  aria-label="Filter Jenis Pembayaran"
                >
                  <option value="all">Semua Jenis ({incomingPayments.length})</option>
                  <option value="dp">DP ({dpPaymentsCount})</option>
                  <option value="pelunasan">Pelunasan ({settlementPaymentsCount})</option>
                </select>
              </>
            }
            pageSize={historyPageSize}
            onPageSizeChange={(size) => {
              setHistoryPageSize(size);
              setHistoryPage(1);
            }}
            hasActiveFilters={hasHistoryFilters}
            onReset={() => {
              setHistoryDateFrom('');
              setHistoryDateTo('');
              setHistorySearch('');
              setHistoryAccountFilter('all');
              setHistoryCategoryFilter('all');
              setHistoryStatusFilter('all');
              setHistoryPage(1);
            }}
            actions={
              <>
                <button
                  type="button"
                  onClick={() => openReceiveModalForBooking()}
                  disabled={allUnpaidActiveBookings.length === 0}
                  className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] disabled:bg-[#D9D9D9] text-white rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>Terima Pembayaran</span>
                </button>
                {onSwitchToBills && (
                  <button
                    type="button"
                    onClick={onSwitchToBills}
                    className="h-9 px-3.5 bg-white hover:bg-[#FAFAFA] text-[#595959] hover:text-[#1677FF] border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums"
                  >
                    <span>List Tagihan ({outstandingBookings.length})</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </>
            }
          />

          {pendingIncoming.length > 0 && (
            <div className="p-3.5 bg-[#FFFBE6] border border-[#FFE58F] rounded-xl text-[#AD6800] text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#D48806] shrink-0" />
                <span>
                  Terdapat <strong>{pendingIncoming.length} bukti pembayaran baru</strong> menunggu verifikasi sebelum dihitung sebagai kas masuk.
                </span>
              </div>
              {historyStatusFilter !== 'pending' && (
                <button
                  type="button"
                  onClick={() => {
                    setHistoryStatusFilter('pending');
                    setHistoryPage(1);
                  }}
                  className="px-3 py-1.5 bg-[#FAAD14] hover:bg-[#D48806] text-white rounded-lg text-[11px] font-semibold whitespace-nowrap self-start sm:self-auto transition-colors"
                >
                  Tampilkan Pending ({pendingIncoming.length})
                </button>
              )}
            </div>
          )}

          {verifyError && (
            <div className="p-3.5 bg-[#FFF1F0] border border-[#FFA39E] rounded-xl text-[#CF1322] text-xs flex items-center justify-between gap-2">
              <span>{verifyError}</span>
              <button
                type="button"
                onClick={() => setVerifyError('')}
                className="font-semibold hover:underline"
              >
                Tutup
              </button>
            </div>
          )}

          {receiveNotice && (
            <div className="p-3.5 bg-[#F6FFED] border border-[#B7EB8F] rounded-xl text-[#389E0D] text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#389E0D] shrink-0" />
              <span>{receiveNotice}</span>
            </div>
          )}

          {canSuperAdminReset && selectedTxIds.length > 0 && (
            <div className="p-3 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="text-[#CF1322] font-medium">
                <strong>{selectedTxIds.length}</strong> transaksi pembayaran dipilih (DP/lunas
                pesanan akan dihitung ulang otomatis).
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedTxIds([])}
                  className="h-8 px-3 rounded-lg border border-[#FFA39E] bg-white hover:bg-[#FFF1F0] text-[#CF1322] font-medium transition-colors"
                >
                  Batal Pilih
                </button>
                <button
                  type="button"
                  onClick={() => setResetModalOpen(true)}
                  className="h-8 px-3 rounded-lg bg-[#CF1322] hover:bg-[#A8071A] text-white font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Pilihan ({selectedTxIds.length}) · Super Admin</span>
                </button>
              </div>
            </div>
          )}

          {/* Incoming Payment History Ledger - Standardized Clean Columns */}
          <div className="bg-white rounded-xl border border-[#E6EBF1] overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.04)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] text-[#262626]">
                <thead className="bg-[#FAFAFA] border-b border-[#F0F0F0] text-[#8C8C8C] font-semibold uppercase tracking-wider text-[11px]">
                  <tr>
                    {canSuperAdminReset && (
                      <th className="p-3.5 w-10 text-center">
                        <input
                          type="checkbox"
                          aria-label="Pilih semua riwayat pembayaran di halaman ini"
                          checked={
                            pagedHistory.pagedItems.length > 0 &&
                            pagedHistory.pagedItems.every((item) => selectedTxIds.includes(item.id))
                          }
                          onChange={(e) => {
                            const pageIds = pagedHistory.pagedItems.map((item) => item.id);
                            if (e.target.checked) {
                              setSelectedTxIds((prev) => Array.from(new Set([...prev, ...pageIds])));
                            } else {
                              setSelectedTxIds((prev) => prev.filter((id) => !pageIds.includes(id)));
                            }
                          }}
                          className="w-4 h-4 rounded border-slate-300 text-[#CF1322] focus:ring-[#CF1322] cursor-pointer"
                        />
                      </th>
                    )}
                    <th className="p-3.5 w-10">No</th>
                    <th className="p-3.5">Kode Client</th>
                    <th className="p-3.5">Kode BY</th>
                    <th className="p-3.5">Tanggal</th>
                    <th className="p-3.5">Nama Client</th>
                    <th className="p-3.5 text-right">Nominal</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {pagedHistory.pagedItems.map((tx, idx) => {
                    const rowNo = (pagedHistory.startIdx || 1) + idx;
                    const txStatus = tx.verificationStatus || 'verified';
                    const isPending = txStatus === 'pending';
                    const isRejected = txStatus === 'rejected';
                    const isBusy = verifyingTxId === tx.id;
                    const isRowSelected = selectedTxIds.includes(tx.id);

                    return (
                      <tr
                        key={tx.id}
                        className={`transition-colors ${
                          isRowSelected
                            ? 'bg-[#FFF1F0]/45 hover:bg-[#FFF1F0]/70'
                            : isPending
                            ? 'bg-[#FFFBE6]/35 hover:bg-[#FFFBE6]/60'
                            : 'hover:bg-[#FAFAFA]'
                        }`}
                      >
                        {canSuperAdminReset && (
                          <td className="p-3.5 w-10 text-center">
                            <input
                              type="checkbox"
                              aria-label={`Pilih ${tx.receiptCode}`}
                              checked={isRowSelected}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedTxIds((prev) =>
                                    prev.includes(tx.id) ? prev : [...prev, tx.id]
                                  );
                                } else {
                                  setSelectedTxIds((prev) => prev.filter((id) => id !== tx.id));
                                }
                              }}
                              className="w-4 h-4 rounded border-slate-300 text-[#CF1322] focus:ring-[#CF1322] cursor-pointer"
                            />
                          </td>
                        )}
                        <td className="p-3.5 tabular-nums text-[#8C8C8C]">{rowNo}</td>
                        <td className="p-3.5 font-mono font-medium text-slate-800 whitespace-nowrap">
                          {tx.clientCode || '-'}
                        </td>
                        <td className="p-3.5 font-mono font-semibold text-[#262626] whitespace-nowrap">
                          {tx.receiptCode}
                        </td>
                        <td className="p-3.5 tabular-nums whitespace-nowrap">
                          {formatIndonesianDate(tx.date)}
                        </td>
                        <td className="p-3.5 font-semibold text-[#262626]">
                          {tx.clientName || tx.notes || '-'}
                        </td>
                        <td
                          className={`p-3.5 text-right font-semibold tabular-nums whitespace-nowrap ${
                            isRejected
                              ? 'text-[#8C8C8C] line-through'
                              : isPending
                              ? 'text-[#D48806]'
                              : 'text-[#389E0D]'
                          }`}
                        >
                          {formatRupiah(tx.amount)}
                        </td>
                        <td className="p-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${
                              isPending
                                ? 'bg-[#FFFBE6] text-[#AD6800] border-[#FFE58F]'
                                : isRejected
                                ? 'bg-[#FFF1F0] text-[#CF1322] border-[#FFA39E]'
                                : 'bg-[#F6FFED] text-[#389E0D] border-[#B7EB8F]'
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
                              ? 'Pending'
                              : isRejected
                              ? 'Ditolak'
                              : 'Terverifikasi'}
                          </span>
                        </td>
                        <td className="p-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openReviewModal(tx)}
                              className="p-1.5 text-[#595959] bg-[#F5F5F5] hover:bg-[#E6EBF1] border border-[#E6EBF1] rounded-lg transition-colors"
                              title="Detail Pembayaran"
                              aria-label={`Detail ${tx.receiptCode}`}
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            {isPending && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openReviewModal(tx)}
                                className="p-1.5 text-[#1677FF] bg-[#E6F4FF] hover:bg-[#BAE0FF] border border-[#91CAFF] rounded-lg transition-colors disabled:opacity-50"
                                title="Edit & Verifikasi Pembayaran"
                                aria-label={`Edit dan verifikasi ${tx.receiptCode}`}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredHistory.length === 0 && (
                    <tr>
                      <td colSpan={canSuperAdminReset ? 9 : 8} className="p-10 text-center text-[#8C8C8C]">
                        <p>
                          {incomingPayments.length === 0
                            ? 'Belum ada riwayat penerimaan pembayaran.'
                            : 'Tidak ada riwayat pembayaran yang sesuai dengan filter.'}
                        </p>
                        {incomingPayments.length === 0 && allUnpaidActiveBookings.length > 0 && (
                          <button
                            type="button"
                            onClick={() => openReceiveModalForBooking()}
                            className="mt-3 px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Catat Pembayaran Pertama</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <AdminPaginationFooter
              totalItems={filteredHistory.length}
              startIdx={pagedHistory.startIdx}
              endIdx={pagedHistory.endIdx}
              currentPage={pagedHistory.currentPage}
              totalPages={pagedHistory.totalPages}
              onPageChange={setHistoryPage}
            />
          </div>
        </div>
        {renderReceivePaymentModal()}
        {rejectTargetTx && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
            <div className="bg-white rounded-xl max-w-md w-full border border-[#E6EBF1] shadow-2xl overflow-hidden text-xs">
              <div className="px-5 py-4 border-b border-[#F0F0F0] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-[#FFF1F0] text-[#CF1322] flex items-center justify-center shrink-0">
                    <XCircle className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-sans text-sm font-semibold text-[#262626]">
                      Tolak Bukti Pembayaran
                    </h4>
                    <p className="text-[11px] text-[#8C8C8C] font-mono">
                      {rejectTargetTx.receiptCode} · {formatRupiah(rejectTargetTx.amount)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRejectTargetTx(null);
                    setRejectionReasonInput('');
                  }}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5]"
                  aria-label="Tutup modal tolak bukti"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleVerifyAction(
                    rejectTargetTx,
                    'reject',
                    rejectionReasonInput.trim() || 'Bukti pembayaran tidak valid atau nominal tidak sesuai.'
                  );
                }}
                className="p-5 space-y-4"
              >
                <p className="text-[12px] text-[#595959] leading-relaxed">
                  Bukti transfer dari{' '}
                  <strong className="text-[#262626]">{rejectTargetTx.clientName || 'Klien'}</strong>{' '}
                  tidak akan dimasukkan ke saldo Kas/Bank maupun mengurangi sisa tagihan.
                  Alasan penolakan akan ditampilkan ke klien pada tab <strong>Pembayaran</strong>.
                </p>
                <div>
                  <label className="block font-semibold text-[#595959] mb-1.5">
                    Alasan Penolakan *
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={rejectionReasonInput}
                    onChange={(e) => setRejectionReasonInput(e.target.value)}
                    placeholder="Contoh: Foto buram / nominal transfer tidak sesuai / dana belum masuk mutasi rekening."
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg bg-[#FAFAFA] text-[#262626] focus:outline-none focus:border-[#CF1322] focus:bg-white transition-colors"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F0F0F0]">
                  <button
                    type="button"
                    onClick={() => {
                      setRejectTargetTx(null);
                      setRejectionReasonInput('');
                    }}
                    className="px-3.5 py-2 rounded-lg border border-[#E6EBF1] text-[#595959] hover:bg-[#FAFAFA] font-medium"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={verifyingTxId === rejectTargetTx.id}
                    className="px-4 py-2 rounded-lg bg-[#CF1322] hover:bg-[#A8071A] disabled:opacity-50 text-white font-semibold inline-flex items-center gap-1.5"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>
                      {verifyingTxId === rejectTargetTx.id ? 'Memproses...' : 'Konfirmasi Tolak'}
                    </span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        {superAdminResetModalNode}
      </>
    );
  }

  // =========================================================================
  // MODE 2: KAS / BANK
  // =========================================================================
  if (mode === 'cashbank') {
    const filteredLedger = sortByNewestDateThenCode(
      paymentTransactions.filter((t) => {
        if (!isTxVerified(t)) return false;
        if (cashAccountFilter !== 'all' && t.accountId !== cashAccountFilter) return false;
        if (cashDirectionFilter !== 'all' && t.direction !== cashDirectionFilter) return false;
        if (!matchesDateRange(t.date, cashDateFrom, cashDateTo)) return false;
        const q = cashSearch.trim().toLowerCase();
        if (!q) return true;
        return (
          t.receiptCode.toLowerCase().includes(q) ||
          t.accountName.toLowerCase().includes(q) ||
          (t.clientName || '').toLowerCase().includes(q) ||
          (t.invoiceCode || '').toLowerCase().includes(q) ||
          (t.notes || '').toLowerCase().includes(q)
        );
      }),
      (t) => t.receiptCode
    );

    const pagedLedger = paginateList(filteredLedger, cashPageSize, cashPage);
    const hasCashFilters = Boolean(
      cashDateFrom ||
        cashDateTo ||
        cashSearch.trim() ||
        cashAccountFilter !== 'all' ||
        cashDirectionFilter !== 'all'
    );

    return (
      <div className="space-y-4">
        <AdminFilterToolbar
          showDateRange
          dateLabel="Rentang Tgl Mutasi"
          dateFrom={cashDateFrom}
          dateTo={cashDateTo}
          onDateFromChange={(v) => {
            setCashDateFrom(v);
            setCashPage(1);
          }}
          onDateToChange={(v) => {
            setCashDateTo(v);
            setCashPage(1);
          }}
          searchValue={cashSearch}
          onSearchChange={(v) => {
            setCashSearch(v);
            setCashPage(1);
          }}
          searchPlaceholder="Cari kode mutasi, akun, keterangan, atau nama klien..."
          filters={
            <>
              <select
                value={cashAccountFilter}
                onChange={(e) => {
                  setCashAccountFilter(e.target.value);
                  setCashPage(1);
                }}
                className={ADMIN_SELECT_CLS}
                aria-label="Filter Akun Kas & Bank"
              >
                <option value="all">Semua Akun Kas &amp; Bank</option>
                {cashAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>
              <select
                value={cashDirectionFilter}
                onChange={(e) => {
                  setCashDirectionFilter(e.target.value as 'all' | 'in' | 'out');
                  setCashPage(1);
                }}
                className={ADMIN_SELECT_CLS}
                aria-label="Filter Arah Mutasi"
              >
                <option value="all">Semua Mutasi</option>
                <option value="in">Kas Masuk</option>
                <option value="out">Kas Keluar</option>
              </select>
            </>
          }
          pageSize={cashPageSize}
          onPageSizeChange={(size) => {
            setCashPageSize(size);
            setCashPage(1);
          }}
          hasActiveFilters={hasCashFilters}
          onReset={() => {
            setCashDateFrom('');
            setCashDateTo('');
            setCashSearch('');
            setCashAccountFilter('all');
            setCashDirectionFilter('all');
            setCashPage(1);
          }}
          actions={
            <>
              <button
                type="button"
                onClick={() => {
                  setMutAccountId(cashAccounts[0]?.id || '');
                  setMutDate(getTodayDateString(profile));
                  setMutationModalOpen(true);
                }}
                className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs"
              >
                <Plus className="w-4 h-4" />
                <span>Catat Mutasi Kas/Bank</span>
              </button>
              <button
                type="button"
                onClick={() => setAccountModalOpen(true)}
                className="h-9 px-3.5 bg-white hover:bg-[#FAFAFA] text-[#595959] hover:text-[#1677FF] border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Akun Kas/Bank</span>
              </button>
            </>
          }
        />

        {/* Account Balance Cards */}
        {(() => {
          const totalAllIn = accountStats.reduce((sum, a) => sum + (Number(a.totalIn) || 0), 0);
          const totalAllOut = accountStats.reduce((sum, a) => sum + (Number(a.totalOut) || 0), 0);

          return (
            <div className="flex flex-col gap-3 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-3.5 sm:items-stretch">
              {/* Total Balance Summary Card (pinned full-width on mobile, slot 1 in grid on tablet/desktop) */}
              <div className="sm:h-full flex flex-col rounded-xl border border-[#BFDBFE] bg-gradient-to-br from-[#F0F7FF] via-[#F8FBFF] to-white p-3.5 sm:p-4 shadow-[0_1px_2px_rgba(22,119,255,0.06)]">
                <div className="flex items-start justify-between gap-2.5 min-h-[34px] sm:min-h-[36px]">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-[#1677FF] text-white flex items-center justify-center shrink-0 shadow-[0_2px_6px_rgba(22,119,255,0.22)]">
                      <Wallet className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-[13px] font-semibold text-[#0F172A] truncate leading-tight">
                        Total Saldo Gabungan
                      </h4>
                      <span className="text-[11px] text-[#475569] block truncate leading-tight mt-0.5 tabular-nums">
                        {accountStats.length} akun aktif
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-3 sm:mt-4 mb-3 sm:mb-3.5 flex-1">
                  <p className="financial-amount text-[22px] font-bold text-[#0F172A] tracking-[-0.02em] leading-none tabular-nums">
                    {formatRupiah(totalCashBankBalance)}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3 py-2 sm:py-2.5 border-t border-[#DCEBFF]">
                  <div className="min-w-0">
                    <span className="block text-[10.5px] font-medium text-[#64748B] leading-tight">
                      Total Masuk
                    </span>
                    <span
                      className={`mt-0.5 block text-[12px] font-semibold tabular-nums truncate ${
                        totalAllIn > 0 ? 'text-[#15803D]' : 'text-[#94A3B8]'
                      }`}
                    >
                      {totalAllIn > 0 ? `+${formatRupiah(totalAllIn)}` : formatRupiah(0)}
                    </span>
                  </div>
                  <div className="min-w-0 border-l border-[#DCEBFF] pl-3">
                    <span className="block text-[10.5px] font-medium text-[#64748B] leading-tight">
                      Total Keluar
                    </span>
                    <span
                      className={`mt-0.5 block text-[12px] font-semibold tabular-nums truncate ${
                        totalAllOut > 0 ? 'text-[#B91C1C]' : 'text-[#94A3B8]'
                      }`}
                    >
                      {totalAllOut > 0 ? `-${formatRupiah(totalAllOut)}` : formatRupiah(0)}
                    </span>
                  </div>
                </div>

                <div className="pt-2 sm:pt-2.5 border-t border-[#DCEBFF] min-h-[30px] sm:min-h-[34px] flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-medium text-[#475569] truncate">
                    Akumulasi kas, bank &amp; QRIS
                  </span>
                  {accountStats.length > 1 && (
                    <span className="sm:hidden text-[10.5px] font-medium text-[#1677FF] whitespace-nowrap shrink-0">
                      Geser akun →
                    </span>
                  )}
                </div>
              </div>

              {/* Individual Account Cards (horizontal snap strip on mobile, dissolved into grid via sm:contents) */}
              <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory -mx-4 px-4 pb-1 scroll-px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden after:content-[''] after:w-px after:shrink-0 sm:contents sm:after:hidden">
                {accountStats.map((acc) => {
                  const isInCheckout = acc.showInCheckout !== false;
                  const canToggleCheckout = acc.type === 'bank' || acc.type === 'qris';
                  const hasIn = (Number(acc.totalIn) || 0) > 0;
                  const hasOut = (Number(acc.totalOut) || 0) > 0;

                  return (
                    <div
                      key={acc.id}
                      className="w-[78vw] max-w-[285px] shrink-0 snap-start self-stretch sm:w-auto sm:max-w-none sm:shrink sm:h-full flex flex-col bg-white p-3.5 sm:p-4 rounded-xl border border-[#E6EBF1] hover:border-[#CBD5E1] shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2 min-h-[34px] sm:min-h-[36px]">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                              acc.type === 'qris'
                                ? 'bg-[#F0F7FF] border-[#D6E8FF] text-[#1677FF]'
                                : 'bg-[#F8FAFC] border-[#E6EBF1] text-[#334155]'
                            }`}
                          >
                            {acc.type === 'cash' ? (
                              <Wallet className="w-4 h-4" />
                            ) : acc.type === 'qris' ? (
                              <QrCode className="w-4 h-4" />
                            ) : (
                              <Landmark className="w-4 h-4" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <h4 className="text-[13px] font-semibold text-[#0F172A] truncate leading-tight">
                              {acc.name}
                            </h4>
                            <span className="text-[11px] text-[#64748B] font-mono block truncate leading-tight mt-0.5">
                              {acc.accountNumber ||
                                (acc.type === 'cash'
                                  ? 'Kas Tunai'
                                  : acc.type === 'qris'
                                  ? 'QRIS'
                                  : 'Rekening')}
                            </span>
                          </div>
                        </div>
                        {acc.txCount === 0 && cashAccounts.length > 1 && (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await confirm({
                                title: `Hapus Akun "${acc.name}"?`,
                                description: 'Akun kas/bank/QRIS ini akan dihapus permanen dari daftar.',
                                confirmLabel: 'Ya, Hapus',
                                cancelLabel: 'Tidak',
                                variant: 'danger',
                              });
                              if (!ok) return;
                              onDeleteCashAccount(acc.id);
                            }}
                            className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center text-[#94A3B8] hover:text-[#DC2626] hover:bg-[#FEF2F2] rounded-md transition-colors shrink-0 -mr-1 -mt-0.5"
                            title="Hapus akun"
                            aria-label={`Hapus akun ${acc.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="mt-3 sm:mt-4 mb-3 sm:mb-3.5 flex-1">
                        <p className="financial-amount text-[22px] font-bold text-[#0F172A] tracking-[-0.02em] leading-none tabular-nums">
                          {formatRupiah(acc.currentBalance)}
                        </p>

                        {acc.type === 'qris' && (
                          <div className="mt-3 p-2 rounded-lg bg-[#F8FAFC] border border-[#E6EBF1] flex items-center gap-2.5">
                            {acc.qrisImageUrl ? (
                              <img
                                src={acc.qrisImageUrl}
                                alt={`QRIS ${acc.name}`}
                                className="w-11 h-11 rounded border border-[#E6EBF1] bg-white object-contain shrink-0"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded border border-dashed border-[#CBD5E1] bg-white flex items-center justify-center text-[#94A3B8] shrink-0">
                                <QrCode className="w-4 h-4" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <span className="block text-[10.5px] text-[#475569] truncate">
                                {acc.qrisImageUrl ? 'Gambar QRIS siap dipakai' : 'Belum ada gambar QRIS'}
                              </span>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <label
                                  className={`px-2 py-0.5 rounded-md border text-[10.5px] font-medium inline-flex items-center gap-1 transition-colors ${
                                    onUpdateCashAccount
                                      ? 'bg-white border-[#91CAFF] text-[#1677FF] hover:bg-[#E6F4FF] cursor-pointer'
                                      : 'bg-[#F5F5F5] border-[#E6EBF1] text-[#8C8C8C] cursor-not-allowed'
                                  }`}
                                >
                                  <Upload className="w-3 h-3" />
                                  <span>
                                    {uploadingQrisAccountId === acc.id
                                      ? 'Mengunggah...'
                                      : acc.qrisImageUrl
                                      ? 'Ganti QRIS'
                                      : 'Upload QRIS'}
                                  </span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    disabled={!onUpdateCashAccount || uploadingQrisAccountId === acc.id}
                                    onChange={(e) => handleCardQrisFileChange(acc, e)}
                                    className="hidden"
                                  />
                                </label>
                                {acc.qrisImageUrl && onUpdateCashAccount && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdateCashAccount({
                                        id: acc.id,
                                        name: acc.name,
                                        type: acc.type,
                                        accountNumber: acc.accountNumber,
                                        accountHolder: acc.accountHolder,
                                        openingBalance: acc.openingBalance,
                                        isActive: acc.isActive,
                                        showInCheckout: acc.showInCheckout,
                                        qrisImageUrl: undefined,
                                      })
                                    }
                                    className="px-2 py-0.5 rounded-md text-[10.5px] text-[#DC2626] hover:bg-[#FEF2F2] transition-colors"
                                  >
                                    Hapus
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-3 py-2 sm:py-2.5 border-t border-[#F1F5F9]">
                        <div className="min-w-0">
                          <span className="block text-[10.5px] font-medium text-[#94A3B8] leading-tight">
                            Masuk
                          </span>
                          <span
                            className={`mt-0.5 block text-[12px] font-semibold tabular-nums truncate ${
                              hasIn ? 'text-[#15803D]' : 'text-[#94A3B8]'
                            }`}
                          >
                            {hasIn ? `+${formatRupiah(acc.totalIn)}` : formatRupiah(0)}
                          </span>
                        </div>
                        <div className="min-w-0 border-l border-[#F1F5F9] pl-3">
                          <span className="block text-[10.5px] font-medium text-[#94A3B8] leading-tight">
                            Keluar
                          </span>
                          <span
                            className={`mt-0.5 block text-[12px] font-semibold tabular-nums truncate ${
                              hasOut ? 'text-[#B91C1C]' : 'text-[#94A3B8]'
                            }`}
                          >
                            {hasOut ? `-${formatRupiah(acc.totalOut)}` : formatRupiah(0)}
                          </span>
                        </div>
                      </div>

                      <div className="pt-2 sm:pt-2.5 border-t border-[#F1F5F9] min-h-[34px] flex items-center">
                        {canToggleCheckout ? (
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isInCheckout}
                            aria-label={`Tampilkan ${acc.name} di halaman checkout`}
                            disabled={!onUpdateCashAccount}
                            onClick={() => {
                              if (!onUpdateCashAccount) return;
                              onUpdateCashAccount({
                                id: acc.id,
                                name: acc.name,
                                type: acc.type,
                                accountNumber: acc.accountNumber,
                                accountHolder: acc.accountHolder,
                                openingBalance: acc.openingBalance,
                                isActive: acc.isActive,
                                showInCheckout: !isInCheckout,
                                qrisImageUrl: acc.qrisImageUrl,
                              });
                            }}
                            className={`w-full min-h-[28px] flex items-center justify-between gap-2 rounded-md text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1677FF]/40 focus-visible:ring-offset-1 ${
                              !onUpdateCashAccount
                                ? 'opacity-50 cursor-not-allowed'
                                : 'cursor-pointer group'
                            }`}
                          >
                            <span className="text-[11.5px] font-medium text-[#475569] group-hover:text-[#0F172A] transition-colors truncate">
                              Tampil di checkout
                            </span>
                            <span
                              aria-hidden="true"
                              className={`relative inline-flex h-[20px] w-[36px] sm:h-[18px] sm:w-[32px] shrink-0 items-center rounded-full transition-colors ${
                                isInCheckout ? 'bg-[#1677FF]' : 'bg-[#CBD5E1]'
                              }`}
                            >
                              <span
                                className={`inline-block h-4 w-4 sm:h-3.5 sm:w-3.5 transform rounded-full bg-white shadow-[0_1px_2px_rgba(15,23,42,0.2)] transition-transform ${
                                  isInCheckout
                                    ? 'translate-x-[18px] sm:translate-x-[16px]'
                                    : 'translate-x-[2px]'
                                }`}
                              />
                            </span>
                          </button>
                        ) : (
                          <span className="text-[11.5px] text-[#94A3B8] truncate min-h-[28px] flex items-center">
                            Internal · Tidak di checkout
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
        {qrisUploadError && (
          <div className="p-2.5 rounded-lg bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] text-xs">
            {qrisUploadError}
          </div>
        )}

        {canSuperAdminReset && selectedTxIds.length > 0 && (
          <div className="p-3 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="text-[#CF1322] font-medium">
              <strong>{selectedTxIds.length}</strong> mutasi kas/bank dipilih untuk reset (saldo
              rekening &amp; referensi terkait dihitung ulang otomatis).
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedTxIds([])}
                className="h-8 px-3 rounded-lg border border-[#FFA39E] bg-white hover:bg-[#FFF1F0] text-[#CF1322] font-medium transition-colors"
              >
                Batal Pilih
              </button>
              <button
                type="button"
                onClick={() => setResetModalOpen(true)}
                className="h-8 px-3 rounded-lg bg-[#CF1322] hover:bg-[#A8071A] text-white font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Pilihan ({selectedTxIds.length}) · Super Admin</span>
              </button>
            </div>
          </div>
        )}

        {/* Ledger Table */}
        <div className="bg-white rounded-xl border border-[#E6EBF1] overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] text-slate-800">
              <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  {canSuperAdminReset && (
                    <th className="p-3.5 w-10 text-center">
                      <input
                        type="checkbox"
                        aria-label="Pilih semua mutasi di halaman ini"
                        checked={
                          pagedLedger.pagedItems.length > 0 &&
                          pagedLedger.pagedItems.every((item) => selectedTxIds.includes(item.id))
                        }
                        onChange={(e) => {
                          const pageIds = pagedLedger.pagedItems.map((item) => item.id);
                          if (e.target.checked) {
                            setSelectedTxIds((prev) => Array.from(new Set([...prev, ...pageIds])));
                          } else {
                            setSelectedTxIds((prev) => prev.filter((id) => !pageIds.includes(id)));
                          }
                        }}
                        className="w-4 h-4 rounded border-slate-300 text-[#CF1322] focus:ring-[#CF1322] cursor-pointer"
                      />
                    </th>
                  )}
                  <th className="p-3.5 w-10">No</th>
                  <th className="p-3.5">Kode Mutasi</th>
                  <th className="p-3.5">Tanggal</th>
                  <th className="p-3.5">Akun Kas / Bank</th>
                  <th className="p-3.5">Keterangan / Klien</th>
                  <th className="p-3.5 text-right">Masuk</th>
                  <th className="p-3.5 text-right">Keluar</th>
                  <th className="p-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F0]">
                {pagedLedger.pagedItems.map((tx, idx) => {
                  const isRowSelected = selectedTxIds.includes(tx.id);
                  return (
                  <tr key={tx.id} className={isRowSelected ? 'bg-[#FFF1F0]/45 hover:bg-[#FFF1F0]/70' : 'hover:bg-[#FAFAFA]'}>
                    {canSuperAdminReset && (
                      <td className="p-3.5 w-10 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Pilih ${tx.receiptCode}`}
                          checked={isRowSelected}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedTxIds((prev) =>
                                prev.includes(tx.id) ? prev : [...prev, tx.id]
                              );
                            } else {
                              setSelectedTxIds((prev) => prev.filter((id) => id !== tx.id));
                            }
                          }}
                          className="w-4 h-4 rounded border-slate-300 text-[#CF1322] focus:ring-[#CF1322] cursor-pointer"
                        />
                      </td>
                    )}
                    <td className="p-3.5 tabular-nums text-[#8C8C8C]">{(pagedLedger.startIdx || 1) + idx}</td>
                    <td className="p-3.5 font-mono font-semibold text-[#262626]">{tx.receiptCode}</td>
                    <td className="p-3.5 tabular-nums">{formatIndonesianDate(tx.date)}</td>
                    <td className="p-3.5 font-medium text-slate-800">{tx.accountName}</td>
                    <td className="p-3.5">
                      <span className="font-semibold text-[#262626] block">
                        {tx.clientName ? `${tx.clientName} (${tx.invoiceCode || tx.clientCode || '-'})` : tx.notes}
                      </span>
                      {tx.category === 'refund' && (
                        <span className="inline-flex items-center mt-0.5 px-1.5 py-0.5 rounded bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] text-[10px] font-semibold mr-1.5">
                          Refund Pembatalan
                        </span>
                      )}
                      {tx.id.startsWith('tx_exp_rev_') ? (
                        <span className="inline-flex items-center mt-0.5 px-1.5 py-0.5 rounded bg-[#FFFBE6] border border-[#FFE58F] text-[#AD6800] text-[10px] font-semibold mr-1.5">
                          Reversal Expense
                        </span>
                      ) : tx.id.startsWith('tx_exp_') ? (
                        <span className="inline-flex items-center mt-0.5 px-1.5 py-0.5 rounded bg-[#E6F4FF] border border-[#91CAFF] text-[#0958D9] text-[10px] font-semibold mr-1.5">
                          Claim Expense
                        </span>
                      ) : null}
                      {tx.clientName && tx.notes && (
                        <span className="text-[11px] text-[#8C8C8C]">{tx.notes}</span>
                      )}
                    </td>
                    <td className="p-3.5 text-right font-semibold text-[#389E0D] tabular-nums whitespace-nowrap">
                      {tx.direction === 'in' ? formatRupiah(tx.amount) : '-'}
                    </td>
                    <td className="p-3.5 text-right font-semibold text-[#CF1322] tabular-nums whitespace-nowrap">
                      {tx.direction === 'out' ? formatRupiah(tx.amount) : '-'}
                    </td>
                    <td className="p-3.5 text-right">
                      {tx.id.startsWith('tx_exp_rev_') ? (
                        <span
                          className="text-[10px] text-[#AD6800] font-mono"
                          title="Mutasi balik otomatis (Reversal) dari penghapusan Claim Expense"
                        >
                          Reversal
                        </span>
                      ) : tx.id.startsWith('tx_exp_') ? (
                        <span
                          className="text-[10px] text-[#8C8C8C] font-mono"
                          title="Dikelola otomatis dari menu Pengeluaran (Claim Expense)"
                        >
                          Expense
                        </span>
                      ) : !tx.bookingId ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await confirm({
                              title: 'Hapus Catatan Mutasi Ini?',
                              description: `Mutasi ${tx.receiptCode || ''} sebesar ${formatRupiah(tx.amount)} akan dihapus dan saldo akan dihitung ulang.`,
                              confirmLabel: 'Ya, Hapus',
                              cancelLabel: 'Tidak',
                              variant: 'danger',
                            });
                            if (!ok) return;
                            onDeletePaymentTransaction(tx.id);
                          }}
                          className="p-1.5 text-[#8C8C8C] hover:text-[#CF1322] rounded-lg hover:bg-[#FFF1F0] transition-colors"
                          title="Hapus catatan mutasi"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <span className="text-[10px] text-[#8C8C8C] font-mono">
                          {tx.category === 'refund' ? 'Refund' : 'Invoice'}
                        </span>
                      )}
                    </td>
                  </tr>
                  );
                })}
                {filteredLedger.length === 0 && (
                  <tr>
                    <td colSpan={canSuperAdminReset ? 9 : 8} className="p-8 text-center text-[#8C8C8C]">
                      Belum ada transaksi mutasi pada filter ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <AdminPaginationFooter
            totalItems={filteredLedger.length}
            startIdx={pagedLedger.startIdx}
            endIdx={pagedLedger.endIdx}
            currentPage={pagedLedger.currentPage}
            totalPages={pagedLedger.totalPages}
            onPageChange={setCashPage}
          />
        </div>

        {/* Add Account Modal */}
        {accountModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto">
            <div className="bg-white rounded-xl max-w-md w-full border border-[#E6EBF1] shadow-2xl overflow-hidden text-xs my-auto">
              <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3">
                <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">Tambah Akun Kas / Bank</h4>
                <button
                  type="button"
                  onClick={() => setAccountModalOpen(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
                  aria-label="Tutup modal akun"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCreateAccount} className="p-6 space-y-3">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Nama Akun *</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Bank BRI / Kas Operasional"
                    value={newAccName}
                    onChange={(e) => setNewAccName(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">Tipe *</label>
                    <select
                      value={newAccType}
                      onChange={(e) =>
                        setNewAccType(e.target.value as 'cash' | 'bank' | 'qris')
                      }
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none"
                    >
                      <option value="bank">Rekening Bank</option>
                      <option value="qris">QRIS (Upload Gambar)</option>
                      <option value="cash">Kas Tunai</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">Saldo Awal (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      value={newAccOpening}
                      onChange={(e) => setNewAccOpening(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans tabular-nums focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">
                      {newAccType === 'qris' ? 'NMID / ID Merchant' : 'No. Rekening'}
                    </label>
                    <input
                      type="text"
                      placeholder={newAccType === 'qris' ? 'Opsional (mis. ID1020...)' : 'Opsional'}
                      value={newAccNumber}
                      onChange={(e) => setNewAccNumber(e.target.value)}
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">
                      {newAccType === 'qris' ? 'Nama Merchant' : 'Atas Nama'}
                    </label>
                    <input
                      type="text"
                      placeholder="Opsional"
                      value={newAccHolder}
                      onChange={(e) => setNewAccHolder(e.target.value)}
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none"
                    />
                  </div>
                </div>
                {newAccType === 'qris' && (
                  <div className="p-3 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#262626] inline-flex items-center gap-1.5">
                        <QrCode className="w-3.5 h-3.5 text-[#1677FF]" />
                        <span>Upload Gambar QRIS</span>
                      </span>
                      {newAccQrisImageUrl && (
                        <button
                          type="button"
                          onClick={() => setNewAccQrisImageUrl('')}
                          className="text-[11px] text-[#CF1322] hover:underline"
                        >
                          Hapus Gambar
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      {newAccQrisImageUrl ? (
                        <img
                          src={newAccQrisImageUrl}
                          alt="Preview QRIS"
                          className="w-20 h-20 rounded-lg border border-[#E6EBF1] bg-white object-contain shrink-0"
                        />
                      ) : (
                        <div className="w-20 h-20 rounded-lg border border-dashed border-[#D9D9D9] bg-white flex flex-col items-center justify-center text-[#8C8C8C] shrink-0">
                          <QrCode className="w-6 h-6 mb-0.5" />
                          <span className="text-[9px]">Belum ada</span>
                        </div>
                      )}
                      <div className="space-y-1.5 text-[11px] text-[#595959]">
                        <p className="leading-snug">
                          Unggah foto atau tangkapan layar kode QRIS resmi bisnis (PNG/JPG).
                        </p>
                        <label className="px-3 py-1.5 bg-white hover:bg-[#E6F4FF] border border-[#91CAFF] text-[#1677FF] rounded-lg font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                          <Upload className="w-3.5 h-3.5" />
                          <span>
                            {isUploadingNewQris
                              ? 'Mengunggah...'
                              : newAccQrisImageUrl
                              ? 'Ganti Gambar QRIS'
                              : 'Pilih Gambar QRIS'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={isUploadingNewQris}
                            onChange={handleNewQrisFileChange}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>
                    {qrisUploadError && (
                      <p className="text-[11px] text-[#CF1322]">{qrisUploadError}</p>
                    )}
                  </div>
                )}
                {(newAccType === 'bank' || newAccType === 'qris') && (
                  <label className="flex items-start gap-2.5 p-3 rounded-lg bg-[#F5F9FF] border border-[#D6E4FF] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={newAccShowInCheckout}
                      onChange={(e) => setNewAccShowInCheckout(e.target.checked)}
                      className="w-4 h-4 mt-0.5 rounded border-[#91CAFF] accent-[#1677FF] cursor-pointer shrink-0"
                    />
                    <span className="space-y-0.5">
                      <span className="block font-semibold text-[#262626]">
                        Tampilkan di halaman checkout
                      </span>
                      <span className="block text-[11px] text-[#595959] font-normal">
                        {newAccType === 'qris'
                          ? 'Jika dicentang, gambar QRIS ini tampil pada halaman checkout, lacak pesanan, dan invoice pelanggan.'
                          : 'Jika dicentang, rekening ini juga tampil pada halaman checkout, lacak pesanan, dan invoice pelanggan.'}
                      </span>
                    </span>
                  </label>
                )}
                <div className="pt-3 border-t border-[#F0F0F0] flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAccountModalOpen(false)}
                    className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg font-medium transition-colors"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium transition-colors"
                  >
                    Simpan Akun
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Record Cash/Bank Mutation Modal */}
        {mutationModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs overflow-y-auto">
            <div className="bg-white rounded-xl max-w-md w-full border border-[#E6EBF1] shadow-2xl overflow-hidden text-xs my-auto">
              <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3">
                <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">Catat Mutasi Kas / Bank</h4>
                <button
                  type="button"
                  onClick={() => setMutationModalOpen(false)}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
                  aria-label="Tutup modal mutasi"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSubmitMutation} className="p-6 space-y-3">
                <div className="grid grid-cols-2 gap-2 p-1 bg-[#F5F5F5] rounded-xl font-medium">
                  <button
                    type="button"
                    onClick={() => {
                      setMutDirection('out');
                      setMutCategory('operasional');
                    }}
                    className={`py-2 rounded-lg flex items-center justify-center gap-1 ${
                      mutDirection === 'out' ? 'bg-white text-[#CF1322] shadow-xs' : 'text-[#8C8C8C]'
                    }`}
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                    <span>Kas Keluar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMutDirection('in');
                      setMutCategory('lainnya');
                    }}
                    className={`py-2 rounded-lg flex items-center justify-center gap-1 ${
                      mutDirection === 'in' ? 'bg-white text-[#389E0D] shadow-xs' : 'text-[#8C8C8C]'
                    }`}
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    <span>Kas Masuk</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">Akun Kas / Bank *</label>
                    <select
                      required
                      value={mutAccountId}
                      onChange={(e) => setMutAccountId(e.target.value)}
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none"
                    >
                      {cashAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">Tanggal *</label>
                    <input
                      type="date"
                      required
                      value={mutDate}
                      onChange={(e) => setMutDate(e.target.value)}
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">Nominal (Rp) *</label>
                    <input
                      type="number"
                      required
                      min={1}
                      value={mutAmount || ''}
                      onChange={(e) => setMutAmount(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans tabular-nums focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">Metode</label>
                    <select
                      value={mutMethod}
                      onChange={(e) =>
                        setMutMethod(e.target.value as 'Transfer Bank' | 'Tunai' | 'QRIS')
                      }
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none"
                    >
                      <option value="Tunai">Tunai</option>
                      <option value="Transfer Bank">Transfer Bank</option>
                      <option value="QRIS">QRIS</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Keterangan *</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Pembelian produk complexion / Fee asisten rias"
                    value={mutNotes}
                    onChange={(e) => setMutNotes(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none"
                  />
                </div>

                <div className="pt-3 border-t border-[#F0F0F0] flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setMutationModalOpen(false)}
                    className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg font-medium transition-colors"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={mutAmount <= 0}
                    className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] disabled:bg-[#D9D9D9] text-white rounded-lg font-medium transition-colors"
                  >
                    Simpan Mutasi
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        {superAdminResetModalNode}
      </div>
    );
  }

  // =========================================================================
  // MODE 3: LAPORAN PEMBAYARAN & KEUANGAN
  // =========================================================================
  const filteredTxForReport = sortByNewestDateThenCode(
    paymentTransactions.filter((t) => {
      if (!isTxVerified(t)) return false;
      if (reportDateFrom && t.date < reportDateFrom) return false;
      if (reportDateTo && t.date > reportDateTo) return false;
      return true;
    }),
    (t) => t.receiptCode
  );

  const periodCashIn = filteredTxForReport
    .filter((t) => t.direction === 'in' && isTxVerified(t))
    .reduce((s, t) => s + t.amount, 0);
  const periodCashOut = filteredTxForReport
    .filter((t) => t.direction === 'out')
    .reduce((s, t) => s + t.amount, 0);
  const periodNetCashflow = periodCashIn - periodCashOut;

  const totalSalesNetto = activeBookings.reduce((s, b) => s + b.totalPrice, 0);
  const totalSalesPaid = activeBookings.reduce((s, b) => s + b.dpPaid, 0);
  const totalReceivables = Math.max(0, totalSalesNetto - totalSalesPaid);

  const categoryTotals = activeBookings.reduce(
    (acc, b) => {
      const breakdown = getBookingCategoryBreakdown(b);
      acc.decorRevenue += breakdown.decorAmount;
      acc.makeupRevenue += breakdown.makeupAmount;
      if (breakdown.category === 'decor') acc.decorOnlyCount += 1;
      else if (breakdown.category === 'makeup') acc.makeupOnlyCount += 1;
      else acc.bothCount += 1;
      return acc;
    },
    {
      decorRevenue: 0,
      makeupRevenue: 0,
      decorOnlyCount: 0,
      makeupOnlyCount: 0,
      bothCount: 0,
    }
  );

  const activeServiceCategories = (serviceCategories || []).filter((c) => c.isActive);
  const hasActiveCategories = activeServiceCategories.length > 0;
  const decorCatObj = activeServiceCategories.find((c) => c.id === 'decor');
  const makeupCatObj = activeServiceCategories.find((c) => c.id === 'makeup');

  const serviceBreakdownMap = activeBookings.reduce<
    Record<
      string,
      {
        serviceName: string;
        categoryLabel: string;
        count: number;
        totalNetto: number;
        totalPaid: number;
      }
    >
  >((acc, b) => {
    const categoryLabel = hasActiveCategories
      ? resolveDynamicBookingCategoryLabel(b, activeServiceCategories)
      : '';
    const key = hasActiveCategories ? `${categoryLabel}::${b.serviceName}` : b.serviceName;
    if (!acc[key]) {
      acc[key] = {
        serviceName: b.serviceName,
        categoryLabel,
        count: 0,
        totalNetto: 0,
        totalPaid: 0,
      };
    }
    acc[key].count += 1;
    acc[key].totalNetto += b.totalPrice;
    acc[key].totalPaid += b.dpPaid;
    return acc;
  }, {});
  const serviceBreakdownRows = Object.values(serviceBreakdownMap).sort(
    (a, b) => b.totalNetto - a.totalNetto
  );

  const handleExportCsv = () => {
    const headers = ['Kode', 'Tanggal', 'Akun', 'Arah', 'Klien', 'Dokumen', 'Metode', 'Nominal', 'Keterangan'];
    const rows = filteredTxForReport.map((t) => [
      t.receiptCode,
      t.date,
      t.accountName,
      t.direction === 'in' ? 'Masuk' : 'Keluar',
      t.clientName || '-',
      t.invoiceCode || '-',
      t.method,
      String(t.amount),
      (t.notes || '').replace(/"/g, '""'),
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((cell) => `"${cell}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `laporan-keuangan-${reportDateFrom || 'all'}-sd-${reportDateTo || 'all'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <AdminFilterToolbar
        showDateRange
        dateLabel="Periode Laporan"
        dateFrom={reportDateFrom}
        dateTo={reportDateTo}
        onDateFromChange={setReportDateFrom}
        onDateToChange={setReportDateTo}
        hasActiveFilters={Boolean(reportDateFrom || reportDateTo)}
        onReset={() => {
          setReportDateFrom('');
          setReportDateTo('');
        }}
        actions={
          <>
            <button
              type="button"
              onClick={() => triggerIsolatedDocumentPrint(reportTemplate.paperSize)}
              className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5 shadow-xs transition-colors"
              title={`Cetak laporan format ${getDocumentPaperMeta(reportTemplate.paperSize).label}`}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Laporan ({getDocumentPaperMeta(reportTemplate.paperSize).label})</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="h-9 px-3.5 bg-white hover:bg-[#FAFAFA] text-[#595959] hover:text-[#1677FF] border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Ekspor CSV</span>
            </button>
          </>
        }
      />

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">Pembayaran Masuk (Periode)</span>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#389E0D] mt-1 tabular-nums">
            {formatRupiah(periodCashIn)}
          </p>
          <p className="text-[11px] text-[#8C8C8C] mt-1 tabular-nums">
            {filteredTxForReport.filter((t) => t.direction === 'in').length} transaksi masuk
          </p>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">Kas Keluar (Periode)</span>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#CF1322] mt-1 tabular-nums">
            {formatRupiah(periodCashOut)}
          </p>
          <p className="text-[11px] text-[#8C8C8C] mt-1 tabular-nums">
            {filteredTxForReport.filter((t) => t.direction === 'out').length} transaksi keluar
          </p>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">Arus Kas Bersih (Periode)</span>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] mt-1 tabular-nums">
            {formatRupiah(periodNetCashflow)}
          </p>
          <p className="text-[11px] text-[#8C8C8C] mt-1 tabular-nums">
            Saldo Kas/Bank Total: {formatRupiah(totalCashBankBalance)}
          </p>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">Total Piutang Klien</span>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#D48806] mt-1 tabular-nums">
            {formatRupiah(totalReceivables)}
          </p>
          <p className="text-[11px] text-[#8C8C8C] mt-1 tabular-nums">
            Dari total omzet {formatRupiah(totalSalesNetto)}
          </p>
        </div>
      </div>

      {/* Report View Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white p-2 rounded-xl border border-[#E6EBF1] text-xs print:hidden">
        {[
          { id: 'cashflow', label: 'Arus Kas & Transaksi' },
          { id: 'receivables', label: `Piutang Klien (${outstandingBookings.length})` },
          { id: 'accounts', label: 'Rekap Saldo Kas / Bank' },
          { id: 'services', label: 'Penjualan per Layanan' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setReportView(tab.id as typeof reportView)}
            className={`px-3.5 py-2 rounded-lg font-medium transition-colors ${
              reportView === tab.id
                ? 'bg-[#1677FF] text-white'
                : 'text-slate-600 hover:bg-[#F5F5F5]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Report Body */}
      {reportView === 'cashflow' && (
        <div className="bg-white rounded-xl border border-[#E6EBF1] overflow-hidden shadow-xs">
          <div className="p-4 border-b border-[#E6EBF1] flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
              Laporan Arus Kas &amp; Mutasi Pembayaran
            </h4>
            <span className="text-[11px] text-[#8C8C8C]">
              {reportDateFrom ? formatIndonesianDate(reportDateFrom) : 'Awal'} —{' '}
              {reportDateTo ? formatIndonesianDate(reportDateTo) : 'Sekarang'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] text-slate-800">
              <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="p-3.5 w-10">No</th>
                  <th className="p-3.5">Kode</th>
                  <th className="p-3.5">Tanggal</th>
                  <th className="p-3.5">Akun Kas / Bank</th>
                  <th className="p-3.5">Keterangan</th>
                  <th className="p-3.5 text-right">Masuk</th>
                  <th className="p-3.5 text-right">Keluar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F0]">
                {filteredTxForReport.map((t, idx) => (
                  <tr key={t.id} className="hover:bg-[#FAFAFA]">
                    <td className="p-3.5 tabular-nums text-[#8C8C8C]">{idx + 1}</td>
                    <td className="p-3.5 font-mono font-semibold text-[#262626]">{t.receiptCode}</td>
                    <td className="p-3.5 tabular-nums">{formatIndonesianDate(t.date)}</td>
                    <td className="p-3.5">{t.accountName}</td>
                    <td className="p-3.5">
                      <span className="font-medium text-[#262626] block">
                        {t.clientName ? `${t.clientName} (${t.invoiceCode || '-'})` : t.notes}
                      </span>
                    </td>
                    <td className="p-3.5 text-right font-medium text-[#389E0D] tabular-nums whitespace-nowrap">
                      {t.direction === 'in' ? formatRupiah(t.amount) : '-'}
                    </td>
                    <td className="p-3.5 text-right font-medium text-[#CF1322] tabular-nums whitespace-nowrap">
                      {t.direction === 'out' ? formatRupiah(t.amount) : '-'}
                    </td>
                  </tr>
                ))}
                {filteredTxForReport.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-[#8C8C8C]">
                      Tidak ada transaksi pada rentang tanggal ini.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="bg-[#FAFAFA] border-t border-[#D9D9D9] font-bold text-[#262626]">
                <tr>
                  <td colSpan={5} className="p-3.5 text-right uppercase text-[11px] tracking-wider">
                    Total Periode
                  </td>
                  <td className="p-3.5 text-right text-[#389E0D] tabular-nums whitespace-nowrap">
                    {formatRupiah(periodCashIn)}
                  </td>
                  <td className="p-3.5 text-right text-[#CF1322] tabular-nums whitespace-nowrap">
                    {formatRupiah(periodCashOut)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {reportView === 'receivables' && (
        <div className="bg-white rounded-xl border border-[#E6EBF1] overflow-hidden shadow-xs">
          <div className="p-4 border-b border-[#E6EBF1]">
            <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
              Laporan Piutang Klien / Sisa Tagihan ({outstandingBookings.length})
            </h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] text-slate-800">
              <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="p-3.5 w-10">No</th>
                  <th className="p-3.5">Kode Client</th>
                  <th className="p-3.5">Dokumen</th>
                  <th className="p-3.5">Klien &amp; Tanggal Acara</th>
                  <th className="p-3.5 text-right">Netto</th>
                  <th className="p-3.5 text-right">Terbayar</th>
                  <th className="p-3.5 text-right">Sisa Piutang</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F0]">
                {outstandingBookings.map((b, idx) => (
                  <tr key={b.id}>
                    <td className="p-3.5 tabular-nums text-[#8C8C8C]">{idx + 1}</td>
                    <td className="p-3.5 font-mono font-semibold text-[#262626]">{b.clientCode || '-'}</td>
                    <td className="p-3.5 font-mono">{b.inCode || b.blCode || b.soCode}</td>
                    <td className="p-3.5">
                      <span className="font-semibold text-[#262626] block">{b.clientName}</span>
                      <span className="text-[11px] text-[#8C8C8C]">
                        {formatIndonesianDate(b.eventDate)} · {b.serviceName}
                      </span>
                    </td>
                    <td className="p-3.5 text-right tabular-nums">{formatRupiah(b.totalPrice)}</td>
                    <td className="p-3.5 text-right tabular-nums text-[#389E0D]">
                      {formatRupiah(b.dpPaid)}
                    </td>
                    <td className="p-3.5 text-right tabular-nums font-bold text-[#D48806]">
                      {formatRupiah(Math.max(0, b.totalPrice - b.dpPaid))}
                    </td>
                  </tr>
                ))}
                {outstandingBookings.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-[#8C8C8C]">
                      Semua tagihan klien sudah lunas.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportView === 'accounts' && (
        <div className="bg-white rounded-xl border border-[#E6EBF1] overflow-hidden shadow-xs">
          <div className="p-4 border-b border-[#E6EBF1]">
            <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
              Rekapitulasi Saldo Per Akun Kas &amp; Bank
            </h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] text-slate-800">
              <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="p-3.5 w-10">No</th>
                  <th className="p-3.5">Nama Akun</th>
                  <th className="p-3.5">Tipe</th>
                  <th className="p-3.5 text-right">Saldo Awal</th>
                  <th className="p-3.5 text-right">Total Masuk</th>
                  <th className="p-3.5 text-right">Total Keluar</th>
                  <th className="p-3.5 text-right">Saldo Akhir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F0]">
                {accountStats.map((acc, idx) => (
                  <tr key={acc.id}>
                    <td className="p-3.5 tabular-nums text-[#8C8C8C]">{idx + 1}</td>
                    <td className="p-3.5">
                      <span className="font-semibold text-[#262626] block">{acc.name}</span>
                      {acc.accountNumber && (
                        <span className="text-[11px] font-mono text-[#8C8C8C]">{acc.accountNumber}</span>
                      )}
                    </td>
                    <td className="p-3.5 capitalize">{acc.type === 'cash' ? 'Kas Tunai' : 'Bank'}</td>
                    <td className="p-3.5 text-right tabular-nums">{formatRupiah(acc.openingBalance)}</td>
                    <td className="p-3.5 text-right tabular-nums text-[#389E0D]">
                      {formatRupiah(acc.totalIn)}
                    </td>
                    <td className="p-3.5 text-right tabular-nums text-[#CF1322]">
                      {formatRupiah(acc.totalOut)}
                    </td>
                    <td className="p-3.5 text-right tabular-nums font-bold text-[#262626]">
                      {formatRupiah(acc.currentBalance)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {reportView === 'services' && (
        <div className="space-y-4">
          <div
            className={`grid grid-cols-1 gap-3 ${
              decorCatObj && makeupCatObj
                ? 'sm:grid-cols-3'
                : decorCatObj || makeupCatObj
                ? 'sm:grid-cols-2'
                : 'sm:grid-cols-2'
            }`}
          >
            {hasActiveCategories && decorCatObj && (
              <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
                <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">
                  Omzet Kategori {decorCatObj.name}
                </span>
                <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] mt-1 tabular-nums">
                  {formatRupiah(categoryTotals.decorRevenue)}
                </p>
                <p className="text-[11px] text-[#8C8C8C] mt-1 tabular-nums">
                  {categoryTotals.decorOnlyCount} khusus {decorCatObj.name}
                  {makeupCatObj ? ` · ${categoryTotals.bothCount} gabungan` : ''}
                </p>
              </div>
            )}
            {hasActiveCategories && makeupCatObj && (
              <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
                <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">
                  Omzet Kategori {makeupCatObj.name}
                </span>
                <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] mt-1 tabular-nums">
                  {formatRupiah(categoryTotals.makeupRevenue)}
                </p>
                <p className="text-[11px] text-[#8C8C8C] mt-1 tabular-nums">
                  {categoryTotals.makeupOnlyCount} khusus {makeupCatObj.name}
                  {decorCatObj ? ` · ${categoryTotals.bothCount} gabungan` : ''}
                </p>
              </div>
            )}
            {!hasActiveCategories && (
              <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
                <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">Total Paket Terjual</span>
                <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] mt-1 tabular-nums">
                  {serviceBreakdownRows.length} Paket
                </p>
                <p className="text-[11px] text-[#8C8C8C] mt-1 tabular-nums">
                  {activeBookings.length} total pesanan aktif
                </p>
              </div>
            )}
            <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
              <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">
                {hasActiveCategories ? `Total Penjualan (${activeServiceCategories.length} Kategori)` : 'Total Penjualan'}
              </span>
              <p className="financial-amount text-lg sm:text-xl font-bold text-[#389E0D] mt-1 tabular-nums">
                {formatRupiah(totalSalesNetto)}
              </p>
              <p className="text-[11px] text-[#8C8C8C] mt-1 tabular-nums">
                {activeBookings.length} total pesanan aktif
              </p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-[#E6EBF1] overflow-hidden shadow-xs">
            <div className="p-4 border-b border-[#E6EBF1]">
              <h4 className="text-xs font-semibold text-slate-800 uppercase tracking-wider">
                {hasActiveCategories
                  ? 'Rekap Penjualan Berdasarkan Paket & Kategori Layanan'
                  : 'Rekap Penjualan Berdasarkan Paket Layanan'}
              </h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] text-slate-800">
                <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="p-3.5 w-10">No</th>
                    {hasActiveCategories && <th className="p-3.5">Kategori</th>}
                    <th className="p-3.5">Nama Paket Layanan</th>
                    <th className="p-3.5 text-center">Jumlah Pesanan</th>
                    <th className="p-3.5 text-right">Total Netto</th>
                    <th className="p-3.5 text-right">Sudah Terbayar</th>
                    <th className="p-3.5 text-right">Sisa Tagihan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {serviceBreakdownRows.map((row, idx) => (
                    <tr key={`${row.categoryLabel}-${row.serviceName}`}>
                      <td className="p-3.5 tabular-nums text-[#8C8C8C]">{idx + 1}</td>
                      {hasActiveCategories && (
                        <td className="p-3.5 font-medium text-[#595959] whitespace-nowrap">
                          {row.categoryLabel}
                        </td>
                      )}
                      <td className="p-3.5 font-semibold text-[#262626]">{row.serviceName}</td>
                      <td className="p-3.5 text-center tabular-nums">{row.count}</td>
                      <td className="p-3.5 text-right tabular-nums font-medium">
                        {formatRupiah(row.totalNetto)}
                      </td>
                      <td className="p-3.5 text-right tabular-nums text-[#389E0D]">
                        {formatRupiah(row.totalPaid)}
                      </td>
                      <td className="p-3.5 text-right tabular-nums text-[#D48806] font-semibold">
                        {formatRupiah(Math.max(0, row.totalNetto - row.totalPaid))}
                      </td>
                    </tr>
                  ))}
                  {serviceBreakdownRows.length === 0 && (
                    <tr>
                      <td
                        colSpan={hasActiveCategories ? 7 : 6}
                        className="p-8 text-center text-[#8C8C8C]"
                      >
                        Belum ada data penjualan paket layanan.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <DocumentPrintPortal>
        <FinancialReportPaper
          template={reportTemplate}
          profile={profile}
          report={{
            periodLabel: `${reportDateFrom ? formatIndonesianDate(reportDateFrom) : 'Awal'} — ${
              reportDateTo ? formatIndonesianDate(reportDateTo) : 'Sekarang'
            }`,
            reportTitle:
              reportView === 'receivables'
                ? `Laporan Piutang Klien (${outstandingBookings.length})`
                : reportView === 'accounts'
                ? 'Rekapitulasi Saldo Per Akun Kas & Bank'
                : reportView === 'services'
                ? 'Rekap Penjualan Berdasarkan Paket Layanan'
                : 'Laporan Arus Kas & Mutasi Pembayaran',
            periodCashIn,
            periodCashOut,
            periodNetCashflow,
            totalCashBankBalance,
            totalReceivables,
            totalSalesNetto,
            transactions: filteredTxForReport,
            outstandingBookings,
          }}
        />
      </DocumentPrintPortal>
    </div>
  );
};
