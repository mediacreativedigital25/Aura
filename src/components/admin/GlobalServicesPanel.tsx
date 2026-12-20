import React, { useState, useEffect, useCallback } from 'react';
import { BillingCycle, GlobalServiceItem } from '../../types/mua';
import { buildAuthHeaders } from '../../lib/authSession';
import { PlatformSubscriptionPanel } from './PlatformSubscriptionPanel';
import { SubscriptionOrdersPanel } from './SubscriptionOrdersPanel';
import {
  Layers,
  Plus,
  Trash2,
  Pencil,
  CheckCircle2,
  ShieldAlert,
  RefreshCw,
  Calendar,
  CreditCard,
  Receipt,
  Star,
  X,
} from 'lucide-react';

interface GlobalServicesPanelProps {
  authToken: string;
}

export const GlobalServicesPanel: React.FC<GlobalServicesPanelProps> = ({ authToken }) => {
  const [subView, setSubView] = useState<'catalog' | 'tenants' | 'orders'>('catalog');
  const [services, setServices] = useState<GlobalServiceItem[]>([]);
  const [cycleFilter, setCycleFilter] = useState<'all' | BillingCycle>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<GlobalServiceItem | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formBillingCycle, setFormBillingCycle] = useState<BillingCycle>('monthly');
  const [formPrice, setFormPrice] = useState(350000);
  const [formDesc, setFormDesc] = useState('');
  const [formFeaturesText, setFormFeaturesText] = useState('');
  const [formIsPopular, setFormIsPopular] = useState(false);
  const [formIsActive, setFormIsActive] = useState(true);
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadServices = useCallback(async () => {
    if (!authToken) return;
    setIsLoading(true);
    try {
      const res = await fetch('/api/platform/services', {
        credentials: 'same-origin',
        headers: buildAuthHeaders({}, authToken),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({
          type: 'err',
          text: String(data?.error || 'Gagal memuat daftar layanan tenant.'),
        });
        return;
      }
      setServices(Array.isArray(data?.services) ? (data.services as GlobalServiceItem[]) : []);
    } catch {
      setBanner({
        type: 'err',
        text: 'Gagal menghubungi server untuk memuat katalog layanan tenant.',
      });
    } finally {
      setIsLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    loadServices();
  }, [loadServices]);

  const persistServices = async (nextList: GlobalServiceItem[], successMsg: string) => {
    setIsSaving(true);
    setBanner(null);
    try {
      const res = await fetch('/api/platform/services', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }, authToken),
        body: JSON.stringify({ services: nextList }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({
          type: 'err',
          text: String(data?.error || 'Gagal menyimpan perubahan layanan ke server.'),
        });
        return false;
      }
      if (Array.isArray(data?.services)) {
        setServices(data.services as GlobalServiceItem[]);
      } else {
        setServices(nextList);
      }
      setBanner({ type: 'ok', text: successMsg });
      setTimeout(() => setBanner(null), 3500);
      return true;
    } catch {
      setBanner({
        type: 'err',
        text: 'Terjadi kesalahan jaringan saat menyimpan layanan.',
      });
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const openCreateModal = () => {
    setEditingService(null);
    setFormCode('pro');
    setFormName('');
    setFormBillingCycle('monthly');
    setFormPrice(350000);
    setFormDesc('');
    setFormFeaturesText(
      'Custom Domain Studio Sendiri\nToken WhatsApp Fonnte Studio + Fallback\nCloudflare R2 Storage Media'
    );
    setFormIsPopular(false);
    setFormIsActive(true);
    setModalOpen(true);
  };

  const openEditModal = (item: GlobalServiceItem) => {
    setEditingService(item);
    setFormCode(item.code || 'pro');
    setFormName(item.name);
    setFormBillingCycle(item.billingCycle === 'yearly' ? 'yearly' : 'monthly');
    setFormPrice(item.defaultPrice);
    setFormDesc(item.description);
    setFormFeaturesText(Array.isArray(item.features) ? item.features.join('\n') : '');
    setFormIsPopular(Boolean(item.isPopular));
    setFormIsActive(item.isActive);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;

    const features = formFeaturesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const normalizedCode =
      formCode
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-') || 'pro';

    let nextList: GlobalServiceItem[];
    if (editingService) {
      nextList = services.map((s) =>
        s.id === editingService.id
          ? {
              ...s,
              code: normalizedCode,
              name: formName.trim(),
              category: 'subscription',
              division: 'platform',
              billingCycle: formBillingCycle,
              defaultPrice: Math.max(0, Number(formPrice) || 0),
              description: formDesc.trim(),
              features,
              isPopular: formIsPopular,
              isActive: formIsActive,
            }
          : s
      );
    } else {
      const newItem: GlobalServiceItem = {
        id: `plan-${Date.now()}`,
        code: normalizedCode,
        name: formName.trim(),
        category: 'subscription',
        division: 'platform',
        billingCycle: formBillingCycle,
        defaultPrice: Math.max(0, Number(formPrice) || 0),
        description: formDesc.trim(),
        features,
        isPopular: formIsPopular,
        isActive: formIsActive,
      };
      nextList = [...services, newItem];
    }

    const ok = await persistServices(
      nextList,
      editingService
        ? `Layanan langganan "${formName.trim()}" berhasil diperbarui.`
        : `Layanan langganan "${formName.trim()}" berhasil ditambahkan.`
    );
    if (ok) {
      setModalOpen(false);
    }
  };

  const handleDelete = async (item: GlobalServiceItem) => {
    const nextList = services.filter((s) => s.id !== item.id);
    await persistServices(nextList, `Layanan "${item.name}" berhasil dihapus.`);
  };

  const filteredServices = services.filter((s) => {
    if (cycleFilter === 'all') return true;
    return s.billingCycle === cycleFilter;
  });

  return (
    <div className="max-w-6xl space-y-5">
      {/* Sub-navigation switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E6EBF1] pb-3">
        <button
          type="button"
          onClick={() => setSubView('catalog')}
          className={`h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
            subView === 'catalog'
              ? 'bg-[#1677FF] text-white shadow-xs'
              : 'bg-white text-slate-600 border border-[#E6EBF1] hover:border-[#91CAFF] hover:text-[#1677FF]'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>Paket Layanan Tenant (Bulanan &amp; Tahunan)</span>
        </button>

        <button
          type="button"
          onClick={() => setSubView('tenants')}
          className={`h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
            subView === 'tenants'
              ? 'bg-[#1677FF] text-white shadow-xs'
              : 'bg-white text-slate-600 border border-[#E6EBF1] hover:border-[#91CAFF] hover:text-[#1677FF]'
          }`}
        >
          <CreditCard className="w-3.5 h-3.5" />
          <span>Langganan Aktif Studio Tenant</span>
        </button>

        <button
          type="button"
          onClick={() => setSubView('orders')}
          className={`h-9 px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
            subView === 'orders'
              ? 'bg-[#1677FF] text-white shadow-xs'
              : 'bg-white text-slate-600 border border-[#E6EBF1] hover:border-[#91CAFF] hover:text-[#1677FF]'
          }`}
        >
          <Receipt className="w-3.5 h-3.5" />
          <span>Checkout &amp; Konfirmasi Bayar</span>
        </button>
      </div>

      {subView === 'tenants' ? (
        <PlatformSubscriptionPanel authToken={authToken} />
      ) : subView === 'orders' ? (
        <SubscriptionOrdersPanel authToken={authToken} />
      ) : (
        <>
          {/* Header */}
          <div className="bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-slate-900 font-semibold text-base">
                <Layers className="w-4 h-4 text-[#1677FF]" />
                <span>Layanan &amp; Paket Langganan untuk Tenant</span>
              </div>
              <p className="text-xs text-slate-600">
                Atur daftar paket layanan SaaS (Paket Bulanan &amp; Paket Tahunan) yang diberikan Super Admin untuk dipilih studio tenant di menu Pengaturan Sistem &rarr; Langganan.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={loadServices}
                disabled={isLoading}
                className="h-9 px-3 text-xs text-slate-700 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg inline-flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span>Muat Ulang</span>
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="h-9 px-4 text-xs font-medium text-white bg-[#1677FF] hover:bg-[#0958D9] rounded-lg inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Paket Layanan</span>
              </button>
            </div>
          </div>

          {banner && (
            <div
              className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                banner.type === 'ok'
                  ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#237804]'
                  : 'bg-[#FFF1F0] border-[#FFA39E] text-[#A8071A]'
              }`}
            >
              <div className="flex items-center gap-2">
                {banner.type === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#389E0D] shrink-0" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-[#CF1322] shrink-0" />
                )}
                <span>{banner.text}</span>
              </div>
              <button
                type="button"
                onClick={() => setBanner(null)}
                className="opacity-70 hover:opacity-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Billing cycle filter bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-[#E6EBF1]">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {(
                [
                  { id: 'all', label: `Semua Layanan (${services.length})` },
                  {
                    id: 'monthly',
                    label: `Paket Bulanan (${services.filter((s) => s.billingCycle === 'monthly').length})`,
                  },
                  {
                    id: 'yearly',
                    label: `Paket Tahunan (${services.filter((s) => s.billingCycle === 'yearly').length})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCycleFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                    cycleFilter === tab.id
                      ? 'bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]'
                      : 'bg-[#FAFAFA] text-slate-600 border border-transparent hover:bg-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] text-slate-800">
                <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="p-3.5">Paket Layanan</th>
                    <th className="p-3.5">Siklus Tagihan</th>
                    <th className="p-3.5">Harga Langganan</th>
                    <th className="p-3.5">Fitur Tenant</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {filteredServices.map((item) => (
                    <tr key={item.id} className="hover:bg-[#FAFAFA] transition-colors align-top">
                      <td className="p-3.5">
                        <div className="font-semibold text-slate-900 flex items-center gap-1.5 flex-wrap">
                          <span>{item.name}</span>
                          {item.isPopular && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FFFBE6] text-[#AD6800] border border-[#FFE58F]">
                              <Star className="w-2.5 h-2.5 fill-current" />
                              Populer
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                          kode tier: {item.code || item.id}
                        </div>
                        {item.description && (
                          <div className="text-[11px] text-slate-500 mt-1 max-w-xs">
                            {item.description}
                          </div>
                        )}
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-semibold ${
                            item.billingCycle === 'yearly'
                              ? 'bg-[#F6FFED] text-[#389E0D] border border-[#B7EB8F]'
                              : 'bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]'
                          }`}
                        >
                          <Calendar className="w-3 h-3" />
                          <span>{item.billingCycle === 'yearly' ? 'Tahunan' : 'Bulanan'}</span>
                        </span>
                      </td>
                      <td className="p-3.5 font-mono tabular-nums text-slate-800 font-semibold whitespace-nowrap">
                        Rp {item.defaultPrice.toLocaleString('id-ID')}
                        <span className="text-[11px] font-sans font-normal text-slate-500">
                          {item.billingCycle === 'yearly' ? ' / tahun' : ' / bulan'}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <ul className="space-y-1 text-[11px] text-slate-600">
                          {(item.features || []).slice(0, 4).map((feat, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <CheckCircle2 className="w-3 h-3 text-[#389E0D] shrink-0 mt-0.5" />
                              <span>{feat}</span>
                            </li>
                          ))}
                          {(item.features || []).length > 4 && (
                            <li className="text-[10px] text-slate-400 pl-4">
                              +{(item.features || []).length - 4} fitur lainnya
                            </li>
                          )}
                        </ul>
                      </td>
                      <td className="p-3.5">
                        {item.isActive ? (
                          <span className="text-[#389E0D] text-[11px] font-medium inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Aktif</span>
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[11px]">Nonaktif</span>
                        )}
                      </td>
                      <td className="p-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="h-8 px-2.5 text-xs text-slate-700 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg inline-flex items-center gap-1"
                          >
                            <Pencil className="w-3 h-3 text-slate-500" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => handleDelete(item)}
                            className="h-8 w-8 text-slate-400 hover:text-[#CF1322] hover:bg-[#FFF1F0] rounded-lg inline-flex items-center justify-center transition-colors disabled:opacity-50"
                            title="Hapus layanan"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredServices.length === 0 && !isLoading && (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-xs text-slate-400">
                        Belum ada paket layanan langganan untuk filter ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Modal */}
          {modalOpen && (
            <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
              <div className="bg-white rounded-xl max-w-lg w-full shadow-2xl border border-[#E6EBF1] overflow-hidden text-xs my-auto">
                <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#1677FF]" />
                    <h4 className="font-sans text-base font-semibold text-slate-900">
                      {editingService ? 'Edit Paket Layanan Tenant' : 'Tambah Paket Layanan Tenant'}
                    </h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-900 hover:bg-slate-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <form onSubmit={handleSave} className="p-6 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Nama Paket Layanan *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="Contoh: Paket Pro Bulanan"
                        value={formName}
                        onChange={(e) => setFormName(e.target.value)}
                        className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Kode Tier *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="starter / pro / pro-yearly / enterprise"
                        value={formCode}
                        onChange={(e) => setFormCode(e.target.value)}
                        className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 font-mono focus:outline-none focus:border-[#1677FF]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Siklus Berlangganan *
                      </label>
                      <select
                        value={formBillingCycle}
                        onChange={(e) => setFormBillingCycle(e.target.value as BillingCycle)}
                        className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 bg-white focus:outline-none focus:border-[#1677FF]"
                      >
                        <option value="monthly">Paket Bulanan (Per Bulan)</option>
                        <option value="yearly">Paket Tahunan (Per Tahun)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Harga Langganan (Rp) *
                      </label>
                      <input
                        type="number"
                        required
                        min={0}
                        step={10000}
                        value={formPrice}
                        onChange={(e) => setFormPrice(Number(e.target.value))}
                        className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 font-mono focus:outline-none focus:border-[#1677FF]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Deskripsi Singkat</label>
                    <textarea
                      rows={2}
                      placeholder="Ringkasan manfaat paket langganan untuk studio tenant..."
                      value={formDesc}
                      onChange={(e) => setFormDesc(e.target.value)}
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Daftar Fitur yang Didapat Tenant (1 fitur per baris)
                    </label>
                    <textarea
                      rows={4}
                      placeholder="Custom Domain Studio&#10;WhatsApp Fonnte Sendiri&#10;Cloudflare R2 Storage"
                      value={formFeaturesText}
                      onChange={(e) => setFormFeaturesText(e.target.value)}
                      className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 select-none cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formIsPopular}
                        onChange={(e) => setFormIsPopular(e.target.checked)}
                        className="rounded border-slate-300 text-[#1677FF] focus:ring-[#1677FF]/25"
                      />
                      <span>Tandai sebagai Paket Populer</span>
                    </label>

                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 select-none cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formIsActive}
                        onChange={(e) => setFormIsActive(e.target.checked)}
                        className="rounded border-slate-300 text-[#1677FF] focus:ring-[#1677FF]/25"
                      />
                      <span>Aktif &amp; Tampil di Menu Langganan Tenant</span>
                    </label>
                  </div>

                  <div className="pt-3 border-t border-[#F0F0F0] flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setModalOpen(false)}
                      className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-medium"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={isSaving}
                      className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-60 text-white rounded-lg font-medium"
                    >
                      {isSaving ? 'Menyimpan...' : 'Simpan Paket Layanan'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
