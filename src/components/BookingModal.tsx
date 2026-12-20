import React, { useState, useEffect, useMemo } from 'react';
import { getAuthToken } from '../lib/authSession';
import {
  ServicePackage,
  Booking,
  BookingCartItem,
  BookingCategory,
  MUAProfile,
  ScheduleBlock,
  IntegrationSettings,
  Promotion,
  ServiceCategoryItem,
  EventTypeItem,
} from '../types/mua';
import {
  formatRupiah,
  formatIndonesianDate,
  normalizeIndonesianPhone,
  generateBookingConfirmationMessage,
  createDirectWhatsAppUrl,
  sendFonnteMessage,
} from '../lib/fonnte';
import { getEffectiveTemplateForBooking } from '../lib/messageTemplates';
import {
  EXTRA_MAKEUP_FEE_PER_PERSON,
  getPackageDivision,
  resolveDynamicBookingCategoryLabel,
} from '../lib/bookingCategories';
import { generateNextDocumentCode, resolveClientCode } from '../lib/documentCodes';
import { store, calculatePromoDiscount, BookedSlotSummary } from '../lib/store';
import {
  X,
  Check,
  CheckCircle,
  MessageCircle,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Sparkles,
  Layers,
  Navigation,
  Tag,
  Calendar,
  User,
  Users,
  MapPin,
  Minus,
  Plus,
  Search,
  Trash2,
  ShoppingBag,
  Clock,
  Pencil,
  Route,
} from 'lucide-react';
import { WilayahSelector } from './common/WilayahSelector';
import { calculateDistanceKm, formatDistanceKm } from '../lib/wilayah';

interface SelectedServiceLine {
  lineId: string;
  packageId: string;
  name: string;
  division: string;
  unitPrice: number;
  quantity: number;
  isCustom?: boolean;
  description?: string;
}

const MAX_RESERVATION_ITEMS = 30;

function resolveDivisionLabel(
  division: string,
  activeCategories: ServiceCategoryItem[]
): string {
  const matched = activeCategories.find((c) => c.id === division);
  if (matched) return matched.name;
  if (division === 'decor') return 'Decor';
  if (division === 'makeup') return 'Makeup';
  return 'Layanan';
}

function buildLineFromPackage(pkg: ServicePackage): SelectedServiceLine {
  const div = pkg.serviceDivision || getPackageDivision(pkg);
  return {
    lineId: `pkg-${pkg.id}`,
    packageId: pkg.id,
    name: pkg.name,
    division: div,
    unitPrice: Math.max(0, Number(pkg.price) || 0),
    quantity: 1,
    isCustom: false,
    description: pkg.description,
  };
}

interface ServicePickerPopupProps {
  isOpen: boolean;
  onClose: () => void;
  packages: ServicePackage[];
  activeCategories: ServiceCategoryItem[];
  selectedItems: SelectedServiceLine[];
  onAddPackage: (pkg: ServicePackage) => void;
  onUpdateQuantity: (lineId: string, quantity: number) => void;
  onAddCustomService: (item: {
    name: string;
    division: string;
    unitPrice: number;
    quantity: number;
  }) => void;
  isAdmin: boolean;
}

