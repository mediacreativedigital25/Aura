import React, { useMemo, useState } from 'react';
import {
  EventTypeItem,
  Promotion,
  ServiceCategoryItem,
  ServicePackage,
} from '../../types/mua';
import { formatRupiah } from '../../lib/fonnte';
import { getPackageDivision } from '../../lib/bookingCategories';
import { AdminFilterToolbar, ADMIN_SELECT_CLS } from './AdminFilterToolbar';
import { useConfirm } from '../common/ConfirmDialog';
import {
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Edit,
  Image as ImageIcon,
  Layers,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';

interface ServiceCheckoutCatalogPanelProps {
  packages: ServicePackage[];
  categories: ServiceCategoryItem[];
  eventTypes: EventTypeItem[];
  promotions?: Promotion[];
  defaultDpPercentage?: number;
  onCheckoutPackage: (pkg: ServicePackage) => void;
  onOpenCustomCheckout: () => void;
  onEditPackage?: (pkg: ServicePackage) => void;
  onDeletePackage?: (id: string) => void;
}

export const ServiceCheckoutCatalogPanel: React.FC<ServiceCheckoutCatalogPanelProps> = ({
  packages,
  categories,
  eventTypes,
  promotions = [],
  defaultDpPercentage = 30,
  onCheckoutPackage,
  onOpenCustomCheckout,
  onEditPackage,
  onDeletePackage,
}) => {
  const confirm = useConfirm();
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

  const hasFilters = Boolean(searchQuery.trim() || selectedDivision !== 'all' || selectedEventType !== 'all');

  return (
    <div className="space-y-4">
      <AdminFilterToolbar
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Cari paket layanan, deskripsi, atau fasilitas..."
        filters={
          <>
            {activeCategories.length > 0 && (
              <select
                value={selectedDivision}
                onChange={(e) => setSelectedDivision(e.target.value)}
                className={ADMIN_SELECT_CLS}
                aria-label="Filter Kategori Layanan"
              >
                <option value="all">Semua Kategori</option>
                {activeCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            )}
            {activeEventTypes.length > 0 && (
              <select
                value={selectedEventType}
                onChange={(e) => setSelectedEventType(e.target.value)}
                className={ADMIN_SELECT_CLS}
                aria-label="Filter Jenis Acara"
              >
                <option value="all">Semua Jenis Acara</option>
                {activeEventTypes.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name}
                  </option>
                ))}
              </select>
            )}
          </>
        }
        hasActiveFilters={hasFilters}
        onReset={() => {
          setSearchQuery('');
          setSelectedDivision('all');
          setSelectedEventType('all');
        }}
        actions={
          <button
            type="button"
            onClick={onOpenCustomCheckout}
            className="h-9 px-4 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-lg text-xs font-medium whitespace-nowrap inline-flex items-center gap-2 shadow-xs transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-white" />
            <span>{activeCategories.length > 0 ? 'Buat Checkout Layanan' : 'Buat Reservasi Baru'}</span>
          </button>
        }
        actionsRight={
          <span className="tabular-nums">
            <strong className="text-[#262626]">{filteredPackages.length}</strong> paket tersedia
          </span>
        }
      />

      {/* Active Promo Banner */}
      {activePromos.length > 0 && (
        <div className="bg-[#FFFBE6] border border-[#FFE58F] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-[#AD6800] font-medium">
            <Tag className="w-4 h-4 text-[#D48806] shrink-0" />
            <span>Promo tersedia saat checkout:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activePromos.slice(0, 4).map((promo) => (
              <span
                key={promo.id}
                className="px-2.5 py-1 rounded-md bg-white border border-[#FFE58F] text-[#AD6800] font-medium text-[11px]"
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

      {/* Packages Data Table */}
      <div className="bg-white rounded-xl border border-[#E6EBF1] shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px] text-slate-800">
            <thead className="bg-[#FAFAFA] border-b border-[#E6EBF1] text-[#595959] font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="p-3.5">Nama Paket</th>
                <th className="p-3.5">Kategori & Jenis Acara</th>
                <th className="p-3.5">Harga & DP</th>
                <th className="p-3.5">Durasi</th>
                <th className="p-3.5">Fasilitas Utama</th>
                <th className="p-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0F0F0]">
              {filteredPackages.map((pkg) => {
                const divId = pkg.serviceDivision || getPackageDivision(pkg);
                const divLabel =
                  activeCategories.find((c) => c.id === divId)?.name.split(' ')[0] || '';
                const eventLabel =
                  eventTypes.find((ev) => ev.id === pkg.category)?.name || pkg.category;

                return (
                  <tr key={pkg.id} className="hover:bg-[#FAFAFA] transition-colors">
                    <td className="p-3.5">
                      <div className="flex items-center gap-3">
                        {pkg.image ? (
                          <div className="w-10 h-10 rounded-lg bg-[#F5F5F5] overflow-hidden shrink-0 border border-[#E6EBF1]">
                            <img src={pkg.image} alt={pkg.name} className="w-full h-full object-cover" />
                          </div>
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-[#FAFAFA] border border-[#E6EBF1] flex items-center justify-center text-[#8C8C8C] shrink-0">
                            <ImageIcon className="w-4 h-4 text-[#BFBFBF]" />
                          </div>
                        )}
                        <div>
                          <div className="font-semibold text-[#262626] flex items-center gap-2">
                            <span>{pkg.name}</span>
                            {pkg.isPopular && (
                              <span className="px-1.5 py-0.5 bg-[#E6F4FF] text-[#1677FF] border border-[#91CAFF] text-[9px] tracking-wider uppercase font-semibold rounded">
                                Terfavorit
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-600 line-clamp-1 mt-0.5">{pkg.description}</p>
                        </div>
                      </div>
                    </td>
                    <td className="p-3.5 text-slate-600">
                      <div className="font-medium text-[#262626]">{divLabel || 'Layanan'}</div>
                      <div className="text-[11px] text-[#8C8C8C]">{eventLabel}</div>
                    </td>
                    <td className="p-3.5">
                      <div className="financial-amount font-bold text-[#262626] tabular-nums">{formatRupiah(pkg.price)}</div>
                      <div className="text-[11px] text-[#8C8C8C] tabular-nums">
                        {pkg.downPaymentMin > 0
                          ? `DP Min: ${formatRupiah(pkg.downPaymentMin)}`
                          : `DP Default: ${defaultDpPercentage}%`}
                      </div>
                    </td>
                    <td className="p-3.5 text-slate-600 tabular-nums">
                      {pkg.durationHours > 0 ? (
                        `${pkg.durationHours} Jam`
                      ) : (
                        <span className="text-[#8C8C8C]">Fleksibel</span>
                      )}
                    </td>
                    <td className="p-3.5 text-slate-600 max-w-xs">
                      {pkg.inclusions.length > 0 ? (
                        <span className="text-[11px] line-clamp-1">{pkg.inclusions.join(', ')}</span>
                      ) : (
                        <span className="text-[#8C8C8C]">-</span>
                      )}
                    </td>
                    <td className="p-3.5 text-right">
                      <div className="inline-flex items-center gap-1 justify-end">
                        <button
                          type="button"
                          onClick={() => onCheckoutPackage(pkg)}
                          className="px-2.5 py-1 bg-[#1677FF] hover:bg-[#0958D9] text-white rounded-md text-xs font-medium transition-colors inline-flex items-center gap-1"
                        >
                          <CalendarCheck2 className="w-3.5 h-3.5" />
                          <span>Checkout</span>
                        </button>
                        {onEditPackage && (
                          <button
                            type="button"
                            onClick={() => onEditPackage(pkg)}
                            className="p-1.5 text-slate-600 hover:text-[#1677FF] hover:bg-[#F5F5F5] rounded-md transition-colors"
                            title="Ubah Paket"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                        )}
                        {onDeletePackage && (
                          <button
                            type="button"
                            onClick={async () => {
                              const ok = await confirm({
                                title: 'Hapus Paket Layanan?',
                                description: `Paket "${pkg.name}" akan dihapus dari katalog layanan. Tindakan ini tidak dapat dibatalkan.`,
                                variant: 'danger',
                                confirmLabel: 'Ya, Hapus',
                                cancelLabel: 'Tidak',
                              });
                              if (ok) onDeletePackage(pkg.id);
                            }}
                            className="p-1.5 text-[#8C8C8C] hover:text-[#CF1322] hover:bg-[#FFF1F0] rounded-md transition-colors"
                            title="Hapus Paket"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredPackages.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-[#8C8C8C]">
                    {hasFilters
                      ? 'Tidak ada paket layanan yang cocok dengan filter atau pencarian Anda.'
                      : 'Belum ada data paket layanan.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
