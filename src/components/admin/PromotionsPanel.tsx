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
  ServiceCategoryItem,
  ServicePackage,
} from '../../types/mua';
import { formatRupiah } from '../../lib/fonnte';
import { calculatePromoDiscount } from '../../lib/store';
import { getDynamicCategoryOptions, getPackageDivisionLabel } from '../../lib/bookingCategories';
import {
  AdminFilterToolbar,
  AdminPaginationFooter,
  ADMIN_SELECT_CLS,
  paginateList,
  PageSizeOption,
} from './AdminFilterToolbar';
import { useConfirm, useToast } from '../common/ConfirmDialog';

interface PromotionsPanelProps {
  promotions: Promotion[];
  packages: ServicePackage[];
  serviceCategories?: ServiceCategoryItem[];
  onSavePromotions: (promos: Promotion[]) => void;
}

type SubTab = 'all' | 'coupon' | 'category' | 'product' | 'simulator';

export const PromotionsPanel: React.FC<PromotionsPanelProps> = ({
  promotions,
  packages,
  serviceCategories,
  onSavePromotions,
}) => {
  const activeCategories = useMemo(
    () => (serviceCategories || []).filter((c) => c.isActive),
    [serviceCategories]
  );
  const hasActiveCategories = activeCategories.length > 0;
  const dynamicCatOptions = useMemo(
    () => getDynamicCategoryOptions(serviceCategories),
    [serviceCategories]
  );
  const [activeSubTab, setActiveSubTab] = useState<SubTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'expired'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [pageSize, setPageSize] = useState<PageSizeOption>(10);
  const [page, setPage] = useState(1);

  // Copy status & Confirm hook
  const confirm = useConfirm();
  const toast = useToast();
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

      // Date range overlap filter against validFrom / validUntil
      if (dateFrom && promo.validUntil && promo.validUntil < dateFrom) return false;
      if (dateTo && promo.validFrom && promo.validFrom > dateTo) return false;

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
  }, [promotions, activeSubTab, statusFilter, categoryFilter, searchQuery, dateFrom, dateTo, todayStr]);

  const paginatedPromos = useMemo(
    () => paginateList(filteredPromotions, pageSize, page),
    [filteredPromotions, pageSize, page]
  );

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
        ? 'Kupon Diskon Spesial'
        : defaultType === 'category'
        ? 'Diskon Kategori Layanan'
        : 'Diskon Khusus Paket Layanan'
    );
    setFormCode(defaultType === 'coupon' ? generateRandomCode() : '');
    setFormDiscountType('percentage');
    setFormDiscountValue(10);
    setFormMinSpend(2500000);
    setFormMaxDiscount(1000000);
    setFormTargetCategory('all');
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
  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;

    const ok = await confirm({
      title: editingPromo ? 'Simpan Perubahan Promosi?' : 'Simpan Promosi Baru?',
      description: `Promosi "${formName.trim()}" akan disimpan ke daftar promo aktif.`,
      confirmLabel: 'Ya, Simpan',
      cancelLabel: 'Tidak',
      variant: 'primary',
    });
    if (!ok) return;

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
    toast.success(editingPromo ? 'Perubahan promosi berhasil disimpan.' : 'Promosi baru berhasil disimpan.');
  };

  // Toggle Active
  const handleToggleActive = (id: string) => {
    const next = promotions.map((p) => {
      if (p.id !== id) return p;
      return { ...p, isActive: !p.isActive };
    });
    onSavePromotions(next);
  };

  // Delete Promo with global Ya/Tidak dialog
  const handleDeletePromo = async (promo: Promotion) => {
    const ok = await confirm({
      title: 'Hapus Promosi?',
      description: `Promosi "${promo.name}"${promo.code ? ` (Kode: ${promo.code})` : ''} akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.`,
      variant: 'danger',
      confirmLabel: 'Ya, Hapus',
      cancelLabel: 'Tidak',
    });
    if (!ok) return;
    const next = promotions.filter((p) => p.id !== promo.id);
    onSavePromotions(next);
    toast.success(`Promosi "${promo.name}" berhasil dihapus.`);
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

  const categoryLabelMap: Record<string, string> = useMemo(() => {
    const map: Record<string, string> = { all: 'Semua Kategori' };
    if (hasActiveCategories) {
      activeCategories.forEach((c) => {
        map[c.id] = c.name;
      });
      const decorCat = activeCategories.find((c) => c.id === 'decor');
      const makeupCat = activeCategories.find((c) => c.id === 'makeup');
      if (decorCat && makeupCat) {
        map.both = `${decorCat.name} & ${makeupCat.name}`;
      }
    }
    return map;
  }, [activeCategories, hasActiveCategories]);

  const hasFilters = Boolean(
    dateFrom || dateTo || searchQuery.trim() || statusFilter !== 'all' || categoryFilter !== 'all'
  );

  return (
    <div className="space-y-4">
      <AdminFilterToolbar
        showDateRange={activeSubTab !== 'simulator'}
        dateLabel="Masa Berlaku"
        dateFrom={dateFrom}
        dateTo={dateTo}
        onDateFromChange={(v) => {
          setDateFrom(v);
          setPage(1);
        }}
        onDateToChange={(v) => {
          setDateTo(v);
          setPage(1);
        }}
        searchValue={activeSubTab !== 'simulator' ? searchQuery : undefined}
        onSearchChange={
          activeSubTab !== 'simulator'
            ? (v) => {
                setSearchQuery(v);
                setPage(1);
              }
            : undefined
        }
        searchPlaceholder="Cari nama promosi, kode kupon, atau deskripsi..."
        filters={
          activeSubTab !== 'simulator' ? (
            <>
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as any);
                  setPage(1);
                }}
                className={ADMIN_SELECT_CLS}
                aria-label="Filter Status Promosi"
              >
                <option value="all">Semua Status</option>
                <option value="active">Hanya Aktif</option>
                <option value="inactive">Non-Aktif</option>
                <option value="expired">Kedaluwarsa</option>
              </select>

              {hasActiveCategories && (
                <select
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value);
                    setPage(1);
                  }}
                  className={ADMIN_SELECT_CLS}
                  aria-label="Filter Kategori Promosi"
                >
                  {dynamicCatOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              )}
            </>
          ) : undefined
        }
        pageSize={activeSubTab !== 'simulator' ? pageSize : undefined}
        onPageSizeChange={
          activeSubTab !== 'simulator'
            ? (size) => {
                setPageSize(size);
                setPage(1);
              }
            : undefined
        }
        hasActiveFilters={hasFilters}
        onReset={() => {
          setDateFrom('');
          setDateTo('');
          setSearchQuery('');
          setStatusFilter('all');
          setCategoryFilter('all');
          setPage(1);
        }}
        actions={
          <>
            <button
              type="button"
              onClick={() => handleOpenAddModal('coupon')}
              className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium transition-colors shadow-xs inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4 text-white" />
              <span>Tambah Promosi Baru</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab(activeSubTab === 'simulator' ? 'all' : 'simulator')}
              className={`h-9 px-3.5 rounded-lg text-xs font-medium transition-colors border inline-flex items-center gap-1.5 ${
                activeSubTab === 'simulator'
                  ? 'bg-[#E6F4FF] text-[#1677FF] border-[#91CAFF]'
                  : 'bg-white text-[#595959] border-[#E6EBF1] hover:text-[#1677FF] hover:border-[#91CAFF]'
              }`}
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>Simulator Diskon</span>
            </button>
          </>
        }
      />

      {/* KPI Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between gap-2 text-[#8C8C8C] mb-1">
            <span className="text-[11px] font-semibold text-[#8C8C8C] uppercase tracking-wider">Promosi Aktif</span>
            <Tag className="w-3.5 h-3.5 text-[#389E0D] shrink-0" />
          </div>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] tabular-nums">
            {stats.totalActive}
          </p>
          <span className="text-[11px] text-[#8C8C8C] mt-1 block">
            dari total {promotions.length} aturan promo
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between gap-2 text-[#8C8C8C] mb-1">
            <span className="text-[11px] font-semibold text-[#8C8C8C] uppercase tracking-wider">Kode Kupon</span>
            <Percent className="w-3.5 h-3.5 text-[#FF4D4F] shrink-0" />
          </div>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] tabular-nums">
            {stats.totalCoupons}
          </p>
          <span className="text-[11px] text-[#8C8C8C] mt-1 block">
            Voucher aktif siap pakai
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between gap-2 text-[#8C8C8C] mb-1">
            <span className="text-[11px] font-semibold text-[#8C8C8C] uppercase tracking-wider">Diskon Kategori</span>
            <Layers className="w-3.5 h-3.5 text-[#FAAD14] shrink-0" />
          </div>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] tabular-nums">
            {stats.totalCategoryRules}
          </p>
          <span className="text-[11px] text-[#8C8C8C] mt-1 block">
            {hasActiveCategories ? 'Aturan diskon berbasis kategori' : 'Belum ada kategori aktif'}
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)]">
          <div className="flex items-center justify-between gap-2 text-[#8C8C8C] mb-1">
            <span className="text-[11px] font-semibold text-[#8C8C8C] uppercase tracking-wider">Diskon Produk</span>
            <ShoppingBag className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
          </div>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] tabular-nums">
            {stats.totalProductRules}
          </p>
          <span className="text-[11px] text-[#8C8C8C] mt-1 block">
            Promo paket layanan tertentu
          </span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between gap-2 text-[#8C8C8C] mb-1">
            <span className="text-[11px] font-semibold text-[#8C8C8C] uppercase tracking-wider">Total Pemakaian</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
          </div>
          <p className="financial-amount text-lg sm:text-xl font-bold text-[#262626] tabular-nums">
            {stats.totalUsage}
          </p>
          <span className="text-[11px] text-[#8C8C8C] mt-1 block">
            Transaksi berhasil terdiskon
          </span>
        </div>
      </div>

      {/* Main Tab Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E6EBF1] pb-3">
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
              onClick={() => {
                setActiveSubTab(tab.id as SubTab);
                setPage(1);
              }}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                activeSubTab === tab.id
                  ? 'bg-[#1677FF] text-white shadow-xs'
                  : 'text-slate-600 hover:text-[#1677FF] hover:bg-[#F5F5F5]'
              }`}
            >
              <span>{tab.label}</span>
              {typeof tab.count === 'number' && (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-md ${
                    activeSubTab === tab.id ? 'bg-[#0958D9] text-white' : 'bg-[#F0F0F0] text-slate-600'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* VIEW: SIMULATOR & CALCULATOR */}
      {activeSubTab === 'simulator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] space-y-4">
            <div>
              <h3 className="font-sans text-base font-semibold tracking-tight text-[#262626]">
                Simulator Perhitungan Diskon &amp; Kupon
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                Uji langsung bagaimana kombinasi kategori, produk paket, dan kode kupon menghitung potongan harga sebelum diterapkan ke pemesanan klien.
              </p>
            </div>

            <div className="space-y-4 pt-2 text-xs">
              <div>
                <label className="block font-semibold text-[#595959] mb-1">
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
                  className="w-full px-3 py-2 bg-[#FAFAFA] border border-[#E6EBF1] rounded-lg text-[#262626] text-xs"
                >
                  {packages.map((pkg) => {
                    const divLbl = getPackageDivisionLabel(pkg, serviceCategories);
                    return (
                      <option key={pkg.id} value={pkg.id}>
                        {pkg.name} — {formatRupiah(pkg.price)}
                        {divLbl ? ` (${divLbl})` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className={`grid grid-cols-1 ${hasActiveCategories ? 'sm:grid-cols-2' : ''} gap-3`}>
                {hasActiveCategories && (
                  <div>
                    <label className="block font-semibold text-[#595959] mb-1">
                      Kategori Pemesanan:
                    </label>
                    <select
                      value={simCategory}
                      onChange={(e) => setSimCategory(e.target.value as BookingCategory)}
                      className="w-full px-3 py-2 bg-[#FAFAFA] border border-[#E6EBF1] rounded-lg text-[#262626] text-xs"
                    >
                      {dynamicCatOptions
                        .filter((o) => o.id !== 'all')
                        .map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Nilai Bruto / Subtotal Pesanan (Rp):
                  </label>
                  <input
                    type="number"
                    min="100000"
                    step="50000"
                    value={simSubtotal}
                    onChange={(e) => setSimSubtotal(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 bg-[#FAFAFA] border border-[#E6EBF1] rounded-lg text-[#262626] font-sans tabular-nums text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Masukkan Kode Kupon (Opsional):
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Contoh: MAHARAJA2026, DEKOR500K..."
                    value={simCouponCode}
                    onChange={(e) => setSimCouponCode(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] uppercase font-mono tracking-wider text-xs focus:outline-none focus:ring-1 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                  />
                  {simCouponCode && (
                    <button
                      type="button"
                      onClick={() => setSimCouponCode('')}
                      className="px-3 py-2 bg-[#F5F5F5] hover:bg-[#E6EBF1] text-slate-600 rounded-lg text-xs"
                    >
                      Hapus
                    </button>
                  )}
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <span className="text-[11px] text-[#8C8C8C]">Kupon cepat:</span>
                  {promotions
                    .filter((p) => p.type === 'coupon' && p.isActive)
                    .map((cp) => (
                      <button
                        key={cp.id}
                        type="button"
                        onClick={() => setSimCouponCode(cp.code || '')}
                        className="text-[10px] px-2 py-0.5 rounded bg-[#F5F5F5] text-[#595959] hover:bg-[#E6EBF1] font-mono"
                      >
                        {cp.code}
                      </button>
                    ))}
                </div>
              </div>
            </div>
          </div>

          {/* Simulation Output Card */}
          <div className="lg:col-span-5 bg-white p-4 sm:p-5 rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-[#F0F0F0]">
                <span className="text-xs uppercase font-semibold tracking-wider text-[#8C8C8C]">
                  Hasil Simulasi Perhitungan
                </span>
                <span
                  className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                    simResult.isValid
                      ? 'bg-[#F6FFED] text-[#389E0D]'
                      : 'bg-[#F5F5F5] text-slate-600'
                  }`}
                >
                  {simResult.isValid ? 'Diskon Berhasil Diterapkan' : 'Harga Normal (Tanpa Promo)'}
                </span>
              </div>

              <div className="space-y-3 py-4 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal Pesanan (Bruto):</span>
                  <span className="font-medium text-[#262626] tabular-nums">
                    {formatRupiah(simSubtotal)}
                  </span>
                </div>

                <div className="flex justify-between text-slate-600">
                  <span>Potongan Diskon:</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      simResult.discount > 0 ? 'text-[#CF1322]' : 'text-[#8C8C8C]'
                    }`}
                  >
                    {simResult.discount > 0 ? `- ${formatRupiah(simResult.discount)}` : formatRupiah(0)}
                  </span>
                </div>

                {simResult.appliedPromo && (
                  <div className="p-3 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1] text-[11px] space-y-1">
                    <span className="font-semibold text-slate-800 block">
                      {simResult.appliedPromo.name}
                    </span>
                    <span className="text-[#8C8C8C] block">
                      Tipe: {simResult.appliedPromo.type.toUpperCase()} · Potongan:{' '}
                      {simResult.appliedPromo.discountType === 'percentage'
                        ? `${simResult.appliedPromo.discountValue}%`
                        : formatRupiah(simResult.appliedPromo.discountValue)}
                    </span>
                    {simResult.message && (
                      <span className="text-[#389E0D] font-medium block">
                        ✓ {simResult.message}
                      </span>
                    )}
                  </div>
                )}

                <div className="pt-3 border-t border-[#E6EBF1] flex justify-between items-baseline">
                  <div>
                    <span className="text-[11px] font-semibold text-[#595959] block">Total Tagihan Netto:</span>
                    <span className="financial-amount text-xl font-bold text-[#262626] tabular-nums">
                      {formatRupiah(Math.max(0, simSubtotal - simResult.discount))}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="text-[11px] text-[#8C8C8C] block">Estimasi DP (30%):</span>
                    <span className="font-semibold text-[#595959] tabular-nums text-xs">
                      {formatRupiah(Math.round(Math.max(0, simSubtotal - simResult.discount) * 0.3))}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[#F0F0F0] flex items-center justify-between text-[11px] text-[#8C8C8C]">
              <span>Sistem diskon otomatis terintegrasi ke form Penjualan Baru &amp; Invoice.</span>
              <button
                type="button"
                onClick={() => {
                  setSimSubtotal(3500000);
                  setSimCouponCode('');
                }}
                className="text-slate-600 hover:text-[#1677FF] flex items-center gap-1"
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
        <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] overflow-hidden">
          {filteredPromotions.length === 0 ? (
            <div className="p-8 text-center text-xs space-y-2.5">
              <div className="w-12 h-12 rounded-full bg-[#F5F5F5] text-[#8C8C8C] flex items-center justify-center mx-auto">
                <Tag className="w-6 h-6" />
              </div>
              <p className="font-semibold text-[#595959] text-sm">
                Belum ada promosi yang sesuai dengan filter
              </p>
              <p className="text-[#8C8C8C] max-w-sm mx-auto">
                Coba ubah kata kunci pencarian atau buat aturan promosi baru untuk kategori dan paket layanan Anda.
              </p>
              <button
                type="button"
                onClick={() => handleOpenAddModal('coupon')}
                className="px-4 py-2 bg-[#1677FF] text-white rounded-lg text-xs font-medium hover:bg-[#0958D9] transition-colors inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>Buat Promosi Sekarang</span>
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px] text-slate-800">
                <thead>
                  <tr className="border-b border-[#E6EBF1] bg-[#FAFAFA] text-[11px] uppercase tracking-wider text-[#595959] font-bold">
                    <th className="py-3 px-4">Nama Promosi &amp; Tipe</th>
                    <th className="py-3 px-4">Besaran Diskon</th>
                    <th className="py-3 px-4">Target Berlaku</th>
                    <th className="py-3 px-4">Syarat &amp; Kuota</th>
                    <th className="py-3 px-4">Masa Berlaku</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F0]">
                  {paginatedPromos.pagedItems.map((promo) => {
                    const isExpired = promo.validUntil && promo.validUntil < todayStr;
                    return (
                      <tr
                        key={promo.id}
                        className={`hover:bg-[#FAFAFA] transition-colors ${
                          !promo.isActive ? 'opacity-60 bg-[#FAFAFA]/60' : ''
                        }`}
                      >
                        {/* Name & Type */}
                        <td className="py-3.5 px-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span
                                className={`text-[10px] font-semibold px-2 py-0.5 rounded ${
                                  promo.type === 'coupon'
                                    ? 'bg-[#FFF1F0] text-[#CF1322] border border-[#FFA39E]'
                                    : promo.type === 'category'
                                    ? 'bg-[#FFFBE6] text-[#D48806] border border-[#FFE58F]'
                                    : 'bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF]'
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
                                  className="inline-flex items-center gap-1 font-mono font-bold text-[#262626] bg-[#F5F5F5] hover:bg-[#E6EBF1] px-2 py-0.5 rounded text-[11px] transition-colors"
                                  title="Klik untuk salin kode"
                                >
                                  <span>{promo.code}</span>
                                  {copiedCode === promo.code ? (
                                    <Check className="w-3 h-3 text-[#389E0D]" />
                                  ) : (
                                    <Copy className="w-3 h-3 text-[#8C8C8C]" />
                                  )}
                                </button>
                              )}
                            </div>

                            <p className="font-semibold text-[#262626] text-sm">{promo.name}</p>
                            {promo.description && (
                              <p className="text-[11px] text-[#8C8C8C] line-clamp-1">
                                {promo.description}
                              </p>
                            )}
                          </div>
                        </td>

                        {/* Discount Value */}
                        <td className="py-3.5 px-4 financial-amount">
                          <span className="font-bold text-[#262626] text-sm">
                            {promo.discountType === 'percentage'
                              ? `${promo.discountValue}%`
                              : formatRupiah(promo.discountValue)}
                          </span>
                          {promo.discountType === 'percentage' && promo.maxDiscount && (
                            <span className="text-[10px] text-[#8C8C8C] block">
                              Maks. {formatRupiah(promo.maxDiscount)}
                            </span>
                          )}
                        </td>

                        {/* Target */}
                        <td className="py-3.5 px-4">
                          <div className="space-y-0.5 text-[11px]">
                            {promo.type === 'product' ? (
                              <span className="text-slate-800 font-medium block">
                                {promo.targetPackageIds && promo.targetPackageIds.length > 0
                                  ? `${promo.targetPackageIds.length} Paket Layanan`
                                  : 'Semua Produk'}
                              </span>
                            ) : (
                              <span className="text-slate-800 font-medium block">
                                {categoryLabelMap[promo.targetCategory || 'all'] || 'Semua Kategori'}
                              </span>
                            )}
                            <span className="text-[#8C8C8C] text-[10px]">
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
                          <div className="space-y-0.5 text-[11px] text-slate-600">
                            <div>
                              <span>Min. Belanja: </span>
                              <strong className="text-slate-800 financial-amount font-semibold">
                                {promo.minSpend ? formatRupiah(promo.minSpend) : 'Tanpa Min.'}
                              </strong>
                            </div>
                            <div className="flex items-center gap-1.5 text-[10px]">
                              <span>Terpakai: </span>
                              <strong className="text-[#262626] tabular-nums">
                                {promo.usageCount || 0}
                              </strong>
                              {promo.usageLimit ? (
                                <span className="text-[#8C8C8C]">/ {promo.usageLimit} kuota</span>
                              ) : (
                                <span className="text-[#8C8C8C]">(Tak Terbatas)</span>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Dates */}
                        <td className="py-3.5 px-4">
                          <div className="space-y-0.5 text-[11px]">
                            <span className="text-[#595959] block">
                              {promo.validFrom} s.d {promo.validUntil}
                            </span>
                            {isExpired ? (
                              <span className="text-[#CF1322] font-semibold text-[10px] block">
                                Sudah Kedaluwarsa
                              </span>
                            ) : (
                              <span className="text-[#389E0D] text-[10px] block">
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
                                ? 'bg-[#F6FFED] text-[#389E0D] hover:bg-[#D9F7BE]'
                                : 'bg-[#F5F5F5] text-[#8C8C8C] hover:bg-[#E6EBF1]'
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
                              className="p-1.5 rounded-lg text-[#8C8C8C] hover:text-[#1677FF] hover:bg-[#F5F5F5] transition-colors"
                              title="Edit Promosi"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePromo(promo)}
                              className="p-1.5 rounded-lg text-[#FF4D4F] hover:text-rose-700 hover:bg-[#FFF1F0] transition-colors flex items-center gap-1"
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
          <AdminPaginationFooter
            totalItems={filteredPromotions.length}
            startIdx={paginatedPromos.startIdx}
            endIdx={paginatedPromos.endIdx}
            currentPage={paginatedPromos.currentPage}
            totalPages={paginatedPromos.totalPages}
            onPageChange={setPage}
          />
        </div>
      )}

      {/* MODAL: TAMBAH / EDIT PROMOSI */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl max-w-xl w-full shadow-2xl border border-[#E6EBF1] overflow-hidden my-auto max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 bg-white border-b border-[#F0F0F0] flex items-center justify-between gap-3 shrink-0">
              <div>
                <span className="text-[10px] font-semibold text-[#1677FF] uppercase tracking-wider block">
                  Formulir Pengaturan Promosi
                </span>
                <h3 className="font-sans text-base font-semibold tracking-tight text-[#262626] mt-0.5">
                  {editingPromo ? 'Edit Aturan Promosi' : 'Tambah Promosi & Kupon Baru'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5] transition-colors shrink-0"
                aria-label="Tutup modal promosi"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePromo} className="p-6 overflow-y-auto flex-1 space-y-4 text-xs">
              {/* Type Selector */}
              <div>
                <label className="block font-semibold text-[#595959] mb-1">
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
                          ? 'border-[#1677FF] bg-[#FAFAFA] ring-1 ring-[#1677FF]/15'
                          : 'border-[#E6EBF1] bg-white hover:border-[#91CAFF]'
                      }`}
                    >
                      <span className="font-semibold text-[#262626] block">{t.label}</span>
                      <span className="text-[10px] text-[#8C8C8C] block truncate">{t.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Name */}
              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Nama Promosi *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Promo Berkah Pernikahan Awal Tahun"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] focus:outline-none focus:ring-1 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                />
              </div>

              {/* Coupon Code (Only for coupon type) */}
              {formType === 'coupon' && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-[#595959]">Kode Kupon Unik *</label>
                    <button
                      type="button"
                      onClick={() => setFormCode(generateRandomCode())}
                      className="text-[11px] text-slate-600 hover:text-[#1677FF] flex items-center gap-1"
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
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] uppercase font-mono tracking-wider font-semibold focus:outline-none focus:ring-1 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                  />
                </div>
              )}

              {/* Target Category or Product */}
              {formType === 'category' ? (
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Target Kategori Layanan *
                  </label>
                  <select
                    value={formTargetCategory}
                    onChange={(e) => setFormTargetCategory(e.target.value as any)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] text-xs"
                  >
                    <option value="all">Semua Kategori (Global)</option>
                    {dynamicCatOptions
                      .filter((o) => o.id !== 'all')
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                  </select>
                </div>
              ) : formType === 'product' ? (
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Pilih Paket Layanan yang Mendapatkan Diskon *
                  </label>
                  <div className="max-h-36 overflow-y-auto p-2 border border-[#E6EBF1] rounded-lg space-y-1.5 bg-[#FAFAFA]">
                    {packages.map((pkg) => {
                      const isChecked = formTargetPackageIds.includes(pkg.id);
                      return (
                        <label
                          key={pkg.id}
                          className="flex items-center gap-2 text-slate-800 hover:bg-[#F5F5F5] p-1 rounded cursor-pointer"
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
                            className="rounded border-[#D9D9D9] text-[#262626]"
                          />
                          <span className="font-medium">{pkg.name}</span>
                          <span className="text-[#8C8C8C] financial-amount text-[11px]">
                            ({formatRupiah(pkg.price)})
                          </span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Kategori yang Berlaku untuk Kupon Ini
                  </label>
                  <select
                    value={formTargetCategory}
                    onChange={(e) => setFormTargetCategory(e.target.value as any)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] text-xs"
                  >
                    <option value="all">Semua Layanan (Universal)</option>
                    {dynamicCatOptions
                      .filter((o) => o.id !== 'all')
                      .map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {/* Discount Type & Value */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Tipe Potongan Harga *
                  </label>
                  <select
                    value={formDiscountType}
                    onChange={(e) => setFormDiscountType(e.target.value as DiscountValueType)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] text-xs"
                  >
                    <option value="percentage">Persentase (%)</option>
                    <option value="fixed">Nominal Tetap (Rp)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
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
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans tabular-nums text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[#1677FF]/25 focus:border-[#1677FF]"
                  />
                </div>
              </div>

              {/* Max Discount & Min Spend */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Min. Nilai Pesanan (Rp)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="100000"
                    placeholder="Contoh: 3000000"
                    value={formMinSpend || ''}
                    onChange={(e) => setFormMinSpend(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans tabular-nums text-xs"
                  />
                  <span className="text-[10px] text-[#8C8C8C] mt-0.5 block">0 = Tanpa minimal</span>
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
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
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans tabular-nums text-xs disabled:bg-[#F5F5F5] disabled:text-[#BFBFBF]"
                  />
                  <span className="text-[10px] text-[#8C8C8C] mt-0.5 block">0 = Tanpa batas maks</span>
                </div>
              </div>

              {/* Usage Limit & Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Batas Kuota Pemakaian
                  </label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Contoh: 50"
                    value={formUsageLimit || ''}
                    onChange={(e) => setFormUsageLimit(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] font-sans tabular-nums text-xs"
                  />
                  <span className="text-[10px] text-[#8C8C8C] mt-0.5 block">0 = Tanpa batas</span>
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Tanggal Mulai Berlaku
                  </label>
                  <input
                    type="date"
                    required
                    value={formValidFrom}
                    onChange={(e) => setFormValidFrom(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] text-xs"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#595959] mb-1">
                    Tanggal Berakhir
                  </label>
                  <input
                    type="date"
                    required
                    value={formValidUntil}
                    onChange={(e) => setFormValidUntil(e.target.value)}
                    className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] text-xs"
                  />
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block font-semibold text-[#595959] mb-1">
                  Keterangan &amp; Syarat Ketentuan
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Diskon khusus pemesanan paket wedding selama bulan ini..."
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E6EBF1] rounded-lg text-[#262626] text-xs"
                />
              </div>

              {/* Active Toggle */}
              <div className="pt-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formIsActive}
                    onChange={(e) => setFormIsActive(e.target.checked)}
                    className="w-4 h-4 rounded border-[#D9D9D9] text-[#262626]"
                  />
                  <span className="font-semibold text-slate-800">
                    Aktifkan promosi ini segera setelah disimpan
                  </span>
                </label>
              </div>

              {/* Buttons */}
              <div className="pt-3 border-t border-[#F0F0F0] flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959] rounded-lg font-medium text-xs transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg font-medium text-xs transition-colors shadow-xs"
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