const ServicePickerPopup: React.FC<ServicePickerPopupProps> = ({
  isOpen,
  onClose,
  packages,
  activeCategories,
  selectedItems,
  onAddPackage,
  onUpdateQuantity,
  onAddCustomService,
  isAdmin,
}) => {
  const [popupTab, setPopupTab] = useState<'catalog' | 'custom'>('catalog');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Custom service inputs
  const defaultDivision = activeCategories[0]?.id || 'makeup';
  const [customName, setCustomName] = useState('');
  const [customDivision, setCustomDivision] = useState(defaultDivision);
  const [customPrice, setCustomPrice] = useState('');
  const [customQty, setCustomQty] = useState(1);
  const [customError, setCustomError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setSearchQuery('');
    setCategoryFilter('all');
    setPopupTab('catalog');
    setCustomName('');
    setCustomDivision(activeCategories[0]?.id || 'makeup');
    setCustomPrice('');
    setCustomQty(1);
    setCustomError('');
  }, [isOpen, activeCategories]);

  const filterOptions = useMemo(() => {
    if (activeCategories.length > 0) {
      return [
        { id: 'all', label: 'Semua' },
        ...activeCategories.map((c) => ({ id: c.id, label: c.name })),
      ];
    }
    return [
      { id: 'all', label: 'Semua' },
      { id: 'decor', label: 'Decor' },
      { id: 'makeup', label: 'Makeup' },
    ];
  }, [activeCategories]);

  const filteredPackages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return packages.filter((pkg) => {
      const div = pkg.serviceDivision || getPackageDivision(pkg);
      if (categoryFilter !== 'all' && div !== categoryFilter) return false;
      if (!q) return true;
      return (
        pkg.name.toLowerCase().includes(q) ||
        (pkg.description || '').toLowerCase().includes(q) ||
        resolveDivisionLabel(div, activeCategories).toLowerCase().includes(q)
      );
    });
  }, [packages, searchQuery, categoryFilter, activeCategories]);

  const totalSelectedCount = selectedItems.reduce((sum, i) => sum + i.quantity, 0);
  const totalSelectedAmount = selectedItems.reduce(
    (sum, i) => sum + i.unitPrice * i.quantity,
    0
  );

  if (!isOpen) return null;

  const isLimitReached = selectedItems.length >= MAX_RESERVATION_ITEMS;

  const handleSubmitCustom = (e: React.FormEvent) => {
    e.preventDefault();
    setCustomError('');
    const trimmed = customName.trim();
    const numericPrice = Math.max(0, Number(customPrice) || 0);
    if (!trimmed) {
      setCustomError('Nama layanan kustom wajib diisi.');
      return;
    }
    if (isLimitReached) {
      setCustomError(`Maksimal ${MAX_RESERVATION_ITEMS} baris layanan per reservasi.`);
      return;
    }
    onAddCustomService({
      name: trimmed.slice(0, 160),
      division: customDivision || 'general',
      unitPrice: numericPrice,
      quantity: Math.max(1, Math.min(99, customQty)),
    });
    setCustomName('');
    setCustomPrice('');
    setCustomQty(1);
    setPopupTab('catalog');
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="service-picker-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`relative w-full max-w-3xl bg-white shadow-2xl overflow-hidden flex flex-col max-h-[88vh] text-xs ${
          isAdmin ? 'rounded-xl border border-[#E6EBF1]' : 'rounded-2xl border border-stone-200'
        }`}
      >
        {/* Popup Header */}
        <div
          className={`flex items-center justify-between gap-3 px-5 py-4 border-b shrink-0 ${
            isAdmin ? 'border-[#F0F0F0]' : 'border-stone-100'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                isAdmin ? 'bg-[#E6F4FF] text-[#1677FF]' : 'bg-stone-900 text-amber-200'
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h4
                id="service-picker-title"
                className={`font-semibold text-sm truncate ${
                  isAdmin ? 'text-[#262626]' : 'text-stone-900'
                }`}
              >
                Pilih &amp; Tambah Layanan
              </h4>
              <p className={`text-[11px] truncate ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
                Anda dapat memilih lebih dari satu layanan atau menambahkan layanan kustom.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors shrink-0 ${
              isAdmin
                ? 'text-[#8C8C8C] hover:bg-[#F5F5F5] hover:text-[#262626]'
                : 'text-stone-400 hover:bg-stone-100 hover:text-stone-700'
            }`}
            aria-label="Tutup popup layanan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Popup Controls: Mode Tabs + Search + Category Filter */}
        <div
          className={`px-5 py-3 border-b space-y-2.5 shrink-0 ${
            isAdmin ? 'bg-[#FAFAFA] border-[#F0F0F0]' : 'bg-[#FAF8F5] border-stone-100'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 justify-between">
            <div className="inline-flex p-0.5 rounded-lg bg-white border border-black/10 self-start">
              <button
                type="button"
                onClick={() => setPopupTab('catalog')}
                className={`px-3 py-1.5 rounded-md text-[11px] font-semibold transition-colors ${
                  popupTab === 'catalog'
                    ? isAdmin
                      ? 'bg-[#1677FF] text-white'
                      : 'bg-stone-900 text-white'
                    : isAdmin
                    ? 'text-[#595959] hover:text-[#1677FF]'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                Katalog Paket ({packages.length})
              </button>
              <button
                type="button"
                onClick={() => setPopupTab('custom')}
                className={`px-3 py-1.5 rounded-md text-[11px] font-semibold transition-colors ${
                  popupTab === 'custom'
                    ? isAdmin
                      ? 'bg-[#1677FF] text-white'
                      : 'bg-stone-900 text-white'
                    : isAdmin
                    ? 'text-[#595959] hover:text-[#1677FF]'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                + Layanan Kustom
              </button>
            </div>

            {popupTab === 'catalog' && (
              <div className="relative flex-1 sm:max-w-xs">
                <Search
                  className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${
                    isAdmin ? 'text-[#8C8C8C]' : 'text-stone-400'
                  }`}
                />
                <input
                  type="text"
                  placeholder="Cari nama paket atau deskripsi..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className={`w-full h-9 pl-8 pr-3 bg-white border rounded-lg text-xs focus:outline-none transition-colors ${
                    isAdmin
                      ? 'border-[#E6EBF1] text-[#262626] placeholder:text-[#BFBFBF] focus:border-[#1677FF]'
                      : 'border-stone-200 text-stone-900 placeholder:text-stone-400 focus:border-stone-500'
                  }`}
                />
              </div>
            )}
          </div>

          {popupTab === 'catalog' && filterOptions.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {filterOptions.map((opt) => {
                const active = categoryFilter === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCategoryFilter(opt.id)}
                    className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? isAdmin
                          ? 'bg-[#E6F4FF] border-[#1677FF] text-[#1677FF]'
                          : 'bg-stone-900 border-stone-900 text-white'
                        : isAdmin
                        ? 'bg-white border-[#E6EBF1] text-[#595959] hover:border-[#91CAFF] hover:text-[#1677FF]'
                        : 'bg-white border-stone-200 text-stone-600 hover:border-stone-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Popup Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {popupTab === 'catalog' ? (
            filteredPackages.length === 0 ? (
              <div className="text-center py-10 space-y-2">
                <p className={`font-medium ${isAdmin ? 'text-[#595959]' : 'text-stone-700'}`}>
                  Tidak ada layanan yang cocok dengan pencarian Anda.
                </p>
                <button
                  type="button"
                  onClick={() => setPopupTab('custom')}
                  className={`text-xs font-semibold underline ${
                    isAdmin ? 'text-[#1677FF]' : 'text-stone-900'
                  }`}
                >
                  Tambahkan sebagai Layanan Kustom
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredPackages.map((pkg) => {
                  const div = pkg.serviceDivision || getPackageDivision(pkg);
                  const divLabel = resolveDivisionLabel(div, activeCategories);
                  const existingLine = selectedItems.find(
                    (item) => !item.isCustom && item.packageId === pkg.id
                  );
                  return (
                    <div
                      key={pkg.id}
                      className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 transition-all ${
                        existingLine
                          ? isAdmin
                            ? 'border-[#1677FF] bg-[#F0F7FF]/50'
                            : 'border-stone-900 bg-[#FAF8F5]'
                          : isAdmin
                          ? 'border-[#E6EBF1] bg-white hover:border-[#91CAFF]'
                          : 'border-stone-200 bg-white hover:border-stone-300'
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={`text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-md ${
                              isAdmin
                                ? 'bg-[#F5F5F5] text-[#595959]'
                                : 'bg-stone-100 text-stone-600'
                            }`}
                          >
                            {divLabel}
                          </span>
                          {existingLine && (
                            <span
                              className={`text-[10px] font-semibold inline-flex items-center gap-1 ${
                                isAdmin ? 'text-[#1677FF]' : 'text-stone-900'
                              }`}
                            >
                              <Check className="w-3 h-3" />
                              Dipilih (x{existingLine.quantity})
                            </span>
                          )}
                        </div>
                        <h5
                          className={`font-semibold text-xs leading-snug ${
                            isAdmin ? 'text-[#262626]' : 'text-stone-900'
                          }`}
                        >
                          {pkg.name}
                        </h5>
                        {pkg.description && (
                          <p
                            className={`text-[11px] leading-relaxed line-clamp-2 ${
                              isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'
                            }`}
                          >
                            {pkg.description}
                          </p>
                        )}
                        <div
                          className={`flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10px] ${
                            isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'
                          }`}
                        >
                          {pkg.durationHours ? <span>Durasi {pkg.durationHours} Jam</span> : null}
                          {pkg.downPaymentMin ? (
                            <span>· DP Min {formatRupiah(pkg.downPaymentMin)}</span>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-black/5">
                        <span
                          className={`font-bold text-sm tabular-nums ${
                            isAdmin ? 'text-[#262626]' : 'text-stone-900'
                          }`}
                        >
                          {formatRupiah(pkg.price)}
                        </span>

                        {existingLine ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateQuantity(existingLine.lineId, existingLine.quantity - 1)
                              }
                              className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors ${
                                isAdmin
                                  ? 'bg-white border-[#D9D9D9] text-[#595959] hover:border-[#1677FF] hover:text-[#1677FF]'
                                  : 'bg-white border-stone-300 text-stone-700 hover:bg-stone-100'
                              }`}
                              aria-label={`Kurangi jumlah ${pkg.name}`}
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-7 text-center font-semibold tabular-nums">
                              {existingLine.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateQuantity(
                                  existingLine.lineId,
                                  Math.min(99, existingLine.quantity + 1)
                                )
                              }
                              className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors ${
                                isAdmin
                                  ? 'bg-[#1677FF] border-[#1677FF] text-white hover:bg-[#0958D9]'
                                  : 'bg-stone-900 border-stone-900 text-white hover:bg-stone-800'
                              }`}
                              aria-label={`Tambah jumlah ${pkg.name}`}
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isLimitReached}
                            onClick={() => onAddPackage(pkg)}
                            className={`h-8 px-3 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors disabled:opacity-50 ${
                              isAdmin
                                ? 'bg-[#1677FF] hover:bg-[#0958D9] text-white'
                                : 'bg-stone-900 hover:bg-stone-800 text-white'
                            }`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Tambah</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <form onSubmit={handleSubmitCustom} className="space-y-4 max-w-lg mx-auto py-2">
              <div className="space-y-1">
                <h5 className={`font-semibold text-sm ${isAdmin ? 'text-[#262626]' : 'text-stone-900'}`}>
                  Tambah Layanan Kustom
                </h5>
                <p className={`text-[11px] ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
                  Gunakan jika ada permintaan paket khusus di luar daftar katalog standar.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className={`block text-[11px] font-semibold mb-1.5 ${isAdmin ? 'text-[#595959]' : 'text-stone-700'}`}>
                    Nama Layanan *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Dekorasi Photobooth Rustic / Rias Adat"
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    className={`w-full h-10 px-3 bg-white border rounded-lg text-xs focus:outline-none ${
                      isAdmin
                        ? 'border-[#E6EBF1] text-[#262626] focus:border-[#1677FF]'
                        : 'border-stone-200 text-stone-900 focus:border-stone-500'
                    }`}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={`block text-[11px] font-semibold mb-1.5 ${isAdmin ? 'text-[#595959]' : 'text-stone-700'}`}>
                      Kategori / Divisi
                    </label>
                    <select
                      value={customDivision}
                      onChange={(e) => setCustomDivision(e.target.value)}
                      className={`w-full h-10 px-3 bg-white border rounded-lg text-xs focus:outline-none ${
                        isAdmin
                          ? 'border-[#E6EBF1] text-[#262626] focus:border-[#1677FF]'
                          : 'border-stone-200 text-stone-900 focus:border-stone-500'
                      }`}
                    >
                      {activeCategories.length > 0 ? (
                        activeCategories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))
                      ) : (
                        <>
                          <option value="decor">Decor</option>
                          <option value="makeup">Makeup</option>
                        </>
                      )}
                      <option value="general">Lainnya</option>
                    </select>
                  </div>

                  <div>
                    <label className={`block text-[11px] font-semibold mb-1.5 ${isAdmin ? 'text-[#595959]' : 'text-stone-700'}`}>
                      Jumlah (Qty)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={customQty}
                      onChange={(e) =>
                        setCustomQty(Math.max(1, Math.min(99, parseInt(e.target.value, 10) || 1)))
                      }
                      className={`w-full h-10 px-3 bg-white border rounded-lg text-xs tabular-nums focus:outline-none ${
                        isAdmin
                          ? 'border-[#E6EBF1] text-[#262626] focus:border-[#1677FF]'
                          : 'border-stone-200 text-stone-900 focus:border-stone-500'
                      }`}
                    />
                  </div>
                </div>

                <div>
                  <label className={`block text-[11px] font-semibold mb-1.5 ${isAdmin ? 'text-[#595959]' : 'text-stone-700'}`}>
                    Harga Satuan (Rupiah)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={50000}
                    placeholder="Contoh: 1500000"
                    value={customPrice}
                    onChange={(e) => setCustomPrice(e.target.value)}
                    className={`w-full h-10 px-3 bg-white border rounded-lg text-xs tabular-nums focus:outline-none ${
                      isAdmin
                        ? 'border-[#E6EBF1] text-[#262626] focus:border-[#1677FF]'
                        : 'border-stone-200 text-stone-900 focus:border-stone-500'
                    }`}
                  />
                </div>
              </div>

              {customError && (
                <div className="p-2.5 rounded-lg bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] text-[11px] font-medium">
                  {customError}
                </div>
              )}

              <button
                type="submit"
                className={`w-full h-10 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  isAdmin
                    ? 'bg-[#1677FF] hover:bg-[#0958D9] text-white'
                    : 'bg-stone-900 hover:bg-stone-800 text-white'
                }`}
              >
                <Plus className="w-4 h-4" />
                <span>Masukkan ke Daftar Layanan</span>
              </button>
            </form>
          )}
        </div>

        {/* Popup Sticky Footer */}
        <div
          className={`px-5 py-3.5 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shrink-0 ${
            isAdmin ? 'bg-[#FAFAFA] border-[#F0F0F0]' : 'bg-[#FAF8F5] border-stone-100'
          }`}
        >
          <div className="text-[11px]">
            <span className={isAdmin ? 'text-[#595959]' : 'text-stone-600'}>
              Terpilih:{' '}
              <strong className={isAdmin ? 'text-[#262626]' : 'text-stone-900'}>
                {totalSelectedCount} item
              </strong>{' '}
              ({selectedItems.length} jenis)
            </span>
            <span className="mx-2 text-stone-300">|</span>
            <span
              className={`font-bold tabular-nums ${
                isAdmin ? 'text-[#1677FF]' : 'text-stone-900'
              }`}
            >
              {formatRupiah(totalSelectedAmount)}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`h-9 px-5 rounded-lg text-xs font-semibold transition-colors ${
              isAdmin
                ? 'bg-[#1677FF] hover:bg-[#0958D9] text-white'
                : 'bg-stone-900 hover:bg-stone-800 text-white'
            }`}
          >
            Selesai &amp; Gunakan Pilihan
          </button>
        </div>
      </div>
    </div>
  );
};

export interface ReservationFlowProps {
  mode?: 'modal' | 'page';
  isActive?: boolean;
  onClose?: () => void;
  onBackToList?: () => void;
  backToListLabel?: string;
  packages: ServicePackage[];
  profile: MUAProfile;
  schedule: ScheduleBlock[];
  settings: IntegrationSettings;
  preSelectedPackage?: ServicePackage | null;
  preSelectedDate?: string;
  existingBookings?: Booking[];
  bookedSlots?: BookedSlotSummary[] | null;
  promotions?: Promotion[];
  serviceCategories?: ServiceCategoryItem[];
  eventTypes?: EventTypeItem[];
  onBookingCreated: (booking: Booking) => void | boolean | Promise<boolean>;
  variant?: 'public' | 'admin';
  pageTitle?: string;
  pageSubtitle?: string;
}

