import React, { useMemo, useState, useEffect } from 'react';
import { ServiceCategoryItem, EventTypeItem, ServicePackage } from '../../types/mua';
import { getPackageDivision } from '../../lib/bookingCategories';
import {
  AdminFilterToolbar,
  AdminPaginationFooter,
  ADMIN_SELECT_CLS,
  paginateList,
  PageSizeOption,
} from './AdminFilterToolbar';
import { useConfirm, useToast } from '../common/ConfirmDialog';
import {
  Plus,
  Edit,
  Trash2,
  CheckCircle2,
  X,
  ArrowRight,
  AlertCircle,
} from 'lucide-react';

interface PackageCatalogMetaPanelProps {
  mode: 'categories' | 'event-types';
  packages: ServicePackage[];
  categories: ServiceCategoryItem[];
  eventTypes: EventTypeItem[];
  onSaveCategories: (items: ServiceCategoryItem[]) => void;
  onSaveEventTypes: (items: EventTypeItem[]) => void;
  onNavigateToPackages: (filterId: string) => void;
}

function slugifyId(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export const PackageCatalogMetaPanel: React.FC<PackageCatalogMetaPanelProps> = ({
  mode,
  packages,
  categories,
  eventTypes,
  onSaveCategories,
  onSaveEventTypes,
  onNavigateToPackages,
}) => {
  const confirm = useConfirm();
  const toast = useToast();
  const isCategoryMode = mode === 'categories';
  const items = isCategoryMode ? categories : eventTypes;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ServiceCategoryItem | EventTypeItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
    setSearchQuery('');
    setStatusFilter('all');
  }, [mode]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((it) => {
      if (statusFilter === 'active' && !it.isActive) return false;
      if (statusFilter === 'inactive' && it.isActive) return false;
      if (q) {
        const matchName = it.name.toLowerCase().includes(q);
        const matchId = it.id.toLowerCase().includes(q);
        const matchDesc = (it.description || '').toLowerCase().includes(q);
        if (!matchName && !matchId && !matchDesc) return false;
      }
      return true;
    });
  }, [items, searchQuery, statusFilter]);

  const paginated = useMemo(
    () => paginateList(filteredItems, pageSize, page),
    [filteredItems, pageSize, page]
  );

  const getUsageCount = (id: string): number => {
    if (isCategoryMode) {
      return packages.filter((p) => (p.serviceDivision || getPackageDivision(p)) === id).length;
    }
    return packages.filter((p) => p.category === id).length;
  };

  const openAddModal = () => {
    setEditingItem(null);
    setFormName('');
    setFormSlug('');
    setFormDesc('');
    setFormActive(true);
    setErrorBanner('');
    setModalOpen(true);
  };

  const openEditModal = (item: ServiceCategoryItem | EventTypeItem) => {
    setEditingItem(item);
    setFormName(item.name);
    setFormSlug(item.id);
    setFormDesc(item.description || '');
    setFormActive(item.isActive);
    setErrorBanner('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    if (!cleanName) return;

    const cleanId = editingItem ? editingItem.id : slugifyId(formSlug || cleanName);
    if (!cleanId) {
      setErrorBanner('Kode kategori/jenis acara tidak valid.');
      return;
    }

    if (!editingItem && items.some((it) => it.id === cleanId)) {
      setErrorBanner(`Kode "${cleanId}" sudah digunakan. Gunakan nama atau kode lain.`);
      return;
    }

    const label = isCategoryMode ? 'Kategori' : 'Jenis Acara';
    const ok = await confirm({
      title: editingItem ? `Simpan Perubahan ${label}?` : `Simpan ${label} Baru?`,
      description: `${label} "${cleanName}" akan disimpan ke daftar katalog.`,
      confirmLabel: 'Ya, Simpan',
      cancelLabel: 'Tidak',
      variant: 'primary',
    });
    if (!ok) return;

    const updatedEntry = {
      id: cleanId,
      name: cleanName,
      description: formDesc.trim(),
      isActive: formActive,
    };

    const nextList = editingItem
      ? items.map((it) => (it.id === editingItem.id ? updatedEntry : it))
      : [...items, updatedEntry];

    if (isCategoryMode) {
      onSaveCategories(nextList);
    } else {
      onSaveEventTypes(nextList);
    }
    setModalOpen(false);
    toast.success(`${label} "${cleanName}" berhasil disimpan.`);
  };

  const handleToggleActive = (item: ServiceCategoryItem | EventTypeItem) => {
    const nextList = items.map((it) =>
      it.id === item.id ? { ...it, isActive: !it.isActive } : it
    );
    if (isCategoryMode) {
      onSaveCategories(nextList);
    } else {
      onSaveEventTypes(nextList);
    }
  };

  const handleDelete = async (item: ServiceCategoryItem | EventTypeItem) => {
    const usage = getUsageCount(item.id);
    if (usage > 0) {
      setErrorBanner(
        `Tidak dapat menghapus "${item.name}" karena masih digunakan oleh ${usage} paket layanan di Daftar Harga.`
      );
      return;
    }
    const label = isCategoryMode ? 'Kategori' : 'Jenis Acara';
    const ok = await confirm({
      title: `Hapus ${label}?`,
      description: `${label} "${item.name}" akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.`,
      variant: 'danger',
      confirmLabel: 'Ya, Hapus',
      cancelLabel: 'Tidak',
    });
    if (!ok) return;
    const nextList = items.filter((it) => it.id !== item.id);
    if (isCategoryMode) {
      onSaveCategories(nextList);
    } else {
      onSaveEventTypes(nextList);
    }
    setErrorBanner('');
    toast.success(`${label} "${item.name}" berhasil dihapus.`);
  };

  const activeCount = items.filter((i) => i.isActive).length;

  const hasFilters = Boolean(searchQuery.trim() || statusFilter !== 'all');

  return (
    <div className="space-y-4">
      <AdminFilterToolbar
        searchValue={searchQuery}
        onSearchChange={(val) => {
          setSearchQuery(val);
          setPage(1);
        }}
        searchPlaceholder={
          isCategoryMode
            ? 'Cari nama kategori, kode, atau deskripsi...'
            : 'Cari nama jenis acara, kode, atau deskripsi...'
        }
        filters={
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | 'active' | 'inactive');
              setPage(1);
            }}
            className={ADMIN_SELECT_CLS}
            aria-label="Filter Status"
          >
            <option value="all">Semua Status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </select>
        }
        pageSize={pageSize}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        hasActiveFilters={hasFilters}
        onReset={() => {
          setSearchQuery('');
          setStatusFilter('all');
          setPage(1);
        }}
        actions={
          <button
            type="button"
            onClick={openAddModal}
            className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 shadow-xs"
          >
            <Plus className="w-4 h-4" />
            <span>{isCategoryMode ? 'Tambah Kategori' : 'Tambah Jenis Acara'}</span>
          </button>
        }
      />

      {errorBanner && (
        <div className="p-3.5 rounded-xl bg-[#FFF1F0] border border-[#FFA39E] text-xs text-[#CF1322] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner('')}
            className="text-[#FF4D4F] hover:text-rose-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">
            {isCategoryMode ? 'Total Kategori' : 'Total Jenis Acara'}
          </span>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] mt-1 tabular-nums">
            {items.length}
          </p>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">Status Aktif</span>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#389E0D] mt-1 tabular-nums">
            {activeCount}
          </p>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">Total Paket Terdaftar</span>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] mt-1 tabular-nums">
            {packages.length}
          </p>
        </div>
      </div>

      {/* Data Table */}
      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-800">
            <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3.5">{isCategoryMode ? 'Nama Kategori' : 'Nama Jenis Acara'}</th>
                <th className="p-3.5">Kode</th>
                <th className="p-3.5">Deskripsi</th>
                <th className="p-3.5 text-center">Jumlah Paket</th>
                <th className="p-3.5 text-center">Status</th>
                <th className="p-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {paginated.pagedItems.map((item) => {
                const count = getUsageCount(item.id);
                return (
                  <tr key={item.id} className="hover:bg-[#FAFAFA] transition-colors">
                    <td className="p-3.5 font-semibold text-[#262626]">{item.name}</td>
                    <td className="p-3.5 font-mono text-[11px] text-[#8C8C8C]">{item.id}</td>
                    <td className="p-3.5 text-slate-600 max-w-xs">
                      {item.description || '-'}
                    </td>
                    <td className="p-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => onNavigateToPackages(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#F5F5F5] hover:bg-[#E6EBF1] text-slate-800 font-medium transition-colors tabular-nums"
                        title="Lihat paket di Daftar Harga"
                      >
                        <span>{count} Paket</span>
                        <ArrowRight className="w-3 h-3 text-[#8C8C8C]" />
                      </button>
                    </td>
                    <td className="p-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(item)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                          item.isActive
                            ? 'bg-[#F6FFED] text-[#389E0D] hover:bg-[#D9F7BE]'
                            : 'bg-[#F5F5F5] text-[#8C8C8C] hover:bg-[#E6EBF1]'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{item.isActive ? 'Aktif' : 'Nonaktif'}</span>
                      </button>
                    </td>
                    <td className="p-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="p-1.5 text-slate-600 hover:text-[#1677FF] hover:bg-[#F5F5F5] rounded-md transition-colors"
                          title="Ubah"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="p-1.5 text-[#8C8C8C] hover:text-[#CF1322] hover:bg-[#FFF1F0] rounded-md transition-colors"
                          title="Hapus"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredItems.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[#8C8C8C]">
                    {hasFilters
                      ? `Tidak ada ${isCategoryMode ? 'kategori' : 'jenis acara'} yang cocok dengan filter.`
                      : `Belum ada data ${isCategoryMode ? 'kategori' : 'jenis acara'}.`}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <AdminPaginationFooter
          totalItems={filteredItems.length}
          startIdx={paginated.startIdx}
          endIdx={paginated.endIdx}
          currentPage={paginated.currentPage}
          totalPages={paginated.totalPages}
          onPageChange={setPage}
        />
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-md w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs my-auto">
            <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3">
              <h4 className="font-sans text-base font-semibold tracking-tight text-[#262626]">
                {editingItem
                  ? isCategoryMode
                    ? 'Edit Kategori'
                    : 'Edit Jenis Acara'
                  : isCategoryMode
                  ? 'Tambah Kategori Baru'
                  : 'Tambah Jenis Acara Baru'}
              </h4>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
                aria-label="Tutup modal kategori"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-3.5">
              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  {isCategoryMode ? 'Nama Kategori *' : 'Nama Jenis Acara *'}
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder={
                    isCategoryMode
                      ? 'Contoh: Hairdo & Hijab Styling'
                      : 'Contoh: Akad Nikah Privat'
                  }
                  value={formName}
                  onChange={(e) => {
                    setFormName(e.target.value);
                    if (!editingItem && !formSlug) {
                      // auto slug preview via placeholder
                    }
                  }}
                  className="w-full px-3.5 py-2.5 border border-[#E6EBF1] rounded-xl text-[#262626] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Kode Referensi
                </label>
                <input
                  type="text"
                  disabled={Boolean(editingItem)}
                  placeholder={slugifyId(formName) || 'otomatis-dari-nama'}
                  value={formSlug}
                  onChange={(e) => setFormSlug(slugifyId(e.target.value))}
                  className={`w-full px-3.5 py-2.5 border border-[#E6EBF1] rounded-xl font-mono focus:outline-none ${
                    editingItem
                      ? 'bg-[#F5F5F5] text-[#8C8C8C] cursor-not-allowed'
                      : 'text-[#262626]'
                  }`}
                />
              </div>

              <div>
                <label className="block font-semibold text-[#595959] mb-1">Deskripsi</label>
                <textarea
                  rows={2}
                  placeholder="Keterangan singkat..."
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-[#E6EBF1] rounded-xl text-[#262626] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                />
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="rounded border-[#D9D9D9] text-[#1677FF] focus:ring-[#1677FF]/25"
                />
                <span className="font-medium text-[#595959]">
                  Aktifkan agar tampil di pilihan form paket
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#F0F0F0]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg font-medium transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium transition-colors"
                >
                  Simpan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
