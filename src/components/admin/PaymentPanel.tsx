import React, { useState } from 'react';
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
import { isTxVerified, verifyPaymentTransaction } from '../../lib/store';
import { getActiveDocumentTenantCode, normalizeTenantCode } from '../../lib/documentCodes';
import {
  Wallet,
  Landmark,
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
} from 'lucide-react';

interface PaymentPanelProps {
  mode: 'bills' | 'receive' | 'cashbank' | 'reports';
  bookings: Booking[];
  cashAccounts: CashBankAccount[];
  paymentTransactions: PaymentTransaction[];
  profile: MUAProfile;
  serviceCategories?: ServiceCategoryItem[];
  authToken?: string;
  onUpdateBooking: (booking: Booking) => void;
  onAddCashAccount: (account: CashBankAccount) => void;
  onDeleteCashAccount: (id: string) => void;
  onAddPaymentTransaction: (tx: PaymentTransaction) => void;
  onDeletePaymentTransaction: (id: string) => void;
  onOpenInvoice: (booking: Booking) => void;
  onViewReceipt?: (url: string) => void;
  onSwitchToBills?: () => void;
}

function getTodayDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getMonthStartDateString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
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
  onUpdateBooking,
  onAddCashAccount,
  onDeleteCashAccount,
  onAddPaymentTransaction,
  onDeletePaymentTransaction,
  onOpenInvoice,
  onViewReceipt,
  onSwitchToBills,
}) => {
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

  // Modal Terima Pembayaran State (shared across List Tagihan & Terima Pembayaran)
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState('');
  const [payDate, setPayDate] = useState(getTodayDateString);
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
  const [newAccType, setNewAccType] = useState<'cash' | 'bank'>('bank');
  const [newAccNumber, setNewAccNumber] = useState('');
  const [newAccHolder, setNewAccHolder] = useState('');
  const [newAccOpening, setNewAccOpening] = useState<number>(0);

  const [mutationModalOpen, setMutationModalOpen] = useState(false);
  const [mutDirection, setMutDirection] = useState<'in' | 'out'>('out');
  const [mutAccountId, setMutAccountId] = useState<string>(cashAccounts[0]?.id || '');
  const [mutDate, setMutDate] = useState(getTodayDateString);
  const [mutCategory, setMutCategory] = useState<'operasional' | 'lainnya' | 'transfer'>('operasional');
  const [mutMethod, setMutMethod] = useState<'Transfer Bank' | 'Tunai' | 'QRIS'>('Tunai');
  const [mutAmount, setMutAmount] = useState<number>(0);
  const [mutNotes, setMutNotes] = useState('');

  // Laporan State
  const [reportDateFrom, setReportDateFrom] = useState(getMonthStartDateString);
  const [reportDateTo, setReportDateTo] = useState(getTodayDateString);
  const [reportView, setReportView] = useState<'cashflow' | 'receivables' | 'accounts' | 'services'>('cashflow');

  const activeBookings = bookings.filter((b) => b.status !== 'cancelled');
  const outstandingBookings = activeBookings.filter((b) => Math.max(0, b.totalPrice - b.dpPaid) > 0);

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
    const target = booking || outstandingBookings[0];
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
    setPayDate(getTodayDateString());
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

    const receiptCode = generateNextReceiptCode('BY', paymentTransactions, payDate);
    const tx: PaymentTransaction = {
      id: `pay-${Date.now()}`,
      receiptCode,
      date: payDate,
      bookingId: booking.id,
      clientCode: booking.clientCode,
      clientName: booking.clientName,
      invoiceCode: booking.inCode || booking.blCode || booking.soCode || booking.bookingCode,
      accountId: account.id,
      accountName: account.name,
      direction: 'in',
      category: isPaidInFull ? 'pelunasan' : 'dp',
      amount: appliedAmount,
      method: payMethod,
      notes: payNotes || `Pembayaran ${booking.clientName}`,
      createdAt: new Date().toISOString(),
    };

    onAddPaymentTransaction(tx);
    onUpdateBooking({
      ...booking,
      dpPaid: nextDpPaid,
      paymentStatus: isPaidInFull ? 'paid_in_full' : 'dp_paid',
      status: booking.status === 'pending' ? 'confirmed' : booking.status,
    });

    setReceiveModalOpen(false);
    setReceiveNotice(
      `Pembayaran ${receiptCode} sebesar ${formatRupiah(appliedAmount)} masuk ke ${account.name} berhasil dicatat.`
    );
    setTimeout(() => setReceiveNotice(''), 4500);
  };

  const handleCreateAccount = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAccName.trim()) return;
    onAddCashAccount({
      id: `acc-${Date.now()}`,
      name: newAccName.trim(),
      type: newAccType,
      accountNumber: newAccNumber.trim() || undefined,
      accountHolder: newAccHolder.trim() || undefined,
      openingBalance: Math.max(0, newAccOpening),
      isActive: true,
    });
    setAccountModalOpen(false);
    setNewAccName('');
    setNewAccNumber('');
    setNewAccHolder('');
    setNewAccOpening(0);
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
                {outstandingBookings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.clientCode || '-'} · {b.inCode || b.blCode || b.soCode} · {b.clientName} (Sisa:{' '}
                    {formatRupiah(Math.max(0, b.totalPrice - b.dpPaid))})
                  </option>
                ))}
              </select>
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

  // =========================================================================
  // MODE 0: LIST TAGIHAN (KHUSUS TAGIHAN BELUM LUNAS)
  // =========================================================================
  if (mode === 'bills') {
    const totalRemainingAll = outstandingBookings.reduce(
      (s, b) => s + Math.max(0, b.totalPrice - b.dpPaid),
      0
    );
    const totalDpPaidOutstanding = outstandingBookings.reduce((s, b) => s + b.dpPaid, 0);
    const totalNettoOutstanding = outstandingBookings.reduce((s, b) => s + b.totalPrice, 0);

    const unpaidZeroCount = outstandingBookings.filter((b) => b.dpPaid <= 0).length;
    const dpOnlyCount = outstandingBookings.filter((b) => b.dpPaid > 0).length;
    const overdueCount = outstandingBookings.filter(
      (b) => computeBookingOverdueDays(b) > 0
    ).length;

    const filteredBills = outstandingBookings.filter((b) => {
      const overdueDays = computeBookingOverdueDays(b);
      if (billsFilter === 'unpaid' && b.dpPaid > 0) return false;
      if (billsFilter === 'dp' && b.dpPaid <= 0) return false;
      if (billsFilter === 'overdue' && overdueDays <= 0) return false;
      if (!matchesDateRange(b.eventDate, billsDateFrom, billsDateTo)) return false;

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
          dateLabel="Rentang Tgl Acara"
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

          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
              <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">Tagihan Belum Lunas</span>
              <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] mt-1 tabular-nums">
                {outstandingBookings.length}
              </p>
              <p className="text-[11px] text-[#8C8C8C] mt-1 tabular-nums">
                {unpaidZeroCount} belum bayar · {dpOnlyCount} DP terbayar
              </p>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
              <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">Total Sisa Tagihan</span>
              <p className="financial-amount text-lg sm:text-xl font-bold text-[#D48806] mt-1 tabular-nums">
                {formatRupiah(totalRemainingAll)}
              </p>
              <p className="text-[11px] text-[#8C8C8C] mt-1 tabular-nums">
                {overdueCount > 0 ? `${overdueCount} tagihan melewati jatuh tempo` : 'Semua tagihan aktif terpantau'}
              </p>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
              <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">DP Masuk (Tagihan Aktif)</span>
              <p className="financial-amount text-lg sm:text-xl font-bold text-[#389E0D] mt-1 tabular-nums">
                {formatRupiah(totalDpPaidOutstanding)}
              </p>
              <p className="text-[11px] text-[#8C8C8C] mt-1 tabular-nums">
                Dari total nilai tagihan {formatRupiah(totalNettoOutstanding)}
              </p>
            </div>
          </div>

          {/* Unpaid Bills Table - Mantis Style */}
          <div className="bg-white rounded-xl border border-[#E6EBF1] overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.04)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] text-[#262626]">
                <thead className="bg-[#FAFAFA] border-b border-[#F0F0F0] text-[#8C8C8C] font-semibold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="p-3.5 w-10">No</th>
                    <th className="p-3.5">Kode Client</th>
                    <th className="p-3.5">Dokumen</th>
                    <th className="p-3.5">Klien &amp; Acara</th>
                    <th className="p-3.5 text-right">Netto</th>
                    <th className="p-3.5 text-right">Terbayar</th>
                    <th className="p-3.5 text-right">Sisa Tagihan</th>
                    <th className="p-3.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {pagedBills.pagedItems.map((b, idx) => {
                    const rowNo = (pagedBills.startIdx || 1) + idx;
                    const remaining = Math.max(0, b.totalPrice - b.dpPaid);
                    const overdueDays = computeBookingOverdueDays(b);
                    return (
                      <tr key={b.id} className="hover:bg-[#FAFAFA] transition-colors">
                        <td className="p-3.5 tabular-nums text-[#8C8C8C]">{rowNo}</td>
                        <td className="p-3.5 font-mono font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                          {b.clientCode || '-'}
                        </td>
                        <td className="p-3.5 font-mono text-[#262626] tabular-nums whitespace-nowrap">
                          {b.inCode || b.blCode || b.soCode || b.bookingCode}
                        </td>
                        <td className="p-3.5">
                          <span className="font-semibold text-[#262626] block">{b.clientName}</span>
                          <span className="text-[11px] text-[#8C8C8C]">
                            {b.serviceName} · {formatIndonesianDate(b.eventDate)}
                          </span>
                        </td>
                        <td className="p-3.5 text-right font-medium tabular-nums whitespace-nowrap">
                          {formatRupiah(b.totalPrice)}
                        </td>
                        <td className="p-3.5 text-right text-[#389E0D] font-medium tabular-nums whitespace-nowrap">
                          {formatRupiah(b.dpPaid)}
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
                            {b.dpPaid > 0 ? 'DP Terbayar' : 'Belum Bayar'}
                          </span>
                          {overdueDays > 0 && (
                            <span className="text-[11px] text-[#CF1322] tabular-nums">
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
                          ? 'Semua tagihan klien sudah lunas.'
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
    const todayStr = getTodayDateString();
    const todayPayments = verifiedIncoming.filter((t) => t.date === todayStr);
    const totalIncomingAmount = verifiedIncoming.reduce((s, t) => s + t.amount, 0);
    const todayIncomingAmount = todayPayments.reduce((s, t) => s + t.amount, 0);
    const totalRemainingAll = outstandingBookings.reduce(
      (s, b) => s + Math.max(0, b.totalPrice - b.dpPaid),
      0
    );

    const dpPaymentsCount = incomingPayments.filter((t) => t.category === 'dp').length;
    const settlementPaymentsCount = incomingPayments.filter((t) => t.category === 'pelunasan').length;

    const handleVerifyAction = async (
      tx: PaymentTransaction,
      action: 'verify' | 'reject',
      reason?: string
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
        });
        if (res.ok) {
          if (res.booking) {
            onUpdateBooking(res.booking);
          }
          setReceiveNotice(
            action === 'verify'
              ? `Pembayaran ${tx.receiptCode} (${formatRupiah(tx.amount)}) berhasil diverifikasi dan masuk ke kas.`
              : `Bukti pembayaran ${tx.receiptCode} ditolak.`
          );
          setRejectTargetTx(null);
          setRejectionReasonInput('');
          setTimeout(() => setReceiveNotice(''), 6000);
        } else {
          setVerifyError(res.error || 'Gagal memproses verifikasi pembayaran.');
        }
      } finally {
        setVerifyingTxId(null);
      }
    };

    const filteredHistory = incomingPayments.filter((tx) => {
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
    });

    const pagedHistory = paginateList(filteredHistory, historyPageSize, historyPage);
    const hasHistoryFilters = Boolean(
      historyDateFrom ||
        historyDateTo ||
        historySearch.trim() ||
        historyAccountFilter !== 'all' ||
        historyCategoryFilter !== 'all' ||
        historyStatusFilter !== 'all'
    );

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
                  disabled={outstandingBookings.length === 0}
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

          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
              <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">Total Pembayaran Masuk</span>
              <p className="financial-amount text-lg sm:text-xl font-bold text-[#389E0D] mt-1 tabular-nums">
                {formatRupiah(totalIncomingAmount)}
              </p>
              <p className="text-[11px] text-[#8C8C8C] mt-1 tabular-nums">
                {incomingPayments.length} transaksi tercatat
              </p>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
              <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">Pembayaran Masuk Hari Ini</span>
              <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] mt-1 tabular-nums">
                {formatRupiah(todayIncomingAmount)}
              </p>
              <p className="text-[11px] text-[#8C8C8C] mt-1 tabular-nums">
                {todayPayments.length} transaksi hari ini
              </p>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
              <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">Sisa Tagihan Belum Lunas</span>
              <p className="financial-amount text-lg sm:text-xl font-bold text-[#D48806] mt-1 tabular-nums">
                {formatRupiah(totalRemainingAll)}
              </p>
              <p className="text-[11px] text-[#8C8C8C] mt-1 tabular-nums">
                {outstandingBookings.length} tagihan pada List Tagihan
              </p>
            </div>
          </div>

          {/* Incoming Payment History Ledger - Mantis Style */}
          <div className="bg-white rounded-xl border border-[#E6EBF1] overflow-hidden shadow-[0_2px_8px_rgba(0,0,0,0.04)]">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] text-[#262626]">
                <thead className="bg-[#FAFAFA] border-b border-[#F0F0F0] text-[#8C8C8C] font-semibold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="p-3.5 w-10">No</th>
                    <th className="p-3.5">Kode Bukti</th>
                    <th className="p-3.5">Tanggal</th>
                    <th className="p-3.5">Klien &amp; Dokumen</th>
                    <th className="p-3.5">Jenis</th>
                    <th className="p-3.5">Akun Kas / Bank</th>
                    <th className="p-3.5">Metode</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5 text-right">Nominal</th>
                    <th className="p-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {pagedHistory.pagedItems.map((tx, idx) => {
                    const rowNo = (pagedHistory.startIdx || 1) + idx;
                    const linkedBooking = tx.bookingId
                      ? bookings.find((b) => b.id === tx.bookingId)
                      : undefined;
                    const linkedRemaining = linkedBooking
                      ? Math.max(0, linkedBooking.totalPrice - linkedBooking.dpPaid)
                      : 0;
                    const categoryLabel =
                      tx.category === 'pelunasan'
                        ? 'Pelunasan'
                        : tx.category === 'dp'
                        ? 'DP / Cicilan'
                        : 'Lainnya';
                    const txStatus = tx.verificationStatus || 'verified';
                    const isPending = txStatus === 'pending';
                    const isRejected = txStatus === 'rejected';
                    const isBusy = verifyingTxId === tx.id;

                    return (
                      <tr
                        key={tx.id}
                        className={`transition-colors ${
                          isPending ? 'bg-[#FFFBE6]/35 hover:bg-[#FFFBE6]/60' : 'hover:bg-[#FAFAFA]'
                        }`}
                      >
                        <td className="p-3.5 tabular-nums text-[#8C8C8C]">{rowNo}</td>
                        <td className="p-3.5 font-mono font-semibold text-[#262626] whitespace-nowrap">
                          {tx.receiptCode}
                        </td>
                        <td className="p-3.5 tabular-nums whitespace-nowrap">
                          {formatIndonesianDate(tx.date)}
                        </td>
                        <td className="p-3.5">
                          <span className="font-semibold text-[#262626] block">
                            {tx.clientName || tx.notes || '-'}
                          </span>
                          <span className="text-[11px] text-[#8C8C8C] font-mono">
                            {tx.clientCode ? `${tx.clientCode} · ` : ''}
                            {tx.invoiceCode || tx.category.toUpperCase()}
                            {tx.senderName ? ` · a/n ${tx.senderName}` : ''}
                          </span>
                          {isRejected && tx.rejectionReason && (
                            <span className="block text-[11px] text-[#CF1322] mt-0.5">
                              Alasan: {tx.rejectionReason}
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              tx.category === 'pelunasan'
                                ? 'text-[#389E0D]'
                                : tx.category === 'dp'
                                ? 'text-[#D48806]'
                                : 'text-slate-600'
                            }`}
                          >
                            {categoryLabel}
                          </span>
                        </td>
                        <td className="p-3.5 font-medium text-slate-800 whitespace-nowrap">
                          {tx.accountName}
                        </td>
                        <td className="p-3.5 text-slate-600 whitespace-nowrap">{tx.method}</td>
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
                        <td
                          className={`p-3.5 text-right font-semibold tabular-nums whitespace-nowrap ${
                            isRejected
                              ? 'text-[#8C8C8C] line-through'
                              : isPending
                              ? 'text-[#D48806]'
                              : 'text-[#389E0D]'
                          }`}
                        >
                          {isRejected ? '' : '+ '}
                          {formatRupiah(tx.amount)}
                        </td>
                        <td className="p-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {tx.receiptUrl && onViewReceipt && (
                              <button
                                type="button"
                                onClick={() => onViewReceipt(tx.receiptUrl!)}
                                className="p-1.5 text-[#1677FF] bg-[#E6F4FF] hover:bg-[#BAE0FF] border border-[#91CAFF] rounded-lg transition-colors"
                                title="Lihat Bukti Transfer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isPending && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleVerifyAction(tx, 'verify')}
                                  className="px-2.5 py-1.5 bg-[#52C41A] hover:bg-[#389E0D] disabled:opacity-50 text-white rounded-lg text-[11px] font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                                  title="Verifikasi bukti pembayaran ini"
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>{isBusy ? 'Memproses...' : 'Verifikasi'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setRejectTargetTx(tx);
                                    setRejectionReasonInput('');
                                  }}
                                  className="px-2.5 py-1.5 bg-white hover:bg-[#FFF1F0] text-[#CF1322] border border-[#FFA39E] rounded-lg text-[11px] font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                                  title="Tolak bukti pembayaran ini"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Tolak</span>
                                </button>
                              </>
                            )}
                            {!isPending && linkedBooking && linkedRemaining > 0 && (
                              <button
                                type="button"
                                onClick={() => openReceiveModalForBooking(linkedBooking)}
                                className="px-2.5 py-1.5 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                                title="Terima pembayaran lanjutan untuk tagihan ini"
                              >
                                <Receipt className="w-3.5 h-3.5 text-white" />
                                <span>Bayar Sisa</span>
                              </button>
                            )}
                            {linkedBooking && (
                              <button
                                type="button"
                                onClick={() => onOpenInvoice(linkedBooking)}
                                className="p-1.5 text-[#595959] bg-[#F5F5F5] hover:bg-[#E6EBF1] border border-[#E6EBF1] rounded-lg transition-colors"
                                title="Lihat / Print Faktur"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredHistory.length === 0 && (
                    <tr>
                      <td colSpan={10} className="p-10 text-center text-[#8C8C8C]">
                        <p>
                          {incomingPayments.length === 0
                            ? 'Belum ada riwayat penerimaan pembayaran.'
                            : 'Tidak ada riwayat pembayaran yang sesuai dengan filter.'}
                        </p>
                        {incomingPayments.length === 0 && outstandingBookings.length > 0 && (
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
      </>
    );
  }

  // =========================================================================
  // MODE 2: KAS / BANK
  // =========================================================================
  if (mode === 'cashbank') {
    const filteredLedger = paymentTransactions.filter((t) => {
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
    });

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
                  setMutDate(getTodayDateString());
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
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-[#1677FF] text-white p-3.5 rounded-xl border border-[#0958D9] shadow-[0_1px_4px_rgba(22,119,255,0.2)] flex flex-col justify-between">
            <div>
              <span className="text-[11px] text-blue-100 uppercase tracking-wider font-semibold block">
                Total Saldo Gabungan
              </span>
              <p className="financial-amount text-lg sm:text-xl font-bold text-white mt-1 tabular-nums">
                {formatRupiah(totalCashBankBalance)}
              </p>
            </div>
            <p className="text-[11px] text-blue-100 mt-2 pt-2 border-t border-white/20">
              Akumulasi {accountStats.length} akun Kas &amp; Bank aktif
            </p>
          </div>

          {accountStats.map((acc) => (
            <div
              key={acc.id}
              className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-[#F5F5F5] text-[#595959] flex items-center justify-center shrink-0">
                      {acc.type === 'cash' ? (
                        <Wallet className="w-3.5 h-3.5" />
                      ) : (
                        <Landmark className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-semibold text-[#262626] truncate">{acc.name}</h4>
                      <span className="text-[10px] text-[#8C8C8C] font-mono block truncate">
                        {acc.accountNumber || (acc.type === 'cash' ? 'Kas Tunai' : 'Rekening')}
                      </span>
                    </div>
                  </div>
                  {acc.txCount === 0 && cashAccounts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteCashAccount(acc.id)}
                      className="p-1 text-[#8C8C8C] hover:text-[#CF1322] rounded shrink-0"
                      title="Hapus akun"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <p className="financial-amount text-lg font-bold text-[#262626] mt-2 tabular-nums">
                  {formatRupiah(acc.currentBalance)}
                </p>
              </div>

              <div className="mt-2 pt-2 border-t border-[#F0F0F0] flex items-center justify-between text-[11px] font-semibold tabular-nums">
                <span className="text-[#389E0D]">+{formatRupiah(acc.totalIn)}</span>
                <span className="text-[#CF1322]">-{formatRupiah(acc.totalOut)}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Ledger Table */}
        <div className="bg-white rounded-xl border border-[#E6EBF1] overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] text-slate-800">
              <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
                <tr>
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
                {pagedLedger.pagedItems.map((tx, idx) => (
                  <tr key={tx.id} className="hover:bg-[#FAFAFA]">
                    <td className="p-3.5 tabular-nums text-[#8C8C8C]">{(pagedLedger.startIdx || 1) + idx}</td>
                    <td className="p-3.5 font-mono font-semibold text-[#262626]">{tx.receiptCode}</td>
                    <td className="p-3.5 tabular-nums">{formatIndonesianDate(tx.date)}</td>
                    <td className="p-3.5 font-medium text-slate-800">{tx.accountName}</td>
                    <td className="p-3.5">
                      <span className="font-semibold text-[#262626] block">
                        {tx.clientName ? `${tx.clientName} (${tx.invoiceCode || tx.clientCode || '-'})` : tx.notes}
                      </span>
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
                      {!tx.bookingId ? (
                        <button
                          type="button"
                          onClick={() => onDeletePaymentTransaction(tx.id)}
                          className="p-1.5 text-[#8C8C8C] hover:text-[#CF1322] rounded-lg hover:bg-[#FFF1F0] transition-colors"
                          title="Hapus catatan mutasi"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <span className="text-[10px] text-[#8C8C8C] font-mono">Invoice</span>
                      )}
                    </td>
                  </tr>
                ))}
                {filteredLedger.length === 0 && (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-[#8C8C8C]">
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
                      onChange={(e) => setNewAccType(e.target.value as 'cash' | 'bank')}
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none"
                    >
                      <option value="bank">Rekening Bank</option>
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
                    <label className="block font-semibold text-[#595959] mb-1">No. Rekening</label>
                    <input
                      type="text"
                      placeholder="Opsional"
                      value={newAccNumber}
                      onChange={(e) => setNewAccNumber(e.target.value)}
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">Atas Nama</label>
                    <input
                      type="text"
                      placeholder="Opsional"
                      value={newAccHolder}
                      onChange={(e) => setNewAccHolder(e.target.value)}
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none"
                    />
                  </div>
                </div>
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
      </div>
    );
  }

  // =========================================================================
  // MODE 3: LAPORAN PEMBAYARAN & KEUANGAN
  // =========================================================================
  const filteredTxForReport = paymentTransactions.filter((t) => {
    if (!isTxVerified(t)) return false;
    if (reportDateFrom && t.date < reportDateFrom) return false;
    if (reportDateTo && t.date > reportDateTo) return false;
    return true;
  });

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
              onClick={() => window.print()}
              className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5 shadow-xs transition-colors"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Laporan</span>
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
    </div>
  );
};
