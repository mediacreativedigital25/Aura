import React, { useCallback, useEffect, useState } from 'react';
import { TenantResetSummary, TransactionResetAuditEntry } from '../../types/mua';
import { buildAuthHeaders } from '../../lib/authSession';
import { formatRupiah } from '../../lib/fonnte';
import { store } from '../../lib/store';
import { formatDateTimeInTz, TenantTimezoneSource } from '../../lib/timezone';
import {
  RotateCcw,
  ShieldAlert,
  History,
  X,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Loader2,
} from 'lucide-react';

export interface SuperAdminResetSelection {
  bookingIds?: string[];
  paymentTransactionIds?: string[];
  expenseIds?: string[];
  contextLabel?: string;
  previewCodes?: string[];
}

interface SuperAdminResetModalProps {
  isOpen: boolean;
  onClose: () => void;
  authToken: string;
  tenantId: string;
  tenantName: string;
  tenantTimezone?: TenantTimezoneSource | null;
  mode: 'bulk' | 'selected';
  initialTab?: 'reset' | 'audit';
  selection?: SuperAdminResetSelection;
  onSuccess?: (auditEntry: TransactionResetAuditEntry) => void | Promise<void>;
}

function formatDateTimeId(iso: string, tzSource?: TenantTimezoneSource | null): string {
  return formatDateTimeInTz(iso, tzSource || store.getProfile());
}

