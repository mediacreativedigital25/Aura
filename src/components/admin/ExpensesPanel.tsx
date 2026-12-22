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
} from 'lucide-react';

interface ExpensesPanelProps {
  expenses: ExpenseItem[];
  cashAccounts: CashBankAccount[];
  currentUser?: AuthUser | null;
  onAddExpense: (expense: ExpenseItem) => void;
  onUpdateExpense: (expense: ExpenseItem) => void;
  onDeleteExpense: (id: string) => void;
  authToken?: string;
  r2PublicDomain?: string;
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
  onDeleteExpense,
  authToken,
}) => {
  const confirm = useConfirm();
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null);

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

  const handleApproveFromModal = async () => {
    if (!editingExpense || !isOwnerOrSuperAdmin) return;
    const ok = await confirm({
      title: `Setujui Pengeluaran "${formTitle.trim() || editingExpense.title}"?`,
      description: `Pengeluaran sebesar ${formatRupiah(Number(formAmount) || 0)} akan disetujui dan langsung mempengaruhi saldo kas/bank.`,
      confirmLabel: 'Ya, Setujui',
      cancelLabel: 'Tidak',
      variant: 'primary',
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
      status: 'approved',
      description: formDesc.trim(),
      receiptUrl: formReceiptUrl && isSafeReceiptUrl(formReceiptUrl) ? formReceiptUrl : undefined,
      approvedBy: currentUser?.name || 'Owner',
      approvedAt: new Date().toISOString(),
    };
    onUpdateExpense(updated);
    setModalOpen(false);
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
        approvedBy:
          effectiveStatus === 'approved' && editingExpense.status !== 'approved'
            ? currentUser?.name || 'Owner'
            : editingExpense.approvedBy,
        approvedAt:
          effectiveStatus === 'approved' && editingExpense.status !== 'approved'
            ? new Date().toISOString()
            : editingExpense.approvedAt,
      };
      onUpdateExpense(updated);
    } else {
      // Role admin => otomatis status pending, Owner/Super Admin => otomatis disetujui (approved)
      const initialStatus: ExpenseItem['status'] = isOwnerOrSuperAdmin
        ? 'approved'
        : 'pending';

      const expenseCode = generateNextExpenseCode(expenses, formDate);

      const newExpense: ExpenseItem = {
        id: `exp-${Date.now()}`,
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
        approvedBy: initialStatus === 'approved' ? currentUser?.name || 'Owner' : undefined,
        approvedAt: initialStatus === 'approved' ? new Date().toISOString() : undefined,
        createdAt: new Date().toISOString(),
      };
      onAddExpense(newExpense);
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
            Total Disetujui: <strong className="text-[#262626]">{formatRupiah(totalExpenseAmount)}</strong>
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

      {/* Expenses Data Table */}
      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-800">
            <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
              <tr>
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
                const isCr = isCrRefundExpense(exp);
                const isAwaitingCrTransfer = isCr && exp.status === 'approved';
                const isCrPaid = isCr && exp.status === 'paid';

                return (
                  <tr key={exp.id} className="hover:bg-[#FAFAFA] transition-colors">
                    <td className="p-3.5">
                      <div className="font-mono font-semibold text-[#1677FF] text-xs">{exp.expenseCode}</div>
                      <div className="text-[11px] text-[#8C8C8C]">{exp.date}</div>
                      {exp.refundReceiptCode && (
                        <div className="text-[10px] font-mono font-semibold text-[#389E0D] mt-0.5">
                          Kas: {exp.refundReceiptCode}
                        </div>
                      )}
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
                      <div className="font-semibold text-[#262626] line-clamp-1">{exp.title}</div>
                      {exp.bankReference && (
                        <div className="text-[10.5px] font-semibold text-[#0958D9] mt-0.5">
                          Ref Bank: {exp.bankReference}
                        </div>
                      )}
                      {exp.description && (
                        <div className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">{exp.description}</div>
                      )}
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
                      <div className="financial-amount font-bold text-[#CF1322] tabular-nums">
                        {formatRupiah(exp.amount)}
                      </div>
                    </td>
                    <td className="p-3.5 text-center">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium ${
                          isCrPaid || exp.status === 'paid'
                            ? 'bg-[#F6FFED] text-[#389E0D] border border-[#B7EB8F]'
                            : isAwaitingCrTransfer || exp.status === 'pending'
                            ? 'bg-[#FFFBE6] text-[#AD6800] border border-[#FFE58F]'
                            : exp.status === 'approved'
                            ? 'bg-[#F6FFED] text-[#389E0D] border border-[#B7EB8F]'
                            : 'bg-[#FFF1F0] text-[#CF1322] border border-[#FFA39E]'
                        }`}
                      >
                        {isAwaitingCrTransfer || exp.status === 'pending' ? (
                          <Clock className="w-3 h-3" />
                        ) : exp.status === 'rejected' ? (
                          <XCircle className="w-3 h-3" />
                        ) : (
                          <CheckCircle2 className="w-3 h-3" />
                        )}
                        <span>
                          {isAwaitingCrTransfer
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
                        const isDeleteLocked = isApprovedLocked || isCr;
                        return (
                          <div className="inline-flex items-center gap-1 justify-end">
                            <button
                              type="button"
                              disabled={isApprovedLocked}
                              onClick={() => openEditModal(exp)}
                              className={`p-1.5 rounded-md transition-colors ${
                                isApprovedLocked
                                  ? 'text-[#BFBFBF] cursor-not-allowed'
                                  : isAwaitingCrTransfer && isOwnerOrSuperAdmin
                                  ? 'text-[#AD6800] bg-[#FFFBE6] border border-[#FFE58F] hover:bg-[#FFF1B8]'
                                  : isPending && isOwnerOrSuperAdmin
                                  ? 'text-[#1677FF] bg-[#E6F4FF] hover:bg-[#BAE7FF]'
                                  : 'text-slate-600 hover:text-[#1677FF] hover:bg-[#F5F5F5]'
                              }`}
                              title={
                                isApprovedLocked
                                  ? 'Sudah disetujui — hanya Owner/Super Admin yang dapat mengubah'
                                  : isAwaitingCrTransfer && isOwnerOrSuperAdmin
                                  ? 'Klik Edit untuk Upload Bukti Transfer & Referensi Bank (Potong Kas)'
                                  : isPending && isOwnerOrSuperAdmin
                                  ? 'Klik Edit untuk Menyetujui (Approval Owner)'
                                  : 'Ubah / Review Pengeluaran'
                              }
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={isDeleteLocked}
                              onClick={async () => {
                                if (isDeleteLocked) return;
                                const ok = await confirm({
                                  title: `Hapus Pengeluaran "${exp.title}"?`,
                                  description: `Catatan pengeluaran (${exp.expenseCode}) akan dihapus permanen.`,
                                  confirmLabel: 'Ya, Hapus',
                                  cancelLabel: 'Tidak',
                                  variant: 'danger',
                                });
                                if (!ok) return;
                                onDeleteExpense(exp.id);
                              }}
                              className={`p-1.5 rounded-md transition-colors ${
                                isDeleteLocked
                                  ? 'text-[#BFBFBF] cursor-not-allowed'
                                  : 'text-[#8C8C8C] hover:text-[#CF1322] hover:bg-[#FFF1F0]'
                              }`}
                              title={
                                isCr
                                  ? 'Dokumen refund pembatalan (CR) terhubung ke booking dan tidak dapat dihapus'
                                  : isApprovedLocked
                                  ? 'Sudah disetujui — hanya Owner/Super Admin yang dapat menghapus'
                                  : 'Hapus Pengeluaran'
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
                  <td colSpan={9} className="p-8 text-center text-[#8C8C8C]">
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
                        Pengeluaran ini berstatus pending. Klik tombol <strong>Setujui</strong> untuk konfirmasi pencairan.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleApproveFromModal}
                      className="px-3 py-1.5 bg-[#389E0D] hover:bg-[#237804] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition-colors shadow-xs"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Setujui</span>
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
                    Sebagai <strong>Owner / Super Admin</strong>, transaksi pengeluaran Anda otomatis <strong>Disetujui (Approved)</strong>.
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
                  <input
                    type="number"
                    min="0"
                    step="1000"
                    required
                    disabled={isCrRefundExpense(editingExpense)}
                    placeholder="350000"
                    value={formAmount || ''}
                    onChange={(e) => setFormAmount(Number(e.target.value))}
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
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as any)}
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-xl text-[#262626] bg-white focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                    >
                      <option value="approved">Disetujui / Selesai (Approved)</option>
                      <option value="pending">Menunggu Persetujuan (Pending)</option>
                      <option value="rejected">Ditolak (Rejected)</option>
                    </select>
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
                          {formStatus === 'approved' || formStatus === 'paid'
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

              <div className="flex items-center justify-between pt-3 border-t border-[#F0F0F0]">
                {editingExpense && editingExpense.status === 'pending' && isOwnerOrSuperAdmin ? (
                  <button
                    type="button"
                    onClick={handleApproveFromModal}
                    className="px-4 py-2 bg-[#389E0D] hover:bg-[#237804] text-white rounded-lg font-semibold inline-flex items-center gap-1.5 transition-colors shadow-xs"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Setujui Pengeluaran Ini</span>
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
    </div>
  );
};
