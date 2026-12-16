import React, { useEffect } from 'react';
import { CartItem, MUAProfile, Promotion, ServiceCategoryItem } from '../types/mua';
import { formatRupiah } from '../lib/fonnte';
import { getCartItemUnitPrice, getPackageDivision } from '../lib/bookingCategories';
import { X, ShoppingBag, Plus, Minus, Trash2, ArrowRight, Tag } from 'lucide-react';

interface CartDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: CartItem[];
  profile: MUAProfile;
  promotions?: Promotion[];
  serviceCategories?: ServiceCategoryItem[];
  onUpdateQuantity: (targetId: string, quantity: number) => void;
  onRemoveItem: (targetId: string) => void;
  onRemoveAddon?: (targetId: string, addonId: string) => void;
  onProceedToCheckout: () => void;
  onBrowsePackages: () => void;
}

export const CartDrawer: React.FC<CartDrawerProps> = ({
  isOpen,
  onClose,
  items,
  profile,
  promotions = [],
  serviceCategories = [],
  onUpdateQuantity,
  onRemoveItem,
  onRemoveAddon,
  onProceedToCheckout,
  onBrowsePackages,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const totalCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = items.reduce(
    (sum, item) => sum + getCartItemUnitPrice(item) * item.quantity,
    0
  );
  const dpPercent = profile.dpPercentage || 30;
  const estimatedDp = Math.round((subtotal * dpPercent) / 100);
  const activeCouponsCount = promotions.filter((p) => p.type === 'coupon' && p.isActive).length;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-stone-950/55 backdrop-blur-xs transition-opacity"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Keranjang Layanan"
    >
      <aside
        className="w-full max-w-md bg-[#FAF8F5] h-full shadow-2xl border-l border-stone-200 flex flex-col animate-in slide-in-from-right duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 bg-white border-b border-stone-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-stone-900 shrink-0" />
            <div>
              <h2 className="font-serif text-lg font-normal text-stone-900 leading-tight">
                Keranjang Layanan
              </h2>
              <p className="text-xs text-stone-500">
                {totalCount > 0 ? `${totalCount} item dipilih` : 'Belum ada layanan dipilih'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-lg text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition-colors"
            aria-label="Tutup Keranjang"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Item List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12 px-4 space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-stone-200/70 flex items-center justify-center text-stone-500">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <div className="space-y-1 max-w-xs">
                <p className="font-serif text-lg text-stone-900">Keranjang Anda masih kosong</p>
                <p className="text-xs text-stone-500 leading-relaxed">
                  Pilih layanan dekorasi, tata rias, atau paket acara lainnya sekaligus dalam satu pesanan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onBrowsePackages();
                }}
                className="h-9 px-4 bg-stone-900 hover:bg-stone-800 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap"
              >
                Jelajahi Katalog Paket
              </button>
            </div>
          ) : (
            <>
              {items.map((item) => {
                const targetId = item.cartItemId || item.packageId;
                const unitPrice = getCartItemUnitPrice(item);
                const rawDiv =
                  item.serviceDivision ||
                  getPackageDivision({
                    id: item.packageId,
                    name: item.name,
                    category: item.category,
                    serviceDivision: item.serviceDivision,
                    price: item.price,
                    durationHours: item.durationHours || 4,
                    downPaymentMin: 0,
                    description: '',
                    inclusions: [],
                  });
                const matchedCat = serviceCategories.find((c) => c.id === rawDiv);
                const divisionLabel =
                  matchedCat?.name ||
                  (rawDiv === 'decor'
                    ? 'Dekorasi'
                    : rawDiv === 'makeup'
                    ? 'Tata Rias'
                    : rawDiv);

                return (
                  <div
                    key={targetId}
                    className="bg-white rounded-xl border border-stone-200 p-3.5 flex gap-3.5 items-start"
                  >
                    {item.image ? (
                      <img
                        src={item.image}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-lg object-cover bg-stone-100 shrink-0 border border-stone-100"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-lg bg-stone-100 flex items-center justify-center text-stone-400 shrink-0 border border-stone-200/60">
                        <ShoppingBag className="w-5 h-5" />
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] text-stone-500 flex items-center gap-1.5">
                            <span>{divisionLabel}</span>
                            {item.durationHours ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{item.durationHours} jam</span>
                              </>
                            ) : null}
                          </div>
                          <h3 className="text-sm font-semibold text-stone-900 leading-snug line-clamp-2 mt-0.5">
                            {item.name}
                          </h3>
                          <p className="text-[11px] font-mono text-stone-500 tabular-nums mt-0.5">
                            Paket dasar: {formatRupiah(item.price)}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => onRemoveItem(targetId)}
                          className="p-1.5 text-stone-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors shrink-0"
                          aria-label={`Hapus ${item.name}`}
                          title="Hapus layanan"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Selected Add-ons Breakdown */}
                      {item.addons && item.addons.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-stone-100 space-y-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 block">
                            Add-on Dipilih:
                          </span>
                          {item.addons.map((addon) => (
                            <div
                              key={addon.id}
                              className="flex items-center justify-between gap-2 text-[11px] text-stone-700 bg-stone-50 px-2 py-1 rounded-md border border-stone-200/60"
                            >
                              <span className="truncate">+ {addon.name}</span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="font-mono text-amber-900 font-medium tabular-nums">
                                  {formatRupiah(addon.price)}
                                </span>
                                {onRemoveAddon && (
                                  <button
                                    type="button"
                                    onClick={() => onRemoveAddon(targetId, addon.id)}
                                    className="text-stone-400 hover:text-rose-600 p-0.5 rounded transition-colors"
                                    aria-label={`Hapus add-on ${addon.name}`}
                                    title="Hapus add-on"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="mt-3 flex items-center justify-between gap-2">
                        <div className="inline-flex items-center border border-stone-200 rounded-lg bg-stone-50 h-8">
                          <button
                            type="button"
                            onClick={() => onUpdateQuantity(targetId, item.quantity - 1)}
                            className="w-8 h-8 flex items-center justify-center text-stone-700 hover:bg-stone-200/70 rounded-l-lg transition-colors"
                            aria-label="Kurangi jumlah"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-7 text-center text-xs font-mono font-semibold text-stone-900 tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQuantity(targetId, item.quantity + 1)}
                            className="w-8 h-8 flex items-center justify-center text-stone-700 hover:bg-stone-200/70 rounded-r-lg transition-colors"
                            aria-label="Tambah jumlah"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="text-right">
                          <p className="text-xs font-mono font-semibold text-stone-900 tabular-nums">
                            {formatRupiah(unitPrice * item.quantity)}
                          </p>
                          {item.quantity > 1 && (
                            <p className="text-[11px] font-mono text-stone-400 tabular-nums">
                              @ {formatRupiah(unitPrice)}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onBrowsePackages();
                }}
                className="w-full h-9 px-4 border border-dashed border-stone-300 hover:border-stone-500 text-stone-700 hover:text-stone-900 rounded-lg text-xs font-medium transition-colors flex items-center justify-center gap-1.5 bg-white/70"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Paket / Layanan Lainnya</span>
              </button>
            </>
          )}
        </div>

        {/* Footer Summary */}
        {items.length > 0 && (
          <div className="p-4 sm:p-5 bg-white border-t border-stone-200 space-y-3.5 shrink-0">
            {activeCouponsCount > 0 && (
              <div className="flex items-center gap-2 text-xs text-amber-900 bg-amber-50/90 border border-amber-200/70 px-3 py-2 rounded-lg">
                <Tag className="w-3.5 h-3.5 text-amber-800 shrink-0" />
                <span>
                  Tersedia <strong>{activeCouponsCount} kode kupon</strong> yang dapat dipakai di Checkout
                </span>
              </div>
            )}

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between items-center text-stone-600">
                <span>Subtotal Keseluruhan ({totalCount} item)</span>
                <span className="font-mono font-semibold text-stone-900 text-sm tabular-nums">
                  {formatRupiah(subtotal)}
                </span>
              </div>
              <div className="flex justify-between items-center text-stone-500">
                <span>Estimasi DP Awal ({dpPercent}%)</span>
                <span className="font-mono tabular-nums">{formatRupiah(estimatedDp)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onProceedToCheckout();
              }}
              className="w-full h-9 px-4 bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 shadow-xs"
            >
              <span>Lanjut Isi Data Acara</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
};
