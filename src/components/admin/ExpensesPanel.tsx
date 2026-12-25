import React, { useMemo, useState } from 'react';
import { AuthUser, CashBankAccount, ExpenseItem } from '../../types/mua';
import { formatRupiah } from '../../lib/fonnte';
import { generateNextExpenseCode, sortByNewestCodeOrDate } from '../../lib/documentCodes';
import { uploadMediaAsset } from '../../lib/imageUpload';
import { isSafeDisplayUrl } from '../../lib/safeUrl';
import { disburseRefundExpense } from '../../lib/store';
import {
  AdminFilterToolbar,
  ADMIN_SELECT_CLS,
  AdminPaginationFooter,
  PageSizeOption,
  paginateList,
} from './AdminFilterToolbar';
import { useConfirm } from '../common/ConfirmDialog';
import { RupiahInput } from '../common/RupiahInput';
import {
  Receipt,
  Plus,
  Edit,
  Trash2,
  CheckCircle2,
  Clock,
  XCircle,
  X,
  AlertCircle,
  Upload,
  ExternalLink,
  ShieldCheck,
  UserCheck,
  Eye,
  FileText,
  RotateCcw,
} from 'lucide-react';
import { SuperAdminResetModal } from './SuperAdminResetModal';

interface ExpensesPanelProps {
  expenses: ExpenseItem[];
  cashAccounts: CashBankAccount[];
  currentUser?: AuthUser | null;
  onAddExpense: (expense: ExpenseItem) => void;
  onUpdateExpense: (expense: ExpenseItem) => void;
  onDeleteExpense: (id: string) => void;
  authToken?: string;
  r2PublicDomain?: string;
  isSuperAdmin?: boolean;
  tenantId?: string;
  tenantName?: string;
  onAfterReset?: () => void | Promise<void>;
}

const EXPENSE_TYPES = [
  'Operasional Bisnis',
  'Transportasi & Kurir',
  'Pembelian Kosmetik & Bahan',
  'Honor & Gaji Tim',
  'Pemeliharaan & Maintenance',
  'Marketing & Promosi',
  'Refund Pembatalan',
  'Lainnya',
];

function isCrRefundExpense(exp?: ExpenseItem | null): boolean {
  if (!exp) return false;
  return Boolean(exp.isCancellationRefund) || exp.expenseCode.toUpperCase().startsWith('CR');
}

const ALLOWED_RECEIPT_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
]);
const MAX_RECEIPT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

function isSafeReceiptUrl(rawUrl?: string): boolean {
  return isSafeDisplayUrl(rawUrl, { allowPdfDataUrl: true });
}

