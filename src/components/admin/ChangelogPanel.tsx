import React, { useMemo, useState } from 'react';
import { useConfirm } from '../common/ConfirmDialog';
import {
  ChangelogCategory,
  ChangelogChangeItem,
  ChangelogEntry,
  ChangelogItemType,
} from '../../types/mua';
import {
  compareChangelogVersionsDesc,
  getNextChangelogVersion,
  normalizeChangelogVersion,
} from '../../data/changelogData';
import {
  AdminFilterToolbar,
  AdminPaginationFooter,
  ADMIN_SELECT_CLS,
  matchesDateRange,
  paginateList,
  PageSizeOption,
} from './AdminFilterToolbar';
import {
  History,
  Plus,
  Edit,
  Trash2,
  Tag,
  Calendar,
  CheckCircle2,
  Sparkles,
  Wrench,
  Palette,
  X,
  AlertCircle,
  Eye,
  FileText,
} from 'lucide-react';

interface ChangelogPanelProps {
  changelogs: ChangelogEntry[];
  onSaveChangelogs: (entries: ChangelogEntry[]) => void;
  canManage?: boolean;
}

const CATEGORY_LABELS: Record<ChangelogCategory, { label: string; badgeCls: string; icon: React.ReactNode }> = {
  fitur: {
    label: 'Fitur Baru',
    badgeCls: 'bg-[#E6F4FF] text-[#1677FF] border-[#91CAFF]',
    icon: <Sparkles className="w-3 h-3 text-[#1677FF]" />,
  },
  peningkatan: {
    label: 'Peningkatan',
    badgeCls: 'bg-[#F6FFED] text-[#389E0D] border-[#B7EB8F]',
    icon: <CheckCircle2 className="w-3 h-3 text-[#389E0D]" />,
  },
  perbaikan: {
    label: 'Perbaikan Bug',
    badgeCls: 'bg-[#FFF2E8] text-[#D4380D] border-[#FFBB96]',
    icon: <Wrench className="w-3 h-3 text-[#D4380D]" />,
  },
  tampilan: {
    label: 'Tampilan & UI',
    badgeCls: 'bg-[#F9F0FF] text-[#722ED1] border-[#D3ADF7]',
    icon: <Palette className="w-3 h-3 text-[#722ED1]" />,
  },
};

const ITEM_TYPE_LABELS: Record<ChangelogItemType, { label: string; cls: string }> = {
  added: { label: 'Baru', cls: 'bg-[#E6F4FF] text-[#1677FF]' },
  improved: { label: 'Peningkatan', cls: 'bg-[#F6FFED] text-[#389E0D]' },
  fixed: { label: 'Perbaikan', cls: 'bg-[#FFF1F0] text-[#CF1322]' },
};

