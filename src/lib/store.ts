import { useState, useEffect } from 'react';
import {
  Booking,
  ClientReview,
  IntegrationSettings,
  MUAProfile,
  PortfolioItem,
  ScheduleBlock,
  ServicePackage,
  ReminderLog,
  HomepageConfig,
  CashBankAccount,
  PaymentTransaction,
  Promotion,
  BookingCategory,
  ServiceCategoryItem,
  EventTypeItem,
  CartItem,
  PackageAddon,
  RecentOrderSummary,
  SectionStyleConfig,
} from '../types/mua';
import {
  INITIAL_BOOKINGS,
  INITIAL_PACKAGES,
  INITIAL_PORTFOLIO,
  INITIAL_PROFILE,
  INITIAL_REVIEWS,
  INITIAL_SCHEDULE_BLOCKS,
  INITIAL_SETTINGS,
  INITIAL_HOMEPAGE_CONFIG,
  INITIAL_CASH_ACCOUNTS,
  INITIAL_PAYMENT_TRANSACTIONS,
  INITIAL_PROMOTIONS,
  INITIAL_SERVICE_CATEGORIES,
  INITIAL_EVENT_TYPES,
} from '../data/initialData';
import {
  normalizeBookingsWithDocumentCodes,
  generateNextDocumentCode,
  resolveClientCode,
  isShortClientCode,
} from './documentCodes';
import { mergeMessageTemplates } from './messageTemplates';

const STORAGE_KEYS = {
  PACKAGES: 'aura_mua_packages',
  PORTFOLIO: 'aura_mua_portfolio',
  REVIEWS: 'aura_mua_reviews',
  BOOKINGS: 'aura_mua_bookings',
  SCHEDULE: 'aura_mua_schedule',
  PROFILE: 'aura_mua_profile',
  SETTINGS: 'aura_mua_settings',
  HOMEPAGE: 'aura_mua_homepage',
  CASH_ACCOUNTS: 'aura_mua_cash_accounts',
  PAYMENT_TRANSACTIONS: 'aura_mua_payment_transactions',
  PROMOTIONS: 'aura_mua_promotions',
  SERVICE_CATEGORIES: 'aura_mua_service_categories',
  EVENT_TYPES: 'aura_mua_event_types',
  CART: 'aura_mua_cart',
  RECENT_ORDERS: 'aura_mua_recent_orders',
};

function safeGet<T>(key: string, defaultValue: T): T {
  try {
    const val = localStorage.getItem(key);
    if (!val) return defaultValue;
    return JSON.parse(val);
  } catch (e) {
    console.error(`Failed to load ${key} from storage`, e);
    return defaultValue;
  }
}

function safeSet<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    window.dispatchEvent(new CustomEvent('aura_storage_updated', { detail: { key } }));
  } catch (e) {
    console.error(`Failed to save ${key} to storage`, e);
  }
}

const LEGACY_DECOR_IMAGE_UPGRADES: Record<string, { legacyImage: string; nextImage: string }> = {
  'pkg-decor-wedding': {
    legacyImage: '/src/assets/images/mua_hero_bridal_1796544176700.jpg',
    nextImage: '/src/assets/images/decor_wedding_pelaminan_1797433002385.jpg',
  },
  'pkg-decor-lamaran': {
    legacyImage: '/src/assets/images/portfolio_soft_glam_engagement_1796544175916.jpg',
    nextImage: '/src/assets/images/decor_lamaran_backdrop_1797433002723.jpg',
  },
  'pkg-decor-syukuran': {
    legacyImage: '/src/assets/images/portfolio_flawless_sundanese_1796544175807.jpg',
    nextImage: '/src/assets/images/decor_syukuran_pengajian_1797433003631.jpg',
  },
};

function upgradePackages(pkgs: ServicePackage[]): ServicePackage[] {
  return pkgs.map((pkg) => {
    const upgrade = LEGACY_DECOR_IMAGE_UPGRADES[pkg.id];
    if (upgrade && pkg.image === upgrade.legacyImage) {
      return { ...pkg, image: upgrade.nextImage };
    }
    return pkg;
  });
}

function upgradePortfolio(items: PortfolioItem[]): PortfolioItem[] {
  const hasAnyDecor = items.some(
    (item) =>
      item.serviceDivision === 'decor' ||
      /decor|dekorasi|pelaminan|backdrop|syukuran|pengajian/i.test(
        `${item.title} ${item.makeupLook} ${item.complexionType}`
      )
  );
  if (hasAnyDecor) return items;

  const existingIds = new Set(items.map((item) => item.id));
  const missingDecor = INITIAL_PORTFOLIO.filter(
    (item) => item.serviceDivision === 'decor' && !existingIds.has(item.id)
  );
  if (missingDecor.length === 0) return items;
  return [...items, ...missingDecor];
}

function mergeSectionWithStyle<T extends { style?: SectionStyleConfig }>(
  defaults: T,
  saved?: Partial<T> | null
): T {
  if (!saved) return defaults;
  return {
    ...defaults,
    ...saved,
    style:
      saved.style && typeof saved.style === 'object'
        ? { ...(defaults.style || {}), ...saved.style }
        : defaults.style,
  };
}

