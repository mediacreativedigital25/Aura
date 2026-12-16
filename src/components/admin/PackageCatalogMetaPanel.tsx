import React, { useState } from 'react';
import { ServiceCategoryItem, EventTypeItem, ServicePackage } from '../../types/mua';
import { getPackageDivision } from '../../lib/bookingCategories';
import {
  FolderKanban,
  CalendarHeart,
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
  const isCategoryMode = mode === 'categories';
  const items = isCategoryMode ? categories : eventTypes;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ServiceCategoryItem | EventTypeItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formSlug, setFormSlug] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string>('');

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

  const handleSave = (e: React.FormEvent) => {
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

  const handleDelete = (item: ServiceCategoryItem | EventTypeItem) => {
    const usage = getUsageCount(item.id);
    if (usage > 0) {
      setErrorBanner(
        `Tidak dapat menghapus "${item.name}" karena masih digunakan oleh ${usage} paket layanan di Daftar Harga.`
      );
      return;
    }
    const nextList = items.filter((it) => it.id !== item.id);
    if (isCategoryMode) {
      onSaveCategories(nextList);
    } else {
      onSaveEventTypes(nextList);
    }
    setErrorBanner('');
  };

  const activeCount = items.filter((i) => i.isActive).length;

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="bg-white p-5 rounded-xl border border-stone-200/90 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-stone-900 text-amber-200 flex items-center justify-center shrink-0">
            {isCategoryMode ? (
              <FolderKanban className="w-5 h-5" />
            ) : (
              <CalendarHeart className="w-5 h-5" />
            )}
          </div>
          <div>
            <h3 className="font-serif text-xl font-normal text-stone-950">
              {isCategoryMode ? 'Kategori Layanan Paket' : 'Jenis Acara Layanan'}
            </h3>
            <p className="text-xs text-stone-600 mt-0.5">
              {isCategoryMode
                ? 'Kelola divisi atau kategori utama paket layanan (misalnya Makeup dan Decor) yang digunakan pada katalog Daftar Harga.'
                : 'Kelola daftar jenis acara (seperti Wedding, Lamaran, Wisuda, Prewedding) untuk pengelompokan paket.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>{isCategoryMode ? 'Tambah Kategori' : 'Tambah Jenis Acara'}</span>
        </button>
      </div>

      {errorBanner && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner('')}
            className="text-rose-500 hover:text-rose-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-xl border border-stone-200/90 shadow-xs">
          <span className="text-xs text-stone-700 font-semibold">
            {isCategoryMode ? 'Total Kategori' : 'Total Jenis Acara'}
          </span>
          <p className="font-serif text-2xl font-bold text-stone-950 mt-1 tabular-nums">
            {items.length}
          </p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-stone-200/90 shadow-xs">
          <span className="text-xs text-stone-700 font-semibold">Status Aktif</span>
          <p className="font-serif text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
            {activeCount}
          </p>
        </div>
        <div className="bg-white p-4 rounded-xl border border-stone-200/90 shadow-xs">
          <span className="text-xs text-stone-700 font-semibold">Total Paket Terdaftar</span>
          <p className="font-serif text-2xl font-bold text-stone-950 mt-1 tabular-nums">
            {packages.length}
          </p>
        </div>
      </div>

      {/* Data Table */}
      <div className="bg-white rounded-xl border border-stone-200/90 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-stone-800">
            <thead className="bg-stone-100/90 border-b border-stone-200 text-stone-700 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3.5">{isCategoryMode ? 'Nama Kategori' : 'Nama Jenis Acara'}</th>
                <th className="p-3.5">Kode</th>
                <th className="p-3.5">Deskripsi</th>
                <th className="p-3.5 text-center">Jumlah Paket</th>
                <th className="p-3.5 text-center">Status</th>
                <th className="p-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200/80">
              {items.map((item) => {
                const count = getUsageCount(item.id);
                return (
                  <tr key={item.id} className="hover:bg-stone-50/70 transition-colors">
                    <td className="p-3.5 font-semibold text-stone-900">{item.name}</td>
                    <td className="p-3.5 font-mono text-[11px] text-stone-500">{item.id}</td>
                    <td className="p-3.5 text-stone-600 max-w-xs">
                      {item.description || '-'}
                    </td>
                    <td className="p-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => onNavigateToPackages(item.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-stone-100 hover:bg-stone-200 text-stone-800 font-medium transition-colors tabular-nums"
                        title="Lihat paket di Daftar Harga"
                      >
                        <span>{count} Paket</span>
                        <ArrowRight className="w-3 h-3 text-stone-500" />
                      </button>
                    </td>
                    <td className="p-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(item)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                          item.isActive
                            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-stone-100 text-stone-500 hover:bg-stone-200'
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
                          className="p-1.5 text-stone-600 hover:text-stone-900 hover:bg-stone-100 rounded-md transition-colors"
                          title="Ubah"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item)}
                          className="p-1.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors"
                          title="Hapus"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {items.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-stone-400">
                    Belum ada data {isCategoryMode ? 'kategori' : 'jenis acara'}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-60 bg-stone-950/75 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-stone-200 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-3 border-b border-stone-100">
              <h4 className="font-serif text-lg font-normal text-stone-950">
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
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5">
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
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
                  className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-400"
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Kode Referensi (Slug)
                </label>
                <input
                  type="text"
                  disabled={Boolean(editingItem)}
                  placeholder={slugifyId(formName) || 'otomatis-dari-nama'}
                  value={formSlug}
                  onChange={(e) => setFormSlug(slugifyId(e.target.value))}
                  className={`w-full px-3.5 py-2.5 border border-stone-200 rounded-xl font-mono focus:outline-none ${
                    editingItem
                      ? 'bg-stone-100 text-stone-500 cursor-not-allowed'
                      : 'text-stone-900'
                  }`}
                />
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">Deskripsi</label>
                <textarea
                  rows={2}
                  placeholder="Keterangan singkat..."
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-stone-200 rounded-xl text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-400"
                />
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={formActive}
                  onChange={(e) => setFormActive(e.target.checked)}
                  className="rounded border-stone-300 text-stone-900 focus:ring-stone-500"
                />
                <span className="font-medium text-stone-700">
                  Aktifkan agar tampil di pilihan form paket
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-3 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-stone-600 hover:text-stone-900 bg-stone-100 hover:bg-stone-200 rounded-lg font-medium transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg font-medium transition-colors"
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