export const ChangelogPanel: React.FC<ChangelogPanelProps> = ({
  changelogs = [],
  onSaveChangelogs,
  canManage = true,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const confirm = useConfirm();
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);
  const [currentPage, setCurrentPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [activeEntry, setActiveEntry] = useState<ChangelogEntry | null>(null);
  const [editingEntry, setEditingEntry] = useState<ChangelogEntry | null>(null);

  // Form states
  const [formVersion, setFormVersion] = useState('');
  const [formDate, setFormDate] = useState('');
  const [formTitle, setFormTitle] = useState('');
  const [formSummary, setFormSummary] = useState('');
  const [formCategory, setFormCategory] = useState<ChangelogCategory>('fitur');
  const [formAuthor, setFormAuthor] = useState('');
  const [formItems, setFormItems] = useState<ChangelogChangeItem[]>([
    { type: 'added', text: '' },
  ]);
  const [formError, setFormError] = useState('');

  const sortedList = useMemo(() => {
    return [...changelogs].sort((a, b) =>
      compareChangelogVersionsDesc(a.version, b.version)
    );
  }, [changelogs]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortedList.filter((item) => {
      const matchCat = categoryFilter === 'all' || item.category === categoryFilter;
      const matchDate = matchesDateRange(item.releaseDate, dateFrom, dateTo);
      const matchSearch =
        !q ||
        item.version.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.items.some((it) => it.text.toLowerCase().includes(q));
      return matchCat && matchDate && matchSearch;
    });
  }, [sortedList, categoryFilter, dateFrom, dateTo, searchQuery]);

  const paginated = useMemo(() => {
    return paginateList(filteredEntries, pageSize, currentPage);
  }, [filteredEntries, pageSize, currentPage]);

  const openAddModal = () => {
    if (!canManage) return;
    setEditingEntry(null);
    const nextVer = getNextChangelogVersion(sortedList);
    setFormVersion(nextVer);
    setFormDate(new Date().toISOString().split('T')[0]);
    setFormTitle('');
    setFormSummary('');
    setFormCategory('fitur');
    setFormAuthor('Tim Pengembang');
    setFormItems([{ type: 'added', text: '' }]);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (entry: ChangelogEntry) => {
    if (!canManage) return;
    setEditingEntry(entry);
    setFormVersion(entry.version);
    setFormDate(entry.releaseDate);
    setFormTitle(entry.title);
    setFormSummary(entry.summary || '');
    setFormCategory(entry.category || 'fitur');
    setFormAuthor(entry.author || 'Tim Pengembang');
    setFormItems(
      entry.items && entry.items.length > 0
        ? [...entry.items]
        : [{ type: 'added', text: '' }]
    );
    setFormError('');
    setModalOpen(true);
  };

  const openDetailModal = (entry: ChangelogEntry) => {
    setActiveEntry(entry);
    setDetailModalOpen(true);
  };

  const handleAddItemRow = () => {
    setFormItems((prev) => [...prev, { type: 'added', text: '' }]);
  };

  const handleRemoveItemRow = (index: number) => {
    setFormItems((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleItemChange = (index: number, field: 'type' | 'text', val: string) => {
    setFormItems((prev) =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        return {
          ...item,
          [field]: field === 'type' ? (val as ChangelogItemType) : val,
        };
      })
    );
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const cleanTitle = formTitle.trim();
    if (!cleanTitle) {
      setFormError('Judul rilis wajib diisi.');
      return;
    }

    const normVersion = normalizeChangelogVersion(formVersion);
    if (!normVersion) {
      setFormError('Format versi tidak valid (contoh format: V1.0.1).');
      return;
    }

    // Check duplicate version if adding new
    if (
      !editingEntry &&
      sortedList.some((it) => it.version.toUpperCase() === normVersion.toUpperCase())
    ) {
      setFormError(`Versi ${normVersion} sudah terdaftar sebelumnya.`);
      return;
    }

    const validItems = formItems
      .map((it) => ({ ...it, text: it.text.trim() }))
      .filter((it) => Boolean(it.text));

    if (validItems.length === 0) {
      setFormError('Minimal cantumkan 1 item catatan perubahan.');
      return;
    }

    const ok = await confirm({
      title: editingEntry ? `Simpan Perubahan Rilis ${normVersion}?` : `Simpan Catatan Rilis ${normVersion}?`,
      description: `Catatan rilis "${cleanTitle}" akan disimpan ke changelog sistem.`,
      confirmLabel: 'Ya, Simpan',
      cancelLabel: 'Tidak',
      variant: 'primary',
    });
    if (!ok) return;

    const entryPayload: ChangelogEntry = {
      id: editingEntry ? editingEntry.id : `chg-${normVersion.toLowerCase().replace(/\./g, '-')}-${Date.now()}`,
      version: normVersion,
      releaseDate: formDate || new Date().toISOString().split('T')[0],
      title: cleanTitle,
      summary: formSummary.trim(),
      category: formCategory,
      author: formAuthor.trim() || 'Tim Pengembang',
      items: validItems,
    };

    const nextEntries = editingEntry
      ? sortedList.map((it) => (it.id === editingEntry.id ? entryPayload : it))
      : [entryPayload, ...sortedList];

    onSaveChangelogs(
      nextEntries.sort((a, b) => compareChangelogVersionsDesc(a.version, b.version))
    );
    setModalOpen(false);
  };

  const handleDelete = async (id: string, version: string) => {
    if (!canManage) return;
    const ok = await confirm({
      title: `Hapus Catatan Rilis ${version}?`,
      description: 'Catatan versi ini akan dihapus dari riwayat changelog sistem.',
      confirmLabel: 'Ya, Hapus',
      cancelLabel: 'Tidak',
      variant: 'danger',
    });
    if (!ok) return;
    const nextEntries = sortedList.filter((it) => it.id !== id);
    onSaveChangelogs(nextEntries);
  };

  const hasActiveFilters = Boolean(
    searchQuery.trim() || categoryFilter !== 'all' || dateFrom || dateTo
  );

  return (
    <div className="space-y-4">
      {/* Top Filter Toolbar */}
      <AdminFilterToolbar
        showDateRange
        dateLabel="Tanggal Rilis"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={(val) => {
          setDateFrom(val);
          setCurrentPage(1);
        }}
        onDateToChange={(val) => {
          setDateTo(val);
          setCurrentPage(1);
        }}
        searchValue={searchQuery}
        onSearchChange={(val) => {
          setSearchQuery(val);
          setCurrentPage(1);
        }}
        searchPlaceholder="Cari versi (V1.0.1...), judul, atau catatan pembaruan..."
        filters={
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setCurrentPage(1);
            }}
            className={ADMIN_SELECT_CLS}
            aria-label="Filter Kategori Changelog"
          >
            <option value="all">Semua Kategori</option>
            <option value="fitur">Fitur Baru</option>
            <option value="peningkatan">Peningkatan</option>
            <option value="perbaikan">Perbaikan Bug</option>
            <option value="tampilan">Tampilan &amp; UI</option>
          </select>
        }
        pageSize={pageSize}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setCurrentPage(1);
        }}
        hasActiveFilters={hasActiveFilters}
        onReset={() => {
          setSearchQuery('');
          setCategoryFilter('all');
          setDateFrom('');
          setDateTo('');
          setCurrentPage(1);
        }}
        actions={
          canManage && (
            <button
              type="button"
              onClick={openAddModal}
              className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5 shadow-xs transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Catat Versi Baru</span>
            </button>
          )
        }
        actionsRight={
          <span className="tabular-nums">
            Total <strong className="text-[#262626]">{filteredEntries.length}</strong> rilis
          </span>
        }
      />

      {/* Summary Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">
            Versi Terkini
          </span>
          <p className="font-mono text-lg sm:text-xl font-bold text-[#1677FF] mt-1">
            {sortedList[0]?.version || 'V1.0.1'}
          </p>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">
            Total Pembaruan
          </span>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] mt-1 tabular-nums">
            {sortedList.length} Rilis
          </p>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">
            Fitur &amp; Peningkatan
          </span>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#389E0D] mt-1 tabular-nums">
            {sortedList.filter((x) => x.category === 'fitur' || x.category === 'peningkatan').length} Catatan
          </p>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">
            Rilis Terbaru
          </span>
          <p className="text-xs font-semibold text-[#595959] mt-1.5 truncate">
            {sortedList[0]?.releaseDate || '-'}
          </p>
        </div>
      </div>

      {/* Structured Data Table */}
      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-800">
            <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3.5">Versi</th>
                <th className="p-3.5">Tanggal Rilis</th>
                <th className="p-3.5">Judul &amp; Ringkasan Rilis</th>
                <th className="p-3.5">Kategori</th>
                <th className="p-3.5 text-center">Poin Perubahan</th>
                <th className="p-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {paginated.pagedItems.map((entry) => {
                const catMeta = CATEGORY_LABELS[entry.category] || CATEGORY_LABELS.fitur;

                return (
                  <tr key={entry.id} className="hover:bg-[#FAFAFA] transition-colors">
                    <td className="p-3.5">
                      <span className="font-mono font-bold text-xs px-2.5 py-1 rounded-md bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]">
                        {entry.version}
                      </span>
                    </td>
                    <td className="p-3.5 text-slate-600 text-xs whitespace-nowrap">
                      <div className="font-medium text-[#262626]">{entry.releaseDate}</div>
                      {entry.author && (
                        <div className="text-[11px] text-[#8C8C8C]">{entry.author}</div>
                      )}
                    </td>
                    <td className="p-3.5 max-w-md">
                      <div className="font-semibold text-[#262626] text-sm leading-snug">
                        {entry.title}
                      </div>
                      {entry.summary && (
                        <p className="text-slate-600 text-xs mt-1 leading-relaxed line-clamp-2">
                          {entry.summary}
                        </p>
                      )}
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border ${catMeta.badgeCls}`}
                      >
                        {catMeta.icon}
                        <span>{catMeta.label}</span>
                      </span>
                    </td>
                    <td className="p-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => openDetailModal(entry)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F5F5F5] hover:bg-[#E6EBF1] text-slate-700 text-xs font-medium transition-colors"
                        title="Lihat rincian perubahan"
                      >
                        <FileText className="w-3.5 h-3.5 text-[#1677FF]" />
                        <span>{entry.items?.length || 0} Poin</span>
                      </button>
                    </td>
                    <td className="p-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1 justify-end">
                        <button
                          type="button"
                          onClick={() => openDetailModal(entry)}
                          className="p-1.5 text-slate-600 hover:text-[#1677FF] hover:bg-[#F5F5F5] rounded-md transition-colors"
                          title="Lihat Detail"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canManage && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(entry)}
                              className="p-1.5 text-slate-600 hover:text-[#1677FF] hover:bg-[#F5F5F5] rounded-md transition-colors"
                              title="Ubah Rilis"
                            >
                              <Edit className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(entry.id, entry.version)}
                              className="p-1.5 text-[#8C8C8C] hover:text-[#CF1322] hover:bg-[#FFF1F0] rounded-md transition-colors"
                              title="Hapus Rilis"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredEntries.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[#8C8C8C]">
                    {hasActiveFilters
                      ? 'Tidak ada catatan rilis yang cocok dengan filter atau pencarian Anda.'
                      : 'Belum ada data catatan rilis (Changelog).'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <AdminPaginationFooter
          totalItems={filteredEntries.length}
          startIdx={paginated.startIdx}
          endIdx={paginated.endIdx}
          currentPage={paginated.currentPage}
          totalPages={paginated.totalPages}
          onPageChange={setCurrentPage}
        />
      </div>

      {/* Detail Modal */}
      {detailModalOpen && activeEntry && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-lg w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs my-auto">
            <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="font-mono font-bold text-sm px-2.5 py-1 rounded-md bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]">
                  {activeEntry.version}
                </span>
                <div>
                  <h4 className="font-sans text-sm font-semibold tracking-tight text-[#262626]">
                    {activeEntry.title}
                  </h4>
                  <p className="text-[11px] text-[#8C8C8C]">
                    Dirilis pada {activeEntry.releaseDate} {activeEntry.author ? `oleh ${activeEntry.author}` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {activeEntry.summary && (
                <div className="p-3.5 bg-[#FAFAFA] rounded-xl border border-[#F0F0F0] text-slate-700 text-xs leading-relaxed">
                  {activeEntry.summary}
                </div>
              )}

              <div>
                <h5 className="font-semibold text-xs text-[#262626] uppercase tracking-wider mb-2.5">
                  Rincian Perubahan ({activeEntry.items.length})
                </h5>
                <ul className="space-y-2">
                  {activeEntry.items.map((it, idx) => {
                    const badge = ITEM_TYPE_LABELS[it.type] || ITEM_TYPE_LABELS.added;
                    return (
                      <li
                        key={idx}
                        className="p-3 bg-white border border-[#E6EBF1] rounded-xl flex items-start gap-2.5 text-xs text-slate-700"
                      >
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase shrink-0 mt-0.5 ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        <span className="leading-relaxed flex-1">{it.text}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="flex justify-end pt-3 border-t border-[#F0F0F0]">
                <button
                  type="button"
                  onClick={() => setDetailModalOpen(false)}
                  className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium transition-colors"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Form Modal */}
      {modalOpen && canManage && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-xl w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs my-auto">
            <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3">
              <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">
                {editingEntry ? 'Edit Catatan Rilis' : 'Catat Versi Rilis Baru'}
              </h4>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Versi (Format: V1.0.1) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="V1.0.1"
                    value={formVersion}
                    onChange={(e) => setFormVersion(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-xl font-mono text-xs text-[#262626] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Tanggal Rilis *</label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-xl text-xs text-[#262626] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">Kategori Rilis *</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as ChangelogCategory)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-xl text-xs text-[#262626] bg-white focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                  >
                    <option value="fitur">Fitur Baru</option>
                    <option value="peningkatan">Peningkatan</option>
                    <option value="perbaikan">Perbaikan Bug</option>
                    <option value="tampilan">Tampilan &amp; UI</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#595959] mb-1">Judul Pembaruan *</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Modul Pengeluaran & Approval Workflow"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-xl text-xs text-[#262626] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#595959] mb-1">Ringkasan Rilis</label>
                <textarea
                  rows={2}
                  placeholder="Penjelasan singkat mengenai pembaruan ini..."
                  value={formSummary}
                  onChange={(e) => setFormSummary(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-xl text-xs text-[#262626] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="block font-semibold text-[#595959]">
                    Poin-poin Perubahan *
                  </label>
                  <button
                    type="button"
                    onClick={handleAddItemRow}
                    className="px-2.5 py-1 text-xs bg-[#E6F4FF] hover:bg-[#BAE7FF] text-[#1677FF] rounded-lg font-medium inline-flex items-center gap-1 transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Tambah Poin</span>
                  </button>
                </div>

                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {formItems.map((item, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <select
                        value={item.type}
                        onChange={(e) => handleItemChange(idx, 'type', e.target.value)}
                        className="w-28 px-2 py-1.5 border border-[#E6EBF1] rounded-lg text-xs bg-white text-[#262626] focus:outline-none shrink-0"
                      >
                        <option value="added">Baru</option>
                        <option value="improved">Peningkatan</option>
                        <option value="fixed">Perbaikan</option>
                      </select>
                      <input
                        type="text"
                        required
                        placeholder="Deskripsi perubahan..."
                        value={item.text}
                        onChange={(e) => handleItemChange(idx, 'text', e.target.value)}
                        className="flex-1 px-3 py-1.5 border border-[#E6EBF1] rounded-lg text-xs text-[#262626] focus:outline-none focus:ring-1 focus:ring-[#1677FF]"
                      />
                      {formItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItemRow(idx)}
                          className="p-1.5 text-[#8C8C8C] hover:text-[#CF1322] hover:bg-[#FFF1F0] rounded-md transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#F0F0F0]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] text-[#595959] rounded-lg font-medium transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium transition-colors"
                >
                  Simpan Changelog
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