function mergeHomepageConfig(saved: Partial<HomepageConfig> | null): HomepageConfig {
  if (!saved || typeof saved !== 'object') return INITIAL_HOMEPAGE_CONFIG;

  const hero =
    !saved.hero ||
    saved.hero.headline ===
      'Menonjolkan pesona asli Anda dengan sentuhan riasan yang intim & berkarakter.'
      ? INITIAL_HOMEPAGE_CONFIG.hero
      : mergeSectionWithStyle(INITIAL_HOMEPAGE_CONFIG.hero, saved.hero);

  const portfolio =
    !saved.portfolio ||
    saved.portfolio.title === 'Koleksi Riasan Pengantin & Momen Berharga'
      ? INITIAL_HOMEPAGE_CONFIG.portfolio
      : mergeSectionWithStyle(INITIAL_HOMEPAGE_CONFIG.portfolio, saved.portfolio);

  const whyChooseUs =
    !saved.whyChooseUs ||
    saved.whyChooseUs.title === 'Alasan Pengantin Mempercayakan Hari Bahagia Kepada Kami'
      ? INITIAL_HOMEPAGE_CONFIG.whyChooseUs
      : mergeSectionWithStyle(INITIAL_HOMEPAGE_CONFIG.whyChooseUs, saved.whyChooseUs);

  const services =
    !saved.services ||
    saved.services.title === 'Layanan Tata Rias Profesional Kami'
      ? INITIAL_HOMEPAGE_CONFIG.services
      : mergeSectionWithStyle(INITIAL_HOMEPAGE_CONFIG.services, saved.services);

  const reviews =
    !saved.reviews ||
    saved.reviews.title === 'Kisah Bahagia & Pengalaman Para Pengantin'
      ? INITIAL_HOMEPAGE_CONFIG.reviews
      : mergeSectionWithStyle(INITIAL_HOMEPAGE_CONFIG.reviews, saved.reviews);

  const pricing =
    !saved.pricing ||
    saved.pricing.title === 'Paket Tata Rias Privat Tanpa Biaya Tersembunyi'
      ? INITIAL_HOMEPAGE_CONFIG.pricing
      : mergeSectionWithStyle(INITIAL_HOMEPAGE_CONFIG.pricing, saved.pricing);

  const blog =
    !saved.blog ||
    saved.blog.title === 'Tips Seputar Riasan & Perawatan Kulit Pengantin'
      ? INITIAL_HOMEPAGE_CONFIG.blog
      : mergeSectionWithStyle(INITIAL_HOMEPAGE_CONFIG.blog, saved.blog);

  const faq =
    !saved.faq ||
    saved.faq.title === 'Pertanyaan yang Sering Diajukan (FAQ)'
      ? INITIAL_HOMEPAGE_CONFIG.faq
      : mergeSectionWithStyle(INITIAL_HOMEPAGE_CONFIG.faq, saved.faq);

  const footer =
    !saved.footer ||
    saved.footer.bottomNote === 'Studio Rias & Reservasi Privat'
      ? INITIAL_HOMEPAGE_CONFIG.footer
      : mergeSectionWithStyle(INITIAL_HOMEPAGE_CONFIG.footer, saved.footer);

  return {
    hero,
    portfolio,
    whyChooseUs,
    services,
    reviews,
    pricing,
    blog,
    faq,
    footer,
  };
}

function sanitizeSettings(raw: unknown): IntegrationSettings {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const hadLegacySecrets = 'fonnteToken' in obj || 'adminPin' in obj;
  const cleaned: IntegrationSettings = {
    ...INITIAL_SETTINGS,
    autoSendConfirmation:
      obj.autoSendConfirmation !== undefined
        ? Boolean(obj.autoSendConfirmation)
        : INITIAL_SETTINGS.autoSendConfirmation,
    autoSendReminderH3:
      obj.autoSendReminderH3 !== undefined
        ? Boolean(obj.autoSendReminderH3)
        : INITIAL_SETTINGS.autoSendReminderH3,
    autoSendReminderH1:
      obj.autoSendReminderH1 !== undefined
        ? Boolean(obj.autoSendReminderH1)
        : INITIAL_SETTINGS.autoSendReminderH1,
    reminderH3Template:
      typeof obj.reminderH3Template === 'string' && obj.reminderH3Template
        ? obj.reminderH3Template
        : INITIAL_SETTINGS.reminderH3Template,
    reminderH1Template:
      typeof obj.reminderH1Template === 'string' && obj.reminderH1Template
        ? obj.reminderH1Template
        : INITIAL_SETTINGS.reminderH1Template,
    reminderH0Template:
      typeof obj.reminderH0Template === 'string' && obj.reminderH0Template
        ? obj.reminderH0Template
        : INITIAL_SETTINGS.reminderH0Template,
    supabaseUrl:
      typeof obj.supabaseUrl === 'string' ? obj.supabaseUrl : INITIAL_SETTINGS.supabaseUrl,
    supabaseAnonKey:
      typeof obj.supabaseAnonKey === 'string'
        ? obj.supabaseAnonKey
        : INITIAL_SETTINGS.supabaseAnonKey,
    supabaseSyncEnabled:
      obj.supabaseSyncEnabled !== undefined
        ? Boolean(obj.supabaseSyncEnabled)
        : INITIAL_SETTINGS.supabaseSyncEnabled,
    r2AccountId:
      typeof obj.r2AccountId === 'string' ? obj.r2AccountId : INITIAL_SETTINGS.r2AccountId,
    r2BucketName:
      typeof obj.r2BucketName === 'string' ? obj.r2BucketName : INITIAL_SETTINGS.r2BucketName,
    r2PublicDomain:
      typeof obj.r2PublicDomain === 'string'
        ? obj.r2PublicDomain
        : INITIAL_SETTINGS.r2PublicDomain,
    messageTemplates: mergeMessageTemplates({
      autoSendConfirmation:
        obj.autoSendConfirmation !== undefined
          ? Boolean(obj.autoSendConfirmation)
          : INITIAL_SETTINGS.autoSendConfirmation,
      autoSendReminderH3:
        obj.autoSendReminderH3 !== undefined
          ? Boolean(obj.autoSendReminderH3)
          : INITIAL_SETTINGS.autoSendReminderH3,
      autoSendReminderH1:
        obj.autoSendReminderH1 !== undefined
          ? Boolean(obj.autoSendReminderH1)
          : INITIAL_SETTINGS.autoSendReminderH1,
      reminderH3Template:
        typeof obj.reminderH3Template === 'string' && obj.reminderH3Template
          ? obj.reminderH3Template
          : INITIAL_SETTINGS.reminderH3Template,
      reminderH1Template:
        typeof obj.reminderH1Template === 'string' && obj.reminderH1Template
          ? obj.reminderH1Template
          : INITIAL_SETTINGS.reminderH1Template,
      reminderH0Template:
        typeof obj.reminderH0Template === 'string' && obj.reminderH0Template
          ? obj.reminderH0Template
          : INITIAL_SETTINGS.reminderH0Template,
      messageTemplates:
        obj.messageTemplates && typeof obj.messageTemplates === 'object'
          ? (obj.messageTemplates as IntegrationSettings['messageTemplates'])
          : undefined,
    }),
  };

  if (hadLegacySecrets && typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(cleaned));
    } catch {
      // ignore storage write failure
    }
  }
  return cleaned;
}