export const ReservationFlow: React.FC<ReservationFlowProps> = ({
  mode = 'modal',
  isActive = true,
  onClose,
  onBackToList,
  backToListLabel = 'Kembali ke Daftar SO',
  packages,
  profile,
  schedule,
  settings,
  preSelectedPackage,
  preSelectedDate,
  existingBookings,
  bookedSlots,
  promotions = [],
  serviceCategories,
  eventTypes,
  onBookingCreated,
  variant = 'public',
  pageTitle,
  pageSubtitle,
}) => {
  const isAdmin = variant === 'admin';
  const isPage = mode === 'page';

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [isServicePickerOpen, setIsServicePickerOpen] = useState(false);

  const sourceCategories =
    serviceCategories !== undefined ? serviceCategories : store.getServiceCategories();
  const activeServiceCategories = useMemo(
    () => sourceCategories.filter((c) => c.isActive),
    [sourceCategories]
  );
  const hasActiveCategories = activeServiceCategories.length > 0;
  const decorCategoryObj = activeServiceCategories.find((c) => c.id === 'decor');
  const makeupCategoryObj = activeServiceCategories.find((c) => c.id === 'makeup');

  const sourceEventTypes = eventTypes !== undefined ? eventTypes : store.getEventTypes();
  const activeEventTypes = useMemo(
    () => sourceEventTypes.filter((e) => e.isActive),
    [sourceEventTypes]
  );

  // Step 1: Data & Jadwal Acara
  const [clientName, setClientName] = useState<string>('');
  const [partnerName, setPartnerName] = useState<string>('');
  const [parentsName, setParentsName] = useState<string>('');
  const [clientPhone, setClientPhone] = useState<string>('');
  const [socialMediaHandle, setSocialMediaHandle] = useState<string>('');
  const [clientEmail, setClientEmail] = useState<string>('');
  const [eventDate, setEventDate] = useState<string>(
    preSelectedDate || new Date().toISOString().split('T')[0]
  );
  const [akadTime, setAkadTime] = useState<string>('08:00');
  const [eventTime, setEventTime] = useState<string>('06:00');
  const [eventLocation, setEventLocation] = useState<string>('');
  const [estimatedGuests, setEstimatedGuests] = useState<string>('');
  const [selectedRegion, setSelectedRegion] = useState<{
    province?: string;
    city?: string;
    district?: string;
    village?: string;
    latitude?: string;
    longitude?: string;
    mapsUrl?: string;
  }>({});
  const [lastAutoRegionText, setLastAutoRegionText] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const estimatedDistanceKm = useMemo(
    () =>
      calculateDistanceKm(
        profile.latitude,
        profile.longitude,
        selectedRegion.latitude,
        selectedRegion.longitude
      ),
    [profile.latitude, profile.longitude, selectedRegion.latitude, selectedRegion.longitude]
  );

  // Step 2: Multi-service selection
  const [selectedServices, setSelectedServices] = useState<SelectedServiceLine[]>([]);
  const [decorEventPreset, setDecorEventPreset] = useState<string>(
    () => activeEventTypes[0]?.name || 'Wedding'
  );
  const [decorCustomEventType, setDecorCustomEventType] = useState<string>('');
  const [decorWidthMeters, setDecorWidthMeters] = useState<string>('6');
  const [additionalMakeupCount, setAdditionalMakeupCount] = useState<number>(0);

  // Promo & submission state
  const [couponCodeInput, setCouponCodeInput] = useState<string>('');
  const [appliedCouponCode, setAppliedCouponCode] = useState<string>('');
  const [couponFeedback, setCouponFeedback] = useState<{
    type: 'success' | 'error' | null;
    message: string;
  }>({ type: null, message: '' });
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string>('');
  const [createdBooking, setCreatedBooking] = useState<Booking | null>(null);
  const [fonnteStatusMessage, setFonnteStatusMessage] = useState<string>('');

  const resetFormState = () => {
    const defaultEventName = activeEventTypes[0]?.name || 'Wedding';
    setStep(1);
    setIsServicePickerOpen(false);
    setClientName('');
    setPartnerName('');
    setParentsName('');
    setClientPhone('');
    setSocialMediaHandle('');
    setClientEmail('');
    setEventDate(preSelectedDate || new Date().toISOString().split('T')[0]);
    setAkadTime('08:00');
    setEventTime('06:00');
    setEventLocation('');
    setEstimatedGuests('');
    setSelectedRegion({});
    setLastAutoRegionText('');
    setNotes('');
    setDecorEventPreset(defaultEventName);
    setDecorCustomEventType('');
    setDecorWidthMeters('6');
    setAdditionalMakeupCount(0);
    setCouponCodeInput('');
    setAppliedCouponCode('');
    setCouponFeedback({ type: null, message: '' });
    setSubmitError('');
    setCreatedBooking(null);
    setFonnteStatusMessage('');

    if (preSelectedPackage) {
      setSelectedServices([buildLineFromPackage(preSelectedPackage)]);
      const div = preSelectedPackage.serviceDivision || getPackageDivision(preSelectedPackage);
      if (div === 'decor') {
        const matchedEvent = activeEventTypes.find((ev) => ev.id === preSelectedPackage.category);
        setDecorEventPreset(matchedEvent?.name || defaultEventName);
        if (preSelectedPackage.category === 'engagement') setDecorWidthMeters('4');
        else if (preSelectedPackage.category === 'event') setDecorWidthMeters('3');
        else setDecorWidthMeters('6');
      }
    } else {
      setSelectedServices([]);
    }
  };

  useEffect(() => {
    if (!isActive) return;
    resetFormState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive, preSelectedPackage, preSelectedDate]);

  // Derived service breakdown
  const hasDecorService = useMemo(
    () => selectedServices.some((item) => item.division === 'decor'),
    [selectedServices]
  );
  const hasNonDecorService = useMemo(
    () => selectedServices.some((item) => item.division !== 'decor'),
    [selectedServices]
  );
  const decorPrice = useMemo(
    () =>
      selectedServices
        .filter((item) => item.division === 'decor')
        .reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [selectedServices]
  );
  const nonDecorBasePrice = useMemo(
    () =>
      selectedServices
        .filter((item) => item.division !== 'decor')
        .reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [selectedServices]
  );

  const extraMakeupTotal = hasNonDecorService
    ? additionalMakeupCount * EXTRA_MAKEUP_FEE_PER_PERSON
    : 0;
  const totalNonDecorPrice = nonDecorBasePrice + extraMakeupTotal;
  const grossTotalPrice = decorPrice + totalNonDecorPrice;

  const bookingCategory: BookingCategory = useMemo(() => {
    if (hasDecorService && hasNonDecorService) return 'both';
    if (hasDecorService) return 'decor';
    return 'makeup';
  }, [hasDecorService, hasNonDecorService]);

  const activePromos = promotions || [];
  const promoResult = useMemo(() => {
    return calculatePromoDiscount({
      subtotal: grossTotalPrice,
      category: bookingCategory,
      packageId: selectedServices[0]?.isCustom ? undefined : selectedServices[0]?.packageId,
      couponCode: appliedCouponCode || undefined,
      promotions: activePromos,
    });
  }, [grossTotalPrice, bookingCategory, selectedServices, appliedCouponCode, activePromos]);

  const discountAmount = promoResult.isValid ? promoResult.discount : 0;
  const totalPrice = Math.max(0, grossTotalPrice - discountAmount);
  const downPayment = Math.round(totalPrice * (profile.dpPercentage / 100));

  const resolvedDecorEventType =
    decorEventPreset === 'Lainnya' ? decorCustomEventType.trim() || 'Lainnya' : decorEventPreset;
  const parsedDecorWidth = parseFloat(decorWidthMeters);
  const validDecorWidth =
    hasDecorService && !Number.isNaN(parsedDecorWidth) && parsedDecorWidth > 0
      ? parsedDecorWidth
      : undefined;

  // Date availability checks
  const isDateBlocked = schedule.some((s) => s.date === eventDate && s.isFullDayBlocked);
  const activeBookedSlots = bookedSlots !== undefined ? bookedSlots : store.getBookedSlots();
  const referenceBookingsForAvailability = existingBookings || store.getBookings();
  const confirmedBookingsOnDate = Array.isArray(activeBookedSlots)
    ? activeBookedSlots
        .filter(
          (s) =>
            s.eventDate === eventDate &&
            s.status !== 'cancelled' &&
            (Boolean(s.hasBlCode) ||
              s.status === 'confirmed' ||
              s.status === 'reminder_sent' ||
              s.status === 'completed')
        )
        .map((s) => ({ eventTime: s.eventTime || '08:00' }))
    : referenceBookingsForAvailability.filter(
        (b) =>
          b.eventDate === eventDate &&
          b.status !== 'cancelled' &&
          (Boolean(b.blCode) ||
            b.status === 'confirmed' ||
            b.status === 'reminder_sent' ||
            b.status === 'completed')
      );
  const isDateFullyBooked = confirmedBookingsOnDate.length >= 2;

  // Handlers for multi-service list
  const handleAddPackage = (pkg: ServicePackage) => {
    setSubmitError('');
    setSelectedServices((prev) => {
      const existing = prev.find((i) => !i.isCustom && i.packageId === pkg.id);
      if (existing) {
        return prev.map((i) =>
          i.lineId === existing.lineId
            ? { ...i, quantity: Math.min(99, i.quantity + 1) }
            : i
        );
      }
      if (prev.length >= MAX_RESERVATION_ITEMS) return prev;
      return [...prev, buildLineFromPackage(pkg)];
    });
  };

  const handleAddCustomService = (item: {
    name: string;
    division: string;
    unitPrice: number;
    quantity: number;
  }) => {
    setSubmitError('');
    setSelectedServices((prev) => {
      if (prev.length >= MAX_RESERVATION_ITEMS) return prev;
      const lineId = `custom-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      return [
        ...prev,
        {
          lineId,
          packageId: lineId,
          name: item.name,
          division: item.division,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          isCustom: true,
        },
      ];
    });
  };

  const handleUpdateServiceQty = (lineId: string, nextQty: number) => {
    if (nextQty <= 0) {
      setSelectedServices((prev) => prev.filter((item) => item.lineId !== lineId));
      return;
    }
    setSelectedServices((prev) =>
      prev.map((item) =>
        item.lineId === lineId ? { ...item, quantity: Math.min(99, nextQty) } : item
      )
    );
  };

  const handleRemoveService = (lineId: string) => {
    setSelectedServices((prev) => prev.filter((item) => item.lineId !== lineId));
  };

  // Step 1 -> Step 2 (Data dulu, baru Layanan)
  const handleNextToServices = (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    if (!clientName.trim() || !clientPhone.trim() || !eventLocation.trim() || !eventDate) {
      setSubmitError('Mohon lengkapi nama, nomor WhatsApp aktif, tanggal, dan lokasi acara.');
      return;
    }
    if (isDateBlocked) {
      setSubmitError('Maaf, tanggal yang Anda pilih sedang diblokir / libur di studio kami.');
      return;
    }
    if (isDateFullyBooked) {
      setSubmitError('Maaf, kuota jadwal terkonfirmasi pada tanggal tersebut sudah penuh.');
      return;
    }
    setStep(2);
  };

  // Step 2 -> Submit & Step 3
  const handleConfirmBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (selectedServices.length === 0) {
      setSubmitError('Mohon tambahkan minimal 1 layanan melalui tombol "Tambah Layanan".');
      return;
    }
    if (hasDecorService && (!validDecorWidth || validDecorWidth <= 0)) {
      setSubmitError('Mohon isi lebar area dekorasi dalam meter.');
      return;
    }

    setIsSubmitting(true);

    const createdAt = new Date().toISOString();
    const referenceBookings = existingBookings || store.getBookings();
    const normalizedPhone = normalizeIndonesianPhone(clientPhone);
    const clientCode = resolveClientCode(
      referenceBookings,
      normalizedPhone,
      clientEmail.trim() || undefined,
      createdAt,
      clientName.trim()
    );
    const soCode = generateNextDocumentCode(
      'SO',
      referenceBookings,
      createdAt,
      undefined,
      store.getTenant()?.tenantCode
    );
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const bookingCode = soCode || `MUA-${new Date().getFullYear()}-${randomSuffix}`;

    const cartItems: BookingCartItem[] = selectedServices.slice(0, MAX_RESERVATION_ITEMS).map((s) => ({
      packageId: s.packageId.slice(0, 80),
      name: s.name.trim().slice(0, 160),
      division: (s.division || 'general').trim().slice(0, 60),
      unitPrice: Math.max(0, Number(s.unitPrice) || 0),
      quantity: Math.max(1, Math.min(99, Number(s.quantity) || 1)),
      subtotal: Math.max(0, (Number(s.unitPrice) || 0) * Math.max(1, Math.min(99, Number(s.quantity) || 1))),
    }));

    const primaryService = selectedServices[0];
    const combinedServiceName = selectedServices
      .map((s) => (s.quantity > 1 ? `${s.name} (x${s.quantity})` : s.name))
      .join(' + ');

    const firstDecorLine = selectedServices.find((s) => s.division === 'decor');
    const resolvedCategoryForPayload: BookingCategory | undefined =
      hasDecorService && hasNonDecorService
        ? 'both'
        : hasDecorService
        ? 'decor'
        : hasActiveCategories &&
          !decorCategoryObj &&
          !makeupCategoryObj &&
          primaryService?.division
        ? (primaryService.division as BookingCategory)
        : 'makeup';

    const effectiveAdditionalMakeup = hasNonDecorService ? additionalMakeupCount : 0;

    const newBooking: Booking = {
      id: `booking-${Date.now()}`,
      bookingCode,
      clientCode,
      soCode,
      bookingCategory: resolvedCategoryForPayload,
      decorEventType: hasDecorService ? resolvedDecorEventType : undefined,
      decorWidthMeters: validDecorWidth,
      partnerName: partnerName.trim() || undefined,
      parentsName: parentsName.trim() || undefined,
      akadTime: akadTime || undefined,
      additionalMakeupCount: effectiveAdditionalMakeup,
      socialMediaHandle: socialMediaHandle.trim() || undefined,
      decorPackageId: firstDecorLine ? firstDecorLine.packageId : undefined,
      decorPackageName: firstDecorLine ? firstDecorLine.name : undefined,
      decorPrice: hasDecorService ? decorPrice : 0,
      makeupPrice: hasNonDecorService ? nonDecorBasePrice : 0,
      clientName: clientName.trim(),
      clientPhone: normalizedPhone,
      clientEmail: clientEmail.trim() || undefined,
      serviceId: primaryService?.packageId || 'pkg-custom',
      serviceName: combinedServiceName,
      cartItems,
      eventDate,
      eventTime,
      eventLocation: eventLocation.trim(),
      eventLocationMapsUrl: selectedRegion.mapsUrl || undefined,
      eventLocationLatitude: selectedRegion.latitude || undefined,
      eventLocationLongitude: selectedRegion.longitude || undefined,
      estimatedDistanceKm,
      guestCount:
        selectedServices
          .filter((s) => s.division !== 'decor')
          .reduce((sum, s) => sum + s.quantity, 0) +
          effectiveAdditionalMakeup || 1,
      estimatedGuests: (() => {
        const n = Math.round(Number(estimatedGuests));
        return Number.isFinite(n) && n > 0 ? Math.min(50000, n) : undefined;
      })(),
      notes: notes.trim() || undefined,
      subtotalPrice: grossTotalPrice,
      discount: discountAmount,
      promoCode: appliedCouponCode || undefined,
      promoId: promoResult.appliedPromo?.id,
      totalPrice,
      dpPaid: 0,
      paymentStatus: 'unpaid',
      status: 'pending',
      createdAt,
      reminderStatus: {
        confirmationSent: false,
        h3Sent: false,
        h1Sent: false,
        h0Sent: false,
      },
      reminderLogs: [],
    };

    const staffAuthToken = getAuthToken();
    const orderCreatedTpl = getEffectiveTemplateForBooking(
      'order_created',
      settings,
      newBooking,
      profile
    );

    if (staffAuthToken && settings.autoSendConfirmation && orderCreatedTpl.enabled) {
      const fonnteRes = await sendFonnteMessage(
        staffAuthToken,
        newBooking.clientPhone,
        orderCreatedTpl.rendered
      );

      if (fonnteRes.status) {
        setFonnteStatusMessage(
          'Notifikasi pesanan berhasil dikirim ke WhatsApp melalui Fonnte Gateway.'
        );
        newBooking.reminderStatus.confirmationSent = true;
        newBooking.reminderLogs?.push({
          id: `log-${Date.now()}`,
          timestamp: new Date().toISOString(),
          type: 'order_created',
          channel: 'fonnte_api',
          recipientPhone: newBooking.clientPhone,
          recipientName: newBooking.clientName,
          status: 'delivered',
          snippet: `Notifikasi pesanan dibuat terkirim via Fonnte Server (${newBooking.soCode || newBooking.bookingCode})`,
        });
      } else {
        setFonnteStatusMessage(
          'Jadwal berhasil dicatat di sistem. Anda dapat mengirim konfirmasi cepat melalui tombol WhatsApp di bawah.'
        );
      }
    } else if (settings.autoSendConfirmation && orderCreatedTpl.enabled) {
      setFonnteStatusMessage(
        'Jadwal berhasil dicatat di server. Konfirmasi otomatis akan dikirim bila gateway WhatsApp aktif, atau gunakan tombol WhatsApp di bawah.'
      );
    } else {
      setFonnteStatusMessage(
        'Jadwal berhasil dicatat di sistem. Silakan teruskan rincian reservasi ke WhatsApp.'
      );
    }

    const savedToDb = await onBookingCreated(newBooking);
    if (savedToDb === false) {
      setSubmitError(
        store.getSyncStatus().dbSyncError ||
          'Gagal menyimpan reservasi ke database. Periksa koneksi dan coba lagi.'
      );
      setIsSubmitting(false);
      return;
    }
    if (promoResult.appliedPromo && staffAuthToken) {
      store.updatePromotion({
        ...promoResult.appliedPromo,
        usageCount: (promoResult.appliedPromo.usageCount || 0) + 1,
      });
    }
    setCreatedBooking(newBooking);
    setIsSubmitting(false);
    setStep(3);
  };

  const handleCloseModal = () => {
    resetFormState();
    onClose?.();
  };

  // Theme tokens
  const primaryBtnCls = isAdmin
    ? 'bg-[#1677FF] hover:bg-[#0958D9] disabled:bg-[#D9D9D9] text-white'
    : 'bg-stone-900 hover:bg-stone-800 disabled:bg-stone-300 text-white';
  const secondaryBtnCls = isAdmin
    ? 'bg-white border border-[#D9D9D9] hover:border-[#1677FF] hover:text-[#1677FF] text-[#595959]'
    : 'bg-white border border-stone-200 hover:border-stone-400 text-stone-700';
  const cardCls = isAdmin
    ? 'p-4 sm:p-5 bg-white rounded-xl border border-[#E6EBF1]'
    : 'p-4 bg-[#FAF8F5] rounded-xl border border-stone-200/90';
  const subtleCardCls = isAdmin
    ? 'p-4 bg-[#FAFAFA] rounded-xl border border-[#E6EBF1]'
    : 'p-4 bg-[#FAF8F5] rounded-xl border border-stone-200/90';
  const inputCls = isAdmin
    ? 'w-full h-10 px-3 bg-white border border-[#E6EBF1] rounded-lg text-xs text-[#262626] placeholder:text-[#BFBFBF] focus:outline-none focus:border-[#1677FF] focus:ring-2 focus:ring-[#1677FF]/15 transition-colors'
    : 'w-full h-11 px-3 bg-white border border-stone-200 rounded-lg text-xs text-stone-900 placeholder:text-stone-400 focus:outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-200 transition-colors';
  const labelCls = isAdmin
    ? 'block text-[11px] font-semibold text-[#595959] mb-1.5'
    : 'block text-[11px] font-semibold text-stone-700 mb-1.5';
  const sectionHeadingCls = isAdmin
    ? 'text-[11px] font-semibold uppercase tracking-wider text-[#262626] flex items-center gap-1.5'
    : 'text-[11px] font-semibold uppercase tracking-wider text-stone-800 flex items-center gap-1.5';

  const summaryCategoryLabel = hasActiveCategories
    ? hasDecorService && hasNonDecorService
      ? `${decorCategoryObj?.name || 'Decor'} & ${makeupCategoryObj?.name || 'Makeup'}`
      : hasDecorService
      ? decorCategoryObj?.name || 'Decor'
      : hasNonDecorService
      ? makeupCategoryObj?.name ||
        resolveDivisionLabel(selectedServices[0]?.division || '', activeServiceCategories)
      : ''
    : '';

  const stepsMeta = [
    { num: 1 as const, label: 'Data & Jadwal Acara' },
    { num: 2 as const, label: 'Pilih Layanan & Konfirmasi' },
    { num: 3 as const, label: 'Selesai' },
  ];

  const createdCategoryLabel = createdBooking
    ? resolveDynamicBookingCategoryLabel(createdBooking, sourceCategories)
    : '';

  const totalItemsQty = selectedServices.reduce((sum, s) => sum + s.quantity, 0);

  const formIdStep1 = isPage ? 'so-create-step-1-form' : 'booking-step-1-form';
  const formIdStep2 = isPage ? 'so-create-step-2-form' : 'booking-step-2-form';

  const couponAndSummaryBlock = (
    <div
      className={`p-4 rounded-xl border space-y-3 ${
        isAdmin ? 'bg-[#F0F7FF]/60 border-[#BAE0FF]' : 'bg-[#FAF8F5] border-stone-200'
      }`}
    >
      {/* Coupon Input */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
              isAdmin ? 'text-[#595959]' : 'text-stone-700'
            }`}
          >
            <Tag className={`w-3 h-3 ${isAdmin ? 'text-[#1677FF]' : 'text-amber-700'}`} />
            <span>Kode Kupon / Promo (Opsional)</span>
          </span>
          {activePromos.filter((p) => p.type === 'coupon' && p.isActive).length > 0 &&
            !appliedCouponCode && (
              <span
                className={`text-[10px] font-medium ${
                  isAdmin ? 'text-[#1677FF]' : 'text-amber-800'
                }`}
              >
                {activePromos.filter((p) => p.type === 'coupon' && p.isActive).length} kupon aktif
              </span>
            )}
        </div>

        {appliedCouponCode ? (
          <div className="flex items-center justify-between px-3 py-2 bg-[#F6FFED] border border-[#B7EB8F] rounded-lg text-[11px]">
            <span className="text-[#389E0D] font-medium">
              Kupon <strong className="font-mono">{appliedCouponCode}</strong> · Hemat{' '}
              {formatRupiah(discountAmount)}
            </span>
            <button
              type="button"
              onClick={() => {
                setAppliedCouponCode('');
                setCouponCodeInput('');
                setCouponFeedback({ type: null, message: '' });
              }}
              className="text-[#CF1322] hover:underline font-semibold"
            >
              Hapus
            </button>
          </div>
        ) : (
          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Masukkan kode kupon..."
              value={couponCodeInput}
              onChange={(e) => setCouponCodeInput(e.target.value.toUpperCase())}
              className={`flex-1 h-9 px-3 font-mono uppercase bg-white border rounded-lg text-xs focus:outline-none ${
                isAdmin
                  ? 'border-[#BAE0FF] text-[#262626] focus:border-[#1677FF]'
                  : 'border-stone-200 text-stone-900 focus:border-stone-400'
              }`}
            />
            <button
              type="button"
              onClick={() => {
                const code = couponCodeInput.trim().toUpperCase();
                if (!code) return;
                const res = calculatePromoDiscount({
                  subtotal: grossTotalPrice,
                  category: bookingCategory,
                  packageId: selectedServices[0]?.isCustom
                    ? undefined
                    : selectedServices[0]?.packageId,
                  couponCode: code,
                  promotions: activePromos,
                });
                if (res.isValid) {
                  setAppliedCouponCode(code);
                  setCouponFeedback({ type: 'success', message: res.message || 'Kupon aktif' });
                } else {
                  setCouponFeedback({
                    type: 'error',
                    message: res.message || 'Kupon tidak valid',
                  });
                }
              }}
              className={`h-9 px-4 text-xs font-semibold rounded-lg shrink-0 transition-colors ${primaryBtnCls}`}
            >
              Pakai
            </button>
          </div>
        )}

        {couponFeedback.message && !appliedCouponCode && (
          <p
            className={`text-[11px] ${
              couponFeedback.type === 'success' ? 'text-[#389E0D]' : 'text-[#CF1322]'
            }`}
          >
            {couponFeedback.message}
          </p>
        )}
      </div>

      {/* Price Breakdown */}
      <div
        className={`pt-3 border-t space-y-1.5 ${
          isAdmin ? 'border-[#BAE0FF]/70' : 'border-stone-200'
        }`}
      >
        <div
          className={`flex items-center justify-between text-[11px] ${
            isAdmin ? 'text-[#595959]' : 'text-stone-600'
          }`}
        >
          <span>Subtotal Layanan ({totalItemsQty} item)</span>
          <span className="font-medium tabular-nums">{formatRupiah(grossTotalPrice)}</span>
        </div>
        {hasDecorService && hasNonDecorService && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 text-[11px] ${
              isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'
            }`}
          >
            <span>
              {decorCategoryObj?.name || 'Decor'}:{' '}
              <strong className="tabular-nums">{formatRupiah(decorPrice)}</strong>
            </span>
            <span>
              {makeupCategoryObj?.name || 'Makeup'}:{' '}
              <strong className="tabular-nums">{formatRupiah(totalNonDecorPrice)}</strong>
            </span>
          </div>
        )}
        {discountAmount > 0 && (
          <div className="flex items-center justify-between text-[11px] text-[#389E0D]">
            <span>Potongan Diskon</span>
            <span className="font-semibold tabular-nums">-{formatRupiah(discountAmount)}</span>
          </div>
        )}
        <div className="flex items-end justify-between gap-3 pt-1">
          <div>
            <span className={`text-[11px] block ${isAdmin ? 'text-[#595959]' : 'text-stone-500'}`}>
              Total Biaya{summaryCategoryLabel ? ` (${summaryCategoryLabel})` : ''}
            </span>
            <p
              className={`financial-amount text-xl font-bold tabular-nums leading-tight ${
                isAdmin ? 'text-[#262626]' : 'text-stone-900'
              }`}
            >
              {formatRupiah(totalPrice)}
            </p>
          </div>
          <div className="text-right">
            <span className={`text-[11px] block ${isAdmin ? 'text-[#595959]' : 'text-stone-500'}`}>
              DP Minimal ({profile.dpPercentage}%)
            </span>
            <p
              className={`font-semibold text-sm tabular-nums ${
                isAdmin ? 'text-[#1677FF]' : 'text-stone-800'
              }`}
            >
              {formatRupiah(downPayment)}
            </p>
          </div>
        </div>
      </div>
    </div>
  );

  // Step 1 Content: Data Pemesan & Jadwal Acara
  const step1FormContent = (
    <form id={formIdStep1} onSubmit={handleNextToServices} className="space-y-5">
      {/* Group 1: Identity */}
      <section className="space-y-3">
        <h4 className={sectionHeadingCls}>
          <User className={`w-3.5 h-3.5 ${isAdmin ? 'text-[#1677FF]' : 'text-stone-700'}`} />
          <span>Identitas Pemesan &amp; Keluarga</span>
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Nama Lengkap Calon Pengantin *</label>
            <input
              type="text"
              required
              placeholder="Contoh: Nadia Salsabila"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Nama Calon Pasangan</label>
            <input
              type="text"
              placeholder="Contoh: Dimas Pratama"
              value={partnerName}
              onChange={(e) => setPartnerName(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Nama Orang Tua / Wali (Opsional)</label>
            <input
              type="text"
              placeholder="Contoh: Bapak Hendra & Ibu Ratna"
              value={parentsName}
              onChange={(e) => setParentsName(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {/* Group 2: Contact */}
      <section
        className={`pt-4 border-t space-y-3 ${
          isAdmin ? 'border-[#F0F0F0]' : 'border-stone-100'
        }`}
      >
        <h4 className={sectionHeadingCls}>
          <MessageCircle
            className={`w-3.5 h-3.5 ${isAdmin ? 'text-[#1677FF]' : 'text-stone-700'}`}
          />
          <span>Kontak &amp; Media Sosial</span>
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelCls}>Nomor WhatsApp Aktif *</label>
            <input
              type="tel"
              required
              placeholder="Contoh: 081234567890"
              value={clientPhone}
              onChange={(e) => setClientPhone(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Akun Media Sosial (Opsional)</label>
            <input
              type="text"
              placeholder="Contoh: @nadia.salsabila"
              value={socialMediaHandle}
              onChange={(e) => setSocialMediaHandle(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={labelCls}>Alamat Email (Opsional)</label>
            <input
              type="email"
              placeholder="nadia@example.com"
              value={clientEmail}
              onChange={(e) => setClientEmail(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>
      </section>

      {/* Group 3: Schedule */}
      <section
        className={`pt-4 border-t space-y-3 ${
          isAdmin ? 'border-[#F0F0F0]' : 'border-stone-100'
        }`}
      >
        <h4 className={sectionHeadingCls}>
          <Calendar className={`w-3.5 h-3.5 ${isAdmin ? 'text-[#1677FF]' : 'text-stone-700'}`} />
          <span>Jadwal Pelaksanaan Acara</span>
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className={labelCls}>Tanggal Acara *</label>
            <input
              type="date"
              min={isAdmin ? undefined : new Date().toISOString().split('T')[0]}
              required
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Jam Akad / Mulai (WIB) *</label>
            <input
              type="time"
              required
              value={akadTime}
              onChange={(e) => setAkadTime(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Jam Tim Tiba (WIB) *</label>
            <input
              type="time"
              required
              value={eventTime}
              onChange={(e) => setEventTime(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Estimasi Tamu (Orang)</label>
            <input
              type="number"
              min={1}
              max={50000}
              inputMode="numeric"
              placeholder="Contoh: 300"
              value={estimatedGuests}
              onChange={(e) => setEstimatedGuests(e.target.value)}
              className={`${inputCls} tabular-nums`}
            />
          </div>
        </div>

        {isDateBlocked && (
          <p className="text-[11px] px-3 py-2 rounded-lg bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] font-medium">
            Tanggal ini sedang diblokir di jadwal studio.
          </p>
        )}
        {!isDateBlocked && isDateFullyBooked && (
          <p className="text-[11px] px-3 py-2 rounded-lg bg-[#FFF1F0] border border-[#FFA39E] text-[#CF1322] font-medium">
            Slot pada tanggal ini sudah penuh ({confirmedBookingsOnDate.length} jadwal terkonfirmasi).
          </p>
        )}
        {!isDateBlocked && confirmedBookingsOnDate.length === 1 && (
          <p className="text-[11px] px-3 py-2 rounded-lg bg-[#FFFBE6] border border-[#FFE58F] text-[#AD6800] font-medium">
            Sudah ada 1 jadwal terkonfirmasi ({confirmedBookingsOnDate[0].eventTime} WIB) · Tersisa 1 slot.
          </p>
        )}
      </section>

      {/* Group 4: Location & Notes */}
      <section
        className={`pt-4 border-t space-y-3 ${
          isAdmin ? 'border-[#F0F0F0]' : 'border-stone-100'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <h4 className={sectionHeadingCls}>
            <MapPin className={`w-3.5 h-3.5 ${isAdmin ? 'text-[#1677FF]' : 'text-stone-700'}`} />
            <span>Lokasi Acara &amp; Catatan</span>
          </h4>
          {estimatedDistanceKm !== undefined && (
            <span
              className={`text-[11px] font-semibold inline-flex items-center gap-1 px-2 py-0.5 rounded-md tabular-nums border ${
                isAdmin
                  ? 'bg-[#E6F4FF] text-[#0958D9] border-[#91CAFF]'
                  : 'bg-amber-50 text-amber-900 border-amber-200'
              }`}
            >
              <Route className="w-3 h-3 shrink-0" />
              <span>± {formatDistanceKm(estimatedDistanceKm)}</span>
            </span>
          )}
        </div>

        <WilayahSelector
          variant={isAdmin ? 'admin' : 'public'}
          province={selectedRegion.province}
          city={selectedRegion.city}
          district={selectedRegion.district}
          village={selectedRegion.village}
          originLat={profile.latitude}
          originLng={profile.longitude}
          originLabel={profile.city || profile.atelierName}
          onSelect={(result) => {
            setSelectedRegion({
              province: result.province,
              city: result.city,
              district: result.district,
              village: result.village,
              latitude: result.latitude,
              longitude: result.longitude,
              mapsUrl: result.mapsUrl,
            });
            const parts = [
              result.village ? `Kel. ${result.village}` : null,
              result.district ? `Kec. ${result.district}` : null,
              result.city,
              result.province,
            ].filter(Boolean);
            const locText = parts.join(', ');
            if (locText) {
              setEventLocation((prev) => {
                if (!prev.trim()) return locText;
                if (lastAutoRegionText && prev.includes(lastAutoRegionText)) {
                  return prev.replace(lastAutoRegionText, locText);
                }
                if (prev.includes(locText)) return prev;
                return `${prev.trim().replace(/,\s*$/, '')}, ${locText}`;
              });
              setLastAutoRegionText(locText);
            }
          }}
        />

        <div>
          <label className={labelCls}>Detail Alamat Lokasi Acara (Gedung / Jalan / No.) *</label>
          <textarea
            required
            rows={2}
            placeholder="Contoh: Gedung Graha Mekar, Jl. Melati No. 12..."
            value={eventLocation}
            onChange={(e) => setEventLocation(e.target.value)}
            className={`${inputCls} h-auto py-2.5 resize-none`}
          />
        </div>

        <div>
          <label className={labelCls}>Catatan / Permintaan Khusus (Opsional)</label>
          <input
            type="text"
            placeholder="Contoh: Nuansa warna pastel, jadwal fitting, dll."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={inputCls}
          />
        </div>
      </section>

      {submitError && (
        <div className="p-3 bg-[#FFF1F0] border border-[#FFA39E] rounded-xl text-[#CF1322] text-xs font-medium">
          {submitError}
        </div>
      )}
    </form>
  );

  // Step 2 Content: Pilih Layanan (Multi-select + Popup) & Konfirmasi
  const step2FormContent = (
    <form id={formIdStep2} onSubmit={handleConfirmBooking} className="space-y-4">
      {/* Compact Recap of Step 1 Data */}
      <div
        className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
          isAdmin ? 'bg-[#FAFAFA] border-[#E6EBF1]' : 'bg-[#FAF8F5] border-stone-200'
        }`}
      >
        <div className="min-w-0 space-y-0.5 text-[11px]">
          <p className={`font-semibold truncate ${isAdmin ? 'text-[#262626]' : 'text-stone-900'}`}>
            {clientName}
            {partnerName ? ` & ${partnerName}` : ''}{' '}
            <span className={`font-normal ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
              · {clientPhone}
            </span>
          </p>
          <p
            className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 ${
              isAdmin ? 'text-[#595959]' : 'text-stone-600'
            }`}
          >
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3 h-3 shrink-0" />
              {formatIndonesianDate(eventDate)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3 h-3 shrink-0" />
              Mulai {akadTime} · Tiba {eventTime} WIB
            </span>
            {Number(estimatedGuests) > 0 && (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Users className="w-3 h-3 shrink-0" />
                Estimasi {Number(estimatedGuests).toLocaleString('id-ID')} tamu
              </span>
            )}
            {estimatedDistanceKm !== undefined && (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Route className="w-3 h-3 shrink-0" />
                ± {formatDistanceKm(estimatedDistanceKm)}
              </span>
            )}
          </p>
          <p className={`truncate ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
            {eventLocation}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSubmitError('');
            setStep(1);
          }}
          className={`h-8 px-3 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 self-start sm:self-center transition-colors ${secondaryBtnCls}`}
        >
          <Pencil className="w-3 h-3" />
          <span>Ubah Data</span>
        </button>
      </div>

      {/* Selected Services Multi-Item Card */}
      <section className={subtleCardCls + ' space-y-3'}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-black/5">
          <div>
            <h4 className={sectionHeadingCls}>
              <Layers className={`w-3.5 h-3.5 ${isAdmin ? 'text-[#1677FF]' : 'text-stone-700'}`} />
              <span>Daftar Layanan Terpilih ({selectedServices.length})</span>
            </h4>
            <p className={`text-[11px] mt-0.5 ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
              Pilih satu atau beberapa paket layanan sekaligus dalam satu reservasi.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsServicePickerOpen(true)}
            className={`h-9 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors ${primaryBtnCls}`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Layanan</span>
          </button>
        </div>

        {selectedServices.length === 0 ? (
          <div className="py-8 px-4 text-center rounded-xl border border-dashed border-stone-300 bg-white space-y-2.5">
            <div
              className={`w-10 h-10 rounded-full mx-auto flex items-center justify-center ${
                isAdmin ? 'bg-[#E6F4FF] text-[#1677FF]' : 'bg-stone-100 text-stone-600'
              }`}
            >
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <p className={`font-semibold text-xs ${isAdmin ? 'text-[#262626]' : 'text-stone-800'}`}>
                Belum ada layanan yang dipilih
              </p>
              <p className={`text-[11px] mt-0.5 ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
                Klik tombol &ldquo;Tambah Layanan&rdquo; di kanan atas untuk membuka daftar paket.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            {selectedServices.map((item) => {
              const lineSubtotal = item.unitPrice * item.quantity;
              return (
                <div
                  key={item.lineId}
                  className={`p-3 rounded-xl border bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    isAdmin ? 'border-[#E6EBF1]' : 'border-stone-200'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded ${
                          isAdmin ? 'bg-[#F5F5F5] text-[#595959]' : 'bg-stone-100 text-stone-600'
                        }`}
                      >
                        {resolveDivisionLabel(item.division, activeServiceCategories)}
                      </span>
                      {item.isCustom && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FFFBE6] text-[#AD6800] border border-[#FFE58F]">
                          Kustom
                        </span>
                      )}
                    </div>
                    <p
                      className={`font-semibold text-xs truncate ${
                        isAdmin ? 'text-[#262626]' : 'text-stone-900'
                      }`}
                    >
                      {item.name}
                    </p>
                    <p className={`text-[11px] tabular-nums ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
                      {formatRupiah(item.unitPrice)} / item
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleUpdateServiceQty(item.lineId, item.quantity - 1)}
                        className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors ${
                          isAdmin
                            ? 'bg-[#FAFAFA] border-[#E6EBF1] text-[#595959] hover:border-[#1677FF] hover:text-[#1677FF]'
                            : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                        }`}
                        aria-label={`Kurangi ${item.name}`}
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={item.quantity}
                        onChange={(e) =>
                          handleUpdateServiceQty(
                            item.lineId,
                            Math.max(1, parseInt(e.target.value, 10) || 1)
                          )
                        }
                        className={`w-10 h-7 text-center text-xs font-semibold tabular-nums rounded-md border focus:outline-none ${
                          isAdmin
                            ? 'border-[#E6EBF1] text-[#262626] focus:border-[#1677FF]'
                            : 'border-stone-200 text-stone-900 focus:border-stone-400'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => handleUpdateServiceQty(item.lineId, item.quantity + 1)}
                        className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors ${
                          isAdmin
                            ? 'bg-[#FAFAFA] border-[#E6EBF1] text-[#595959] hover:border-[#1677FF] hover:text-[#1677FF]'
                            : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                        }`}
                        aria-label={`Tambah ${item.name}`}
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    <span
                      className={`font-bold text-xs tabular-nums min-w-[90px] text-right ${
                        isAdmin ? 'text-[#262626]' : 'text-stone-900'
                      }`}
                    >
                      {formatRupiah(lineSubtotal)}
                    </span>

                    <button
                      type="button"
                      onClick={() => handleRemoveService(item.lineId)}
                      className="w-7 h-7 rounded-md text-[#8C8C8C] hover:text-[#CF1322] hover:bg-[#FFF1F0] flex items-center justify-center transition-colors"
                      aria-label={`Hapus ${item.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Conditional Decor Details */}
      {hasDecorService && (
        <div className={subtleCardCls + ' space-y-3'}>
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-black/5">
            <h4 className={sectionHeadingCls}>
              <span>Rincian Teknis {decorCategoryObj?.name || 'Dekorasi'}</span>
            </h4>
            <span
              className={`text-xs font-semibold tabular-nums ${
                isAdmin ? 'text-[#1677FF]' : 'text-stone-900'
              }`}
            >
              {formatRupiah(decorPrice)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Jenis Acara *</label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  ...activeEventTypes.map((ev) => ({ id: ev.name, label: ev.name })),
                  { id: 'Lainnya', label: 'Lainnya' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDecorEventPreset(opt.id)}
                    className={`h-8 px-2.5 rounded-lg border text-[11px] font-medium transition-colors whitespace-nowrap ${
                      decorEventPreset === opt.id
                        ? isAdmin
                          ? 'bg-[#1677FF] text-white border-[#1677FF]'
                          : 'bg-stone-900 text-white border-stone-900'
                        : isAdmin
                        ? 'bg-white text-[#595959] border-[#E6EBF1] hover:border-[#91CAFF] hover:text-[#1677FF]'
                        : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {decorEventPreset === 'Lainnya' && (
                <input
                  type="text"
                  required
                  placeholder="Tuliskan jenis acara..."
                  value={decorCustomEventType}
                  onChange={(e) => setDecorCustomEventType(e.target.value)}
                  className={`${inputCls} mt-2`}
                />
              )}
            </div>

            <div>
              <label className={labelCls}>Lebar Area Dekorasi (Meter) *</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  required
                  min="1"
                  max="50"
                  step="0.5"
                  placeholder="6"
                  value={decorWidthMeters}
                  onChange={(e) => setDecorWidthMeters(e.target.value)}
                  className={`${inputCls} font-semibold tabular-nums`}
                />
                <span
                  className={`h-10 px-3 rounded-lg border flex items-center text-[11px] font-medium shrink-0 ${
                    isAdmin
                      ? 'bg-white border-[#E6EBF1] text-[#595959]'
                      : 'bg-white border-stone-200 text-stone-600'
                  }`}
                >
                  meter
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Optional Add-on Counter when non-decor service selected */}
      {hasNonDecorService && (
        <div
          className={`px-4 py-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            isAdmin ? 'bg-white border-[#E6EBF1]' : 'bg-white border-stone-200'
          }`}
        >
          <div className="min-w-0">
            <span className={`font-semibold block ${isAdmin ? 'text-[#262626]' : 'text-stone-800'}`}>
              <Sparkles
                className={`w-3.5 h-3.5 inline mr-1.5 -mt-0.5 ${
                  isAdmin ? 'text-[#1677FF]' : 'text-stone-700'
                }`}
              />
              Rias Tambahan (Keluarga / Bridesmaid)
            </span>
            <span className={`text-[11px] ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
              +{formatRupiah(EXTRA_MAKEUP_FEE_PER_PERSON)} per orang
              {additionalMakeupCount > 0 && (
                <strong
                  className={`ml-1.5 tabular-nums ${
                    isAdmin ? 'text-[#1677FF]' : 'text-stone-900'
                  }`}
                >
                  (+{formatRupiah(extraMakeupTotal)})
                </strong>
              )}
            </span>
          </div>
          <div className="inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setAdditionalMakeupCount((c) => Math.max(0, c - 1))}
              disabled={additionalMakeupCount <= 0}
              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors disabled:opacity-40 ${
                isAdmin
                  ? 'bg-[#FAFAFA] border-[#E6EBF1] text-[#595959] hover:border-[#1677FF] hover:text-[#1677FF]'
                  : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
              }`}
              aria-label="Kurangi jumlah tambahan"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <input
              type="number"
              min="0"
              max="30"
              value={additionalMakeupCount}
              onChange={(e) =>
                setAdditionalMakeupCount(Math.max(0, parseInt(e.target.value, 10) || 0))
              }
              className={`w-12 h-8 text-center font-semibold tabular-nums rounded-lg border text-xs focus:outline-none ${
                isAdmin
                  ? 'border-[#E6EBF1] text-[#262626] focus:border-[#1677FF]'
                  : 'border-stone-200 text-stone-900 focus:border-stone-400'
              }`}
            />
            <button
              type="button"
              onClick={() => setAdditionalMakeupCount((c) => Math.min(30, c + 1))}
              className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
                isAdmin
                  ? 'bg-[#FAFAFA] border-[#E6EBF1] text-[#595959] hover:border-[#1677FF] hover:text-[#1677FF]'
                  : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
              }`}
              aria-label="Tambah jumlah tambahan"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* In modal mode, render coupon & summary inline */}
      {!isPage && couponAndSummaryBlock}

      <div
        className={`p-3 rounded-xl border text-[11px] flex items-start gap-2 ${
          isAdmin
            ? 'bg-[#E6F4FF]/50 border-[#91CAFF] text-[#0958D9]'
            : 'bg-stone-50 border-stone-200/80 text-stone-600'
        }`}
      >
        <ShieldCheck
          className={`w-4 h-4 shrink-0 mt-0.5 ${isAdmin ? 'text-[#1677FF]' : 'text-stone-700'}`}
        />
        <span className="leading-relaxed">
          Dengan melanjutkan, ketentuan pembayaran DP {profile.dpPercentage}% berlaku untuk
          mengunci jadwal dan pelunasan sisa biaya maksimal H-3 sebelum acara.
        </span>
      </div>

      {submitError && (
        <div className="p-3 bg-[#FFF1F0] border border-[#FFA39E] rounded-xl text-[#CF1322] text-xs font-medium">
          {submitError}
        </div>
      )}
    </form>
  );

  // Step 3 Content: Confirmation / Receipt
  const step3Content = createdBooking && (
    <div className="space-y-4">
      <div className="text-center py-2">
        <div className="w-12 h-12 bg-[#F6FFED] border border-[#B7EB8F] text-[#52C41A] rounded-full flex items-center justify-center mx-auto mb-3">
          <CheckCircle className="w-6 h-6" />
        </div>
        <h4
          className={`text-lg font-semibold ${
            isAdmin ? 'font-sans text-[#262626]' : 'font-serif text-xl font-normal text-stone-900'
          }`}
        >
          {isPage ? 'Sales Order (SO) Berhasil Dibuat' : 'Pesanan Reservasi Berhasil Dicatat'}
        </h4>
        <div className="mt-2 inline-flex flex-wrap items-center justify-center gap-2 text-[11px]">
          <span
            className={`px-2.5 py-1 rounded-md font-mono font-semibold border ${
              isAdmin
                ? 'bg-[#E6F4FF] text-[#1677FF] border-[#91CAFF]'
                : 'bg-stone-100 text-stone-800 border-stone-200'
            }`}
          >
            SO: {createdBooking.soCode || createdBooking.bookingCode}
          </span>
          {createdBooking.clientCode && (
            <span
              className={`px-2.5 py-1 rounded-md font-mono font-medium border ${
                isAdmin
                  ? 'bg-[#FAFAFA] text-[#595959] border-[#E6EBF1]'
                  : 'bg-stone-50 text-stone-600 border-stone-200'
              }`}
            >
              Client: {createdBooking.clientCode}
            </span>
          )}
        </div>
      </div>

      <div
        className={`${subtleCardCls} divide-y ${
          isAdmin ? 'divide-[#F0F0F0]' : 'divide-stone-200/70'
        }`}
      >
        {createdCategoryLabel && (
          <div className="py-2 first:pt-0 flex justify-between gap-3">
            <span className={isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}>Kategori Layanan</span>
            <span className={`font-semibold text-right ${isAdmin ? 'text-[#262626]' : 'text-stone-900'}`}>
              {createdCategoryLabel}
            </span>
          </div>
        )}

        <div className="py-2.5 space-y-1.5">
          <span className={`block ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
            Rincian Layanan ({createdBooking.cartItems?.length || 1} item)
          </span>
          {createdBooking.cartItems && createdBooking.cartItems.length > 0 ? (
            <div className="space-y-1">
              {createdBooking.cartItems.map((ci, idx) => (
                <div key={`${ci.packageId}-${idx}`} className="flex justify-between gap-3 text-[11px]">
                  <span className={isAdmin ? 'text-[#262626] font-medium' : 'text-stone-800 font-medium'}>
                    {ci.name}{' '}
                    <span className={isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}>
                      (x{ci.quantity})
                    </span>
                  </span>
                  <span className="tabular-nums font-medium shrink-0">
                    {formatRupiah(ci.subtotal)}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <span className={`font-semibold ${isAdmin ? 'text-[#262626]' : 'text-stone-900'}`}>
              {createdBooking.serviceName}
            </span>
          )}
        </div>

        {createdBooking.decorEventType && (
          <div className="py-2 flex justify-between gap-3">
            <span className={isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}>Detail Dekorasi</span>
            <span className="font-medium text-right">
              {createdBooking.decorEventType}
              {createdBooking.decorWidthMeters ? ` · ${createdBooking.decorWidthMeters} meter` : ''}
            </span>
          </div>
        )}
        <div className="py-2 flex justify-between gap-3">
          <span className={isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}>Nama Pemesan</span>
          <span className={`font-medium text-right ${isAdmin ? 'text-[#262626]' : 'text-stone-900'}`}>
            {createdBooking.clientName}
            {createdBooking.partnerName ? ` & ${createdBooking.partnerName}` : ''}
          </span>
        </div>
        <div className="py-2 flex justify-between gap-3">
          <span className={isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}>Tanggal &amp; Jam</span>
          <span className="text-right">
            {formatIndonesianDate(createdBooking.eventDate)}
            <span className={`block text-[11px] ${isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}`}>
              Mulai {createdBooking.akadTime || '-'} WIB · Tim tiba {createdBooking.eventTime} WIB
            </span>
          </span>
        </div>
        {(createdBooking.estimatedGuests || 0) > 0 && (
          <div className="py-2 flex justify-between gap-3">
            <span className={isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}>Estimasi Tamu</span>
            <span className="font-medium tabular-nums">
              {(createdBooking.estimatedGuests || 0).toLocaleString('id-ID')} orang
            </span>
          </div>
        )}
        {(createdBooking.additionalMakeupCount || 0) > 0 && (
          <div className="py-2 flex justify-between gap-3">
            <span className={isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}>Rias Tambahan</span>
            <span className="font-medium">{createdBooking.additionalMakeupCount} orang</span>
          </div>
        )}
        <div className="py-2 flex justify-between gap-3">
          <span className={isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}>Lokasi Acara</span>
          <span className="text-right max-w-xs">{createdBooking.eventLocation}</span>
        </div>
        {createdBooking.estimatedDistanceKm !== undefined && (
          <div className="py-2 flex justify-between gap-3">
            <span className={isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'}>Estimasi Jarak</span>
            <span className="font-medium tabular-nums">
              ± {formatDistanceKm(createdBooking.estimatedDistanceKm)}
              {profile.city ? ` dari ${profile.city}` : ''}
            </span>
          </div>
        )}
        {(createdBooking.discount || 0) > 0 && (
          <div className="py-2 flex justify-between gap-3 text-[#389E0D]">
            <span>Potongan Diskon</span>
            <span className="font-semibold tabular-nums">
              -{formatRupiah(createdBooking.discount || 0)}
            </span>
          </div>
        )}
        <div className="pt-3 pb-0 flex justify-between items-center gap-3">
          <span className={`font-semibold ${isAdmin ? 'text-[#262626]' : 'text-stone-900'}`}>
            Total Biaya Reservasi
          </span>
          <span
            className={`financial-amount text-base font-bold tabular-nums ${
              isAdmin ? 'text-[#1677FF]' : 'text-stone-900'
            }`}
          >
            {formatRupiah(createdBooking.totalPrice)}
          </span>
        </div>
      </div>

      {fonnteStatusMessage && (
        <div className="p-3 bg-[#F6FFED] border border-[#B7EB8F] rounded-xl text-[#389E0D] text-[11px] leading-relaxed">
          {fonnteStatusMessage}
        </div>
      )}

      <a
        href={createDirectWhatsAppUrl(
          isAdmin ? createdBooking.clientPhone : profile.whatsappNumber,
          generateBookingConfirmationMessage(createdBooking, profile)
        )}
        target="_blank"
        rel="noopener noreferrer"
        className="w-full h-11 px-4 bg-[#16A34A] hover:bg-[#15803D] text-white rounded-lg font-semibold text-xs text-center flex items-center justify-center gap-2 shadow-xs transition-colors"
      >
        <MessageCircle className="w-4 h-4" />
        <span>
          {isAdmin
            ? 'Kirim Rincian SO ke WhatsApp Client'
            : 'Kirim Rincian ke WhatsApp Studio'}
        </span>
      </a>
    </div>
  );

  // Stepper component
  const stepperBar = (
    <div className="flex items-center justify-between gap-2">
      {stepsMeta.map((item, idx) => {
        const isCompleted = step > item.num;
        const isCurrent = step === item.num;
        return (
          <React.Fragment key={item.num}>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-semibold transition-colors ${
                  isCompleted
                    ? 'bg-[#52C41A] text-white'
                    : isCurrent
                    ? isAdmin
                      ? 'bg-[#1677FF] text-white'
                      : 'bg-stone-900 text-white'
                    : isAdmin
                    ? 'bg-[#F0F0F0] text-[#8C8C8C]'
                    : 'bg-stone-200 text-stone-500'
                }`}
              >
                {isCompleted ? <Check className="w-3.5 h-3.5" /> : item.num}
              </span>
              <span
                className={`text-[11px] font-medium whitespace-nowrap hidden sm:inline ${
                  isCurrent
                    ? isAdmin
                      ? 'text-[#262626] font-semibold'
                      : 'text-stone-900 font-semibold'
                    : isCompleted
                    ? 'text-[#389E0D]'
                    : isAdmin
                    ? 'text-[#8C8C8C]'
                    : 'text-stone-400'
                }`}
              >
                {item.label}
              </span>
            </div>
            {idx < stepsMeta.length - 1 && (
              <div
                className={`flex-1 h-px ${
                  step > item.num
                    ? 'bg-[#52C41A]'
                    : isAdmin
                    ? 'bg-[#E6EBF1]'
                    : 'bg-stone-200'
                }`}
              />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );

  // Full Page Layout (for Admin Create SO page)
  if (isPage) {
    return (
      <div className="space-y-4 text-xs">
        {/* Page Header Card */}
        <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-[0_1px_3px_rgba(0,0,0,0.03)] px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-base font-semibold text-[#262626] tracking-tight truncate">
              {pageTitle || 'Buat Sales Order (SO) Baru'}
            </h2>
            <p className="text-[11px] text-[#8C8C8C]">
              {pageSubtitle ||
                'Isi data pemesan & jadwal acara terlebih dahulu, lalu tambahkan satu atau beberapa layanan.'}
            </p>
          </div>
          {onBackToList && (
            <button
              type="button"
              onClick={onBackToList}
              className={`h-9 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0 transition-colors ${secondaryBtnCls}`}
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{backToListLabel}</span>
            </button>
          )}
        </div>

        {/* Stepper Card */}
        <div className="bg-white rounded-xl border border-[#E6EBF1] px-5 py-3.5">
          {stepperBar}
        </div>

        {/* Main Body */}
        {step === 3 ? (
          <div className="bg-white rounded-xl border border-[#E6EBF1] p-5 sm:p-6 max-w-2xl mx-auto space-y-5">
            {step3Content}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-2.5 pt-3 border-t border-[#F0F0F0]">
              <button
                type="button"
                onClick={resetFormState}
                className={`w-full sm:w-auto h-10 px-4 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${secondaryBtnCls}`}
              >
                <Plus className="w-4 h-4" />
                <span>Buat SO Baru Lagi</span>
              </button>
              {onBackToList && (
                <button
                  type="button"
                  onClick={onBackToList}
                  className={`w-full sm:w-auto h-10 px-5 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${primaryBtnCls}`}
                >
                  <span>Lihat Daftar SO</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Left Main Form Column */}
            <div className="lg:col-span-8 bg-white rounded-xl border border-[#E6EBF1] p-5 sm:p-6 space-y-5">
              {step === 1 ? step1FormContent : step2FormContent}

              <div className="pt-4 border-t border-[#F0F0F0] flex items-center justify-between gap-2">
                {step === 1 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onBackToList?.()}
                      className={`h-10 px-4 rounded-lg text-xs font-medium transition-colors ${secondaryBtnCls}`}
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      form={formIdStep1}
                      disabled={isDateBlocked || isDateFullyBooked}
                      className={`h-10 px-5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${primaryBtnCls}`}
                    >
                      <span>Lanjut ke Pilih Layanan</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setSubmitError('');
                        setStep(1);
                      }}
                      className={`h-10 px-4 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${secondaryBtnCls}`}
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Kembali ke Data</span>
                    </button>
                    <button
                      type="submit"
                      form={formIdStep2}
                      disabled={isSubmitting || selectedServices.length === 0}
                      className={`h-10 px-5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${primaryBtnCls}`}
                    >
                      <span>{isSubmitting ? 'Menyimpan...' : 'Simpan & Buat SO'}</span>
                      {!isSubmitting && <ArrowRight className="w-4 h-4" />}
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Right Sticky Summary Column */}
            <aside className="lg:col-span-4 lg:sticky lg:top-4 space-y-4">
              <div className="bg-white rounded-xl border border-[#E6EBF1] p-4 space-y-3">
                <h4 className="text-[11px] font-semibold uppercase tracking-wider text-[#262626]">
                  Ringkasan Sales Order
                </h4>

                <div className="space-y-2 text-[11px] pb-3 border-b border-[#F0F0F0]">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8C8C8C]">Pemesan</span>
                    <span className="font-medium text-[#262626] text-right truncate max-w-[180px]">
                      {clientName.trim() || '-'}
                      {partnerName.trim() ? ` & ${partnerName.trim()}` : ''}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8C8C8C]">WhatsApp</span>
                    <span className="font-medium text-[#262626] tabular-nums">
                      {clientPhone.trim() || '-'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8C8C8C]">Tanggal</span>
                    <span className="font-medium text-[#262626] text-right">
                      {eventDate ? formatIndonesianDate(eventDate) : '-'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8C8C8C]">Jam</span>
                    <span className="font-medium text-[#262626] tabular-nums">
                      {akadTime} / {eventTime} WIB
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8C8C8C]">Estimasi Tamu</span>
                    <span className="font-medium text-[#262626] tabular-nums">
                      {Number(estimatedGuests) > 0
                        ? `${Number(estimatedGuests).toLocaleString('id-ID')} orang`
                        : '-'}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#8C8C8C]">Estimasi Jarak</span>
                    <span className="font-medium text-[#0958D9] tabular-nums">
                      {estimatedDistanceKm !== undefined
                        ? `± ${formatDistanceKm(estimatedDistanceKm)}`
                        : '-'}
                    </span>
                  </div>
                </div>

                {/* Selected services quick preview */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#595959]">
                      Layanan ({selectedServices.length})
                    </span>
                  </div>
                  {selectedServices.length === 0 ? (
                    <p className="text-[11px] text-[#8C8C8C] italic">
                      Belum ada layanan dipilih.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {selectedServices.map((item) => (
                        <li
                          key={item.lineId}
                          className="flex items-start justify-between gap-2 text-[11px]"
                        >
                          <span className="text-[#262626] leading-snug">
                            {item.name}{' '}
                            <span className="text-[#8C8C8C]">x{item.quantity}</span>
                          </span>
                          <span className="font-medium tabular-nums shrink-0">
                            {formatRupiah(item.unitPrice * item.quantity)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {couponAndSummaryBlock}
              </div>
            </aside>
          </div>
        )}

        <ServicePickerPopup
          isOpen={isServicePickerOpen}
          onClose={() => setIsServicePickerOpen(false)}
          packages={packages}
          activeCategories={activeServiceCategories}
          selectedItems={selectedServices}
          onAddPackage={handleAddPackage}
          onUpdateQuantity={handleUpdateServiceQty}
          onAddCustomService={handleAddCustomService}
          isAdmin={isAdmin}
        />
      </div>
    );
  }

  // Modal Layout
  if (!isActive) return null;

  return (
    <>
      <div
        className={`fixed inset-0 z-50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto ${
          isAdmin ? 'bg-slate-900/50' : 'bg-stone-950/70'
        }`}
      >
        <div
          className={`relative bg-white max-w-2xl w-full shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col text-xs ${
            isAdmin ? 'rounded-xl border border-[#E6EBF1]' : 'rounded-2xl border border-stone-200'
          }`}
        >
          {/* Header */}
          <div
            className={`flex items-center justify-between shrink-0 gap-3 px-6 py-4 bg-white border-b ${
              isAdmin ? 'border-[#F0F0F0]' : 'border-stone-100'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  isAdmin ? 'bg-[#E6F4FF] text-[#1677FF]' : 'bg-stone-900 text-amber-200'
                }`}
              >
                <Calendar className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3
                  className={`truncate ${
                    isAdmin
                      ? 'font-sans text-base font-semibold tracking-tight text-[#262626] leading-snug'
                      : 'font-serif text-lg sm:text-xl text-stone-900 font-normal leading-snug'
                  }`}
                >
                  {step === 1
                    ? 'Data Pemesan & Jadwal'
                    : step === 2
                    ? 'Pilih Layanan & Konfirmasi'
                    : 'Reservasi Berhasil Dicatat'}
                </h3>
                <p
                  className={`text-[11px] truncate ${
                    isAdmin ? 'text-[#8C8C8C]' : 'text-stone-500'
                  }`}
                >
                  {step === 1
                    ? 'Isi data pemesan dan jadwal pelaksanaan acara terlebih dahulu.'
                    : step === 2
                    ? 'Tambahkan satu atau beberapa layanan lalu periksa total biaya.'
                    : 'Rincian pesanan siap dikirimkan ke WhatsApp.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCloseModal}
              className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors shrink-0 ${
                isAdmin
                  ? 'text-[#8C8C8C] hover:text-[#262626] hover:bg-[#F5F5F5]'
                  : 'text-stone-400 hover:text-stone-700 hover:bg-stone-100'
              }`}
              aria-label="Tutup Formulir"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 3-Step Progress Stepper */}
          <div
            className={`px-6 py-3 shrink-0 border-b ${
              isAdmin ? 'bg-[#FAFAFA] border-[#F0F0F0]' : 'bg-[#FAF8F5] border-stone-100'
            }`}
          >
            {stepperBar}
          </div>

          {/* Scrollable Body */}
          <div className="overflow-y-auto flex-1 p-6">
            {step === 1 && step1FormContent}
            {step === 2 && step2FormContent}
            {step === 3 && step3Content}
          </div>

          {/* Sticky Footer */}
          <div
            className={`px-6 py-3.5 border-t shrink-0 flex items-center justify-between gap-2 ${
              isAdmin ? 'bg-[#FAFAFA] border-[#F0F0F0]' : 'bg-[#FAF8F5] border-stone-100'
            }`}
          >
            {step === 1 && (
              <>
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className={`h-10 px-4 rounded-lg text-xs font-medium transition-colors ${secondaryBtnCls}`}
                >
                  Batal
                </button>
                <button
                  type="submit"
                  form={formIdStep1}
                  disabled={isDateBlocked || isDateFullyBooked}
                  className={`h-10 px-5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${primaryBtnCls}`}
                >
                  <span>Lanjut ke Pilih Layanan</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </>
            )}

            {step === 2 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitError('');
                    setStep(1);
                  }}
                  className={`h-10 px-4 rounded-lg text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${secondaryBtnCls}`}
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Kembali ke Data</span>
                </button>
                <button
                  type="submit"
                  form={formIdStep2}
                  disabled={isSubmitting || selectedServices.length === 0}
                  className={`h-10 px-5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${primaryBtnCls}`}
                >
                  <span>{isSubmitting ? 'Menyimpan...' : 'Simpan & Konfirmasi Reservasi'}</span>
                  {!isSubmitting && <ArrowRight className="w-4 h-4" />}
                </button>
              </>
            )}

            {step === 3 && (
              <button
                type="button"
                onClick={handleCloseModal}
                className={`w-full h-10 rounded-lg text-xs font-medium transition-colors ${secondaryBtnCls}`}
              >
                Tutup Jendela Ini
              </button>
            )}
          </div>
        </div>
      </div>

      <ServicePickerPopup
        isOpen={isServicePickerOpen}
        onClose={() => setIsServicePickerOpen(false)}
        packages={packages}
        activeCategories={activeServiceCategories}
        selectedItems={selectedServices}
        onAddPackage={handleAddPackage}
        onUpdateQuantity={handleUpdateServiceQty}
        onAddCustomService={handleAddCustomService}
        isAdmin={isAdmin}
      />
    </>
  );
};

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  packages: ServicePackage[];
  profile: MUAProfile;
  schedule: ScheduleBlock[];
  settings: IntegrationSettings;
  preSelectedPackage?: ServicePackage | null;
  preSelectedDate?: string;
  existingBookings?: Booking[];
  bookedSlots?: BookedSlotSummary[] | null;
  promotions?: Promotion[];
  serviceCategories?: ServiceCategoryItem[];
  eventTypes?: EventTypeItem[];
  onBookingCreated: (booking: Booking) => void | boolean | Promise<boolean>;
  variant?: 'public' | 'admin';
}

export const BookingModal: React.FC<BookingModalProps> = ({ isOpen, ...props }) => {
  return <ReservationFlow mode="modal" isActive={isOpen} {...props} />;
};
