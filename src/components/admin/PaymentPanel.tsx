import React, { useState } from 'react';
import {
  Booking,
  CashBankAccount,
  MUAProfile,
  PaymentTransaction,
} from '../../types/mua';
import { formatIndonesianDate, formatRupiah } from '../../lib/fonnte';
import {
  getBookingCategoryBreakdown,
  getBookingCategoryLabel,
  resolveBookingCategory,
} from '../../lib/bookingCategories';
import { computeBookingOverdueDays } from '../../lib/messageTemplates';
import {
  Wallet,
  Landmark,
  Plus,
  Search,
  Printer,
  Download,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Trash2,
  X,
  Receipt,
  ArrowRight,
} from 'lucide-react';

interface PaymentPanelProps {
  mode: 'bills' | 'receive' | 'cashbank' | 'reports';
  bookings: Booking[];
  cashAccounts: CashBankAccount[];
  paymentTransactions: PaymentTransaction[];
  profile: MUAProfile;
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
  dateStr: string
): string {
  const parts = dateStr.split('-');
  const ym = parts.length >= 2 ? `${parts[0]}${parts[1]}` : '202612';
  const regex = new RegExp(`^${prefix}${ym}(\\d{4,})$`);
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
  return `${prefix}${ym}${String(maxSeq + 1).padStart(4, '0')}`;
}