// In-memory current state cache
let currentPackages: ServicePackage[] = upgradePackages(
  safeGet(STORAGE_KEYS.PACKAGES, INITIAL_PACKAGES)
);
let currentPortfolio: PortfolioItem[] = upgradePortfolio(
  safeGet(STORAGE_KEYS.PORTFOLIO, INITIAL_PORTFOLIO)
);
let currentReviews: ClientReview[] = safeGet(STORAGE_KEYS.REVIEWS, INITIAL_REVIEWS);
let currentBookings: Booking[] = normalizeBookingsWithDocumentCodes(
  safeGet(STORAGE_KEYS.BOOKINGS, INITIAL_BOOKINGS)
);
let currentSchedule: ScheduleBlock[] = safeGet(STORAGE_KEYS.SCHEDULE, INITIAL_SCHEDULE_BLOCKS);
let currentProfile: MUAProfile = safeGet(STORAGE_KEYS.PROFILE, INITIAL_PROFILE);
let currentSettings: IntegrationSettings = sanitizeSettings(
  safeGet<unknown>(STORAGE_KEYS.SETTINGS, INITIAL_SETTINGS)
);
let currentHomepageConfig: HomepageConfig = mergeHomepageConfig(
  safeGet<Partial<HomepageConfig> | null>(STORAGE_KEYS.HOMEPAGE, null)
);
let currentCashAccounts: CashBankAccount[] = safeGet(
  STORAGE_KEYS.CASH_ACCOUNTS,
  INITIAL_CASH_ACCOUNTS
);
let currentPaymentTransactions: PaymentTransaction[] = safeGet(
  STORAGE_KEYS.PAYMENT_TRANSACTIONS,
  INITIAL_PAYMENT_TRANSACTIONS
);
let currentPromotions: Promotion[] = safeGet(
  STORAGE_KEYS.PROMOTIONS,
  INITIAL_PROMOTIONS
);
let currentServiceCategories: ServiceCategoryItem[] = safeGet(
  STORAGE_KEYS.SERVICE_CATEGORIES,
  INITIAL_SERVICE_CATEGORIES
);
let currentEventTypes: EventTypeItem[] = safeGet(
  STORAGE_KEYS.EVENT_TYPES,
  INITIAL_EVENT_TYPES
);
let currentCart: CartItem[] = safeGet(STORAGE_KEYS.CART, []);
let currentRecentOrders: RecentOrderSummary[] = safeGet(STORAGE_KEYS.RECENT_ORDERS, []);

function syncToServerInBackground(patch: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  const token = localStorage.getItem('aura_auth_token');
  if (!token) return;

  fetch('/api/store/sync', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(patch),
  }).catch(() => {
    // Non-blocking fallback when offline or non-staff user
  });
}

function postPublicBookingToServer(booking: Booking): void {
  if (typeof window === 'undefined') return;
  fetch('/api/public/bookings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ booking }),
  }).catch(() => {});
}

function postPublicReviewToServer(review: ClientReview): void {
  if (typeof window === 'undefined') return;
  fetch('/api/public/reviews', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ review }),
  }).catch(() => {});
}

export interface BookedSlotSummary {
  eventDate: string;
  eventTime?: string;
  status: string;
  hasBlCode?: boolean;
}

export interface StoreSnapshot {
  packages?: ServicePackage[];
  portfolio?: PortfolioItem[];
  reviews?: ClientReview[];
  bookings?: Booking[];
  bookedSlots?: BookedSlotSummary[];
  schedule?: ScheduleBlock[];
  profile?: MUAProfile;
  homepageConfig?: HomepageConfig;
  cashAccounts?: CashBankAccount[];
  paymentTransactions?: PaymentTransaction[];
  promotions?: Promotion[];
  serviceCategories?: ServiceCategoryItem[];
  eventTypes?: EventTypeItem[];
}

let currentBookedSlots: BookedSlotSummary[] | null = null;
let lastVisibilityHydrateAt = 0;
let inFlightHydration: Promise<void> | null = null;
let inFlightHasToken = false;

