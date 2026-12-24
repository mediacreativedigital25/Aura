import React, { useState, useMemo, useEffect } from 'react';
import {
  Booking,
  CartItem,
  EventTypeItem,
  HomepageConfig,
  MUAProfile,
  PackageAddon,
  ScheduleBlock,
  ServiceCategoryItem,
  ServicePackage,
} from '../types/mua';
import {
  INITIAL_HOMEPAGE_CONFIG,
  INITIAL_SERVICE_CATEGORIES,
  INITIAL_EVENT_TYPES,
} from '../data/initialData';
import { formatRupiah } from '../lib/fonnte';
import { getAddonsForPackage, getPackageDivision } from '../lib/bookingCategories';
import { BookedSlotSummary } from '../lib/store';
import { resolveSectionStyles } from '../lib/homepageStyles';
import { ResponsiveFilterTabs } from './common/ResponsiveFilterTabs';
import {
  Check,
  Clock,
  MessageCircle,
  SlidersHorizontal,
  Calendar,
  X,
  CheckCircle2,
  AlertCircle,
  Sparkles,
} from 'lucide-react';

interface PricingSectionProps {
  packages: ServicePackage[];
  profile: MUAProfile;
  config?: HomepageConfig['pricing'];
  serviceCategories?: ServiceCategoryItem[];
  eventTypes?: EventTypeItem[];
  addons?: PackageAddon[];
  cartItems?: CartItem[];
  schedule?: ScheduleBlock[];
  bookings?: Booking[];
  bookedSlots?: BookedSlotSummary[] | null;
  selectedEventDate?: string;
  onSelectEventDate?: (date: string) => void;
  externalDivision?: string;
  externalCategory?: string;
  onAddToCart: (pkg: ServicePackage, addons?: PackageAddon[]) => void;
}

