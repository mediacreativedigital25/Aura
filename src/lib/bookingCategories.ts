import {
  Booking,
  BookingCategory,
  CartItem,
  PackageAddon,
  ServiceCategoryItem,
  ServicePackage,
} from '../types/mua';

export const EXTRA_MAKEUP_FEE_PER_PERSON = 400000;

export const PACKAGE_ADDONS_CATALOG: PackageAddon[] = [
  {
    id: 'addon-mua-bridesmaid',
    name: 'Tambah Rias Bridesmaid / Keluarga (1 Orang)',
    price: 400000,
    description: 'Full complexion tahan lama, hijab/hairdo rapi & bulu mata.',
    division: 'makeup',
    isActive: true,
  },
  {
    id: 'addon-mua-trial',
    name: 'Sesi Trial Makeup / Konsultasi (H-14)',
    price: 750000,
    description: 'Uji coba look, bentuk alis & ketahanan complexion sebelum Hari-H.',
    division: 'makeup',
    isActive: true,
  },
  {
    id: 'addon-mua-retouch',
    name: 'Standby Retouch & Ganti Look Ekstra',
    price: 650000,
    description: 'Pendampingan touch-up lanjutan serta perubahan tatanan rambut/hijab.',
    division: 'makeup',
    isActive: true,
  },
  {
    id: 'addon-decor-freshflower',
    name: 'Upgrade Full Bunga Segar (Fresh Flowers)',
    price: 1500000,
    description: 'Peningkatan komposisi mawar, anggrek & hydrangea segar pilihan.',
    division: 'decor',
    isActive: true,
  },
  {
    id: 'addon-decor-width',
    name: 'Perluasan Lebar Backdrop (+2 Meter)',
    price: 1200000,
    description: 'Ekspansi lebar pelaminan atau backdrop menyesuaikan area venue.',
    division: 'decor',
    isActive: true,
  },
  {
    id: 'addon-decor-welcome',
    name: 'Welcome Board Akrilik & Sudut Photospot',
    price: 550000,
    description: 'Signage nama akrilik custom, easel kayu & rangkaian bunga sudut.',
    division: 'decor',
    isActive: true,
  },
];

export function getAddonsForPackage(
  pkg: ServicePackage,
  customAddons?: PackageAddon[] | null
): PackageAddon[] {
  const div = pkg.serviceDivision || getPackageDivision(pkg);
  const source = Array.isArray(customAddons) ? customAddons : PACKAGE_ADDONS_CATALOG;
  return source.filter(
    (addon) =>
      addon.isActive !== false &&
      (!addon.division || addon.division === 'all' || addon.division === div)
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

export function getDynamicCategoryOptions(
  serviceCategories?: ServiceCategoryItem[]
): Array<{ id: string; label: string }> {
  const active = (serviceCategories || []).filter((c) => c.isActive);
  if (active.length === 0) return [];
  const decorCat = active.find((c) => c.id === 'decor');
  const makeupCat = active.find((c) => c.id === 'makeup');
  return [
    { id: 'all', label: 'Semua Kategori' },
    ...active.map((c) => ({ id: c.id, label: c.name })),
    ...(decorCat && makeupCat
      ? [{ id: 'both', label: `${decorCat.name} & ${makeupCat.name}` }]
      : []),
  ];
}

export function resolveDynamicBookingCategoryLabel(
  booking: Booking,
  serviceCategories?: ServiceCategoryItem[]
): string {
  if (serviceCategories === undefined) {
    return getBookingCategoryLabel(resolveBookingCategory(booking));
  }
  const active = serviceCategories.filter((c) => c.isActive);
  if (active.length === 0) return '';

  const decorCat = active.find((c) => c.id === 'decor');
  const makeupCat = active.find((c) => c.id === 'makeup');
  const rawCat = resolveBookingCategory(booking);

  if (rawCat === 'both' && decorCat && makeupCat) {
    return `${decorCat.name} & ${makeupCat.name}`;
  }
  const exactMatch = active.find(
    (c) =>
      c.id === booking.bookingCategory ||
      (booking.cartItems || []).some(
        (item) =>
          item.division === c.id ||
          item.name.toLowerCase().includes(c.name.toLowerCase())
      )
  );
  if (exactMatch) return exactMatch.name;
  if (rawCat === 'decor' && decorCat) return decorCat.name;
  if (rawCat === 'makeup' && makeupCat) return makeupCat.name;
  return '-';
}

export function matchesDynamicCategoryFilter(
  booking: Booking,
  filterId: string,
  serviceCategories?: ServiceCategoryItem[]
): boolean {
  if (!filterId || filterId === 'all') return true;
  if (serviceCategories !== undefined) {
    const active = serviceCategories.filter((c) => c.isActive);
    if (active.length === 0) return true;
  }
  const rawCat = resolveBookingCategory(booking);
  return (
    rawCat === filterId ||
    booking.bookingCategory === filterId ||
    (booking.cartItems || []).some((item) => item.division === filterId)
  );
}

export function getPackageDivisionLabel(
  pkg: ServicePackage,
  serviceCategories?: ServiceCategoryItem[]
): string {
  const divId = pkg.serviceDivision || getPackageDivision(pkg);
  if (serviceCategories === undefined) {
    return divId === 'decor' ? 'Decor' : 'Makeup';
  }
  const active = serviceCategories.filter((c) => c.isActive);
  if (active.length === 0) return '';
  const match = active.find((c) => c.id === divId);
  return match ? match.name.split(' ')[0] : '';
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
