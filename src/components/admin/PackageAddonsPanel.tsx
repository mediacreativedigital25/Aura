import React, { useMemo, useState } from 'react';
import { PackageAddon, ServiceCategoryItem } from '../../types/mua';
import { PACKAGE_ADDONS_CATALOG } from '../../lib/bookingCategories';
import { formatRupiah } from '../../lib/fonnte';
import { RupiahInput } from '../common/RupiahInput';
import { useConfirm } from '../common/ConfirmDialog';
import {
  AdminFilterToolbar,
  AdminPaginationFooter,
  ADMIN_SELECT_CLS,
  paginateList,
  PageSizeOption,
} from './AdminFilterToolbar';
import {
  Plus,
  Edit,
  Trash2,
  CheckCircle2,
  X,
  AlertCircle,
  Sparkles,
} from 'lucide-react';

interface PackageAddonsPanelProps {
  addons: PackageAddon[];
  categories: ServiceCategoryItem[];
  onSaveAddons: (items: PackageAddon[]) => void;
}

function slugifyId(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export const PackageAddonsPanel: React.FC<PackageAddonsPanelProps> = ({
  addons,
  categories,
  onSaveAddons,
}) => {
  const confirm = useConfirm();
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PackageAddon | null>(null);
  const [formName, setFormName] = useState('');
  const [formPrice, setFormPrice] = useState<number>(0);
  const [formDivision, setFormDivision] = useState<string>('all');
  const [formDesc, setFormDesc] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [errorBanner, setErrorBanner] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [divisionFilter, setDivisionFilter] = useState<string>('all-filter');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);
  const [page, setPage] = useState(1);

  const divisionOptions = useMemo(() => {
    const active = categories.filter((c) => c.isActive);
    const list: Array<{ id: string; name: string }> = active.map((c) => ({
      id: c.id,
      name: c.name,
    }));
    if (!list.some((c) => c.id === 'makeup')) {
      list.push({ id: 'makeup', name: 'Make Up Artist' });
    }
    if (!list.some((c) => c.id === 'decor')) {
      list.push({ id: 'decor', name: 'Dekorasi' });
    }
    return list;
  }, [categories]);

  const getDivisionLabel = (division?: string) => {
    if (!division || division === 'all') return 'Semua Kategori';
    const found = divisionOptions.find((d) => d.id === division);
    if (found) return found.name;
    const anyCat = categories.find((c) => c.id === division);
    if (anyCat) return anyCat.name;
    return division;
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return addons.filter((it) => {
      const active = it.isActive !== false;
      if (statusFilter === 'active' && !active) return false;
      if (statusFilter === 'inactive' && active) return false;
      if (divisionFilter !== 'all-filter') {
        const div = it.division || 'all';
        if (div !== divisionFilter) return false;
      }
      if (q) {
        const matchName = it.name.toLowerCase().includes(q);
        const matchDesc = (it.description || '').toLowerCase().includes(q);
        const matchId = it.id.toLowerCase().includes(q);
        if (!matchName && !matchDesc && !matchId) return false;
      }
      return true;
    });
  }, [addons, searchQuery, divisionFilter, statusFilter]);

  const paginated = useMemo(
    () => paginateList(filteredItems, pageSize, page),
    [filteredItems, pageSize, page]
  );

  const openAddModal = () => {
    setEditingItem(null);
    setFormName('');
    setFormPrice(0);
    setFormDivision('all');
    setFormDesc('');
    setFormActive(true);
    setErrorBanner('');
    setModalOpen(true);
  };

  const openEditModal = (item: PackageAddon) => {
    setEditingItem(item);
    setFormName(item.name);
    setFormPrice(Number(item.price) || 0);
    setFormDivision(item.division || 'all');
    setFormDesc(item.description || '');
    setFormActive(item.isActive !== false);
    setErrorBanner('');
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    if (!cleanName) {
      setErrorBanner('Nama Add-On wajib diisi.');
      return;
    }

    const baseId = editingItem ? editingItem.id : `addon-${slugifyId(cleanName) || Date.now()}`;
    let cleanId = baseId;
    if (!editingItem && addons.some((it) => it.id === cleanId)) {
      cleanId = `${baseId}-${Date.now().toString().slice(-4)}`;
    }

    const updatedEntry: PackageAddon = {
      id: cleanId,
      name: cleanName,
      price: Math.max(0, Math.round(Number(formPrice) || 0)),
      description: formDesc.trim(),
      division: formDivision || 'all',
      isActive: formActive,
    };

    const nextList = editingItem
      ? addons.map((it) => (it.id === editingItem.id ? updatedEntry : it))
      : [...addons, updatedEntry];

    onSaveAddons(nextList);
    setModalOpen(false);
    setErrorBanner('');
  };

  const handleToggleActive = (item: PackageAddon) => {
    const nextActive = item.isActive === false;
    onSaveAddons(
      addons.map((it) => (it.id === item.id ? { ...it, isActive: nextActive } : it))
    );
  };

  const handleDelete = async (item: PackageAddon) => {
    const ok = await confirm({
      title: 'Hapus Add-On?',
      description: `Layanan tambahan "${item.name}" akan dihapus dari daftar Add-On. Pesanan lama yang sudah dibuat tidak akan terpengaruh.`,
      confirmLabel: 'Ya, Hapus',
      cancelLabel: 'Tidak',
      variant: 'danger',
    });
    if (!ok) return;
    onSaveAddons(addons.filter((it) => it.id !== item.id));
  };

  const handleLoadStarter = () => {
    onSaveAddons(
      PACKAGE_ADDONS_CATALOG.map((item) => ({
        ...item,
        isActive: true,
      }))
    );
  };

  const hasFilters = Boolean(
    searchQuery.trim() || divisionFilter !== 'all-filter' || statusFilter !== 'all'
  );

  return (
    <div className="space-y-4">
      <AdminFilterToolbar
        searchValue={searchQuery}
        onSearchChange={(val) => {
          setSearchQuery(val);
          setPage(1);
        }}
        searchPlaceholder="Cari nama Add-On atau deskripsi..."
        filters={
          <>
            <select
              value={divisionFilter}
              onChange={(e) => {
                setDivisionFilter(e.target.value);
                setPage(1);
              }}
              className={ADMIN_SELECT_CLS}
              aria-label="Filter Kategori Layanan"
            >
              <option value="all-filter">Semua Kategori</option>
              <option value="all">Umum (Semua Paket)</option>
              {divisionOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.name}
                </option>
              ))}
            </select>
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
          </>
        }
        pageSize={pageSize}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        hasActiveFilters={hasFilters}
        onReset={() => {
          setSearchQuery('');
          setDivisionFilter('all-filter');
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
            <span>Tambah Add-On</span>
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

      {/* Data Table */}
      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-800">
            <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3.5">Nama Add-On</th>
                <th className="p-3.5">Berlaku Untuk</th>
                <th className="p-3.5 text-right">Harga</th>
                <th className="p-3.5 text-center">Status</th>
                <th className="p-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {paginated.pagedItems.map((item) => {
                const isActive = item.isActive !== false;
                return (
                  <tr key={item.id} className="hover:bg-[#FAFAFA] transition-colors">
                    <td className="p-3.5">
                      <div className="font-semibold text-[#262626]">{item.name}</div>
                      {item.description && (
                        <div className="text-xs text-[#8C8C8C] mt-0.5 line-clamp-2 max-w-md">
                          {item.description}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#F5F5F5] text-slate-700 text-xs font-medium">
                        {getDivisionLabel(item.division)}
                      </span>
                    </td>
                    <td className="p-3.5 text-right font-semibold text-[#262626] tabular-nums whitespace-nowrap">
                      {formatRupiah(item.price)}
                    </td>
                    <td className="p-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(item)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                          isActive
                            ? 'bg-[#F6FFED] text-[#389E0D] hover:bg-[#D9F7BE]'
                            : 'bg-[#F5F5F5] text-[#8C8C8C] hover:bg-[#E6EBF1]'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{isActive ? 'Aktif' : 'Nonaktif'}</span>
                      </button>
                    </td>
                    <td className="p-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-[#E6F4FF] hover:text-[#1677FF] transition-colors"
                          title="Edit Add-On"
                          aria-label={`Edit ${item.name}`}
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-[#FFF1F0] hover:text-[#FF4D4F] transition-colors"
                          title="Hapus Add-On"
                          aria-label={`Hapus ${item.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {paginated.pagedItems.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-10 text-center">
                    <div className="max-w-sm mx-auto space-y-3">
                      <div className="w-10 h-10 rounded-full bg-[#F5F5F5] text-[#8C8C8C] flex items-center justify-center mx-auto">
                        <Sparkles className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-sm font-medium text-[#262626]">
                          {addons.length === 0
                            ? 'Belum ada produk Add-On'
                            : 'Tidak ada Add-On yang cocok'}
                        </p>
                        <p className="text-xs text-[#8C8C8C]">
                          {addons.length === 0
                            ? 'Tambahkan layanan tambahan seperti rias keluarga, trial makeup, atau upgrade dekorasi agar pelanggan dapat memilihnya saat booking.'
                            : 'Coba ubah kata kunci pencarian atau filter yang dipilih.'}
                        </p>
                      </div>
                      {addons.length === 0 && (
                        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={openAddModal}
                            className="h-8 px-3.5 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium inline-flex items-center gap-1.5"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Tambah Add-On</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleLoadStarter}
                            className="h-8 px-3.5 bg-[#F5F5F5] hover:bg-[#E6EBF1] text-slate-700 rounded-lg text-xs font-medium"
                          >
                            Muat Contoh Add-On
                          </button>
                        </div>
                      )}
                    </div>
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
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-[#E6EBF1] shadow-xl max-w-md w-full overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#E6EBF1] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#262626]">
                {editingItem ? 'Edit Add-On Layanan' : 'Tambah Add-On Layanan'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-[#8C8C8C] hover:bg-[#F5F5F5] hover:text-[#262626]"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-medium text-[#262626] mb-1.5">
                  Nama Add-On <span className="text-[#FF4D4F]">*</span>
                </label>
                <input
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Contoh: Tambah Rias Bridesmaid (1 Orang)"
                  className="w-full h-9 px-3 border border-[#E6EBF1] rounded-lg text-[#262626] placeholder:text-[#BFBFBF] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/20 focus:border-[#1677FF]"
                  required
                />
              </div>

              <div>
                <label className="block font-medium text-[#262626] mb-1.5">
                  Harga Add-On (Rp) <span className="text-[#FF4D4F]">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#8C8C8C] font-medium pointer-events-none">
                    Rp
                  </span>
                  <RupiahInput
                    value={formPrice}
                    zeroAsEmpty
                    onValueChange={(val) => setFormPrice(val === '' ? 0 : val)}
                    placeholder="Contoh: 400.000"
                    className="w-full h-9 pl-9 pr-3 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans tabular-nums placeholder:text-[#BFBFBF] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/20 focus:border-[#1677FF]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#262626] mb-1.5">
                  Berlaku Untuk Kategori
                </label>
                <select
                  value={formDivision}
                  onChange={(e) => setFormDivision(e.target.value)}
                  className="w-full h-9 px-3 border border-[#E6EBF1] rounded-lg bg-white text-[#262626] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/20 focus:border-[#1677FF]"
                >
                  <option value="all">Semua Kategori (Tampil di semua paket)</option>
                  {divisionOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-[#262626] mb-1.5">
                  Deskripsi Singkat (Opsional)
                </label>
                <textarea
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  rows={3}
                  placeholder="Jelaskan apa saja yang termasuk dalam Add-On ini..."
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] placeholder:text-[#BFBFBF] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/20 focus:border-[#1677FF] resize-none"
                />
              </div>

              <label className="flex items-center gap-2.5 cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-[#1677FF] focus:ring-[#1677FF]"
                />
                <span className="text-[#262626] font-medium">
                  Aktif (tampilkan di modal Detail &amp; Add-on pelanggan)
                </span>
              </label>

              <div className="pt-3 border-t border-[#E6EBF1] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-9 px-4 rounded-lg border border-[#E6EBF1] bg-white hover:bg-[#F5F5F5] text-slate-700 font-medium transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-[#1677FF] hover:bg-[#0958D9] text-white font-medium transition-colors"
                >
                  {editingItem ? 'Simpan Perubahan' : 'Simpan Add-On'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
