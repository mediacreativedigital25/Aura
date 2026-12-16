import React, { useState, useMemo } from 'react';
import {
  Tag,
  Plus,
  Search,
  Percent,
  Sparkles,
  Layers,
  Calendar,
  CheckCircle2,
  Copy,
  Check,
  Edit2,
  Trash2,
  Power,
  Calculator,
  X,
  RefreshCw,
  ShoppingBag,
} from 'lucide-react';
import {
  Promotion,
  PromotionType,
  DiscountValueType,
  BookingCategory,
  ServicePackage,
} from '../../types/mua';
import { formatRupiah, formatIndonesianDate } from '../../lib/fonnte';
import { calculatePromoDiscount } from '../../lib/store';

interface PromotionsPanelProps {
  promotions: Promotion[];
  packages: ServicePackage[];
  onSavePromotions: (promos: Promotion[]) => void;
}

type SubTab = 'all' | 'coupon' | 'category' | 'product' | 'simulator';

export const PromotionsPanel: React.FC<PromotionsPanelProps> = ({
  promotions,
  packages,
  onSavePromotions,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'expired'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | BookingCategory>('all');

  // Copy status
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingPromo, setEditingPromo] = useState<Promotion | null>(null);

  // Form State
  const [formName, setFormName] = useState('');
  const [formType, setFormType] = useState<PromotionType>('coupon');
  const [formCode, setFormCode] = useState('');
  const [formDiscountType, setFormDiscountType] = useState<DiscountValueType>('percentage');
  const [formDiscountValue, setFormDiscountValue] = useState<number>(10);
  const [formMinSpend, setFormMinSpend] = useState<number>(0);
  const [formMaxDiscount, setFormMaxDiscount] = useState<number>(0);
  const [formTargetCategory, setFormTargetCategory] = useState<BookingCategory | 'all'>('all');
  const [formTargetPackageIds, setFormTargetPackageIds] = useState<string[]>([]);
  const [formUsageLimit, setFormUsageLimit] = useState<number>(0);
  const [formValidFrom, setFormValidFrom] = useState('');
  const [formValidUntil, setFormValidUntil] = useState('');
  const [formIsActive, setFormIsActive] = useState(true);
  const [formDescription, setFormDescription] = useState('');

  // Simulator State
  const [simPackageId, setSimPackageId] = useState<string>(packages[0]?.id || '');
  const [simCategory, setSimCategory] = useState<BookingCategory>('makeup');
  const [simSubtotal, setSimSubtotal] = useState<number>(packages[0]?.price || 3500000);
  const [simCouponCode, setSimCouponCode] = useState<string>('');

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  // Summary Metrics
  const stats = useMemo(() => {
    const totalActive = promotions.filter((p) => p.isActive).length;
    const totalCoupons = promotions.filter((p) => p.type === 'coupon' && p.isActive).length;
    const totalCategoryRules = promotions.filter((p) => p.type === 'category' && p.isActive).length;
    const totalProductRules = promotions.filter((p) => p.type === 'product' && p.isActive).length;
    const totalUsage = promotions.reduce((acc, p) => acc + (p.usageCount || 0), 0);
    return {
      totalActive,
      totalCoupons,
      totalCategoryRules,
      totalProductRules,
      totalUsage,
    };
  }, [promotions]);

  // Filtered List
  const filteredPromotions = useMemo(() => {
    return promotions.filter((promo) => {
      // SubTab filter
      if (activeSubTab === 'coupon' && promo.type !== 'coupon') return false;
      if (activeSubTab === 'category' && promo.type !== 'category') return false;
      if (activeSubTab === 'product' && promo.type !== 'product') return false;

      // Status filter
      if (statusFilter === 'active' && !promo.isActive) return false;
      if (statusFilter === 'inactive' && promo.isActive) return false;
      if (statusFilter === 'expired') {
        if (!promo.validUntil || promo.validUntil >= todayStr) return false;
      }

      // Category filter
      if (categoryFilter !== 'all') {
        if (promo.targetCategory && promo.targetCategory !== 'all' && promo.targetCategory !== categoryFilter) {
          return false;
        }
      }

      // Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchName = promo.name.toLowerCase().includes(q);
        const matchCode = (promo.code || '').toLowerCase().includes(q);
        const matchDesc = (promo.description || '').toLowerCase().includes(q);
        if (!matchName && !matchCode && !matchDesc) return false;
      }

      return true;
    });
  }, [promotions, activeSubTab, statusFilter, categoryFilter, searchQuery, todayStr]);

  // Open Add Modal
  const handleOpenAddModal = (defaultType: PromotionType = 'coupon') => {
    const defaultFrom = todayStr;
    const nextYear = new Date();
    nextYear.setFullYear(nextYear.getFullYear() + 1);
    const defaultUntil = nextYear.toISOString().split('T')[0];

    setEditingPromo(null);
    setFormType(defaultType);
    setFormName(
      defaultType === 'coupon'
        ? 'Kupon Diskon Spesial 2026'
        : defaultType === 'category'
        ? 'Diskon Kategori Dekorasi & Rias'
        : 'Diskon Khusus Paket Pengantin'
    );
    setFormCode(defaultType === 'coupon' ? generateRandomCode() : '');
    setFormDiscountType('percentage');
    setFormDiscountValue(10);
    setFormMinSpend(2500000);
    setFormMaxDiscount(1000000);
    setFormTargetCategory(defaultType === 'category' ? 'both' : 'all');
    setFormTargetPackageIds(defaultType === 'product' && packages[0] ? [packages[0].id] : []);
    setFormUsageLimit(50);
    setFormValidFrom(defaultFrom);
    setFormValidUntil(defaultUntil);
    setFormIsActive(true);
    setFormDescription('Potongan diskon untuk pelanggan pada pesanan reservasi.');
    setIsModalOpen(true);
  };

  // Open Edit Modal
  const handleOpenEditModal = (promo: Promotion) => {
    setEditingPromo(promo);
    setFormType(promo.type);
    setFormName(promo.name);
    setFormCode(promo.code || '');
    setFormDiscountType(promo.discountType);
    setFormDiscountValue(promo.discountValue);
    setFormMinSpend(promo.minSpend || 0);
    setFormMaxDiscount(promo.maxDiscount || 0);
    setFormTargetCategory(promo.targetCategory || 'all');
    setFormTargetPackageIds(promo.targetPackageIds || []);
    setFormUsageLimit(promo.usageLimit || 0);
    setFormValidFrom(promo.validFrom || '');
    setFormValidUntil(promo.validUntil || '');
    setFormIsActive(promo.isActive);
    setFormDescription(promo.description || '');
    setIsModalOpen(true);
  };

  // Generate random coupon code
  const generateRandomCode = () => {
    const prefixes = ['AURA', 'BRIDE', 'WEDDING', 'DEKOR', 'GLAM', 'BERKAH'];
    const prefix = prefixes[Math.floor(Math.random() * prefixes.length)];
    const randomNum = Math.floor(100 + Math.random() * 900);
    return `${prefix}${randomNum}`;
  };

  // Save Modal
  const handleSavePromo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;

    const promoData: Promotion = {
      id: editingPromo ? editingPromo.id : `promo-${Date.now()}`,
      name: formName.trim(),
      type: formType,
      code: formType === 'coupon' ? formCode.trim().toUpperCase() : undefined,
      discountType: formDiscountType,
      discountValue: Math.max(1, Number(formDiscountValue) || 0),
      minSpend: formMinSpend > 0 ? Number(formMinSpend) : undefined,
      maxDiscount: formDiscountType === 'percentage' && formMaxDiscount > 0 ? Number(formMaxDiscount) : undefined,
      targetCategory: formTargetCategory,
      targetPackageIds: formType === 'product' ? formTargetPackageIds : undefined,
      usageLimit: formUsageLimit > 0 ? Number(formUsageLimit) : undefined,
      usageCount: editingPromo ? editingPromo.usageCount : 0,
      validFrom: formValidFrom || todayStr,
      validUntil: formValidUntil || '2026-12-31',
      isActive: formIsActive,
      description: formDescription.trim(),
      createdAt: editingPromo ? editingPromo.createdAt : new Date().toISOString(),
    };

    let next: Promotion[];
    if (editingPromo) {
      next = promotions.map((p) => (p.id === editingPromo.id ? promoData : p));
    } else {
      next = [promoData, ...promotions];
    }

    onSavePromotions(next);
    setIsModalOpen(false);
  };

  // Toggle Active
  const handleToggleActive = (id: string) => {
    const next = promotions.map((p) => {
      if (p.id !== id) return p;
      return { ...p, isActive: !p.isActive };
    });
    onSavePromotions(next);
  };

  // Delete Promo
  const handleDeletePromo = (id: string, name: string) => {
    if (window.confirm(`Apakah Anda yakin ingin menghapus promosi "${name}"?`)) {
      const next = promotions.filter((p) => p.id !== id);
      onSavePromotions(next);
    }
  };

  // Copy Code
  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2500);
  };

  // Simulation calculation
  const simResult = useMemo(() => {
    return calculatePromoDiscount({
      subtotal: simSubtotal,
      category: simCategory,
      packageId: simPackageId,
      couponCode: simCouponCode,
      promotions,
    });
  }, [simSubtotal, simCategory, simPackageId, simCouponCode, promotions]);

  const categoryLabelMap: Record<string, string> = {
    all: 'Semua Kategori',
    decor: 'Dekorasi Saja',
    makeup: 'Tata Rias Saja',
    both: 'Dekorasi & Tata Rias (Paket Lengkap)',
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl border border-stone-200/90 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-[11px] font-semibold text-rose-600 uppercase tracking-wider block">
              Penjualan &amp; Pemasaran
            </span>
          </div>
          <h2 className="font-serif text-2xl font-normal text-stone-950">
            Manajemen Promosi &amp; Kupon Diskon
          </h2>
          <p className="text-xs text-stone-600 mt-1 max-w-2xl leading-relaxed">
            Atur diskon otomatis per kategori acara (Dekorasi/Makeup), diskon khusus per paket produk,
            serta kode kupon voucher untuk menarik calon pengantin.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0 self-start lg:self-auto flex-wrap">
          <button
            type="button"
            onClick={() => setActiveSubTab('simulator')}
            className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-medium transition-colors border flex items-center gap-2 ${
              activeSubTab === 'simulator'
                ? 'bg-stone-900 text-white border-stone-900 shadow-xs'
                : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
            }`}
          >
            <Calculator className="w-4 h-4 text-amber-300" />
            <span>Simulator Diskon</span>
          </button>

          <button
            type="button"
            onClick={() => handleOpenAddModal('coupon')}
            className="min-h-[40px] px-4 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-medium transition-colors shadow-xs flex items-center gap-2"
          >
            <Plus className="w-4 h-4 text-emerald-400" />
            <span>Tambah Promosi Baru</span>
          </button>
        </div>
      </div>

      {/* KPI Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-xl border border-stone-200/90 shadow-xs">
          <div className="flex items-center justify-between text-stone-500 mb-2">
            <span className="text-xs font-semibold text-stone-700">Promosi Aktif</span>
            <Tag className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="font-serif text-2xl font-bold text-stone-950 tabular-nums">
            {stats.totalActive}
          </p>
          <span className="text-xs text-stone-600 mt-0.5 block">
            dari total {promotions.length} aturan promo
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-stone-200/90 shadow-xs">
          <div className="flex items-center justify-between text-stone-500 mb-2">
            <span className="text-xs font-semibold text-stone-700">Kode Kupon</span>
            <Percent className="w-4 h-4 text-rose-500" />
          </div>
          <p className="font-serif text-2xl font-bold text-stone-950 tabular-nums">
            {stats.totalCoupons}
          </p>
          <span className="text-xs text-stone-600 mt-0.5 block">
            Voucher aktif siap pakai
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-stone-200/90 shadow-xs">
          <div className="flex items-center justify-between text-stone-500 mb-2">
            <span className="text-xs font-semibold text-stone-700">Diskon Kategori</span>
            <Layers className="w-4 h-4 text-amber-500" />
          </div>
          <p className="font-serif text-2xl font-bold text-stone-950 tabular-nums">
            {stats.totalCategoryRules}
          </p>
          <span className="text-xs text-stone-600 mt-0.5 block">
            Dekorasi / Makeup / Bundling
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-stone-200/90 shadow-xs">
          <div className="flex items-center justify-between text-stone-500 mb-2">
            <span className="text-xs font-semibold text-stone-700">Diskon Produk</span>
            <ShoppingBag className="w-4 h-4 text-indigo-500" />
          </div>
          <p className="font-serif text-2xl font-bold text-stone-950 tabular-nums">
            {stats.totalProductRules}
          </p>
          <span className="text-xs text-stone-600 mt-0.5 block">
            Promo paket layanan tertentu
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-stone-200/90 shadow-xs col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-stone-500 mb-2">
            <span className="text-xs font-semibold text-stone-700">Total Pemakaian</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <p className="font-serif text-2xl font-bold text-stone-950 tabular-nums">
            {stats.totalUsage}
          </p>
          <span className="text-xs text-stone-600 mt-0.5 block">
            Transaksi berhasil terdiskon
          </span>
        </div>
      </div>

      {/* Main Tab Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-200 pb-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 scrollbar-none">
          {[
            { id: 'all', label: 'Semua Promosi', count: promotions.length },
            { id: 'coupon', label: 'Kode Kupon', count: stats.totalCoupons },
            { id: 'category', label: 'Diskon per Kategori', count: stats.totalCategoryRules },
            { id: 'product', label: 'Diskon per Produk', count: stats.totalProductRules },
            { id: 'simulator', label: 'Simulator & Uji Diskon' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id as SubTab)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                activeSubTab === tab.id
                  ? 'bg-stone-900 text-white shadow-xs'
                  : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-md ${
                    activeSubTab === tab.id ? 'bg-stone-800 text-stone-200' : 'bg-stone-200/70 text-stone-600'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {activeSubTab !== 'simulator' && (
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari kupon / promosi..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-1.5 bg-white border border-stone-200 rounded-lg text-xs text-stone-900 w-44 sm:w-56 focus:outline-none focus:ring-1 focus:ring-stone-400"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg text-xs text-stone-700 focus:outline-none"
            >
              <option value="all">Semua Status</option>
              <option value="active">Hanya Aktif</option>
              <option value="inactive">Non-Aktif</option>
              <option value="expired">Kedaluwarsa</option>
            </select>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as any)}
              className="px-2.5 py-1.5 bg-white border border-stone-200 rounded-lg text-xs text-stone-700 focus:outline-none"
            >
              <option value="all">Semua Kategori</option>
              <option value="decor">Kategori Dekorasi</option>
              <option value="makeup">Kategori Tata Rias</option>
              <option value="both">Paket Lengkap</option>
            </select>
          </div>
        )}
      </div>

      {/* VIEW: SIMULATOR & CALCULATOR */}
      {activeSubTab === 'simulator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white p-5 sm:p-6 rounded-2xl border border-stone-200/90 shadow-xs space-y-4">
            <div>
              <h3 className="font-serif text-lg font-normal text-stone-950">
                Simulator Perhitungan Diskon &amp; Kupon
              </h3>
              <p className="text-xs text-stone-600 mt-0.5">
                Uji langsung bagaimana kombinasi kategori, produk paket, dan kode kupon menghitung potongan harga sebelum diterapkan ke pemesanan klien.
              </p>
            </div>

            <div className="space-y-4 pt-2 text-xs">
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Pilih Paket Layanan yang Disimulasikan:
                </label>
                <select
                  value={simPackageId}
                  onChange={(e) => {
                    const selId = e.target.value;
                    setSimPackageId(selId);
                    const found = packages.find((p) => p.id === selId);
                    if (found) {
                      setSimSubtotal(found.price);
                      setSimCategory(found.serviceDivision === 'decor' ? 'decor' : 'makeup');
                    }
                  }}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg text-stone-900 text-xs"
                >
                  {packages.map((pkg) => (
                    <option key={pkg.id} value={pkg.id}>
                      {pkg.name} — {formatRupiah(pkg.price)} ({pkg.serviceDivision === 'decor' ? 'Dekorasi' : 'Tata Rias'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Kategori Pemesanan:
                  </label>
                  <select
                    value={simCategory}
                    onChange={(e) => setSimCategory(e.target.value as BookingCategory)}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg text-stone-900 text-xs"
                  >
                    <option value="makeup">Tata Rias (Makeup)</option>
                    <option value="decor">Dekorasi Saja</option>
                    <option value="both">Dekorasi &amp; Tata Rias (Paket Lengkap)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Nilai Bruto / Subtotal Pesanan (Rp):
                  </label>
                  <input
                    type="number"
                    min="100000"
                    step="50000"
                    value={simSubtotal}
                    onChange={(e) => setSimSubtotal(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-lg text-stone-900 font-mono tabular-nums text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Masukkan Kode Kupon (Opsional):
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Contoh: MAHARAJA2026, DEKOR500K..."
                    value={simCouponCode}
                    onChange={(e) => setSimCouponCode(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 uppercase font-mono tracking-wider text-xs focus:outline-none focus:ring-1 focus:ring-stone-400"
                  />
                  {simCouponCode && (
                    <button
                      type="button"
                      onClick={() => setSimCouponCode('')}
                      className="px-3 py-2 bg-stone-100 hover:bg-stone-200 text-stone-600 rounded-lg text-xs"
                    >
                      Hapus
                    </button>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="text-[11px] text-stone-400">Kupon cepat:</span>
                  {promotions
                    .filter((p) => p.type === 'coupon' && p.isActive)
                    .map((cp) => (
                      <button
                        key={cp.id}
                        type="button"
                        onClick={() => setSimCouponCode(cp.code || '')}
                        className="text-[10px] px-2 py-0.5 rounded bg-stone-100 text-stone-700 hover:bg-stone-200 font-mono"
                      >
                        {cp.code}
                      </button>
                    ))}
                </div>
              </div>
            </div>
          </div>

          {/* Simulation Output Card */}
          <div className="lg:col-span-5 bg-white p-5 sm:p-6 rounded-2xl border border-stone-200/90 shadow-xs flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-stone-100">
                <span className="text-xs uppercase font-semibold tracking-wider text-stone-400">
                  Hasil Simulasi Perhitungan
                </span>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                    simResult.isValid
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-stone-100 text-stone-600'
                  }`}
                >
                  {simResult.isValid ? 'Diskon Berhasil Diterapkan' : 'Harga Normal (Tanpa Promo)'}
                </span>
              </div>

              <div className="space-y-3 py-4 text-xs">
                <div className="flex justify-between text-stone-600">
                  <span>Subtotal Pesanan (Bruto):</span>
                  <span className="font-medium text-stone-900 tabular-nums">
                    {formatRupiah(simSubtotal)}
                  </span>
                </div>

                <div className="flex justify-between text-stone-600">
                  <span>Potongan Diskon:</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      simResult.discount > 0 ? 'text-rose-600' : 'text-stone-400'
                    }`}
                  >
                    {simResult.discount > 0 ? `- ${formatRupiah(simResult.discount)}` : formatRupiah(0)}
                  </span>
                </div>

                {simResult.appliedPromo && (
                  <div className="p-3 bg-stone-50 rounded-xl border border-stone-200/80 text-[11px] space-y-1">
                    <span className="font-semibold text-stone-800 block">
                      {simResult.appliedPromo.name}
                    </span>
                    <span className="text-stone-500 block">
                      Tipe: {simResult.appliedPromo.type.toUpperCase()} · Potongan:{' '}
                      {simResult.appliedPromo.discountType === 'percentage'
                        ? `${simResult.appliedPromo.discountValue}%`
                        : formatRupiah(simResult.appliedPromo.discountValue)}
                    </span>
                    {simResult.message && (
                      <span className="text-emerald-700 font-medium block">
                        ✓ {simResult.message}
                      </span>
                    )}
                  </div>
                )}

                <div className="pt-3 border-t border-stone-200 flex justify-between items-baseline">
                  <div>
                    <span className="text-xs font-semibold text-stone-700 block">Total Tagihan Netto:</span>
                    <span className="font-serif text-2xl font-bold text-stone-950 tabular-nums">
                      {formatRupiah(Math.max(0, simSubtotal - simResult.discount))}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-stone-400 block">Estimasi DP (30%):</span>
                    <span className="font-semibold text-stone-700 tabular-nums text-xs">
                      {formatRupiah(Math.round(Math.max(0, simSubtotal - simResult.discount) * 0.3))}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-stone-100 flex items-center justify-between text-[11px] text-stone-400">
              <span>Sistem diskon otomatis terintegrasi ke form Penjualan Baru &amp; Invoice.</span>
              <button
                type="button"
                onClick={() => {
                  setSimSubtotal(3500000);
                  setSimCouponCode('');
                }}
                className="text-stone-600 hover:text-stone-900 flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIEW: PROMOTIONS LIST & TABLES */}
      {activeSubTab !== 'simulator' && (
        <div className="bg-white rounded-2xl border border-stone-200/90 shadow-xs overflow-hidden">
          {filteredPromotions.length === 0 ? (
            <div className="p-12 text-center text-xs space-y-3">
              <div className="w-12 h-12 rounded-full bg-stone-100 text-stone-400 flex items-center justify-center mx-auto">
                <Tag className="w-6 h-6" />
              </div>
              <p className="font-semibold text-stone-700 text-sm">
                Belum ada promosi yang sesuai dengan filter
              </p>
              <p className="text-stone-400 max-w-sm mx-auto">
                Coba ubah kata kunci pencarian atau buat aturan promosi baru untuk kategori dan paket layanan Anda.
              </p>
              <button
                type="button"
                onClick={() => handleOpenAddModal('coupon')}
                className="px-4 py-2 bg-stone-900 text-white rounded-lg text-xs font-medium hover:bg-stone-800 transition-colors inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Buat Promosi Sekarang</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px] text-stone-800">
                <thead>
                  <tr className="border-b border-stone-200 bg-stone-100/90 text-[11px] uppercase tracking-wider text-stone-700 font-bold">
                    <th className="py-3 px-4">Nama Promosi &amp; Tipe</th>
                    <th className="py-3 px-4">Besaran Diskon</th>
                    <th className="py-3 px-4">Target Berlaku</th>
                    <th className="py-3 px-4">Syarat &amp; Kuota</th>
                    <th className="py-3 px-4">Masa Berlaku</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200/80">
                  {filteredPromotions.map((promo) => {
                    const isExpired = promo.validUntil && promo.validUntil < todayStr;
                    return (
                      <tr
                        key={promo.id}
                        className={`hover:bg-stone-50/70 transition-colors ${
                          !promo.isActive ? 'opacity-60 bg-stone-50/30' : ''
                        }`}
                      >
                        {/* Name & Type */}
                        <td className="py-3.5 px-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                                  promo.type === 'coupon'
                                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                    : promo.type === 'category'
                                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                    : 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                                }`}
                              >
                                {promo.type === 'coupon'
                                  ? 'Kode Kupon'
                                  : promo.type === 'category'
                                  ? 'Diskon Kategori'
                                  : 'Diskon Produk'}
                              </span>

                              {promo.type === 'coupon' && promo.code && (
                                <button
                                  type="button"
                                  onClick={() => handleCopyCode(promo.code!)}
                                  className="inline-flex items-center gap-1 font-mono font-bold text-stone-900 bg-stone-100 hover:bg-stone-200 px-2 py-0.5 rounded text-[11px] transition-colors"
                                  title="Klik untuk salin kode"
                                >
                                  <span>{promo.code}</span>
                                  {copiedCode === promo.code ? (
                                    <Check className="w-3 h-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3 h-3 text-stone-400" />
                                  )}
                                </button>
                              )}
                            </div>

                            <p className="font-semibold text-stone-900 text-sm">{promo.name}</p>
                            {promo.description && (
                              <p className="text-[11px] text-stone-500 line-clamp-1">
                                {promo.description}
                              </p>
                            )}
                          </div>
                        </td>

                        {/* Discount Value */}
                        <td className="py-3.5 px-4 font-mono tabular-nums">
                          <span className="font-bold text-stone-900 text-sm">
                            {promo.discountType === 'percentage'
                              ? `${promo.discountValue}%`
                              : formatRupiah(promo.discountValue)}
                          </span>
                          {promo.discountType === 'percentage' && promo.maxDiscount && (
                            <span className="text-[10px] text-stone-400 block">
                              Maks. {formatRupiah(promo.maxDiscount)}
                            </span>
                          )}
                        </td>

                        {/* Target */}
                        <td className="py-3.5 px-4">
                          <div className="space-y-0.5 text-[11px]">
                            {promo.type === 'product' ? (
                              <span className="text-stone-800 font-medium block">
                                {promo.targetPackageIds && promo.targetPackageIds.length > 0
                                  ? `${promo.targetPackageIds.length} Paket Layanan`
                                  : 'Semua Produk'}
                              </span>
                            ) : (
                              <span className="text-stone-800 font-medium block">
                                {categoryLabelMap[promo.targetCategory || 'all']}
                              </span>
                            )}
                            <span className="text-stone-400 text-[10px]">
                              {promo.type === 'category'
                                ? 'Berlaku otomatis per kategori'
                                : promo.type === 'product'
                                ? 'Berlaku otomatis per paket'
                                : 'Via input kode saat booking'}
                            </span>
                          </div>
                        </td>

                        {/* Conditions & Quota */}
                        <td className="py-3.5 px-4">
                          <div className="space-y-0.5 text-[11px] text-stone-600">
                            <div>
                              <span>Min. Belanja: </span>
                              <strong className="text-stone-800 font-mono tabular-nums">
                                {promo.minSpend ? formatRupiah(promo.minSpend) : 'Tanpa Min.'}
                              </strong>
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px]">
                              <span>Terpakai: </span>
                              <strong className="text-stone-900 tabular-nums">
                                {promo.usageCount || 0}
                              </strong>
                              {promo.usageLimit ? (
                                <span className="text-stone-400">/ {promo.usageLimit} kuota</span>
                              ) : (
                                <span className="text-stone-400">(Tak Terbatas)</span>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Dates */}
                        <td className="py-3.5 px-4">
                          <div className="space-y-0.5 text-[11px]">
                            <span className="text-stone-700 block">
                              {promo.validFrom} s.d {promo.validUntil}
                            </span>
                            {isExpired ? (
                              <span className="text-rose-600 font-semibold text-[10px] block">
                                Sudah Kedaluwarsa
                              </span>
                            ) : (
                              <span className="text-emerald-700 text-[10px] block">
                                Periode Aktif
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Status Toggle */}
                        <td className="py-3.5 px-4 text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleActive(promo.id)}
                            className={`min-h-[30px] px-2.5 py-1 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 transition-colors ${
                              promo.isActive
                                ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                                : 'bg-stone-100 text-stone-500 hover:bg-stone-200'
                            }`}
                            title={promo.isActive ? 'Klik untuk nonaktifkan' : 'Klik untuk aktifkan'}
                          >
                            <Power className="w-3 h-3" />
                            <span>{promo.isActive ? 'Aktif' : 'Non-Aktif'}</span>
                          </button>
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(promo)}
                              className="p-1.5 rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition-colors"
                              title="Edit Promosi"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePromo(promo.id, promo.name)}
                              className="p-1.5 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition-colors"
                              title="Hapus Promosi"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL: TAMBAH / EDIT PROMOSI */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-xl w-full p-5 sm:p-7 shadow-2xl border border-stone-200 overflow-hidden my-6 max-h-[92vh] flex flex-col">
            <div className="flex items-start justify-between pb-3 border-b border-stone-100 shrink-0">
              <div>
                <span className="text-[10px] font-semibold text-rose-600 uppercase tracking-wider block">
                  Formulir Pengaturan Promosi
                </span>
                <h3 className="font-serif text-xl font-normal text-stone-950 mt-0.5">
                  {editingPromo ? 'Edit Aturan Promosi' : 'Tambah Promosi & Kupon Baru'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePromo} className="overflow-y-auto pr-1 flex-1 space-y-4 pt-4 text-xs">
              {/* Type Selector */}
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Pilih Tipe Promosi *
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'coupon', label: 'Kode Kupon', desc: 'Voucher input klien' },
                    { id: 'category', label: 'Diskon Kategori', desc: 'Otomatis per divisi' },
                    { id: 'product', label: 'Diskon Produk', desc: 'Khusus paket tertentu' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setFormType(t.id as PromotionType);
                        if (t.id === 'coupon' && !formCode) {
                          setFormCode(generateRandomCode());
                        }
                      }}
                      className={`p-2.5 rounded-xl border text-left transition-all ${
                        formType === t.id
                          ? 'border-stone-900 bg-stone-50 ring-1 ring-stone-900/10'
                          : 'border-stone-200 bg-white hover:border-stone-300'
                      }`}
                    >
                      <span className="font-semibold text-stone-900 block">{t.label}</span>
                      <span className="text-[10px] text-stone-500 block truncate">{t.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Name */}
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Nama Promosi *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Promo Berkah Pernikahan Awal Tahun"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 focus:outline-none focus:ring-1 focus:ring-stone-400"
                />
              </div>

              {/* Coupon Code (Only for coupon type) */}
              {formType === 'coupon' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-stone-700">Kode Kupon Unik *</label>
                    <button
                      type="button"
                      onClick={() => setFormCode(generateRandomCode())}
                      className="text-[11px] text-stone-600 hover:text-stone-900 flex items-center gap-1"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Buat Kode Acak</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: MAHARAJA2026"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 uppercase font-mono tracking-wider font-semibold focus:outline-none focus:ring-1 focus:ring-stone-400"
                  />
                </div>
              )}

              {/* Target Category or Product */}
              {formType === 'category' ? (
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Target Kategori Layanan *
                  </label>
                  <select
                    value={formTargetCategory}
                    onChange={(e) => setFormTargetCategory(e.target.value as any)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 text-xs"
                  >
                    <option value="both">Paket Lengkap (Dekorasi &amp; Tata Rias)</option>
                    <option value="decor">Layanan Dekorasi Saja</option>
                    <option value="makeup">Layanan Tata Rias Saja</option>
                    <option value="all">Semua Kategori (Global)</option>
                  </select>
                </div>
              ) : formType === 'product' ? (
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Pilih Paket Layanan yang Mendapatkan Diskon *
                  </label>
                  <div className="max-h-36 overflow-y-auto p-2 border border-stone-200 rounded-lg space-y-1.5 bg-stone-50">
                    {packages.map((pkg) => {
                      const isChecked = formTargetPackageIds.includes(pkg.id);
                      return (
                        <label
                          key={pkg.id}
                          className="flex items-center gap-2 text-stone-800 hover:bg-stone-100 p-1 rounded cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setFormTargetPackageIds([...formTargetPackageIds, pkg.id]);
                              } else {
                                setFormTargetPackageIds(formTargetPackageIds.filter((id) => id !== pkg.id));
                              }
                            }}
                            className="rounded border-stone-300 text-stone-900"
                          />
                          <span className="font-medium">{pkg.name}</span>
                          <span className="text-stone-500 font-mono text-[10px]">
                            ({formatRupiah(pkg.price)})
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Kategori yang Berlaku untuk Kupon Ini
                  </label>
                  <select
                    value={formTargetCategory}
                    onChange={(e) => setFormTargetCategory(e.target.value as any)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 text-xs"
                  >
                    <option value="all">Semua Kategori Layanan (Universal)</option>
                    <option value="decor">Hanya Layanan Dekorasi</option>
                    <option value="makeup">Hanya Layanan Tata Rias</option>
                    <option value="both">Hanya Paket Lengkap (Decor &amp; Makeup)</option>
                  </select>
                </div>
              )}

              {/* Discount Type & Value */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Tipe Potongan Harga *
                  </label>
                  <select
                    value={formDiscountType}
                    onChange={(e) => setFormDiscountType(e.target.value as DiscountValueType)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 text-xs"
                  >
                    <option value="percentage">Persentase (%)</option>
                    <option value="fixed">Nominal Tetap (Rp)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Besaran Potongan {formDiscountType === 'percentage' ? '(%)' : '(Rupiah)'} *
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    max={formDiscountType === 'percentage' ? 100 : 50000000}
                    step={formDiscountType === 'percentage' ? 1 : 50000}
                    value={formDiscountValue}
                    onChange={(e) => setFormDiscountValue(Math.max(1, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono tabular-nums text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-stone-400"
                  />
                </div>
              </div>

              {/* Max Discount & Min Spend */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Min. Nilai Pesanan (Rp)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="100000"
                    placeholder="Contoh: 3000000"
                    value={formMinSpend || ''}
                    onChange={(e) => setFormMinSpend(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono tabular-nums text-xs"
                  />
                  <span className="text-[10px] text-stone-400 mt-0.5 block">0 = Tanpa minimal</span>
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Maks. Diskon (Bila %)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="100000"
                    disabled={formDiscountType !== 'percentage'}
                    placeholder="Contoh: 1000000"
                    value={formMaxDiscount || ''}
                    onChange={(e) => setFormMaxDiscount(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono tabular-nums text-xs disabled:bg-stone-100 disabled:text-stone-400"
                  />
                  <span className="text-[10px] text-stone-400 mt-0.5 block">0 = Tanpa batas maks</span>
                </div>
              </div>

              {/* Usage Limit & Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Batas Kuota Pemakaian
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Contoh: 50"
                    value={formUsageLimit || ''}
                    onChange={(e) => setFormUsageLimit(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 font-mono tabular-nums text-xs"
                  />
                  <span className="text-[10px] text-stone-400 mt-0.5 block">0 = Tanpa batas</span>
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Tanggal Mulai Berlaku
                  </label>
                  <input
                    type="date"
                    required
                    value={formValidFrom}
                    onChange={(e) => setFormValidFrom(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 text-xs"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-stone-700 mb-1">
                    Tanggal Berakhir
                  </label>
                  <input
                    type="date"
                    required
                    value={formValidUntil}
                    onChange={(e) => setFormValidUntil(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 text-xs"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block font-semibold text-stone-700 mb-1">
                  Keterangan &amp; Syarat Ketentuan
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Diskon khusus pemesanan paket wedding selama bulan ini..."
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-200 rounded-lg text-stone-900 text-xs"
                />
              </div>

              {/* Active Toggle */}
              <div className="pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formIsActive}
                    onChange={(e) => setFormIsActive(e.target.checked)}
                    className="w-4 h-4 rounded border-stone-300 text-stone-900"
                  />
                  <span className="font-semibold text-stone-800">
                    Aktifkan promosi ini segera setelah disimpan
                  </span>
                </label>
              </div>

              {/* Buttons */}
              <div className="pt-4 border-t border-stone-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-lg font-medium text-xs transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-stone-900 hover:bg-stone-800 text-white rounded-lg font-medium text-xs transition-colors shadow-xs"
                >
                  {editingPromo ? 'Simpan Perubahan' : 'Terbitkan Promosi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