export const store = {
  getFullSnapshot: (): Required<Omit<StoreSnapshot, 'bookedSlots'>> => ({
    packages: currentPackages,
    portfolio: currentPortfolio,
    reviews: currentReviews,
    bookings: currentBookings,
    schedule: currentSchedule,
    profile: currentProfile,
    homepageConfig: currentHomepageConfig,
    cashAccounts: currentCashAccounts,
    paymentTransactions: currentPaymentTransactions,
    promotions: currentPromotions,
    serviceCategories: currentServiceCategories,
    eventTypes: currentEventTypes,
  }),

  getBookedSlots: () => currentBookedSlots,

  applyPulledSnapshot: (data: StoreSnapshot) => {
    if (Array.isArray(data.packages)) {
      currentPackages = upgradePackages(data.packages);
      safeSet(STORAGE_KEYS.PACKAGES, currentPackages);
    }
    if (Array.isArray(data.portfolio)) {
      currentPortfolio = upgradePortfolio(data.portfolio);
      safeSet(STORAGE_KEYS.PORTFOLIO, currentPortfolio);
    }
    if (Array.isArray(data.reviews)) {
      currentReviews = data.reviews;
      safeSet(STORAGE_KEYS.REVIEWS, data.reviews);
    }
    if (Array.isArray(data.bookings)) {
      currentBookings = normalizeBookingsWithDocumentCodes(data.bookings);
      safeSet(STORAGE_KEYS.BOOKINGS, currentBookings);
    }
    if (Array.isArray(data.bookedSlots)) {
      currentBookedSlots = data.bookedSlots;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('aura_storage_updated', { detail: { key: 'bookedSlots' } })
        );
      }
    }
    if (Array.isArray(data.schedule)) {
      currentSchedule = data.schedule;
      safeSet(STORAGE_KEYS.SCHEDULE, data.schedule);
    }
    if (data.profile && typeof data.profile === 'object') {
      currentProfile = data.profile;
      safeSet(STORAGE_KEYS.PROFILE, data.profile);
    }
    if (data.homepageConfig && typeof data.homepageConfig === 'object') {
      currentHomepageConfig = mergeHomepageConfig(data.homepageConfig);
      safeSet(STORAGE_KEYS.HOMEPAGE, currentHomepageConfig);
    }
    if (Array.isArray(data.cashAccounts)) {
      currentCashAccounts = data.cashAccounts;
      safeSet(STORAGE_KEYS.CASH_ACCOUNTS, data.cashAccounts);
    }
    if (Array.isArray(data.paymentTransactions)) {
      currentPaymentTransactions = data.paymentTransactions;
      safeSet(STORAGE_KEYS.PAYMENT_TRANSACTIONS, data.paymentTransactions);
    }
    if (Array.isArray(data.promotions)) {
      currentPromotions = data.promotions;
      safeSet(STORAGE_KEYS.PROMOTIONS, data.promotions);
    }
    if (Array.isArray(data.serviceCategories)) {
      currentServiceCategories = data.serviceCategories;
      safeSet(STORAGE_KEYS.SERVICE_CATEGORIES, data.serviceCategories);
    }
    if (Array.isArray(data.eventTypes)) {
      currentEventTypes = data.eventTypes;
      safeSet(STORAGE_KEYS.EVENT_TYPES, data.eventTypes);
    }
  },

  refreshFromServer: async (authToken?: string | null): Promise<void> => {
    return store.hydrateFromServer(authToken, true);
  },

  hydrateFromServer: async (authToken?: string | null, force = false): Promise<void> => {
    if (typeof window === 'undefined') return;
    const token = authToken || localStorage.getItem('aura_auth_token');
    const hasToken = Boolean(token);

    if (inFlightHydration) {
      if (!force && !(hasToken && !inFlightHasToken)) {
        return inFlightHydration;
      }
      try {
        await inFlightHydration;
      } catch {
        // continue with fresh request
      }
    }

    inFlightHasToken = hasToken;
    const run = (async () => {
      try {
        const url = force ? '/api/store/bootstrap?refresh=1' : '/api/store/bootstrap';
        const res = await fetch(url, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          cache: 'no-store',
        });
        if (!res.ok) return;
        const json = await res.json();
        const serverData = (json?.data || {}) as StoreSnapshot & { updatedAt?: string };
        const hasAnyServerCatalog =
          Array.isArray(serverData.packages) ||
          Array.isArray(serverData.portfolio) ||
          Array.isArray(serverData.reviews) ||
          Array.isArray(serverData.bookings) ||
          Array.isArray(serverData.bookedSlots) ||
          Array.isArray(serverData.schedule) ||
          Array.isArray(serverData.cashAccounts) ||
          Array.isArray(serverData.paymentTransactions) ||
          Array.isArray(serverData.promotions) ||
          Array.isArray(serverData.serviceCategories) ||
          Array.isArray(serverData.eventTypes) ||
          Boolean(serverData.profile) ||
          Boolean(serverData.homepageConfig) ||
          Boolean(serverData.updatedAt);

        if (json?.roleScope === 'staff') {
          currentBookedSlots = null;
        }

        if (hasAnyServerCatalog) {
          store.applyPulledSnapshot(serverData);
        } else if (json?.roleScope === 'staff') {
          // First bootstrap from staff browser -> seed server DB automatically
          syncToServerInBackground(store.getFullSnapshot());
        }

        if (json?.roleScope === 'staff' && json?.integrations) {
          const serverTemplates = json.integrations.messageTemplates;
          const mergedSettings: IntegrationSettings = sanitizeSettings({
            ...currentSettings,
            supabaseUrl: json.integrations.supabaseUrl || currentSettings.supabaseUrl,
            supabaseAnonKey: json.integrations.supabaseAnonKey || currentSettings.supabaseAnonKey,
            supabaseSyncEnabled:
              json.integrations.supabaseSyncEnabled ?? currentSettings.supabaseSyncEnabled,
            r2AccountId: json.integrations.r2AccountId || currentSettings.r2AccountId,
            r2BucketName: json.integrations.r2BucketName || currentSettings.r2BucketName,
            r2PublicDomain: json.integrations.r2PublicDomain || currentSettings.r2PublicDomain,
            autoSendConfirmation:
              json.integrations.autoSendConfirmation ?? currentSettings.autoSendConfirmation,
            autoSendReminderH3:
              json.integrations.autoSendReminderH3 ?? currentSettings.autoSendReminderH3,
            autoSendReminderH1:
              json.integrations.autoSendReminderH1 ?? currentSettings.autoSendReminderH1,
            reminderH3Template:
              serverTemplates?.reminder_h3?.content || currentSettings.reminderH3Template,
            reminderH1Template:
              serverTemplates?.reminder_h1?.content || currentSettings.reminderH1Template,
            reminderH0Template:
              serverTemplates?.reminder_h0?.content || currentSettings.reminderH0Template,
            messageTemplates: serverTemplates || currentSettings.messageTemplates,
          });
          currentSettings = mergedSettings;
          safeSet(STORAGE_KEYS.SETTINGS, mergedSettings);
        }
      } catch {
        // Keep local cache smoothly
      } finally {
        inFlightHydration = null;
        inFlightHasToken = false;
      }
    })();

    inFlightHydration = run;
    return run;
  },

  getPackages: () => currentPackages,
  savePackages: (pkgs: ServicePackage[]) => {
    currentPackages = pkgs;
    safeSet(STORAGE_KEYS.PACKAGES, pkgs);
    syncToServerInBackground({ packages: pkgs });
  },
  addPackage: (pkg: ServicePackage) => {
    const next = [pkg, ...currentPackages];
    store.savePackages(next);
    return next;
  },
  updatePackage: (pkg: ServicePackage) => {
    const next = currentPackages.map((p) => (p.id === pkg.id ? pkg : p));
    store.savePackages(next);
    return next;
  },
  deletePackage: (id: string) => {
    const next = currentPackages.filter((p) => p.id !== id);
    store.savePackages(next);
    return next;
  },

  getPortfolio: () => currentPortfolio,
  savePortfolio: (items: PortfolioItem[]) => {
    currentPortfolio = items;
    safeSet(STORAGE_KEYS.PORTFOLIO, items);
    syncToServerInBackground({ portfolio: items });
  },
  addPortfolio: (item: PortfolioItem) => {
    const next = [item, ...currentPortfolio];
    store.savePortfolio(next);
    return next;
  },
  updatePortfolio: (item: PortfolioItem) => {
    const next = currentPortfolio.map((p) => (p.id === item.id ? item : p));
    store.savePortfolio(next);
    return next;
  },
  deletePortfolio: (id: string) => {
    const next = currentPortfolio.filter((p) => p.id !== id);
    store.savePortfolio(next);
    return next;
  },

  getReviews: () => currentReviews,
  saveReviews: (revs: ClientReview[]) => {
    currentReviews = revs;
    safeSet(STORAGE_KEYS.REVIEWS, revs);
    syncToServerInBackground({ reviews: revs });
  },
  addReview: (rev: ClientReview) => {
    const next = [rev, ...currentReviews];
    currentReviews = next;
    safeSet(STORAGE_KEYS.REVIEWS, next);
    postPublicReviewToServer(rev);
    return next;
  },
  toggleReviewPublish: (id: string) => {
    const next = currentReviews.map((r) =>
      r.id === id ? { ...r, isPublished: !r.isPublished } : r
    );
    store.saveReviews(next);
    return next;
  },
  replyReview: (id: string, reply: string) => {
    const next = currentReviews.map((r) =>
      r.id === id ? { ...r, adminReply: reply } : r
    );
    store.saveReviews(next);
    return next;
  },
  deleteReview: (id: string) => {
    const next = currentReviews.filter((r) => r.id !== id);
    store.saveReviews(next);
    return next;
  },

  getBookings: () => currentBookings,
  saveBookings: (books: Booking[]) => {
    currentBookings = books;
    safeSet(STORAGE_KEYS.BOOKINGS, books);
    syncToServerInBackground({ bookings: books });
  },
  addBooking: (booking: Booking) => {
    const nowIso = booking.createdAt || new Date().toISOString();
    const enriched: Booking = {
      ...booking,
      clientCode: isShortClientCode(booking.clientCode)
        ? booking.clientCode!.trim().toUpperCase()
        : resolveClientCode(
            currentBookings,
            booking.clientPhone,
            booking.clientEmail,
            nowIso,
            booking.clientName
          ),
      soCode: booking.soCode || generateNextDocumentCode('SO', currentBookings, nowIso),
    };
    const next = [enriched, ...currentBookings];
    currentBookings = next;
    safeSet(STORAGE_KEYS.BOOKINGS, next);
    const hasStaffToken =
      typeof window !== 'undefined' && Boolean(localStorage.getItem('aura_auth_token'));
    if (hasStaffToken) {
      syncToServerInBackground({ bookings: next });
    } else {
      postPublicBookingToServer(enriched);
    }
    return next;
  },
  updateBooking: (booking: Booking) => {
    const next = currentBookings.map((b) => (b.id === booking.id ? booking : b));
    store.saveBookings(next);
    return next;
  },
  updateBookingStatus: (id: string, status: Booking['status']) => {
    const nowIso = new Date().toISOString();
    const next = currentBookings.map((b) => {
      if (b.id !== id) return b;
      const shouldAssignBL =
        (status === 'confirmed' || status === 'reminder_sent' || status === 'completed') &&
        !b.blCode;
      return {
        ...b,
        status,
        blCode: shouldAssignBL ? generateNextDocumentCode('BL', currentBookings, nowIso) : b.blCode,
        soConfirmedAt: shouldAssignBL ? b.soConfirmedAt || nowIso : b.soConfirmedAt,
      };
    });
    store.saveBookings(next);
    return next;
  },
  addReminderLog: (bookingId: string, log: ReminderLog) => {
    const next = currentBookings.map((b) => {
      if (b.id !== bookingId) return b;
      const logs = b.reminderLogs || [];
      const updatedReminderStatus = {
        ...b.reminderStatus,
        lastSentAt: log.timestamp,
        confirmationSent:
          log.type === 'confirmation' || log.type === 'order_created' || log.type === 'order_confirmed'
            ? true
            : b.reminderStatus.confirmationSent,
        h7Sent: log.type === 'reminder_h7' ? true : b.reminderStatus.h7Sent,
        h3Sent: log.type === 'H-3' || log.type === 'reminder_h3' ? true : b.reminderStatus.h3Sent,
        h1Sent: log.type === 'H-1' || log.type === 'reminder_h1' ? true : b.reminderStatus.h1Sent,
        h0Sent: log.type === 'H-0' || log.type === 'reminder_h0' ? true : b.reminderStatus.h0Sent,
      };
      return {
        ...b,
        reminderStatus: updatedReminderStatus,
        reminderLogs: [log, ...logs],
      };
    });
    store.saveBookings(next);
    return next;
  },
  deleteBooking: (id: string) => {
    const next = currentBookings.filter((b) => b.id !== id);
    store.saveBookings(next);
    return next;
  },

  getSchedule: () => currentSchedule,
  saveSchedule: (blocks: ScheduleBlock[]) => {
    currentSchedule = blocks;
    safeSet(STORAGE_KEYS.SCHEDULE, blocks);
    syncToServerInBackground({ schedule: blocks });
  },
  addScheduleBlock: (block: ScheduleBlock) => {
    const next = [...currentSchedule.filter((b) => b.date !== block.date), block];
    store.saveSchedule(next);
    return next;
  },
  removeScheduleBlock: (date: string) => {
    const next = currentSchedule.filter((b) => b.date !== date);
    store.saveSchedule(next);
    return next;
  },

  getProfile: () => currentProfile,
  saveProfile: (prof: MUAProfile) => {
    currentProfile = prof;
    safeSet(STORAGE_KEYS.PROFILE, prof);
    syncToServerInBackground({ profile: prof });
  },

  getSettings: () => currentSettings,
  saveSettings: (settings: IntegrationSettings) => {
    const cleaned = sanitizeSettings(settings);
    currentSettings = cleaned;
    safeSet(STORAGE_KEYS.SETTINGS, cleaned);
  },

  getHomepageConfig: () => currentHomepageConfig,
  saveHomepageConfig: (config: HomepageConfig) => {
    currentHomepageConfig = mergeHomepageConfig(config);
    safeSet(STORAGE_KEYS.HOMEPAGE, currentHomepageConfig);
    syncToServerInBackground({ homepageConfig: currentHomepageConfig });
  },
  resetHomepageConfig: () => {
    currentHomepageConfig = INITIAL_HOMEPAGE_CONFIG;
    safeSet(STORAGE_KEYS.HOMEPAGE, INITIAL_HOMEPAGE_CONFIG);
    syncToServerInBackground({ homepageConfig: INITIAL_HOMEPAGE_CONFIG });
  },

  getCashAccounts: () => currentCashAccounts,
  saveCashAccounts: (accounts: CashBankAccount[]) => {
    currentCashAccounts = accounts;
    safeSet(STORAGE_KEYS.CASH_ACCOUNTS, accounts);
    syncToServerInBackground({ cashAccounts: accounts });
  },
  addCashAccount: (account: CashBankAccount) => {
    const next = [...currentCashAccounts, account];
    store.saveCashAccounts(next);
    return next;
  },
  updateCashAccount: (account: CashBankAccount) => {
    const next = currentCashAccounts.map((a) => (a.id === account.id ? account : a));
    store.saveCashAccounts(next);
    return next;
  },
  deleteCashAccount: (id: string) => {
    const next = currentCashAccounts.filter((a) => a.id !== id);
    store.saveCashAccounts(next);
    return next;
  },

  getPaymentTransactions: () => currentPaymentTransactions,
  savePaymentTransactions: (txs: PaymentTransaction[]) => {
    currentPaymentTransactions = txs;
    safeSet(STORAGE_KEYS.PAYMENT_TRANSACTIONS, txs);
    syncToServerInBackground({ paymentTransactions: txs });
  },
  addPaymentTransaction: (tx: PaymentTransaction) => {
    const next = [tx, ...currentPaymentTransactions];
    store.savePaymentTransactions(next);
    return next;
  },
  deletePaymentTransaction: (id: string) => {
    const next = currentPaymentTransactions.filter((t) => t.id !== id);
    store.savePaymentTransactions(next);
    return next;
  },

  getPromotions: () => currentPromotions,
  savePromotions: (promos: Promotion[]) => {
    currentPromotions = promos;
    safeSet(STORAGE_KEYS.PROMOTIONS, promos);
    syncToServerInBackground({ promotions: promos });
  },
  addPromotion: (promo: Promotion) => {
    const next = [promo, ...currentPromotions];
    store.savePromotions(next);
    return next;
  },
  updatePromotion: (promo: Promotion) => {
    const next = currentPromotions.map((p) => (p.id === promo.id ? promo : p));
    store.savePromotions(next);
    return next;
  },
  deletePromotion: (id: string) => {
    const next = currentPromotions.filter((p) => p.id !== id);
    store.savePromotions(next);
    return next;
  },

  getServiceCategories: () => currentServiceCategories,
  saveServiceCategories: (categories: ServiceCategoryItem[]) => {
    currentServiceCategories = categories;
    safeSet(STORAGE_KEYS.SERVICE_CATEGORIES, categories);
    syncToServerInBackground({ serviceCategories: categories });
  },

  getEventTypes: () => currentEventTypes,
  saveEventTypes: (eventTypes: EventTypeItem[]) => {
    currentEventTypes = eventTypes;
    safeSet(STORAGE_KEYS.EVENT_TYPES, eventTypes);
    syncToServerInBackground({ eventTypes });
  },

  getCart: () => currentCart,
  saveCart: (items: CartItem[]) => {
    currentCart = items;
    safeSet(STORAGE_KEYS.CART, items);
  },
  addToCart: (pkg: ServicePackage, quantity = 1, addons: PackageAddon[] = []) => {
    const cleanAddons = [...addons].sort((a, b) => a.id.localeCompare(b.id));
    const cartItemId =
      cleanAddons.length > 0
        ? `${pkg.id}::${cleanAddons.map((a) => a.id).join(',')}`
        : pkg.id;

    const existing = currentCart.find(
      (item) => (item.cartItemId || item.packageId) === cartItemId
    );
    const next = existing
      ? currentCart.map((item) =>
          (item.cartItemId || item.packageId) === cartItemId
            ? { ...item, quantity: Math.max(1, item.quantity + quantity) }
            : item
        )
      : [
          ...currentCart,
          {
            cartItemId,
            packageId: pkg.id,
            name: pkg.name,
            category: pkg.category,
            serviceDivision: pkg.serviceDivision,
            price: pkg.price,
            quantity: Math.max(1, quantity),
            image: pkg.image,
            durationHours: pkg.durationHours,
            addons: cleanAddons.length > 0 ? cleanAddons : undefined,
          },
        ];
    store.saveCart(next);
    return next;
  },
  setCartFromPackage: (pkg: ServicePackage, quantity = 1, addons: PackageAddon[] = []) => {
    const cleanAddons = [...addons].sort((a, b) => a.id.localeCompare(b.id));
    const cartItemId =
      cleanAddons.length > 0
        ? `${pkg.id}::${cleanAddons.map((a) => a.id).join(',')}`
        : pkg.id;
    const next: CartItem[] = [
      {
        cartItemId,
        packageId: pkg.id,
        name: pkg.name,
        category: pkg.category,
        serviceDivision: pkg.serviceDivision,
        price: pkg.price,
        quantity: Math.max(1, quantity),
        image: pkg.image,
        durationHours: pkg.durationHours,
        addons: cleanAddons.length > 0 ? cleanAddons : undefined,
      },
    ];
    store.saveCart(next);
    return next;
  },
  updateCartQuantity: (targetId: string, quantity: number) => {
    const next =
      quantity <= 0
        ? currentCart.filter((item) => (item.cartItemId || item.packageId) !== targetId)
        : currentCart.map((item) =>
            (item.cartItemId || item.packageId) === targetId ? { ...item, quantity } : item
          );
    store.saveCart(next);
    return next;
  },
  removeFromCart: (targetId: string) => {
    const next = currentCart.filter(
      (item) => (item.cartItemId || item.packageId) !== targetId
    );
    store.saveCart(next);
    return next;
  },
  removeAddonFromCart: (targetId: string, addonId: string) => {
    const next = currentCart.map((item) => {
      if ((item.cartItemId || item.packageId) !== targetId) return item;
      const remainingAddons = (item.addons || []).filter((a) => a.id !== addonId);
      const nextCartItemId =
        remainingAddons.length > 0
          ? `${item.packageId}::${remainingAddons
              .map((a) => a.id)
              .sort()
              .join(',')}`
          : item.packageId;
      return {
        ...item,
        cartItemId: nextCartItemId,
        addons: remainingAddons.length > 0 ? remainingAddons : undefined,
      };
    });
    store.saveCart(next);
    return next;
  },
  clearCart: () => {
    store.saveCart([]);
  },

  getRecentOrders: () => currentRecentOrders,
  rememberRecentOrder: (booking: Booking) => {
    const summary: RecentOrderSummary = {
      bookingCode: booking.soCode || booking.bookingCode,
      clientPhone: booking.clientPhone,
      clientName: booking.clientName,
      serviceName: booking.serviceName,
      totalPrice: booking.totalPrice,
      createdAt: booking.createdAt,
    };
    const next = [
      summary,
      ...currentRecentOrders.filter(
        (item) => item.bookingCode.toUpperCase() !== summary.bookingCode.toUpperCase()
      ),
    ].slice(0, 8);
    currentRecentOrders = next;
    safeSet(STORAGE_KEYS.RECENT_ORDERS, next);
    return next;
  },

  resetAllToDefault: () => {
    store.savePackages(INITIAL_PACKAGES);
    store.savePortfolio(INITIAL_PORTFOLIO);
    store.saveReviews(INITIAL_REVIEWS);
    store.saveBookings(INITIAL_BOOKINGS);
    store.saveSchedule(INITIAL_SCHEDULE_BLOCKS);
    store.saveProfile(INITIAL_PROFILE);
    store.saveSettings(INITIAL_SETTINGS);
    store.resetHomepageConfig();
    store.saveCashAccounts(INITIAL_CASH_ACCOUNTS);
    store.savePaymentTransactions(INITIAL_PAYMENT_TRANSACTIONS);
    store.savePromotions(INITIAL_PROMOTIONS);
    store.saveServiceCategories(INITIAL_SERVICE_CATEGORIES);
    store.saveEventTypes(INITIAL_EVENT_TYPES);
  },
};

