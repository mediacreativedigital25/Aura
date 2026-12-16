import React, { useMemo, useState } from 'react';
import {
  EventTypeItem,
  Promotion,
  ServiceCategoryItem,
  ServicePackage,
} from '../../types/mua';
import { formatRupiah } from '../../lib/fonnte';
import { getPackageDivision } from '../../lib/bookingCategories';
import {
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  Layers,
  Search,
  ShoppingBag,
  Sparkles,
  Tag,
} from 'lucide-react';

interface ServiceCheckoutCatalogPanelProps {
  packages: ServicePackage[];
  categories: ServiceCategoryItem[];
  eventTypes: EventTypeItem[];
  promotions?: Promotion[];
  onCheckoutPackage: (pkg: ServicePackage) => void;
  onOpenCustomCheckout: () => void;
}

export const ServiceCheckoutCatalogPanel: React.FC<ServiceCheckoutCatalogPanelProps> = ({
  packages,
  categories,
  eventTypes,
  promotions = [],
  onCheckoutPackage,
  onOpenCustomCheckout,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDivision, setSelectedDivision] = useState<string>('all');
  const [selectedEventType, setSelectedEventType] = useState<string>('all');

  const activeCategories = useMemo(
    () => categories.filter((c) => c.isActive),
    [categories]
  );
  const activeEventTypes = useMemo(
    () => eventTypes.filter((ev) => ev.isActive),
    [eventTypes]
  );

  const activePromos = useMemo(() => {
    const today = new Date().toISOString().split('T')[0];
    return promotions.filter(
      (p) =>
        p.isActive &&
        (!p.validFrom || p.validFrom <= today) &&
        (!p.validUntil || p.validUntil >= today) &&
        (!p.usageLimit || p.usageCount < p.usageLimit)
    );
  }, [promotions]);

  const filteredPackages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return packages.filter((pkg) => {
      const divId = pkg.serviceDivision || getPackageDivision(pkg);
      const matchDiv = selectedDivision === 'all' || divId === selectedDivision;
      const matchEvent =
        selectedEventType === 'all' || pkg.category === selectedEventType;
      const matchSearch =
        !q ||
        pkg.name.toLowerCase().includes(q) ||
        pkg.description.toLowerCase().includes(q) ||
        pkg.inclusions.some((inc) => inc.toLowerCase().includes(q));
      return matchDiv && matchEvent && matchSearch;
    });
  }, [packages, selectedDivision, selectedEventType, searchQuery]);

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="bg-white p-5 sm:p-6 rounded-xl border border-stone-200/90 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-stone-900 text-amber-200 flex items-center justify-center shrink-0">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-serif text-xl font-normal text-stone-950">
              Layanan &amp; Checkout Pesanan
            </h3>
            <p className="text-xs text-stone-600 mt-0.5">
              Pilih paket layanan Make up atau Dekorasi untuk langsung memproses checkout, promo, dan jadwal booking di area dashboard.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenCustomCheckout}
          className="px-4 py-2.5 bg-stone-900 hover:bg-stone-800 text-white rounded-lg text-xs font-medium whitespace-nowrap inline-flex items-center gap-2 self-start lg:self-auto shadow-xs transition-colors"
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-200" />
          <span>Checkout Gabungan (Decor &amp; Makeup)</span>
        </button>
      </div>

      {/* Active Promo Banner */}
      {activePromos.length > 0 && (
        <div className="bg-amber-50/80 border border-amber-200/80 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-900 font-medium">
            <Tag className="w-4 h-4 text-amber-700 shrink-0" />
            <span>Promo tersedia saat checkout:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activePromos.slice(0, 4).map((promo) => (
              <span
                key={promo.id}
                className="px-2.5 py-1 rounded-md bg-white border border-amber-200 text-amber-900 font-medium text-[11px]"
              >
                {promo.code ? (
                  <>
                    Kode <strong className="font-mono">{promo.code}</strong> ·{' '}
                  </>
                ) : (
                  <>{promo.name} · </>
                )}
                {promo.discountType === 'percentage'
                  ? `Diskon ${promo.discountValue}%`
                  : `Potongan ${formatRupiah(promo.discountValue)}`}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="bg-white p-4 rounded-xl border border-stone-200/90 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari paket layanan atau fasilitas..."
            className="w-full pl-9 pr-3 py-2 border border-stone-200 rounded-lg text-xs text-stone-900 focus:outline-none focus:ring-2 focus:ring-stone-300"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-stone-100 rounded-lg text-xs overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => setSelectedDivision('all')}
              className={`px-3 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                selectedDivision === 'all'
                  ? 'bg-stone-900 text-white'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Semua Layanan
            </button>
            {activeCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedDivision(cat.id)}
                className={`px-3 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                  selectedDivision === cat.id
                    ? 'bg-stone-900 text-white'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {cat.name.split(' ')[0]}
              </button>
            ))}
          </div>

          <select
            value={selectedEventType}
            onChange={(e) => setSelectedEventType(e.target.value)}
            className="px-3 py-1.5 border border-stone-200 rounded-lg bg-white text-xs text-stone-700 font-medium focus:outline-none"
            aria-label="Filter Jenis Acara"
          >
            <option value="all">Semua Jenis Acara</option>
            {activeEventTypes.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Packages Checkout Grid */}
      {filteredPackages.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredPackages.map((pkg) => {
            const divId = pkg.serviceDivision || getPackageDivision(pkg);
            const divLabel =
              categories.find((c) => c.id === divId)?.name.split(' ')[0] ||
              (divId === 'decor' ? 'Decor' : 'Makeup');
            const eventLabel =
              eventTypes.find((ev) => ev.id === pkg.category)?.name || pkg.category;

            return (
              <div
                key={pkg.id}
                className="bg-white rounded-2xl border border-stone-200/90 overflow-hidden shadow-xs flex flex-col justify-between hover:shadow-md hover:border-stone-300 transition-all"
              >
                <div>
                  {pkg.image ? (
                    <div className="aspect-16/9 bg-stone-100 relative overflow-hidden border-b border-stone-100">
                      <img
                        src={pkg.image}
                        alt={pkg.name}
                        className="w-full h-full object-cover"
                      />
                      {pkg.isPopular && (
                        <span className="absolute top-3 right-3 px-2.5 py-0.5 bg-stone-900/90 text-amber-200 text-[10px] tracking-wider uppercase font-semibold rounded">
                          Terfavorit
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="aspect-16/9 bg-stone-50 border-b border-stone-100 relative flex flex-col items-center justify-center gap-1 text-stone-400">
                      <ImageIcon className="w-6 h-6 text-stone-300" />
                      <span className="text-[11px]">{divLabel} · {eventLabel}</span>
                      {pkg.isPopular && (
                        <span className="absolute top-3 right-3 px-2.5 py-0.5 bg-stone-900 text-amber-200 text-[10px] tracking-wider uppercase font-semibold rounded">
                          Terfavorit
                        </span>
                      )}
                    </div>
                  )}

                  <div className="p-5 pb-0">
                    <div className="flex items-center justify-between gap-2 text-xs text-stone-600 mb-2">
                      <span className="uppercase font-bold tracking-wider text-[11px] text-stone-600 truncate">
                        {divLabel} · {eventLabel}
                      </span>
                      <span className="font-serif font-bold text-base sm:text-lg text-stone-950 tabular-nums shrink-0">
                        {formatRupiah(pkg.price)}
                      </span>
                    </div>

                    <h4 className="font-serif text-lg sm:text-xl font-normal text-stone-950 leading-snug">
                      {pkg.name}
                    </h4>
                    <p className="text-xs text-stone-600 mt-1.5 leading-relaxed line-clamp-2">
                      {pkg.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-stone-600 mt-2.5">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-stone-500" />
                        {pkg.durationHours} Jam
                      </span>
                      <span>·</span>
                      <span className="font-medium text-stone-700 tabular-nums">
                        DP Min: {formatRupiah(pkg.downPaymentMin)}
                      </span>
                    </div>

                    {pkg.inclusions.length > 0 && (
                      <ul className="mt-3.5 pt-3 border-t border-stone-100 space-y-1.5">
                        {pkg.inclusions.slice(0, 4).map((inc, idx) => (
                          <li
                            key={idx}
                            className="text-[11px] text-stone-600 flex items-start gap-1.5"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                            <span className="leading-snug">{inc}</span>
                          </li>
                        ))}
                        {pkg.inclusions.length > 4 && (
                          <li className="text-[10px] text-stone-400 font-medium pl-5">
                            +{pkg.inclusions.length - 4} fasilitas lainnya
                          </li>
                        )}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="p-5 pt-4 mt-2">
                  <button
                    type="button"
                    onClick={() => onCheckoutPackage(pkg)}
                    className="w-full py-2.5 px-4 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-medium transition-colors flex items-center justify-center gap-2 shadow-xs"
                  >
                    <CalendarCheck2 className="w-3.5 h-3.5 text-amber-200" />
                    <span>Checkout &amp; Booking Jadwal</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-stone-200 p-10 text-center space-y-3">
          <Layers className="w-8 h-8 text-stone-300 mx-auto" />
          <p className="text-xs text-stone-500">
            Tidak ada paket layanan yang cocok dengan filter atau pencarian Anda.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setSelectedDivision('all');
              setSelectedEventType('all');
            }}
            className="px-4 py-2 bg-stone-100 hover:bg-stone-200 text-stone-800 rounded-lg text-xs font-medium transition-colors"
          >
            Reset Filter
          </button>
        </div>
      )}
    </div>
  );
};