export const PaymentPanel: React.FC<PaymentPanelProps> = ({
  mode,
  bookings,
  cashAccounts,
  paymentTransactions,
  profile,
  onUpdateBooking,
  onAddCashAccount,
  onDeleteCashAccount,
  onAddPaymentTransaction,
  onDeletePaymentTransaction,
  onOpenInvoice,
  onSwitchToBills,
}) => {
  // List Tagihan (Unpaid Bills) State
  const [billsSearch, setBillsSearch] = useState('');
  const [billsFilter, setBillsFilter] = useState<'all' | 'unpaid' | 'dp' | 'overdue'>('all');

  // Terima Pembayaran (History & Actions) State
  const [historySearch, setHistorySearch] = useState('');
  const [historyCategoryFilter, setHistoryCategoryFilter] = useState<'all' | 'dp' | 'pelunasan'>('all');
  const [historyAccountFilter, setHistoryAccountFilter] = useState<string>('all');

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
  const [cashAccountFilter, setCashAccountFilter] = useState<string>('all');
  const [cashDirectionFilter, setCashDirectionFilter] = useState<'all' | 'in' | 'out'>('all');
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

  // Account Balances Calculation
  const accountStats = cashAccounts.map((acc) => {
    const txs = paymentTransactions.filter((t) => t.accountId === acc.id);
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
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/70 backdrop-blur-xs overflow-y-auto">
        <div className="bg-white rounded-2xl max-w-lg w-full p-6 border border-stone-200 shadow-2xl space-y-4 text-xs my-auto">
          <div className="flex items-start justify-between pb-3 border-b border-stone-200">
            <div>
              <h4 className="font-serif text-xl font-normal text-stone-900">Catat Terima Pembayaran</h4>
              <p className="text-xs text-stone-600 mt-0.5">
                Pembayaran otomatis memperbarui status faktur dan saldo akun Kas / Bank.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReceiveModalOpen(false)}
              className="p-1.5 text-stone-400 hover:text-stone-900 rounded-lg hover:bg-stone-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmitReceivePayment} className="space-y-3.5">
            <div>
              <label className="block font-semibold text-stone-700 mb-1">
                Pilih Pesanan / Tagihan Belum Lunas *
              </label>
              <select
                required
                value={selectedBookingId}
                onChange={(e) => handleSelectBookingInModal(e.target.value)}
                className="w-full px-3 py-2 border border-stone-200 rounded-lg bg-stone-50 text-stone-900 focus:outline-none"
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
              <div className="p-3 bg-stone-50 rounded-xl border border-stone-200/80 grid grid-cols-3 gap-2 text-[11px]">
                <div>
                  <span className="text-stone-400 block">Netto</span>
                  <span className="font-semibold text-stone-900 tabular-nums">
                    {formatRupiah(selectedModalBooking.totalPrice)}
                  </span>
                </div>
                <div>
                  <span className="text-stone-400 block">Terbayar</span>
                  <span className="font-semibold text-emerald-800 tabular-nums">
                    {formatRupiah(selectedModalBooking.dpPaid)}
                  </span>
                </div>
                <div>
                  <span className="text-stone-400 block">Sisa Tagihan</span>
                  <span className="font-bold text-amber-800 tabular-nums">
                    {formatRupiah(modalRemaining)}
                  </span>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Tanggal Bayar *
                </label>
                <input
                  type="date"
                  required
                  value={payDate}
                  onChange={(e) => setPayDate(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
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
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
                >
                  <option value="dp">Uang Muka (DP) / Cicilan</option>
                  <option value="pelunasan">Pelunasan Penuh</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Nominal Diterima (Rp) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={modalRemaining > 0 ? modalRemaining : undefined}
                  value={payAmount || ''}
                  onChange={(e) => setPayAmount(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono tabular-nums focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Masuk ke Kas / Bank *
                </label>
                <select
                  required
                  value={payAccountId}
                  onChange={(e) => setPayAccountId(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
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
                <label className="block font-semibold text-stone-700 mb-1">Metode</label>
                <select
                  value={payMethod}
                  onChange={(e) =>
                    setPayMethod(e.target.value as 'Transfer Bank' | 'Tunai' | 'QRIS')
                  }
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
                >
                  <option value="Transfer Bank">Transfer Bank</option>
                  <option value="Tunai">Tunai</option>
                  <option value="QRIS">QRIS</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-stone-700 mb-1">Catatan</label>
                <input
                  type="text"
                  placeholder="Referensi transfer / berita"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReceiveModalOpen(false)}
                className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg font-medium"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={!selectedBookingId || payAmount <= 0}
                className="px-5 py-2 bg-stone-900 hover:bg-stone-800 disabled:bg-stone-300 text-white rounded-lg font-medium transition-colors"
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

    return (
      <div className="space-y-6">
        {/* Header Bar (Read-only List Tagihan) */}
        <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
          <h3 className="font-serif text-lg font-normal text-stone-900">
            List Tagihan Belum Lunas
          </h3>
          <p className="text-xs text-stone-600 mt-0.5">
            Daftar seluruh faktur dan tagihan klien yang belum lunas.
          </p>
        </div>

          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
              <span className="text-xs text-stone-700 font-semibold">Tagihan Belum Lunas</span>
              <p className="font-serif text-2xl font-bold text-stone-900 mt-1 tabular-nums">
                {outstandingBookings.length}
              </p>
              <p className="text-xs text-stone-600 mt-1 tabular-nums">
                {unpaidZeroCount} belum bayar · {dpOnlyCount} DP terbayar
              </p>
            </div>
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
              <span className="text-xs text-stone-700 font-semibold">Total Sisa Tagihan</span>
              <p className="font-serif text-2xl font-bold text-amber-700 mt-1 tabular-nums">
                {formatRupiah(totalRemainingAll)}
              </p>
              <p className="text-xs text-stone-600 mt-1 tabular-nums">
                {overdueCount > 0 ? `${overdueCount} tagihan melewati jatuh tempo` : 'Semua tagihan aktif terpantau'}
              </p>
            </div>
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
              <span className="text-xs text-stone-700 font-semibold">DP Masuk (Tagihan Aktif)</span>
              <p className="font-serif text-2xl font-bold text-emerald-800 mt-1 tabular-nums">
                {formatRupiah(totalDpPaidOutstanding)}
              </p>
              <p className="text-xs text-stone-600 mt-1 tabular-nums">
                Dari total nilai tagihan {formatRupiah(totalNettoOutstanding)}
              </p>
            </div>
          </div>

          {/* Search & Filter */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-stone-200">
            <div className="flex items-center gap-2 flex-1 max-w-md">
              <Search className="w-4 h-4 text-stone-400 shrink-0" />
              <input
                type="text"
                placeholder="Cari Kode Client, Kode IN/BL/SO, Nama Client, atau Layanan..."
                value={billsSearch}
                onChange={(e) => setBillsSearch(e.target.value)}
                className="w-full text-xs bg-transparent focus:outline-none text-stone-800"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {[
                { id: 'all', label: `Semua (${outstandingBookings.length})` },
                { id: 'unpaid', label: `Belum Bayar (${unpaidZeroCount})` },
                { id: 'dp', label: `DP Terbayar (${dpOnlyCount})` },
                { id: 'overdue', label: `Terlambat (${overdueCount})` },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setBillsFilter(item.id as 'all' | 'unpaid' | 'dp' | 'overdue')}
                  className={`px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                    billsFilter === item.id
                      ? 'bg-stone-900 text-white font-medium'
                      : 'text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Unpaid Bills Table */}
          <div className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] text-stone-800">
                <thead className="bg-stone-100/90 border-b border-stone-200 text-stone-700 font-bold uppercase tracking-wider text-[11px]">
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
                <tbody className="divide-y divide-stone-200/80">
                  {filteredBills.map((b, idx) => {
                    const remaining = Math.max(0, b.totalPrice - b.dpPaid);
                    const overdueDays = computeBookingOverdueDays(b);
                    return (
                      <tr key={b.id} className="hover:bg-stone-50/70 transition-colors">
                        <td className="p-3.5 tabular-nums text-stone-500">{idx + 1}</td>
                        <td className="p-3.5 font-mono font-semibold text-stone-800 tabular-nums whitespace-nowrap">
                          {b.clientCode || '-'}
                        </td>
                        <td className="p-3.5 font-mono text-stone-900 tabular-nums whitespace-nowrap">
                          {b.inCode || b.blCode || b.soCode || b.bookingCode}
                        </td>
                        <td className="p-3.5">
                          <span className="font-semibold text-stone-900 block">{b.clientName}</span>
                          <span className="text-[11px] text-stone-500">
                            {b.serviceName} · {formatIndonesianDate(b.eventDate)}
                          </span>
                        </td>
                        <td className="p-3.5 text-right font-medium tabular-nums whitespace-nowrap">
                          {formatRupiah(b.totalPrice)}
                        </td>
                        <td className="p-3.5 text-right text-emerald-800 font-medium tabular-nums whitespace-nowrap">
                          {formatRupiah(b.dpPaid)}
                        </td>
                        <td className="p-3.5 text-right font-bold text-amber-800 tabular-nums whitespace-nowrap">
                          {formatRupiah(remaining)}
                        </td>
                        <td className="p-3.5 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium block ${
                              b.dpPaid > 0 ? 'text-amber-700' : 'text-rose-700'
                            }`}
                          >
                            {b.dpPaid > 0 ? 'DP Terbayar' : 'Belum Bayar'}
                          </span>
                          {overdueDays > 0 && (
                            <span className="text-[11px] text-rose-600 tabular-nums">
                              Terlambat {overdueDays} hari
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredBills.length === 0 && (
                    <tr>
                      <td colSpan={8} className="p-10 text-center text-stone-500">
                        {outstandingBookings.length === 0
                          ? 'Semua tagihan klien sudah lunas.'
                          : 'Tidak ada tagihan belum lunas yang sesuai dengan pencarian atau filter.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
      </div>
    );
  }

  // =========================================================================
  // MODE 1: TERIMA PEMBAYARAN (AKSI PEMBAYARAN & RIWAYAT PEMBAYARAN MASUK)
  // =========================================================================
  if (mode === 'receive') {
    const incomingPayments = paymentTransactions.filter((t) => t.direction === 'in');
    const todayStr = getTodayDateString();
    const todayPayments = incomingPayments.filter((t) => t.date === todayStr);
    const totalIncomingAmount = incomingPayments.reduce((s, t) => s + t.amount, 0);
    const todayIncomingAmount = todayPayments.reduce((s, t) => s + t.amount, 0);
    const totalRemainingAll = outstandingBookings.reduce(
      (s, b) => s + Math.max(0, b.totalPrice - b.dpPaid),
      0
    );

    const dpPaymentsCount = incomingPayments.filter((t) => t.category === 'dp').length;
    const settlementPaymentsCount = incomingPayments.filter((t) => t.category === 'pelunasan').length;

    const filteredHistory = incomingPayments.filter((tx) => {
      if (historyCategoryFilter !== 'all' && tx.category !== historyCategoryFilter) return false;
      if (historyAccountFilter !== 'all' && tx.accountId !== historyAccountFilter) return false;
      const q = historySearch.trim().toLowerCase();
      if (!q) return true;
      return (
        tx.receiptCode.toLowerCase().includes(q) ||
        (tx.clientName || '').toLowerCase().includes(q) ||
        (tx.clientCode || '').toLowerCase().includes(q) ||
        (tx.invoiceCode || '').toLowerCase().includes(q) ||
        (tx.notes || '').toLowerCase().includes(q) ||
        tx.accountName.toLowerCase().includes(q)
      );
    });

    return (
      <>
        <div className="space-y-6">
          {/* Top Action Bar */}
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-serif text-lg font-normal text-stone-900">
                Terima Pembayaran &amp; Riwayat
              </h3>
              <p className="text-xs text-stone-600 mt-0.5">
                Catat penerimaan pembayaran klien (DP atau pelunasan) dan pantau seluruh riwayat pembayaran masuk.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onSwitchToBills && (
                <button
                  type="button"
                  onClick={onSwitchToBills}
                  className="h-9 px-3.5 bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-200 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap tabular-nums"
                >
                  <span>List Tagihan ({outstandingBookings.length})</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => openReceiveModalForBooking()}
                disabled={outstandingBookings.length === 0}
                className="h-9 px-4 bg-stone-900 hover:bg-stone-800 disabled:bg-stone-300 text-white rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Terima Pembayaran</span>
              </button>
            </div>
          </div>

          {receiveNotice && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{receiveNotice}</span>
            </div>
          )}

          {/* KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
              <span className="text-xs text-stone-700 font-semibold">Total Pembayaran Masuk</span>
              <p className="font-serif text-2xl font-bold text-emerald-800 mt-1 tabular-nums">
                {formatRupiah(totalIncomingAmount)}
              </p>
              <p className="text-xs text-stone-600 mt-1 tabular-nums">
                {incomingPayments.length} transaksi tercatat
              </p>
            </div>
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
              <span className="text-xs text-stone-700 font-semibold">Pembayaran Masuk Hari Ini</span>
              <p className="font-serif text-2xl font-bold text-stone-900 mt-1 tabular-nums">
                {formatRupiah(todayIncomingAmount)}
              </p>
              <p className="text-xs text-stone-600 mt-1 tabular-nums">
                {todayPayments.length} transaksi hari ini
              </p>
            </div>
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
              <span className="text-xs text-stone-700 font-semibold">Sisa Tagihan Belum Lunas</span>
              <p className="font-serif text-2xl font-bold text-amber-700 mt-1 tabular-nums">
                {formatRupiah(totalRemainingAll)}
              </p>
              <p className="text-xs text-stone-600 mt-1 tabular-nums">
                {outstandingBookings.length} tagihan pada List Tagihan
              </p>
            </div>
          </div>

          {/* Search & Filter History */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-stone-200">
            <div className="flex items-center gap-2 flex-1 max-w-md">
              <Search className="w-4 h-4 text-stone-400 shrink-0" />
              <input
                type="text"
                placeholder="Cari Kode Bukti (BY...), Nama Klien, Dokumen, atau Catatan..."
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                className="w-full text-xs bg-transparent focus:outline-none text-stone-800"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={historyAccountFilter}
                onChange={(e) => setHistoryAccountFilter(e.target.value)}
                className="px-3 py-1.5 border border-stone-200 rounded-lg bg-stone-50 text-stone-800 focus:outline-none"
              >
                <option value="all">Semua Akun Kas &amp; Bank</option>
                {cashAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1">
                {[
                  { id: 'all', label: `Semua (${incomingPayments.length})` },
                  { id: 'dp', label: `DP (${dpPaymentsCount})` },
                  { id: 'pelunasan', label: `Pelunasan (${settlementPaymentsCount})` },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() =>
                      setHistoryCategoryFilter(item.id as 'all' | 'dp' | 'pelunasan')
                    }
                    className={`px-3 py-1.5 rounded-lg whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                      historyCategoryFilter === item.id
                        ? 'bg-stone-900 text-white font-medium'
                        : 'text-stone-600 hover:bg-stone-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Incoming Payment History Ledger */}
          <div className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-xs">
            <div className="p-4 border-b border-stone-200 flex items-center justify-between gap-3">
              <h4 className="text-xs font-semibold text-stone-800 uppercase tracking-wider tabular-nums">
                Riwayat Pembayaran Masuk ({filteredHistory.length})
              </h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] text-stone-800">
                <thead className="bg-stone-100/90 border-b border-stone-200 text-stone-700 font-bold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="p-3.5 w-10">No</th>
                    <th className="p-3.5">Kode Bukti</th>
                    <th className="p-3.5">Tanggal</th>
                    <th className="p-3.5">Klien &amp; Dokumen</th>
                    <th className="p-3.5">Jenis</th>
                    <th className="p-3.5">Akun Kas / Bank</th>
                    <th className="p-3.5">Metode</th>
                    <th className="p-3.5 text-right">Nominal</th>
                    <th className="p-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200/80">
                  {filteredHistory.map((tx, idx) => {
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

                    return (
                      <tr key={tx.id} className="hover:bg-stone-50/70 transition-colors">
                        <td className="p-3.5 tabular-nums text-stone-500">{idx + 1}</td>
                        <td className="p-3.5 font-mono font-semibold text-stone-900 whitespace-nowrap">
                          {tx.receiptCode}
                        </td>
                        <td className="p-3.5 tabular-nums whitespace-nowrap">
                          {formatIndonesianDate(tx.date)}
                        </td>
                        <td className="p-3.5">
                          <span className="font-semibold text-stone-900 block">
                            {tx.clientName || tx.notes || '-'}
                          </span>
                          <span className="text-[11px] text-stone-500 font-mono">
                            {tx.clientCode ? `${tx.clientCode} · ` : ''}
                            {tx.invoiceCode || tx.category.toUpperCase()}
                          </span>
                        </td>
                        <td className="p-3.5 whitespace-nowrap">
                          <span
                            className={`text-xs font-medium ${
                              tx.category === 'pelunasan'
                                ? 'text-emerald-800'
                                : tx.category === 'dp'
                                ? 'text-amber-700'
                                : 'text-stone-600'
                            }`}
                          >
                            {categoryLabel}
                          </span>
                        </td>
                        <td className="p-3.5 font-medium text-stone-800 whitespace-nowrap">
                          {tx.accountName}
                        </td>
                        <td className="p-3.5 text-stone-600 whitespace-nowrap">{tx.method}</td>
                        <td className="p-3.5 text-right font-semibold text-emerald-800 tabular-nums whitespace-nowrap">
                          + {formatRupiah(tx.amount)}
                        </td>
                        <td className="p-3.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {linkedBooking && linkedRemaining > 0 && (
                              <button
                                type="button"
                                onClick={() => openReceiveModalForBooking(linkedBooking)}
                                className="px-2.5 py-1.5 bg-stone-900 hover:bg-stone-800 text-white rounded-lg font-medium transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                                title="Terima pembayaran lanjutan untuk tagihan ini"
                              >
                                <Receipt className="w-3.5 h-3.5 text-amber-200" />
                                <span>Bayar Sisa</span>
                              </button>
                            )}
                            {linkedBooking && (
                              <button
                                type="button"
                                onClick={() => onOpenInvoice(linkedBooking)}
                                className="p-1.5 text-stone-700 bg-stone-100 hover:bg-stone-200 border border-stone-200 rounded-lg transition-colors"
                                title="Lihat / Print Faktur"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {!linkedBooking && (
                              <span className="text-[11px] text-stone-400">Kas Manual</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredHistory.length === 0 && (
                    <tr>
                      <td colSpan={9} className="p-10 text-center text-stone-500">
                        <p>
                          {incomingPayments.length === 0
                            ? 'Belum ada riwayat penerimaan pembayaran.'
                            : 'Tidak ada riwayat pembayaran yang sesuai dengan filter.'}
                        </p>
                        {incomingPayments.length === 0 && outstandingBookings.length > 0 && (
                          <button
                            type="button"
                            onClick={() => openReceiveModalForBooking()}
                            className="mt-3 px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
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
          </div>
        </div>
        {renderReceivePaymentModal()}
      </>
    );
  }

  // =========================================================================
  // MODE 2: KAS / BANK
  // =========================================================================
  if (mode === 'cashbank') {
    const filteredLedger = paymentTransactions.filter((t) => {
      if (cashAccountFilter !== 'all' && t.accountId !== cashAccountFilter) return false;
      if (cashDirectionFilter !== 'all' && t.direction !== cashDirectionFilter) return false;
      return true;
    });

    return (
      <div className="space-y-6">
        {/* Top Action Bar */}
        <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-serif text-lg font-normal text-stone-900">
              Manajemen Kas &amp; Rekening Bank
            </h3>
            <p className="text-xs text-stone-600 mt-0.5">
              Pantau saldo real-time setiap akun Kas Tunai dan Rekening Bank beserta buku mutasi masuk &amp; keluar.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              className="h-9 px-3.5 bg-stone-100 hover:bg-stone-200 text-stone-800 border border-stone-200 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Akun Kas/Bank</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMutAccountId(cashAccounts[0]?.id || '');
                setMutDate(getTodayDateString());
                setMutationModalOpen(true);
              }}
              className="h-9 px-4 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-bold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Catat Mutasi Kas/Bank</span>
            </button>
          </div>
        </div>

        {/* Account Balance Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-stone-900 text-white p-5 rounded-xl border border-stone-800 shadow-xs flex flex-col justify-between">
            <div>
              <span className="text-[11px] text-stone-300 uppercase tracking-wider font-bold block">
                Total Saldo Gabungan
              </span>
              <p className="font-serif text-2xl font-bold text-amber-200 mt-2 tabular-nums">
                {formatRupiah(totalCashBankBalance)}
              </p>
            </div>
            <p className="text-xs text-stone-300 mt-3 pt-2 border-t border-stone-800">
              Akumulasi {accountStats.length} akun Kas &amp; Bank aktif
            </p>
          </div>

          {accountStats.map((acc) => (
            <div
              key={acc.id}
              className="bg-white p-5 rounded-xl border border-stone-200 shadow-xs flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="p-2 rounded-lg bg-stone-100 text-stone-700">
                      {acc.type === 'cash' ? (
                        <Wallet className="w-4 h-4" />
                      ) : (
                        <Landmark className="w-4 h-4" />
                      )}
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-stone-900">{acc.name}</h4>
                      <span className="text-[11px] text-stone-600 font-mono">
                        {acc.accountNumber || (acc.type === 'cash' ? 'Kas Tunai' : 'Rekening')}
                      </span>
                    </div>
                  </div>
                  {acc.txCount === 0 && cashAccounts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteCashAccount(acc.id)}
                      className="p-1 text-stone-500 hover:text-rose-600 rounded"
                      title="Hapus akun"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <p className="font-serif text-xl font-bold text-stone-900 mt-3 tabular-nums">
                  {formatRupiah(acc.currentBalance)}
                </p>
              </div>

              <div className="mt-3 pt-2 border-t border-stone-100 flex items-center justify-between text-xs font-semibold tabular-nums">
                <span className="text-emerald-800">+{formatRupiah(acc.totalIn)}</span>
                <span className="text-rose-700">-{formatRupiah(acc.totalOut)}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Ledger Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-stone-200 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-stone-600">Filter Akun:</span>
            <select
              value={cashAccountFilter}
              onChange={(e) => setCashAccountFilter(e.target.value)}
              className="px-3 py-1.5 border border-stone-200 rounded-lg bg-stone-50 text-stone-800 focus:outline-none"
            >
              <option value="all">Semua Akun Kas &amp; Bank</option>
              {cashAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            {[
              { id: 'all', label: 'Semua Mutasi' },
              { id: 'in', label: 'Kas Masuk' },
              { id: 'out', label: 'Kas Keluar' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setCashDirectionFilter(item.id as 'all' | 'in' | 'out')}
                className={`px-3 py-1.5 rounded-lg whitespace-nowrap ${
                  cashDirectionFilter === item.id
                    ? 'bg-stone-900 text-white font-medium'
                    : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Ledger Table */}
        <div className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] text-stone-800">
              <thead className="bg-stone-100/90 border-b border-stone-200 text-stone-700 font-bold uppercase tracking-wider text-[11px]">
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
              <tbody className="divide-y divide-stone-200/80">
                {filteredLedger.map((tx, idx) => (
                  <tr key={tx.id} className="hover:bg-stone-50/70">
                    <td className="p-3.5 tabular-nums text-stone-500">{idx + 1}</td>
                    <td className="p-3.5 font-mono font-semibold text-stone-900">{tx.receiptCode}</td>
                    <td className="p-3.5 tabular-nums">{formatIndonesianDate(tx.date)}</td>
                    <td className="p-3.5 font-medium text-stone-800">{tx.accountName}</td>
                    <td className="p-3.5">
                      <span className="font-semibold text-stone-900 block">
                        {tx.clientName ? `${tx.clientName} (${tx.invoiceCode || tx.clientCode || '-'})` : tx.notes}
                      </span>
                      {tx.clientName && tx.notes && (
                        <span className="text-[11px] text-stone-500">{tx.notes}</span>
                      )}
                    </td>
                    <td className="p-3.5 text-right font-semibold text-emerald-800 tabular-nums whitespace-nowrap">
                      {tx.direction === 'in' ? formatRupiah(tx.amount) : '-'}
                    </td>
                    <td className="p-3.5 text-right font-semibold text-rose-700 tabular-nums whitespace-nowrap">
                      {tx.direction === 'out' ? formatRupiah(tx.amount) : '-'}
                    </td>
                    <td className="p-3.5 text-right">
                      {!tx.bookingId ? (
                        <button
                          type="button"
                          onClick={() => onDeletePaymentTransaction(tx.id)}
                          className="p-1.5 text-stone-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors"
                          title="Hapus catatan mutasi"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ) : (
                        <span className="text-[10px] text-stone-400 font-mono">Invoice</span>
                      )}
                    </td>
                  </tr>
                ))}
                {filteredLedger.length === 0 && (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-stone-500">
                      Belum ada transaksi mutasi pada filter ini.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Add Account Modal */}
        {accountModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/70 backdrop-blur-xs">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-stone-200 shadow-2xl space-y-4 text-xs">
              <div className="flex items-center justify-between pb-3 border-b border-stone-200">
                <h4 className="font-serif text-xl font-normal text-stone-900">Tambah Akun Kas / Bank</h4>
                <button
                  type="button"
                  onClick={() => setAccountModalOpen(false)}
                  className="p-1.5 text-stone-400 hover:text-stone-900 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleCreateAccount} className="space-y-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Nama Akun *</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Bank BRI / Kas Operasional"
                    value={newAccName}
                    onChange={(e) => setNewAccName(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">Tipe *</label>
                    <select
                      value={newAccType}
                      onChange={(e) => setNewAccType(e.target.value as 'cash' | 'bank')}
                      className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
                    >
                      <option value="bank">Rekening Bank</option>
                      <option value="cash">Kas Tunai</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">Saldo Awal (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      value={newAccOpening}
                      onChange={(e) => setNewAccOpening(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono tabular-nums focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">No. Rekening</label>
                    <input
                      type="text"
                      placeholder="Opsional"
                      value={newAccNumber}
                      onChange={(e) => setNewAccNumber(e.target.value)}
                      className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">Atas Nama</label>
                    <input
                      type="text"
                      placeholder="Opsional"
                      value={newAccHolder}
                      onChange={(e) => setNewAccHolder(e.target.value)}
                      className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setAccountModalOpen(false)}
                    className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg font-medium"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg font-medium"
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
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/70 backdrop-blur-xs">
            <div className="bg-white rounded-2xl max-w-md w-full p-6 border border-stone-200 shadow-2xl space-y-4 text-xs">
              <div className="flex items-center justify-between pb-3 border-b border-stone-200">
                <h4 className="font-serif text-xl font-normal text-stone-900">Catat Mutasi Kas / Bank</h4>
                <button
                  type="button"
                  onClick={() => setMutationModalOpen(false)}
                  className="p-1.5 text-stone-400 hover:text-stone-900 rounded-lg"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={handleSubmitMutation} className="space-y-3">
                <div className="grid grid-cols-2 gap-2 p-1 bg-stone-100 rounded-xl font-medium">
                  <button
                    type="button"
                    onClick={() => {
                      setMutDirection('out');
                      setMutCategory('operasional');
                    }}
                    className={`py-2 rounded-lg flex items-center justify-center gap-1 ${
                      mutDirection === 'out' ? 'bg-white text-rose-700 shadow-xs' : 'text-stone-500'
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
                      mutDirection === 'in' ? 'bg-white text-emerald-700 shadow-xs' : 'text-stone-500'
                    }`}
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5" />
                    <span>Kas Masuk</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">Akun Kas / Bank *</label>
                    <select
                      required
                      value={mutAccountId}
                      onChange={(e) => setMutAccountId(e.target.value)}
                      className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
                    >
                      {cashAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">Tanggal *</label>
                    <input
                      type="date"
                      required
                      value={mutDate}
                      onChange={(e) => setMutDate(e.target.value)}
                      className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">Nominal (Rp) *</label>
                    <input
                      type="number"
                      required
                      min={1}
                      value={mutAmount || ''}
                      onChange={(e) => setMutAmount(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono tabular-nums focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-stone-700 mb-1">Metode</label>
                    <select
                      value={mutMethod}
                      onChange={(e) =>
                        setMutMethod(e.target.value as 'Transfer Bank' | 'Tunai' | 'QRIS')
                      }
                      className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
                    >
                      <option value="Tunai">Tunai</option>
                      <option value="Transfer Bank">Transfer Bank</option>
                      <option value="QRIS">QRIS</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">Keterangan *</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Pembelian produk complexion / Fee asisten rias"
                    value={mutNotes}
                    onChange={(e) => setMutNotes(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
                  />
                </div>

                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setMutationModalOpen(false)}
                    className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg font-medium"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={mutAmount <= 0}
                    className="px-5 py-2 bg-stone-900 hover:bg-stone-800 disabled:bg-stone-300 text-white rounded-lg font-medium"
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
    if (reportDateFrom && t.date < reportDateFrom) return false;
    if (reportDateTo && t.date > reportDateTo) return false;
    return true;
  });

  const periodCashIn = filteredTxForReport
    .filter((t) => t.direction === 'in')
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
    const categoryLabel = getBookingCategoryLabel(resolveBookingCategory(b));
    const key = `${categoryLabel}::${b.serviceName}`;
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
    <div className="space-y-6">
      {/* Filter & Export Header */}
      <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4 print:hidden">
        <div>
          <h3 className="font-serif text-lg font-normal text-stone-900">
            Laporan Keuangan, Arus Kas &amp; Piutang
          </h3>
          <p className="text-xs text-stone-600 mt-0.5">
            Rekapitulasi pembayaran masuk, kas/bank, piutang klien, dan omzet per layanan.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={reportDateFrom}
              onChange={(e) => setReportDateFrom(e.target.value)}
              className="px-2.5 py-1.5 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
            />
            <span className="text-stone-600 font-medium">s/d</span>
            <input
              type="date"
              value={reportDateTo}
              onChange={(e) => setReportDateTo(e.target.value)}
              className="px-2.5 py-1.5 border border-stone-200 rounded-lg text-stone-900 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setReportDateFrom('');
              setReportDateTo('');
            }}
            className="h-9 px-3 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg font-semibold"
          >
            Semua Waktu
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-9 px-3 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg font-semibold inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-9 px-3.5 bg-stone-900 hover:bg-stone-800 text-white rounded-lg font-bold inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak Laporan</span>
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
          <span className="text-xs text-stone-700 font-semibold">Pembayaran Masuk (Periode)</span>
          <p className="font-serif text-2xl font-bold text-emerald-800 mt-1 tabular-nums">
            {formatRupiah(periodCashIn)}
          </p>
          <p className="text-xs text-stone-600 mt-1">
            {filteredTxForReport.filter((t) => t.direction === 'in').length} transaksi masuk
          </p>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
          <span className="text-xs text-stone-700 font-semibold">Kas Keluar (Periode)</span>
          <p className="font-serif text-2xl font-bold text-rose-700 mt-1 tabular-nums">
            {formatRupiah(periodCashOut)}
          </p>
          <p className="text-xs text-stone-600 mt-1">
            {filteredTxForReport.filter((t) => t.direction === 'out').length} transaksi keluar
          </p>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
          <span className="text-xs text-stone-700 font-semibold">Arus Kas Bersih (Periode)</span>
          <p className="font-serif text-2xl font-bold text-stone-900 mt-1 tabular-nums">
            {formatRupiah(periodNetCashflow)}
          </p>
          <p className="text-xs text-stone-600 mt-1">
            Saldo Kas/Bank Total: {formatRupiah(totalCashBankBalance)}
          </p>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
          <span className="text-xs text-stone-700 font-semibold">Total Piutang Klien</span>
          <p className="font-serif text-2xl font-bold text-amber-700 mt-1 tabular-nums">
            {formatRupiah(totalReceivables)}
          </p>
          <p className="text-xs text-stone-600 mt-1">
            Dari total omzet {formatRupiah(totalSalesNetto)}
          </p>
        </div>
      </div>

      {/* Report View Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white p-2 rounded-xl border border-stone-200 text-xs print:hidden">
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
                ? 'bg-stone-900 text-white'
                : 'text-stone-600 hover:bg-stone-100'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Report Body */}
      {reportView === 'cashflow' && (
        <div className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-xs">
          <div className="p-4 border-b border-stone-200 flex items-center justify-between">
            <h4 className="text-xs font-semibold text-stone-800 uppercase tracking-wider">
              Laporan Arus Kas &amp; Mutasi Pembayaran
            </h4>
            <span className="text-[11px] text-stone-500">
              {reportDateFrom ? formatIndonesianDate(reportDateFrom) : 'Awal'} —{' '}
              {reportDateTo ? formatIndonesianDate(reportDateTo) : 'Sekarang'}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] text-stone-800">
              <thead className="bg-stone-100/90 border-b border-stone-200 text-stone-700 font-bold uppercase tracking-wider text-[11px]">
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
              <tbody className="divide-y divide-stone-200/80">
                {filteredTxForReport.map((t, idx) => (
                  <tr key={t.id} className="hover:bg-stone-50/70">
                    <td className="p-3.5 tabular-nums text-stone-500">{idx + 1}</td>
                    <td className="p-3.5 font-mono font-semibold text-stone-900">{t.receiptCode}</td>
                    <td className="p-3.5 tabular-nums">{formatIndonesianDate(t.date)}</td>
                    <td className="p-3.5">{t.accountName}</td>
                    <td className="p-3.5">
                      <span className="font-medium text-stone-900 block">
                        {t.clientName ? `${t.clientName} (${t.invoiceCode || '-'})` : t.notes}
                      </span>
                    </td>
                    <td className="p-3.5 text-right font-medium text-emerald-800 tabular-nums whitespace-nowrap">
                      {t.direction === 'in' ? formatRupiah(t.amount) : '-'}
                    </td>
                    <td className="p-3.5 text-right font-medium text-rose-700 tabular-nums whitespace-nowrap">
                      {t.direction === 'out' ? formatRupiah(t.amount) : '-'}
                    </td>
                  </tr>
                ))}
                {filteredTxForReport.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-stone-500">
                      Tidak ada transaksi pada rentang tanggal ini.
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot className="bg-stone-50 border-t border-stone-300 font-bold text-stone-900">
                <tr>
                  <td colSpan={5} className="p-3.5 text-right uppercase text-[11px] tracking-wider">
                    Total Periode
                  </td>
                  <td className="p-3.5 text-right text-emerald-800 tabular-nums whitespace-nowrap">
                    {formatRupiah(periodCashIn)}
                  </td>
                  <td className="p-3.5 text-right text-rose-700 tabular-nums whitespace-nowrap">
                    {formatRupiah(periodCashOut)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {reportView === 'receivables' && (
        <div className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-xs">
          <div className="p-4 border-b border-stone-200">
            <h4 className="text-xs font-semibold text-stone-800 uppercase tracking-wider">
              Laporan Piutang Klien / Sisa Tagihan ({outstandingBookings.length})
            </h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] text-stone-800">
              <thead className="bg-stone-100/90 border-b border-stone-200 text-stone-700 font-bold uppercase tracking-wider text-[11px]">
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
              <tbody className="divide-y divide-stone-200/80">
                {outstandingBookings.map((b, idx) => (
                  <tr key={b.id}>
                    <td className="p-3.5 tabular-nums text-stone-500">{idx + 1}</td>
                    <td className="p-3.5 font-mono font-semibold text-stone-900">{b.clientCode || '-'}</td>
                    <td className="p-3.5 font-mono">{b.inCode || b.blCode || b.soCode}</td>
                    <td className="p-3.5">
                      <span className="font-semibold text-stone-900 block">{b.clientName}</span>
                      <span className="text-[11px] text-stone-500">
                        {formatIndonesianDate(b.eventDate)} · {b.serviceName}
                      </span>
                    </td>
                    <td className="p-3.5 text-right tabular-nums">{formatRupiah(b.totalPrice)}</td>
                    <td className="p-3.5 text-right tabular-nums text-emerald-800">
                      {formatRupiah(b.dpPaid)}
                    </td>
                    <td className="p-3.5 text-right tabular-nums font-bold text-amber-800">
                      {formatRupiah(Math.max(0, b.totalPrice - b.dpPaid))}
                    </td>
                  </tr>
                ))}
                {outstandingBookings.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-stone-500">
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
        <div className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-xs">
          <div className="p-4 border-b border-stone-200">
            <h4 className="text-xs font-semibold text-stone-800 uppercase tracking-wider">
              Rekapitulasi Saldo Per Akun Kas &amp; Bank
            </h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] text-stone-800">
              <thead className="bg-stone-100/90 border-b border-stone-200 text-stone-700 font-bold uppercase tracking-wider text-[11px]">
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
              <tbody className="divide-y divide-stone-200/80">
                {accountStats.map((acc, idx) => (
                  <tr key={acc.id}>
                    <td className="p-3.5 tabular-nums text-stone-500">{idx + 1}</td>
                    <td className="p-3.5">
                      <span className="font-semibold text-stone-900 block">{acc.name}</span>
                      {acc.accountNumber && (
                        <span className="text-[11px] font-mono text-stone-500">{acc.accountNumber}</span>
                      )}
                    </td>
                    <td className="p-3.5 capitalize">{acc.type === 'cash' ? 'Kas Tunai' : 'Bank'}</td>
                    <td className="p-3.5 text-right tabular-nums">{formatRupiah(acc.openingBalance)}</td>
                    <td className="p-3.5 text-right tabular-nums text-emerald-800">
                      {formatRupiah(acc.totalIn)}
                    </td>
                    <td className="p-3.5 text-right tabular-nums text-rose-700">
                      {formatRupiah(acc.totalOut)}
                    </td>
                    <td className="p-3.5 text-right tabular-nums font-bold text-stone-900">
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
              <span className="text-xs text-stone-700 font-semibold">Omzet Kategori Decor</span>
              <p className="font-serif text-2xl font-bold text-stone-900 mt-1 tabular-nums">
                {formatRupiah(categoryTotals.decorRevenue)}
              </p>
              <p className="text-xs text-stone-600 mt-1">
                {categoryTotals.decorOnlyCount} khusus Decor · {categoryTotals.bothCount} gabungan
              </p>
            </div>
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
              <span className="text-xs text-stone-700 font-semibold">Omzet Kategori Makeup</span>
              <p className="font-serif text-2xl font-bold text-stone-900 mt-1 tabular-nums">
                {formatRupiah(categoryTotals.makeupRevenue)}
              </p>
              <p className="text-xs text-stone-600 mt-1">
                {categoryTotals.makeupOnlyCount} khusus Makeup · {categoryTotals.bothCount} gabungan
              </p>
            </div>
            <div className="bg-white p-4 sm:p-5 rounded-xl border border-stone-200 shadow-xs">
              <span className="text-xs text-stone-700 font-semibold">Total Penjualan (2 Kategori)</span>
              <p className="font-serif text-2xl font-bold text-emerald-800 mt-1 tabular-nums">
                {formatRupiah(totalSalesNetto)}
              </p>
              <p className="text-xs text-stone-600 mt-1">
                {activeBookings.length} total pesanan aktif
              </p>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-stone-200 overflow-hidden shadow-xs">
            <div className="p-4 border-b border-stone-200">
              <h4 className="text-xs font-semibold text-stone-800 uppercase tracking-wider">
                Rekap Penjualan Berdasarkan Paket &amp; Kategori Layanan
              </h4>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] text-stone-800">
                <thead className="bg-stone-100/90 border-b border-stone-200 text-stone-700 font-bold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="p-3.5 w-10">No</th>
                    <th className="p-3.5">Kategori</th>
                    <th className="p-3.5">Nama Paket Layanan</th>
                    <th className="p-3.5 text-center">Jumlah Pesanan</th>
                    <th className="p-3.5 text-right">Total Netto</th>
                    <th className="p-3.5 text-right">Sudah Terbayar</th>
                    <th className="p-3.5 text-right">Sisa Tagihan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200/80">
                  {serviceBreakdownRows.map((row, idx) => (
                    <tr key={`${row.categoryLabel}-${row.serviceName}`}>
                      <td className="p-3.5 tabular-nums text-stone-500">{idx + 1}</td>
                      <td className="p-3.5 font-medium text-stone-700 whitespace-nowrap">
                        {row.categoryLabel}
                      </td>
                      <td className="p-3.5 font-semibold text-stone-900">{row.serviceName}</td>
                      <td className="p-3.5 text-center tabular-nums">{row.count}</td>
                      <td className="p-3.5 text-right tabular-nums font-medium">
                        {formatRupiah(row.totalNetto)}
                      </td>
                      <td className="p-3.5 text-right tabular-nums text-emerald-800">
                        {formatRupiah(row.totalPaid)}
                      </td>
                      <td className="p-3.5 text-right tabular-nums text-amber-800 font-semibold">
                        {formatRupiah(Math.max(0, row.totalNetto - row.totalPaid))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