/**
 * Custom React Hook that automatically subscribes to store updates
 */
export function useMUAStore() {
  const [packages, setPackages] = useState<ServicePackage[]>(store.getPackages());
  const [portfolio, setPortfolio] = useState<PortfolioItem[]>(store.getPortfolio());
  const [reviews, setReviews] = useState<ClientReview[]>(store.getReviews());
  const [bookings, setBookings] = useState<Booking[]>(store.getBookings());
  const [schedule, setSchedule] = useState<ScheduleBlock[]>(store.getSchedule());
  const [profile, setProfile] = useState<MUAProfile>(store.getProfile());
  const [settings, setSettings] = useState<IntegrationSettings>(store.getSettings());
  const [homepageConfig, setHomepageConfig] = useState<HomepageConfig>(store.getHomepageConfig());
  const [cashAccounts, setCashAccounts] = useState<CashBankAccount[]>(store.getCashAccounts());
  const [paymentTransactions, setPaymentTransactions] = useState<PaymentTransaction[]>(
    store.getPaymentTransactions()
  );
  const [promotions, setPromotions] = useState<Promotion[]>(store.getPromotions());
  const [serviceCategories, setServiceCategories] = useState<ServiceCategoryItem[]>(
    store.getServiceCategories()
  );
  const [eventTypes, setEventTypes] = useState<EventTypeItem[]>(store.getEventTypes());
  const [cart, setCart] = useState<CartItem[]>(store.getCart());
  const [recentOrders, setRecentOrders] = useState<RecentOrderSummary[]>(store.getRecentOrders());
  const [bookedSlots, setBookedSlots] = useState<BookedSlotSummary[] | null>(
    store.getBookedSlots()
  );

  useEffect(() => {
    store.hydrateFromServer();

    const handleStorage = () => {
      setPackages([...store.getPackages()]);
      setPortfolio([...store.getPortfolio()]);
      setReviews([...store.getReviews()]);
      setBookings([...store.getBookings()]);
      setSchedule([...store.getSchedule()]);
      setProfile({ ...store.getProfile() });
      setSettings({ ...store.getSettings() });
      setHomepageConfig({ ...store.getHomepageConfig() });
      setCashAccounts([...store.getCashAccounts()]);
      setPaymentTransactions([...store.getPaymentTransactions()]);
      setPromotions([...store.getPromotions()]);
      setServiceCategories([...store.getServiceCategories()]);
      setEventTypes([...store.getEventTypes()]);
      setCart([...store.getCart()]);
      setRecentOrders([...store.getRecentOrders()]);
      const nextSlots = store.getBookedSlots();
      setBookedSlots(nextSlots ? [...nextSlots] : null);
    };

    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastVisibilityHydrateAt < 15000) return;
      lastVisibilityHydrateAt = now;
      store.hydrateFromServer();
    };

    window.addEventListener('aura_storage_updated', handleStorage);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('aura_storage_updated', handleStorage);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  return {
    packages,
    portfolio,
    reviews,
    bookings,
    bookedSlots,
    schedule,
    profile,
    settings,
    homepageConfig,
    cashAccounts,
    paymentTransactions,
    promotions,
    serviceCategories,
    eventTypes,
    cart,
    recentOrders,
    store,
  };
}

