import React, { useMemo, useState } from 'react';
import { PackageAddon, ServiceCategoryItem } from '../../types/mua';
import { PACKAGE_ADDONS_CATALOG } from '../../lib/bookingCategories';
import { formatRupiah } from '../../lib/fonnte';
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
  AlertCircle,
  Sparkles,
  RotateCcw,
} from 'lucide-react';

interface PackageAddonsPanelProps {
  addons?: PackageAddon[];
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
  const toast = useToast();

  const isUsingFallback = !Array.isArray(addons);
  const items: PackageAddon[] = useMemo(
    () => (Array.isArray(addons) ? addons : PACKAGE_ADDONS_CATALOG),
    [addons]
  );

  const categoryOptions = useMemo(() => {
    const active = categories.filter((c) => c.isActive);
    if (active.length > 0) return active;
    return [
      { id: 'makeup', name: 'Makeup', isActive: true },
      { id: 'decor', name: 'Decor', isActive: true },
    ];
  }, [categories]);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PackageAddon | null>(null);
  const [formName, setFormName] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formDivision, setFormDivision] = useState<string>('all');
  const [formPrice, setFormPrice] = useState<string>('0');
  const [formDesc, setFormDesc] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [errorBanner, setErrorBanner] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [divisionFilter, setDivisionFilter] = useState<string>('all_filter');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);
  const [page, setPage] = useState(1);

  const resolveDivisionLabel = (division?: string): string => {
    if (!division || division === 'all') return 'Semua Kategori';
    const matched = categories.find((c) => c.id === division) || categoryOptions.find((c) => c.id === division);
    if (matched) return matched.name;
    if (division === 'makeup') return 'Makeup';
    if (division === 'decor') return 'Decor';
    return division;
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((it) => {
      const isItemActive = it.isActive !== false;
      if (statusFilter === 'active' && !isItemActive) return false;
      if (statusFilter === 'inactive' && isItemActive) return false;

      const itemDiv = it.division || 'all';
      if (divisionFilter !== 'all_filter') {
        if (itemDiv !== divisionFilter) return false;
      }

      if (q) {
        const matchName = it.name.toLowerCase().includes(q);
        const matchId = it.id.toLowerCase().includes(q);
        const matchDesc = (it.description || '').toLowerCase().includes(q);
        if (!matchName && !matchId && !matchDesc) return false;
      }
      return true;
    });
  }, [items, searchQuery, statusFilter, divisionFilter]);

  const paginated = useMemo(
    () => paginateList(filteredItems, pageSize, page),
    [filteredItems, pageSize, page]
  );

  const openAddModal = () => {
    setEditingItem(null);
    setFormName('');
    setFormSlug('');
    setFormDivision('all');
    setFormPrice('');
    setFormDesc('');
    setFormActive(true);
    setErrorBanner('');
    setModalOpen(true);
  };

  const openEditModal = (item: PackageAddon) => {
    setEditingItem(item);
    setFormName(item.name);
    setFormSlug(item.id);
    setFormDivision(item.division || 'all');
    setFormPrice(String(Math.max(0, Number(item.price) || 0)));
    setFormDesc(item.description || '');
    setFormActive(item.isActive !== false);
    setErrorBanner('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    if (!cleanName) return;

    const numericPrice = Math.max(0, Math.round(Number(formPrice) || 0));
    const cleanId = editingItem
      ? editingItem.id
      : slugifyId(formSlug || `addon-${cleanName}`);

    if (!cleanId) {
      setErrorBanner('Kode add-on layanan tidak valid.');
      return;
    }

    if (!editingItem && items.some((it) => it.id === cleanId)) {
      setErrorBanner(`Kode "${cleanId}" sudah digunakan. Gunakan nama atau kode lain.`);
      return;
    }

    const ok = await confirm({
      title: editingItem ? 'Simpan Perubahan Add-on?' : 'Simpan Add-on Baru?',
      description: `Add-on "${cleanName}" (${formatRupiah(numericPrice)}) akan disimpan ke daftar layanan tambahan.`,
      confirmLabel: 'Ya, Simpan',
      cancelLabel: 'Tidak',
      variant: 'primary',
    });
    if (!ok) return;

    const updatedEntry: PackageAddon = {
      id: cleanId,
      name: cleanName,
      price: numericPrice,
      description: formDesc.trim() || undefined,
      division: formDivision || 'all',
      isActive: formActive,
    };

    const nextList = editingItem
      ? items.map((it) => (it.id === editingItem.id ? updatedEntry : it))
      : [...items, updatedEntry];

    onSaveAddons(nextList);
    setErrorBanner('');
    setModalOpen(false);
    toast.success(`Add-on "${cleanName}" berhasil disimpan.`);
  };

  const handleToggleActive = (item: PackageAddon) => {
    const currentlyActive = item.isActive !== false;
    const nextList = items.map((it) =>
      it.id === item.id ? { ...it, isActive: !currentlyActive } : it
    );
    onSaveAddons(nextList);
  };

  const handleDelete = async (item: PackageAddon) => {
    const ok = await confirm({
      title: 'Hapus Add-on Layanan?',
      description: `Add-on "${item.name}" akan dihapus permanen dari pilihan detail paket. Tindakan ini tidak dapat dibatalkan.`,
      variant: 'danger',
      confirmLabel: 'Ya, Hapus',
      cancelLabel: 'Tidak',
    });
    if (!ok) return;
    const nextList = items.filter((it) => it.id !== item.id);
    onSaveAddons(nextList);
    setErrorBanner('');
    toast.success(`Add-on "${item.name}" berhasil dihapus.`);
  };

  const handleResetDefaults = async () => {
    const ok = await confirm({
      title: 'Muat Template Add-on Bawaan?',
      description:
        'Daftar Add-on Layanan akan diisi dengan 6 template bawaan (Makeup & Decor).',
      confirmLabel: 'Ya, Muat Template',
      cancelLabel: 'Tidak',
      variant: 'primary',
    });
    if (!ok) return;
    onSaveAddons(PACKAGE_ADDONS_CATALOG.map((item) => ({ ...item, isActive: true })));
    toast.success('Template Add-on bawaan berhasil disimpan.');
  };

  const activeCount = items.filter((i) => i.isActive !== false).length;
  const averagePrice = useMemo(() => {
    if (items.length === 0) return 0;
    const total = items.reduce((sum, item) => sum + (Number(item.price) || 0), 0);
    return Math.round(total / items.length);
  }, [items]);

  const hasFilters = Boolean(
    searchQuery.trim() || divisionFilter !== 'all_filter' || statusFilter !== 'all'
  );

  return (
    <div className="space-y-4">
      <AdminFilterToolbar
        searchValue={searchQuery}
        onSearchChange={(val) => {
          setSearchQuery(val);
          setPage(1);
        }}
        searchPlaceholder="Cari nama add-on, kode, atau deskripsi..."
        filters={
          <>
            <select
              value={divisionFilter}
              onChange={(e) => {
                setDivisionFilter(e.target.value);
                setPage(1);
              }}
              className={ADMIN_SELECT_CLS}
              aria-label="Filter Kategori Add-on"
            >
              <option value="all_filter">Semua Kategori</option>
              <option value="all">Berlaku Umum (Semua)</option>
              {categoryOptions.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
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
              aria-label="Filter Status Add-on"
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
          setDivisionFilter('all_filter');
          setStatusFilter('all');
          setPage(1);
        }}
        actions={
          <div className="flex items-center gap-2">
            {items.length === 0 && (
              <button
                type="button"
                onClick={handleResetDefaults}
                className="h-9 px-3 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Muat Template</span>
              </button>
            )}
            <button
              type="button"
              onClick={openAddModal}
              className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Add-on</span>
            </button>
          </div>
        }
      />

      {isUsingFallback && (
        <div className="p-3.5 rounded-xl bg-[#E6F4FF] border border-[#91CAFF] text-xs text-[#0958D9] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start sm:items-center gap-2">
            <Sparkles className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              Menampilkan daftar Add-on bawaan. Tambah, ubah, atau hapus item apa pun untuk menyimpan konfigurasi khusus bisnis Anda.
            </span>
          </div>
        </div>
      )}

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
            Total Add-on Layanan
          </span>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] mt-1 tabular-nums">
            {items.length}
          </p>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">
            Status Aktif
          </span>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#389E0D] mt-1 tabular-nums">
            {activeCount}
          </p>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <span className="text-[11px] text-[#8C8C8C] font-semibold uppercase tracking-wider block">
            Rata-rata Biaya Tambahan
          </span>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] mt-1 tabular-nums">
            {formatRupiah(averagePrice)}
          </p>
        </div>
      </div>

      {/* Data Table */}
      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-800">
            <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3.5">Nama Add-on</th>
                <th className="p-3.5">Kategori Layanan</th>
                <th className="p-3.5">Harga Tambahan</th>
                <th className="p-3.5 text-center">Status</th>
                <th className="p-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {paginated.pagedItems.map((item) => {
                const isActive = item.isActive !== false;
                return (
                  <tr key={item.id} className="hover:bg-[#FAFAFA] transition-colors">
                    <td className="p-3.5 max-w-md">
                      <div className="font-semibold text-[#262626]">{item.name}</div>
                      {item.description && (
                        <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                          {item.description}
                        </div>
                      )}
                      <div className="font-mono text-[10px] text-[#8C8C8C] mt-1">{item.id}</div>
                    </td>
                    <td className="p-3.5">
                      <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-[#F5F5F5] text-slate-700 text-[11px] font-medium">
                        {resolveDivisionLabel(item.division)}
                      </span>
                    </td>
                    <td className="p-3.5 font-bold text-[#262626] tabular-nums">
                      + {formatRupiah(item.price)}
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
                          className="p-1.5 text-slate-600 hover:text-[#1677FF] hover:bg-[#F5F5F5] rounded-md transition-colors"
                          title="Ubah Add-on"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="p-1.5 text-[#8C8C8C] hover:text-[#CF1322] hover:bg-[#FFF1F0] rounded-md transition-colors"
                          title="Hapus Add-on"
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
                  <td colSpan={5} className="p-8 text-center text-[#8C8C8C]">
                    {hasFilters
                      ? 'Tidak ada add-on layanan yang cocok dengan filter.'
                      : 'Belum ada data add-on layanan.'}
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
                {editingItem ? 'Edit Add-on Layanan' : 'Tambah Add-on Layanan Baru'}
              </h4>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
                aria-label="Tutup modal add-on"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-3.5">
              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Nama Add-on *
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="Contoh: Tambah Rias Bridesmaid / Keluarga (1 Orang)"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-[#E6EBF1] rounded-xl text-[#262626] focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Kategori Layanan
                  </label>
                  <select
                    value={formDivision}
                    onChange={(e) => setFormDivision(e.target.value)}
                    className="w-full px-3 py-2.5 border border-[#E6EBF1] rounded-xl text-[#262626] bg-white focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                  >
                    <option value="all">Semua Kategori</option>
                    {categoryOptions.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Harga Tambahan (IDR) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    step={1000}
                    placeholder="400000"
                    value={formPrice}
                    onChange={(e) => setFormPrice(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-[#E6EBF1] rounded-xl text-[#262626] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Kode Referensi
                </label>
                <input
                  type="text"
                  disabled={Boolean(editingItem)}
                  placeholder={slugifyId(formName ? `addon-${formName}` : '') || 'otomatis-dari-nama'}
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
                  placeholder="Keterangan singkat fasilitas tambahan yang didapatkan klien..."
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
                  Aktifkan agar tampil di pilihan detail paket klien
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
