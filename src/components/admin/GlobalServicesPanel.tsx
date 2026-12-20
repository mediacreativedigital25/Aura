import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { BillingCycle, GlobalServiceItem } from '../../types/mua';
import { buildAuthHeaders } from '../../lib/authSession';
import { PlatformSubscriptionPanel } from './PlatformSubscriptionPanel';
import { SubscriptionOrdersPanel } from './SubscriptionOrdersPanel';
import { useConfirm, useToast } from '../common/ConfirmDialog';
import {
  AdminFilterToolbar,
  ADMIN_SELECT_CLS,
  AdminPaginationFooter,
  PageSizeOption,
  paginateList,
} from './AdminFilterToolbar';
import {
  ArrowLeft,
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
  Sparkles,
  Star,
  X,
} from 'lucide-react';

interface GlobalServicesPanelProps {
  authToken: string;
}

type PricingMode = 'dual' | 'monthly' | 'yearly';

function computeServicePricingSummary(item: GlobalServiceItem) {
  const monthlyPrice =
    typeof item.monthlyPrice === 'number' && item.monthlyPrice > 0
      ? Math.round(item.monthlyPrice)
      : item.billingCycle === 'monthly'
      ? Math.round(item.defaultPrice || 0)
      : 0;
  const yearlyPrice =
    typeof item.yearlyPrice === 'number' && item.yearlyPrice > 0
      ? Math.round(item.yearlyPrice)
      : item.billingCycle === 'yearly'
      ? Math.round(item.defaultPrice || 0)
      : 0;
  const monthlyMin =
    item.billingCycle === 'monthly' && typeof item.minDuration === 'number' && item.minDuration >= 1
      ? Math.round(item.minDuration)
      : 6;
  const yearlyMin =
    typeof item.yearlyMinDuration === 'number' && item.yearlyMinDuration >= 1
      ? Math.round(item.yearlyMinDuration)
      : item.billingCycle === 'yearly' && typeof item.minDuration === 'number' && item.minDuration >= 1
      ? Math.round(item.minDuration)
      : 1;

  const hasDualPricing = monthlyPrice > 0 && yearlyPrice > 0;
  const annualizedMonthly = monthlyPrice * 12;
  const savingsAmount = hasDualPricing ? Math.max(0, annualizedMonthly - yearlyPrice) : 0;
  const savingsPercent =
    hasDualPricing && annualizedMonthly > 0
      ? Math.round((savingsAmount / annualizedMonthly) * 100)
      : 0;
  const equivalentPerMonth = yearlyPrice > 0 ? Math.round(yearlyPrice / 12) : 0;

  return {
    monthlyPrice,
    yearlyPrice,
    monthlyMin,
    yearlyMin,
    hasDualPricing,
    annualizedMonthly,
    savingsAmount,
    savingsPercent,
    equivalentPerMonth,
  };
}