function normalizePhoneCompare(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return '62' + digits.slice(1);
  if (digits.startsWith('8')) return '62' + digits;
  return digits;
}

export async function lookupPublicOrder(
  orderCode: string,
  phone: string
): Promise<{ ok: boolean; booking?: Booking; bankAccounts?: CashBankAccount[]; error?: string }> {
  const cleanCode = orderCode.trim().toUpperCase();
  const normPhone = normalizePhoneCompare(phone);
  if (!cleanCode || !normPhone) {
    return { ok: false, error: 'Masukkan kode pesanan dan nomor WhatsApp dengan lengkap.' };
  }

  try {
    const res = await fetch('/api/public/orders/lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderCode: cleanCode, phone: normPhone }),
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.booking) {
        return {
          ok: true,
          booking: json.booking as Booking,
          bankAccounts: Array.isArray(json.bankAccounts)
            ? (json.bankAccounts as CashBankAccount[])
            : undefined,
        };
      }
    } else if (res.status === 404 || res.status === 400 || res.status === 429) {
      const errJson = await res.json().catch(() => ({}));
      if (errJson?.error && res.status === 429) {
        return { ok: false, error: String(errJson.error) };
      }
    }
  } catch {
    // Fallback to local cache below
  }

  const localFound = currentBookings.find((b) => {
    const candidates = [b.soCode, b.bookingCode, b.inCode, b.blCode]
      .filter(Boolean)
      .map((c) => c!.trim().toUpperCase());
    const codeMatch = candidates.includes(cleanCode);
    const bPhone = normalizePhoneCompare(b.clientPhone);
    return codeMatch && bPhone === normPhone;
  });

  if (localFound) {
    return {
      ok: true,
      booking: localFound,
      bankAccounts: currentCashAccounts.filter((a) => a.type === 'bank' && a.isActive),
    };
  }

  return {
    ok: false,
    error: 'Pesanan tidak ditemukan. Pastikan Kode Order dan Nomor WhatsApp sesuai saat checkout.',
  };
}

