import { Booking, BookingCategory, CartItem, PackageAddon, ServicePackage } from '../types/mua';

export const EXTRA_MAKEUP_FEE_PER_PERSON = 400000;

export const PACKAGE_ADDONS_CATALOG: PackageAddon[] = [
  {
    id: 'addon-mua-bridesmaid',
    name: 'Tambah Rias Bridesmaid / Keluarga (1 Orang)',
    price: 400000,
    description: 'Full complexion tahan lama, hijab/hairdo rapi & bulu mata.',
    division: 'makeup',
  },
  {
    id: 'addon-mua-trial',
    name: 'Sesi Trial Makeup di Studio (H-14)',
    price: 750000,
    description: 'Uji coba look, bentuk alis & ketahanan complexion sebelum Hari-H.',
    division: 'makeup',
  },
  {
    id: 'addon-mua-retouch',
    name: 'Standby Retouch & Ganti Look Ekstra',
    price: 650000,
    description: 'Pendampingan touch-up lanjutan serta perubahan tatanan rambut/hijab.',
    division: 'makeup',
  },
  {
    id: 'addon-decor-freshflower',
    name: 'Upgrade Full Bunga Segar (Fresh Flowers)',
    price: 1500000,
    description: 'Peningkatan komposisi mawar, anggrek & hydrangea segar pilihan.',
    division: 'decor',
  },
  {
    id: 'addon-decor-width',
    name: 'Perluasan Lebar Backdrop (+2 Meter)',
    price: 1200000,
    description: 'Ekspansi lebar pelaminan atau backdrop menyesuaikan area venue.',
    division: 'decor',
  },
  {
    id: 'addon-decor-welcome',
    name: 'Welcome Board Akrilik & Sudut Photospot',
    price: 550000,
    description: 'Signage nama akrilik custom, easel kayu & rangkaian bunga sudut.',
    division: 'decor',
  },
];

export function getAddonsForPackage(pkg: ServicePackage): PackageAddon[] {
  const div = getPackageDivision(pkg);
  return PACKAGE_ADDONS_CATALOG.filter(
    (addon) => addon.division === 'all' || addon.division === div
  );
}

export function getCartItemUnitPrice(item: Pick<CartItem, 'price' | 'addons'>): number {
  const addonsTotal = (item.addons || []).reduce((sum, a) => sum + (a.price || 0), 0);
  return (item.price || 0) + addonsTotal;
}

export function getPackageDivision(pkg: ServicePackage): 'makeup' | 'decor' {
  if (pkg.serviceDivision === 'decor') return 'decor';
  if (pkg.serviceDivision === 'makeup') return 'makeup';
  const nameLower = (pkg.name || '').toLowerCase();
  if (nameLower.includes('dekor') || nameLower.includes('decor')) {
    return 'decor';
  }
  return 'makeup';
}

export function resolveBookingCategory(booking: Booking): BookingCategory {
  if (
    booking.bookingCategory === 'decor' ||
    booking.bookingCategory === 'makeup' ||
    booking.bookingCategory === 'both'
  ) {
    return booking.bookingCategory;
  }

  const hasDecorData = Boolean(
    booking.decorEventType ||
      booking.decorWidthMeters ||
      booking.decorPackageId ||
      booking.decorPackageName ||
      (booking.decorPrice && booking.decorPrice > 0) ||
      (booking.serviceName || '').toLowerCase().includes('dekor') ||
      (booking.serviceName || '').toLowerCase().includes('decor')
  );
  const hasMakeupData = Boolean(
    (booking.makeupPrice && booking.makeupPrice > 0) ||
      (booking.additionalMakeupCount && booking.additionalMakeupCount > 0) ||
      (booking.serviceName || '').toLowerCase().includes('makeup') ||
      (booking.serviceName || '').toLowerCase().includes('rias') ||
      (booking.serviceName || '').toLowerCase().includes('bridal')
  );

  if (hasDecorData && hasMakeupData) return 'both';
  if (hasDecorData) return 'decor';
  return 'makeup';
}

export function getBookingCategoryLabel(category: BookingCategory): string {
  switch (category) {
    case 'decor':
      return 'Decor';
    case 'makeup':
      return 'Makeup';
    case 'both':
      return 'Decor & Makeup';
  }
}

export function getBookingCategoryBreakdown(booking: Booking): {
  category: BookingCategory;
  decorAmount: number;
  makeupAmount: number;
  extraMakeupCount: number;
  extraMakeupAmount: number;
} {
  const category = resolveBookingCategory(booking);
  const extraMakeupCount =
    booking.additionalMakeupCount !== undefined
      ? Math.max(0, booking.additionalMakeupCount)
      : Math.max(0, (booking.guestCount || 1) - (category === 'decor' ? 0 : 1));
  const extraMakeupAmount = extraMakeupCount * EXTRA_MAKEUP_FEE_PER_PERSON;

  if (category === 'decor') {
    const decorAmount =
      booking.decorPrice !== undefined
        ? booking.decorPrice
        : Math.max(0, booking.totalPrice - extraMakeupAmount);
    return {
      category,
      decorAmount,
      makeupAmount: extraMakeupAmount,
      extraMakeupCount,
      extraMakeupAmount,
    };
  }

  if (category === 'both') {
    const hasSplit =
      booking.decorPrice !== undefined || booking.makeupPrice !== undefined;
    if (hasSplit) {
      const decorAmount = Math.max(0, booking.decorPrice || 0);
      const makeupBase = Math.max(0, booking.makeupPrice || 0);
      const discount = Math.max(0, booking.discount || 0);
      return {
        category,
        decorAmount,
        makeupAmount: Math.max(0, makeupBase + extraMakeupAmount - discount),
        extraMakeupCount,
        extraMakeupAmount,
      };
    }
    const half = Math.round(booking.totalPrice / 2);
    return {
      category,
      decorAmount: half,
      makeupAmount: Math.max(0, booking.totalPrice - half),
      extraMakeupCount,
      extraMakeupAmount,
    };
  }

  return {
    category: 'makeup',
    decorAmount: 0,
    makeupAmount: booking.totalPrice,
    extraMakeupCount,
    extraMakeupAmount,
  };
}