export const GlobalServicesPanel: React.FC<GlobalServicesPanelProps> = ({ authToken }) => {
  const confirm = useConfirm();
  const toast = useToast();
  const [subView, setSubView] = useState<'catalog' | 'tenants' | 'orders'>('catalog');
  const [services, setServices] = useState<GlobalServiceItem[]>([]);
  const [cycleFilter, setCycleFilter] = useState<'all' | 'dual' | BillingCycle>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingService, setEditingService] = useState<GlobalServiceItem | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formPricingMode, setFormPricingMode] = useState<PricingMode>('dual');
  const [formMonthlyPrice, setFormMonthlyPrice] = useState(89000);
  const [formMonthlyMin, setFormMonthlyMin] = useState(6);
  const [formYearlyPrice, setFormYearlyPrice] = useState(849000);
  const [formYearlyMin, setFormYearlyMin] = useState(1);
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
        const msg = String(data?.error || 'Gagal menyimpan perubahan layanan ke server.');
        setBanner({
          type: 'err',
          text: msg,
        });
        toast.error(msg);
        return false;
      }
      if (Array.isArray(data?.services)) {
        setServices(data.services as GlobalServiceItem[]);
      } else {
        setServices(nextList);
      }
      setBanner({ type: 'ok', text: successMsg });
      toast.success(successMsg);
      setTimeout(() => setBanner(null), 3500);
      return true;
    } catch {
      const msg = 'Terjadi kesalahan jaringan saat menyimpan layanan.';
      setBanner({
        type: 'err',
        text: msg,
      });
      toast.error(msg);
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const openCreateEditor = () => {
    setEditingService(null);
    setFormCode('pro');
    setFormName('');
    setFormPricingMode('dual');
    setFormMonthlyPrice(89000);
    setFormMonthlyMin(6);
    setFormYearlyPrice(849000);
    setFormYearlyMin(1);
    setFormDesc('');
    setFormFeaturesText(
      'Domain Kustom Sendiri\nNotifikasi WhatsApp Bisnis Otomatis\nPenyimpanan Media Aman'
    );
    setFormIsPopular(false);
    setFormIsActive(true);
    setIsEditorOpen(true);
  };

  const openEditEditor = (item: GlobalServiceItem) => {
    const summary = computeServicePricingSummary(item);
    setEditingService(item);
    setFormCode(item.code || 'pro');
    setFormName(item.name);

    if (summary.hasDualPricing) {
      setFormPricingMode('dual');
      setFormMonthlyPrice(summary.monthlyPrice);
      setFormMonthlyMin(summary.monthlyMin);
      setFormYearlyPrice(summary.yearlyPrice);
      setFormYearlyMin(summary.yearlyMin);
    } else if (item.billingCycle === 'yearly') {
      setFormPricingMode('yearly');
      setFormMonthlyPrice(Math.round((summary.yearlyPrice || 1200000) / 10));
      setFormMonthlyMin(6);
      setFormYearlyPrice(summary.yearlyPrice || item.defaultPrice);
      setFormYearlyMin(summary.yearlyMin);
    } else {
      setFormPricingMode('monthly');
      setFormMonthlyPrice(summary.monthlyPrice || item.defaultPrice);
      setFormMonthlyMin(summary.monthlyMin);
      setFormYearlyPrice((summary.monthlyPrice || item.defaultPrice) * 10);
      setFormYearlyMin(1);
    }

    setFormDesc(item.description);
    setFormFeaturesText(Array.isArray(item.features) ? item.features.join('\n') : '');
    setFormIsPopular(Boolean(item.isPopular));
    setFormIsActive(item.isActive);
    setIsEditorOpen(true);
  };

  const liveSimulation = useMemo(() => {
    const mPrice = Math.max(0, Math.round(Number(formMonthlyPrice) || 0));
    const mMin = Math.max(1, Math.min(60, Math.round(Number(formMonthlyMin) || 6)));
    const yPrice = Math.max(0, Math.round(Number(formYearlyPrice) || 0));
    const yMin = Math.max(1, Math.min(60, Math.round(Number(formYearlyMin) || 1)));
    const monthlyMinTotal = mPrice * mMin;
    const monthly12Total = mPrice * 12;
    const savingsAmount = Math.max(0, monthly12Total - yPrice);
    const savingsPercent =
      monthly12Total > 0 ? Math.round((savingsAmount / monthly12Total) * 100) : 0;
    const yearlyPerMonth = yPrice > 0 ? Math.round(yPrice / 12) : 0;

    return {
      mPrice,
      mMin,
      yPrice,
      yMin,
      monthlyMinTotal,
      monthly12Total,
      savingsAmount,
      savingsPercent,
      yearlyPerMonth,
    };
  }, [formMonthlyPrice, formMonthlyMin, formYearlyPrice, formYearlyMin]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;

    const okConfirm = await confirm({
      title: editingService ? `Simpan Perubahan Layanan "${formName.trim()}"?` : `Simpan Layanan Baru "${formName.trim()}"?`,
      description: 'Perubahan paket layanan langganan tenant akan langsung disimpan.',
      confirmLabel: 'Ya, Simpan',
      cancelLabel: 'Tidak',
      variant: 'primary',
    });
    if (!okConfirm) return;

    const features = formFeaturesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const normalizedCode =
      formCode
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-') || 'pro';

    const mPrice = Math.max(0, Math.round(Number(formMonthlyPrice) || 0));
    const mMin = Math.max(1, Math.min(60, Math.round(Number(formMonthlyMin) || 6)));
    const yPrice = Math.max(0, Math.round(Number(formYearlyPrice) || 0));
    const yMin = Math.max(1, Math.min(60, Math.round(Number(formYearlyMin) || 1)));

    const payloadFields: Omit<GlobalServiceItem, 'id'> =
      formPricingMode === 'dual'
        ? {
            code: normalizedCode,
            name: formName.trim(),
            category: 'subscription',
            division: 'platform',
            billingCycle: 'monthly',
            defaultPrice: mPrice,
            minDuration: mMin,
            monthlyPrice: mPrice,
            yearlyPrice: yPrice,
            yearlyMinDuration: yMin,
            description: formDesc.trim(),
            features,
            isPopular: formIsPopular,
            isActive: formIsActive,
          }
        : formPricingMode === 'yearly'
        ? {
            code: normalizedCode,
            name: formName.trim(),
            category: 'subscription',
            division: 'platform',
            billingCycle: 'yearly',
            defaultPrice: yPrice,
            minDuration: yMin,
            yearlyPrice: yPrice,
            yearlyMinDuration: yMin,
            description: formDesc.trim(),
            features,
            isPopular: formIsPopular,
            isActive: formIsActive,
          }
        : {
            code: normalizedCode,
            name: formName.trim(),
            category: 'subscription',
            division: 'platform',
            billingCycle: 'monthly',
            defaultPrice: mPrice,
            minDuration: mMin,
            monthlyPrice: mPrice,
            description: formDesc.trim(),
            features,
            isPopular: formIsPopular,
            isActive: formIsActive,
          };

    let nextList: GlobalServiceItem[];
    if (editingService) {
      nextList = services.map((s) =>
        s.id === editingService.id ? { id: s.id, ...payloadFields } : s
      );
    } else {
      const newItem: GlobalServiceItem = {
        id: `plan-${Date.now()}`,
        ...payloadFields,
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
      setIsEditorOpen(false);
    }
  };

  const handleDelete = async (item: GlobalServiceItem) => {
    const ok = await confirm({
      title: 'Hapus Paket Layanan Tenant?',
      description: `Paket "${item.name}" akan dihapus dari daftar layanan langganan platform. Tindakan ini tidak dapat dibatalkan.`,
      variant: 'danger',
      confirmLabel: 'Ya, Hapus',
      cancelLabel: 'Tidak',
    });
    if (!ok) return;
    const nextList = services.filter((s) => s.id !== item.id);
    await persistServices(nextList, `Layanan "${item.name}" berhasil dihapus.`);
  };

  const filteredServices = services.filter((s) => {
    const sum = computeServicePricingSummary(s);
    const matchesCycle =
      cycleFilter === 'all'
        ? true
        : cycleFilter === 'dual'
        ? sum.hasDualPricing
        : cycleFilter === 'monthly'
        ? sum.monthlyPrice > 0
        : sum.yearlyPrice > 0;
    if (!matchesCycle) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      (s.code || '').toLowerCase().includes(q) ||
      (s.description || '').toLowerCase().includes(q)
    );
  });

  const {
    pagedItems: pagedServices,
    totalPages,
    currentPage,
    startIdx,
    endIdx,
  } = paginateList(filteredServices, pageSize, page);

  const dualCount = services.filter((s) => computeServicePricingSummary(s).hasDualPricing).length;
  const monthlyCapableCount = services.filter(
    (s) => computeServicePricingSummary(s).monthlyPrice > 0
  ).length;
  const yearlyCapableCount = services.filter(
    (s) => computeServicePricingSummary(s).yearlyPrice > 0
  ).length;

  return (
    <div className="max-w-6xl space-y-5">
      {/* Sub-navigation switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E6EBF1] pb-3">
        <button
          type="button"
          onClick={() => {
            setSubView('catalog');
            setIsEditorOpen(false);
          }}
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
          <span>Langganan Aktif Tenant</span>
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
      ) : isEditorOpen ? (
        /* FULL-PAGE SERVICE PRICING & DETAILS EDITOR (ZERO POPUPS) */
        <div className="bg-white rounded-2xl border border-[#E6EBF1] shadow-xs overflow-hidden text-xs">
          <div className="px-5 py-4 sm:px-6 border-b border-[#F0F0F0] flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#1677FF]" />
                <h3 className="text-base font-bold text-slate-900">
                  {editingService
                    ? `Edit Paket Layanan: ${editingService.name}`
                    : 'Tambah Paket Layanan Tenant'}
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Atur skema harga bulanan serta opsi harga per tahun sekaligus lengkap dengan kalkulasi penghematannya.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setIsEditorOpen(false)}
              className="h-9 px-3.5 bg-white border border-[#E6EBF1] hover:border-[#1677FF] text-slate-700 hover:text-[#1677FF] rounded-lg font-medium inline-flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali ke Daftar Layanan</span>
            </button>
          </div>

          <form onSubmit={handleSave} className="p-5 sm:p-6 space-y-6">
            {/* Identitas Layanan */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Paket Layanan *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Paket Pro Bisnis"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Kode Tier *</label>
                <input
                  type="text"
                  required
                  placeholder="starter / pro / enterprise"
                  value={formCode}
                  onChange={(e) => setFormCode(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-[#E6EBF1] rounded-lg text-slate-800 font-mono focus:outline-none focus:border-[#1677FF]"
                />
              </div>
            </div>

            {/* Skema Harga: Bulanan vs Per Tahun Sekaligus */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[#FAFAFA] border border-[#E6EBF1] space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#1677FF]" />
                    <span>Skema Harga Layanan</span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Gunakan Skema Ganda agar tenant langsung melihat perbandingan harga bulanan vs tahunan sekaligus dan nominal hematnya.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      id: 'dual',
                      title: 'Bulanan + Tahunan Hemat',
                      desc: 'Tampilkan harga/bln sekaligus opsi per tahun lebih hemat',
                    },
                    {
                      id: 'monthly',
                      title: 'Bulanan Saja',
                      desc: 'Hanya tersedia skema pembayaran per bulan',
                    },
                    {
                      id: 'yearly',
                      title: 'Tahunan Saja',
                      desc: 'Hanya tersedia skema pembayaran per tahun',
                    },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setFormPricingMode(mode.id)}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      formPricingMode === mode.id
                        ? 'bg-[#E6F4FF] border-[#1677FF] ring-2 ring-[#1677FF]/15'
                        : 'bg-white border-[#E6EBF1] hover:border-[#91CAFF]'
                    }`}
                  >
                    <div className="font-bold text-slate-900">{mode.title}</div>
                    <div className="text-[11px] text-slate-600 mt-0.5">{mode.desc}</div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(formPricingMode === 'dual' || formPricingMode === 'monthly') && (
                  <div className="p-4 rounded-xl bg-white border border-[#E6EBF1] space-y-3">
                    <div className="font-bold text-[#1677FF] flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Tarif Paket Bulanan</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Harga per Bulan (Rp) *
                        </label>
                        <input
                          type="number"
                          required
                          min={0}
                          step={1000}
                          value={formMonthlyPrice}
                          onChange={(e) => setFormMonthlyPrice(Number(e.target.value))}
                          className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-900 font-mono focus:outline-none focus:border-[#1677FF]"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Minimal Beli (Bulan) *
                        </label>
                        <input
                          type="number"
                          required
                          min={1}
                          max={60}
                          value={formMonthlyMin}
                          onChange={(e) =>
                            setFormMonthlyMin(Math.max(1, Number(e.target.value) || 1))
                          }
                          className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-900 font-mono focus:outline-none focus:border-[#1677FF]"
                        />
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Minimal kontrak bulanan ({liveSimulation.mMin} bln):{' '}
                      <strong className="font-mono text-slate-800">
                        Rp {liveSimulation.monthlyMinTotal.toLocaleString('id-ID')}
                      </strong>
                    </div>
                  </div>
                )}

                {(formPricingMode === 'dual' || formPricingMode === 'yearly') && (
                  <div className="p-4 rounded-xl bg-white border border-[#B7EB8F] space-y-3">
                    <div className="font-bold text-[#389E0D] flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Tarif Per Tahun Sekaligus</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Harga per Tahun (Rp) *
                        </label>
                        <input
                          type="number"
                          required
                          min={0}
                          step={1000}
                          value={formYearlyPrice}
                          onChange={(e) => setFormYearlyPrice(Number(e.target.value))}
                          className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-900 font-mono focus:outline-none focus:border-[#389E0D]"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Minimal Beli (Tahun) *
                        </label>
                        <input
                          type="number"
                          required
                          min={1}
                          max={60}
                          value={formYearlyMin}
                          onChange={(e) =>
                            setFormYearlyMin(Math.max(1, Number(e.target.value) || 1))
                          }
                          className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-slate-900 font-mono focus:outline-none focus:border-[#389E0D]"
                        />
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Rata-rata per bulan jika tahunan:{' '}
                      <strong className="font-mono text-[#389E0D]">
                        Rp {liveSimulation.yearlyPerMonth.toLocaleString('id-ID')} / bln
                      </strong>
                    </div>
                  </div>
                )}
              </div>

              {/* Live Comparison Preview */}
              {formPricingMode === 'dual' && (
                <div
                  className={`p-4 rounded-xl border space-y-2 ${
                    liveSimulation.savingsAmount > 0
                      ? 'bg-[#F6FFED] border-[#B7EB8F] text-[#237804]'
                      : 'bg-[#FFFBE6] border-[#FFE58F] text-[#AD6800]'
                  }`}
                >
                  <div className="font-bold text-xs flex flex-wrap items-center justify-between gap-2">
                    <span>Simulasi Tampilan Skema Harga ke Tenant (12 Bulan)</span>
                    {liveSimulation.savingsAmount > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#389E0D] text-white text-[11px] font-bold">
                        Lebih Hemat Rp {liveSimulation.savingsAmount.toLocaleString('id-ID')} (
                        {liveSimulation.savingsPercent}%)
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
                    <div className="p-2.5 rounded-lg bg-white/80 border border-black/5">
                      <div className="text-[11px] text-slate-500">Jika Bulanan (12 × Rp {liveSimulation.mPrice.toLocaleString('id-ID')})</div>
                      <div className="font-mono font-bold text-slate-900 text-sm mt-0.5">
                        Rp {liveSimulation.monthly12Total.toLocaleString('id-ID')}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white/80 border border-black/5">
                      <div className="text-[11px] text-slate-500">Jika Per Tahun Sekaligus</div>
                      <div className="font-mono font-bold text-[#389E0D] text-sm mt-0.5">
                        Rp {liveSimulation.yPrice.toLocaleString('id-ID')}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white/80 border border-black/5">
                      <div className="text-[11px] text-slate-500">Total Penghematan</div>
                      <div className="font-mono font-bold text-[#237804] text-sm mt-0.5">
                        {liveSimulation.savingsAmount > 0
                          ? `Rp ${liveSimulation.savingsAmount.toLocaleString('id-ID')} (${liveSimulation.savingsPercent}%)`
                          : 'Belum ada selisih hemat'}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Deskripsi Singkat</label>
                <textarea
                  rows={4}
                  placeholder="Ringkasan manfaat paket langganan untuk tenant bisnis..."
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Daftar Fitur yang Didapat Tenant (1 fitur per baris)
                </label>
                <textarea
                  rows={4}
                  placeholder="Domain Kustom Sendiri&#10;Notifikasi WhatsApp Bisnis Otomatis&#10;Penyimpanan Media Aman"
                  value={formFeaturesText}
                  onChange={(e) => setFormFeaturesText(e.target.value)}
                  className="w-full px-3.5 py-2.5 border border-[#E6EBF1] rounded-lg text-slate-800 focus:outline-none focus:border-[#1677FF]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-5 pt-1">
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
                <span>Aktif &amp; Tampil di Menu Upgrade &amp; Paket Tenant</span>
              </label>
            </div>

            <div className="pt-4 border-t border-[#F0F0F0] flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-medium"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-5 py-2 bg-[#1677FF] hover:bg-[#0958D9] disabled:opacity-60 text-white rounded-lg font-semibold shadow-xs"
              >
                {isSaving ? 'Menyimpan...' : 'Simpan Paket Layanan'}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <>
          <AdminFilterToolbar
            searchValue={searchQuery}
            onSearchChange={(val) => {
              setSearchQuery(val);
              setPage(1);
            }}
            searchPlaceholder="Cari nama paket layanan, kode tier, atau deskripsi..."
            filters={
              <select
                value={cycleFilter}
                onChange={(e) => {
                  setCycleFilter(e.target.value as 'all' | 'dual' | BillingCycle);
                  setPage(1);
                }}
                className={ADMIN_SELECT_CLS}
                aria-label="Filter Skema Harga Layanan"
              >
                <option value="all">Semua Skema ({services.length})</option>
                <option value="dual">Bulanan + Tahunan Hemat ({dualCount})</option>
                <option value="monthly">Dukungan Bulanan ({monthlyCapableCount})</option>
                <option value="yearly">Dukungan Tahunan ({yearlyCapableCount})</option>
              </select>
            }
            pageSize={pageSize}
            onPageSizeChange={(sz) => {
              setPageSize(sz);
              setPage(1);
            }}
            hasActiveFilters={Boolean(searchQuery.trim() || cycleFilter !== 'all')}
            onReset={() => {
              setSearchQuery('');
              setCycleFilter('all');
              setPage(1);
            }}
            actions={
              <>
                <button
                  type="button"
                  onClick={openCreateEditor}
                  className="h-9 px-4 text-xs font-medium text-white bg-[#1677FF] hover:bg-[#0958D9] rounded-lg inline-flex items-center gap-1.5 transition-colors shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Paket Layanan</span>
                </button>
                <button
                  type="button"
                  onClick={loadServices}
                  disabled={isLoading}
                  className="h-9 px-3 text-xs text-slate-700 bg-white border border-[#E6EBF1] hover:border-[#91CAFF] rounded-lg inline-flex items-center gap-1.5 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                  <span>Muat Ulang</span>
                </button>
              </>
            }
            actionsRight={<span>{filteredServices.length} paket layanan</span>}
          />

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

          {/* Table */}
          <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] text-slate-800">
                <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-slate-500 font-bold uppercase tracking-wider text-[11px]">
                  <tr>
                    <th className="p-3.5">Paket Layanan</th>
                    <th className="p-3.5">Skema Harga (Bulanan vs Tahunan)</th>
                    <th className="p-3.5">Penghematan Tahunan</th>
                    <th className="p-3.5">Fitur Tenant</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {pagedServices.map((item) => {
                    const summary = computeServicePricingSummary(item);
                    return (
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

                        <td className="p-3.5 space-y-1.5 whitespace-nowrap">
                          {summary.monthlyPrice > 0 && (
                            <div className="text-xs">
                              <span className="inline-block px-1.5 py-0.5 rounded bg-[#E6F4FF] text-[#1677FF] text-[10px] font-semibold mr-1.5">
                                Bulanan
                              </span>
                              <span className="font-mono font-bold text-slate-900">
                                Rp {summary.monthlyPrice.toLocaleString('id-ID')}
                              </span>
                              <span className="text-[11px] text-slate-500"> / bulan</span>
                              <div className="text-[10.5px] text-slate-500 mt-0.5">
                                Min. {summary.monthlyMin} bln (12 bln = Rp{' '}
                                {summary.annualizedMonthly.toLocaleString('id-ID')})
                              </div>
                            </div>
                          )}

                          {summary.yearlyPrice > 0 && (
                            <div className="text-xs pt-1 border-t border-[#F0F0F0]">
                              <span className="inline-block px-1.5 py-0.5 rounded bg-[#F6FFED] text-[#389E0D] text-[10px] font-semibold mr-1.5">
                                Per Tahun
                              </span>
                              <span className="font-mono font-bold text-[#389E0D]">
                                Rp {summary.yearlyPrice.toLocaleString('id-ID')}
                              </span>
                              <span className="text-[11px] text-slate-500"> / tahun</span>
                              <div className="text-[10.5px] text-slate-500 mt-0.5">
                                Setara Rp {summary.equivalentPerMonth.toLocaleString('id-ID')} / bln
                              </div>
                            </div>
                          )}
                        </td>

                        <td className="p-3.5">
                          {summary.hasDualPricing ? (
                            summary.savingsAmount > 0 ? (
                              <div className="p-2.5 rounded-lg bg-[#F6FFED] border border-[#B7EB8F] space-y-0.5 max-w-[230px]">
                                <div className="text-[11px] font-bold text-[#237804]">
                                  Lebih Hemat Rp {summary.savingsAmount.toLocaleString('id-ID')}
                                </div>
                                <div className="text-[10.5px] text-[#389E0D]">
                                  Hemat {summary.savingsPercent}% jika ambil tahunan sekaligus
                                </div>
                              </div>
                            ) : (
                              <span className="text-[11px] text-slate-400">
                                Tidak ada selisih diskon tahunan
                              </span>
                            )
                          ) : (
                            <span className="text-[11px] text-slate-400">
                              Skema tunggal ({item.billingCycle === 'yearly' ? 'Tahunan' : 'Bulanan'})
                            </span>
                          )}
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
                              onClick={() => openEditEditor(item)}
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
                    );
                  })}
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
            <AdminPaginationFooter
              totalItems={filteredServices.length}
              startIdx={startIdx}
              endIdx={endIdx}
              currentPage={currentPage}
              totalPages={totalPages}
              onPageChange={setPage}
            />
          </div>
        </>
      )}
    </div>
  );
};