export async function uploadPublicOrderReceipt(params: {
  orderCode: string;
  phone: string;
  contentType: string;
  base64Data: string;
  paymentSenderName?: string;
  selectedBankName?: string;
}): Promise<{ ok: boolean; booking?: Booking; url?: string; error?: string }> {
  const cleanCode = params.orderCode.trim().toUpperCase();
  const normPhone = normalizePhoneCompare(params.phone);

  try {
    const res = await fetch('/api/public/orders/upload-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderCode: cleanCode,
        phone: normPhone,
        contentType: params.contentType,
        base64Data: params.base64Data,
        paymentSenderName: params.paymentSenderName,
        selectedBankName: params.selectedBankName,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok && json?.booking) {
      const updated = json.booking as Booking;
      const idx = currentBookings.findIndex((b) => b.id === updated.id);
      if (idx >= 0) {
        const next = currentBookings.map((b) => (b.id === updated.id ? updated : b));
        currentBookings = next;
        safeSet(STORAGE_KEYS.BOOKINGS, next);
      }
      return { ok: true, booking: updated, url: String(json.url || updated.paymentReceiptUrl || '') };
    }
    if (json?.error && res.status !== 404) {
      return { ok: false, error: String(json.error) };
    }
  } catch {
    // Fallback to local state if offline
  }

  const localFound = currentBookings.find((b) => {
    const candidates = [b.soCode, b.bookingCode, b.inCode, b.blCode]
      .filter(Boolean)
      .map((c) => c!.trim().toUpperCase());
    return candidates.includes(cleanCode) && normalizePhoneCompare(b.clientPhone) === normPhone;
  });

  if (localFound) {
    const updated: Booking = {
      ...localFound,
      paymentReceiptUrl: params.base64Data,
      paymentReceiptDate: new Date().toISOString(),
      paymentSenderName: params.paymentSenderName || localFound.paymentSenderName,
      selectedBankName: params.selectedBankName || localFound.selectedBankName,
    };
    const next = currentBookings.map((b) => (b.id === updated.id ? updated : b));
    currentBookings = next;
    safeSet(STORAGE_KEYS.BOOKINGS, next);
    return { ok: true, booking: updated, url: params.base64Data };
  }

  return {
    ok: false,
    error: 'Gagal mengunggah bukti transfer. Pastikan kode pesanan dan nomor WhatsApp sesuai.',
  };
}