export const PricingSection: React.FC<PricingSectionProps> = ({
  packages,
  profile,
  config = INITIAL_HOMEPAGE_CONFIG.pricing,
  serviceCategories = INITIAL_SERVICE_CATEGORIES,
  eventTypes = INITIAL_EVENT_TYPES,
  addons,
  cartItems = [],
  schedule = [],
  bookings = [],
  bookedSlots = null,
  selectedEventDate = '',
  onSelectEventDate,
  externalDivision,
  externalCategory,
  onAddToCart,
}) => {
  const [activeDivision, setActiveDivision] = useState<string>('all');
  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [localDateFilter, setLocalDateFilter] = useState<string>(selectedEventDate);
  const [detailPkg, setDetailPkg] = useState<ServicePackage | null>(null);
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);

  useEffect(() => {
    setLocalDateFilter(selectedEventDate);
  }, [selectedEventDate]);

  useEffect(() => {
    if (externalDivision) {
      setActiveDivision(externalDivision);
    }
  }, [externalDivision]);

  useEffect(() => {
    if (externalCategory) {
      setActiveCategory(externalCategory);
    }
  }, [externalCategory]);

  useEffect(() => {
    if (!detailPkg) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDetailPkg(null);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [detailPkg]);

  const activeCategories = useMemo(
    () => serviceCategories.filter((c) => c.isActive),
    [serviceCategories]
  );
  const activeEventTypes = useMemo(
    () => eventTypes.filter((e) => e.isActive),
    [eventTypes]
  );

  const todayStr = new Date().toISOString().split('T')[0];

  const dateAvailability = useMemo(() => {
    if (!localDateFilter) return null;
    const blocked = schedule.find(
      (s) => s.date === localDateFilter && s.isFullDayBlocked
    );
    if (blocked) {
      return {
        available: false,
        text: `Tanggal penuh / libur (${blocked.reason})`,
      };
    }
    const slots = Array.isArray(bookedSlots)
      ? bookedSlots.filter(
          (b) => b.eventDate === localDateFilter && b.status !== 'cancelled'
        )
      : bookings.filter(
          (b) => b.eventDate === localDateFilter && b.status !== 'cancelled'
        );
    if (slots.length >= 2) {
      return {
        available: false,
        text: 'Slot tanggal ini sudah penuh (2/2 sesi terisi)',
      };
    }
    if (slots.length === 1) {
      return {
        available: true,
        text: 'Tersedia · sisa 1 slot lagi',
      };
    }
    return {
      available: true,
      text: 'Tersedia · slot masih kosong',
    };
  }, [localDateFilter, schedule, bookings, bookedSlots]);

  const getDivisionShortLabel = (divisionId: string) => {
    if (divisionId === 'decor') return 'Dekorasi';
    if (divisionId === 'makeup') return 'MUA';
    const found = serviceCategories.find((c) => c.id === divisionId);
    if (found) return found.name;
    return divisionId;
  };

  const getEventLabel = (eventId: string) => {
    const found = eventTypes.find((e) => e.id === eventId);
    if (found) return found.name;
    if (eventId === 'wedding') return 'Wedding';
    if (eventId === 'engagement') return 'Lamaran';
    if (eventId === 'graduation') return 'Wisuda';
    if (eventId === 'photoshoot') return 'Foto';
    if (eventId === 'event') return 'Acara';
    return eventId;
  };

  const filteredPackages = packages.filter((p) => {
    const pkgDiv = p.serviceDivision || getPackageDivision(p);
    const matchDivision = activeDivision === 'all' || pkgDiv === activeDivision;
    const matchCategory = activeCategory === 'all' || p.category === activeCategory;
    return matchDivision && matchCategory;
  });

  const handleOpenDetailModal = (pkg: ServicePackage) => {
    setDetailPkg(pkg);
    setSelectedAddonIds([]);
  };

  const detailAddons = useMemo(
    () => (detailPkg ? getAddonsForPackage(detailPkg, addons) : []),
    [detailPkg, addons]
  );

  const selectedAddons = useMemo(
    () => detailAddons.filter((a) => selectedAddonIds.includes(a.id)),
    [detailAddons, selectedAddonIds]
  );

  const detailAddonsTotal = useMemo(
    () => selectedAddons.reduce((sum, a) => sum + a.price, 0),
    [selectedAddons]
  );

  const detailEstimatedTotal = detailPkg ? detailPkg.price + detailAddonsTotal : 0;

  const handleToggleAddon = (addonId: string) => {
    setSelectedAddonIds((prev) =>
      prev.includes(addonId) ? prev.filter((id) => id !== addonId) : [...prev, addonId]
    );
  };

  const handleDateChange = (val: string) => {
    setLocalDateFilter(val);
    onSelectEventDate?.(val);
  };

  const styles = resolveSectionStyles('pricing', config.style);

  return (
    <section
      id="paket-harga"
      style={styles.sectionStyle}
      className={`${styles.paddingClass} bg-stone-100/60 border-y border-stone-200/70`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className={`${styles.textAlignClass} max-w-3xl ${styles.blockAlignClass} mb-7 sm:mb-10`}>
          {config.kicker && (
            <div
              style={styles.kickerStyle}
              className={`flex items-center ${styles.flexJustifyClass} gap-2 text-[11px] sm:text-xs uppercase tracking-widest text-stone-500 font-medium mb-2 sm:mb-3`}
            >
              <span>{config.kicker}</span>
            </div>
          )}
          <h2
            style={styles.headingStyle}
            className={`${styles.headingSizeClass} text-stone-900 tracking-tight [text-wrap:balance]`}
          >
            {config.title}
          </h2>
          <p
            style={styles.bodyStyle}
            className={`mt-2.5 sm:mt-3 ${styles.bodySizeClass} text-stone-600 max-w-2xl ${styles.blockAlignClass}`}
          >
            {config.subtitle}
          </p>
        </div>

        {/* Compact Catalog Top Filter Bar: Tanggal Acara & Kategori (Semua / MUA / Dekorasi) */}
        <div className="mb-6 sm:mb-8 bg-white rounded-2xl border border-stone-200/90 p-3.5 sm:p-4 shadow-2xs space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            {/* Tanggal Acara Filter */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 min-w-0 w-full lg:w-auto">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-800 shrink-0">
                <Calendar className="w-3.5 h-3.5 text-stone-600" />
                <span>Tanggal Acara</span>
              </div>
              <div className="flex items-center gap-2 w-full sm:max-w-xs min-w-0">
                <div className="relative flex-1 min-w-0">
                  <input
                    type="date"
                    min={todayStr}
                    value={localDateFilter}
                    onChange={(e) => handleDateChange(e.target.value)}
                    aria-label="Filter Tanggal Acara"
                    className={`w-full min-w-0 max-w-full block h-9 px-3 text-[16px] sm:text-xs bg-[#FAF8F5] border border-stone-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-stone-400 text-left ${
                      localDateFilter
                        ? 'text-stone-900'
                        : 'text-transparent sm:text-stone-600 max-sm:[&::-webkit-calendar-picker-indicator]:opacity-0'
                    }`}
                  />
                  {!localDateFilter && (
                    <span
                      aria-hidden="true"
                      className="sm:hidden pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-stone-400"
                    >
                      Pilih tanggal acara
                    </span>
                  )}
                  {!localDateFilter && (
                    <Calendar
                      aria-hidden="true"
                      className="sm:hidden pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-stone-400"
                    />
                  )}
                </div>
                {localDateFilter && (
                  <button
                    type="button"
                    onClick={() => handleDateChange('')}
                    className="h-9 px-2.5 text-xs text-stone-500 hover:text-stone-900 hover:bg-stone-100 rounded-lg transition-colors whitespace-nowrap"
                  >
                    Reset
                  </button>
                )}
              </div>
              {dateAvailability && (
                <div
                  className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${
                    dateAvailability.available ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {dateAvailability.available ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{dateAvailability.text}</span>
                </div>
              )}
            </div>

            {/* Kategori Segmented Bar: Semua / MUA / Dekorasi */}
            <div className="min-w-0 w-full lg:w-auto">
              <ResponsiveFilterTabs
                ariaLabel="Filter Kategori Paket"
                variant="primary"
                surface="card"
                align="center"
                activeId={activeDivision}
                onChange={setActiveDivision}
                activeStyle={
                  config.style?.buttonBgColor || config.style?.buttonTextColor
                    ? {
                        backgroundColor: config.style?.buttonBgColor,
                        color: config.style?.buttonTextColor,
                      }
                    : undefined
                }
                options={[
                  { id: 'all', label: 'Semua' },
                  ...activeCategories.map((c) => ({
                    id: c.id,
                    label: getDivisionShortLabel(c.id),
                  })),
                ]}
              />
            </div>
          </div>

          {/* Sub-Filter Jenis Acara */}
          <div className="pt-2.5 border-t border-stone-100 min-w-0">
            <ResponsiveFilterTabs
              ariaLabel="Filter Jenis Acara"
              variant="secondary"
              surface="card"
              align="center"
              activeId={activeCategory}
              onChange={setActiveCategory}
              options={[
                { id: 'all', label: 'Semua Acara' },
                ...activeEventTypes.map((ev) => ({ id: ev.id, label: ev.name })),
              ]}
            />
          </div>
        </div>

        {/* Packages Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
          {filteredPackages.map((pkg) => {
            const isPopular = pkg.isPopular;
            const division = pkg.serviceDivision || getPackageDivision(pkg);

            return (
              <div
                key={pkg.id}
                className={`group relative flex flex-col justify-between bg-white rounded-xl sm:rounded-2xl border overflow-hidden transition-all duration-300 hover:shadow-md ${
                  isPopular
                    ? 'border-stone-900 shadow-md ring-1 ring-stone-900/15'
                    : 'border-stone-200/90 hover:border-stone-300'
                }`}
              >
                {pkg.image && (
                  <div
                    onClick={() => handleOpenDetailModal(pkg)}
                    className="aspect-4/3 sm:aspect-16/10 bg-stone-100 overflow-hidden border-b border-stone-100 cursor-pointer"
                  >
                    <img
                      src={pkg.image}
                      alt={pkg.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      loading="lazy"
                    />
                  </div>
                )}

                <div className="p-2.5 sm:p-5 flex-1 flex flex-col justify-between">
                  <div>
                    {/* Clean unboxed metadata */}
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] sm:text-xs text-stone-500 mb-1.5">
                      <span className="uppercase tracking-wider font-semibold text-stone-800">
                        {getDivisionShortLabel(division)}
                      </span>
                      <span aria-hidden="true" className="text-stone-300">·</span>
                      <span className="uppercase tracking-wider font-medium text-stone-600 truncate">
                        {getEventLabel(pkg.category)}
                      </span>
                      {isPopular && (
                        <>
                          <span aria-hidden="true" className="text-stone-300 hidden sm:inline">·</span>
                          <span className="text-[10px] font-semibold text-amber-800 uppercase tracking-wider">
                            Favorit
                          </span>
                        </>
                      )}
                    </div>

                    {/* Title */}
                    <h3
                      onClick={() => handleOpenDetailModal(pkg)}
                      style={{
                        fontFamily: styles.headingStyle.fontFamily,
                      }}
                      className="text-sm sm:text-xl font-normal text-stone-900 leading-snug line-clamp-2 cursor-pointer hover:text-stone-700 transition-colors"
                    >
                      {pkg.name}
                    </h3>

                    {/* Description */}
                    <p className="mt-1 text-[11px] sm:text-xs text-stone-600 leading-relaxed line-clamp-1 sm:line-clamp-2">
                      {pkg.description}
                    </p>

                    {/* Price Block */}
                    <div className="mt-3 sm:mt-4 pb-3 sm:pb-4 border-b border-stone-100">
                      <div className="flex items-baseline gap-1">
                        <span className="financial-amount text-base sm:text-2xl font-semibold text-stone-900">
                          {formatRupiah(pkg.price)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] sm:text-xs text-stone-500">
                        {pkg.durationHours > 0 && (
                          <>
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3 shrink-0" />
                              <span>{pkg.durationHours} jam</span>
                            </span>
                            <span aria-hidden="true">·</span>
                          </>
                        )}
                        <span>
                          DP{' '}
                          {formatRupiah(
                            pkg.downPaymentMin > 0
                              ? pkg.downPaymentMin
                              : Math.round((pkg.price * (profile.dpPercentage || 30)) / 100)
                          )}
                        </span>
                      </div>
                    </div>

                    {/* Inclusions List (Desktop) */}
                    <div className="mt-3 space-y-1.5 hidden sm:block">
                      <p className="text-[11px] font-semibold text-stone-800 uppercase tracking-wider">
                        Fasilitas Termasuk:
                      </p>
                      <ul className="space-y-1.5 text-xs text-stone-600">
                        {pkg.inclusions.slice(0, 3).map((inc, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            <span className="leading-snug line-clamp-1">{inc}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                {/* Card Action Footer: Single Clean Action ("Detail & Add-on") */}
                <div className="p-2.5 sm:p-5 pt-0 bg-white rounded-b-xl sm:rounded-b-2xl">
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenDetailModal(pkg)}
                      style={styles.buttonStyle}
                      className={`w-full h-9 px-3 rounded-lg bg-stone-900 text-white hover:bg-stone-800 active:bg-stone-950 transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap shadow-xs ${styles.buttonTextClass}`}
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
                      <span>Detail &amp; Add-on</span>
                    </button>

                    <a
                      href={`https://wa.me/${profile.whatsappNumber}?text=${encodeURIComponent(
                        `Halo ${profile.atelierName}, saya ingin konsultasi paket "${pkg.name}" (${formatRupiah(pkg.price)})${
                          localDateFilter ? ` untuk tanggal ${localDateFilter}` : ''
                        }.`
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="py-1 text-center text-[10px] sm:text-xs text-stone-600 hover:text-stone-900 font-medium transition-colors flex items-center justify-center gap-1 truncate"
                    >
                      <MessageCircle className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span className="truncate">Tanya WhatsApp</span>
                    </a>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {filteredPackages.length === 0 && (
          <div className="text-center py-12 text-xs sm:text-sm text-stone-500 bg-white rounded-2xl border border-stone-200/80 mt-4">
            Belum ada paket pada kombinasi kategori dan acara ini.
          </div>
        )}

        {/* Note below packages */}
        <div className="mt-10 sm:mt-12 text-center text-xs text-stone-500 max-w-xl mx-auto leading-relaxed">
          <p>
            *{config.footnoteText}{' '}
            <a
              href={`https://wa.me/${profile.whatsappNumber}?text=${encodeURIComponent(
                `Halo ${profile.atelierName}, saya butuh penawaran kustom untuk acara di luar kota / rombongan keluarga.`
              )}`}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-stone-800 underline hover:no-underline"
            >
              Hubungi tim kami via WhatsApp langsung
            </a>
          </p>
        </div>
      </div>

      {/* ============================================================
          MODAL DETAIL PAKET & PILIHAN ADD-ON
         ============================================================ */}
      {detailPkg && (
        <div
          className="fixed inset-0 z-50 bg-stone-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setDetailPkg(null)}
          role="dialog"
          aria-modal="true"
          aria-label={`Detail paket ${detailPkg.name}`}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative bg-[#FAF8F5] rounded-t-3xl sm:rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-stone-200 animate-in fade-in zoom-in-95 duration-200"
          >
            {/* Header Image + Close */}
            <div className="relative bg-white border-b border-stone-200 shrink-0">
              <button
                type="button"
                onClick={() => setDetailPkg(null)}
                className="absolute top-3 right-3 z-10 h-9 w-9 flex items-center justify-center rounded-full bg-stone-900/75 hover:bg-stone-900 text-white transition-colors"
                aria-label="Tutup detail paket"
              >
                <X className="w-4 h-4" />
              </button>

              {detailPkg.image && (
                <div className="aspect-16/9 w-full max-h-56 bg-stone-100 overflow-hidden">
                  <img
                    src={detailPkg.image}
                    alt={detailPkg.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="p-4 sm:p-6">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-stone-500 mb-1">
                  <span className="uppercase tracking-wider font-semibold text-stone-800">
                    {getDivisionShortLabel(detailPkg.serviceDivision || getPackageDivision(detailPkg))}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{getEventLabel(detailPkg.category)}</span>
                  {detailPkg.durationHours > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{detailPkg.durationHours} jam layanan</span>
                    </>
                  )}
                </div>
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2">
                  <h3
                    style={{ fontFamily: styles.headingStyle.fontFamily }}
                    className="text-xl sm:text-2xl text-stone-900 font-bold"
                  >
                    {detailPkg.name}
                  </h3>
                  <span className="financial-amount text-lg sm:text-2xl font-semibold text-stone-900 shrink-0">
                    {formatRupiah(detailPkg.price)}
                  </span>
                </div>
              </div>
            </div>

            {/* Scrollable Body: Description, Inclusions, Checkbox Add-ons */}
            <div className="overflow-y-auto flex-1 p-4 sm:p-6 space-y-5">
              <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                {detailPkg.description}
              </p>

              {/* Included Features */}
              <div className="bg-white rounded-xl border border-stone-200/80 p-4 space-y-2.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-800">
                  Fasilitas Sudah Termasuk
                </h4>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-stone-700">
                  {detailPkg.inclusions.map((inc, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span className="leading-snug">{inc}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Checkbox Add-ons */}
              {detailAddons.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-stone-800">
                      Opsi Add-on Tambahan (Opsional)
                    </h4>
                    <span className="text-[11px] text-stone-500">
                      {selectedAddons.length} dipilih
                    </span>
                  </div>

                  <div className="space-y-2">
                    {detailAddons.map((addon) => {
                      const isChecked = selectedAddonIds.includes(addon.id);
                      return (
                        <label
                          key={addon.id}
                          className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-all ${
                            isChecked
                              ? 'bg-white border-stone-900 ring-1 ring-stone-900/15'
                              : 'bg-white border-stone-200 hover:border-stone-300'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleAddon(addon.id)}
                            className="mt-0.5 w-4 h-4 rounded border-stone-300 text-stone-900 focus:ring-stone-500 shrink-0 accent-stone-900"
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-xs sm:text-sm font-semibold text-stone-900">
                                {addon.name}
                              </span>
                              <span className="financial-amount text-xs font-semibold text-amber-900 shrink-0">
                                + {formatRupiah(addon.price)}
                              </span>
                            </div>
                            {addon.description && (
                              <p className="text-[11px] text-stone-500 mt-0.5 leading-relaxed">
                                {addon.description}
                              </p>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Sticky Modal Footer with Live Price & Add to Cart CTA */}
            <div className="p-4 sm:p-5 bg-white border-t border-stone-200 space-y-3 shrink-0">
              <div className="flex items-center justify-between text-xs">
                <div className="text-stone-600">
                  <span>Total Estimasi Paket</span>
                  {detailAddonsTotal > 0 && (
                    <span className="text-[11px] text-stone-500 block">
                      Paket {formatRupiah(detailPkg.price)} + Add-on {formatRupiah(detailAddonsTotal)}
                    </span>
                  )}
                </div>
                <span
                  style={{ fontFamily: styles.headingStyle.fontFamily }}
                  className="text-xl sm:text-2xl font-bold text-stone-900 tabular-nums"
                >
                  {formatRupiah(detailEstimatedTotal)}
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <a
                  href={`https://wa.me/${profile.whatsappNumber}?text=${encodeURIComponent(
                    `Halo ${profile.atelierName}, saya tertarik dengan paket "${detailPkg.name}"${
                      selectedAddons.length > 0
                        ? ` beserta add-on: ${selectedAddons.map((a) => a.name).join(', ')}`
                        : ''
                    } (Total ${formatRupiah(detailEstimatedTotal)}).`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="h-9 px-3.5 border border-stone-200 hover:bg-stone-100 text-stone-700 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="hidden sm:inline">Konsultasi WA</span>
                  <span className="sm:hidden">WA</span>
                </a>

                <button
                  type="button"
                  onClick={() => {
                    onAddToCart(detailPkg, selectedAddons);
                    setDetailPkg(null);
                  }}
                  style={styles.buttonStyle}
                  className={`flex-1 h-9 px-3.5 bg-stone-900 hover:bg-stone-800 text-white rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors shadow-xs whitespace-nowrap ${styles.buttonTextClass}`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-200 shrink-0" />
                  <span>Pesan Sekarang · {formatRupiah(detailEstimatedTotal)}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