export const SuperAdminResetModal: React.FC<SuperAdminResetModalProps> = ({
  isOpen,
  onClose,
  authToken,
  tenantId,
  tenantName,
  tenantTimezone,
  mode,
  initialTab = 'reset',
  selection,
  onSuccess,
}) => {
  const [activeTab, setActiveTab] = useState<'reset' | 'audit'>(initialTab);
  const [summary, setSummary] = useState<TenantResetSummary | null>(null);
  const [logs, setLogs] = useState<TransactionResetAuditEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successEntry, setSuccessEntry] = useState<TransactionResetAuditEntry | null>(null);

  // Bulk checklist states (all destructive options start unchecked for safety)
  const [resetBookings, setResetBookings] = useState(false);
  const [resetPayments, setResetPayments] = useState(false);
  const [resetExpenses, setResetExpenses] = useState(false);
  const [resetPromoUsage, setResetPromoUsage] = useState(false);
  const [resetReviews, setResetReviews] = useState(false);
  const [resetSchedule, setResetSchedule] = useState(false);
  const [resetOpeningBalances, setResetOpeningBalances] = useState(false); // ALWAYS default unchecked
  const [reason, setReason] = useState('');

  const loadAuditAndSummary = useCallback(async () => {
    if (!authToken || !tenantId) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await fetch(
        `/api/super-admin/tenants/${encodeURIComponent(tenantId)}/reset-audit`,
        {
          credentials: 'same-origin',
          headers: buildAuthHeaders({}, authToken),
          cache: 'no-store',
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(String(data?.error || 'Gagal memuat data audit tenant.'));
        return;
      }
      if (data?.summary) setSummary(data.summary as TenantResetSummary);
      setLogs(Array.isArray(data?.logs) ? (data.logs as TransactionResetAuditEntry[]) : []);
    } catch {
      setErrorMsg('Gagal menghubungi server saat memuat data tenant.');
    } finally {
      setLoading(false);
    }
  }, [authToken, tenantId]);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    setResetBookings(false);
    setResetPayments(false);
    setResetExpenses(false);
    setResetPromoUsage(false);
    setResetReviews(false);
    setResetSchedule(false);
    setResetOpeningBalances(false);
    setReason('');
    setErrorMsg('');
    setSuccessEntry(null);
    void loadAuditAndSummary();
  }, [isOpen, initialTab, loadAuditAndSummary]);

  if (!isOpen) return null;

  const selectedBookingCount = selection?.bookingIds?.length || 0;
  const selectedPaymentCount = selection?.paymentTransactionIds?.length || 0;
  const selectedExpenseCount = selection?.expenseIds?.length || 0;
  const totalSelectedCount = selectedBookingCount + selectedPaymentCount + selectedExpenseCount;

  const hasBulkChoice =
    resetBookings ||
    resetPayments ||
    resetExpenses ||
    resetPromoUsage ||
    resetReviews ||
    resetSchedule ||
    resetOpeningBalances;

  const canSubmit =
    !submitting &&
    Boolean(reason.trim()) &&
    (mode === 'bulk' ? hasBulkChoice : totalSelectedCount > 0 || resetOpeningBalances);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setErrorMsg('');
    try {
      const payload =
        mode === 'bulk'
          ? {
              mode: 'bulk',
              reason: reason.trim(),
              resetBookings,
              resetPayments,
              resetExpenses,
              resetPromoUsage,
              resetReviews,
              resetSchedule,
              resetOpeningBalances,
            }
          : {
              mode: 'selected',
              reason: reason.trim(),
              bookingIds: selection?.bookingIds || [],
              paymentTransactionIds: selection?.paymentTransactionIds || [],
              expenseIds: selection?.expenseIds || [],
              resetOpeningBalances,
            };

      const res = await fetch(
        `/api/super-admin/tenants/${encodeURIComponent(tenantId)}/reset-transactions`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(String(data?.error || 'Gagal menjalankan reset transaksi.'));
        return;
      }
      const entry = data?.auditEntry as TransactionResetAuditEntry | undefined;
      if (entry) {
        setSuccessEntry(entry);
        setLogs((prev) => [entry, ...prev]);
        setResetBookings(false);
        setResetPayments(false);
        setResetExpenses(false);
        setResetPromoUsage(false);
        setResetReviews(false);
        setResetSchedule(false);
        setResetOpeningBalances(false);
        setReason('');
        await loadAuditAndSummary();
        await onSuccess?.(entry);
      }
    } catch {
      setErrorMsg('Gagal menghubungi server saat memproses reset.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-900/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-[#E6EBF1] shadow-2xl max-w-2xl w-full overflow-hidden my-auto max-h-[90vh] flex flex-col"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E6EBF1] flex items-center justify-between gap-3 bg-[#FAFAFA] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-semibold text-[#262626] truncate">
                  {mode === 'selected'
                    ? 'Reset Pilihan Transaksi'
                    : 'Reset Data Transaksi & Riwayat Audit'}
                </h3>
                <span className="inline-flex px-2 py-0.5 rounded bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] text-[10px] font-semibold">
                  Reset by Super Admin
                </span>
              </div>
              <p className="text-[11px] text-[#8C8C8C] truncate">
                Tenant: <strong className="text-slate-700">{tenantName}</strong> ({tenantId})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#8C8C8C] hover:bg-[#E6EBF1] hover:text-[#262626]"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode tabs */}
        <div className="px-5 pt-3 border-b border-[#E6EBF1] flex items-center gap-2 shrink-0 bg-white">
          <button
            type="button"
            onClick={() => setActiveTab('reset')}
            className={`pb-2.5 px-2 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              activeTab === 'reset'
                ? 'border-[#CF1322] text-[#CF1322]'
                : 'border-transparent text-[#8C8C8C] hover:text-[#262626]'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{mode === 'selected' ? 'Konfirmasi Pilihan' : 'Checklist Reset'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`pb-2.5 px-2 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              activeTab === 'audit'
                ? 'border-[#1677FF] text-[#1677FF]'
                : 'border-transparent text-[#8C8C8C] hover:text-[#262626]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Riwayat Reset ({logs.length})</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successEntry && (
            <div className="p-3.5 rounded-xl bg-[#F6FFED] border border-[#B7EB8F] text-[#389E0D] space-y-1">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Berhasil dieksekusi &amp; tercatat sebagai &ldquo;{successEntry.label}&rdquo;</span>
              </div>
              <p className="text-[11px] text-[#237804]">
                Dihapus: {successEntry.counts.bookings} pesanan,{' '}
                {successEntry.counts.paymentTransactions} mutasi/pembayaran,{' '}
                {successEntry.counts.expenses} pengeluaran. Saldo:{' '}
                <strong>{formatRupiah(successEntry.balanceBefore)}</strong> →{' '}
                <strong>{formatRupiah(successEntry.balanceAfter)}</strong>.
              </p>
            </div>
          )}

          {activeTab === 'reset' ? (
            <form id="super-admin-reset-form" onSubmit={handleSubmit} className="space-y-4">
              {/* Live balance overview */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
                  <span className="text-[11px] text-[#8C8C8C] block">Pesanan/Booking</span>
                  <span className="text-sm font-semibold text-[#262626] tabular-nums">
                    {loading && !summary ? '...' : summary?.bookings ?? '-'}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
                  <span className="text-[11px] text-[#8C8C8C] block">Pembayaran/Mutasi</span>
                  <span className="text-sm font-semibold text-[#262626] tabular-nums">
                    {loading && !summary ? '...' : summary?.paymentTransactions ?? '-'}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
                  <span className="text-[11px] text-[#8C8C8C] block">Pengeluaran</span>
                  <span className="text-sm font-semibold text-[#262626] tabular-nums">
                    {loading && !summary ? '...' : summary?.expenses ?? '-'}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1]">
                  <span className="text-[11px] text-[#8C8C8C] block">Total Saldo Aktif</span>
                  <span className="text-sm font-semibold text-[#262626] tabular-nums">
                    {loading && !summary ? '...' : formatRupiah(summary?.totalBalance ?? 0)}
                  </span>
                </div>
              </div>

              {mode === 'selected' ? (
                <div className="p-4 rounded-xl bg-[#FFFBE6] border border-[#FFE58F] space-y-2 text-[#874D00]">
                  <p className="font-semibold text-[#AD6800]">
                    {selection?.contextLabel || 'Data Terpilih'} ({totalSelectedCount} item)
                  </p>
                  <p className="text-[11px] leading-relaxed">
                    Seluruh data yang saling terhubung (pembayaran DP/pelunasan, refund pembatalan,
                    serta mutasi kas &amp; reversal terkait) akan ikut dibersihkan otomatis dari tabel
                    aktif dan dicatat ke <strong>Riwayat Reset</strong> dengan keterangan{' '}
                    <strong>Reset by Super Admin</strong>. Nomor urut dokumen berikutnya otomatis
                    rapi menyesuaikan nomor terbesar yang tersisa (atau mulai dari 0001 jika kosong).
                  </p>
                  {selection?.previewCodes && selection.previewCodes.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {selection.previewCodes.slice(0, 12).map((code) => (
                        <span
                          key={code}
                          className="px-2 py-0.5 rounded bg-white border border-[#FFE58F] font-mono text-[10px] text-[#874D00]"
                        >
                          {code}
                        </span>
                      ))}
                      {selection.previewCodes.length > 12 && (
                        <span className="text-[10px] self-center">
                          +{selection.previewCodes.length - 12} lainnya
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="font-semibold text-[#262626]">
                    Centang kelompok data yang ingin di-reset:
                  </p>

                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#E6EBF1] hover:bg-[#FAFAFA] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={resetBookings}
                      onChange={(e) => setResetBookings(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#CF1322] focus:ring-[#CF1322]"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#262626]">
                          Pesanan, Booking List &amp; Invoice (SO / IN / BL)
                        </span>
                        <span className="font-mono text-[11px] text-[#8C8C8C]">
                          {summary?.bookings ?? 0} data
                        </span>
                      </div>
                      <p className="text-[11px] text-[#8C8C8C] mt-0.5">
                        Otomatis ikut menghapus pembayaran &amp; expense refund yang terhubung serta
                        mengembalikan kuota promo terpakai.
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#E6EBF1] hover:bg-[#FAFAFA] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={resetPayments}
                      onChange={(e) => setResetPayments(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#CF1322] focus:ring-[#CF1322]"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#262626]">
                          Riwayat Pembayaran &amp; Mutasi Kas/Bank (BY / KB)
                        </span>
                        <span className="font-mono text-[11px] text-[#8C8C8C]">
                          {summary?.paymentTransactions ?? 0} data
                        </span>
                      </div>
                      <p className="text-[11px] text-[#8C8C8C] mt-0.5">
                        Menghapus seluruh transaksi DP, pelunasan, refund, dan mutasi kas sehingga
                        saldo kembali ke saldo awal.
                      </p>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#E6EBF1] hover:bg-[#FAFAFA] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={resetExpenses}
                      onChange={(e) => setResetExpenses(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#CF1322] focus:ring-[#CF1322]"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#262626]">
                          Pengeluaran / Expense Claims (CE / CR)
                        </span>
                        <span className="font-mono text-[11px] text-[#8C8C8C]">
                          {summary?.expenses ?? 0} data
                        </span>
                      </div>
                      <p className="text-[11px] text-[#8C8C8C] mt-0.5">
                        Otomatis ikut menghapus mutasi kas keluar &amp; reversal expense terkait.
                      </p>
                    </div>
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <label className="flex items-start gap-2 p-2.5 rounded-xl border border-[#E6EBF1] hover:bg-[#FAFAFA] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={resetPromoUsage}
                        onChange={(e) => setResetPromoUsage(e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#1677FF]"
                      />
                      <div>
                        <span className="font-medium text-[#262626] block">Kuota Promo → 0</span>
                        <span className="text-[10px] text-[#8C8C8C]">
                          {summary?.promotionsWithUsage ?? 0} promo terpakai
                        </span>
                      </div>
                    </label>
                    <label className="flex items-start gap-2 p-2.5 rounded-xl border border-[#E6EBF1] hover:bg-[#FAFAFA] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={resetReviews}
                        onChange={(e) => setResetReviews(e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#1677FF]"
                      />
                      <div>
                        <span className="font-medium text-[#262626] block">Ulasan Klien</span>
                        <span className="text-[10px] text-[#8C8C8C]">
                          {summary?.reviews ?? 0} ulasan
                        </span>
                      </div>
                    </label>
                    <label className="flex items-start gap-2 p-2.5 rounded-xl border border-[#E6EBF1] hover:bg-[#FAFAFA] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={resetSchedule}
                        onChange={(e) => setResetSchedule(e.target.checked)}
                        className="mt-0.5 w-4 h-4 rounded border-slate-300 text-[#1677FF]"
                      />
                      <div>
                        <span className="font-medium text-[#262626] block">Jadwal Blokir</span>
                        <span className="text-[10px] text-[#8C8C8C]">
                          {summary?.scheduleBlocks ?? 0} tanggal
                        </span>
                      </div>
                    </label>
                  </div>
                </div>
              )}

              {/* Optional opening balance reset (DEFAULT UNCHECKED) */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-200 bg-amber-50/60 hover:bg-amber-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={resetOpeningBalances}
                  onChange={(e) => setResetOpeningBalances(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                />
                <div className="flex-1 min-w-0">
                  <span className="font-semibold text-amber-900 block">
                    Opsional: Reset saldo awal seluruh rekening kas/bank ke Rp 0
                  </span>
                  <span className="text-[11px] text-amber-800/90">
                    Saat ini total saldo awal: {formatRupiah(summary?.openingBalanceTotal ?? 0)} (
                    {summary?.cashAccounts ?? 0} rekening). Daftar rekening tetap aman dan tidak
                    dihapus.
                  </span>
                </div>
              </label>

              {/* Required Audit Reason */}
              <div>
                <label className="block font-semibold text-[#262626] mb-1.5">
                  Alasan Reset <span className="text-[#CF1322]">*</span>
                </label>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={2}
                  placeholder="Contoh: Membersihkan transaksi uji coba sebelum go-live"
                  className="w-full px-3 py-2 rounded-lg border border-[#E6EBF1] text-[#262626] placeholder:text-[#BFBFBF] focus:outline-none focus:ring-2 focus:ring-[#CF1322]/20 focus:border-[#CF1322] resize-none"
                  required
                />
              </div>

              <p className="text-[11px] text-[#8C8C8C]">
                Master data seperti Paket, Portofolio, Kategori, Jenis Acara, Add-On, Profil Studio,
                dan Akun Pengguna <strong>tidak akan dihapus</strong>.
              </p>
            </form>
          ) : (
            <div className="space-y-3">
              {loading && logs.length === 0 ? (
                <div className="py-10 text-center text-[#8C8C8C] flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Memuat riwayat reset...</span>
                </div>
              ) : logs.length === 0 ? (
                <div className="py-10 text-center text-[#8C8C8C] space-y-1">
                  <History className="w-7 h-7 mx-auto text-slate-300" />
                  <p className="font-medium text-slate-600">Belum ada riwayat reset transaksi</p>
                  <p className="text-[11px]">
                    Setiap reset oleh Super Admin akan tercatat permanen di sini.
                  </p>
                </div>
              ) : (
                logs.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3.5 rounded-xl border border-[#E6EBF1] bg-[#FAFAFA] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex px-2 py-0.5 rounded bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] text-[10px] font-semibold">
                          {entry.label || 'Reset by Super Admin'}
                        </span>
                        <span className="font-semibold text-[#262626]">{entry.scopeLabel}</span>
                      </div>
                      <span className="text-[11px] text-[#8C8C8C] tabular-nums">
                        {formatDateTimeId(entry.createdAt, tenantTimezone)}
                      </span>
                    </div>

                    <p className="text-slate-700">
                      <span className="text-[#8C8C8C]">Alasan:</span> {entry.reason}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                      <span>
                        Oleh: <strong className="text-slate-800">{entry.performedBy}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        Saldo: <strong>{formatRupiah(entry.balanceBefore)}</strong>
                        <ArrowRight className="w-3 h-3 text-[#8C8C8C]" />
                        <strong>{formatRupiah(entry.balanceAfter)}</strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-[10px]">
                      {entry.counts.bookings > 0 && (
                        <span className="px-2 py-0.5 rounded bg-white border border-[#E6EBF1] text-slate-700">
                          {entry.counts.bookings} Pesanan
                        </span>
                      )}
                      {entry.counts.paymentTransactions > 0 && (
                        <span className="px-2 py-0.5 rounded bg-white border border-[#E6EBF1] text-slate-700">
                          {entry.counts.paymentTransactions} Pembayaran/Mutasi
                        </span>
                      )}
                      {entry.counts.expenses > 0 && (
                        <span className="px-2 py-0.5 rounded bg-white border border-[#E6EBF1] text-slate-700">
                          {entry.counts.expenses} Pengeluaran
                        </span>
                      )}
                      {entry.counts.reviews > 0 && (
                        <span className="px-2 py-0.5 rounded bg-white border border-[#E6EBF1] text-slate-700">
                          {entry.counts.reviews} Ulasan
                        </span>
                      )}
                      {entry.counts.scheduleBlocks > 0 && (
                        <span className="px-2 py-0.5 rounded bg-white border border-[#E6EBF1] text-slate-700">
                          {entry.counts.scheduleBlocks} Jadwal Blokir
                        </span>
                      )}
                      {entry.resetOpeningBalances && (
                        <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800">
                          Saldo Awal → Rp 0
                        </span>
                      )}
                    </div>

                    {(entry.removedCodes?.bookings?.length > 0 ||
                      entry.removedCodes?.payments?.length > 0 ||
                      entry.removedCodes?.expenses?.length > 0) && (
                      <div className="pt-1 border-t border-[#E6EBF1] text-[10px] text-[#8C8C8C] font-mono break-all">
                        Kode:{' '}
                        {[
                          ...(entry.removedCodes.bookings || []),
                          ...(entry.removedCodes.payments || []),
                          ...(entry.removedCodes.expenses || []),
                        ]
                          .slice(0, 20)
                          .join(', ')}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#E6EBF1] bg-white flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg border border-[#E6EBF1] bg-white hover:bg-[#F5F5F5] text-slate-700 text-xs font-medium transition-colors"
          >
            Tutup
          </button>
          {activeTab === 'reset' && (
            <button
              type="submit"
              form="super-admin-reset-form"
              disabled={!canSubmit}
              className="h-9 px-4 rounded-lg bg-[#CF1322] hover:bg-[#A8071A] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-medium transition-colors inline-flex items-center gap-1.5"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RotateCcw className="w-3.5 h-3.5" />
              )}
              <span>{submitting ? 'Memproses...' : 'Eksekusi Reset by Super Admin'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