/**
 * Universal Discount & Promotion Resolver
 * Validates promo code or category/product auto-discounts against gross price
 */
export function calculatePromoDiscount({
  subtotal,
  category,
  packageId,
  couponCode,
  promotions,
}: {
  subtotal: number;
  category?: BookingCategory;
  packageId?: string;
  couponCode?: string;
  promotions: Promotion[];
}): {
  discount: number;
  appliedPromo?: Promotion;
  message?: string;
  isValid: boolean;
} {
  if (!subtotal || subtotal <= 0) {
    return { discount: 0, isValid: false, message: 'Nilai pesanan belum valid.' };
  }

  const todayStr = new Date().toISOString().split('T')[0];
  const normalizedCode = (couponCode || '').trim().toUpperCase();

  // 1. If explicit coupon code provided:
  if (normalizedCode) {
    const matched = promotions.find(
      (p) => p.type === 'coupon' && (p.code || '').trim().toUpperCase() === normalizedCode
    );

    if (!matched) {
      return {
        discount: 0,
        isValid: false,
        message: `Kode kupon "${normalizedCode}" tidak ditemukan atau salah.`,
      };
    }

    if (!matched.isActive) {
      return {
        discount: 0,
        isValid: false,
        message: `Kode kupon "${matched.code}" saat ini sedang dinonaktifkan.`,
      };
    }

    if (matched.validFrom && matched.validFrom > todayStr) {
      return {
        discount: 0,
        isValid: false,
        message: `Kupon "${matched.code}" baru dapat digunakan mulai ${matched.validFrom}.`,
      };
    }

    if (matched.validUntil && matched.validUntil < todayStr) {
      return {
        discount: 0,
        isValid: false,
        message: `Kupon "${matched.code}" telah kedaluwarsa pada ${matched.validUntil}.`,
      };
    }

    if (matched.usageLimit && matched.usageCount >= matched.usageLimit) {
      return {
        discount: 0,
        isValid: false,
        message: `Kuota penggunaan kupon "${matched.code}" telah habis.`,
      };
    }

    if (matched.minSpend && subtotal < matched.minSpend) {
      return {
        discount: 0,
        isValid: false,
        message: `Minimal transaksi untuk kupon ini adalah Rp ${matched.minSpend.toLocaleString('id-ID')}.`,
      };
    }

    // Check category match if targeted
    if (matched.targetCategory && matched.targetCategory !== 'all' && category) {
      if (matched.targetCategory !== category) {
        return {
          discount: 0,
          isValid: false,
          message: `Kupon ini hanya berlaku untuk kategori "${matched.targetCategory}".`,
        };
      }
    }

    let calculated = 0;
    if (matched.discountType === 'percentage') {
      calculated = Math.round((subtotal * matched.discountValue) / 100);
      if (matched.maxDiscount && calculated > matched.maxDiscount) {
        calculated = matched.maxDiscount;
      }
    } else {
      calculated = matched.discountValue;
    }

    calculated = Math.min(subtotal, Math.max(0, calculated));

    return {
      discount: calculated,
      appliedPromo: matched,
      isValid: true,
      message: `Kupon "${matched.code}" aktif: Hemat Rp ${calculated.toLocaleString('id-ID')}`,
    };
  }

  // 2. Auto-matching Product-specific discount if no coupon code provided
  if (packageId) {
    const productPromo = promotions.find(
      (p) =>
        p.isActive &&
        p.type === 'product' &&
        Array.isArray(p.targetPackageIds) &&
        p.targetPackageIds.includes(packageId) &&
        (!p.validFrom || p.validFrom <= todayStr) &&
        (!p.validUntil || p.validUntil >= todayStr) &&
        (!p.usageLimit || p.usageCount < p.usageLimit) &&
        (!p.minSpend || subtotal >= p.minSpend)
    );

    if (productPromo) {
      let calculated = 0;
      if (productPromo.discountType === 'percentage') {
        calculated = Math.round((subtotal * productPromo.discountValue) / 100);
        if (productPromo.maxDiscount && calculated > productPromo.maxDiscount) {
          calculated = productPromo.maxDiscount;
        }
      } else {
        calculated = productPromo.discountValue;
      }
      calculated = Math.min(subtotal, Math.max(0, calculated));
      return {
        discount: calculated,
        appliedPromo: productPromo,
        isValid: true,
        message: `Promo Produk: ${productPromo.name} (Hemat Rp ${calculated.toLocaleString('id-ID')})`,
      };
    }
  }

  // 3. Auto-matching Category-specific discount if no coupon code provided
  if (category) {
    const categoryPromo = promotions.find(
      (p) =>
        p.isActive &&
        p.type === 'category' &&
        (p.targetCategory === category || p.targetCategory === 'all') &&
        (!p.validFrom || p.validFrom <= todayStr) &&
        (!p.validUntil || p.validUntil >= todayStr) &&
        (!p.usageLimit || p.usageCount < p.usageLimit) &&
        (!p.minSpend || subtotal >= p.minSpend)
    );

    if (categoryPromo) {
      let calculated = 0;
      if (categoryPromo.discountType === 'percentage') {
        calculated = Math.round((subtotal * categoryPromo.discountValue) / 100);
        if (categoryPromo.maxDiscount && calculated > categoryPromo.maxDiscount) {
          calculated = categoryPromo.maxDiscount;
        }
      } else {
        calculated = categoryPromo.discountValue;
      }
      calculated = Math.min(subtotal, Math.max(0, calculated));
      return {
        discount: calculated,
        appliedPromo: categoryPromo,
        isValid: true,
        message: `Promo Kategori: ${categoryPromo.name} (Hemat Rp ${calculated.toLocaleString('id-ID')})`,
      };
    }
  }

  return { discount: 0, isValid: false };
}