export const ExpensesPanel: React.FC<ExpensesPanelProps> = ({
  expenses,
  cashAccounts,
  currentUser,
  onAddExpense,
  onUpdateExpense,
  authToken,
  isSuperAdmin = false,
  tenantId = '',
  tenantName = '',
  onAfterReset,
}) => {
  const confirm = useConfirm();
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null);
  const [detailExpense, setDetailExpense] = useState<ExpenseItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExpenseItem | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [resetModalOpen, setResetModalOpen] = useState(false);

  const canSuperAdminReset = Boolean(isSuperAdmin && authToken && tenantId);
  const isOwnerOrSuperAdmin =
    currentUser?.role === 'Owner' || currentUser?.role === 'Super Admin';
  const isAdminRole = currentUser?.role === 'Admin';

  const [formDate, setFormDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [formType, setFormType] = useState<string>(EXPENSE_TYPES[0]);
  const [formTitle, setFormTitle] = useState('');
  const [formAmount, setFormAmount] = useState<number>(0);
  const [formAccountId, setFormAccountId] = useState<string>(cashAccounts[0]?.id || '');
  const [formStatus, setFormStatus] = useState<'pending' | 'approved' | 'rejected' | 'paid'>('pending');
  const [formDesc, setFormDesc] = useState('');
  const [formReceiptUrl, setFormReceiptUrl] = useState('');
  const [formBankRef, setFormBankRef] = useState('');
  const [formRefundMethod, setFormRefundMethod] = useState<'Transfer Bank' | 'Tunai' | 'QRIS'>('Transfer Bank');
  const [formSendWa, setFormSendWa] = useState(true);
  const [isUploadingReceipt, setIsUploadingReceipt] = useState(false);
  const [isDisbursing, setIsDisbursing] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');
  const [noticeBanner, setNoticeBanner] = useState('');

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortByNewestCodeOrDate(
      expenses.filter((exp) => {
        const normalizedExpType =
          exp.expenseType === 'Operasional Studio' ? 'Operasional Bisnis' : exp.expenseType;
        const matchType = typeFilter === 'all' || normalizedExpType === typeFilter;
        const isAwaitingCr = isCrRefundExpense(exp) && exp.status === 'approved';
        const matchStatus =
          statusFilter === 'all' ||
          (statusFilter === 'awaiting_cr' ? isAwaitingCr : exp.status === statusFilter);
        const matchSearch =
          !q ||
          exp.expenseCode.toLowerCase().includes(q) ||
          exp.title.toLowerCase().includes(q) ||
          (exp.description || '').toLowerCase().includes(q) ||
          (exp.bankReference || '').toLowerCase().includes(q) ||
          (exp.linkedBookingCode || '').toLowerCase().includes(q) ||
          (exp.refundReceiptCode || '').toLowerCase().includes(q) ||
          exp.expenseType.toLowerCase().includes(q);
        return matchType && matchStatus && matchSearch;
      }),
      (exp) => exp.expenseCode
    );
  }, [expenses, typeFilter, statusFilter, searchQuery]);

  const {
    pagedItems: pagedExpenses,
    totalPages,
    currentPage,
    startIdx,
    endIdx,
  } = paginateList(filteredExpenses, pageSize, page);

  // Total amount calculated only from approved/paid expenses
  const totalExpenseAmount = useMemo(() => {
    return filteredExpenses.reduce(
      (sum, e) => sum + (e.status === 'approved' || e.status === 'paid' ? e.amount : 0),
      0
    );
  }, [filteredExpenses]);

  const openAddModal = () => {
    setEditingExpense(null);
    setFormDate(new Date().toISOString().split('T')[0]);
    setFormType(EXPENSE_TYPES[0]);
    setFormTitle('');
    setFormAmount(0);
    setFormAccountId(cashAccounts[0]?.id || '');
    // If Owner or Super Admin, automatically approved. If Admin, automatically pending.
    setFormStatus(isOwnerOrSuperAdmin ? 'approved' : 'pending');
    setFormDesc('');
    setFormReceiptUrl('');
    setFormBankRef('');
    setFormRefundMethod('Transfer Bank');
    setFormSendWa(true);
    setErrorBanner('');
    setModalOpen(true);
  };

  const openEditModal = (exp: ExpenseItem) => {
    if (exp.status === 'deleted') return;
    const isApprovedOrPaid = exp.status === 'approved' || exp.status === 'paid';
    if (!isOwnerOrSuperAdmin && isApprovedOrPaid) return;
    setEditingExpense(exp);
    setFormDate(exp.date);
    setFormType(
      exp.expenseType === 'Operasional Studio'
        ? 'Operasional Bisnis'
        : exp.expenseType || EXPENSE_TYPES[0]
    );
    setFormTitle(exp.title);
    setFormAmount(exp.amount);
    setFormAccountId(exp.cashAccountId || cashAccounts[0]?.id || '');
    setFormStatus(exp.status || 'pending');
    setFormDesc(exp.description || '');
    setFormReceiptUrl(exp.receiptUrl && isSafeReceiptUrl(exp.receiptUrl) ? exp.receiptUrl : '');
    setFormBankRef(exp.bankReference || '');
    setFormRefundMethod(exp.refundMethod || 'Transfer Bank');
    setFormSendWa(!exp.refundTransactionId);
    setErrorBanner('');
    setModalOpen(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const mime = file.type.toLowerCase();
    if (!ALLOWED_RECEIPT_MIME_TYPES.has(mime)) {
      setErrorBanner('Format file nota tidak didukung. Gunakan JPG, PNG, GIF, atau PDF.');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_RECEIPT_FILE_BYTES) {
      setErrorBanner('Ukuran file nota maksimal 5 MB.');
      e.target.value = '';
      return;
    }
    setErrorBanner('');

    if (mime.startsWith('image/')) {
      setIsUploadingReceipt(true);
      try {
        const uploaded = await uploadMediaAsset(file, {
          folder: 'receipts',
          maxWidth: 1400,
          quality: 0.85,
          preserveTransparency: true,
          authToken,
        });
        setFormReceiptUrl(uploaded.url);
      } catch (err: unknown) {
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'Gagal mengunggah gambar nota. Silakan coba lagi.'
        );
      } finally {
        setIsUploadingReceipt(false);
        e.target.value = '';
      }
      return;
    }

    // PDF documents (non-image) remain supported directly
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && isSafeReceiptUrl(reader.result)) {
        setFormReceiptUrl(reader.result);
      } else {
        setErrorBanner('File nota tidak dapat dibaca atau format tidak valid.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleApproveFromModal = async (markPaid = false) => {
    if (!editingExpense || !isOwnerOrSuperAdmin) return;
    const selectedAccount = cashAccounts.find((a) => a.id === formAccountId);
    const ok = await confirm({
      title: markPaid
        ? `Setujui & Bayar "${formTitle.trim() || editingExpense.title}"?`
        : `Setujui Pengeluaran "${formTitle.trim() || editingExpense.title}"?`,
      description: markPaid
        ? `Pengeluaran sebesar ${formatRupiah(Number(formAmount) || 0)} akan ditandai Lunas (Paid) dan langsung memotong saldo akun ${selectedAccount?.name || 'Kas/Bank'}.`
        : `Pengeluaran sebesar ${formatRupiah(Number(formAmount) || 0)} akan berstatus Disetujui (Approved). Saldo kas/bank baru terpotong saat status diubah menjadi Dibayar / Lunas (Paid).`,
      confirmLabel: markPaid ? 'Ya, Setujui & Bayar' : 'Ya, Setujui',
      cancelLabel: 'Tidak',
      variant: 'primary',
    });
    if (!ok) return;
    const nowIso = new Date().toISOString();
    const updated: ExpenseItem = {
      ...editingExpense,
      date: formDate,
      expenseType: formType,
      title: formTitle.trim(),
      amount: Number(formAmount),
      cashAccountId: formAccountId || undefined,
      accountName: selectedAccount?.name || undefined,
      status: markPaid ? 'paid' : 'approved',
      description: formDesc.trim(),
      receiptUrl: formReceiptUrl && isSafeReceiptUrl(formReceiptUrl) ? formReceiptUrl : undefined,
      approvedBy: editingExpense.approvedBy || currentUser?.name || 'Owner',
      approvedAt: editingExpense.approvedAt || nowIso,
      ...(markPaid
        ? {
            paidBy: currentUser?.name || 'Owner',
            paidAt: nowIso,
            cashTransactionId: `tx_exp_${editingExpense.id}`,
          }
        : {}),
    };
    onUpdateExpense(updated);
    setModalOpen(false);
    setNoticeBanner(
      markPaid
        ? `Pengeluaran ${updated.expenseCode} ditandai Dibayar (Paid). Mutasi kas keluar otomatis dicatat.`
        : `Pengeluaran ${updated.expenseCode} disetujui (Approved). Ubah ke Paid saat dana dibayarkan untuk memotong kas.`
    );
    setTimeout(() => setNoticeBanner(''), 7000);
  };

  const handleRejectFromModal = async () => {
    if (!editingExpense || !isOwnerOrSuperAdmin) return;
    const ok = await confirm({
      title: `Tolak Pengeluaran "${formTitle.trim() || editingExpense.title}"?`,
      description: 'Pengajuan pengeluaran ini akan ditandai sebagai Ditolak.',
      confirmLabel: 'Ya, Tolak',
      cancelLabel: 'Tidak',
      variant: 'danger',
    });
    if (!ok) return;
    const selectedAccount = cashAccounts.find((a) => a.id === formAccountId);
    const updated: ExpenseItem = {
      ...editingExpense,
      date: formDate,
      expenseType: formType,
      title: formTitle.trim(),
      amount: Number(formAmount),
      cashAccountId: formAccountId || undefined,
      accountName: selectedAccount?.name || undefined,
      status: 'rejected',
      description: formDesc.trim(),
      receiptUrl: formReceiptUrl && isSafeReceiptUrl(formReceiptUrl) ? formReceiptUrl : undefined,
      approvedBy: currentUser?.name || 'Owner',
      approvedAt: new Date().toISOString(),
    };
    onUpdateExpense(updated);
    setModalOpen(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner('');

    const isEditingCr = isCrRefundExpense(editingExpense);
    if (isEditingCr && editingExpense) {
      if (!isOwnerOrSuperAdmin) {
        setErrorBanner('Pencairan refund (CR) hanya dapat dilakukan oleh Owner atau Super Admin.');
        return;
      }
      if (!authToken) {
        setErrorBanner('Sesi login diperlukan. Silakan masuk ulang.');
        return;
      }
      const safeReceipt =
        formReceiptUrl && isSafeReceiptUrl(formReceiptUrl) ? formReceiptUrl : '';
      const cleanRef = formBankRef.trim();
      if (!safeReceipt) {
        setErrorBanner('Bukti transfer refund wajib diunggah sebelum menyimpan.');
        return;
      }
      if (cleanRef.length < 2) {
        setErrorBanner('Nomor referensi bank wajib diisi.');
        return;
      }
      if (!formAccountId) {
        setErrorBanner('Pilih akun Kas / Bank sumber pencairan refund.');
        return;
      }

      const alreadyPaid = editingExpense.status === 'paid' && Boolean(editingExpense.refundTransactionId);
      const ok = await confirm({
        title: alreadyPaid
          ? `Perbarui Bukti Transfer ${editingExpense.expenseCode}?`
          : `Simpan Bukti Transfer & Potong Kas (${editingExpense.expenseCode})?`,
        description: alreadyPaid
          ? `Data referensi bank (${cleanRef}) dan bukti transfer pada kuitansi ${editingExpense.refundReceiptCode || 'RF'} akan diperbarui tanpa memotong saldo kas dua kali.`
          : `Refund sebesar ${formatRupiah(editingExpense.amount)} akan tercatat keluar dari kas/bank (${cashAccounts.find((a) => a.id === formAccountId)?.name || 'Kas'}) dengan referensi bank ${cleanRef}.`,
        confirmLabel: alreadyPaid ? 'Ya, Perbarui' : 'Ya, Simpan & Potong Kas',
        cancelLabel: 'Tidak',
        variant: 'primary',
      });
      if (!ok) return;

      setIsDisbursing(true);
      try {
        const res = await disburseRefundExpense({
          authToken,
          expenseId: editingExpense.id,
          receiptUrl: safeReceipt,
          bankReference: cleanRef,
          cashAccountId: formAccountId,
          refundMethod: formRefundMethod,
          date: formDate,
          description: formDesc.trim(),
          sendWhatsApp: formSendWa,
        });
        if (!res.ok) {
          setErrorBanner(res.error || 'Gagal menyimpan bukti transfer refund.');
          return;
        }
        setModalOpen(false);
        setNoticeBanner(
          alreadyPaid
            ? `Bukti transfer & referensi bank untuk ${editingExpense.expenseCode} berhasil diperbarui.`
            : `Refund ${editingExpense.expenseCode} selesai dicairkan (Kuitansi Kas: ${res.refundTransaction?.receiptCode || '-'}). Saldo kas/bank telah terpotong.`
        );
        setTimeout(() => setNoticeBanner(''), 8000);
      } finally {
        setIsDisbursing(false);
      }
      return;
    }

    if (!formTitle.trim()) {
      setErrorBanner('Judul / keperluan pengeluaran wajib diisi.');
      return;
    }
    if (!formAmount || formAmount <= 0) {
      setErrorBanner('Nominal pengeluaran harus lebih besar dari 0.');
      return;
    }

    const selectedAccount = cashAccounts.find((a) => a.id === formAccountId);
    const safeReceipt =
      formReceiptUrl && isSafeReceiptUrl(formReceiptUrl) ? formReceiptUrl : undefined;

    if (editingExpense) {
      if (
        !isOwnerOrSuperAdmin &&
        (editingExpense.status === 'approved' || editingExpense.status === 'paid')
      ) {
        setErrorBanner(
          'Pengeluaran yang sudah disetujui hanya dapat diubah oleh Owner atau Super Admin.'
        );
        return;
      }
      // If admin edits a non-approved expense, preserve its previous status (never self-approve)
      const effectiveStatus: ExpenseItem['status'] = !isOwnerOrSuperAdmin
        ? editingExpense.status === 'rejected'
          ? 'rejected'
          : 'pending'
        : formStatus;

      const nowIso = new Date().toISOString();
      const isNowApprovedOrPaid = effectiveStatus === 'approved' || effectiveStatus === 'paid';
      const wasApprovedOrPaid =
        editingExpense.status === 'approved' || editingExpense.status === 'paid';
      const updated: ExpenseItem = {
        ...editingExpense,
        date: formDate,
        expenseType: formType,
        title: formTitle.trim(),
        amount: Number(formAmount),
        cashAccountId: formAccountId || undefined,
        accountName: selectedAccount?.name || undefined,
        status: effectiveStatus,
        description: formDesc.trim(),
        receiptUrl: safeReceipt,
        approvedBy: isNowApprovedOrPaid
          ? wasApprovedOrPaid && editingExpense.approvedBy
            ? editingExpense.approvedBy
            : currentUser?.name || 'Owner'
          : undefined,
        approvedAt: isNowApprovedOrPaid
          ? wasApprovedOrPaid && editingExpense.approvedAt
            ? editingExpense.approvedAt
            : nowIso
          : undefined,
        paidBy:
          effectiveStatus === 'paid'
            ? editingExpense.status === 'paid' && editingExpense.paidBy
              ? editingExpense.paidBy
              : currentUser?.name || 'Owner'
            : undefined,
        paidAt:
          effectiveStatus === 'paid'
            ? editingExpense.status === 'paid' && editingExpense.paidAt
              ? editingExpense.paidAt
              : nowIso
            : undefined,
        cashTransactionId: effectiveStatus === 'paid' ? `tx_exp_${editingExpense.id}` : undefined,
      };
      onUpdateExpense(updated);
      if (effectiveStatus === 'paid' && editingExpense.status !== 'paid') {
        setNoticeBanner(
          `Pengeluaran ${updated.expenseCode} berstatus Lunas (Paid). Saldo kas/bank (${selectedAccount?.name || 'Kas'}) otomatis terpotong.`
        );
        setTimeout(() => setNoticeBanner(''), 7000);
      } else if (editingExpense.status === 'paid' && effectiveStatus !== 'paid') {
        setNoticeBanner(
          `Status ${updated.expenseCode} diubah dari Paid. Mutasi kas keluar tertaut otomatis dibatalkan.`
        );
        setTimeout(() => setNoticeBanner(''), 7000);
      }
    } else {
      // Role admin => otomatis status pending, Owner/Super Admin => sesuai pilihan (default approved)
      const initialStatus: ExpenseItem['status'] = isOwnerOrSuperAdmin ? formStatus : 'pending';
      const nowIso = new Date().toISOString();
      const expenseId = `exp-${Date.now()}`;
      const expenseCode = generateNextExpenseCode(expenses, formDate);

      const newExpense: ExpenseItem = {
        id: expenseId,
        expenseCode,
        date: formDate,
        expenseType: formType,
        title: formTitle.trim(),
        amount: Number(formAmount),
        cashAccountId: formAccountId || undefined,
        accountName: selectedAccount?.name || undefined,
        status: initialStatus,
        description: formDesc.trim(),
        receiptUrl: safeReceipt,
        submittedBy: currentUser?.name || (isAdminRole ? 'Admin' : 'Owner'),
        submittedByRole: currentUser?.role || (isAdminRole ? 'Admin' : 'Owner'),
        approvedBy:
          initialStatus === 'approved' || initialStatus === 'paid'
            ? currentUser?.name || 'Owner'
            : undefined,
        approvedAt:
          initialStatus === 'approved' || initialStatus === 'paid' ? nowIso : undefined,
        paidBy: initialStatus === 'paid' ? currentUser?.name || 'Owner' : undefined,
        paidAt: initialStatus === 'paid' ? nowIso : undefined,
        cashTransactionId: initialStatus === 'paid' ? `tx_exp_${expenseId}` : undefined,
        createdAt: nowIso,
      };
      onAddExpense(newExpense);
      if (initialStatus === 'paid') {
        setNoticeBanner(
          `Pengeluaran ${expenseCode} berhasil dicatat Lunas (Paid). Saldo kas/bank (${selectedAccount?.name || 'Kas'}) otomatis terpotong.`
        );
        setTimeout(() => setNoticeBanner(''), 7000);
      }
    }
    setModalOpen(false);
  };

  const hasFilters = Boolean(searchQuery.trim() || typeFilter !== 'all' || statusFilter !== 'all');

  return (
    <div className="space-y-4">
      <AdminFilterToolbar
        searchValue={searchQuery}
        onSearchChange={(val) => {
          setSearchQuery(val);
          setPage(1);
        }}
        searchPlaceholder="Cari kode pengeluaran, judul, atau keterangan..."
        filters={
          <>
            <select
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(1);
              }}
              className={ADMIN_SELECT_CLS}
              aria-label="Filter Jenis Pengeluaran"
            >
              <option value="all">Semua Jenis Pengeluaran</option>
              {EXPENSE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className={ADMIN_SELECT_CLS}
              aria-label="Filter Status"
            >
              <option value="all">Semua Status</option>
              <option value="awaiting_cr">Menunggu Transfer Refund (CR)</option>
              <option value="pending">Menunggu Persetujuan (Pending)</option>
              <option value="approved">Disetujui</option>
              <option value="paid">Lunas / Kas Terpotong</option>
              <option value="rejected">Ditolak</option>
              <option value="deleted">Dihapus (Audit)</option>
            </select>
          </>
        }
        pageSize={pageSize}
        onPageSizeChange={(sz) => {
          setPageSize(sz);
          setPage(1);
        }}
        hasActiveFilters={hasFilters}
        onReset={() => {
          setSearchQuery('');
          setTypeFilter('all');
          setStatusFilter('all');
          setPage(1);
        }}
        actions={
          <button
            type="button"
            onClick={openAddModal}
            className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5 shadow-xs transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Klaim Pengeluaran</span>
          </button>
        }
        actionsRight={
          <span className="tabular-nums">
            Disetujui / Lunas: <strong className="text-[#262626]">{formatRupiah(totalExpenseAmount)}</strong>
          </span>
        }
      />

      {noticeBanner && (
        <div className="p-3 rounded-xl bg-[#F6FFED] border border-[#B7EB8F] text-[#389E0D] text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{noticeBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setNoticeBanner('')}
            className="p-0.5 hover:bg-[#D9F7BE] rounded"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {canSuperAdminReset && selectedIds.length > 0 && (
        <div className="p-3 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] text-xs flex flex-wrap items-center justify-between gap-2">
          <span className="text-[#CF1322] font-medium">
            <strong>{selectedIds.length}</strong> pengeluaran dipilih untuk reset terhubung (ikut
            membersihkan mutasi kas &amp; reversal terkait).
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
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
              <span>Reset Pilihan ({selectedIds.length}) · Super Admin</span>
            </button>
          </div>
        </div>
      )}

      {/* Expenses Data Table */}
      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-800">
            <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
              <tr>
                {canSuperAdminReset && (
                  <th className="p-3.5 w-10 text-center">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua pengeluaran di halaman ini"
                      checked={
                        pagedExpenses.length > 0 &&
                        pagedExpenses.every((item) => selectedIds.includes(item.id))
                      }
                      onChange={(e) => {
                        const pageIds = pagedExpenses.map((item) => item.id);
                        if (e.target.checked) {
                          setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
                        } else {
                          setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
                        }
                      }}
                      className="w-4 h-4 rounded border-slate-300 text-[#CF1322] focus:ring-[#CF1322] cursor-pointer"
                    />
                  </th>
                )}
                <th className="p-3.5">Kode / Tanggal</th>
                <th className="p-3.5">Jenis Pengeluaran</th>
                <th className="p-3.5">Keperluan &amp; Keterangan</th>
                <th className="p-3.5">Diajukan Oleh</th>
                <th className="p-3.5">Akun Kas</th>
                <th className="p-3.5">Nominal</th>
                <th className="p-3.5 text-center">Status</th>
                <th className="p-3.5 text-center">Bukti Nota</th>
                <th className="p-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {pagedExpenses.map((exp) => {
                const account = cashAccounts.find((a) => a.id === exp.cashAccountId);
                const isPending = exp.status === 'pending';
                const isDeleted = exp.status === 'deleted';
                const isCr = isCrRefundExpense(exp);
                const isAwaitingCrTransfer = isCr && exp.status === 'approved';
                const isCrPaid = isCr && exp.status === 'paid';
                const isRowSelected = selectedIds.includes(exp.id);

                return (
                  <tr
                    key={exp.id}
                    className={
                      isRowSelected
                        ? 'bg-[#FFF1F0]/45 hover:bg-[#FFF1F0]/70 transition-colors'
                        : isDeleted
                        ? 'bg-slate-50/70 opacity-80 hover:bg-slate-100/70 transition-colors'
                        : 'hover:bg-[#FAFAFA] transition-colors'
                    }
                  >
                    {canSuperAdminReset && (
                      <td className="p-3.5 w-10 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Pilih ${exp.expenseCode}`}
                          checked={isRowSelected}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds((prev) =>
                                prev.includes(exp.id) ? prev : [...prev, exp.id]
                              );
                            } else {
                              setSelectedIds((prev) => prev.filter((id) => id !== exp.id));
                            }
                          }}
                          className="w-4 h-4 rounded border-slate-300 text-[#CF1322] focus:ring-[#CF1322] cursor-pointer"
                        />
                      </td>
                    )}
                    <td className="p-3.5">
                      <div
                        className={`font-mono font-semibold text-xs ${
                          isDeleted ? 'text-slate-500 line-through' : 'text-[#1677FF]'
                        }`}
                      >
                        {exp.expenseCode}
                      </div>
                      <div className="text-[11px] text-[#8C8C8C]">{exp.date}</div>
                      {isDeleted && exp.reversalTransactionId ? (
                        <div className="text-[10px] font-mono font-semibold text-[#AD6800] mt-0.5">
                          Reversal (Audit)
                        </div>
                      ) : exp.refundReceiptCode ? (
                        <div className="text-[10px] font-mono font-semibold text-[#389E0D] mt-0.5">
                          Kas: {exp.refundReceiptCode}
                        </div>
                      ) : !isCr && exp.status === 'paid' ? (
                        <div className="text-[10px] font-mono font-semibold text-[#389E0D] mt-0.5">
                          Kas Terpotong
                        </div>
                      ) : null}
                    </td>
                    <td className="p-3.5 font-medium text-[#262626]">
                      {exp.expenseType}
                      {exp.linkedBookingCode && (
                        <div className="text-[10.5px] font-mono text-[#8C8C8C] mt-0.5">
                          Ref: {exp.linkedBookingCode}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5 max-w-xs">
                      <div
                        className={`font-semibold line-clamp-1 ${
                          isDeleted ? 'text-slate-500 line-through' : 'text-[#262626]'
                        }`}
                      >
                        {exp.title}
                      </div>
                      {exp.bankReference && (
                        <div className="text-[10.5px] font-semibold text-[#0958D9] mt-0.5">
                          Ref Bank: {exp.bankReference}
                        </div>
                      )}
                      {isDeleted && exp.deletedReason ? (
                        <div className="text-[11px] text-slate-500 line-clamp-1 mt-0.5">
                          Alasan hapus: {exp.deletedReason}
                        </div>
                      ) : exp.description ? (
                        <div className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">{exp.description}</div>
                      ) : null}
                    </td>
                    <td className="p-3.5 text-slate-600 text-xs">
                      <div className="font-medium text-[#262626]">{exp.submittedBy || 'Admin'}</div>
                      <div className="text-[10px] text-[#8C8C8C] capitalize">
                        {exp.submittedByRole || 'Admin'}
                      </div>
                    </td>
                    <td className="p-3.5 text-slate-600 text-xs">
                      {account?.name || exp.accountName || 'Kas Tunai'}
                    </td>
                    <td className="p-3.5">
                      <div
                        className={`financial-amount font-bold tabular-nums ${
                          isDeleted ? 'text-slate-400 line-through' : 'text-[#CF1322]'
                        }`}
                      >
                        {formatRupiah(exp.amount)}
                      </div>
                    </td>
                    <td className="p-3.5 text-center">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium ${
                          isDeleted
                            ? 'bg-slate-100 text-slate-600 border border-slate-300'
                            : isCrPaid || exp.status === 'paid'
                            ? 'bg-[#F6FFED] text-[#389E0D] border border-[#B7EB8F]'
                            : isAwaitingCrTransfer || exp.status === 'pending'
                            ? 'bg-[#FFFBE6] text-[#AD6800] border border-[#FFE58F]'
                            : exp.status === 'approved'
                            ? 'bg-[#E6F4FF] text-[#0958D9] border border-[#91CAFF]'
                            : 'bg-[#FFF1F0] text-[#CF1322] border border-[#FFA39E]'
                        }`}
                      >
                        {isDeleted ? (
                          <Trash2 className="w-3 h-3" />
                        ) : isAwaitingCrTransfer || exp.status === 'pending' ? (
                          <Clock className="w-3 h-3" />
                        ) : exp.status === 'rejected' ? (
                          <XCircle className="w-3 h-3" />
                        ) : (
                          <CheckCircle2 className="w-3 h-3" />
                        )}
                        <span>
                          {isDeleted
                            ? 'Dihapus'
                            : isAwaitingCrTransfer
                            ? 'Menunggu Transfer'
                            : isCrPaid
                            ? 'Lunas (Kas Terpotong)'
                            : exp.status === 'paid'
                            ? 'Dibayar'
                            : exp.status === 'approved'
                            ? 'Disetujui'
                            : exp.status === 'pending'
                            ? 'Pending'
                            : 'Ditolak'}
                        </span>
                      </span>
                    </td>
                    <td className="p-3.5 text-center">
                      {exp.receiptUrl && isSafeReceiptUrl(exp.receiptUrl) ? (
                        <a
                          href={exp.receiptUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#E6F4FF] hover:bg-[#BAE7FF] text-[#1677FF] text-[11px] font-medium transition-colors"
                          title="Lihat Bukti Nota"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                          <span>Nota</span>
                        </a>
                      ) : (
                        <span className="text-[11px] text-[#BFBFBF] italic">Tanpa Nota</span>
                      )}
                    </td>
                    <td className="p-3.5 text-right">
                      {(() => {
                        const isApprovedLocked =
                          !isOwnerOrSuperAdmin &&
                          (exp.status === 'approved' || exp.status === 'paid');
                        const isEditLocked = isDeleted || isApprovedLocked;
                        const isDeleteLocked = isDeleted || isApprovedLocked || isCr;
                        return (
                          <div className="inline-flex items-center gap-1 justify-end">
                            <button
                              type="button"
                              onClick={() => setDetailExpense(exp)}
                              className="p-1.5 rounded-md text-slate-600 hover:text-[#1677FF] hover:bg-[#E6F4FF] transition-colors"
                              title="Lihat Detail & Bukti Nota"
                              aria-label={`Lihat detail pengeluaran ${exp.expenseCode}`}
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={isEditLocked}
                              onClick={() => openEditModal(exp)}
                              className={`p-1.5 rounded-md transition-colors ${
                                isEditLocked
                                  ? 'text-[#BFBFBF] cursor-not-allowed'
                                  : isAwaitingCrTransfer && isOwnerOrSuperAdmin
                                  ? 'text-[#AD6800] bg-[#FFFBE6] border border-[#FFE58F] hover:bg-[#FFF1B8]'
                                  : isPending && isOwnerOrSuperAdmin
                                  ? 'text-[#1677FF] bg-[#E6F4FF] hover:bg-[#BAE7FF]'
                                  : 'text-slate-600 hover:text-[#1677FF] hover:bg-[#F5F5F5]'
                              }`}
                              title={
                                isDeleted
                                  ? 'Pengeluaran yang sudah dihapus bersifat arsip audit dan tidak dapat diubah'
                                  : isApprovedLocked
                                  ? 'Sudah disetujui — hanya Owner/Super Admin yang dapat mengubah'
                                  : isAwaitingCrTransfer && isOwnerOrSuperAdmin
                                  ? 'Klik Edit untuk Upload Bukti Transfer & Referensi Bank (Potong Kas)'
                                  : isPending && isOwnerOrSuperAdmin
                                  ? 'Klik Edit untuk Menyetujui / Membayar'
                                  : 'Ubah / Review Pengeluaran'
                              }
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={isDeleteLocked}
                              onClick={() => {
                                if (isDeleteLocked) return;
                                setDeleteTarget(exp);
                                setDeleteReason('');
                              }}
                              className={`p-1.5 rounded-md transition-colors ${
                                isDeleteLocked
                                  ? 'text-[#BFBFBF] cursor-not-allowed'
                                  : 'text-[#8C8C8C] hover:text-[#CF1322] hover:bg-[#FFF1F0]'
                              }`}
                              title={
                                isDeleted
                                  ? 'Pengeluaran ini sudah dihapus (arsip audit)'
                                  : isCr
                                  ? 'Dokumen refund pembatalan (CR) terhubung ke booking dan tidak dapat dihapus'
                                  : isApprovedLocked
                                  ? 'Sudah disetujui — hanya Owner/Super Admin yang dapat menghapus'
                                  : 'Hapus Pengeluaran (Berjejak Audit)'
                              }
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })()}
                    </td>
                  </tr>
                );
              })}
              {filteredExpenses.length === 0 && (
                <tr>
                  <td colSpan={canSuperAdminReset ? 10 : 9} className="p-8 text-center text-[#8C8C8C]">
                    {hasFilters
                      ? 'Tidak ada data pengeluaran yang cocok dengan filter.'
                      : 'Belum ada data pengeluaran (klaim expense).'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <AdminPaginationFooter
          totalItems={filteredExpenses.length}
          startIdx={startIdx}
          endIdx={endIdx}
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={setPage}
        />
      </div>

      {/* Add / Edit Expense Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-lg w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs my-auto">
            <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3">
              <div>
                <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">
                  {isCrRefundExpense(editingExpense)
                    ? 'Pencairan Refund Pembatalan (CR)'
                    : editingExpense
                    ? 'Edit Klaim Pengeluaran'
                    : 'Buat Klaim Pengeluaran Baru'}
                </h4>
                {editingExpense && (
                  <p className="text-[11px] text-[#8C8C8C] font-mono mt-0.5">
                    {editingExpense.expenseCode}
                    {editingExpense.linkedBookingCode ? ` · Booking ${editingExpense.linkedBookingCode}` : ''}
                    {' · '}Diajukan oleh {editingExpense.submittedBy || 'Admin'}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4">
              {errorBanner && (
                <div className="p-3 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorBanner}</span>
                </div>
              )}

              {/* Owner / Super Admin Approval Action Banner (when editing a pending expense) */}
              {editingExpense && editingExpense.status === 'pending' && isOwnerOrSuperAdmin && (
                <div className="p-3.5 bg-[#FFFBE6] border border-[#FFE58F] rounded-xl flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[#AD6800]">
                    <ShieldCheck className="w-5 h-5 text-[#D48806] shrink-0" />
                    <div>
                      <p className="font-semibold text-xs text-[#874D00]">Persetujuan Owner / Super Admin</p>
                      <p className="text-[11px] text-[#AD6800]">
                        Klik <strong>Setujui</strong> (belum potong kas) atau <strong>Setujui &amp; Bayar</strong> (status Paid, langsung memotong kas).
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                    <button
                      type="button"
                      onClick={() => handleApproveFromModal(false)}
                      className="px-2.5 py-1.5 bg-white border border-[#B7EB8F] hover:bg-[#F6FFED] text-[#389E0D] rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Setujui</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApproveFromModal(true)}
                      className="px-3 py-1.5 bg-[#389E0D] hover:bg-[#237804] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors shadow-xs"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Setujui &amp; Bayar</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleRejectFromModal}
                      className="px-2.5 py-1.5 bg-white border border-[#FFA39E] hover:bg-[#FFF1F0] text-[#CF1322] rounded-lg text-xs font-medium transition-colors"
                    >
                      Tolak
                    </button>
                  </div>
                </div>
              )}

              {/* Notice for Admin user creating a new transaction */}
              {!editingExpense && isAdminRole && (
                <div className="p-3 bg-[#E6F4FF] border border-[#91CAFF] rounded-xl text-[#0958D9] flex items-start gap-2 text-xs">
                  <Clock className="w-4 h-4 text-[#1677FF] shrink-0 mt-0.5" />
                  <span>
                    Sebagai <strong>Admin</strong>, transaksi pengeluaran yang dibuat akan otomatis berstatus <strong>Pending</strong> dan menunggu persetujuan (approval) dari <strong>Owner / Super Admin</strong>.
                  </span>
                </div>
              )}

              {/* Notice for Owner user creating a new transaction */}
              {!editingExpense && isOwnerOrSuperAdmin && (
                <div className="p-3 bg-[#F6FFED] border border-[#B7EB8F] rounded-xl text-[#389E0D] flex items-start gap-2 text-xs">
                  <CheckCircle2 className="w-4 h-4 text-[#52C41A] shrink-0 mt-0.5" />
                  <span>
                    Saldo kas/bank otomatis terpotong hanya ketika status dipilih <strong>Dibayar / Lunas (Paid)</strong>. Status <strong>Disetujui (Approved)</strong> belum memotong saldo kas.
                  </span>
                </div>
              )}

              {isCrRefundExpense(editingExpense) && editingExpense && (
                <div className="p-3.5 bg-[#FFFBE6] border border-[#FFE58F] rounded-xl text-[#AD6800] text-[11.5px] space-y-1">
                  <p className="font-semibold text-[#874D00]">
                    {editingExpense.status === 'paid'
                      ? `Sudah Ditransfer · Kuitansi Kas: ${editingExpense.refundReceiptCode || '-'}`
                      : 'Wajib Upload Bukti Transfer & Referensi Bank'}
                  </p>
                  <p>
                    {editingExpense.status === 'paid'
                      ? 'Saldo kas sudah terpotong. Menyimpan perubahan hanya akan memperbarui bukti transfer dan nomor referensi bank.'
                      : 'Saldo Kas / Bank belum terpotong. Setelah bukti transfer dan nomor referensi bank diunggah & disimpan, sistem otomatis mencatat kas keluar (RF...).'}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Tanggal *</label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-xl text-[#262626] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Jenis Pengeluaran *</label>
                  <select
                    disabled={isCrRefundExpense(editingExpense)}
                    value={formType}
                    onChange={(e) => setFormType(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-xl text-[#262626] bg-white disabled:bg-[#FAFAFA] disabled:text-[#8C8C8C] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                  >
                    {EXPENSE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#595959] mb-1">Judul / Keperluan Pengeluaran *</label>
                <input
                  type="text"
                  required
                  disabled={isCrRefundExpense(editingExpense)}
                  placeholder="Contoh: Pembelian Perlengkapan & Bahan Operasional"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-xl text-[#262626] disabled:bg-[#FAFAFA] disabled:text-[#8C8C8C] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Nominal (Rp) *</label>
                  <RupiahInput
                    required
                    zeroAsEmpty
                    disabled={isCrRefundExpense(editingExpense)}
                    placeholder="350.000"
                    value={formAmount}
                    onValueChange={(val) => setFormAmount(val === '' ? 0 : val)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-xl text-[#262626] font-semibold financial-amount disabled:bg-[#FAFAFA] disabled:text-[#8C8C8C] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Sumber Akun Kas / Bank *</label>
                  <select
                    required={isCrRefundExpense(editingExpense)}
                    value={formAccountId}
                    onChange={(e) => setFormAccountId(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-xl text-[#262626] bg-white focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                  >
                    {!isCrRefundExpense(editingExpense) && (
                      <option value="">Kas Tunai / Umum</option>
                    )}
                    {isCrRefundExpense(editingExpense) && cashAccounts.length === 0 && (
                      <option value="">Tidak ada akun kas/bank</option>
                    )}
                    {cashAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.type === 'bank' ? 'Bank' : 'Kas'})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {isCrRefundExpense(editingExpense) ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">Metode Refund *</label>
                    <select
                      value={formRefundMethod}
                      onChange={(e) =>
                        setFormRefundMethod(e.target.value as 'Transfer Bank' | 'Tunai' | 'QRIS')
                      }
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-xl text-[#262626] bg-white focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                    >
                      <option value="Transfer Bank">Transfer Bank</option>
                      <option value="Tunai">Tunai</option>
                      <option value="QRIS">QRIS</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">
                      Nomor Referensi Bank *
                    </label>
                    <input
                      type="text"
                      required
                      value={formBankRef}
                      onChange={(e) => setFormBankRef(e.target.value)}
                      placeholder="Contoh: TRF-20261222-88412"
                      className="w-full px-3 py-2 border border-[#91CAFF] rounded-xl text-[#262626] font-mono focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Status Pengeluaran</label>
                  {isOwnerOrSuperAdmin ? (
                    <div className="space-y-1.5">
                      <select
                        value={formStatus}
                        onChange={(e) =>
                          setFormStatus(
                            e.target.value as 'pending' | 'approved' | 'rejected' | 'paid'
                          )
                        }
                        className="w-full px-3 py-2 border border-[#E6EBF1] rounded-xl text-[#262626] bg-white focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                      >
                        <option value="paid">Dibayar / Lunas — Potong Kas (Paid)</option>
                        <option value="approved">Disetujui — Belum Dibayar (Approved)</option>
                        <option value="pending">Menunggu Persetujuan (Pending)</option>
                        <option value="rejected">Ditolak (Rejected)</option>
                      </select>
                      <p className="text-[11px] text-[#8C8C8C]">
                        {formStatus === 'paid'
                          ? 'Mutasi kas keluar otomatis tercatat dan mengurangi saldo akun kas/bank terpilih.'
                          : 'Belum memotong saldo kas/bank sampai status diubah menjadi Dibayar / Lunas (Paid).'}
                      </p>
                    </div>
                  ) : (
                    <div className="px-3 py-2 border border-[#E6EBF1] rounded-xl bg-[#FAFAFA] text-slate-700 font-medium flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        {formStatus === 'approved' || formStatus === 'paid' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#389E0D]" />
                        ) : formStatus === 'rejected' ? (
                          <XCircle className="w-3.5 h-3.5 text-[#CF1322]" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-[#AD6800]" />
                        )}
                        <span>
                          {formStatus === 'paid'
                            ? 'Dibayar / Lunas (Paid)'
                            : formStatus === 'approved'
                            ? 'Disetujui (Approved)'
                            : formStatus === 'rejected'
                            ? 'Ditolak (Rejected)'
                            : 'Pending (Menunggu Persetujuan Owner)'}
                        </span>
                      </span>
                      <span className="text-[10px] text-[#8C8C8C]">Hanya Owner yang dapat mengubah</span>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block font-semibold text-[#595959] mb-1">Keterangan / Catatan Tambahan</label>
                <textarea
                  rows={2}
                  placeholder="Catatan pembelian atau rincian vendor..."
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-xl text-[#262626] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  {isCrRefundExpense(editingExpense)
                    ? 'Upload Bukti Transfer Refund *'
                    : 'Upload Bukti Nota / Kuitansi'}
                </label>
                <div className="flex items-center gap-3">
                  <label
                    className={`flex-1 px-3 py-2 border border-dashed rounded-xl bg-[#FAFAFA] text-slate-600 text-center flex items-center justify-center gap-2 transition-colors ${
                      isCrRefundExpense(editingExpense) && !formReceiptUrl
                        ? 'border-[#FAAD14] hover:border-[#D48806]'
                        : 'border-[#D9D9D9] hover:border-[#1677FF]'
                    } ${isUploadingReceipt ? 'opacity-60 cursor-wait' : 'cursor-pointer'}`}
                  >
                    <Upload className="w-4 h-4 text-[#1677FF]" />
                    <span>
                      {isUploadingReceipt
                        ? 'Mengunggah file nota...'
                        : formReceiptUrl
                        ? 'Ganti File Bukti'
                        : isCrRefundExpense(editingExpense)
                        ? 'Pilih Bukti Transfer (Wajib)'
                        : 'Pilih Gambar / PDF Nota'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
                      disabled={isUploadingReceipt}
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                  {formReceiptUrl && isSafeReceiptUrl(formReceiptUrl) && (
                    <a
                      href={formReceiptUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-2 bg-[#E6F4FF] text-[#1677FF] rounded-xl text-xs font-medium inline-flex items-center gap-1 shrink-0"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Lihat Bukti</span>
                    </a>
                  )}
                </div>
              </div>

              {isCrRefundExpense(editingExpense) && editingExpense?.status !== 'paid' && (
                <label className="inline-flex items-center gap-2 text-xs text-[#595959] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formSendWa}
                    onChange={(e) => setFormSendWa(e.target.checked)}
                    className="accent-[#1677FF]"
                  />
                  <span>Kirim notifikasi WhatsApp bukti transfer refund ke Client &amp; Owner</span>
                </label>
              )}

              <div className="flex items-center justify-between pt-3 border-t border-[#F0F0F0] gap-2 flex-wrap">
                {editingExpense && editingExpense.status === 'pending' && isOwnerOrSuperAdmin ? (
                  <button
                    type="button"
                    onClick={() => handleApproveFromModal(true)}
                    className="px-4 py-2 bg-[#389E0D] hover:bg-[#237804] text-white rounded-lg font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Setujui &amp; Bayar</span>
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] text-[#595959] rounded-lg font-medium transition-colors"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={isUploadingReceipt || isDisbursing}
                    className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium transition-colors disabled:opacity-50"
                  >
                    {isDisbursing
                      ? 'Menyimpan...'
                      : isCrRefundExpense(editingExpense)
                      ? editingExpense?.status === 'paid'
                        ? 'Perbarui Bukti & Ref Bank'
                        : 'Simpan & Potong Kas'
                      : 'Simpan Pengeluaran'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Expense Detail & Receipt Preview Modal */}
      {detailExpense && (() => {
        const exp = detailExpense;
        const account = cashAccounts.find((a) => a.id === exp.cashAccountId);
        const isCr = isCrRefundExpense(exp);
        const isAwaitingCrTransfer = isCr && exp.status === 'approved';
        const isPaid = exp.status === 'paid';
        const isDeleted = exp.status === 'deleted';
        const safeReceipt =
          exp.receiptUrl && isSafeReceiptUrl(exp.receiptUrl) ? exp.receiptUrl : '';
        const isPdfReceipt =
          safeReceipt.startsWith('data:application/pdf') ||
          /\.pdf(\?|#|$)/i.test(safeReceipt);
        const canEditDetail =
          !isDeleted &&
          (isOwnerOrSuperAdmin || (exp.status !== 'approved' && exp.status !== 'paid'));

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white w-full max-w-2xl rounded-2xl border border-[#E6EBF1] shadow-xl overflow-hidden my-auto max-h-[90vh] flex flex-col">
              {/* Header */}
              <div className="p-4 sm:p-5 border-b border-[#E6EBF1] bg-[#FAFAFA] flex items-start justify-between gap-3 shrink-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`font-mono text-xs font-bold ${
                        isDeleted ? 'text-slate-500 line-through' : 'text-[#1677FF]'
                      }`}
                    >
                      {exp.expenseCode}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold ${
                        isDeleted
                          ? 'bg-slate-100 text-slate-600 border border-slate-300'
                          : isPaid
                          ? 'bg-[#F6FFED] text-[#389E0D] border border-[#B7EB8F]'
                          : isAwaitingCrTransfer || exp.status === 'pending'
                          ? 'bg-[#FFFBE6] text-[#AD6800] border border-[#FFE58F]'
                          : exp.status === 'approved'
                          ? 'bg-[#E6F4FF] text-[#0958D9] border border-[#91CAFF]'
                          : 'bg-[#FFF1F0] text-[#CF1322] border border-[#FFA39E]'
                      }`}
                    >
                      {isDeleted
                        ? 'Dihapus (Audit)'
                        : isPaid
                        ? 'Lunas (Kas Terpotong)'
                        : isAwaitingCrTransfer
                        ? 'Menunggu Transfer'
                        : exp.status === 'approved'
                        ? 'Disetujui (Belum Dibayar)'
                        : exp.status === 'pending'
                        ? 'Pending'
                        : 'Ditolak'}
                    </span>
                  </div>
                  <h3 className={`text-sm sm:text-base font-semibold mt-1 ${isDeleted ? 'text-slate-500 line-through' : 'text-[#0F172A]'}`}>
                    {exp.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailExpense(null)}
                  className="p-1.5 text-[#8C8C8C] hover:text-[#262626] rounded-lg hover:bg-slate-200/60 transition-colors shrink-0"
                  aria-label="Tutup detail pengeluaran"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
                {/* Audit Deletion Banner */}
                {isDeleted && (
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-300 text-slate-700 space-y-2">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                      <Trash2 className="w-3.5 h-3.5 text-slate-500" />
                      <span>Jejak Audit Penghapusan</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11.5px]">
                      <div>
                        <span className="text-[10.5px] text-slate-500 block">Dihapus Oleh</span>
                        <span className="font-semibold text-slate-800">{exp.deletedBy || '-'}</span>
                      </div>
                      <div>
                        <span className="text-[10.5px] text-slate-500 block">Waktu Hapus</span>
                        <span className="font-semibold text-slate-800">
                          {exp.deletedAt
                            ? new Date(exp.deletedAt).toLocaleString('id-ID', {
                                dateStyle: 'medium',
                                timeStyle: 'short',
                              })
                            : '-'}
                        </span>
                      </div>
                      {exp.deletedReason && (
                        <div className="sm:col-span-2">
                          <span className="text-[10.5px] text-slate-500 block">Alasan Hapus</span>
                          <span className="font-medium text-slate-800 whitespace-pre-wrap">
                            {exp.deletedReason}
                          </span>
                        </div>
                      )}
                      {exp.reversalTransactionId && (
                        <div className="sm:col-span-2 pt-1.5 border-t border-slate-200 flex items-center justify-between gap-2 flex-wrap">
                          <span className="text-[10.5px] text-[#AD6800] font-semibold">
                            Saldo kas/bank telah dikembalikan melalui mutasi balik (Reversal)
                          </span>
                          {exp.reversalReceiptCode && (
                            <span className="font-mono text-[10.5px] font-semibold text-[#AD6800] bg-[#FFFBE6] border border-[#FFE58F] px-2 py-0.5 rounded">
                              {exp.reversalReceiptCode}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Amount Summary */}
                <div className="p-3.5 rounded-xl bg-[#F8FAFC] border border-[#E6EBF1] flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <span className="text-[11px] font-medium text-[#64748B] block">
                      Nominal Pengeluaran
                    </span>
                    <p
                      className={`financial-amount text-xl font-bold tabular-nums mt-0.5 ${
                        isDeleted ? 'text-slate-400 line-through' : 'text-[#CF1322]'
                      }`}
                    >
                      {formatRupiah(exp.amount)}
                    </p>
                  </div>
                  <div className="text-left sm:text-right">
                    <span className="text-[11px] font-medium text-[#64748B] block">
                      Dampak Saldo Kas / Bank
                    </span>
                    <span
                      className={`text-xs font-semibold block mt-0.5 ${
                        isDeleted && exp.reversalTransactionId
                          ? 'text-[#AD6800]'
                          : isPaid
                          ? 'text-[#389E0D]'
                          : 'text-[#64748B]'
                      }`}
                    >
                      {isDeleted && exp.reversalTransactionId
                        ? 'Saldo dikembalikan via Reversal'
                        : isDeleted
                        ? 'Tidak memotong saldo kas'
                        : isPaid
                        ? `Terpotong dari ${account?.name || exp.accountName || 'Kas'}`
                        : 'Belum memotong saldo kas'}
                    </span>
                  </div>
                </div>

                {/* Metadata Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl border border-[#E6EBF1] bg-white">
                  <div>
                    <span className="text-[10.5px] font-medium text-[#8C8C8C] block">Tanggal</span>
                    <span className="font-semibold text-[#262626]">{exp.date}</span>
                  </div>
                  <div>
                    <span className="text-[10.5px] font-medium text-[#8C8C8C] block">Jenis Pengeluaran</span>
                    <span className="font-semibold text-[#262626]">{exp.expenseType}</span>
                  </div>
                  <div>
                    <span className="text-[10.5px] font-medium text-[#8C8C8C] block">Sumber Akun Kas / Bank</span>
                    <span className="font-semibold text-[#262626]">
                      {account?.name || exp.accountName || 'Kas Tunai / Umum'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10.5px] font-medium text-[#8C8C8C] block">Diajukan Oleh</span>
                    <span className="font-semibold text-[#262626]">
                      {exp.submittedBy || 'Admin'}{' '}
                      <span className="font-normal text-[#8C8C8C]">
                        ({exp.submittedByRole || 'Admin'})
                      </span>
                    </span>
                  </div>
                  {exp.approvedBy && (
                    <div>
                      <span className="text-[10.5px] font-medium text-[#8C8C8C] block">
                        Disetujui Oleh
                      </span>
                      <span className="font-semibold text-[#262626]">{exp.approvedBy}</span>
                    </div>
                  )}
                  {exp.paidBy && (
                    <div>
                      <span className="text-[10.5px] font-medium text-[#8C8C8C] block">
                        Dibayar Oleh
                      </span>
                      <span className="font-semibold text-[#262626]">{exp.paidBy}</span>
                    </div>
                  )}
                  {exp.refundReceiptCode && (
                    <div>
                      <span className="text-[10.5px] font-medium text-[#8C8C8C] block">
                        Kode Mutasi Kas Refund
                      </span>
                      <span className="font-mono font-semibold text-[#389E0D]">
                        {exp.refundReceiptCode}
                      </span>
                    </div>
                  )}
                  {exp.bankReference && (
                    <div>
                      <span className="text-[10.5px] font-medium text-[#8C8C8C] block">
                        Nomor Referensi Bank
                      </span>
                      <span className="font-mono font-semibold text-[#0958D9]">
                        {exp.bankReference}
                      </span>
                    </div>
                  )}
                  {exp.linkedBookingCode && (
                    <div>
                      <span className="text-[10.5px] font-medium text-[#8C8C8C] block">
                        Referensi Booking
                      </span>
                      <span className="font-mono font-semibold text-[#262626]">
                        {exp.linkedBookingCode}
                      </span>
                    </div>
                  )}
                  {exp.refundMethod && (
                    <div>
                      <span className="text-[10.5px] font-medium text-[#8C8C8C] block">
                        Metode Refund
                      </span>
                      <span className="font-semibold text-[#262626]">{exp.refundMethod}</span>
                    </div>
                  )}
                </div>

                {/* Description */}
                {exp.description && (
                  <div className="p-3.5 rounded-xl border border-[#E6EBF1] bg-[#FAFAFA]">
                    <span className="text-[10.5px] font-medium text-[#8C8C8C] block mb-1">
                      Keterangan / Catatan
                    </span>
                    <p className="text-[#262626] whitespace-pre-wrap leading-relaxed">
                      {exp.description}
                    </p>
                  </div>
                )}

                {/* Uploaded Receipt / Proof Preview */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#595959] uppercase tracking-wider">
                      Bukti Nota / Kuitansi
                    </span>
                    {safeReceipt && (
                      <a
                        href={safeReceipt}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-[#E6F4FF] hover:bg-[#BAE7FF] text-[#1677FF] text-[11px] font-medium inline-flex items-center gap-1 transition-colors"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{isPdfReceipt ? 'Buka / Unduh PDF' : 'Buka Ukuran Penuh'}</span>
                      </a>
                    )}
                  </div>

                  {safeReceipt ? (
                    isPdfReceipt ? (
                      <div className="rounded-xl border border-[#E6EBF1] overflow-hidden bg-[#FAFAFA]">
                        <div className="px-3 py-2 border-b border-[#E6EBF1] flex items-center gap-2 text-[#595959]">
                          <FileText className="w-4 h-4 text-[#1677FF]" />
                          <span className="font-medium">Dokumen PDF Nota</span>
                        </div>
                        <iframe
                          src={safeReceipt}
                          title={`Bukti nota ${exp.expenseCode}`}
                          className="w-full h-[360px] bg-white"
                        />
                      </div>
                    ) : (
                      <div className="rounded-xl border border-[#E6EBF1] bg-[#FAFAFA] p-2 flex items-center justify-center">
                        <img
                          src={safeReceipt}
                          alt={`Bukti nota ${exp.expenseCode}`}
                          className="max-h-[400px] w-auto max-w-full rounded-lg object-contain bg-white"
                        />
                      </div>
                    )
                  ) : (
                    <div className="rounded-xl border border-dashed border-[#D9D9D9] bg-[#FAFAFA] p-6 text-center text-[#8C8C8C]">
                      <Receipt className="w-6 h-6 mx-auto mb-1.5 text-[#BFBFBF]" />
                      <p>Belum ada bukti nota yang diunggah untuk pengeluaran ini.</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Footer */}
              <div className="p-3.5 sm:p-4 border-t border-[#E6EBF1] bg-[#FAFAFA] flex items-center justify-end gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setDetailExpense(null)}
                  className="h-9 px-4 bg-white border border-[#D9D9D9] hover:border-[#1677FF] text-[#595959] rounded-lg text-xs font-medium transition-colors"
                >
                  Tutup
                </button>
                {canEditDetail && (
                  <button
                    type="button"
                    onClick={() => {
                      setDetailExpense(null);
                      openEditModal(exp);
                    }}
                    className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    <span>Edit / Ubah</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Soft Delete Confirmation Modal */}
      {deleteTarget && (() => {
        const account = cashAccounts.find((a) => a.id === deleteTarget.cashAccountId);
        const isPaidDelete = deleteTarget.status === 'paid';
        const accountName = account?.name || deleteTarget.accountName || 'Kas / Bank';

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs my-auto">
              <div className="px-5 py-4 border-b border-[#F0F0F0] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[#FFF1F0] border border-[#FFA39E] flex items-center justify-center shrink-0">
                    <Trash2 className="w-4 h-4 text-[#CF1322]" />
                  </div>
                  <div className="min-w-0">
                    <h4 className="font-sans text-sm font-semibold text-[#262626]">
                      Hapus Pengeluaran (Berjejak Audit)
                    </h4>
                    <p className="text-[11px] font-mono text-[#8C8C8C]">
                      {deleteTarget.expenseCode}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteTarget(null);
                    setDeleteReason('');
                  }}
                  className="p-1.5 text-[#8C8C8C] hover:text-[#262626] rounded-lg hover:bg-[#F5F5F5] transition-colors"
                  aria-label="Tutup konfirmasi hapus"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div className="p-3 rounded-xl bg-[#FAFAFA] border border-[#E6EBF1] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#262626] truncate">{deleteTarget.title}</p>
                    <p className="text-[11px] text-[#8C8C8C] mt-0.5">{deleteTarget.date}</p>
                  </div>
                  <div className="financial-amount font-bold text-[#CF1322] tabular-nums shrink-0">
                    {formatRupiah(deleteTarget.amount)}
                  </div>
                </div>

                <div
                  className={`p-3 rounded-xl border flex items-start gap-2 text-[11.5px] leading-relaxed ${
                    isPaidDelete
                      ? 'bg-[#FFFBE6] border-[#FFE58F] text-[#874D00]'
                      : 'bg-[#F8FAFC] border-[#E6EBF1] text-[#475569]'
                  }`}
                >
                  <AlertCircle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      isPaidDelete ? 'text-[#D48806]' : 'text-[#64748B]'
                    }`}
                  />
                  <span>
                    {isPaidDelete ? (
                      <>
                        Status akan diubah menjadi <strong>Dihapus</strong> dan saldo{' '}
                        <strong>{accountName}</strong> dikembalikan melalui{' '}
                        <strong>mutasi balik (Reversal)</strong> agar jejak transaksi asli tetap utuh.
                      </>
                    ) : (
                      <>
                        Status akan diubah menjadi <strong>Dihapus (berjejak audit)</strong>. Tidak ada mutasi kas yang perlu dibalik karena pengeluaran ini belum memotong saldo.
                      </>
                    )}
                  </span>
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Alasan Penghapusan <span className="font-normal text-[#8C8C8C]">(opsional)</span>
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Contoh: Duplikat input / salah nominal / transaksi dibatalkan vendor..."
                    value={deleteReason}
                    onChange={(e) => setDeleteReason(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-xl text-[#262626] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#F0F0F0]">
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteTarget(null);
                      setDeleteReason('');
                    }}
                    className="h-9 px-4 bg-white border border-[#D9D9D9] hover:border-[#1677FF] text-[#595959] rounded-lg font-medium transition-colors"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = deleteTarget;
                      const nowIso = new Date().toISOString();
                      const updated: ExpenseItem = {
                        ...target,
                        status: 'deleted',
                        deletedBy: currentUser?.name || (isAdminRole ? 'Admin' : 'Owner'),
                        deletedAt: nowIso,
                        deletedReason: deleteReason.trim() || undefined,
                        ...(isPaidDelete
                          ? {
                              cashTransactionId: target.cashTransactionId || `tx_exp_${target.id}`,
                              reversalTransactionId: `tx_exp_rev_${target.id}`,
                            }
                          : {}),
                      };
                      onUpdateExpense(updated);
                      setDeleteTarget(null);
                      setDeleteReason('');
                      setNoticeBanner(
                        isPaidDelete
                          ? `Pengeluaran ${target.expenseCode} ditandai Dihapus (Audit). Mutasi balik (Reversal) otomatis mengembalikan saldo ${accountName}.`
                          : `Pengeluaran ${target.expenseCode} ditandai Dihapus (Audit) dan tetap tersimpan sebagai riwayat.`
                      );
                      setTimeout(() => setNoticeBanner(''), 8000);
                    }}
                    className="h-9 px-4 bg-[#CF1322] hover:bg-[#A8071A] text-white rounded-lg font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Ya, Tandai Dihapus</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {canSuperAdminReset && (
        <SuperAdminResetModal
          isOpen={resetModalOpen}
          onClose={() => setResetModalOpen(false)}
          authToken={authToken || ''}
          tenantId={tenantId}
          tenantName={tenantName || tenantId}
          mode="selected"
          selection={{
            expenseIds: selectedIds,
            contextLabel: 'Pengeluaran (CE / CR)',
            previewCodes: expenses
              .filter((e) => selectedIds.includes(e.id))
              .map((e) => e.expenseCode),
          }}
          onSuccess={async () => {
            setSelectedIds([]);
            await onAfterReset?.();
          }}
        />
      )}
    </div>
  );
};
